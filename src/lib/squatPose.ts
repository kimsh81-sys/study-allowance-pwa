// 공부하면 용돈줌 — 온디바이스 스쿼트 자세 판독 v2.0.20
//
// · 기기 안에서만 실행한다. MediaPipe Tasks Vision PoseLandmarker(pose_landmarker_lite.task)를
//   정적 번들(public/mediapipe/)에서 불러온다 — 외부 서버 전송 없음, 영상 저장 없음.
// · 전신(어깨·엉덩이·무릎·발목)이 보이면 무릎 각도(엉덩이-무릎-발목, visibility >= 0.45 인 쪽 우선,
//   양쪽 다 보이면 평균)로 판정한다.
// · v2.0.20: 발목이 화면 밖이거나 visibility 가 낮아도 어깨·엉덩이·무릎이 보이면(무릎까지만 나와도)
//   서 있을 때 기준(엉덩이-무릎 수직거리 / 몸통길이) 대비 비율로 1회(서 있음 → 앉음 → 서 있음)를 센다.
//   허리만 굽히면 엉덩이-무릎 수직거리가 줄지 않으므로 오탐하지 않는다.
// · 상태머신: 'idle' | 'standing' | 'down'
//     - 전신: 무릎 각도 >= 155° 서 있음 / <= 105° 앉음
//     - 무릎까지만: 기준 대비 >= 85% 서 있음 / <= 62% 앉음, 그 사이는 히스테리시스
//     - down → standing 전환 시 1회 카운트(+1), 최소 쿨다운 450ms
// 이 파일의 순수 로직은 단위 테스트(tests/squatPose.test.ts · tests/v220FocusBorderAndSplash.test.ts)로 검증한다.

import type { CameraDeviceKind } from './cameraDevice';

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

// v2.0.20 — 발목이 안 보여 무릎까지만 보일 때 쓰는 기준(서 있을 때 엉덩이-무릎 수직거리 / 몸통길이)
export const KNEE_ONLY_DOWN_RATIO = 0.62;
export const KNEE_ONLY_STAND_RATIO = 0.85;

// v2.0.24 — 높은 위치 웹캠은 위에서 내려다봐 무릎이 덜 접혀 보여도 앉음으로 인정한다.
export const SQUAT_WEBCAM_STANDING_ANGLE = 150;
export const SQUAT_WEBCAM_DOWN_ANGLE = 125;
export const KNEE_ONLY_WEBCAM_DOWN_RATIO = 0.74;
export const KNEE_ONLY_WEBCAM_STAND_RATIO = 0.86;
export const KNEE_ONLY_DEFAULT_BASELINE = 1.0;
export const KNEE_ONLY_BASELINE_MIN = 0.6;
export const KNEE_ONLY_BASELINE_MAX = 1.9;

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
/** v2.0.20 — 판정에 쓴 방식: full=전신 무릎 각도 · knee=무릎까지만(엉덩이-무릎 수직거리) · none=몸 미감지 */
export type SquatPoseMode = 'full' | 'knee' | 'none';

export const SQUAT_POSE_COPY = {
  standing: '서 있음',
  down: '앉음! 올라오세요',
  noBody: '무릎까지만 보이게 물러서 주세요',
  idle: '자세를 보고 있어요',
  anglePrefix: '무릎',
  depthPrefix: '무릎 높이',
  count: '+1',
} as const;

export function formatKneeAngleLabel(angle: number): string {
  return `${SQUAT_POSE_COPY.anglePrefix} ${Math.round(angle)}°`;
}

