import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  detectDeviceKind,
  judgeFocusPose,
  makeFocusAggregation,
  poseFromLandmarks,
  type FaceLandmark,
  type FocusAggregation,
  type FocusAggregationCounters,
  type FocusPoseVerdict,
  type Pose,
} from '../lib/focusPose';
import { PRIVACY_COPY } from '../lib/privacyCopy';
import { STUDY_GUIDE_COPY } from '../lib/studyGuide';
import {
  OBJECT_DETECT_INTERVAL_MS,
  OBJECT_STATUS_LABEL,
  createDistractionTracker,
  detectObjectsSafe,
  evaluateObjectFrame,
  loadObjectDetector,
  type DistractionTrackerState,
  type DistractionTrigger,
  type ObjectDetectorProvider,
  type ObjectStatus,
} from '../lib/objectDetect';
import { PrivacySheet } from './PrivacySheet';
import { StudyGuideSheet } from './StudyGuideSheet';

const MEDIAPIPE_VERSION = '0.10.14';
const VISION_BUNDLE_URL = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MEDIAPIPE_VERSION}/vision_bundle.mjs`;
const WASM_URL = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MEDIAPIPE_VERSION}/wasm`;
const FACE_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';
const DETECT_INTERVAL_MS = 250;

interface FaceLandmarkerLike {
  detectForVideo(video: HTMLVideoElement, timestampMs: number): { faceLandmarks?: FaceLandmark[][] };
  close?: () => void;
}

interface VisionModuleLike {
  FilesetResolver: { forVisionTasks(path: string): Promise<unknown> };
  FaceLandmarker: {
    createFromOptions(fileset: unknown, options: Record<string, unknown>): Promise<FaceLandmarkerLike>;
  };
}

// CDN 번들·모델은 한 번만 받아 재사용한다 (카메라를 껐다 켜도 다시 받지 않음)
let landmarkerPromise: Promise<FaceLandmarkerLike> | null = null;

function loadFaceLandmarker(): Promise<FaceLandmarkerLike> {
  if (!landmarkerPromise) {
    landmarkerPromise = (async () => {
      const vision = (await import(/* @vite-ignore */ VISION_BUNDLE_URL)) as unknown as VisionModuleLike;
      const fileset = await vision.FilesetResolver.forVisionTasks(WASM_URL);
      return vision.FaceLandmarker.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: FACE_MODEL_URL },
        runningMode: 'VIDEO',
        numFaces: 1,
      });
    })().catch((err: unknown) => {
      landmarkerPromise = null; // 실패하면 다음에 켤 때 다시 시도
      throw err;
    });
  }
  return landmarkerPromise;
}

type AiState = 'idle' | 'loading' | 'ready' | 'error';
type FaceState = 'none' | 'present' | null;

export interface FocusCameraPanelProps {
  /** PC 인강 모드 ON — 화면 정면(인강 시청 자세)을 너그럽게 순공으로 허용 */
  lectureMode: boolean;
  /** 집중 중(집중 phase && running)일 때만 경고 횟수·화면 인증을 센다 */
  focusRunning: boolean;
  /** 타이머 세션이 진행 중인지. false 가 되면(종료·취소) 카메라를 정리한다 */
  sessionActive: boolean;
  /**
   * 250ms 샘플 루프가 갱신하는 화면 인증 집계 숫자(비율 포함).
   * 영상·랜드마크는 전달하지 않는다. 종료 시 이 집계만으로 confirmed / pending 을 가른다.
   */
  onMetricsChange?: (agg: FocusAggregation) => void;
  /**
   * floating: 몰입 타이머(옵시디언 다크) 우상단의 작은 화면 인식 카드.
   * full(기본): 타이머 시작 전 화면 아래의 전체 패널.
   */
  variant?: 'full' | 'floating';
  /**
   * 딴짓 물체(휴대폰·리모컨/게임기·TV·공)가 연속 감지돼 자동 일시정지가 필요할 때 호출된다.
   * 집중 중(focusRunning)일 때만 호출된다.
   */
  onDistraction?: (info: DistractionTrigger) => void;
}

const EMPTY_COUNTERS: FocusAggregationCounters = {
  totalSamples: 0,
  focusSamples: 0,
  noFaceSamples: 0,
  warningSamples: 0,
  awayCount: 0,
  sampledMs: 0,
  focusDurationMs: 0,
};

