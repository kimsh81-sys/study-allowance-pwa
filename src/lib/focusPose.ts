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
