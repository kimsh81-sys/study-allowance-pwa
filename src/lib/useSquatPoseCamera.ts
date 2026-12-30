// 공부하면 용돈줌 — 스쿼트 카메라 자세 판독 훅 v2.0.5
//
// · getUserMedia(user, audio:false)로 카메라를 켜고, <video>에 붙여 PoseLandmarker로 프레임을 판독한다.
// · 판독은 전부 기기 안에서만 실행한다. 영상·랜드마크는 저장하거나 외부로 보내지 않는다.
// · 모델: public/mediapipe/pose_landmarker_lite.task + public/mediapipe/wasm/* (정적 번들)
// · 모델 로드 실패/카메라 권한 거부 → 짧은 에러 배너 + 수동 기록 폴백.
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  POSE_SKELETON_CONNECTIONS,
  SQUAT_VISIBILITY_MIN,
  createSquatPoseState,
  evaluateSquatFrame,
  loadSquatPoseLandmarker,
  type PoseLandmark,
  type SquatPoseLandmarker,
  type SquatPoseState,
} from './squatPose';

export const SQUAT_POSE_INTERVAL_MS = 100;

export type SquatCameraStatus = 'off' | 'starting' | 'on';
export type SquatModelStatus = 'idle' | 'loading' | 'ready' | 'error';

export const SQUAT_CAMERA_ERROR_COPY = {
  camera: '카메라를 켤 수 없어요',
  model: '자세 판독을 불러오지 못했어요',
  fallback: '수동 기록을 써 주세요',
  loading: '준비 중…',
} as const;

export interface SquatPoseCameraController {
  status: SquatCameraStatus;
  modelStatus: SquatModelStatus;
  error: string | null;
  cue: string;
  angleLabel: string | null;
  /** 카운트가 한 번 늘 때마다 +1 — '+1' 토스트 표시용 */
  countTick: number;
  videoRef: React.RefObject<HTMLVideoElement>;
  canvasRef: React.RefObject<HTMLCanvasElement>;
  start: () => void;
  stop: () => void;
}

function vis(lm: PoseLandmark | undefined): number {
  if (!lm) return 0;
  return typeof lm.visibility === 'number' && Number.isFinite(lm.visibility) ? lm.visibility : 1;
}

/**
 * 스쿼트 자세 판독 카메라 훅.
 * @param onCount 다운→스탠딩 전환이 카운트 될 때 한 번 호출된다 (부모 reps +1)
 */
export function useSquatPoseCamera(onCount: () => void): SquatPoseCameraController {
  const [status, setStatus] = useState<SquatCameraStatus>('off');
  const [modelStatus, setModelStatus] = useState<SquatModelStatus>('idle');
  const [error, setError] = useState<string | null>(null);
  const [poseView, setPoseView] = useState<{ cue: string; angleLabel: string | null }>({
    cue: '',
    angleLabel: null,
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

  const drawSkeleton = useCallback((landmarks: PoseLandmark[] | null) => {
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
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (!landmarks) return;

    const vw = video.videoWidth || 640;
    const vh = video.videoHeight || 480;
    const scale = Math.min(canvas.width / vw, canvas.height / vh);
    const dw = vw * scale;
    const dh = vh * scale;
    const ox = (canvas.width - dw) / 2;
    const oy = (canvas.height - dh) / 2;
    // <video>는 CSS로 좌우 반전(거울)하므로 스켈레톤도 x를 뒤집어 맞춘다
    const px = (lm: PoseLandmark) => ox + (1 - lm.x) * dw;
    const py = (lm: PoseLandmark) => oy + lm.y * dh;

    ctx.lineWidth = Math.max(2, 2 * dpr);
    ctx.strokeStyle = 'rgba(52, 211, 153, 0.85)';
    ctx.fillStyle = 'rgba(52, 211, 153, 0.95)';
    for (const [a, b] of POSE_SKELETON_CONNECTIONS) {
      const la = landmarks[a];
      const lb = landmarks[b];
      if (vis(la) < SQUAT_VISIBILITY_MIN || vis(lb) < SQUAT_VISIBILITY_MIN) continue;
      ctx.beginPath();
      ctx.moveTo(px(la), py(la));
      ctx.lineTo(px(lb), py(lb));
      ctx.stroke();
    }
    for (const idx of [11, 12, 23, 24, 25, 26, 27, 28]) {
      const lm = landmarks[idx];
      if (vis(lm) < SQUAT_VISIBILITY_MIN) continue;
      ctx.beginPath();
      ctx.arc(px(lm), py(lm), 3 * dpr, 0, Math.PI * 2);
      ctx.fill();
    }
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
    setPoseView({ cue: '', angleLabel: null });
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
        setError(`${SQUAT_CAMERA_ERROR_COPY.camera} · ${SQUAT_CAMERA_ERROR_COPY.fallback}`);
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
        setError(`${SQUAT_CAMERA_ERROR_COPY.model} · ${SQUAT_CAMERA_ERROR_COPY.fallback}`);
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
    setPoseView({ cue: '', angleLabel: null });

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
      const result = evaluateSquatFrame(poseStateRef.current, landmarks, performance.now());
      poseStateRef.current = result.state;
      drawSkeleton(landmarks);
      setPoseView((prev) =>
        prev.cue === result.cue && prev.angleLabel === result.angleLabel
          ? prev
          : { cue: result.cue, angleLabel: result.angleLabel },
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
    countTick,
    videoRef,
    canvasRef,
    start,
    stop,
  };
}
