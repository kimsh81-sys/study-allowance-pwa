// 공부하면 용돈줌 v2.0.14 — 부모 규칙: 학년별 시간당 용돈 추천 · ±100원 스텝 · 주/월 상한 기본 없음(무제한)
// 순수 모듈 — UI(ParentRulesPage)·포인트 로직(points.ts)·테스트가 모두 이 함수들만 사용한다.

import { formatWon } from './format';

// ---------------------------------------------------------------------------
// 학년 구간 4종 · 권장 평균 시간당 용돈
// ※ 실제 전국 통계가 아니라 '참고 예시'다 — 화면에도 그렇게 담백하게 적는다.
// ---------------------------------------------------------------------------
export type GradeBandId = 'elem_low' | 'elem_high' | 'middle' | 'high';

export interface GradeBandPreset {
  id: GradeBandId;
  /** 칩 라벨 — 초등 저 / 초등 고 / 중등 / 고등 */
  label: string;
  /** 학년 범위 — 초1~3 등 */
  grades: string;
  /** 권장 평균 시간당 용돈(원) */
  avgPerHour: number;
  /** 추천 금액 칩 4개(원/시간) */
  quickChips: number[];
}

export const GRADE_BANDS: GradeBandPreset[] = [
  { id: 'elem_low', label: '초등 저', grades: '초1~3', avgPerHour: 1500, quickChips: [1000, 1500, 2000, 3000] },
  { id: 'elem_high', label: '초등 고', grades: '초4~6', avgPerHour: 2000, quickChips: [1500, 2000, 2500, 3000] },
  { id: 'middle', label: '중등', grades: '중1~3', avgPerHour: 3000, quickChips: [2000, 3000, 4000, 5000] },
  { id: 'high', label: '고등', grades: '고1~3', avgPerHour: 4000, quickChips: [3000, 4000, 5000, 6000] },
];

/** 기본 선택 학년 — 기존 기본 단가 3,000원/시간과 자연스럽게 맞는다 */
export const DEFAULT_GRADE_BAND_ID: GradeBandId = 'middle';

/** 학년 선택을 기억하는 localStorage 키 */
export const GRADE_BAND_STORAGE_KEY = 'study-allowance-v2-grade-band';

export function isGradeBandId(value: unknown): value is GradeBandId {
  return GRADE_BANDS.some((b) => b.id === value);
}

export function getGradeBand(id: GradeBandId): GradeBandPreset {
  return GRADE_BANDS.find((b) => b.id === id) ?? GRADE_BANDS[2];
}

/** 한 줄 안내 — 예) '중등 권장 평균 · 시간당 3,000원' */
export function gradeGuideLine(id: GradeBandId): string {
  const band = getGradeBand(id);
  return `${band.label} 권장 평균 · 시간당 ${formatWon(band.avgPerHour)}`;
}

/** 정직한 근거 표기 — 과장된 '전국 통계' 같은 문구는 쓰지 않는다 */
export const GRADE_GUIDE_NOTE = '참고 예시';

// ---------------------------------------------------------------------------
// 시간당 용돈 — ±100원 스텝 · 직접 입력 클램프 · 1분당 금액
// ---------------------------------------------------------------------------
export const RATE_STEP = 100;
/** updateRules 가 '1원 이상'을 요구하므로 최소는 100원 */
export const RATE_MIN = 100;
export const RATE_MAX = 50000;

/** 직접 입력·스텝 값을 100~50,000원 안으로 안전하게 맞춘다(정수) */
export function clampRatePerHour(value: number): number {
  if (!Number.isFinite(value)) return RATE_MIN;
  return Math.min(RATE_MAX, Math.max(RATE_MIN, Math.round(value)));
}

/** ±100원 스텝 — 경계를 넘지 않도록 클램프까지 적용 */
export function stepRatePerHour(current: number, direction: 1 | -1): number {
  const base = clampRatePerHour(Number.isFinite(current) ? current : RATE_MIN);
  return clampRatePerHour(base + direction * RATE_STEP);
}

