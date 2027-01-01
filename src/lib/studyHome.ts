import type { StudySession } from '../types/v18';

/**
 * v2.0.17 — 공부용 첫 화면 배치 규칙
 *
 * 사용자 요청(2027-01-01):
 *   "방금 끝난 공부는 2시간 안에 끝난 경우가 있을 경우만 보여 주고, 없을 경우에는 카드를 내려줘.
 *    초기 사용자에게는 타이머 카드를 위로 올려줘."
 *
 * · `방금 끝난 공부`(lastEnded) 카드는 완료 시각(ended_at)이 지금부터 2시간 이내일 때만 보여 준다.
 * · 2시간이 지났거나 끝난 세션이 없으면 카드를 숨기고, 어두운 `공부 타이머` 카드를 화면 맨 위로 올린다.
 *   (공부 기록 0건인 초기 사용자뿐 아니라 최근 2시간 이내 완료 세션이 없는 사용자 모두 포함)
 */

/** `방금 끝난 공부` 카드를 보여 주는 최대 경과 시간 — 2시간 */
export const LAST_ENDED_VISIBLE_MS = 2 * 60 * 60 * 1000;

export type StudyHomeBlock = 'lastEnded' | 'earned' | 'timer';

type EndedAtLike = Pick<StudySession, 'ended_at'> | null | undefined;

/** 완료 시각이 기준 시각(nowMs)으로부터 2시간 이내인가 */
export function isRecentlyEndedSession(session: EndedAtLike, nowMs: number): boolean {
  if (!session) return false;
  const endedMs = new Date(session.ended_at).getTime();
  if (!Number.isFinite(endedMs) || !Number.isFinite(nowMs)) return false;
  return nowMs - endedMs <= LAST_ENDED_VISIBLE_MS;
}

/** `방금 끝난 공부` 카드 노출 여부 — lastEnded 가 있고 그 세션이 2시간 이내 완료일 때만 */
export function shouldShowLastEnded(session: EndedAtLike, nowMs: number): boolean {
  return isRecentlyEndedSession(session, nowMs);
}

/**
 * 초기 사용자(공부 기록 0건 또는 최근 2시간 이내 완료 세션 없음)인가.
 * 이때는 타이머 카드를 위로 올려 첫 화면 맨 위에 둔다.
 */
export function isInitialStudyUser(
  sessions: ReadonlyArray<Pick<StudySession, 'ended_at'>>,
  nowMs: number,
): boolean {
  return !sessions.some((s) => isRecentlyEndedSession(s, nowMs));
}

/** 공부용 첫 화면 블록 순서 — 방금 끝난 공부가 보일 때만 맨 위에, 아니면 타이머 카드가 맨 위 */
export function getStudyHomeOrder(showLastEnded: boolean): StudyHomeBlock[] {
  return showLastEnded ? ['lastEnded', 'earned', 'timer'] : ['timer', 'earned'];
}

export interface StudyHomeLayout {
  showLastEnded: boolean;
  isInitialUser: boolean;
  order: StudyHomeBlock[];
}

/** 공부용 첫 화면 상태(스토어 state 일부)에서 배치를 결정한다 */
export function resolveStudyHomeLayout(
  params: {
    lastEnded: EndedAtLike;
    sessions: ReadonlyArray<Pick<StudySession, 'ended_at'>>;
  },
  nowMs: number,
): StudyHomeLayout {
  const showLastEnded = shouldShowLastEnded(params.lastEnded, nowMs);
  return {
    showLastEnded,
    isInitialUser: isInitialStudyUser(params.sessions, nowMs),
    order: getStudyHomeOrder(showLastEnded),
  };
}
