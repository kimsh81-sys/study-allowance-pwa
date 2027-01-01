// 공부하면 용돈줌 — 웹캠 고개 방향(yaw/pitch) 순공 판정 순수 로직
// MediaPipe FaceLandmarker 의 468 랜드마크에서 고개 방향을 추정하고,
// '이 방향이 공부' 2D 캘리브레이션과 PC 인강 모드 예외를 적용해 순공/경고를 판정한다.

import type { CameraDeviceKind, CalibrationProfile } from './cameraDevice';

export interface FaceLandmark {
  x: number;
  y: number;
  z?: number;
}

export interface Pose {
  /** 좌우 방향 비율. 0 = 정면, |yaw| > 0.22 = 옆 */
  yaw: number;
  /** 상하 방향 비율. 0.5 근처 = 정면, 값이 클수록(코가 아래) 고개를 아래(책상)로 숙임 */
  pitch: number;
}

export type DeviceKind = 'pc' | 'mobile';

/**
 * 기본값(PC·모바일 공통)
 * - 아래(책상, pitch > 0.14) 또는 옆 방향(|yaw| > 0.22) = 순공 ✅
 * - 기기 정면(|yaw| <= 0.22 && pitch <= 0.14) = 딴짓 경고 ⚠️
 * - '이 방향이 공부' 기준점 판정은 2D로 yaw ±0.22, pitch ±0.16
 */
export const POSE_THRESHOLDS = {
  yaw: 0.22,
  pitch: 0.14,
  calibrationYawTolerance: 0.22,
  calibrationPitchTolerance: 0.16,
} as const;

/** 코(1)가 좌우 볼(234·454) 가운데에서 얼마나 벗어났는지 (− = 왼쪽, + = 오른쪽) */
export function estimateYaw(landmarks: FaceLandmark[]): number {
  const nose = landmarks[1];
  const leftCheek = landmarks[234];
  const rightCheek = landmarks[454];
  const center = (leftCheek.x + rightCheek.x) / 2;
  const width = Math.max(0.01, rightCheek.x - leftCheek.x);
  return (nose.x - center) / width;
}

/** 이마(10)~턱(152) 가운데보다 코(1)가 얼마나 아래로 내려왔는지 (클수록 고개를 숙임) */
export function estimatePitch(landmarks: FaceLandmark[]): number {
  const nose = landmarks[1];
  const forehead = landmarks[10];
  const chin = landmarks[152];
  const faceH = Math.max(0.01, chin.y - forehead.y);
  return (nose.y - (forehead.y + chin.y) / 2) / faceH;
}

export function poseFromLandmarks(landmarks: FaceLandmark[]): Pose {
  return { yaw: estimateYaw(landmarks), pitch: estimatePitch(landmarks) };
}

/** 기기 화면 정면을 보는 중 — |yaw| <= 0.22 이고 pitch <= 0.14 */
export function isLookingFrontScreen(pose: Pose): boolean {
  return Math.abs(pose.yaw) <= POSE_THRESHOLDS.yaw && pose.pitch <= POSE_THRESHOLDS.pitch;
}

/** 아래(책상) 또는 옆 방향을 보는 중 — 기본 순공 자세 */
export function isLookingDownOrSide(pose: Pose): boolean {
  return Math.abs(pose.yaw) > POSE_THRESHOLDS.yaw || pose.pitch > POSE_THRESHOLDS.pitch;
}

/** '이 방향이 공부' 기준점과 가까운지 (2D: yaw ±0.22, pitch ±0.16) */
export function isNearCalibration(pose: Pose, calibration: Pose): boolean {
  return (
    Math.abs(pose.yaw - calibration.yaw) <= POSE_THRESHOLDS.calibrationYawTolerance &&
    Math.abs(pose.pitch - calibration.pitch) <= POSE_THRESHOLDS.calibrationPitchTolerance
  );
}

export type FocusPoseReason = 'down' | 'side' | 'calibrated' | 'lecture' | 'front' | 'deviated';

export interface FocusPoseVerdict {
  /** focus = 순공 ✅, warn = 딴짓 경고 ⚠️ */
  status: 'focus' | 'warn';
  reason: FocusPoseReason;
  /** 화면에 그대로 보여 주는 짧은 상태 문구 */
  label: string;
}

export interface JudgeFocusPoseOptions {
  device: DeviceKind;
  /** PC 인강 모드 ON — 인강 시청 자세(화면 정면)를 너그럽게 순공으로 허용 */
  lectureMode: boolean;
  /** '이 방향이 공부' 2D 캘리브레이션 기준점 (없으면 기본값으로 판정) */
  calibration?: Pose | null;
}

