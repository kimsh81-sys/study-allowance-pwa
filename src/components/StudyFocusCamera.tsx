import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  createAttentionEngine,
  estimateRollDeg,
  eyeAspectFromLandmarks,
  gazeFromBlendshapes,
  makeFocusAggregation,
  poseFromLandmarks,
  stepAttentionEngine,
  type AttentionEngineState,
  type FocusAggregation,
  type FocusAggregationCounters,
  type StudyAttention,
} from '../lib/focusPose';
import { loadFaceLandmarker, type FaceLandmarkerLike } from '../lib/faceLandmarker';
import { useDevicePosture } from '../lib/useDevicePosture';
import {
  OBJECT_DETECT_INTERVAL_MS,
  OBJECT_STATUS_LABEL,
  createDistractionTracker,
  detectObjectsSafe,
  evaluateObjectFrame,
  loadObjectDetector,
  type DistractionTrackerState,
  type ObjectDetectorProvider,
  type ObjectStatus,
} from '../lib/objectDetect';
import {
  DEFAULT_FACING_MODE,
  evaluateStudyGate,
  facingLabelKo,
  getCameraConstraints,
  isMirroredFacing,
  toggleFacingMode,
  type FaceVerdict,
  type FacingMode,
  type StudyGateResult,
} from '../lib/studyFocus';
import {
  CALIBRATION_COPY,
  buildCalibrationProfile,
  calibrationAudioUrl,
  calibrationCueAt,
  calibrationCueText,
  calibrationEndMs,
  cameraDeviceLabel,
  getCalibrationProfile,
  isCalibrationSampling,
  setCalibrationProfile,
  setSelectedCameraDevice,
  useCalibrationProfiles,
  useCameraDevice,
  type CalibrationCue,
  type CalibrationMode,
  type CalibrationProfile,
  type CalibrationSample,
  type CameraDeviceKind,
} from '../lib/cameraDevice';
import { CameraDevicePicker } from './CameraDevicePicker';
import {
  SNAPSHOT_CAPTURE_INTERVAL_MS,
  SNAPSHOT_RESERVOIR_K,
  addSnapshotCandidate,
  captureLowQualitySnapshotJpeg,
  createSnapshotReservoir,
  snapshotSlots,
  type SnapshotReservoirState,
} from '../lib/snapshotReservoir';
import { canCollectOptionalSnapshot, getAppState } from '../data/mockStore';

const DETECT_INTERVAL_MS = 250;
/** 딴짓 물체가 연속 감지되면 3초 동안 일시정지를 유지한다 */
const DISTRACTION_HOLD_MS = 3000;

const EMPTY_COUNTERS: FocusAggregationCounters = {
  totalSamples: 0,
  focusSamples: 0,
  noFaceSamples: 0,
  warningSamples: 0,
  awayCount: 0,
  sampledMs: 0,
  focusDurationMs: 0,
};

type AiState = 'idle' | 'loading' | 'ready' | 'error';

export interface StudyFocusCameraProps {
  /** PC 인강 모드 ON — 화면 정면(인강 시청 자세)도 순공으로 인정 */
  lectureMode: boolean;
  /** 집중 phase && 타이머가 실제로 흐르는 동안만 화면 인증 집계를 센다 */
  running: boolean;
  /** 타이머 세션이 진행 중인지 (false 가 되면 카메라를 정리) */
  sessionActive: boolean;
  /** 카메라·얼굴·딴짓 상태를 합친 집중 게이트 결과가 바뀔 때마다 호출 */
  onGateChange: (gate: StudyGateResult) => void;
  /** 세션 종료 시 confirmed/pending 판정에 쓰는 숫자 집계 (영상·랜드마크는 넘기지 않는다) */
  onMetricsChange?: (agg: FocusAggregation) => void;
  /** v2.0.24 — 메모리 저수지 3칸에 남은 저화질 스냅샷(JPEG data URL) 목록이 바뀔 때마다 호출 */
  onSnapshotsChange?: (dataUrls: string[]) => void;
}

type CalibrationPhase = 'idle' | 'waiting' | 'running' | 'done' | 'no_face' | 'unavailable';

interface CalibrationUiState {
  phase: CalibrationPhase;
  kind: CameraDeviceKind;
  mode: CalibrationMode | null;
  cue: CalibrationCue;
}

interface CalibrationRun {
  kind: CameraDeviceKind;
  token: number;
  mode: CalibrationMode;
  startedAt: number;
  audio: HTMLAudioElement | null;
  samples: CalibrationSample[];
  sampling: boolean;
  /** 폴백 카운트다운 단계(0=안내 500ms · 1=시이작 600ms · 2=하나 600ms · 3=둘 800ms) */
  fallbackStage: number;
  fallbackStageStartedAt: number;
}

function SwapGlyph() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 8h13l-3-3" />
      <path d="M20 16H7l3 3" />
    </svg>
  );
}