/**
 * 공부 탭 화면 인증 — 웹캠 미리보기 + MediaPipe 고개 방향 판정.
 * - 카메라는 한 번 탭으로 켜고 끈다. 꺼도 타이머는 그대로 동작한다.
 * - '이 방향이 공부' 캘리브레이션은 선택(기본값만으로 바로 시작 가능)이다.
 * - 영상은 브라우저 안에서만 판정하고 저장·전송하지 않는다.
 */
export function FocusCameraPanel({
  lectureMode,
  focusRunning,
  sessionActive,
  onMetricsChange,
  variant = 'full',
  onDistraction,
}: FocusCameraPanelProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const landmarkerRef = useRef<FaceLandmarkerLike | null>(null);
  const runIdRef = useRef(0);
  // 기기 내 물체 감지 (딴짓 감지 → 자동 일시정지). 모델 로드 실패 시 null 로 조용히 폴백
  const objectProviderRef = useRef<ObjectDetectorProvider | null>(null);
  const objectLoadStartedRef = useRef(false);
  const objectDetectingRef = useRef(false);
  const objectTrackerRef = useRef<DistractionTrackerState>(createDistractionTracker());

  const [cameraOn, setCameraOn] = useState(false);
  const [starting, setStarting] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [aiState, setAiState] = useState<AiState>('idle');
  const [faceState, setFaceState] = useState<FaceState>(null);
  const [verdict, setVerdict] = useState<FocusPoseVerdict | null>(null);
  const [pose, setPose] = useState<Pose | null>(null);
  const [calibration, setCalibration] = useState<Pose | null>(null);
  const [warnCount, setWarnCount] = useState(0);
  const [awayCount, setAwayCount] = useState(0);
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [objectStatus, setObjectStatus] = useState<ObjectStatus>(null);

  const device = useMemo(() => {
    if (typeof navigator === 'undefined') return 'pc' as const;
    return detectDeviceKind(navigator.userAgent, navigator.maxTouchPoints ?? 0);
  }, []);

  // 검출 루프가 최신 props 를 읽도록 ref 로 동기화
  const lectureModeRef = useRef(lectureMode);
  lectureModeRef.current = lectureMode;
  const focusRunningRef = useRef(focusRunning);
  focusRunningRef.current = focusRunning;
  const sessionActiveRef = useRef(sessionActive);
  sessionActiveRef.current = sessionActive;
  const onMetricsChangeRef = useRef(onMetricsChange);
  onMetricsChangeRef.current = onMetricsChange;
  const onDistractionRef = useRef(onDistraction);
  onDistractionRef.current = onDistraction;

  // 화면 인증 집계 카운터 — 숫자만 메모리에 둔다 (영상·랜드마크 저장·전송 없음)
  const countersRef = useRef<FocusAggregationCounters>({ ...EMPTY_COUNTERS });
  const emitMetrics = useCallback(() => {
    onMetricsChangeRef.current?.(makeFocusAggregation(countersRef.current));
  }, []);

  const wasWarnRef = useRef(false);
  const prevSessionActiveRef = useRef(false);

  const stopCamera = useCallback(() => {
    runIdRef.current += 1;
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setCameraOn(false);
    setStarting(false);
    setFaceState(null);
    setVerdict(null);
    setPose(null);
    objectTrackerRef.current = createDistractionTracker();
    setObjectStatus(null);
  }, []);

  const startCamera = async () => {
    setCameraError(null);
    const md = navigator.mediaDevices as MediaDevices | undefined;
    if (!md || typeof md.getUserMedia !== 'function') {
      setCameraError('이 브라우저에서는 카메라를 쓸 수 없어요. 타이머만으로 계속 공부할 수 있어요.');
      return;
    }
    const runId = runIdRef.current + 1;
    runIdRef.current = runId;
    setStarting(true);
    try {
      const stream = await md.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false,
      });
      if (runId !== runIdRef.current) {
        // 기다리는 사이에 꺼 버렸으면 바로 정리
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      streamRef.current = stream;
      stream.getVideoTracks()[0]?.addEventListener('ended', () => stopCamera());
      setCameraOn(true);

      if (aiState !== 'ready') {
        setAiState('loading');
        try {
          landmarkerRef.current = await loadFaceLandmarker();
          if (runId === runIdRef.current) setAiState('ready');
        } catch {
          if (runId === runIdRef.current) setAiState('error');
        }
      }
    } catch (err) {
      const name = (err as { name?: string } | null)?.name ?? '';
      if (name === 'NotAllowedError' || name === 'SecurityError') {
        setCameraError('카메라 권한이 거부됐어요. 타이머만으로 계속 공부할 수 있어요.');
      } else if (name === 'NotFoundError' || name === 'OverconstrainedError') {
        setCameraError('카메라를 찾지 못했어요. 타이머만으로 계속 공부할 수 있어요.');
      } else if (name === 'NotReadableError') {
        setCameraError('다른 앱이 카메라를 쓰고 있어요. 잠시 후 다시 켜 주세요.');
      } else {
        setCameraError('카메라를 켜지 못했어요. 타이머만으로 계속 공부할 수 있어요.');
      }
    } finally {
      if (runId === runIdRef.current) setStarting(false);
    }
  };

  // 카메라가 켜져 <video> 가 그려진 뒤에 스트림을 연결한다 (미리보기 재생)
  useEffect(() => {
    if (!cameraOn) return;
    const video = videoRef.current;
    const stream = streamRef.current;
    if (!video || !stream) return;
    video.srcObject = stream;
    void video.play().catch(() => {
      // 자동재생이 막혀도 muted + playsInline 이면 대개 다음 프레임에 재생된다
    });
  }, [cameraOn]);

  // 고개 방향 판정 루프 — 카메라가 켜져 있는 동안만 돈다
  useEffect(() => {
    if (!cameraOn || aiState !== 'ready') return;
    const id = window.setInterval(() => {
      const video = videoRef.current;
      const landmarker = landmarkerRef.current;
      if (!video || !landmarker || video.readyState < 2 || video.videoWidth === 0) return;

      let result: { faceLandmarks?: FaceLandmark[][] };
      try {
        result = landmarker.detectForVideo(video, performance.now());
      } catch {
        return;
      }
      const landmarks = result.faceLandmarks?.[0];
      const counting = focusRunningRef.current;
      if (!landmarks || landmarks.length === 0) {
        setFaceState('none');
        setVerdict(null);
        setPose(null);
        wasWarnRef.current = false;
        if (counting) {
          // 얼굴 없음도 전체 샘플(분모)에는 포함하되, sampledMs 는 늘리지 않는다
          countersRef.current.totalSamples += 1;
          countersRef.current.noFaceSamples += 1;
          emitMetrics();
        }
        return;
      }

      const nextPose = poseFromLandmarks(landmarks);
      const nextVerdict = judgeFocusPose(nextPose, {
        device,
        lectureMode: lectureModeRef.current,
        calibration,
      });
      setFaceState('present');
      setPose(nextPose);
      setVerdict((prev) =>
        prev && prev.status === nextVerdict.status && prev.reason === nextVerdict.reason && prev.label === nextVerdict.label
          ? prev
          : nextVerdict,
      );

      if (counting) {
        // 얼굴 샘플을 잡은 틱 한 번 = DETECT_INTERVAL_MS 만큼 카메라 샘플링이 활성했던 시간.
        // 카메라 OFF·언마운트 중에는 루프가 돌지 않고, 얼굴 없음 틱은 위에서 먼저 빠지므로
        // sampledMs 는 얼굴 샘플을 실제로 잡은 동안에만 늘어난다.
        countersRef.current.totalSamples += 1;
        countersRef.current.sampledMs += DETECT_INTERVAL_MS;
        if (nextVerdict.status === 'focus') {
          countersRef.current.focusSamples += 1;
        } else {
          countersRef.current.warningSamples += 1;
        }
        emitMetrics();

        if (nextVerdict.status === 'focus') {
          wasWarnRef.current = false;
        } else if (!wasWarnRef.current) {
          wasWarnRef.current = true;
          setWarnCount((n) => n + 1);
        }
      } else {
        wasWarnRef.current = false;
      }
    }, DETECT_INTERVAL_MS);
    return () => window.clearInterval(id);
  }, [cameraOn, aiState, calibration, device, emitMetrics]);

  // 순공 시간 누적 — 집중 phase && running 동안 흐른 시간을 250ms 마다 더한다 (카메라 OFF 여도 흐름)
  useEffect(() => {
    if (!sessionActive) return;
    let last = performance.now();
    const id = window.setInterval(() => {
      const now = performance.now();
      const delta = Math.max(0, now - last);
      last = now;
      if (focusRunningRef.current) {
        countersRef.current.focusDurationMs += delta;
        emitMetrics();
      }
    }, DETECT_INTERVAL_MS);
    return () => window.clearInterval(id);
  }, [sessionActive, emitMetrics]);

  // 모바일 탭/앱 이탈 감지 — 세션 중에만 센다
  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === 'hidden' && sessionActiveRef.current) {
        setAwayCount((n) => n + 1);
        countersRef.current.awayCount += 1;
        emitMetrics();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [emitMetrics]);

  // 세션 상태 변화: 새 세션이면 카운터 초기화, 세션이 끝나면(종료·취소) 카메라 정리
  useEffect(() => {
    const prev = prevSessionActiveRef.current;
    prevSessionActiveRef.current = sessionActive;
    if (prev && !sessionActive) {
      stopCamera();
    }
    if (sessionActive && !prev) {
      wasWarnRef.current = false;
      setWarnCount(0);
      setAwayCount(0);
      countersRef.current = { ...EMPTY_COUNTERS };
      emitMetrics();
    }
  }, [sessionActive, stopCamera, emitMetrics]);

  // 물체 감지기 로드 — 카메라를 처음 켤 때 한 번만 시도, 실패하면 null 로 조용히 폴백
  useEffect(() => {
    if (!cameraOn || objectProviderRef.current || objectLoadStartedRef.current) return;
    objectLoadStartedRef.current = true;
    void loadObjectDetector().then((provider) => {
      objectProviderRef.current = provider;
      if (!provider) objectLoadStartedRef.current = false; // 다음에 카메라를 켤 때 다시 시도
    });
  }, [cameraOn]);

  // 물체 감지 루프 — 1초 간격 비동기 실행 (타이머 1초 틱과 분리). 카메라 OFF 면 돌지 않는다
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
        if (result.shouldPause && result.trigger && focusRunningRef.current) {
          onDistractionRef.current?.(result.trigger);
        }
      });
    }, OBJECT_DETECT_INTERVAL_MS);
    return () => window.clearInterval(id);
  }, [cameraOn]);

  // 언마운트 시 트랙·물체 감지기 정리
  useEffect(() => {
    return () => {
      runIdRef.current += 1;
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
      objectProviderRef.current?.close?.();
      objectProviderRef.current = null;
    };
  }, []);

  const toggleCamera = () => {
    if (cameraOn || starting) stopCamera();
    else void startCamera();
  };

  const handleCalibrate = () => {
    if (!pose) return;
    setCalibration({ yaw: pose.yaw, pitch: pose.pitch });
  };

  const verdictTone = (() => {
    if (aiState === 'loading') return 'bg-ink/75 text-white';
    if (aiState === 'error') return 'bg-danger text-white';
    if (faceState === 'none') return 'bg-ink/75 text-white';
    if (verdict?.status === 'focus') return 'bg-okay text-white';
    if (verdict?.status === 'warn') return 'bg-warn text-white';
    return 'bg-ink/75 text-white';
  })();

  const verdictText = (() => {
    if (aiState === 'loading') return 'AI 준비 중…';
    if (aiState === 'error') return 'AI 판정을 못 켰어요 · 타이머는 OK';
    if (faceState === 'none') return '자리 비움 · 얼굴이 안 보여요';
    if (verdict) return verdict.label;
    return '고개 방향 확인 중…';
  })();

  // ── floating: 몰입 타이머 우상단 작은 카메라 카드 ─────────────────────────
  if (variant === 'floating') {
    const statusLabel = cameraOn
      ? '화면 인식 ON · 저장 안 함'
      : starting
        ? '카메라 켜는 중…'
        : '화면 인식 OFF · 탭해서 켜기';
    return (
      <div className="flex flex-col items-end gap-1.5" data-testid="focus-camera-floating">
        <button
          type="button"
          onClick={toggleCamera}
          disabled={starting && !cameraOn}
          aria-label={cameraOn ? '화면 인식 끄기' : '화면 인식 켜기'}
          data-testid="camera-toggle"
          className="relative block h-[128px] w-[100px] overflow-hidden rounded-[18px] border border-[#27332E] bg-[#121A17] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#34D399]"
        >
          {cameraOn ? (
            <video
              ref={videoRef}
              className="h-full w-full -scale-x-100 object-cover"
              autoPlay
              playsInline
              muted
              data-testid="camera-preview"
            />
          ) : (
            <span
              aria-hidden="true"
              className="absolute inset-0 block"
              style={{ background: 'radial-gradient(120% 90% at 82% 8%, #3B3220 0%, #1C231E 55%, #0F1512 100%)' }}
            >
              <span className="absolute right-3 top-8 h-8 w-8 rounded-full bg-[#0B110E]" />
              <span className="absolute -right-3 bottom-0 h-12 w-16 rounded-t-[26px] bg-[#0B110E]" />
              <span className="absolute bottom-2.5 left-2 h-7 w-11 -rotate-6 rounded-[3px] bg-[#E7E2D4] shadow" />
              <span className="absolute bottom-[22px] left-3.5 h-[1.5px] w-8 -rotate-6 bg-[#B7B09E]" />
              <span className="absolute bottom-[17px] left-3.5 h-[1.5px] w-7 -rotate-6 bg-[#C9C2B1]" />
            </span>
          )}
          {/* 화면 인식 프레임 모서리 */}
          <span className="pointer-events-none absolute left-1.5 top-1.5 h-3.5 w-3.5 rounded-tl-[5px] border-l-2 border-t-2 border-[#34D399]" />
          <span className="pointer-events-none absolute right-1.5 top-1.5 h-3.5 w-3.5 rounded-tr-[5px] border-r-2 border-t-2 border-[#34D399]" />
          <span className="pointer-events-none absolute bottom-1.5 left-1.5 h-3.5 w-3.5 rounded-bl-[5px] border-b-2 border-l-2 border-[#34D399]" />
          <span className="pointer-events-none absolute bottom-1.5 right-1.5 h-3.5 w-3.5 rounded-br-[5px] border-b-2 border-r-2 border-[#34D399]" />
        </button>
        <p className="flex items-center gap-1.5 whitespace-nowrap text-[11px] font-semibold leading-none text-[#93A69D]">
          <span
            aria-hidden="true"
            className={`h-1.5 w-1.5 rounded-full ${cameraOn ? 'bg-[#34D399]' : 'bg-[#5C6B65]'}`}
          />
          {statusLabel}
        </p>
        {cameraOn && (
          <p className="whitespace-nowrap text-[10px] font-medium leading-none text-[#6F837A]" data-testid="focus-verdict-line">
            {verdictText}
          </p>
        )}
        {cameraOn && objectStatus && (
          <span
            className={`inline-flex items-center whitespace-nowrap rounded-full px-2 py-1 text-[10px] font-bold leading-none ${
              objectStatus === 'book' ? 'bg-[#10241D] text-[#34D399]' : 'bg-[#2A2110] text-[#E8B45C]'
            }`}
            data-testid="object-status-pill"
          >
            {OBJECT_STATUS_LABEL[objectStatus]}
          </span>
        )}
        {cameraError && (
          <p className="max-w-[150px] text-right text-[10px] font-medium leading-snug text-[#E8B45C]">{cameraError}</p>
        )}
      </div>
    );
  }

  return (
    <section className="card card-pad" data-testid="focus-camera-panel">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="section-title">화면 인증</h2>
          <p className="mt-1 text-[13px] font-medium text-muted">{PRIVACY_COPY.cameraSubtitle}</p>
        </div>
        <button
          type="button"
          className={`shrink-0 !min-h-[48px] !px-4 !py-2.5 !text-[14px] ${cameraOn ? 'btn-ghost' : 'btn-primary'}`}
          onClick={toggleCamera}
          disabled={starting && !cameraOn}
          data-testid="camera-toggle"
        >
          {starting ? '카메라 켜는 중…' : cameraOn ? '웹캠 끄기' : '웹캠 켜기'}
        </button>
      </div>

      {cameraError && (
        <p className="mt-3 rounded-2xl bg-danger-soft px-4 py-3 text-[14px] font-medium text-danger" data-testid="camera-error">
          {cameraError}
        </p>
      )}

      {cameraOn ? (
        <>
          <div className="relative mt-4 overflow-hidden rounded-2xl bg-slate-900" style={{ aspectRatio: '4 / 3' }}>
            <video
              ref={videoRef}
              className="h-full w-full -scale-x-100 object-cover"
              autoPlay
              playsInline
              muted
              data-testid="camera-preview"
            />
            <div className="absolute inset-x-3 top-3 flex flex-wrap items-start justify-between gap-1.5">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[13px] font-bold shadow ${verdictTone}`}
                data-testid="focus-verdict"
              >
                {verdictText}
              </span>
              {lectureMode && (
                <span className="rounded-full bg-info px-3 py-1.5 text-[13px] font-bold text-white shadow">
                  PC 인강 모드
                </span>
              )}
            </div>
          </div>

          <button
            type="button"
            className="privacy-link -ml-4 mt-1 text-left"
            onClick={() => setPrivacyOpen(true)}
            data-testid="camera-privacy-note"
          >
            {PRIVACY_COPY.summaryLine}
          </button>
          <button
            type="button"
            className="privacy-link -ml-4 mt-0.5 text-left !text-mint-dark"
            onClick={() => setGuideOpen(true)}
            data-testid="camera-guide-open"
          >
            {STUDY_GUIDE_COPY.openShort} ›
          </button>

          {objectStatus && (
            <div className="mt-1">
              <span
                className={`inline-flex items-center rounded-full px-3 py-1.5 text-[12px] font-bold leading-none ${
                  objectStatus === 'book' ? 'bg-okay-soft text-okay-dark' : 'bg-warn-soft text-warn-dark'
                }`}
                data-testid="object-status-pill-full"
              >
                {OBJECT_STATUS_LABEL[objectStatus]}
              </span>
            </div>
          )}

          {aiState === 'error' && (
            <p className="mt-1 text-[13px] font-medium text-warn-dark">
              AI 모델을 불러오지 못했어요. 타이머는 그대로 쓸 수 있고, 끝나면 확인 대기로 적립돼요.
            </p>
          )}

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <div className="num text-[13px] font-medium text-muted" data-testid="pose-readout">
              {pose
                ? `좌우 ${pose.yaw >= 0 ? '+' : ''}${pose.yaw.toFixed(2)} · 상하 ${pose.pitch.toFixed(2)}`
                : '얼굴이 잡히면 방향이 표시돼요'}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                className="btn-ghost !min-h-[40px] !px-3 !py-2 !text-[13px]"
                onClick={handleCalibrate}
                disabled={!pose}
                data-testid="calibrate-pose"
              >
                이 방향이 공부
              </button>
              {calibration && (
                <button
                  type="button"
                  className="btn-soft !min-h-[40px] !px-3 !py-2 !text-[13px]"
                  onClick={() => setCalibration(null)}
                  data-testid="reset-calibration"
                >
                  초기화
                </button>
              )}
            </div>
          </div>

          {calibration && (
            <p className="mt-2 text-[13px] font-medium text-mint-dark" data-testid="calibration-note">
              기준 저장됨 · 좌우 {calibration.yaw >= 0 ? '+' : ''}
              {calibration.yaw.toFixed(2)}, 상하 {calibration.pitch.toFixed(2)} 주변을 순공으로 봐요
            </p>
          )}

          {sessionActive && (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <span className="chip bg-slate-100 text-subink" data-testid="warn-count">
                정면 경고 {warnCount}회
              </span>
              <span
                className={`chip ${awayCount > 0 ? 'bg-warn-soft text-warn-dark' : 'bg-slate-100 text-subink'}`}
                data-testid="away-count"
              >
                앱 이탈 {awayCount}회
              </span>
            </div>
          )}
        </>
      ) : (
        <div className="mt-4 rounded-2xl bg-slate-50 px-4 py-4" data-testid="camera-off-guide">
          <p className="text-[14px] font-bold leading-relaxed text-ink" data-testid="camera-guide-framing">
            {STUDY_GUIDE_COPY.framingLine}
          </p>
          <p className="mt-1 text-[13px] font-semibold leading-relaxed text-subink" data-testid="camera-guide-stop">
            {STUDY_GUIDE_COPY.stopLine}
          </p>
          <p className="mt-2.5 text-[13px] font-medium leading-relaxed text-muted">
            켜 두고 공부한 만큼 화면 인증으로 인정돼요. 꺼 두고 타이머만 써도 돼요.
          </p>
          <p className="mt-1 text-[13px] font-medium leading-relaxed text-muted">
            기본은 아래(책)·옆 = 순공, 정면 = 경고예요. PC 인강 모드면 정면도 OK예요.
          </p>
          <button type="button" className="privacy-link -ml-4 mt-1.5" onClick={() => setPrivacyOpen(true)}>
            {PRIVACY_COPY.summaryLine}
          </button>
        </div>
      )}

      <PrivacySheet open={privacyOpen} onClose={() => setPrivacyOpen(false)} />
      <StudyGuideSheet open={guideOpen} onClose={() => setGuideOpen(false)} />
    </section>
  );
}
