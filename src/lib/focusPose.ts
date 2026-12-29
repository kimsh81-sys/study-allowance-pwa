// 공부하면 용돈줌 — 웹캠 고개 방향(yaw/pitch) 순공 판정 순수 로직
// MediaPipe FaceLandmarker 의 468 랜드마크에서 고개 방향을 추정하고,
// '이 방향이 공부' 2D 캘리브레이션과 PC 인강 모드 예외를 적용해 순공/경고를 판정한다.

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
