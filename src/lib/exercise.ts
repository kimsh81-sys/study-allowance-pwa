// 미션용(스쿼트) 로컬 기록 · 보상 계산 — v2.0.4
// · 10개 단위 적립: Math.floor(reps / 10) * rewardPer10 (10개 미만은 이월 없이 미적립)
// · 하루 상한 기본 100개 (수정 가능) — 상한까지의 10개 세트만 적립한다
// · 기본 예시: 10개당 100원 (부모님이 금액 변경 가능 — 영구 약속 아님)
// · 달리기 없음 — 미션용은 스쿼트만 다룬다
// · 실제 지급은 부모 확인 후 수동 송금 (앱이 자동으로 돈을 보내지 않는다)

import { formatNumber, formatWon } from './format';

export const SQUAT_REPS_PER_REWARD = 10;
/** 기본 예시 금액 — 예시값이며 화면에서 바꿀 수 있다 */
export const DEFAULT_SQUAT_REWARD_PER_10 = 100;
export const SQUAT_REWARD_OPTIONS = [0, 50, 100, 200, 500] as const;
export const SQUAT_MAX_REWARD_PER_10 = 10000;

/** 하루 상한 기본값 — 100개 (사용자가 화면에서 바꿀 수 있다) */
export const DEFAULT_DAILY_CAP_REPS = 100;
export const SQUAT_CAP_OPTIONS = [50, 100, 150, 200] as const;
export const SQUAT_CAP_STEP = 10;
export const SQUAT_MIN_DAILY_CAP_REPS = 10;
export const SQUAT_MAX_DAILY_CAP_REPS = 1000;

export const EXERCISE_LOCAL_STORAGE_KEY = 'study-allowance-v2-squat-local';

export const EXERCISE_COPY = {
  sectionLabel: '미션용',
  fullTitle: '미션하면 용돈줌',
  title: '스쿼트',
  ruleLead: '기본 예시: 10개당 100원 (부모님이 금액 변경 가능)',
  setupCue: '폰을 세워두고 무릎까지 보이게 서세요',
  localNote: '부모 확인 후 수동 송금',
  rewardSource: '부모 용돈에서 지급',
  choreTitle: '심부름',
  choreNote: '집안일 · 생활 미션 준비 중',
  // v2.0.1 — 10개 단위 적립 · 하루 상한 안내
  unitNote: '10개 단위로만 적립돼요(10개 미만 미적립)',
  capLead: '하루 상한',
  capNote: '10개 단위로 적용돼요 (최소 10개)',
  capReached: '오늘은 여기까지',
  capReachedNote: '하루 상한을 채웠어요. 더 세어도 연습 기록만 남고 적립은 늘지 않아요.',
  // v2.0.5 — 온디바이스 카메라 자세 판독
  // v2.0.6 — 미션용 가운데 큼직한 단일 메인 버튼 문구('운동 시작')
  // v2.0.15 — 수동 기록 UI 제거(카메라 자동 인식으로만 횟수를 센다)
  cameraStart: '운동 시작',
  cameraStop: '카메라 끄기',
  maxDailyLabel: '하루 최대',
  // v2.0.3 — 0원(기록만) 옵션
  zeroRewardLine: '용돈 없음 · 건강 기록만',
  zeroUnitNote: '기록만 쌓여요',
} as const;

export interface SquatLocalState {
  /** YYYY-MM-DD (로컬) — 날짜가 바뀌면 오늘 횟수는 0부터 다시 센다 */
  dateKey: string;
  /** 오늘 누적 횟수 (상한을 넘어가도 연습 기록은 계속 쌓인다) */
  reps: number;
  /** 10개당 보상 금액(원) */
  rewardPer10: number;
  /** 하루 상한 개수 (10개 단위, 최소 10 ~ 최대 1000) */
  dailyCapReps: number;
}

function toSafeReps(value: unknown): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.floor(n));
}

function toSafeReward(value: unknown, fallback = DEFAULT_SQUAT_REWARD_PER_10): number {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) return fallback;
  return Math.min(SQUAT_MAX_REWARD_PER_10, Math.floor(n));
}

/** 하루 상한 정규화 — 10개 단위로 내림, 최소 10 ~ 최대 1000, 값이 없으면 기본 100 */
export function normalizeDailyCap(value: unknown, fallback = DEFAULT_DAILY_CAP_REPS): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  const stepped = Math.floor(n / SQUAT_CAP_STEP) * SQUAT_CAP_STEP;
  return Math.min(SQUAT_MAX_DAILY_CAP_REPS, Math.max(SQUAT_MIN_DAILY_CAP_REPS, stepped));
}

/** 완료한 횟수에서 보상 계산: Math.floor(reps / 10) * rewardPer10 (10개 미만은 미적립) */
export function calcSquatReward(reps: number, rewardPer10: number = DEFAULT_SQUAT_REWARD_PER_10): number {
  const safeReps = toSafeReps(reps);
  const rate = toSafeReward(rewardPer10, 0);
  return Math.floor(safeReps / SQUAT_REPS_PER_REWARD) * rate;
}