/** 웹캠 앞 고개 방향 하나를 순공/경고로 판정한다 */
export function judgeFocusPose(pose: Pose, options: JudgeFocusPoseOptions): FocusPoseVerdict {
  const frontLabel = options.device === 'mobile' ? '폰 정면 봄 ⚠️' : 'PC 정면 봄 ⚠️';

  // PC 인강 모드: 화면 정면(인강 시청 자세)을 포함해 모든 자세를 너그럽게 순공으로 본다
  if (options.lectureMode) {
    if (isLookingFrontScreen(pose)) {
      return { status: 'focus', reason: 'lecture', label: '화면 정면 · 인강 모드 ✅' };
    }
    if (pose.pitch > POSE_THRESHOLDS.pitch) {
      return { status: 'focus', reason: 'down', label: '아래(책) 보는 중 ✅' };
    }
    return { status: 'focus', reason: 'side', label: '옆 방향(책) ✅' };
  }

  // '이 방향이 공부' 기준점이 있으면 그 주변(2D)을 순공으로, 벗어나면 경고로 본다
  if (options.calibration) {
    if (isNearCalibration(pose, options.calibration)) {
      return { status: 'focus', reason: 'calibrated', label: '저장한 공부 방향 ✅' };
    }
    if (isLookingFrontScreen(pose)) {
      return { status: 'warn', reason: 'front', label: frontLabel };
    }
    return { status: 'warn', reason: 'deviated', label: '공부 방향 벗어남 ⚠️' };
  }

  // 기본값: 아래(책상)·옆 = 순공, 기기 정면 = 딴짓 경고
  if (pose.pitch > POSE_THRESHOLDS.pitch) {
    return { status: 'focus', reason: 'down', label: '아래(책) 보는 중 ✅' };
  }
  if (Math.abs(pose.yaw) > POSE_THRESHOLDS.yaw) {
    return { status: 'focus', reason: 'side', label: '옆 방향(책) ✅' };
  }
  return { status: 'warn', reason: 'front', label: frontLabel };
}

/** 사용자 에이전트·터치 지원으로 PC/모바일 문구를 고른다 (아이패드는 데스크톱 UA + 터치) */
export function detectDeviceKind(userAgent: string, maxTouchPoints = 0): DeviceKind {
  if (/Android|iPhone|iPad|iPod|Mobile/i.test(userAgent)) return 'mobile';
  if (/Macintosh/i.test(userAgent) && maxTouchPoints > 1) return 'mobile';
  return 'pc';
}

// ---------------------------------------------------------------------------
// v2.0.8 — 폰 응시 즉시 중지 · '책만 비추기' 우회 차단 · 눈 감음(졸음) 감지
//
// v2.0.7 의 judgeFocusPose 는 고개 방향 2D 비율(yaw·pitch)만 봤다.
//   · 옆 방향(|yaw| > 0.22)을 전부 '순공'으로 인정했고
//   · 시선(눈동자)을 전혀 보지 않아 '고개는 숙였지만 눈은 폰 화면'을 구분하지 못했고
//   · 카메라를 책 쪽으로 꺾어 얼굴이 위에서 내려다보이는 각도가 되면 pitch 가 커져
//     폰 화면을 봐도 '아래(책) 보는 중'으로 잡혔다.
// v2.0.8 부터는 고개(yaw·pitch) + 눈 시선(eyeLook blendshape) + 눈 감음(eyeBlink)을
// 함께 판정한다. 정지는 즉시, 재개는 연속 3표본(≈0.75초) 이상 안정될 때만.
// ---------------------------------------------------------------------------

/** 양쪽 눈 모두 이 값 이상이면 '감음'으로 본다 (고개를 숙일 때 0.3~0.45 정도 올라가는 윗눈꺼풀과 구분) */
export const EYE_BLINK_THRESHOLD = 0.55;
/** blendshape 가 없을 때 쓰는 눈 뜬 정도(EAR) 폴백 — 이 이하면 감음 */
export const EYE_ASPECT_CLOSED = 0.12;
/** 250ms 표본 × 4 = 약 1.0초 연속 감음이면 졸음·눈 감음으로 확정 (1~3표본 깜빡임은 통과) */
export const EYES_CLOSED_MIN_SAMPLES = 4;
export const ATTENTION_SAMPLE_INTERVAL_MS = 250;

/** v2.0.8 일반 공부 모드(lectureMode=false) 판정 임계값 */
export const ATTENTION_THRESHOLDS = {
  /** 고개를 이만큼(이상) 숙여야 아래(책·노트)로 인정 — v2.0.7 0.14 보다 조금 엄격 */
  downPitch: 0.16,
  /** 카메라(폰) 쪽 정면 응시: |yaw| <= 0.22 && pitch < downPitch — 폰 화면을 보는 자세 */
  frontYaw: 0.22,
  /** 눈 시선(eyeLookUp − eyeLookDown)이 이 이상이면 위(폰 화면) 응시 */
  gazeUpMin: 0.1,
  /** 눈 시선이 이 이하(아래)여야 책·노트를 내려다보는 것으로 인정 */
  gazeDownMin: 0.1,
} as const;

export interface BlendshapeCategoryLike {
  categoryName?: string;
  score?: number;
}

export interface EyeGaze {
  /** 위(+)/아래(−) 시선 = 평균(eyeLookUp) − 평균(eyeLookDown), 범위 −1..1 */
  vertical: number;
  /** 좌우로 치우친 시선 강도 = eyeLookIn/Out 최댓값 (0..1) */
  horizontal: number;
  /** 왼쪽 눈 감김(eyeBlinkLeft) 0..1 */
  blinkLeft: number;
  /** 오른쪽 눈 감김(eyeBlinkRight) 0..1 */
  blinkRight: number;
}

