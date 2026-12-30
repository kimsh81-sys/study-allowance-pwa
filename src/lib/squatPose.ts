// 공부하면 용돈줌 — 온디바이스 스쿼트 자세 판독 v2.0.5
//
// · 기기 안에서만 실행한다. MediaPipe Tasks Vision PoseLandmarker(pose_landmarker_lite.task)를
//   정적 번들(public/mediapipe/)에서 불러온다 — 외부 서버 전송 없음, 영상 저장 없음.
// · 무릎 각도: 좌/우 엉덩이(23/24) - 무릎(25/26) - 발목(27/28). visibility >= 0.45 인 쪽 우선,
//   양쪽 다 보이면 평균. 전신(어깨·엉덩이·무릎·발목)이 보이지 않으면 카운트하지 않는다.
// · 상태머신: 'idle' | 'standing' | 'down'
//     - standing: 무릎 각도 >= 155°
//     - down:     무릎 각도 <= 105°
//     - down → standing 전환 시 1회 카운트(+1), 최소 쿨다운 450ms
// 이 파일의 순수 로직은 단위 테스트(tests/squatPose.test.ts)로 검증한다.

export interface PoseLandmark {
  x: number;
  y: number;
  z?: number;
  visibility?: number;
}

export const SQUAT_VISIBILITY_MIN = 0.45;
export const SQUAT_STANDING_ANGLE = 155;
export const SQUAT_DOWN_ANGLE = 105;
export const SQUAT_COUNT_COOLDOWN_MS = 450;

/** PoseLandmarker 33개 랜드마크 인덱스(전신 기준) */
export const POSE_LANDMARK = {
  leftShoulder: 11,
  rightShoulder: 12,
  leftHip: 23,
  rightHip: 24,
  leftKnee: 25,
  rightKnee: 26,
  leftAnkle: 27,
  rightAnkle: 28,
} as const;

export type SquatPhase = 'idle' | 'standing' | 'down';
export type SquatPoseStatus = 'no_body' | SquatPhase;

export const SQUAT_POSE_COPY = {
  standing: '서 있음',
  down: '앉음! 올라오세요',
  noBody: '전신이 보이게',
  idle: '자세를 보고 있어요',
  anglePrefix: '무릎',
  count: '+1',
} as const;

export function formatKneeAngleLabel(angle: number): string {
  return `${SQUAT_POSE_COPY.anglePrefix} ${Math.round(angle)}°`;
}

function visibilityOf(lm: PoseLandmark | undefined): number {
  if (!lm) return 0;
  return typeof lm.visibility === 'number' && Number.isFinite(lm.visibility) ? lm.visibility : 1;
}

function isVisible(lm: PoseLandmark | undefined, min = SQUAT_VISIBILITY_MIN): boolean {
  return !!lm && visibilityOf(lm) >= min;
}

/** b(무릎)를 꼭짓점으로 a(엉덩이)·c(발목) 사이의 각도(도). 길이 0이면 null */
export function angleBetweenJointsDegrees(
  a: Pick<PoseLandmark, 'x' | 'y'> | undefined,
  b: Pick<PoseLandmark, 'x' | 'y'> | undefined,
  c: Pick<PoseLandmark, 'x' | 'y'> | undefined,
): number | null {
  if (!a || !b || !c) return null;
  const v1x = a.x - b.x;
  const v1y = a.y - b.y;
  const v2x = c.x - b.x;
  const v2y = c.y - b.y;
  const n1 = Math.hypot(v1x, v1y);
  const n2 = Math.hypot(v2x, v2y);
  if (n1 < 1e-6 || n2 < 1e-6) return null;
  const cos = Math.max(-1, Math.min(1, (v1x * v2x + v1y * v2y) / (n1 * n2)));
  return (Math.acos(cos) * 180) / Math.PI;
}

function sideKneeAngle(landmarks: PoseLandmark[], hip: number, knee: number, ankle: number): number | null {
  const h = landmarks[hip];
  const k = landmarks[knee];
  const a = landmarks[ankle];
  if (!isVisible(h) || !isVisible(k) || !isVisible(a)) return null;
  return angleBetweenJointsDegrees(h, k, a);
}

/**
 * 좌/우 무릎 각도(도)를 계산한다.
 * visibility >= 0.45 인 쪽을 쓰고, 양쪽 다 보이면 평균. 아무 쪽도 안 보이면 null.
 */