/** 1분마다 적립 표시 — 학생 화면 formatStudyRewardRule 과 같은 반올림(Math.round(rate/60)) */
export function perMinuteAmount(ratePerHour: number): number {
  const rate = clampRatePerHour(ratePerHour);
  return Math.round(rate / 60);
}

/** 예) 3,000원/시간 → '1분마다 50원' */
export function formatPerMinuteLine(ratePerHour: number): string {
  const perMin = perMinuteAmount(ratePerHour);
  if (perMin <= 0) return '1분마다 1원 미만';
  return `1분마다 ${formatWon(perMin)}`;
}

// ---------------------------------------------------------------------------
// 주 상한 · 월 상한 — 0 은 '없음(무제한)'
// ---------------------------------------------------------------------------
/** 주 상한 기본값 = 없음(무제한) */
export const DEFAULT_WEEKLY_CAP = 0;
/** 월 상한 기본값 = 없음(무제한) */
export const DEFAULT_MONTHLY_CAP = 0;
export const CAP_MAX = 10_000_000;

export interface CapChip {
  value: number;
  label: string;
}

export const WEEKLY_CAP_CHIPS: CapChip[] = [
  { value: 0, label: '없음' },
  { value: 10000, label: '1만원' },
  { value: 20000, label: '2만원' },
  { value: 30000, label: '3만원' },
  { value: 50000, label: '5만원' },
];

export const MONTHLY_CAP_CHIPS: CapChip[] = [
  { value: 0, label: '없음' },
  { value: 50000, label: '5만원' },
  { value: 100000, label: '10만원' },
  { value: 150000, label: '15만원' },
  { value: 200000, label: '20만원' },
];

/** 상한 접힌 영역 라벨 */
export const CAP_SECTION_LABEL = '상한 걸기 (선택)';
/** 상한이 모두 없을 때의 한 줄 상태 */
export const CAP_NONE_STATE_TEXT = '현재 제한 없음';

/** 0(또는 음수·비정상)은 '없음(무제한)' */
export function isCapUnlimited(cap: number): boolean {
  return !(Number.isFinite(cap) && cap > 0);
}

/** 상한 직접 입력 클램프 — 비우거나 0이면 없음(0) */
export function clampCap(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  return Math.min(CAP_MAX, Math.round(value));
}

/** 상한 짧은 표기 — 10000 → '1만원', 12000 → '12,000원' */
export function formatCapShort(cap: number): string {
  if (isCapUnlimited(cap)) return '없음';
  if (cap % 10000 === 0) return `${cap / 10000}만원`;
  return formatWon(cap);
}

/** 접힌 영역 요약 — '현재 제한 없음' 또는 '주 1만원 · 월 5만원' */
export function formatCapState(weeklyCap: number, monthlyCap: number): string {
  const parts: string[] = [];
  if (!isCapUnlimited(weeklyCap)) parts.push(`주 ${formatCapShort(weeklyCap)}`);
  if (!isCapUnlimited(monthlyCap)) parts.push(`월 ${formatCapShort(monthlyCap)}`);
  return parts.length === 0 ? CAP_NONE_STATE_TEXT : parts.join(' · ');
}

/** 학생·부모 화면 한도 표시 — 상한 없으면 '1,250원 / 제한 없음' */
export function formatCapProgress(used: number, cap: number): string {
  const safeUsed = Number.isFinite(used) ? Math.max(0, used) : 0;
  if (isCapUnlimited(cap)) return `${formatWon(safeUsed)} / 제한 없음`;
  return `${formatWon(safeUsed)} / ${formatWon(cap)}`;
}

/** 한도 게이지 퍼센트 — 상한이 없으면 0(채우지 않는다) */
export function capPercent(used: number, cap: number): number {
  if (isCapUnlimited(cap)) return 0;
  const safeUsed = Number.isFinite(used) ? Math.max(0, used) : 0;
  return Math.min(100, Math.round((safeUsed / cap) * 100));
}