/** FaceLandmarker faceBlendshapes 의 categories 에서 눈 시선·눈 감김을 뽑는다 (없으면 null) */
export function gazeFromBlendshapes(categories: BlendshapeCategoryLike[] | null | undefined): EyeGaze | null {
  if (!categories || categories.length === 0) return null;
  const map = new Map<string, number>();
  for (const c of categories) {
    if (typeof c.categoryName === 'string' && typeof c.score === 'number' && Number.isFinite(c.score)) {
      map.set(c.categoryName, c.score);
    }
  }
  if (map.size === 0) return null;
  const hasEyeLook = ['eyeLookUpLeft', 'eyeLookDownLeft', 'eyeLookUpRight', 'eyeLookDownRight'].some((k) =>
    map.has(k),
  );
  if (!hasEyeLook) return null;
  const s = (k: string) => map.get(k) ?? 0;
  const up = (s('eyeLookUpLeft') + s('eyeLookUpRight')) / 2;
  const down = (s('eyeLookDownLeft') + s('eyeLookDownRight')) / 2;
  const horizontal = Math.max(
    s('eyeLookInLeft'),
    s('eyeLookOutLeft'),
    s('eyeLookInRight'),
    s('eyeLookOutRight'),
  );
  return {
    vertical: up - down,
    horizontal,
    blinkLeft: s('eyeBlinkLeft'),
    blinkRight: s('eyeBlinkRight'),
  };
}

/** 468 랜드마크 폴백 — 눈 뜬 정도(EAR, eye aspect ratio). blendshape 가 없을 때만 쓴다 */
export function eyeAspectFromLandmarks(landmarks: FaceLandmark[]): number | null {
  const need = [33, 133, 159, 145, 362, 263, 386, 374];
  for (const i of need) {
    const p = landmarks[i];
    if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) return null;
  }
  const p = (i: number) => landmarks[i];
  const leftWidth = Math.max(0.001, Math.abs(p(133).x - p(33).x));
  const rightWidth = Math.max(0.001, Math.abs(p(263).x - p(362).x));
  const leftOpen = Math.abs(p(159).y - p(145).y) / leftWidth;
  const rightOpen = Math.abs(p(386).y - p(374).y) / rightWidth;
  return (leftOpen + rightOpen) / 2;
}

/** 이번 표본에서 양쪽 눈이 감겼는지 — blendshape 우선, 없으면 EAR 폴백 */
export function isEyesClosedFrame(frame: { gaze: EyeGaze | null; eyeAspect?: number | null }): boolean {
  if (frame.gaze) {
    return frame.gaze.blinkLeft >= EYE_BLINK_THRESHOLD && frame.gaze.blinkRight >= EYE_BLINK_THRESHOLD;
  }
  if (typeof frame.eyeAspect === 'number' && Number.isFinite(frame.eyeAspect)) {
    return frame.eyeAspect <= EYE_ASPECT_CLOSED;
  }
  return false;
}

export type StudyAttention = 'focused' | 'looking_at_phone' | 'not_focused' | 'eyes_closed' | 'no_face' | 'lying';

export interface JudgeStudyAttentionOptions {
  /** PC 인강 모드(lectureMode) — true 면 화면 정면 응시를 기존 취지대로 허용 */
  lectureMode: boolean;
  /** v2.0.24 — 판정 기기(기본 phone_tablet: 기존 기준 그대로) */
  deviceKind?: CameraDeviceKind;
  /** v2.0.24 — 그 기기의 2초 캘리브레이션 기준점 */
  calibration?: CalibrationProfile | null;
}

/** v2.0.24 — 기기별 여유 판정 설정. phone_tablet 은 v2.0.23 기준과 동일하다 */
export const DEVICE_ATTENTION_PROFILES: Record<
  CameraDeviceKind,
  {
    downPitch: number;
    frontYaw: number;
    calibrationYawTolerance: number;
    calibrationPitchTolerance: number;
    /** 높은 웹캠은 eyeLookDown 을 강제하지 않는다 */
    requireEyeDown: boolean;
    /** 웹캠 고개 이탈 상한 */
    maxYaw: number;
  }
> = {
  phone_tablet: {
    downPitch: ATTENTION_THRESHOLDS.downPitch,
    frontYaw: ATTENTION_THRESHOLDS.frontYaw,
    calibrationYawTolerance: POSE_THRESHOLDS.calibrationYawTolerance,
    calibrationPitchTolerance: POSE_THRESHOLDS.calibrationPitchTolerance,
    requireEyeDown: true,
    maxYaw: 1,
  },
  laptop: {
    downPitch: 0.12,
    frontYaw: 0.22,
    calibrationYawTolerance: 0.26,
    calibrationPitchTolerance: 0.2,
    requireEyeDown: true,
    maxYaw: 1,
  },
  webcam: {
    downPitch: 0.06,
    frontYaw: 0.3,
    calibrationYawTolerance: 0.3,
    calibrationPitchTolerance: 0.24,
    requireEyeDown: false,
    maxYaw: 0.42,
  },
};

