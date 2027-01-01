// 공부하면 용돈줌 — 스쿼트 카메라 자세 판독 훅 v2.0.5 (v2.0.13 졸라맨 스켈레톤)
//
// · getUserMedia(user, audio:false)로 카메라를 켜고, <video>에 붙여 PoseLandmarker로 프레임을 판독한다.
// · 판독은 전부 기기 안에서만 실행한다. 영상·랜드마크는 저장하거나 외부로 보내지 않는다.
// · 모델: public/mediapipe/pose_landmarker_lite.task + public/mediapipe/wasm/* (정적 번들)
// · 모델 로드 실패/카메라 권한 거부 → 짧은 에러 배너 표시(수동 기록 없음 — 카메라 자동 인식만).
// · v2.0.13: 판독한 33개 랜드마크를 drawSquatSkeleton(순수 헬퍼)으로 그려
//   카메라 화면 위에 얼굴 원 + 몸통 + 팔·다리 관절 졸라맨을 실시간 오버레이한다.
//   (object-cover 잘림 보정 · 전면 미러링 · 상태별 색상은 squatSkeleton.ts 가 담당)
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  createSquatPoseState,
  evaluateSquatFrame,
  loadSquatPoseLandmarker,
  type PoseLandmark,
  type SquatPoseLandmarker,
  type SquatPoseState,
  type SquatPoseStatus,
} from './squatPose';
import { drawSquatSkeleton } from './squatSkeleton';
import { useCameraDevice } from './cameraDevice';

export const SQUAT_POSE_INTERVAL_MS = 100;

export type SquatCameraStatus = 'off' | 'starting' | 'on';
export type SquatModelStatus = 'idle' | 'loading' | 'ready' | 'error';

export const SQUAT_CAMERA_ERROR_COPY = {
  camera: '카메라를 켤 수 없어요',
  cameraHint: '카메라 권한을 확인해 주세요',
  model: '자세 판독을 불러오지 못했어요',
  modelHint: '잠시 뒤 다시 시도해 주세요',
  loading: '준비 중…',
} as const;

export interface SquatPoseCameraController {
  status: SquatCameraStatus;
  modelStatus: SquatModelStatus;
  error: string | null;
  cue: string;
  angleLabel: string | null;
  /** v2.0.20 — 현재 자세 판독 상태(no_body · idle · standing · down). 모델 준비 전에는 null */
  poseStatus: SquatPoseStatus | null;
  /** 카운트가 한 번 늘 때마다 +1 — '+1' 토스트 표시용 */
  countTick: number;
  videoRef: React.RefObject<HTMLVideoElement>;
  canvasRef: React.RefObject<HTMLCanvasElement>;
  start: () => void;
  stop: () => void;
}

/**
 * 스쿼트 자세 판독 카메라 훅.
 * @param onCount 다운→스탠딩 전환이 카운트 될 때 한 번 호출된다 (부모 reps +1)
 */
