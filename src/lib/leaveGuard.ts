/**
 * 공부하면 용돈줌 v2.0.19 — 공부 중 이탈(창 닫기 · 백그라운드) 가드 순수 로직
 *
 * 사용자 요청(2027-01-01):
 *   "공부하다가 창닫으면 알림창에 공부중이에요~!! 이런알림 띄워주고 그상태가 10분이상되면
 *    시간반영 시켜놓고 앱종료해서 다시켤땐 공부화면이아니라 첫화면이 나오도록"
 *
 * · 이탈 시점(`backgrounded_at`)과 그때까지의 누적 공부 시간(`elapsed_ms_at_leave`)을 저장한다.
 * · 이탈 후 10분(600_000ms) 이상 지나면 이탈 직전까지의 공부 시간만 반영하고 세션을 자동 종료한다.
 *   (v2.0.16 원칙 유지 — 이탈해 있던 방치 시간은 공부 시간에 0초도 더하지 않는다)
 * · 자동 종료는 클레임 키로 한 번만 실행해 중복 반영·이중 적립을 막는다.
 *
 * 이 파일의 로직은 단위 테스트(tests/v219LeaveAndHome.test.ts)로 검증한다.
 */

import type { TimerState } from '../types/v18';

/** 이탈 후 이 시간(10분)이 지나면 자동 반영·종료한다 */
export const LEAVE_AUTO_FINISH_MS = 10 * 60 * 1000;

/** 자동 종료 정산 중복 반영 방지 클레임 키 접두사 (localStorage) */
export const AUTO_FINISH_CLAIM_PREFIX = 'study-allowance-v2.0.19-auto-finish-';

/** 자동 반영 한 줄 안내 문구의 앞·뒤 — 예: `방금 전 공부 12분 반영됐어요` */
export const AUTO_FINISHED_NOTICE_PREFIX = '방금 전 공부 ';
export const AUTO_FINISHED_NOTICE_SUFFIX = ' 반영됐어요';

export interface ClaimStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/** 이탈 시각으로부터 10분이 지났는가 */
export function isLeaveExpired(backgroundedAt: number | null | undefined, now: number): boolean {
  if (backgroundedAt == null || !Number.isFinite(backgroundedAt) || !Number.isFinite(now)) return false;
  return now - backgroundedAt >= LEAVE_AUTO_FINISH_MS;
}

/** 10분까지 남은 시간(ms) — 이미 지났으면 0 */
export function remainingLeaveMs(backgroundedAt: number | null | undefined, now: number): number {
  if (backgroundedAt == null || !Number.isFinite(backgroundedAt) || !Number.isFinite(now)) return 0;
  const elapsed = Math.max(0, now - backgroundedAt);
  return Math.max(0, LEAVE_AUTO_FINISH_MS - elapsed);
}

/** 이탈 시점에 기록해 둔 누적 공부 시간(ms) — 없거나 비정상이면 0 */
export function safeElapsedAtLeave(
  timer: Pick<TimerState, 'elapsed_ms_at_leave'> | null | undefined,
): number {
  const v = timer?.elapsed_ms_at_leave;
  if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) return 0;
  return Math.floor(v);
}

export function autoFinishClaimKey(sessionStartedAt: number): string {
  return `${AUTO_FINISH_CLAIM_PREFIX}${Math.round(sessionStartedAt)}`;
}

/**
 * 자동 종료 정산 클레임 — 같은 세션(session_started_at)은 한 번만 반영한다.
 * · localStorage 에 클레임이 이미 있으면 false (다른 탭·이전 로드에서 이미 정산됨)
 * · localStorage 접근이 막힌 환경(프라이빗 모드 등)은 프로세스 내 Set 으로 대체
 */
const memoryClaims = new Set<string>();

export function claimAutoFinishOnce(
  sessionStartedAt: number,
  storage?: ClaimStorage | null,
): boolean {
  const key = autoFinishClaimKey(sessionStartedAt);
  if (memoryClaims.has(key)) return false;
  try {
    if (storage) {
      if (storage.getItem(key) != null) {
        memoryClaims.add(key);
        return false;
      }
      storage.setItem(key, String(Date.now()));
      memoryClaims.add(key);
      return true;
    }
  } catch {
    // 저장소 접근 불가 — 메모리 클레임으로 계속 진행
  }
  memoryClaims.add(key);
  return true;
}

