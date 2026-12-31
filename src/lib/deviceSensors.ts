// 공부하면 용돈줌 v2.0.16 — 폰 거치 각도(DeviceOrientationEvent) · 폰 움직임(DeviceMotionEvent) 순수 판정 로직
//
// 목적: 책상에 세워 둔 폰으로만 집중 시간이 흐르게 한다.
//   · 폰을 바닥·침대에 눕히거나(|beta| < 25°) 천장 쪽으로 뒤집어 들거나(|beta| > 145° 또는 beta < -25°)
//     → '거치해 주세요 · 일시정지'
//   · 폰을 손에 들고 흔들면(가속도 진폭 >= 1.2 m/s²가 연속 2표본) → '폰 움직임 · 일시정지'
//   · 센서 값이 없으면(null) → 차단하지 않는 안전 폴백 (기존 카메라 판정만 사용)
//
// 가로 거치(beta=10, gamma=75)도 정상으로 보기 위해 max(|beta|, |gamma|) 로 '세워진 각도'를 본다.
// 이 파일의 로직은 단위 테스트(tests/v216LyingAndTimerGuard.test.ts)로 검증한다.

// ---------------------------------------------------------------------------
// 1) 폰 거치 각도 — DeviceOrientationEvent (beta: 앞뒤 기울기, gamma: 좌우 기울기, 도)
// ---------------------------------------------------------------------------
export const PHONE_TILT_THRESHOLDS = {
  /** 세워진 폰 최소 기울기: max(|beta|, |gamma|) 가 이보다 작으면 눕혀진 폰 */
  minTiltDeg: 25,
  /** 세워진 폰 최대 기울기: 이보다 크면 천장 쪽으로 뒤집어 든 폰 */
  maxTiltDeg: 145,
  /** beta 가 이보다 작으면(음수로 꺾인 뒤집힘) 눕거나 뒤집힌 폰 */
  minBetaDeg: -25,
  /** '거치해 주세요' 확정 후 재개 기준 (히스테리시스: 조금 더 엄격하게) */
  resumeMinTiltDeg: 30,
  resumeMaxTiltDeg: 135,
  resumeMinBetaDeg: -20,
  /** 이상 각도 확정에 필요한 연속 표본 수 (250ms × 2 ≈ 0.5초) */
  badConfirmSamples: 2,
  /** 처음 정상 거치 확인에 필요한 연속 표본 수 (≈0.5초) */
  okStartSamples: 2,
  /** '거치해 주세요' 뒤 정상 복귀에 필요한 연속 표본 수 (≈0.75초, 재개 보수화) */
  okResumeSamples: 3,
} as const;

/**
 * beta·gamma(도)로 폰이 세워져 있는지 판정한다.
 * 'ok' = 정상 거치, 'bad' = 눕힘·뒤집힘, null = 값 없음(센서 미지원 → 차단 안 함).
 * currentlyBad=true 면 재개용 완화된 경계(|beta|·|gamma| 30~135°, beta >= -20°)를 적용한다.
 */
export function evaluatePhoneTilt(
  betaDeg: number | null | undefined,
  gammaDeg: number | null | undefined,
  currentlyBad = false,
): 'ok' | 'bad' | null {
  if (typeof betaDeg !== 'number' || !Number.isFinite(betaDeg)) return null;
  const gamma = typeof gammaDeg === 'number' && Number.isFinite(gammaDeg) ? gammaDeg : 0;
  const tilt = Math.max(Math.abs(betaDeg), Math.abs(gamma));
  const minTilt = currentlyBad ? PHONE_TILT_THRESHOLDS.resumeMinTiltDeg : PHONE_TILT_THRESHOLDS.minTiltDeg;
  const maxTilt = currentlyBad ? PHONE_TILT_THRESHOLDS.resumeMaxTiltDeg : PHONE_TILT_THRESHOLDS.maxTiltDeg;
  const minBeta = currentlyBad ? PHONE_TILT_THRESHOLDS.resumeMinBetaDeg : PHONE_TILT_THRESHOLDS.minBetaDeg;
  const bad = tilt < minTilt || tilt > maxTilt || betaDeg < minBeta;
  return bad ? 'bad' : 'ok';
}

export type PhoneTiltStatus = 'pending' | 'ok' | 'bad';

export interface PhoneTiltGuardState {
  /** 'pending' = 아직 정상 거치 확인 전(이벤트는 오는 중) */
  status: PhoneTiltStatus;
  candidate: PhoneTiltStatus | null;
  count: number;
}

export function createPhoneTiltGuard(): PhoneTiltGuardState {
  return { status: 'pending', candidate: null, count: 0 };
}

/**
 * 각도 표본을 누적해 확정한다.
 * · pending → ok: 연속 okStartSamples(2) · pending → bad: 연속 badConfirmSamples(2)
 * · bad → ok: 연속 okResumeSamples(3) (재개 보수화) · ok → bad: 연속 badConfirmSamples(2)
 * · 값이 없으면(null) → pending (센서 미지원 폴백)
 */
export function stepPhoneTiltGuard(
  state: PhoneTiltGuardState,
  betaDeg: number | null | undefined,
  gammaDeg: number | null | undefined,
): PhoneTiltGuardState {
  const raw = evaluatePhoneTilt(betaDeg, gammaDeg, state.status === 'bad');
  if (raw === null) return createPhoneTiltGuard();
  const sample: PhoneTiltStatus = raw === 'bad' ? 'bad' : 'ok';
  if (state.status === sample) return { status: state.status, candidate: null, count: 0 };
  const count = state.candidate === sample ? state.count + 1 : 1;
  let required: number;
  if (state.status === 'pending') {
    required = sample === 'bad' ? PHONE_TILT_THRESHOLDS.badConfirmSamples : PHONE_TILT_THRESHOLDS.okStartSamples;
  } else if (sample === 'bad') {
    required = PHONE_TILT_THRESHOLDS.badConfirmSamples;
  } else {
    required = PHONE_TILT_THRESHOLDS.okResumeSamples;
  }
  if (count >= required) return { status: sample, candidate: null, count: 0 };
  return { status: state.status, candidate: sample, count };
}