/** 기기별 캘리브레이션 기준점 주변인지 */
export function isNearDeviceCalibration(
  pose: Pose,
  calibration: CalibrationProfile,
  deviceKind: CameraDeviceKind = 'phone_tablet',
): boolean {
  const p = DEVICE_ATTENTION_PROFILES[deviceKind];
  return (
    Math.abs(pose.yaw - calibration.yaw) <= p.calibrationYawTolerance &&
    Math.abs(pose.pitch - calibration.pitch) <= p.calibrationPitchTolerance
  );
}

// ---------------------------------------------------------------------------
// v2.0.16 — 누운 자세(침대) 차단: 고개 좌우 기울기(roll) 계산 + 눕기 판정
//
// v2.0.15 까지는 yaw·pitch(고개 방향 비율)와 눈 시선·눈 감음만 봤다. 침대에 옆으로 누워
// 공부하면 yaw·pitch 가 '아래 숙임'처럼 보여 순공으로 인정됐다. 이제 눈 중심선의 기울기
// (roll, 도)와 뒤로 크게 젖힌 고개(pitch)를 함께 봐 누운 자세를 즉시 차단한다.
// 미러링(전면 셀프캠) 여부와 무관하게 절대값 |rollDeg| 로 판정한다.
// ---------------------------------------------------------------------------

/** roll 계산에 쓰는 눈 랜드마크 — 왼눈(33·133·159·145), 오른눈(263·362·386·374) */
export const ROLL_EYE_LANDMARKS = {
  left: [33, 133, 159, 145],
  right: [263, 362, 386, 374],
} as const;

export const LYING_THRESHOLDS = {
  /** 이 각도(이상)가 연속 2표본 지속되면 누워 있음 (0° = 똑바로 세움, ±90° = 옆으로 누움) */
  enterRollDeg: 28,
  /** 누워 있음 확정 후 이 각도(미만)면 정상으로 본다 — 재개는 여기서 + 기존 집중 조건 3표본 */
  resumeRollDeg: 20,
  /** 고개를 크게 뒤로 젖혀 천장을 보는 자세(입력 pitch) — 이 이하면 누워 있음 */
  enterBackPitch: -0.14,
  /** 누워 있음 확정 후 재개 기준 (pitch > -0.10) */
  resumeBackPitch: -0.1,
  /** 누워 있음 확정에 필요한 연속 표본 수 (250ms × 2 ≈ 0.5초) */
  confirmSamples: 2,
} as const;

function meanLandmarkPoint(landmarks: FaceLandmark[], ids: readonly number[]): { x: number; y: number } | null {
  let sx = 0;
  let sy = 0;
  let n = 0;
  for (const id of ids) {
    const p = landmarks[id];
    if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) return null;
    sx += p.x;
    sy += p.y;
    n += 1;
  }
  if (n === 0) return null;
  return { x: sx / n, y: sy / n };
}

/**
 * 눈 중심을 잇는 선의 기울기(roll, 도).
 * 0° = 똑바로 세운 얼굴, ±90° = 옆으로 누운 얼굴. 이미지 좌표(y 아래) 기준이라
 * 오른눈이 왼눈보다 아래로 내려가면 +값이 된다. 판정에는 절대값 |rollDeg| 를 쓴다.
 * 눈 랜드마크를 못 읽으면 볼(234·454) 선으로, 그것도 없으면 0° 로 폴백한다.
 */
export function estimateRollDeg(landmarks: FaceLandmark[]): number {
  let left = meanLandmarkPoint(landmarks, ROLL_EYE_LANDMARKS.left);
  let right = meanLandmarkPoint(landmarks, ROLL_EYE_LANDMARKS.right);
  if (!left || !right) {
    const cheekLeft = landmarks[234];
    const cheekRight = landmarks[454];
    if (!cheekLeft || !cheekRight) return 0;
    left = { x: cheekLeft.x, y: cheekLeft.y };
    right = { x: cheekRight.x, y: cheekRight.y };
  }
  const dx = right.x - left.x;
  const dy = right.y - left.y;
  if (!Number.isFinite(dx) || !Number.isFinite(dy) || Math.hypot(dx, dy) < 1e-4) return 0;
  return (Math.atan2(dy, dx) * 180) / Math.PI;
}

/**
 * 이번 표본의 자세가 '누워 있음'인지 — 고개 좌우 기울기(roll)와 뒤로 크게 젖힌 고개(pitch).
 * 진입과 재개 임계값에 히스테리시스를 둔다: 눕기 진입 |roll| >= 28° (또는 pitch <= -0.14),
 * 누운 상태 유지 |roll| >= 20° (또는 pitch <= -0.10). 이 아래로 3표본 유지돼야 재개된다.
 */
export function isLyingPose(pose: Pose, rollDeg: number | null | undefined, currentlyLying = false): boolean {
  const roll = typeof rollDeg === 'number' && Number.isFinite(rollDeg) ? Math.abs(rollDeg) : 0;
  const rollLimit = currentlyLying ? LYING_THRESHOLDS.resumeRollDeg : LYING_THRESHOLDS.enterRollDeg;
  if (roll >= rollLimit) return true;
  const pitchLimit = currentlyLying ? LYING_THRESHOLDS.resumeBackPitch : LYING_THRESHOLDS.enterBackPitch;
  return pose.pitch <= pitchLimit;
}