/**
 * 공부용 자동 카메라 — `공부 시작` 과 함께 마운트되어 저절로 켜진다.
 * · 기본 전면 셀프캠(facingMode 'user', 좌우 미러링) / 버튼으로 후면캠 전환(미러링 해제)
 * · 전환 시 기존 MediaStream 트랙을 stop 하고 새 facingMode 로 다시 요청한다
 * · 온디바이스 얼굴 자세(focusPose) + 딴짓 물체(objectDetect) 판정을 합쳐 게이트 상태를 올려 보낸다
 * · 카메라 권한 거부·모델 로드 실패는 예외 없이 게이트 실패 상태로 전달한다 (수동 폴백은 상위 화면)
 */
export function StudyFocusCamera({
  lectureMode,
  running,
  sessionActive,
  onGateChange,
  onMetricsChange,
  onSnapshotsChange,
}: StudyFocusCameraProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const landmarkerRef = useRef<FaceLandmarkerLike | null>(null);
  const objectProviderRef = useRef<ObjectDetectorProvider | null>(null);
  const objectLoadStartedRef = useRef(false);
  const objectDetectingRef = useRef(false);
  const objectTrackerRef = useRef<DistractionTrackerState>(createDistractionTracker());
  const distractionTimerRef = useRef<number | null>(null);
  const runIdRef = useRef(0);
  // v2.0.8 판정 엔진 — 눈 감김 지속 표본 수 + 안정화기(정지 즉시 · 재개 3표본)
  const engineRef = useRef<AttentionEngineState>(createAttentionEngine());
  const countersRef = useRef<FocusAggregationCounters>({ ...EMPTY_COUNTERS });

  const [facing, setFacing] = useState<FacingMode>(DEFAULT_FACING_MODE);
  const facingRef = useRef<FacingMode>(DEFAULT_FACING_MODE);
  const [cameraOn, setCameraOn] = useState(false);
  const [starting, setStarting] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [aiState, setAiState] = useState<AiState>('idle');
  const aiStateRef = useRef<AiState>('idle');
  aiStateRef.current = aiState;
  const [streamNonce, setStreamNonce] = useState(0);
  const [faceState, setFaceState] = useState<'none' | 'present' | null>(null);
  const [verdictStatus, setVerdictStatus] = useState<FaceVerdict>(null);
  const [objectStatus, setObjectStatus] = useState<ObjectStatus>(null);
  const [distractionActive, setDistractionActive] = useState(false);
  // v2.0.16 — 폰 거치 각도(DeviceOrientationEvent)·움직임(DeviceMotionEvent). 센서가 없으면 tilt='none' 안전 폴백
  const devicePosture = useDevicePosture(true);

  // v2.0.24 — 기기 선택·기기별 2초 캘리브레이션
  const selectedCameraDevice = useCameraDevice();
  const selectedDeviceRef = useRef<CameraDeviceKind>('phone_tablet');
  selectedDeviceRef.current = selectedCameraDevice ?? 'phone_tablet';
  const calibrationProfiles = useCalibrationProfiles();
  const focusCalibrationRef = useRef<CalibrationProfile | null>(null);
  focusCalibrationRef.current = selectedCameraDevice ? calibrationProfiles[selectedCameraDevice] : null;
  const [devicePickerOpen, setDevicePickerOpen] = useState(false);
  const [calibration, setCalibration] = useState<CalibrationUiState>({
    phase: 'idle',
    kind: selectedCameraDevice ?? 'phone_tablet',
    mode: null,
    cue: 'prompt',
  });
  const calibrationRunRef = useRef<CalibrationRun | null>(null);
  const calibrationTokenRef = useRef(0);
  const calibrationTickRef = useRef<number | null>(null);
  const calibrationAudioRef = useRef<HTMLAudioElement | null>(null);
  const calibrationAutoCloseRef = useRef<number | null>(null);
  const calibrationAutoAttemptedRef = useRef<Set<CameraDeviceKind>>(new Set());
  const onSnapshotsChangeRef = useRef(onSnapshotsChange);
  onSnapshotsChangeRef.current = onSnapshotsChange;
  const snapshotReservoirRef = useRef<SnapshotReservoirState<string>>(
    createSnapshotReservoir<string>(SNAPSHOT_RESERVOIR_K),
  );
  const lastSnapshotAtRef = useRef(0);

  const lectureModeRef = useRef(lectureMode);
  lectureModeRef.current = lectureMode;
  const runningRef = useRef(running);
  runningRef.current = running;
  const sessionActiveRef = useRef(sessionActive);
  sessionActiveRef.current = sessionActive;
  const onMetricsChangeRef = useRef(onMetricsChange);
  onMetricsChangeRef.current = onMetricsChange;
  const onGateChangeRef = useRef(onGateChange);
  onGateChangeRef.current = onGateChange;

  const emitMetrics = useCallback(() => {
    onMetricsChangeRef.current?.(makeFocusAggregation(countersRef.current));
  }, []);

  const clearCalibrationTimers = useCallback(() => {
    if (calibrationTickRef.current !== null) {
      window.clearInterval(calibrationTickRef.current);
      calibrationTickRef.current = null;
    }
    if (calibrationAutoCloseRef.current !== null) {
      window.clearTimeout(calibrationAutoCloseRef.current);
      calibrationAutoCloseRef.current = null;
    }
  }, []);

  const stopCalibrationAudio = useCallback(() => {
    const audio = calibrationAudioRef.current;
    if (audio) {
      try {
        audio.pause();
        audio.currentTime = 0;
      } catch {
        // 이미 끝난 오디오 정리는 조용히 무시
      }
    }
    calibrationAudioRef.current = null;
  }, []);

  const finishCalibration = useCallback((run: CalibrationRun, token: number) => {
    if (token !== calibrationTokenRef.current) return;
    if (calibrationTickRef.current !== null) {
      window.clearInterval(calibrationTickRef.current);
      calibrationTickRef.current = null;
    }
    calibrationRunRef.current = null;
    const audio = calibrationAudioRef.current ?? run.audio;
    if (audio) {
      try {
        audio.pause();
      } catch {
        // ignore
      }
    }
    calibrationAudioRef.current = null;
    const profile = buildCalibrationProfile(run.samples, Date.now());
    engineRef.current = createAttentionEngine();
    if (profile) {
      setCalibrationProfile(run.kind, profile);
      setCalibration({ phase: 'done', kind: run.kind, mode: run.mode, cue: 'two' });
      try {
        if (typeof Audio !== 'undefined') {
          const doneAudio = new Audio(calibrationAudioUrl('calib-done.mp3'));
          calibrationAudioRef.current = doneAudio;
          const played = doneAudio.play();
          if (played && typeof played.catch === 'function') played.catch(() => undefined);
        }
      } catch {
        // 완료 음성 실패는 화면 안내로 대신한다
      }
      if (calibrationAutoCloseRef.current !== null) window.clearTimeout(calibrationAutoCloseRef.current);
      calibrationAutoCloseRef.current = window.setTimeout(() => {
        calibrationAutoCloseRef.current = null;
        stopCalibrationAudio();
        setCalibration((prev) => (prev.phase === 'done' ? { ...prev, phase: 'idle' } : prev));
      }, 6500);
    } else {
      setCalibration({ phase: 'no_face', kind: run.kind, mode: run.mode, cue: 'two' });
    }
  }, [stopCalibrationAudio]);

  const tickCalibration = useCallback((run: CalibrationRun, token: number) => {
    if (token !== calibrationTokenRef.current || calibrationRunRef.current !== run) return;
    if (run.mode === 'audio' && run.audio) {
      const elapsedMs = run.audio.ended ? calibrationEndMs('audio') : run.audio.currentTime * 1000;
      const cue = calibrationCueAt(elapsedMs, 'audio');
      run.sampling = isCalibrationSampling(elapsedMs, 'audio');
      setCalibration((prev) =>
        prev.phase === 'running' && prev.cue === cue && prev.mode === 'audio'
          ? prev
          : { ...prev, phase: 'running', cue, mode: 'audio' },
      );
      if (elapsedMs >= calibrationEndMs('audio')) finishCalibration(run, token);
      return;
    }
    // 폴백: 메인 스레드가 잠깐 멈춰도 한 틱에 한 단계씩만 넘어가 카운트다운을 건너뛰지 않는다
    // (안내 500 + 시이작 600 + 하나 600 + 둘 800 = 2500ms, 측정은 시이작~둘 2000ms)
    const stageMs = [500, 600, 600, 800] as const;
    const now = performance.now();
    if (run.fallbackStage < 3 && now - run.fallbackStageStartedAt >= stageMs[run.fallbackStage]) {
      run.fallbackStage += 1;
      run.fallbackStageStartedAt = now;
    }
    const cue: CalibrationCue =
      run.fallbackStage === 0 ? 'prompt' : run.fallbackStage === 1 ? 'start' : run.fallbackStage === 2 ? 'one' : 'two';
    run.sampling = run.fallbackStage >= 1;
    setCalibration((prev) =>
      prev.phase === 'running' && prev.cue === cue && prev.mode === 'fallback'
        ? prev
        : { ...prev, phase: 'running', cue, mode: 'fallback' },
    );
    if (run.fallbackStage === 3 && now - run.fallbackStageStartedAt >= stageMs[3]) {
      finishCalibration(run, token);
    }
  }, [finishCalibration]);

  const launchCalibration = useCallback(async (kind: CameraDeviceKind, token: number) => {
    if (token !== calibrationTokenRef.current) return;
    clearCalibrationTimers();
    stopCalibrationAudio();
    const run: CalibrationRun = {
      kind,
      token,
      mode: 'fallback',
      startedAt: performance.now(),
      audio: null,
      samples: [],
      sampling: false,
      fallbackStage: 0,
      fallbackStageStartedAt: performance.now(),
    };
    calibrationRunRef.current = run;
    setCalibration({ phase: 'running', kind, mode: 'fallback', cue: 'prompt' });
    if (typeof Audio !== 'undefined') {
      let audio: HTMLAudioElement | null = null;
      try {
        audio = new Audio(calibrationAudioUrl('calib-start.mp3'));
        audio.preload = 'auto';
        calibrationAudioRef.current = audio;
        const played = audio.play();
        await Promise.race([
          played,
          new Promise<never>((_, reject) => {
            window.setTimeout(() => reject(new Error('audio-timeout')), 700);
          }),
        ]);
        if (token !== calibrationTokenRef.current) {
          try {
            audio.pause();
          } catch {
            // ignore
          }
          return;
        }
        run.mode = 'audio';
        run.audio = audio;
        run.startedAt = performance.now();
        setCalibration((prev) => ({ ...prev, phase: 'running', mode: 'audio', cue: calibrationCueAt(0, 'audio') }));
      } catch {
        if (token !== calibrationTokenRef.current) return;
        try {
          audio?.pause();
        } catch {
          // ignore
        }
        if (calibrationAudioRef.current === audio) calibrationAudioRef.current = null;
        run.mode = 'fallback';
        run.audio = null;
        run.startedAt = performance.now();
        run.fallbackStage = 0;
        run.fallbackStageStartedAt = run.startedAt;
        setCalibration((prev) => ({ ...prev, phase: 'running', mode: 'fallback', cue: calibrationCueAt(0, 'fallback') }));
      }
    }
    calibrationTickRef.current = window.setInterval(() => tickCalibration(run, token), 50);
    tickCalibration(run, token);
  }, [clearCalibrationTimers, stopCalibrationAudio, tickCalibration]);

  const beginCalibration = useCallback((kind: CameraDeviceKind) => {
    clearCalibrationTimers();
    stopCalibrationAudio();
    calibrationTokenRef.current += 1;
    calibrationRunRef.current = null;
    calibrationAutoAttemptedRef.current.add(kind);
    setDevicePickerOpen(false);
    setCalibration({ phase: 'waiting', kind, mode: null, cue: 'prompt' });
  }, [clearCalibrationTimers, stopCalibrationAudio]);

  const closeCalibrationOverlay = useCallback(() => {
    clearCalibrationTimers();
    stopCalibrationAudio();
    calibrationTokenRef.current += 1;
    calibrationRunRef.current = null;
    engineRef.current = createAttentionEngine();
    setCalibration((prev) => ({ ...prev, phase: 'idle' }));
  }, [clearCalibrationTimers, stopCalibrationAudio]);

  const handleSelectDevice = useCallback((kind: CameraDeviceKind) => {
    setSelectedCameraDevice(kind);
    beginCalibration(kind);
  }, [beginCalibration]);

  const clearStream = useCallback(() => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
  }, []);

  const startCamera = useCallback(async (mode: FacingMode) => {
    const md = navigator.mediaDevices as MediaDevices | undefined;
    if (!md || typeof md.getUserMedia !== 'function') {
      setCameraError('이 브라우저에서는 카메라를 쓸 수 없어요. 수동으로 타이머를 계속할 수 있어요.');
      setCameraOn(false);
      setStarting(false);
      return;
    }
    const runId = runIdRef.current + 1;
    runIdRef.current = runId;
    setStarting(true);
    setCameraError(null);
    try {
      let stream: MediaStream;
      try {
        stream = await md.getUserMedia(getCameraConstraints(mode));
      } catch (err) {
        const name = (err as { name?: string } | null)?.name ?? '';
        if (name === 'OverconstrainedError' || name === 'ConstraintNotSatisfiedError') {
          // 일부 기기는 facingMode 제약을 못 맞춰요 — 더 느슨하게 한 번 더 시도
          stream = await md.getUserMedia({ video: { facingMode: mode }, audio: false });
        } else {
          throw err;
        }
      }
      if (runId !== runIdRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      clearStream();
      streamRef.current = stream;
      stream.getVideoTracks()[0]?.addEventListener('ended', () => {
        if (runId === runIdRef.current) {
          setCameraOn(false);
          setCameraError('카메라가 꺼졌어요. 수동으로 타이머를 계속할 수 있어요.');
        }
      });
      setCameraOn(true);
      setStreamNonce((n) => n + 1);
      engineRef.current = createAttentionEngine();

      if (aiStateRef.current !== 'ready') {
        setAiState('loading');
        try {
          landmarkerRef.current = await loadFaceLandmarker();
          if (runId === runIdRef.current) setAiState('ready');
        } catch {
          if (runId === runIdRef.current) setAiState('error');
        }
      }

      if (!objectProviderRef.current && !objectLoadStartedRef.current) {
        objectLoadStartedRef.current = true;
        void loadObjectDetector().then((provider) => {
          objectProviderRef.current = provider;
          if (!provider) objectLoadStartedRef.current = false;
        });
      }
    } catch (err) {
      if (runId !== runIdRef.current) return;
      const name = (err as { name?: string } | null)?.name ?? '';
      setCameraOn(false);
      if (name === 'NotAllowedError' || name === 'SecurityError') {
        setCameraError('카메라 권한이 거부됐어요. 수동으로 타이머를 계속할 수 있어요.');
      } else if (name === 'NotFoundError' || name === 'OverconstrainedError') {
        setCameraError('카메라를 찾지 못했어요. 수동으로 타이머를 계속할 수 있어요.');
      } else if (name === 'NotReadableError') {
        setCameraError('다른 앱이 카메라를 쓰고 있어요. 수동으로 타이머를 계속할 수 있어요.');
      } else {
        setCameraError('카메라를 켜지 못했어요. 수동으로 타이머를 계속할 수 있어요.');
      }
    } finally {
      if (runId === runIdRef.current) setStarting(false);
    }
  }, [clearStream]);

  // 마운트되면 곧바로 기본(전면 셀프캠)으로 카메라를 켠다
  useEffect(() => {
    void startCamera(DEFAULT_FACING_MODE);
    return () => {
      runIdRef.current += 1;
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
      objectProviderRef.current?.close?.();
      objectProviderRef.current = null;
      if (distractionTimerRef.current) window.clearTimeout(distractionTimerRef.current);
      clearCalibrationTimers();
      stopCalibrationAudio();
      calibrationTokenRef.current += 1;
      calibrationRunRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // v2.0.24 — 기기가 아직 선택 안 됐으면 선택 모달을 먼저 띄운다
  useEffect(() => {
    if (!cameraOn || aiState !== 'ready') return;
    if (!selectedCameraDevice) setDevicePickerOpen(true);
  }, [cameraOn, aiState, selectedCameraDevice]);

  // v2.0.24 — 세션 시작 시 그 기기의 기준점이 없으면 카메라·모델 준비 후 자동으로 2초 캘리브레이션
  useEffect(() => {
    if (!cameraOn || aiState !== 'ready' || calibration.phase !== 'idle') return;
    const kind = selectedCameraDevice;
    if (!kind) return;
    if (calibrationAutoAttemptedRef.current.has(kind)) return;
    if (getCalibrationProfile(kind)) return;
    beginCalibration(kind);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cameraOn, aiState, selectedCameraDevice, calibration.phase, calibrationProfiles, beginCalibration]);

  // v2.0.24 — 대기 중이던 캘리브레이션은 카메라·모델이 준비되는 대로 시작한다
  useEffect(() => {
    if (calibration.phase !== 'waiting') return;
    if (cameraError || aiState === 'error') {
      setCalibration((prev) => (prev.phase === 'waiting' ? { ...prev, phase: 'unavailable' } : prev));
      return;
    }
    if (cameraOn && aiState === 'ready') {
      void launchCalibration(calibration.kind, calibrationTokenRef.current);
    }
  }, [calibration.phase, calibration.kind, cameraOn, aiState, cameraError, launchCalibration]);

  // <video> 가 그려진 뒤 스트림을 연결한다
  useEffect(() => {
    if (!cameraOn) return;
    const video = videoRef.current;
    const stream = streamRef.current;
    if (!video || !stream) return;
    video.srcObject = stream;
    void video.play().catch(() => {
      // 자동재생이 막혀도 muted + playsInline 이면 대개 다음 프레임에 재생된다
    });
  }, [cameraOn, streamNonce]);

  // v2.0.8 집중 판정 루프 — 고개(yaw·pitch) + 눈 시선(eyeLook) + 눈 감음(eyeBlink)을 합쳐 판정한다
  // · 폰 응시·눈 감음 지속은 즉시 정지, 재개는 연속 3표본(≈0.75초) 이상 안정될 때만
  const applyConfirmedAttention = useCallback((attention: StudyAttention | null) => {
    if (attention === null) {
      setFaceState(null);
      setVerdictStatus(null);
      return;
    }
    if (attention === 'no_face') {
      setFaceState('none');
      setVerdictStatus(null);
      return;
    }
    setFaceState('present');
    if (attention === 'focused') setVerdictStatus('focus');
    else if (attention === 'looking_at_phone') setVerdictStatus('phone');
    else if (attention === 'eyes_closed') setVerdictStatus('eyes_closed');
    else if (attention === 'lying') setVerdictStatus('lying');
    else setVerdictStatus('warn');
  }, []);

  useEffect(() => {
    if (!cameraOn || aiState !== 'ready') return;
    const id = window.setInterval(() => {
      const video = videoRef.current;
      const landmarker = landmarkerRef.current;
      if (!video || !landmarker || video.readyState < 2 || video.videoWidth === 0) return;

      let result: import('../lib/faceLandmarker').FaceLandmarkerResultLike;
      try {
        result = landmarker.detectForVideo(video, performance.now());
      } catch {
        return;
      }
      const landmarks = result.faceLandmarks?.[0];
      const counting = runningRef.current;
      const lectureMode = lectureModeRef.current;
      const attentionOptions = {
        lectureMode,
        deviceKind: selectedDeviceRef.current,
        calibration: focusCalibrationRef.current,
      };

      // v2.0.24 — 캘리브레이션 중에는 판정/집계를 멈추고 '시이작~둘' 구간의 유효 얼굴 pose만 모은다
      const calibRun = calibrationRunRef.current;
      if (calibRun) {
        if (landmarks && landmarks.length > 0 && calibRun.sampling) {
          const calibPose = poseFromLandmarks(landmarks);
          const calibGaze = gazeFromBlendshapes(result.faceBlendshapes?.[0]?.categories);
          calibRun.samples.push({
            yaw: calibPose.yaw,
            pitch: calibPose.pitch,
            eyeGazeVertical: calibGaze ? calibGaze.vertical : null,
          });
        }
        return;
      }

      if (!landmarks || landmarks.length === 0) {
        // 얼굴이 안 보임 = 책만 비추기·자리 비움 — book 감지 여부와 무관하게 집중 아님
        if (counting) {
          countersRef.current.totalSamples += 1;
          countersRef.current.noFaceSamples += 1;
        }
        const next = stepAttentionEngine(engineRef.current, { pose: null, gaze: null }, attentionOptions);
        engineRef.current = next;
        if (counting) emitMetrics();
        applyConfirmedAttention(next.stabilizer.current);
        return;
      }

      const pose = poseFromLandmarks(landmarks);
      // v2.0.16 — 눈 중심선 기울기(roll, 도). |roll| >= 28° 가 2표본 지속되면 '누워 있음 · 일시정지'
      const rollDeg = estimateRollDeg(landmarks);
      const gaze = gazeFromBlendshapes(result.faceBlendshapes?.[0]?.categories);
      // blendshape 가 없을 때만 468 랜드마크의 눈 뜬 정도(EAR)를 폴백으로 쓴다
      const eyeAspect = gaze ? null : eyeAspectFromLandmarks(landmarks);
      const next = stepAttentionEngine(engineRef.current, { pose, gaze, eyeAspect, rollDeg }, attentionOptions);
      engineRef.current = next;
      const confirmed = next.stabilizer.current;

      // v2.0.24 — 선택 스냅샷이 ON 일 때만, 집중 상태에서 12초마다 후보 1장을 저수지 3칸에 넣는다
      if (counting && confirmed === 'focused' && canCollectOptionalSnapshot(getAppState())) {
        try {
          const nowPerf = performance.now();
          if (
            lastSnapshotAtRef.current === 0 ||
            nowPerf - lastSnapshotAtRef.current >= SNAPSHOT_CAPTURE_INTERVAL_MS
          ) {
            lastSnapshotAtRef.current = nowPerf;
            const dataUrl = captureLowQualitySnapshotJpeg(video);
            if (dataUrl) {
              snapshotReservoirRef.current = addSnapshotCandidate(snapshotReservoirRef.current, dataUrl);
              onSnapshotsChangeRef.current?.(snapshotSlots(snapshotReservoirRef.current));
            }
          }
        } catch {
          // 스냅샷 캡처 실패는 학습 판정·타이머에 영향을 주지 않는다
        }
      }

      if (counting) {
        countersRef.current.totalSamples += 1;
        countersRef.current.sampledMs += DETECT_INTERVAL_MS;
        if (confirmed === 'focused') countersRef.current.focusSamples += 1;
        else countersRef.current.warningSamples += 1;
        emitMetrics();
      }
      applyConfirmedAttention(confirmed);
    }, DETECT_INTERVAL_MS);
    return () => window.clearInterval(id);
  }, [cameraOn, aiState, emitMetrics, applyConfirmedAttention]);

  // 순공 시간 누적 — 집중 phase && 타이머가 흐르는 동안만 더한다
  useEffect(() => {
    if (!sessionActive) return;
    let last = performance.now();
    const id = window.setInterval(() => {
      const now = performance.now();
      const delta = Math.max(0, now - last);
      last = now;
      if (runningRef.current) {
        countersRef.current.focusDurationMs += delta;
        emitMetrics();
      }
    }, DETECT_INTERVAL_MS);
    return () => window.clearInterval(id);
  }, [sessionActive, emitMetrics]);

  // 앱 이탈 횟수 — 세션 중에만 센다. v2.0.16: 숨겨질 때 판정 엔진을 초기화해
  // 돌아왔을 때 이전 '집중' 판정으로 타이머가 바로 재개되지 않게 한다(카메라 재확정 3표본 필요)
  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === 'hidden' && sessionActiveRef.current) {
        countersRef.current.awayCount += 1;
        engineRef.current = createAttentionEngine();
        setFaceState(null);
        setVerdictStatus(null);
        emitMetrics();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [emitMetrics]);

  // 딴짓 물체 감지 루프 — 1초 간격, 카메라가 켜져 있는 동안만
  useEffect(() => {
    if (!cameraOn) return;
    const id = window.setInterval(() => {
      if (objectDetectingRef.current) return;
      const video = videoRef.current;
      const provider = objectProviderRef.current;
      if (!provider || !video || video.readyState < 2 || video.videoWidth === 0) return;
      objectDetectingRef.current = true;
      void detectObjectsSafe(provider, video).then((detections) => {
        objectDetectingRef.current = false;
        const result = evaluateObjectFrame(objectTrackerRef.current, detections);
        setObjectStatus(result.status);
        if (result.shouldPause) {
          setDistractionActive(true);
          if (distractionTimerRef.current) window.clearTimeout(distractionTimerRef.current);
          distractionTimerRef.current = window.setTimeout(() => setDistractionActive(false), DISTRACTION_HOLD_MS);
        }
      });
    }, OBJECT_DETECT_INTERVAL_MS);
    return () => window.clearInterval(id);
  }, [cameraOn]);

  // 게이트 결과를 상위(세션 화면)로 올린다
  // v2.0.24 — 기기 선택/2초 캘리브레이션 오버레이 중에는 타이머를 흘리지 않는다
  const calibrationBlocking = calibration.phase !== 'idle';
  const gate = useMemo(
    () =>
      evaluateStudyGate({
        cameraOn,
        cameraError,
        aiState,
        faceState: calibrationBlocking ? null : faceState,
        verdictStatus,
        distractionActive,
        phonePosture: devicePosture.tilt === 'none' ? null : devicePosture.tilt,
        phoneMoving: devicePosture.moving,
      }),
    [
      cameraOn,
      cameraError,
      aiState,
      faceState,
      verdictStatus,
      distractionActive,
      devicePosture.tilt,
      devicePosture.moving,
      calibrationBlocking,
    ],
  );

  useEffect(() => {
    onGateChangeRef.current(gate);
  }, [gate]);

  const handleToggleFacing = () => {
    const next = toggleFacingMode(facingRef.current);
    facingRef.current = next;
    setFacing(next);
    // 기존 MediaStream 트랙 stop → 새 facingMode 로 재요청
    runIdRef.current += 1;
    clearStream();
    engineRef.current = createAttentionEngine();
    objectTrackerRef.current = createDistractionTracker();
    if (distractionTimerRef.current) window.clearTimeout(distractionTimerRef.current);
    setFaceState(null);
    setVerdictStatus(null);
    setObjectStatus(null);
    setDistractionActive(false);
    void startCamera(next);
  };

  const mirrored = isMirroredFacing(facing);

  return (
    <section
      className="relative overflow-hidden rounded-[22px] border border-[#24332D] bg-[#111A16]"
      data-testid="study-camera"
      data-facing={facing}
    >
      <div className="relative aspect-[4/3] max-h-[300px] w-full">
        {cameraOn ? (
          <video
            ref={videoRef}
            className={`h-full w-full object-cover ${mirrored ? '-scale-x-100' : ''}`}
            autoPlay
            playsInline
            muted
            data-testid="camera-preview"
            data-facing={facing}
            data-mirrored={mirrored ? 'true' : 'false'}
          />
        ) : (
          <div
            className="flex h-full w-full flex-col items-center justify-center px-5 text-center"
            data-testid="camera-placeholder"
          >
            {cameraError ? (
              <p className="text-[13px] font-semibold leading-relaxed text-[#E8B45C]" data-testid="camera-error">
                {cameraError}
              </p>
            ) : (
              <p className="text-[13px] font-semibold text-[#93A69D]">
                {starting ? '카메라 켜는 중…' : '카메라를 준비하고 있어요'}
              </p>
            )}
          </div>
        )}

        {/* 전면 / 후면 전환 스위치 */}
        <button
          type="button"
          onClick={handleToggleFacing}
          disabled={starting && !cameraOn}
          aria-label={`카메라 전환 (지금 ${facingLabelKo(facing)})`}
          data-testid="camera-facing-toggle"
          className="absolute right-2.5 top-2.5 inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-[#2A3A34] bg-black/60 px-3 text-[12px] font-bold leading-none text-[#E7EEEB] backdrop-blur transition active:scale-[0.97] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#34D399] disabled:opacity-50"
        >
          <SwapGlyph />
          {facingLabelKo(facing)}
        </button>

        {cameraOn && objectStatus && (
          <span
            className={`absolute bottom-2.5 left-2.5 inline-flex items-center rounded-full px-2.5 py-1 text-[11px] font-bold leading-none ${
              objectStatus === 'book' ? 'bg-[#10241D] text-[#34D399]' : 'bg-[#2A2110] text-[#E8B45C]'
            }`}
            data-testid="object-status-pill"
          >
            {OBJECT_STATUS_LABEL[objectStatus]}
          </span>
        )}
      </div>

      {/* v2.0.24 — 현재 판정 기기 + 상시 노출 `자세 조정` 버튼 */}
      <div className="flex items-center justify-between gap-2 border-t border-[#24332D] px-3 py-2.5">
        <span className="min-w-0 truncate text-[12px] font-bold text-[#93A69D]" data-testid="camera-device-current">
          판정 · <span className="text-[#34D399]">{selectedCameraDevice ? cameraDeviceLabel(selectedCameraDevice) : '미선택'}</span>
        </span>
        <button
          type="button"
          onClick={() => setDevicePickerOpen(true)}
          data-testid="posture-adjust-button"
          className="min-h-[40px] shrink-0 rounded-full border border-[#2A3A34] bg-[#131B18] px-4 text-[13px] font-extrabold leading-none text-[#E7EEEB] transition hover:border-[#34D399] hover:text-white active:scale-[0.97] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#34D399]"
        >
          자세 조정
        </button>
      </div>

      {aiState === 'error' && (
        <p className="px-3 py-2 text-[12px] font-semibold leading-snug text-[#E8B45C]" data-testid="ai-error">
          집중 판정을 못 켰어요 · 수동으로 타이머를 계속/일시정지할 수 있어요
        </p>
      )}
      {cameraOn && aiState !== 'error' && (
        <p className="sr-only" data-testid="camera-state">
          {mirrored ? '전면 셀프캠 · 미러링' : '후면캠 · 미러링 없음'}
        </p>
      )}

      {/* v2.0.24 — 기기 선택 모달 (`뭘로 판정하나요?`) */}
      <CameraDevicePicker
        open={devicePickerOpen}
        current={selectedCameraDevice}
        onSelect={handleSelectDevice}
        onClose={() => setDevicePickerOpen(false)}
      />

      {/* v2.0.24 — 큰 카운트다운 오버레이 · 오디오/타이머 폴백 */}
      {calibration.phase !== 'idle' && (
        <div
          className="fixed inset-0 z-[75] flex items-center justify-center bg-black/80 p-5 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="자세 캘리브레이션"
          data-testid="calibration-overlay"
          data-calibration-phase={calibration.phase}
          data-calibration-mode={calibration.mode ?? 'pending'}
          data-calibration-device={calibration.kind}
        >
          <div className="w-full max-w-sm rounded-[28px] border border-[#2A3A34] bg-[#0D1110] px-6 py-8 text-center text-[#F2F5F3] shadow-2xl">
            <p className="text-[13px] font-bold text-[#7E938A]" data-testid="calibration-device-label">
              {cameraDeviceLabel(calibration.kind)}
            </p>
            {calibration.phase === 'waiting' && (
              <>
                <h2 className="mt-5 text-[24px] font-extrabold leading-snug tracking-[-0.02em]">
                  {CALIBRATION_COPY.prompt}
                </h2>
                <p className="mt-4 text-[15px] font-semibold text-[#93A69D]" data-testid="calibration-waiting">
                  카메라 준비 중…
                </p>
              </>
            )}
            {calibration.phase === 'running' && (
              <>
                {calibration.cue === 'prompt' ? (
                  <h2 className="mt-5 text-[26px] font-extrabold leading-snug tracking-[-0.02em]" data-testid="calibration-cue">
                    {CALIBRATION_COPY.prompt}
                  </h2>
                ) : (
                  <h2
                    className="mt-5 text-[72px] font-black leading-none tracking-[-0.04em] text-[#34D399]"
                    data-testid="calibration-cue"
                  >
                    {calibrationCueText(calibration.cue)}
                  </h2>
                )}
                <p className="mt-5 text-[14px] font-semibold text-[#93A69D]">
                  {calibration.mode === 'audio' ? '목소리에 맞춰 재는 중' : '2초 재는 중'}
                </p>
              </>
            )}
            {calibration.phase === 'done' && (
              <>
                <div className="mx-auto mt-5 flex h-16 w-16 items-center justify-center rounded-full bg-[#10241D] text-[30px] text-[#34D399]">
                  ✓
                </div>
                <p
                  className="mt-5 text-[19px] font-extrabold leading-relaxed tracking-[-0.02em]"
                  data-testid="calibration-done-message"
                >
                  {CALIBRATION_COPY.done}
                </p>
                <button
                  type="button"
                  onClick={closeCalibrationOverlay}
                  data-testid="calibration-close"
                  className="mt-6 min-h-[52px] w-full rounded-[18px] bg-[#0E7C5F] px-5 text-[17px] font-extrabold text-white transition hover:bg-[#0B6B50] active:scale-[0.99] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#34D399]"
                >
                  닫기
                </button>
              </>
            )}
            {calibration.phase === 'no_face' && (
              <>
                <p className="mt-5 text-[20px] font-extrabold leading-relaxed" data-testid="calibration-noface-message">
                  {CALIBRATION_COPY.noFace}
                </p>
                <div className="mt-6 grid gap-2.5">
                  <button
                    type="button"
                    onClick={() => beginCalibration(calibration.kind)}
                    data-testid="calibration-retry"
                    className="min-h-[52px] w-full rounded-[18px] bg-[#0E7C5F] px-5 text-[17px] font-extrabold text-white transition hover:bg-[#0B6B50] active:scale-[0.99] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#34D399]"
                  >
                    다시 맞추기
                  </button>
                  <button
                    type="button"
                    onClick={closeCalibrationOverlay}
                    data-testid="calibration-close"
                    className="min-h-[48px] w-full rounded-[18px] border border-[#2A3A34] px-5 text-[15px] font-bold text-[#E7EEEB] transition hover:bg-[#16211D] active:scale-[0.99] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#34D399]"
                  >
                    닫기
                  </button>
                </div>
              </>
            )}
            {calibration.phase === 'unavailable' && (
              <>
                <p className="mt-5 text-[18px] font-extrabold leading-relaxed" data-testid="calibration-unavailable-message">
                  {CALIBRATION_COPY.unavailable}
                </p>
                <button
                  type="button"
                  onClick={closeCalibrationOverlay}
                  data-testid="calibration-close"
                  className="mt-6 min-h-[52px] w-full rounded-[18px] border border-[#2A3A34] px-5 text-[16px] font-bold text-[#E7EEEB] transition hover:bg-[#16211D] active:scale-[0.99] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#34D399]"
                >
                  닫기
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