// ---------------------------------------------------------------------------
// 2) 폰 움직임 — DeviceMotionEvent (가속도, m/s²)
// ---------------------------------------------------------------------------
export interface MotionVector {
  x: number;
  y: number;
  z: number;
}

/** 'linear' = 중력 제거 가속도(event.acceleration) 그대로, 'gravity' = 중력 포함 가속도의 연속 변화량(고역 통과) */
export interface MotionReading {
  mode: 'linear' | 'gravity';
  vector: MotionVector;
}

export const MOTION_THRESHOLDS = {
  /** 이 진폭(m/s²) 이상이 연속 enterSamples 표본이면 '폰 움직임' */
  enterAmplitude: 1.2,
  enterSamples: 2,
  /** 움직임 확정 후 이 아래(조용함)가 연속 calmSamples 표본 + calmMs 이상 이어져야 재개 */
  calmAmplitude: 0.6,
  calmSamples: 3,
  calmMs: 1500,
} as const;

function finiteVector(v: unknown): MotionVector | null {
  if (!v || typeof v !== 'object') return null;
  const { x, y, z } = v as Partial<MotionVector>;
  if (typeof x !== 'number' || !Number.isFinite(x)) return null;
  if (typeof y !== 'number' || !Number.isFinite(y)) return null;
  if (typeof z !== 'number' || !Number.isFinite(z)) return null;
  return { x, y, z };
}

/**
 * DeviceMotionEvent 에서 판정용 값을 고른다.
 * · event.acceleration(중력 제거)이 실값(> 0.05 m/s²)이면 그대로 선형 가속도로 쓴다.
 * · 없거나 0 벡터로만 오는 기기는 accelerationIncludingGravity 의 연속 변화량(고역 통과)을 쓴다.
 * · 둘 다 없으면 null (센서 미지원 → 차단 안 함).
 */
export function toMotionReading(
  event: { acceleration?: unknown; accelerationIncludingGravity?: unknown } | null | undefined,
): MotionReading | null {
  if (!event) return null;
  const acc = finiteVector(event.acceleration);
  const inc = finiteVector(event.accelerationIncludingGravity);
  if (acc) {
    const mag = Math.hypot(acc.x, acc.y, acc.z);
    if (mag > 0.05) return { mode: 'linear', vector: acc };
  }
  if (inc) return { mode: 'gravity', vector: inc };
  if (acc) return { mode: 'linear', vector: acc };
  return null;
}

export interface MotionGuardState {
  moving: boolean;
  prevGravity: MotionVector | null;
  aboveCount: number;
  calmCount: number;
  calmSinceMs: number | null;
  lastAmplitude: number;
}

export function createMotionGuard(): MotionGuardState {
  return {
    moving: false,
    prevGravity: null,
    aboveCount: 0,
    calmCount: 0,
    calmSinceMs: null,
    lastAmplitude: 0,
  };
}

/**
 * 가속도 표본 하나를 누적한다.
 * · 평소(책상 위 미세 진동 ~0.1 m/s²)는 enterAmplitude(1.2) 미만이라 통과
 * · 진폭 >= 1.2 가 연속 2표본이면 moving = true
 * · moving 상태는 진폭 < 0.6 이 연속 3표본 + 1.5초 이상 이어져야 재개(보수적)
 */
export function stepMotionGuard(
  state: MotionGuardState,
  atMs: number,
  reading: MotionReading | null,
): MotionGuardState {
  if (!reading) return state;
  let amplitude: number;
  let prevGravity = state.prevGravity;
  if (reading.mode === 'linear') {
    amplitude = Math.hypot(reading.vector.x, reading.vector.y, reading.vector.z);
  } else {
    if (!prevGravity) {
      return { ...state, prevGravity: { ...reading.vector }, lastAmplitude: 0 };
    }
    amplitude = Math.hypot(
      reading.vector.x - prevGravity.x,
      reading.vector.y - prevGravity.y,
      reading.vector.z - prevGravity.z,
    );
    prevGravity = { ...reading.vector };
  }

  if (!state.moving) {
    const above = amplitude >= MOTION_THRESHOLDS.enterAmplitude;
    const aboveCount = above ? state.aboveCount + 1 : 0;
    if (aboveCount >= MOTION_THRESHOLDS.enterSamples) {
      return {
        moving: true,
        prevGravity,
        aboveCount: 0,
        calmCount: 0,
        calmSinceMs: null,
        lastAmplitude: amplitude,
      };
    }
    return { ...state, prevGravity, aboveCount, lastAmplitude: amplitude };
  }

  const calm = amplitude < MOTION_THRESHOLDS.calmAmplitude;
  const calmCount = calm ? state.calmCount + 1 : 0;
  const calmSinceMs = calm ? (state.calmSinceMs ?? atMs) : null;
  if (
    calm &&
    calmCount >= MOTION_THRESHOLDS.calmSamples &&
    atMs - (calmSinceMs ?? atMs) >= MOTION_THRESHOLDS.calmMs
  ) {
    return {
      moving: false,
      prevGravity,
      aboveCount: 0,
      calmCount: 0,
      calmSinceMs: null,
      lastAmplitude: amplitude,
    };
  }
  return { moving: true, prevGravity, aboveCount: 0, calmCount, calmSinceMs, lastAmplitude: amplitude };
}