/**
 * v2.0.8 집중 판정 — 한 표본의 고개 자세와 눈 시선을 합쳐 상태를 정한다.
 *
 * 카메라는 학생 정면이 아니라 '약 50cm 거리 · 측면 45°~90°'에 두는 것이 추천 자세다.
 * 그래서 측면 카메라에서 책을 내려다보는 정상 공부 자세는 |yaw| 가 크게(얼굴이 옆으로) 나온다.
 * 따라서 큰 |yaw| 를 딴짓으로 보지 않는다 — 문제는 '얼굴이 카메라(폰) 쪽을 정면으로 향함'과
 * '눈이 위(폰 화면)를 봄'이다.
 *
 * · lectureMode=false(일반 책·노트 공부 모드)
 *   - |yaw| <= 0.22 && pitch < 0.16: 고개를 들고 카메라(폰) 정면 응시 → looking_at_phone (즉시 중지)
 *   - 눈 시선(eyeLookUp−eyeLookDown) >= 0.10: 고개를 숙였어도 눈이 폰 화면 → looking_at_phone
 *   - pitch >= 0.16(아래 숙임), |yaw| 무관(측면 각도 허용): 눈이 아래(<= -0.10)거나 시선 정보 없음 → focused
 *     · 고개는 숙였지만 눈이 아래를 보지 않으면 → looking_at_phone
 *   - 고개는 들렸고 카메라 정면도 아님(측면에서 본 옆얼굴): 눈이 아래를 보고 있으면 focused, 아니면 not_focused
 *   - 얼굴이 안 보이면(책만 비추기) → no_face (타이머 정지)
 * · lectureMode=true(PC 인강 모드): 얼굴이 보이면 기존처럼 모두 focused
 *   (눈 감음은 이 함수 전에 엔진에서 먼저 걸러 두 모드 모두 정지시킨다)
 */
export function judgeStudyAttention(
  pose: Pose | null,
  gaze: EyeGaze | null,
  options: JudgeStudyAttentionOptions,
): StudyAttention {
  if (!pose) return 'no_face';
  if (options.lectureMode) return 'focused';
  const deviceKind = options.deviceKind ?? 'phone_tablet';
  if (deviceKind !== 'phone_tablet') {
    return judgeDeviceStudyAttention(pose, gaze, deviceKind, options.calibration ?? null);
  }
  const absYaw = Math.abs(pose.yaw);
  const vertical = gaze ? gaze.vertical : null;

  // 1) 고개를 들고 카메라(폰) 쪽 정면 — 측면 45~90° 카메라에서 폰 화면을 볼 때 얼굴이 이렇게 돌아온다
  if (absYaw <= ATTENTION_THRESHOLDS.frontYaw && pose.pitch < ATTENTION_THRESHOLDS.downPitch) {
    return 'looking_at_phone';
  }

  // 2) 고개를 숙였어도 눈이 위/정면(폰 화면)을 향함
  if (vertical !== null && vertical >= ATTENTION_THRESHOLDS.gazeUpMin) {
    return 'looking_at_phone';
  }

  // 3) 고개를 아래로 숙임 — 측면 각도에서 |yaw| 가 커도(옆모습) 아래 숙임이면 책·노트로 인정
  if (pose.pitch >= ATTENTION_THRESHOLDS.downPitch) {
    if (vertical === null) return 'focused'; // 시선 정보를 못 얻는 환경은 고개만으로 판정
    if (vertical <= -ATTENTION_THRESHOLDS.gazeDownMin) return 'focused';
    return 'looking_at_phone'; // 고개는 숙였지만 눈은 아래(책)를 보지 않는다(폰 화면·앞쪽)
  }

  // 4) 고개는 들렸고 카메라 정면은 아님(측면에서 본 옆얼굴) — 눈이 아래를 보고 있을 때만 책으로 인정
  if (vertical !== null && vertical <= -ATTENTION_THRESHOLDS.gazeDownMin) {
    return 'focused';
  }

  // 5) 나머지 — 옆을 보거나 화면 밖을 응시
  return 'not_focused';
}

/**
 * v2.0.24 — laptop(중간) · webcam(높은 위치) 판정.
 * · 저장한 기기별 기준점이 있으면 그 주변(여유 허용치)을 우선 순공으로 본다.
 * · webcam 은 높은 각도에서 eyeLookDown 이 잡히지 않아도 기준 자세/고개 숙임(pitch >= 0.06)이면 순공.
 * · 고개 이탈·강한 위쪽 시선(폰 응시)은 계속 걸러 낸다. 졸음·자리 비움·누움·딴짓 물체는 엔진/게이트가 따로 막는다.
 */
