// 부모 스쿼트 응원 포인트 — 10개당 10P · 하루 최대 100P(100개) — v2.0.4
// · 부모님이 스쿼트를 하면 앱 응원 포인트를 준다: min(100, Math.floor(reps / 10) * 10)
// · 자녀 용돈 정산(현금)과 섞이지 않는 별도의 '앱 응원 포인트'다 — 현금 아님, 지급 대상 금액에 미합산.
// · 기록은 부모 기기 localStorage에만 저장한다.
// · v2.0.4: 부모 하단 탭의 '미션용'(/parent/mission)으로 옮겼다. 자녀와 같은 스쿼트 자세 판독기
//   레이아웃을 쓰되 부모 미션은 사진을 찍거나 저장하지 않는다.
// 이 파일의 순수 로직은 단위 테스트(tests/parentSquatPoints.test.ts)로 검증한다.

export const PARENT_SQUAT_STORAGE_KEY = 'study-allowance-parent-squat-points-v1';
export const PARENT_SQUAT_REPS_PER_SET = 10;
export const PARENT_SQUAT_POINTS_PER_SET = 10;
export const PARENT_SQUAT_DAILY_MAX_REPS = 100;
export const PARENT_SQUAT_DAILY_MAX_POINTS = 100;

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface ParentSquatState {
  /** YYYY-MM-DD (로컬) */
  dateKey: string;
  /** 오늘 한 스쿼트 횟수 (0~100) */
  reps: number;
  /** 지난 날짜까지 누적된 응원 포인트 */
  bankedPoints: number;
}

export interface ParentSquatSummary {
  dateKey: string;
  reps: number;
  todayPoints: number;
  totalPoints: number;
  capReached: boolean;
  repsToCap: number;
  capProgress: number;
}

export const PARENT_SQUAT_POINTS_COPY = {
  badge: '앱 응원 포인트 · 현금 아님',
  title: '부모 스쿼트 응원 포인트',
  rule: '10개당 10P · 하루 최대 100P (100개)',
  progressLabel: '오늘 진행도',
  totalLabel: '누적 포인트',
  todayLabel: '오늘 모은 응원 포인트',
  addLabel: '+10개 기록',
  addOneLabel: '+1개 기록',
  minusLabel: '-10개',
  resetLabel: '초기화',
  capReached: '오늘 포인트 적립 완료 · 100/100P',
  capNote: '10개 단위로만 적립돼요(10개 미만 미적립)',
  capLeftNote: '10개마다 10P',
  honestNote: '자녀 용돈 정산과 별도의 앱 응원 포인트예요.',
  photoNote: '부모 미션은 사진을 찍거나 저장하지 않아요',
  localNote: '부모 기기 로컬 기록 · 현금 지급 아님',
} as const;

function toSafeReps(value: unknown): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.floor(n));
}

function toSafePoints(value: unknown): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.floor(n));
}

/** 10개 미만은 미적립, 10개당 10P, 하루 최대 100P (100개) — 150개도 100P에서 멈춘다 */
export function calcParentSquatPoints(reps: number): number {
  const sets = Math.floor(toSafeReps(reps) / PARENT_SQUAT_REPS_PER_SET);
  return Math.min(PARENT_SQUAT_DAILY_MAX_POINTS, sets * PARENT_SQUAT_POINTS_PER_SET);
}

export function createParentSquatState(dateKey: string): ParentSquatState {
  return { dateKey, reps: 0, bankedPoints: 0 };
}

/** 날짜가 바뀌면 오늘 횟수는 0으로 새로 시작하고 지난 날의 포인트는 누적에 넣는다 */
export function parseParentSquatState(raw: string | null, todayKey: string): ParentSquatState {
  const base = createParentSquatState(todayKey);
  if (!raw) return base;
  try {
    const parsed = JSON.parse(raw) as Partial<ParentSquatState> | null;
    if (!parsed || typeof parsed !== 'object') return base;
    const reps = toSafeReps(parsed.reps);
    const banked = toSafePoints(parsed.bankedPoints);
    if (parsed.dateKey === todayKey) return { dateKey: todayKey, reps, bankedPoints: banked };
    return { dateKey: todayKey, reps: 0, bankedPoints: banked + calcParentSquatPoints(reps) };
  } catch {
    return base;
  }
}

export function summarizeParentSquat(state: ParentSquatState, todayKey: string): ParentSquatSummary {
  const live = state.dateKey === todayKey
    ? state
    : parseParentSquatState(JSON.stringify(state), todayKey);
  const reps = Math.min(PARENT_SQUAT_DAILY_MAX_REPS, toSafeReps(live.reps));
  const todayPoints = calcParentSquatPoints(reps);
  const banked = toSafePoints(live.bankedPoints);
  return {
    dateKey: todayKey,
    reps,
    todayPoints,
    totalPoints: banked + todayPoints,
    capReached: todayPoints >= PARENT_SQUAT_DAILY_MAX_POINTS,
    repsToCap: Math.max(0, PARENT_SQUAT_DAILY_MAX_REPS - reps),
    capProgress: reps / PARENT_SQUAT_DAILY_MAX_REPS,
  };
}

/** 오늘 횟수를 더한다. 하루 상한 100개를 넘지 않게 멈춘다. */
export function addParentSquatReps(state: ParentSquatState, todayKey: string, delta: number): ParentSquatState {
  const live = state.dateKey === todayKey ? state : parseParentSquatState(JSON.stringify(state), todayKey);
  const d = Number.isFinite(delta) ? Math.trunc(delta) : 0;
  const reps = Math.min(PARENT_SQUAT_DAILY_MAX_REPS, Math.max(0, toSafeReps(live.reps) + d));
  return { ...live, reps };
}

/** 오늘 기록만 0으로 되돌린다 (지난 날 누적 포인트는 유지) */
export function resetParentSquatToday(state: ParentSquatState, todayKey: string): ParentSquatState {
  const live = state.dateKey === todayKey ? state : parseParentSquatState(JSON.stringify(state), todayKey);
  return { ...live, reps: 0 };
}

export function loadParentSquatState(storage?: StorageLike | null, todayKey = ''): ParentSquatState {
  try {
    return parseParentSquatState(storage ? storage.getItem(PARENT_SQUAT_STORAGE_KEY) : null, todayKey);
  } catch {
    return createParentSquatState(todayKey);
  }
}

export function saveParentSquatState(storage: StorageLike | null | undefined, state: ParentSquatState): void {
  try {
    storage?.setItem(PARENT_SQUAT_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // 저장 실패해도 화면 상태로 계속
  }
}

export function parentSquatProgressLine(summary: ParentSquatSummary): string {
  return `${summary.reps}/${PARENT_SQUAT_DAILY_MAX_REPS}개 · 오늘 ${summary.todayPoints}/${PARENT_SQUAT_DAILY_MAX_POINTS}P`;
}