export function calcKneeAngle(landmarks: PoseLandmark[] | null | undefined): number | null {
  if (!landmarks || landmarks.length <= POSE_LANDMARK.rightAnkle) return null;
  const left = sideKneeAngle(landmarks, POSE_LANDMARK.leftHip, POSE_LANDMARK.leftKnee, POSE_LANDMARK.leftAnkle);
  const right = sideKneeAngle(landmarks, POSE_LANDMARK.rightHip, POSE_LANDMARK.rightKnee, POSE_LANDMARK.rightAnkle);
  if (left !== null && right !== null) return (left + right) / 2;
  return left ?? right ?? null;
}

/** 전신(한쪽이라도 어깨·엉덩이·무릎·발목이 모두 보임)이 화면에 들어왔는지 */
export function hasFullBody(landmarks: PoseLandmark[] | null | undefined): boolean {
  if (!landmarks || landmarks.length <= POSE_LANDMARK.rightAnkle) return false;
  const leftChain = [
    POSE_LANDMARK.leftShoulder,
    POSE_LANDMARK.leftHip,
    POSE_LANDMARK.leftKnee,
    POSE_LANDMARK.leftAnkle,
  ];
  const rightChain = [
    POSE_LANDMARK.rightShoulder,
    POSE_LANDMARK.rightHip,
    POSE_LANDMARK.rightKnee,
    POSE_LANDMARK.rightAnkle,
  ];
  const chainVisible = (chain: readonly number[]) => chain.every((i) => isVisible(landmarks[i]));
  return chainVisible(leftChain) || chainVisible(rightChain);
}

export interface SquatPoseState {
  phase: SquatPhase;
  /** 이 상태머신에서 누적한 스쿼트 횟수 */
  reps: number;
  /** 마지막으로 카운트한 시각(ms) — 쿨다운 판단용 */
  lastCountAt: number | null;
  lastAngle: number | null;
}

export interface SquatFrameResult {
  state: SquatPoseState;
  status: SquatPoseStatus;
  counted: boolean;
  angle: number | null;
  cue: string;
  angleLabel: string | null;
}

export function createSquatPoseState(): SquatPoseState {
  return { phase: 'idle', reps: 0, lastCountAt: null, lastAngle: null };
}

function cueForStatus(status: SquatPoseStatus): string {
  if (status === 'no_body') return SQUAT_POSE_COPY.noBody;
  if (status === 'standing') return SQUAT_POSE_COPY.standing;
  if (status === 'down') return SQUAT_POSE_COPY.down;
  return SQUAT_POSE_COPY.idle;
}

/**
 * 한 프레임의 랜드마크를 평가해 상태머신을 진행한다 (원본 state 는 바꾸지 않는다).
 * · 전신이 보이지 않거나 무릎 각도를 못 구하면: 'no_body' + '전신이 보이게', 카운트 없음, phase 'idle'.
 * · 각도 >= 155: phase 'standing'. 직전이 'down' 이고 쿨다운(450ms)을 지났으면 +1 카운트.
 * · 각도 <= 105: phase 'down'.
 * · 그 사이(105~155): 히스테리시스 — 직전 phase 를 유지한다(얕은 굽힘은 카운트하지 않는다).
 */
export function evaluateSquatFrame(
  state: SquatPoseState,
  landmarks: PoseLandmark[] | null | undefined,
  nowMs: number,
): SquatFrameResult {
  const now = Number.isFinite(nowMs) ? nowMs : 0;
  const angle = hasFullBody(landmarks) ? calcKneeAngle(landmarks) : null;
  if (angle === null) {
    return {
      state: { ...state, phase: 'idle', lastAngle: null },
      status: 'no_body',
      counted: false,
      angle: null,
      cue: cueForStatus('no_body'),
      angleLabel: null,
    };
  }

  let phase: SquatPhase = state.phase;
  let reps = state.reps;
  let lastCountAt = state.lastCountAt;
  let counted = false;

  if (angle >= SQUAT_STANDING_ANGLE) {
    if (phase === 'down') {
      const cooldownOk = lastCountAt === null || now - lastCountAt >= SQUAT_COUNT_COOLDOWN_MS;
      if (cooldownOk) {
        reps += 1;
        lastCountAt = now;
        counted = true;
      }
    }
    phase = 'standing';
  } else if (angle <= SQUAT_DOWN_ANGLE) {
    phase = 'down';
  }

  const status: SquatPoseStatus = phase;
  return {
    state: { phase, reps, lastCountAt, lastAngle: angle },
    status,
    counted,
    angle,
    cue: cueForStatus(status),
    angleLabel: formatKneeAngleLabel(angle),
  };
}