function judgeDeviceStudyAttention(
  pose: Pose,
  gaze: EyeGaze | null,
  deviceKind: Exclude<CameraDeviceKind, 'phone_tablet'>,
  calibration: CalibrationProfile | null,
): StudyAttention {
  const p = DEVICE_ATTENTION_PROFILES[deviceKind];
  const absYaw = Math.abs(pose.yaw);
  const vertical = gaze ? gaze.vertical : null;

  if (calibration) {
    if (isNearDeviceCalibration(pose, calibration, deviceKind)) {
      if (deviceKind === 'webcam' && vertical !== null) {
        // 기준 시선보다 훨씬 위(폰 화면)를 강하게 보는 경우만 폰 응시로 막는다
        const base = calibration.eyeGazeVertical;
        const jumpedUp = typeof base === 'number' ? vertical - base >= 0.28 : vertical >= 0.35;
        if (vertical >= 0.3 && jumpedUp) return 'looking_at_phone';
      }
      return 'focused';
    }
    if (deviceKind === 'webcam') {
      if (vertical !== null && vertical >= 0.32) return 'looking_at_phone';
      return 'not_focused';
    }
    // laptop: 기준점을 벗어나도 예전처럼 정면 응시는 폰으로, 아래 숙임은 책으로 본다
    if (absYaw <= p.frontYaw && pose.pitch < p.downPitch) return 'looking_at_phone';
    if (vertical !== null && vertical >= ATTENTION_THRESHOLDS.gazeUpMin) return 'looking_at_phone';
    if (pose.pitch >= p.downPitch) {
      if (vertical === null || vertical <= -ATTENTION_THRESHOLDS.gazeDownMin) return 'focused';
      return 'looking_at_phone';
    }
    if (vertical !== null && vertical <= -ATTENTION_THRESHOLDS.gazeDownMin) return 'focused';
    return 'not_focused';
  }

  if (deviceKind === 'webcam') {
    // 고개 이탈: 좌우로 크게 돌아간 경우만 경고(여유 ±0.42)
    if (absYaw > p.maxYaw) return 'not_focused';
    // 높은 곳에서 내려다보는 카메라: 아래 숙임 기준을 0.06 으로 완화하고 eyeLookDown 은 강제하지 않는다
    if (pose.pitch >= p.downPitch) return 'focused';
    // 고개는 세워져 있지만 눈이 뚜렷하게 위(폰·화면)를 향할 때만 폰 응시
    if (vertical !== null && vertical >= 0.28) return 'looking_at_phone';
    // 시선 정보가 없거나 정면 부근이어도 자리 이탈·눈 감음·딴짓 물체가 아니면 여유 있게 순공
    return 'focused';
  }

  // laptop 기본(캘리브레이션 없음): 기존 기준에서 아래 숙임만 소폭 완화(pitch >= 0.12)
  if (absYaw <= p.frontYaw && pose.pitch < p.downPitch) return 'looking_at_phone';
  if (vertical !== null && vertical >= ATTENTION_THRESHOLDS.gazeUpMin) return 'looking_at_phone';
  if (pose.pitch >= p.downPitch) {
    if (vertical === null || vertical <= -ATTENTION_THRESHOLDS.gazeDownMin) return 'focused';
    return 'looking_at_phone';
  }
  if (vertical !== null && vertical <= -ATTENTION_THRESHOLDS.gazeDownMin) return 'focused';
  return 'not_focused';
}

// ---------------------------------------------------------------------------
// 안정화 — 정지는 즉시, 재개는 보수적으로
// ---------------------------------------------------------------------------

/** 상태별로 확정에 필요한 연속 표본 수 (250ms/표본) */
export const ATTENTION_CONFIRM_SAMPLES: Record<StudyAttention, number> = {
  focused: 3, // 재개: 연속 3표본 ≈ 0.75초 이상 안정적으로 책·노트 자세
  looking_at_phone: 1, // 즉시 (≈0.25초)
  eyes_closed: 1, // 엔진에서 1초 지속을 확인한 뒤 즉시 적용
  not_focused: 2, // ≤0.5초
  no_face: 2, // ≤0.5초 — 한 프레임 놓침 방지
  lying: 2, // v2.0.16 누움: 연속 2표본(≈0.5초) 지속되면 즉시 일시정지
};

export interface AttentionStabilizerState {
  /** 현재 확정된 상태. null = 첫 확정 전 */
  current: StudyAttention | null;
  candidate: StudyAttention | null;
  count: number;
}

export function createAttentionStabilizer(): AttentionStabilizerState {
  return { current: null, candidate: null, count: 0 };
}

/** 같은 표본이 연속으로 쌓여야 상태를 바꾼다 — 정지는 빠르게, 재개(focused)는 3표본 */
export function stepAttentionStabilizer(
  state: AttentionStabilizerState,
  sample: StudyAttention,
  confirmSamples: Record<StudyAttention, number> = ATTENTION_CONFIRM_SAMPLES,
): AttentionStabilizerState {
  if (sample === state.current) {
    return { current: state.current, candidate: null, count: 0 };
  }
  const count = state.candidate === sample ? state.count + 1 : 1;
  const required = Math.max(1, confirmSamples[sample] ?? 1);
  if (count >= required) {
    return { current: sample, candidate: null, count: 0 };
  }
  return { current: state.current, candidate: sample, count };
}

export interface AttentionFrame {
  /** null = 얼굴 없음(책만 비추기 포함) */
  pose: Pose | null;
  /** blendshape 기반 눈 시선·눈 감김. blendshape 를 못 얻는 환경이면 null */
  gaze: EyeGaze | null;
  /** blendshape 가 없을 때만 쓰는 EAR 폴백 값 */
  eyeAspect?: number | null;
  /** v2.0.16 — 눈 중심선 기울기(roll, 도). 없으면 0° 로 본다 */
  rollDeg?: number | null;
}