export function useSquatPoseCamera(onCount: () => void): SquatPoseCameraController {
  // v2.0.24 — 공부 화면과 공유하는 판정 기기(없으면 phone_tablet 기준 그대로)
  const deviceKind = useCameraDevice();
  const deviceKindRef = useRef(deviceKind ?? 'phone_tablet');
  deviceKindRef.current = deviceKind ?? 'phone_tablet';
  const [status, setStatus] = useState<SquatCameraStatus>('off');
  const [modelStatus, setModelStatus] = useState<SquatModelStatus>('idle');
  const [error, setError] = useState<string | null>(null);
  const [poseView, setPoseView] = useState<{
    cue: string;
    angleLabel: string | null;
    status: SquatPoseStatus | null;
  }>({
    cue: '',
    angleLabel: null,
    status: null,
  });
  const [countTick, setCountTick] = useState(0);

  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const statusRef = useRef<SquatCameraStatus>('off');
  const sessionRef = useRef(0);
  const loopRef = useRef<number | null>(null);
  const landmarkerRef = useRef<SquatPoseLandmarker | null>(null);
  const poseStateRef = useRef<SquatPoseState>(createSquatPoseState());
  const lastVideoTimeRef = useRef(-1);
  const onCountRef = useRef(onCount);
  onCountRef.current = onCount;

  const drawSkeleton = useCallback((landmarks: PoseLandmark[] | null, poseStatus: SquatPoseStatus) => {
    const canvas = canvasRef.current;
    const video = videoRef.current;
    if (!canvas || !video) return;
    const cw = canvas.clientWidth;
    const ch = canvas.clientHeight;
    if (cw === 0 || ch === 0) return;
    const dpr = Math.min(2, (typeof window !== 'undefined' && window.devicePixelRatio) || 1);
    const targetW = Math.round(cw * dpr);
    const targetH = Math.round(ch * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    // 졸라맨 스켈레톤 — <video> object-cover 잘림 + 전면 미러링을 보정해 그린다
    drawSquatSkeleton(ctx, landmarks, {
      status: poseStatus,
      videoWidth: video.videoWidth || 640,
      videoHeight: video.videoHeight || 480,
      width: cw,
      height: ch,
      pixelWidth: canvas.width,
      pixelHeight: canvas.height,
      dpr,
      mirrored: true,
    });
  }, []);

  const stop = useCallback(() => {
    sessionRef.current += 1;
    if (loopRef.current !== null) {
      window.clearInterval(loopRef.current);
      loopRef.current = null;
    }
    const stream = streamRef.current;
    streamRef.current = null;
    stream?.getTracks().forEach((t) => t.stop());
    const video = videoRef.current;
    if (video) {
      try {
        video.pause();
      } catch {
        // pause 실패는 무시
      }
      video.srcObject = null;
    }
    lastVideoTimeRef.current = -1;
    poseStateRef.current = createSquatPoseState();
    statusRef.current = 'off';
    setStatus('off');
    setModelStatus('idle');
    setError(null);
    setPoseView({ cue: '', angleLabel: null, status: null });
  }, []);

  const start = useCallback(() => {
    if (statusRef.current !== 'off') return;
    const session = ++sessionRef.current;
    statusRef.current = 'starting';
    setStatus('starting');
    setError(null);

    // 1) 카메라
    (async () => {
      try {
        const md = typeof navigator !== 'undefined' ? navigator.mediaDevices : undefined;
        if (!md || typeof md.getUserMedia !== 'function') throw new Error('no camera api');
        const stream = await md.getUserMedia({
          video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
          audio: false,
        });
        if (sessionRef.current !== session) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        statusRef.current = 'on';
        setStatus('on');
      } catch {
        if (sessionRef.current !== session) return;
        statusRef.current = 'off';
        setStatus('off');
        setModelStatus('idle');
        setError(`${SQUAT_CAMERA_ERROR_COPY.camera} · ${SQUAT_CAMERA_ERROR_COPY.cameraHint}`);
      }
    })();

    // 2) 자세 판독 모델 (정적 번들에서 로드, 한 번만)
    if (landmarkerRef.current) {
      setModelStatus('ready');
      return;
    }
    setModelStatus('loading');
    loadSquatPoseLandmarker()
      .then((landmarker) => {
        landmarkerRef.current = landmarker;
        if (sessionRef.current !== session) return;
        setModelStatus('ready');
      })
      .catch(() => {
        if (sessionRef.current !== session) return;
        setModelStatus('error');
        setError(`${SQUAT_CAMERA_ERROR_COPY.model} · ${SQUAT_CAMERA_ERROR_COPY.modelHint}`);
      });
  }, []);

  // 카메라가 켜지면 <video>에 스트림을 붙이고 판독 루프를 돌린다
  useEffect(() => {
    if (status !== 'on') return;
    const video = videoRef.current;
    const stream = streamRef.current;
    if (!video || !stream) return;
    video.srcObject = stream;
    const played = video.play();
    if (played && typeof (played as Promise<void>).catch === 'function') {
      (played as Promise<void>).catch(() => {});
    }
    poseStateRef.current = createSquatPoseState();
    lastVideoTimeRef.current = -1;
    setPoseView({ cue: '', angleLabel: null, status: null });

    const step = () => {
      const v = videoRef.current;
      const landmarker = landmarkerRef.current;
      if (!v || !landmarker) return;
      if (v.readyState < 2 || v.videoWidth === 0) return;
      if (v.currentTime === lastVideoTimeRef.current) return;
      lastVideoTimeRef.current = v.currentTime;
      let landmarks: PoseLandmark[] | null = null;
      try {
        landmarks = landmarker.detect(v, performance.now());
      } catch {
        return;
      }
      const result = evaluateSquatFrame(poseStateRef.current, landmarks, performance.now(), {
        deviceKind: deviceKindRef.current,
      });
      poseStateRef.current = result.state;
      drawSkeleton(landmarks, result.status);
      setPoseView((prev) =>
        prev.cue === result.cue && prev.angleLabel === result.angleLabel && prev.status === result.status
          ? prev
          : { cue: result.cue, angleLabel: result.angleLabel, status: result.status },
      );
      if (result.counted) {
        setCountTick((n) => n + 1);
        onCountRef.current();
      }
    };

    loopRef.current = window.setInterval(step, SQUAT_POSE_INTERVAL_MS);
    return () => {
      if (loopRef.current !== null) {
        window.clearInterval(loopRef.current);
        loopRef.current = null;
      }
    };
  }, [status, drawSkeleton]);

  // 언마운트 시 카메라 정리
  useEffect(
    () => () => {
      sessionRef.current += 1;
      if (loopRef.current !== null) window.clearInterval(loopRef.current);
      streamRef.current?.getTracks().forEach((t) => t.stop());
    },
    [],
  );

  const cue =
    modelStatus === 'ready'
      ? poseView.cue
      : modelStatus === 'loading' || modelStatus === 'idle'
        ? SQUAT_CAMERA_ERROR_COPY.loading
        : '';

  return {
    status,
    modelStatus,
    error,
    cue,
    angleLabel: modelStatus === 'ready' ? poseView.angleLabel : null,
    poseStatus: modelStatus === 'ready' ? poseView.status : null,
    countTick,
    videoRef,
    canvasRef,
    start,
    stop,
  };
}