/** 테스트·데모 초기화용 — 프로세스 내 클레임 기록을 비운다 */
export function clearAutoFinishClaims(): void {
  memoryClaims.clear();
}

/**
 * 자동 반영 한 줄 안내 문구 — 예: `방금 전 공부 12분 반영됐어요`
 * · 1분 미만은 초, 1시간 이상은 `○시간 ○분`
 */
export function formatAutoFinishedNotice(activeSeconds: number): string {
  const sec = Math.max(0, Math.floor(Number.isFinite(activeSeconds) ? activeSeconds : 0));
  let amount: string;
  if (sec < 60) {
    amount = `${sec}초`;
  } else {
    const mins = Math.round(sec / 60);
    if (mins < 60) {
      amount = `${mins}분`;
    } else {
      const h = Math.floor(mins / 60);
      const m = mins % 60;
      amount = m > 0 ? `${h}시간 ${m}분` : `${h}시간`;
    }
  }
  return `${AUTO_FINISHED_NOTICE_PREFIX}${amount}${AUTO_FINISHED_NOTICE_SUFFIX}`;
}

/**
 * 저장된 타이머가 '이탈 시각 + 10분 이상' 상태인가 — 앱 로드 시 자동 반영·종료 판정.
 * · 이탈 표시(`backgrounded_at`)가 없는 예전 형식 타이머는 해당하지 않는다(v2.0.16 복구 로직 유지)
 * · 이미 자동 종료 클레임이 찍힌 타이머는 다시 정산하지 않는다
 */
export function shouldAutoFinishTimerOnLoad(
  timer: Pick<TimerState, 'backgrounded_at' | 'auto_finish_claimed'> | null | undefined,
  now: number,
): boolean {
  if (!timer) return false;
  if (timer.auto_finish_claimed) return false;
  return isLeaveExpired(timer.backgrounded_at, now);
}

export interface LeaveMark {
  backgroundedAt: number;
  elapsedMs: number;
}

/**
 * 타이머에 기록할 이탈 표시 값.
 * 이미 이탈 표시가 있으면(visibilitychange → pagehide 순서) 최초 이탈 시각과 그때의 누적 시간을 유지한다.
 */
export function resolveBackgroundMark(
  timer: Pick<TimerState, 'backgrounded_at' | 'elapsed_ms_at_leave'>,
  now: number,
  elapsedMs: number,
): LeaveMark {
  if (timer.backgrounded_at != null && Number.isFinite(timer.backgrounded_at)) {
    return { backgroundedAt: timer.backgrounded_at, elapsedMs: safeElapsedAtLeave(timer) };
  }
  return { backgroundedAt: now, elapsedMs: Math.max(0, Math.floor(Number.isFinite(elapsedMs) ? elapsedMs : 0)) };
}

/**
 * 자동 종료 세션의 종료 시각 = 이탈 시각(`backgrounded_at`).
 * 이탈해 있던 방치 시간(now - backgrounded_at)은 절대 포함하지 않는다.
 */
export function autoFinishEndedAt(timer: Pick<TimerState, 'backgrounded_at'>, now: number): number {
  const bg = timer.backgrounded_at;
  if (bg == null || !Number.isFinite(bg)) return now;
  return Math.min(bg, now);
}

/**
 * 자동 종료에 반영할 공부 시간(ms) — 이탈 시점에 저장해 둔 누적 공부 시간만 쓴다.
 * 세션 시작(now)보다 앞설 수 없도록 상한만 안전하게 건다.
 */
export function autoFinishActiveMs(
  timer: Pick<TimerState, 'session_started_at' | 'backgrounded_at' | 'elapsed_ms_at_leave'>,
  now: number,
): number {
  const endedAt = autoFinishEndedAt(timer, now);
  const stored = safeElapsedAtLeave(timer);
  const wallLimit = Math.max(0, endedAt - timer.session_started_at);
  if (stored <= 0) return 0;
  return Math.min(stored, wallLimit);
}