export interface AttentionEngineState {
  stabilizer: AttentionStabilizerState;
  /** 양쪽 눈이 연속으로 감긴 표본 수 */
  closedSamples: number;
}

export function createAttentionEngine(): AttentionEngineState {
  return { stabilizer: createAttentionStabilizer(), closedSamples: 0 };
}

/**
 * v2.0.8 카메라 판정 엔진의 한 스텝 (순수 함수).
 * · 얼굴 없음 → no_face (책만 비추기 등 — book 감지 여부와 무관하게 집중 아님)
 * · 양쪽 눈 감음이 EYES_CLOSED_MIN_SAMPLES(≈1초) 이상 연속 → eyes_closed 즉시 확정 (lectureMode 무관)
 * · 1~3표본(≈0.75초 미만)의 깜빡임은 판정을 바꾸지 않는다
 * · 그 외에는 judgeStudyAttention 결과를 안정화기에 넘긴다 (정지 즉시 · 재개 3표본)
 */
export function stepAttentionEngine(
  state: AttentionEngineState,
  frame: AttentionFrame,
  options: JudgeStudyAttentionOptions,
): AttentionEngineState {
  if (!frame.pose) {
    return {
      stabilizer: stepAttentionStabilizer(state.stabilizer, 'no_face'),
      closedSamples: 0,
    };
  }
  // v2.0.16 — 누운 자세(고개 좌우 기울기 roll >= 28° 또는 고개를 뒤로 크게 젖힘)는 두 모드 모두 즉시 정지.
  // 유지 중에는 완화된 임계값(roll >= 20° / pitch <= -0.10)으로 붙잡고, 정상 자세 3표본이어야 재개한다.
  const currentlyLying = state.stabilizer.current === 'lying';
  if (isLyingPose(frame.pose, frame.rollDeg, currentlyLying)) {
    return {
      stabilizer: stepAttentionStabilizer(state.stabilizer, 'lying'),
      closedSamples: 0,
    };
  }
  const eyesClosed = isEyesClosedFrame(frame);
  const closedSamples = eyesClosed ? state.closedSamples + 1 : 0;
  if (closedSamples >= EYES_CLOSED_MIN_SAMPLES) {
    return {
      stabilizer: { current: 'eyes_closed', candidate: null, count: 0 },
      closedSamples,
    };
  }
  if (eyesClosed) {
    return { stabilizer: state.stabilizer, closedSamples };
  }
  const attention = judgeStudyAttention(frame.pose, frame.gaze, options);
  return {
    stabilizer: stepAttentionStabilizer(state.stabilizer, attention),
    closedSamples,
  };
}

// ---------------------------------------------------------------------------
// 화면 인증 지속성 집계 — 250ms 샘플 루프의 숫자 카운터만으로 confirmed / pending 판정
// (영상·랜드마크는 저장·전송하지 않는다. 자녀에게 추가 확인 버튼·입력은 요구하지 않는다)
// ---------------------------------------------------------------------------

/** 세션 동안의 화면 인증 집계. 전부 메모리 위의 숫자 카운터다 */
export interface FocusAggregation {
  /** 집중 시간(focusRunning) 중 판정 루프가 돌아 나온 전체 샘플 수 (얼굴 없음 포함) */
  totalSamples: number;
  /** 순공(focus) 판정 샘플 수 */
  focusSamples: number;
  /** 얼굴 없음(자리 비움) 샘플 수 */
  noFaceSamples: number;
  /** 경고(warn) 판정 샘플 수 — 기기 정면 응시·공부 방향 벗어남 */
  warningSamples: number;
  /** 세션 중 앱 이탈(visibilitychange hidden) 횟수 */
  awayCount: number;
  /** 카메라가 켜져 실제로 얼굴 샘플을 잡은 누적 시간(ms) — 카메라 OFF·얼굴 없음·언마운트 중에는 늘지 않는다 */
  sampledMs: number;
  /** 집중 phase 가 실제로 흐른 순공 시간(ms) — 쉬는 시간·일시정지는 제외 */
  focusDurationMs: number;
  /** 카메라 샘플 커버리지 = sampledMs / focusDurationMs (0~1) */
  coverageRatio: number;
  /** 순공 비율 = focusSamples / totalSamples (0~1, 얼굴 없음도 분모에 포함) */
  focusRatio: number;
}

/** 파생 비율(coverageRatio·focusRatio)을 뺀 원시 카운터 */
export type FocusAggregationCounters = Omit<FocusAggregation, 'coverageRatio' | 'focusRatio'>;