// ---------------------------------------------------------------------------
// MediaPipe Tasks Vision PoseLandmarker 어댑터 (정적 번들: public/mediapipe/)
// ---------------------------------------------------------------------------
export const POSE_MODEL_PATH = 'mediapipe/pose_landmarker_lite.task';
export const POSE_WASM_PATH = 'mediapipe/wasm';
/** 로컬 wasm 번들이 없는 배포(Cloudflare 용량 제한)에서는 같은 버전 CDN 로더로 폴백한다 — objectDetect 와 같은 @mediapipe/tasks-vision@0.10.14 */
export const POSE_WASM_CDN_URL = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm';

function assetUrl(path: string): string {
  const base = (import.meta as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/';
  return `${base}${path}`;
}

export interface SquatPoseLandmarker {
  name: string;
  detect(video: HTMLVideoElement, timestampMs: number): PoseLandmark[] | null;
  close(): void;
}

type VisionModule = typeof import('@mediapipe/tasks-vision');

let landmarkerPromise: Promise<SquatPoseLandmarker> | null = null;

async function createWithWasmRoot(vision: VisionModule, wasmRoot: string): Promise<SquatPoseLandmarker> {
  const fileset = await vision.FilesetResolver.forVisionTasks(wasmRoot);
  let lastErr: unknown = null;
  for (const delegate of ['GPU', 'CPU'] as const) {
    try {
      const landmarker = await vision.PoseLandmarker.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: assetUrl(POSE_MODEL_PATH), delegate },
        runningMode: 'VIDEO',
        numPoses: 1,
        minPoseDetectionConfidence: 0.5,
        minPosePresenceConfidence: 0.5,
        minTrackingConfidence: 0.5,
      });
      let lastTs = 0;
      return {
        name: `mediapipe-pose_landmarker_lite-${delegate.toLowerCase()}`,
        detect(video: HTMLVideoElement, timestampMs: number): PoseLandmark[] | null {
          const ts = Math.max(timestampMs, lastTs + 1);
          lastTs = ts;
          const res = landmarker.detectForVideo(video, ts);
          const first = res?.landmarks?.[0];
          return Array.isArray(first) ? (first as PoseLandmark[]) : null;
        },
        close() {
          landmarker.close?.();
        },
      };
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr ?? new Error('pose landmarker could not be created');
}

/**
 * wasm 로더 경로 목록.
 * · 기본(정적 번들 있음): public/mediapipe/wasm 로컬 → 실패 시 같은 버전 CDN
 * · VITE_POSE_WASM_LOCAL=0 (Cloudflare Direct Upload 처럼 로컬 wasm 을 뺀 배포): CDN 로더만
 */
export function resolvePoseWasmRoots(localFirst: boolean): string[] {
  return localFirst ? [assetUrl(POSE_WASM_PATH), POSE_WASM_CDN_URL] : [POSE_WASM_CDN_URL];
}

function poseWasmRoots(): string[] {
  const env = (import.meta as { env?: Record<string, string | boolean | undefined> }).env;
  return resolvePoseWasmRoots(String(env?.VITE_POSE_WASM_LOCAL ?? '1') !== '0');
}

async function createPoseLandmarker(): Promise<SquatPoseLandmarker> {
  const vision: VisionModule = await import('@mediapipe/tasks-vision');
  let lastErr: unknown = null;
  for (const wasmRoot of poseWasmRoots()) {
    try {
      return await createWithWasmRoot(vision, wasmRoot);
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr ?? new Error('pose landmarker could not be created');
}

/** PoseLandmarker를 한 번만 만들어 재사용한다. 실패하면 캐시를 비우고 다시 시도할 수 있다 */
export function loadSquatPoseLandmarker(): Promise<SquatPoseLandmarker> {
  if (!landmarkerPromise) {
    landmarkerPromise = createPoseLandmarker().catch((err) => {
      landmarkerPromise = null;
      throw err;
    });
  }
  return landmarkerPromise;
}

export function resetSquatPoseLandmarkerCache(): void {
  landmarkerPromise = null;
}

/** 스켈레톤 오버레이에 그릴 전신 연결(0-based 랜드마크 인덱스) */
export const POSE_SKELETON_CONNECTIONS: readonly (readonly [number, number])[] = [
  [11, 12],
  [11, 23],
  [12, 24],
  [23, 24],
  [23, 25],
  [24, 26],
  [25, 27],
  [26, 28],
];
