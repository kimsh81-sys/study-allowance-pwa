// 운동용(스쿼트) 로컬 기록 · 보상 계산 — 로컬 MVP 순수 로직
// · 기본 예시: 스쿼트 10개당 100원 (부모님이 금액 변경 가능 — 영구 약속 아님)
// · 달리기 없음 — 운동용은 스쿼트만 다룬다
// · 실제 지급은 부모 확인 후 수동 송금 (앱이 자동으로 돈을 보내지 않는다)

export const SQUAT_REPS_PER_REWARD = 10;
/** 기본 예시 금액 — 예시값이며 화면에서 바꿀 수 있다 */
export const DEFAULT_SQUAT_REWARD_PER_10 = 100;
export const SQUAT_REWARD_OPTIONS = [50, 100, 200, 500] as const;
export const SQUAT_MAX_REWARD_PER_10 = 10000;
export const EXERCISE_LOCAL_STORAGE_KEY = 'study-allowance-v2-squat-local';

export const EXERCISE_COPY = {
  sectionLabel: '미션용',
  fullTitle: '미션하면 용돈줌',
  title: '스쿼트',
  ruleLead: '기본 예시: 10개당 100원 (부모님이 금액 변경 가능)',
  setupCue: '폰을 세워두고 전신이 보이게 서세요',
  localNote: '로컬 기록 · 카메라 자동 횟수 인식 준비 중 · 부모 확인 후 수동 송금',
  rewardSource: '부모 용돈에서 지급',
  choreTitle: '심부름',
  choreNote: '집안일 · 생활 미션 준비 중',
} as const;

export interface SquatLocalState {
  /** YYYY-MM-DD (로컬) — 날짜가 바뀌면 오늘 횟수는 0부터 다시 센다 */
  dateKey: string;
  reps: number;
  /** 10개당 보상 금액(원) */
  rewardPer10: number;
}

function toSafeReps(value: unknown): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.floor(n));
}

function toSafeReward(value: unknown, fallback = DEFAULT_SQUAT_REWARD_PER_10): number {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return fallback;
  return Math.min(SQUAT_MAX_REWARD_PER_10, Math.floor(n));
}

/** 완료한 횟수에서 보상 계산: Math.floor(reps / 10) * rewardPer10 */
export function calcSquatReward(reps: number, rewardPer10: number = DEFAULT_SQUAT_REWARD_PER_10): number {
  const safeReps = toSafeReps(reps);
  const rate = toSafeReward(rewardPer10, 0);
  return Math.floor(safeReps / SQUAT_REPS_PER_REWARD) * rate;
}

export interface SquatSummary {
  reps: number;
  earned: number;
  /** 10개 단위로 채운 세트 수 */
  doneSets: number;
  /** 다음 세트까지 남은 개수 (방금 세트를 채웠으면 10) */
  repsToNext: number;
  /** 다음 100원(세트)까지 채울 비율 0~1 */
  setProgress: number;
}

export function summarizeSquat(reps: number, rewardPer10: number = DEFAULT_SQUAT_REWARD_PER_10): SquatSummary {
  const safeReps = toSafeReps(reps);
  const remainder = safeReps % SQUAT_REPS_PER_REWARD;
  return {
    reps: safeReps,
    earned: calcSquatReward(safeReps, rewardPer10),
    doneSets: Math.floor(safeReps / SQUAT_REPS_PER_REWARD),
    repsToNext: SQUAT_REPS_PER_REWARD - remainder,
    setProgress: remainder / SQUAT_REPS_PER_REWARD,
  };
}

export function stepSquatReps(state: SquatLocalState, delta: number): SquatLocalState {
  const d = Number.isFinite(delta) ? Math.trunc(delta) : 0;
  return { ...state, reps: Math.max(0, state.reps + d) };
}

export function setSquatRewardPer10(state: SquatLocalState, rewardPer10: number): SquatLocalState {
  return { ...state, rewardPer10: toSafeReward(rewardPer10, state.rewardPer10) };
}

/** localStorage 문자열 해석 — 날짜가 다르면 횟수만 0으로 새로 시작하고 금액 설정은 유지한다 */
export function parseSquatLocalState(
  raw: string | null,
  todayKey: string,
  defaultReward: number = DEFAULT_SQUAT_REWARD_PER_10,
): SquatLocalState {
  const base: SquatLocalState = { dateKey: todayKey, reps: 0, rewardPer10: toSafeReward(defaultReward) };
  if (!raw) return base;
  try {
    const parsed = JSON.parse(raw) as Partial<SquatLocalState> | null;
    if (!parsed || typeof parsed !== 'object') return base;
    const reward = toSafeReward(parsed.rewardPer10, base.rewardPer10);
    const sameDay = parsed.dateKey === todayKey;
    return { dateKey: todayKey, reps: sameDay ? toSafeReps(parsed.reps) : 0, rewardPer10: reward };
  } catch {
    return base;
  }
}