/** 하루 최대 금액: Math.floor(capReps / 10) * rewardPer10 */
export function calcMaxDailyReward(
  capReps: number = DEFAULT_DAILY_CAP_REPS,
  rewardPer10: number = DEFAULT_SQUAT_REWARD_PER_10,
): number {
  const cap = normalizeDailyCap(capReps);
  const rate = toSafeReward(rewardPer10, 0);
  return Math.floor(cap / SQUAT_REPS_PER_REWARD) * rate;
}

/** 세션을 나눠 세더라도 오늘 누적에 합산한다 (날짜가 같으면 기존 누적 + 이번 세션) */
export function accumulateDailyReps(todayReps: number, sessionReps: number): number {
  return toSafeReps(todayReps) + toSafeReps(sessionReps);
}

export interface SquatSummary {
  /** 오늘 누적 횟수 (연습 포함) */
  reps: number;
  /** 하루 상한 개수 */
  capReps: number;
  /** 하루 상한까지 반영된 오늘 적립액 */
  earned: number;
  /** 하루 최대 금액 (상한까지 다 채웠을 때) */
  maxDailyReward: number;
  /** 10개 단위로 인정된 세트 수 (상한까지) */
  doneSets: number;
  /** 다음 세트까지 남은 개수 (방금 세트를 채웠으면 10) */
  repsToNext: number;
  /** 다음 세트 진행률 0~1 */
  setProgress: number;
  /** 하루 상한 도달 여부 */
  capReached: boolean;
  /** 상한까지 남은 개수 (도달하면 0) */
  repsToCap: number;
  /** 상한 대비 진행률 0~1 */
  capProgress: number;
  /** 상한을 넘겨 연습으로만 기록된 횟수 */
  extraReps: number;
}

/**
 * 오늘 요약 — 하루 누적 횟수에서 상한까지의 10개 세트만 적립한다.
 * 상한 도달 후 추가 세션(+30개 등)은 reps만 늘고 earned는 늘지 않는다.
 */
export function summarizeSquat(
  reps: number,
  rewardPer10: number = DEFAULT_SQUAT_REWARD_PER_10,
  capReps: number = DEFAULT_DAILY_CAP_REPS,
): SquatSummary {
  const safeReps = toSafeReps(reps);
  const rate = toSafeReward(rewardPer10, 0);
  const cap = normalizeDailyCap(capReps);
  const capSets = Math.floor(cap / SQUAT_REPS_PER_REWARD);
  const countedSets = Math.min(Math.floor(safeReps / SQUAT_REPS_PER_REWARD), capSets);
  const remainder = safeReps % SQUAT_REPS_PER_REWARD;
  const maxDailyReward = capSets * rate;
  return {
    reps: safeReps,
    capReps: cap,
    earned: countedSets * rate,
    maxDailyReward,
    doneSets: countedSets,
    repsToNext: SQUAT_REPS_PER_REWARD - remainder,
    setProgress: remainder / SQUAT_REPS_PER_REWARD,
    capReached: safeReps >= cap,
    repsToCap: Math.max(0, cap - safeReps),
    capProgress: cap > 0 ? Math.min(1, safeReps / cap) : 0,
    extraReps: Math.max(0, safeReps - cap),
  };
}

export function stepSquatReps(state: SquatLocalState, delta: number): SquatLocalState {
  const d = Number.isFinite(delta) ? Math.trunc(delta) : 0;
  return { ...state, reps: Math.max(0, state.reps + d) };
}

export function setSquatRewardPer10(state: SquatLocalState, rewardPer10: number): SquatLocalState {
  return { ...state, rewardPer10: toSafeReward(rewardPer10, state.rewardPer10) };
}

export function setSquatDailyCap(state: SquatLocalState, capReps: number): SquatLocalState {
  return { ...state, dailyCapReps: normalizeDailyCap(capReps, state.dailyCapReps) };
}

/**
 * 세션 하나를 오늘 누적에 합산한다 (로컬 날짜 기준).
 * — 날짜가 바뀌었으면 오늘 횟수는 0에서 새로 시작하고 금액·상한 설정은 유지한다.
 */
export function addSquatSession(state: SquatLocalState, todayKey: string, sessionReps: number): SquatLocalState {
  const base: SquatLocalState =
    state.dateKey === todayKey ? state : { ...state, dateKey: todayKey, reps: 0 };
  return { ...base, reps: accumulateDailyReps(base.reps, sessionReps) };
}