/**
 * 판정 임계값 기본값 (조정 가능한 숫자 상수)
 * - 커버리지 50%: 순공 시간의 절반 이상은 카메라가 켜져 실제 얼굴 샘플을 잡아야 한다.
 *   시작 직후 한 프레임만 보고 카메라를 끄는 식의 적립을 막는다.
 * - 순공 비율 70%: 전체 샘플의 70% 이상이 순공 판정이어야 한다 (얼굴 없음·정면 경고도 분모에 포함).
 *   자리 비움이나 딴짓이 다수인 세션은 confirmed 대상이 아니다.
 * - 최소 샘플 4개(≈1초): 정상적으로 켜 둔 세션이면 금방 넘기고, 한두 틱으로는 통과하지 못한다.
 * 미달이어도 처벌·차감·반려가 아니라 기존처럼 확인 대기(pending)로 적립된다.
 */
export const MIN_COVERAGE_RATIO = 0.5;
export const MIN_FOCUS_RATIO = 0.7;
export const MIN_FOCUS_SAMPLES = 4;

export interface FocusVerificationThresholds {
  minCoverageRatio: number;
  minFocusRatio: number;
  minFocusSamples: number;
}

export const FOCUS_VERIFICATION_THRESHOLDS: FocusVerificationThresholds = {
  minCoverageRatio: MIN_COVERAGE_RATIO,
  minFocusRatio: MIN_FOCUS_RATIO,
  minFocusSamples: MIN_FOCUS_SAMPLES,
};

function clampRatio(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  return Math.min(1, value);
}

/** 카운터에서 비율(coverageRatio·focusRatio)을 계산해 완성된 집계 스냅샷을 만든다 */
export function makeFocusAggregation(partial: Partial<FocusAggregationCounters> = {}): FocusAggregation {
  const totalSamples = Math.max(0, partial.totalSamples ?? 0);
  const focusSamples = Math.max(0, partial.focusSamples ?? 0);
  const noFaceSamples = Math.max(0, partial.noFaceSamples ?? 0);
  const warningSamples = Math.max(0, partial.warningSamples ?? 0);
  const awayCount = Math.max(0, partial.awayCount ?? 0);
  const sampledMs = Math.max(0, partial.sampledMs ?? 0);
  const focusDurationMs = Math.max(0, partial.focusDurationMs ?? 0);
  const coverageRatio = focusDurationMs > 0 ? clampRatio(sampledMs / focusDurationMs) : 0;
  const focusRatio = totalSamples > 0 ? clampRatio(focusSamples / totalSamples) : 0;
  return {
    totalSamples,
    focusSamples,
    noFaceSamples,
    warningSamples,
    awayCount,
    sampledMs,
    focusDurationMs,
    coverageRatio,
    focusRatio,
  };
}

/** 빈 집계 (새 세션 시작 값) */
export const EMPTY_FOCUS_AGGREGATION: FocusAggregation = makeFocusAggregation();

/** 부모 화면·사유 문구에 쓰는 비율 표기: `화면 인증 82% · 커버리지 76%` */
export function formatFocusMetrics(agg: Pick<FocusAggregation, 'focusRatio' | 'coverageRatio'>): string {
  return `화면 인증 ${Math.round(clampRatio(agg.focusRatio) * 100)}% · 커버리지 ${Math.round(clampRatio(agg.coverageRatio) * 100)}%`;
}

export interface FocusVerificationResult {
  /** true = confirmed(양호), false = pending(부모 확인 대기) — 차감·반려 아님 */
  verified: boolean;
  bucket: 'confirmed' | 'pending';
  /** 결과 인증을 대신하는 짧은 사유 문구 (신뢰도 배지·부모 화면에 표시) */
  reason: string;
  coverageRatio: number;
  focusRatio: number;
}

/**
 * 집계 숫자만으로 화면 인증 통과 여부(confirmed / pending)를 판정한다.
 * 비율은 전달받은 필드가 아니라 원시 카운터에서 다시 계산한다 (서버 재계산과 같은 규칙).
 */
export function evaluateFocusVerification(
  agg: FocusAggregation,
  thresholds: Partial<FocusVerificationThresholds> = {},
): FocusVerificationResult {
  const t = { ...FOCUS_VERIFICATION_THRESHOLDS, ...thresholds };
  const coverageRatio = agg.focusDurationMs > 0 ? clampRatio(agg.sampledMs / agg.focusDurationMs) : 0;
  const focusRatio = agg.totalSamples > 0 ? clampRatio(agg.focusSamples / agg.totalSamples) : 0;
  const coveragePct = Math.round(coverageRatio * 100);
  const focusPct = Math.round(focusRatio * 100);

  if (coverageRatio < t.minCoverageRatio) {
    return {
      verified: false,
      bucket: 'pending',
      reason: `화면 인증 커버리지 부족 (${coveragePct}%)`,
      coverageRatio,
      focusRatio,
    };
  }
  if (focusRatio < t.minFocusRatio) {
    return {
      verified: false,
      bucket: 'pending',
      reason: `화면 인증 순공 비율 낮음 (${focusPct}%)`,
      coverageRatio,
      focusRatio,
    };
  }
  if (agg.totalSamples < t.minFocusSamples) {
    return {
      verified: false,
      bucket: 'pending',
      reason: `화면 인증 샘플 부족 (${agg.totalSamples}개)`,
      coverageRatio,
      focusRatio,
    };
  }
  return {
    verified: true,
    bucket: 'confirmed',
    reason: formatFocusMetrics({ focusRatio, coverageRatio }),
    coverageRatio,
    focusRatio,
  };
}