/** v2.0.20 — 무릎까지만 보일 때의 깊이 표시(서 있을 때 기준 = 100%) */
export function formatKneeOnlyDepthLabel(depthPct: number): string {
  return `${SQUAT_POSE_COPY.depthPrefix} ${Math.round(depthPct)}%`;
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

/**
 * v2.0.20 — 발목 없이 어깨·엉덩이·무릎까지만 보여도 판정할 수 있는지(한쪽이라도 셋 다 보이면).
 */
export function hasKneeBody(landmarks: PoseLandmark[] | null | undefined): boolean {
  if (!landmarks || landmarks.length <= POSE_LANDMARK.rightKnee) return false;
  const left = [POSE_LANDMARK.leftShoulder, POSE_LANDMARK.leftHip, POSE_LANDMARK.leftKnee].every((i) =>
    isVisible(landmarks[i]),
  );
  const right = [POSE_LANDMARK.rightShoulder, POSE_LANDMARK.rightHip, POSE_LANDMARK.rightKnee].every((i) =>
    isVisible(landmarks[i]),
  );
  return left || right;
}

/**
 * v2.0.20 — 엉덩이-무릎 수직거리를 같은 쪽 몸통길이(어깨-엉덩이)로 나눈 비율.
 * · 서 있으면 다리(허벅지)가 세로로 길어 비율이 크다(≈1.0~1.4).
 * · 스쿼트로 앉으면 엉덩이가 무릎 높이까지 내려오며 비율이 크게 줄어든다(정면·측면 모두).
 * · 허리만 굽히면 엉덩이-무릎 수직거리는 그대로라 비율이 줄지 않는다(오탐 방지).
 * 보이는 쪽(어깨·엉덩이·무릎 모두 visibility ≥ 0.45)만 평균한다. 못 구하면 null.
 */
export function calcKneeOnlyThighRatio(landmarks: PoseLandmark[] | null | undefined): number | null {
  if (!landmarks || landmarks.length <= POSE_LANDMARK.rightKnee) return null;
  const sides: readonly (readonly [number, number, number])[] = [
    [POSE_LANDMARK.leftShoulder, POSE_LANDMARK.leftHip, POSE_LANDMARK.leftKnee],
    [POSE_LANDMARK.rightShoulder, POSE_LANDMARK.rightHip, POSE_LANDMARK.rightKnee],
  ];
  const ratios: number[] = [];
  for (const [shoulderIdx, hipIdx, kneeIdx] of sides) {
    const s = landmarks[shoulderIdx];
    const h = landmarks[hipIdx];
    const k = landmarks[kneeIdx];
    if (!isVisible(s) || !isVisible(h) || !isVisible(k)) continue;
    const torso = Math.hypot(s.x - h.x, s.y - h.y);
    if (!(torso > 1e-4)) continue;
    ratios.push(Math.max(0, k.y - h.y) / torso);
  }
  if (ratios.length === 0) return null;
  return ratios.reduce((a, b) => a + b, 0) / ratios.length;
}

/** 서 있을 때의 기준 비율을 부드럽게 갱신한다. 기준으로 삼기 어려운 값(몸통이 굽어 짧아 보이는 등)은 무시 */
function calibrateBaseline(current: number | null, ratio: number): number | null {
  if (!Number.isFinite(ratio) || ratio < KNEE_ONLY_BASELINE_MIN || ratio > KNEE_ONLY_BASELINE_MAX) return current;
  if (current === null) return ratio;
  const next = current + (ratio - current) * 0.08;
  return Math.max(KNEE_ONLY_BASELINE_MIN, Math.min(KNEE_ONLY_BASELINE_MAX, next));
}

export interface SquatPoseState {
  phase: SquatPhase;
  /** 이 상태머신에서 누적한 스쿼트 횟수 */
  reps: number;
  /** 마지막으로 카운트한 시각(ms) — 쿨다운 판단용 */
  lastCountAt: number | null;
  lastAngle: number | null;
  /** v2.0.20 — 서 있을 때 캘리브레이션한 엉덩이-무릎 수직거리 비율(무릎까지만 보일 때 기준) */
  baselineThighRatio: number | null;
}

export interface SquatFrameResult {
  state: SquatPoseState;
  status: SquatPoseStatus;
  counted: boolean;
  angle: number | null;
  /** v2.0.20 — 판정 방식(full=전신 무릎 각도 · knee=무릎까지만 · none=미감지) */
  mode: SquatPoseMode;
  /** v2.0.20 — 무릎까지만 보일 때 기준 대비 깊이(%) */
  depthPct: number | null;
  cue: string;
  angleLabel: string | null;
}

export function createSquatPoseState(): SquatPoseState {
  return { phase: 'idle', reps: 0, lastCountAt: null, lastAngle: null, baselineThighRatio: null };
}

function cueForStatus(status: SquatPoseStatus): string {
  if (status === 'no_body') return SQUAT_POSE_COPY.noBody;
  if (status === 'standing') return SQUAT_POSE_COPY.standing;
  if (status === 'down') return SQUAT_POSE_COPY.down;
  return SQUAT_POSE_COPY.idle;
}

/**
 * 한 프레임의 랜드마크를 평가해 상태머신을 진행한다 (원본 state 는 바꾸지 않는다).
 * · 전신이 보이면 무릎 각도(>=155° 서 있음 · <=105° 앉음)로 판정한다.
 * · 발목이 안 보여도 어깨·엉덩이·무릎이 보이면, 서 있을 때 기준 대비 엉덩이-무릎 수직거리 비율
 *   (>=85% 서 있음 · <=62% 앉음)로 판정한다. 그 사이와 전신 각도 105~155° 는 히스테리시스.
 * · 무릎조차 안 보이면: 'no_body' + '무릎까지만 보이게 물러서 주세요', 카운트 없음, phase 'idle'.
 * · down → standing 전환 시 쿨다운(450ms)을 지났으면 +1 카운트.
 */
export interface EvaluateSquatOptions {
  /** v2.0.24 — 판정 기기. 기본 phone_tablet 이면 기존 기준 그대로(하위 호환) */
  deviceKind?: CameraDeviceKind;
}

export function evaluateSquatFrame(
  state: SquatPoseState,
  landmarks: PoseLandmark[] | null | undefined,
  nowMs: number,
  options: EvaluateSquatOptions = {},
): SquatFrameResult {
  const deviceKind = options.deviceKind ?? 'phone_tablet';
  const webcam = deviceKind === 'webcam';
  const standingAngle = webcam ? SQUAT_WEBCAM_STANDING_ANGLE : SQUAT_STANDING_ANGLE;
  const downAngle = webcam ? SQUAT_WEBCAM_DOWN_ANGLE : SQUAT_DOWN_ANGLE;
  const kneeStandRatio = webcam ? KNEE_ONLY_WEBCAM_STAND_RATIO : KNEE_ONLY_STAND_RATIO;
  const kneeDownRatio = webcam ? KNEE_ONLY_WEBCAM_DOWN_RATIO : KNEE_ONLY_DOWN_RATIO;
  const now = Number.isFinite(nowMs) ? nowMs : 0;
  const fullAngle = hasFullBody(landmarks) ? calcKneeAngle(landmarks) : null;
  const thighRatio = calcKneeOnlyThighRatio(landmarks);

  let mode: SquatPoseMode = 'none';
  let isStanding = false;
  let isDown = false;
  let angle: number | null = null;
  let depthPct: number | null = null;
  let baseline = state.baselineThighRatio ?? null;

  if (fullAngle !== null) {
    mode = 'full';
    angle = fullAngle;
    if (fullAngle >= standingAngle) isStanding = true;
    else if (fullAngle <= downAngle) isDown = true;
    if (thighRatio !== null) {
      if (isStanding) baseline = calibrateBaseline(baseline, thighRatio);
      if (baseline !== null && baseline > 0) depthPct = Math.round((thighRatio / baseline) * 100);
    }
  } else if (thighRatio !== null) {
    mode = 'knee';
    const base = baseline ?? KNEE_ONLY_DEFAULT_BASELINE;
    const rel = thighRatio / base;
    if (thighRatio >= base * KNEE_ONLY_BASELINE_MAX) {
      // 몸통이 굽어 짧아 보이는 등 기준 밖 — 앉음으로 보지 않고 기준도 망치지 않는다
      isStanding = true;
    } else if (rel >= kneeStandRatio) {
      isStanding = true;
      baseline = calibrateBaseline(baseline, thighRatio);
    } else if (rel <= kneeDownRatio) {
      isDown = true;
    }
    depthPct = Math.round(rel * 100);
  }

  if (mode === 'none') {
    return {
      state: { ...state, phase: 'idle', lastAngle: null, baselineThighRatio: baseline },
      status: 'no_body',
      counted: false,
      angle: null,
      mode,
      depthPct: null,
      cue: cueForStatus('no_body'),
      angleLabel: null,
    };
  }

  let phase: SquatPhase = state.phase;
  let reps = state.reps;
  let lastCountAt = state.lastCountAt;
  let counted = false;

  if (isStanding) {
    if (phase === 'down') {
      const cooldownOk = lastCountAt === null || now - lastCountAt >= SQUAT_COUNT_COOLDOWN_MS;
      if (cooldownOk) {
        reps += 1;
        lastCountAt = now;
        counted = true;
      }
    }
    phase = 'standing';
  } else if (isDown) {
    phase = 'down';
  }
  // 히스테리시스: 중간 구간에서는 직전 phase 를 유지한다(얕은 굽힘은 카운트하지 않는다)

  const status: SquatPoseStatus = phase;
  const angleLabel =
    mode === 'full' && angle !== null
      ? formatKneeAngleLabel(angle)
      : mode === 'knee' && depthPct !== null
        ? formatKneeOnlyDepthLabel(depthPct)
        : null;

  return {
    state: { phase, reps, lastCountAt, lastAngle: mode === 'full' ? angle : null, baselineThighRatio: baseline },
    status,
    counted,
    angle,
    mode,
    depthPct,
    cue: cueForStatus(status),
    angleLabel,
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