/** localStorage 문자열 해석 — 날짜가 다르면 횟수만 0으로 새로 시작하고 금액·상한 설정은 유지한다 */
export function parseSquatLocalState(
  raw: string | null,
  todayKey: string,
  defaultReward: number = DEFAULT_SQUAT_REWARD_PER_10,
  defaultCap: number = DEFAULT_DAILY_CAP_REPS,
): SquatLocalState {
  const base: SquatLocalState = {
    dateKey: todayKey,
    reps: 0,
    rewardPer10: toSafeReward(defaultReward),
    dailyCapReps: normalizeDailyCap(defaultCap),
  };
  if (!raw) return base;
  try {
    const parsed = JSON.parse(raw) as Partial<SquatLocalState> | null;
    if (!parsed || typeof parsed !== 'object') return base;
    const reward = toSafeReward(parsed.rewardPer10, base.rewardPer10);
    const cap = normalizeDailyCap(parsed.dailyCapReps, base.dailyCapReps);
    const sameDay = parsed.dateKey === todayKey;
    return {
      dateKey: todayKey,
      reps: sameDay ? toSafeReps(parsed.reps) : 0,
      rewardPer10: reward,
      dailyCapReps: cap,
    };
  } catch {
    return base;
  }
}

/** 0원(기록만) 옵션인지 — 10개당 보상이 0원이면 용돈 적립 없이 기록만 한다 */
export function isZeroSquatReward(rewardPer10: number): boolean {
  return toSafeReward(rewardPer10, 0) === 0;
}

/** 오늘 쌓은 용돈 아래 보조 문구 — 0원이면 '용돈 없음 · 건강 기록만' */
export function formatSquatRewardSubline(rewardPer10: number): string {
  return isZeroSquatReward(rewardPer10)
    ? EXERCISE_COPY.zeroRewardLine
    : `10개마다 ${formatWon(rewardPer10)} · ${EXERCISE_COPY.rewardSource}`;
}

/** 10개 단위 안내 — 0원이면 '기록만 쌓여요' */
export function formatSquatUnitNote(rewardPer10: number): string {
  return isZeroSquatReward(rewardPer10) ? EXERCISE_COPY.zeroUnitNote : EXERCISE_COPY.unitNote;
}

/** 오늘 진행도 — 0원이면 '{reps}/{cap}개 · 기록만', 아니면 '{reps}/{cap}개 · {earned}/{max}원' */
export function formatSquatProgress(summary: SquatSummary, rewardPer10: number): string {
  if (isZeroSquatReward(rewardPer10)) return `${summary.reps}/${summary.capReps}개 · 기록만`;
  return `${summary.reps}/${summary.capReps}개 · ${formatNumber(summary.earned)}/${formatNumber(summary.maxDailyReward)}원`;
}

/** 하루 최대 표시 — 0원이면 '하루 최대 {cap}개 · 용돈 0원 (기록만)' */
export function formatSquatMaxDaily(summary: SquatSummary, rewardPer10: number): string {
  return isZeroSquatReward(rewardPer10)
    ? `하루 최대 ${summary.capReps}개 · 용돈 0원 (기록만)`
    : `하루 최대 ${formatWon(summary.maxDailyReward)}`;
}

/** 보상 기준 카드 우측 요약 — 0원이면 '용돈 없음 · 하루 {cap}개' */
export function formatSquatRewardRateLabel(rewardPer10: number, capReps: number): string {
  return isZeroSquatReward(rewardPer10)
    ? `용돈 없음 · 하루 ${capReps}개`
    : `10개당 ${formatWon(rewardPer10)} · 하루 ${capReps}개`;
}

/**
 * 학생 화면의 읽기 전용 적용 기준 한 줄 — 부모 규칙의 단가·하루 상한을 그대로 반영한다.
 * · 100원/100개 → '10개당 100원 · 하루 최대 1,000원'
 * · 0원 → '기록만 · 용돈 없음'
 */
export function formatSquatAppliedRule(
  rewardPer10: number = DEFAULT_SQUAT_REWARD_PER_10,
  capReps: number = DEFAULT_DAILY_CAP_REPS,
): string {
  const cap = normalizeDailyCap(capReps);
  const rate = toSafeReward(rewardPer10, 0);
  if (isZeroSquatReward(rate)) return '기록만 · 용돈 없음';
  return `10개당 ${formatWon(rate)} · 하루 최대 ${formatWon(calcMaxDailyReward(cap, rate))}`;
}

/**
 * 부모 규칙 화면의 실시간 미리보기 — 단가·하루 상한을 바꾸는 즉시 최대 금액까지 보여 준다.
 * · 100원/100개 → '10개당 100원 · 하루 최대 100개 → 하루 최대 1,000원'
 * · 0원 → '기록만 · 용돈 지급 없음'
 */
export function formatSquatRulePreview(
  rewardPer10: number = DEFAULT_SQUAT_REWARD_PER_10,
  capReps: number = DEFAULT_DAILY_CAP_REPS,
): string {
  const cap = normalizeDailyCap(capReps);
  const rate = toSafeReward(rewardPer10, 0);
  if (isZeroSquatReward(rate)) return '기록만 · 용돈 지급 없음';
  return `10개당 ${formatWon(rate)} · 하루 최대 ${cap}개 → 하루 최대 ${formatWon(calcMaxDailyReward(cap, rate))}`;
}
