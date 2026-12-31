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
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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

      if (!landmarks || landmarks.length === 0) {
        // 얼굴이 안 보임 = 책만 비추기·자리 비움 — book 감지 여부와 무관하게 집중 아님
        if (counting) {
          countersRef.current.totalSamples += 1;
          countersRef.current.noFaceSamples += 1;
        }
        const next = stepAttentionEngine(engineRef.current, { pose: null, gaze: null }, { lectureMode });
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
      const next = stepAttentionEngine(engineRef.current, { pose, gaze, eyeAspect, rollDeg }, { lectureMode });
      engineRef.current = next;
      const confirmed = next.stabilizer.current;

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
  const gate = useMemo(
    () =>
      evaluateStudyGate({
        cameraOn,
        cameraError,
        aiState,
        faceState,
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
    </section>
  );
}
