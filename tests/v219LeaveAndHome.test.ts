import { afterEach, describe, expect, it, vi } from 'vitest';
// @ts-expect-error -- @types/node 미설치(번들 의존성 없음). 테스트 런타임(vitest/node)에는 Node 내장 모듈이 있다
import { readFileSync } from 'node:fs';
import { APP_VERSION } from '../src/lib/version';
import {
  AUTO_FINISHED_NOTICE_PREFIX,
  AUTO_FINISHED_NOTICE_SUFFIX,
  AUTO_FINISH_CLAIM_PREFIX,
  LEAVE_AUTO_FINISH_MS,
  autoFinishActiveMs,
  autoFinishClaimKey,
  autoFinishEndedAt,
  claimAutoFinishOnce,
  clearAutoFinishClaims,
  formatAutoFinishedNotice,
  isLeaveExpired,
  remainingLeaveMs,
  resolveBackgroundMark,
  safeElapsedAtLeave,
  shouldAutoFinishTimerOnLoad,
} from '../src/lib/leaveGuard';
import {
  LEAVE_DONE_NOTIFY_BODY,
  LEAVE_DONE_NOTIFY_TITLE,
  LEAVE_NOTIFY_BODY,
  LEAVE_NOTIFY_TAG,
  LEAVE_NOTIFY_TITLE,
  getNotifyPermission,
  notifyStudyAutoFinished,
  notifyStudyLeft,
  requestNotifyPermission,
  showStudyNotification,
} from '../src/lib/leaveNotify';
import { createInitialState } from '../src/data/mockStore';
import type { StudySession, TimerState } from '../src/types/v18';

const read = (path: string): string => readFileSync(path, 'utf8');
const STORAGE_KEY = 'study-allowance-v1.8-mock-v2';

const MIN = 60 * 1000;
const NOW = 1_800_000_000_000;

// ---------------------------------------------------------------------------
// 헬퍼
// ---------------------------------------------------------------------------
interface MemStorage {
  data: Record<string, string>;
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem: (key: string) => void;
  clear: () => void;
  key: (index: number) => string | null;
  readonly length: number;
}

function makeStorage(initial: Record<string, string> = {}): MemStorage {
  const data: Record<string, string> = { ...initial };
  return {
    data,
    getItem: (key: string) => (key in data ? data[key] : null),
    setItem: (key: string, value: string) => {
      data[key] = String(value);
    },
    removeItem: (key: string) => {
      delete data[key];
    },
    clear: () => {
      for (const k of Object.keys(data)) delete data[k];
    },
    key: (index: number) => Object.keys(data)[index] ?? null,
    get length() {
      return Object.keys(data).length;
    },
  };
}

type StoreModule = typeof import('../src/data/mockStore');

async function loadFresh(storage: MemStorage, now: number): Promise<StoreModule> {
  vi.resetModules();
  vi.stubGlobal('localStorage', storage);
  const spy = vi.spyOn(Date, 'now').mockReturnValue(now);
  try {
    return await import('../src/data/mockStore');
  } finally {
    spy.mockRestore();
  }
}

function makeTimer(over: Partial<TimerState> = {}): TimerState {
  return {
    mode: 'free',
    phase: 'focus',
    running: true,
    session_started_at: NOW - 30 * MIN,
    last_tick_at: NOW - 15 * MIN,
    paused_at: null,
    segment_elapsed_ms: 0,
    focus_accum_ms: 0,
    paused_ms: 0,
    cycle: 1,
    planned_focus_sec: null,
    planned_break_sec: null,
    lecture_mode: false,
    screen_share_enabled: false,
    backgrounded_at: null,
    elapsed_ms_at_leave: null,
    auto_finish_claimed: false,
    ...over,
  };
}

interface StoredSeed {
  sessions: StudySession[];
  ledger: unknown[];
}

function seedState(timer: TimerState | null): { state: Record<string, unknown>; seed: StoredSeed } {
  const base = createInitialState(new Date(NOW));
  const state = { ...base, timer } as unknown as Record<string, unknown>;
  return { state, seed: { sessions: base.sessions, ledger: base.ledger } };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
  vi.restoreAllMocks();
  clearAutoFinishClaims();
});

// ---------------------------------------------------------------------------
// A. 순수 로직 — 10분(600_000ms) 경계 · 이탈 시점 공부 시간 · 안내 문구
// ---------------------------------------------------------------------------
describe('v2.0.19 이탈 가드 순수 로직 — 10분 경계와 이탈 시점 시간', () => {
  it('10분 상수는 600_000ms 이고 경계(600_000 포함)에서 만료된다', () => {
    expect(LEAVE_AUTO_FINISH_MS).toBe(600_000);
    expect(isLeaveExpired(NOW, NOW + 599_999)).toBe(false);
    expect(isLeaveExpired(NOW, NOW + 600_000)).toBe(true);
    expect(isLeaveExpired(NOW, NOW + 3 * 60 * MIN)).toBe(true);
    expect(isLeaveExpired(null, NOW)).toBe(false);
    expect(isLeaveExpired(undefined, NOW)).toBe(false);
    expect(isLeaveExpired(Number.NaN, NOW)).toBe(false);
  });

  it('remainingLeaveMs 는 남은 시간을 돌려주고 지나면 0으로 하한을 건다', () => {
    expect(remainingLeaveMs(NOW, NOW)).toBe(600_000);
    expect(remainingLeaveMs(NOW, NOW + 4 * MIN)).toBe(360_000);
    expect(remainingLeaveMs(NOW, NOW + 600_000)).toBe(0);
    expect(remainingLeaveMs(NOW, NOW + 99 * MIN)).toBe(0);
    expect(remainingLeaveMs(null, NOW)).toBe(0);
  });

  it('자동 종료 시각은 이탈 시각(backgrounded_at)이고, 방치 시간은 절대 더하지 않는다', () => {
    const timer = makeTimer({
      session_started_at: NOW - 60 * MIN,
      backgrounded_at: NOW - 15 * MIN,
      elapsed_ms_at_leave: 25 * MIN,
    });
    expect(autoFinishEndedAt(timer, NOW)).toBe(NOW - 15 * MIN);
    // 이탈 시점까지의 누적 공부 시간만 쓴다 — 이탈 후 15분은 0초 합산
    expect(autoFinishActiveMs(timer, NOW)).toBe(25 * MIN);
    // elapsed_ms_at_leave 가 없으면 0 (방치 시간으로 대충 채우지 않는다)
    expect(autoFinishActiveMs({ ...timer, elapsed_ms_at_leave: null }, NOW)).toBe(0);
    expect(autoFinishActiveMs({ ...timer, elapsed_ms_at_leave: -5 }, NOW)).toBe(0);
    expect(safeElapsedAtLeave(timer)).toBe(25 * MIN);
    expect(safeElapsedAtLeave(null)).toBe(0);
    // 벽시계(세션 시작~이탈)보다 큰 값은 벽시계로 상한 (세션 시작 60분 전 → 이탈까지 45분)
    expect(autoFinishActiveMs({ ...timer, elapsed_ms_at_leave: 999 * MIN }, NOW)).toBe(45 * MIN);
  });

  it('resolveBackgroundMark: visibilitychange → pagehide 가 겹쳐도 최초 이탈 시각·시간을 유지한다', () => {
    const first = resolveBackgroundMark(makeTimer(), NOW, 12 * MIN);
    expect(first).toEqual({ backgroundedAt: NOW, elapsedMs: 12 * MIN });
    const second = resolveBackgroundMark(
      makeTimer({ backgrounded_at: NOW, elapsed_ms_at_leave: 12 * MIN }),
      NOW + 700,
      13 * MIN,
    );
    expect(second).toEqual({ backgroundedAt: NOW, elapsedMs: 12 * MIN });
    expect(first.backgroundedAt).not.toBe(second.backgroundedAt + 700);
  });

  it('앱 로드 자동 종료 판정: backgrounded_at + 10분 이상 & 미클레임일 때만 true', () => {
    const marked = makeTimer({ backgrounded_at: NOW - 10 * MIN, elapsed_ms_at_leave: MIN });
    expect(shouldAutoFinishTimerOnLoad(marked, NOW)).toBe(true);
    expect(shouldAutoFinishTimerOnLoad(marked, NOW - 1)).toBe(false);
    expect(shouldAutoFinishTimerOnLoad({ ...marked, auto_finish_claimed: true }, NOW)).toBe(false);
    // 이탈 표시가 없는 예전 형식 타이머는 해당하지 않는다 (v2.0.16 복구 로직 유지)
    expect(shouldAutoFinishTimerOnLoad(makeTimer({ backgrounded_at: null }), NOW)).toBe(false);
    expect(shouldAutoFinishTimerOnLoad(null, NOW)).toBe(false);
  });

  it('자동 반영 한 줄 문구 — `방금 전 공부 ○분 반영됐어요`', () => {
    expect(formatAutoFinishedNotice(12 * 60)).toBe('방금 전 공부 12분 반영됐어요');
    expect(formatAutoFinishedNotice(45)).toBe('방금 전 공부 45초 반영됐어요');
    expect(formatAutoFinishedNotice(1500)).toBe('방금 전 공부 25분 반영됐어요');
    expect(formatAutoFinishedNotice(0)).toBe('방금 전 공부 0초 반영됐어요');
    expect(formatAutoFinishedNotice(65 * 60)).toBe('방금 전 공부 1시간 5분 반영됐어요');
    expect(formatAutoFinishedNotice(120 * 60)).toBe('방금 전 공부 2시간 반영됐어요');
    expect(formatAutoFinishedNotice(Number.NaN)).toBe('방금 전 공부 0초 반영됐어요');
    expect(AUTO_FINISHED_NOTICE_PREFIX).toBe('방금 전 공부 ');
    expect(AUTO_FINISHED_NOTICE_SUFFIX).toBe(' 반영됐어요');
  });

  it('자동 종료 클레임은 같은 세션에 한 번만 통과하고 저장소에 기록을 남긴다', () => {
    const storage = makeStorage();
    expect(claimAutoFinishOnce(111, storage)).toBe(true);
    expect(claimAutoFinishOnce(111, storage)).toBe(false);
    expect(storage.getItem(autoFinishClaimKey(111))).not.toBeNull();
    expect(autoFinishClaimKey(111).startsWith(AUTO_FINISH_CLAIM_PREFIX)).toBe(true);
    // 다른 세션은 따로 통과
    expect(claimAutoFinishOnce(222, storage)).toBe(true);
    // 저장소가 막혀도 예외 없이 메모리 클레임으로 동작
    const broken = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
    };
    expect(claimAutoFinishOnce(333, broken)).toBe(true);
    expect(claimAutoFinishOnce(333, broken)).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// B. 알림 문구 · 권한 · Service Worker / Notification 폴백
// ---------------------------------------------------------------------------
describe('v2.0.19 이탈 알림(`공부중이에요~!!`) — 문구와 조용한 폴백', () => {
  it('제목/본문 문구가 정확하다', () => {
    expect(LEAVE_NOTIFY_TITLE).toBe('공부중이에요~!!');
    expect(LEAVE_NOTIFY_BODY).toContain('10분');
    expect(LEAVE_NOTIFY_BODY).toContain('지금까지 공부한 시간만 반영');
    expect(LEAVE_DONE_NOTIFY_TITLE).toBe('공부 시간이 반영되었어요!');
    expect(LEAVE_DONE_NOTIFY_BODY).toContain('이탈 직전까지');
    expect(LEAVE_NOTIFY_TAG).toBe('study-allowance-leave');
  });

  it('Notification 이 없는 환경(node·미지원 브라우저)에서는 unsupported 로 조용히 폴백한다', async () => {
    expect(getNotifyPermission()).toBe('unsupported');
    await expect(requestNotifyPermission()).resolves.toBe('unsupported');
    await expect(notifyStudyLeft()).resolves.toBe(false);
    await expect(notifyStudyAutoFinished()).resolves.toBe(false);
  });

  it('Service Worker registration.showNotification 을 우선 사용하고, 클릭 시 열 첫 화면은 start 다', async () => {
    const calls: Array<{ title: string; options: Record<string, unknown> }> = [];
    const registration = {
      showNotification: (title: string, options?: NotificationOptions) => {
        calls.push({ title, options: (options ?? {}) as Record<string, unknown> });
        return Promise.resolve();
      },
    };
    const ok = await notifyStudyLeft({ registration, baseUrl: '/study-allowance-pwa/' });
    expect(ok).toBe(true);
    expect(calls).toHaveLength(1);
    expect(calls[0].title).toBe('공부중이에요~!!');
    expect(calls[0].options.body).toBe(LEAVE_NOTIFY_BODY);
    expect(calls[0].options.tag).toBe('study-allowance-leave');
    expect(calls[0].options.icon).toBe('/study-allowance-pwa/icons/icon-192.png');
    expect((calls[0].options.data as { url: string }).url).toBe('/study-allowance-pwa/start');
    expect((calls[0].options.data as { url: string }).url).not.toContain('child/study');

    const done = await notifyStudyAutoFinished({ registration, baseUrl: '/' });
    expect(done).toBe(true);
    expect(calls[1].title).toBe('공부 시간이 반영되었어요!');
  });

  it('SW 알림이 실패하면 new Notification 폴백, 둘 다 실패하면 던지지 않고 false', async () => {
    const built: Array<{ title: string; options: Record<string, unknown> }> = [];
    function FakeNotification(this: unknown, title: string, options?: NotificationOptions) {
      built.push({ title, options: (options ?? {}) as Record<string, unknown> });
    }
    const throwingRegistration = {
      showNotification: () => Promise.reject(new Error('sw fail')),
    };
    const ok = await showStudyNotification(
      { title: '공부중이에요~!!', body: 'b', tag: 't' },
      {
        registration: throwingRegistration,
        NotificationCtor: FakeNotification as unknown as typeof Notification,
        baseUrl: '/',
      },
    );
    expect(ok).toBe(true);
    expect(built).toHaveLength(1);
    expect(built[0].title).toBe('공부중이에요~!!');

    // iOS Safari(비-홈화면)처럼 생성자도 던지는 환경 — 조용히 false
    function ThrowingNotification(): never {
      throw new TypeError('not allowed');
    }
    const silent = await showStudyNotification(
      { title: '공부중이에요~!!', body: 'b', tag: 't' },
      {
        registration: throwingRegistration,
        NotificationCtor: ThrowingNotification as unknown as typeof Notification,
        baseUrl: '/',
      },
    );
    expect(silent).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// C. 10분 미만 이탈 — 자동 종료 없음 · 복원 세션은 카메라를 자동으로 열지 않는다
// ---------------------------------------------------------------------------
describe('v2.0.19 10분 미만 이탈 — 세션 유지 · 사용자 탭 전에는 재개하지 않는다', () => {
  it('저장 state 로드(이탈 5분 경과): 자동 종료 없음 · 새 세션 0 · 첫 화면용 비활성 복원 상태', async () => {
    const leaveAt = NOW - 5 * MIN;
    const timer = makeTimer({
      session_started_at: leaveAt - 10 * MIN,
      paused_at: leaveAt,
      last_tick_at: leaveAt,
      running: false,
      segment_elapsed_ms: 10 * MIN,
      backgrounded_at: leaveAt,
      elapsed_ms_at_leave: 10 * MIN,
    });
    const { state, seed } = seedState(timer);
    const storage = makeStorage({ [STORAGE_KEY]: JSON.stringify(state) });

    const mod = await loadFresh(storage, NOW);
    const loaded = mod.getAppState();

    expect(loaded.timer).not.toBeNull();
    expect(loaded.timer!.running).toBe(false);
    expect(loaded.timer!.backgrounded_at).toBe(leaveAt);
    expect(loaded.sessions).toHaveLength(seed.sessions.length);
    expect(loaded.ledger).toHaveLength(seed.ledger.length);
    expect(loaded.autoFinishedNotice).toBeNull();
    // 복원된 세션은 '살아 있는 세션'이 아니어서 ChildStudyPage 가 StudySessionView(카메라)를 열지 않는다
    expect(mod.isSessionLiveThisLoad()).toBe(false);
    expect(mod.getFocusElapsedMs(loaded.timer!, NOW)).toBe(10 * MIN);
  });

  it('이탈 9분 59.999초 — 아직 자동 종료하지 않는다', async () => {
    const leaveAt = NOW - 599_999;
    const timer = makeTimer({
      session_started_at: leaveAt - 20 * MIN,
      paused_at: leaveAt,
      last_tick_at: leaveAt,
      running: false,
      segment_elapsed_ms: 8 * MIN,
      backgrounded_at: leaveAt,
      elapsed_ms_at_leave: 8 * MIN,
    });
    const { state, seed } = seedState(timer);
    const storage = makeStorage({ [STORAGE_KEY]: JSON.stringify(state) });
    const mod = await loadFresh(storage, NOW);
    const loaded = mod.getAppState();
    expect(loaded.timer).not.toBeNull();
    expect(loaded.sessions).toHaveLength(seed.sessions.length);
    expect(loaded.autoFinishedNotice).toBeNull();
  });

  it('사용자가 직접 이어 가면(resumeRestoredSession) 그때부터 살아 있는 세션 — 이탈 표시 제거 · 시간은 이어짐', async () => {
    const leaveAt = NOW - 3 * MIN;
    const timer = makeTimer({
      session_started_at: leaveAt - 10 * MIN,
      paused_at: leaveAt,
      last_tick_at: leaveAt,
      running: false,
      segment_elapsed_ms: 10 * MIN,
      backgrounded_at: leaveAt,
      elapsed_ms_at_leave: 10 * MIN,
    });
    const { state, seed } = seedState(timer);
    const storage = makeStorage({ [STORAGE_KEY]: JSON.stringify(state) });
    const mod = await loadFresh(storage, NOW);

    expect(mod.resumeRestoredSession(NOW)).toBe(true);
    expect(mod.isSessionLiveThisLoad()).toBe(true);
    const restored = mod.getAppState().timer!;
    expect(restored.backgrounded_at).toBeNull();
    expect(restored.elapsed_ms_at_leave).toBeNull();
    expect(restored.running).toBe(false); // 카메라가 집중을 확인하면 게이트가 재개한다
    expect(mod.getFocusElapsedMs(restored, NOW)).toBe(10 * MIN);
    expect(mod.getAppState().sessions).toHaveLength(seed.sessions.length);

    // 게이트가 집중을 확인해 resumeTimer 가 불리면 그때부터 다시 흐른다
    mod.resumeTimer(NOW + 1_000);
    expect(mod.getAppState().timer!.running).toBe(true);
    expect(mod.getFocusElapsedMs(mod.getAppState().timer!, NOW + 2_000)).toBe(10 * MIN + 1_000);
  });

  it('resumeRestoredSession: 5초 이내 재로드로 running 이 남아 있어도 그 시간만 정확히 반영하고 멈춘다', async () => {
    const started = NOW - 2 * MIN;
    const timer = makeTimer({
      session_started_at: started,
      last_tick_at: NOW - 1_000,
      running: true,
      segment_elapsed_ms: 2 * MIN - 1_000,
      backgrounded_at: null,
      elapsed_ms_at_leave: null,
    });
    const { state } = seedState(timer);
    const storage = makeStorage({ [STORAGE_KEY]: JSON.stringify(state) });
    const mod = await loadFresh(storage, NOW);
    expect(mod.isSessionLiveThisLoad()).toBe(false);
    expect(mod.resumeRestoredSession(NOW)).toBe(true);
    const t = mod.getAppState().timer!;
    expect(t.running).toBe(false);
    expect(t.paused_at).toBe(NOW);
    expect(mod.getFocusElapsedMs(t, NOW + 60 * MIN)).toBe(2 * MIN);
  });
});

// ---------------------------------------------------------------------------
// D. 10분 이상 이탈 — 앱 로드 시 자동 반영·종료 (방치 시간 0초 합산 · 중복 방지)
// ---------------------------------------------------------------------------
describe('v2.0.19 10분 이상 이탈 — 앱을 다시 켜면 이탈 직전 공부 시간만 반영하고 자동 종료', () => {
  it('이탈 15분 경과: 이탈 전 25분만 반영 · ended_at=backgrounded_at · auto_finished 세션 · 방치 15분 0초 합산', async () => {
    const leaveAt = NOW - 15 * MIN;
    const started = leaveAt - 40 * MIN;
    const elapsedAtLeave = 25 * MIN;
    const timer = makeTimer({
      session_started_at: started,
      paused_at: leaveAt,
      last_tick_at: leaveAt,
      running: false,
      segment_elapsed_ms: elapsedAtLeave,
      focus_accum_ms: 0,
      backgrounded_at: leaveAt,
      elapsed_ms_at_leave: elapsedAtLeave,
    });
    const { state, seed } = seedState(timer);
    const storage = makeStorage({ [STORAGE_KEY]: JSON.stringify(state) });

    const mod = await loadFresh(storage, NOW);
    const loaded = mod.getAppState();

    expect(loaded.timer).toBeNull();
    expect(loaded.sessions).toHaveLength(seed.sessions.length + 1);
    const session = loaded.sessions[0];
    expect(session.auto_finished).toBe(true);
    expect(session.active_seconds).toBe(25 * 60);
    // 방치 15분(900초)을 더하지 않는다 — 25분(1500초)만 반영
    expect(session.active_seconds).not.toBe(40 * 60);
    expect(session.ended_at).toBe(new Date(leaveAt).toISOString());
    expect(session.started_at).toBe(new Date(started).toISOString());
    // 1시간 3,000원 → 25분 = 1,250원 (10원 단위) · 결과 인증이 없으니 기존 규칙대로 확인 대기
    expect(session.credited_amount).toBe(1250);
    expect(session.confidence_level).toBe('needs_review');
    expect(loaded.ledger).toHaveLength(seed.ledger.length + 1);
    // 첫 화면 한 줄 배너용 값
    expect(loaded.autoFinishedNotice).toMatchObject({
      sessionId: session.id,
      activeSeconds: 25 * 60,
      creditedAmount: 1250,
    });
    expect(formatAutoFinishedNotice(loaded.autoFinishedNotice!.activeSeconds)).toBe(
      '방금 전 공부 25분 반영됐어요',
    );
    expect(mod.isSessionLiveThisLoad()).toBe(false);

    // 저장값에도 반영돼 있다(재실행해도 같은 결과)
    const saved = JSON.parse(storage.data[STORAGE_KEY]) as {
      timer: unknown;
      sessions: StudySession[];
      autoFinishedNotice: unknown;
    };
    expect(saved.timer).toBeNull();
    expect(saved.sessions).toHaveLength(seed.sessions.length + 1);
    expect(saved.sessions[0].auto_finished).toBe(true);
    expect(saved.autoFinishedNotice).not.toBeNull();
  });

  it('정확히 10분(600_000ms) 경계에서 자동 종료된다', async () => {
    const leaveAt = NOW - 600_000;
    const timer = makeTimer({
      session_started_at: leaveAt - 20 * MIN,
      paused_at: leaveAt,
      last_tick_at: leaveAt,
      running: false,
      segment_elapsed_ms: 12 * MIN,
      backgrounded_at: leaveAt,
      elapsed_ms_at_leave: 12 * MIN,
    });
    const { state, seed } = seedState(timer);
    const storage = makeStorage({ [STORAGE_KEY]: JSON.stringify(state) });
    const mod = await loadFresh(storage, NOW);
    const loaded = mod.getAppState();
    expect(loaded.timer).toBeNull();
    expect(loaded.sessions).toHaveLength(seed.sessions.length + 1);
    expect(loaded.sessions[0].active_seconds).toBe(12 * 60);
    expect(loaded.sessions[0].ended_at).toBe(new Date(leaveAt).toISOString());
  });

  it('자동 반영 배지는 한 번 닫으면 사라지고 저장값에도 지워진다', async () => {
    const leaveAt = NOW - 20 * MIN;
    const timer = makeTimer({
      session_started_at: leaveAt - 15 * MIN,
      paused_at: leaveAt,
      last_tick_at: leaveAt,
      running: false,
      segment_elapsed_ms: 10 * MIN,
      backgrounded_at: leaveAt,
      elapsed_ms_at_leave: 10 * MIN,
    });
    const { state } = seedState(timer);
    const storage = makeStorage({ [STORAGE_KEY]: JSON.stringify(state) });
    const mod = await loadFresh(storage, NOW);
    expect(mod.getAppState().autoFinishedNotice).not.toBeNull();
    mod.dismissAutoFinishedNotice();
    expect(mod.getAppState().autoFinishedNotice).toBeNull();
    const saved = JSON.parse(storage.data[STORAGE_KEY]) as { autoFinishedNotice: unknown };
    expect(saved.autoFinishedNotice).toBeNull();
  });

  it('중복 반영 방지 — 같은 세션은 한 번만 정산되고 재로드·재호출해도 이중 적립되지 않는다', async () => {
    const leaveAt = NOW - 14 * MIN;
    const timer = makeTimer({
      session_started_at: leaveAt - 30 * MIN,
      paused_at: leaveAt,
      last_tick_at: leaveAt,
      running: false,
      segment_elapsed_ms: 18 * MIN,
      backgrounded_at: leaveAt,
      elapsed_ms_at_leave: 18 * MIN,
    });
    const { state, seed } = seedState(timer);
    const storage = makeStorage({ [STORAGE_KEY]: JSON.stringify(state) });
    const mod = await loadFresh(storage, NOW);
    expect(mod.getAppState().sessions).toHaveLength(seed.sessions.length + 1);
    const afterFirst = JSON.stringify(mod.getAppState().sessions);
    const ledgerAfterFirst = JSON.stringify(mod.getAppState().ledger);

    // 같은 모듈에서 다시 호출 — 진행 중 타이머가 없으므로 null
    expect(mod.autoFinishExpiredSession(NOW + 1_000)).toBeNull();
    expect(JSON.stringify(mod.getAppState().sessions)).toBe(afterFirst);
    expect(JSON.stringify(mod.getAppState().ledger)).toBe(ledgerAfterFirst);

    // 같은 저장소로 앱을 다시 로드 — 이미 timer null · 이미 세션 1건 → 추가 적립 없음
    const mod2 = await loadFresh(storage, NOW + 5_000);
    expect(mod2.getAppState().sessions).toHaveLength(seed.sessions.length + 1);
    expect(mod2.getAppState().ledger).toHaveLength(seed.ledger.length + 1);
    expect(JSON.stringify(mod2.getAppState().sessions)).toBe(afterFirst);
  });

  it('다른 탭이 먼저 정산한 경우(클레임 키 존재) — 같은 스냅샷에서 다시 정산하지 않고 타이머만 정리', async () => {
    const leaveAt = NOW - 12 * MIN;
    const started = leaveAt - 30 * MIN;
    const timer = makeTimer({
      session_started_at: started,
      paused_at: leaveAt,
      last_tick_at: leaveAt,
      running: false,
      segment_elapsed_ms: 15 * MIN,
      backgrounded_at: leaveAt,
      elapsed_ms_at_leave: 15 * MIN,
    });
    const { state, seed } = seedState(timer);
    const storage = makeStorage({
      [STORAGE_KEY]: JSON.stringify(state),
      [autoFinishClaimKey(started)]: String(NOW - 1_000),
    });
    const mod = await loadFresh(storage, NOW);
    const loaded = mod.getAppState();
    expect(loaded.timer).toBeNull();
    expect(loaded.sessions).toHaveLength(seed.sessions.length);
    expect(loaded.ledger).toHaveLength(seed.ledger.length);
    expect(loaded.autoFinishedNotice).toBeNull();
  });

  it('반영할 공부 시간이 0초면 세션을 만들지 않고 타이머만 정리한다', async () => {
    const leaveAt = NOW - 11 * MIN;
    const timer = makeTimer({
      session_started_at: leaveAt - 1_000,
      paused_at: leaveAt,
      last_tick_at: leaveAt,
      running: false,
      segment_elapsed_ms: 500,
      backgrounded_at: leaveAt,
      elapsed_ms_at_leave: 500,
    });
    const { state, seed } = seedState(timer);
    const storage = makeStorage({ [STORAGE_KEY]: JSON.stringify(state) });
    const mod = await loadFresh(storage, NOW);
    const loaded = mod.getAppState();
    expect(loaded.timer).toBeNull();
    expect(loaded.sessions).toHaveLength(seed.sessions.length);
    expect(loaded.autoFinishedNotice).toBeNull();
  });

  it('이탈 표시(backgrounded_at)가 없는 예전 형식 타이머는 v2.0.16 복구(일시정지)만 유지한다', async () => {
    const timer = makeTimer({
      session_started_at: NOW - 32 * 60 * MIN,
      last_tick_at: NOW - 32 * 60 * MIN,
      running: true,
      segment_elapsed_ms: 60_000,
      focus_accum_ms: 120_000,
      backgrounded_at: undefined,
      elapsed_ms_at_leave: undefined,
    });
    const { state, seed } = seedState(timer);
    const storage = makeStorage({ [STORAGE_KEY]: JSON.stringify(state) });
    const mod = await loadFresh(storage, NOW);
    const loaded = mod.getAppState();
    expect(loaded.timer).not.toBeNull();
    expect(loaded.timer!.running).toBe(false);
    expect(loaded.sessions).toHaveLength(seed.sessions.length);
    expect(loaded.autoFinishedNotice).toBeNull();
    expect(mod.getFocusElapsedMs(loaded.timer!, NOW)).toBe(180_000);
  });

  it('예전 저장값(autoFinishedNotice 필드 없음)도 안전하게 로드한다', async () => {
    const { state } = seedState(null);
    const legacy = { ...state } as Record<string, unknown>;
    delete legacy.autoFinishedNotice;
    const storage = makeStorage({ [STORAGE_KEY]: JSON.stringify(legacy) });
    const mod = await loadFresh(storage, NOW);
    expect(mod.getAppState().autoFinishedNotice).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// E. 탭이 살아 있을 때 — hidden 시각 저장 · 10분 도래 즉시 자동 반영 + 알림 대상
// ---------------------------------------------------------------------------
describe('v2.0.19 탭이 살아 있을 때 — 이탈 시각/공부 시간 저장 후 10분 도래 시 즉시 정산', () => {
  it('markSessionBackgrounded → 9분 시점엔 null → 10분 도래 시 이탈 전 공부 시간만 반영하고 종료', async () => {
    const storage = makeStorage();
    const mod = await loadFresh(storage, NOW);
    const baseline = mod.getAppState().sessions.length;

    mod.startTimer({ mode: 'free', lectureMode: false, screenShare: false }, NOW);
    expect(mod.isSessionLiveThisLoad()).toBe(true);
    // 500ms 틱으로 60초 공부 (카메라가 집중 확인 중이라고 가정)
    const tickEvery = 500;
    for (let t = tickEvery; t <= 60_000; t += tickEvery) mod.tickTimer(NOW + t);
    expect(mod.getFocusElapsedMs(mod.getAppState().timer!, NOW + 60_000)).toBe(60_000);

    // 탭이 hidden 으로 넘어간 순간
    const leaveAt = NOW + 60_000;
    const mark = mod.markSessionBackgrounded(leaveAt);
    expect(mark).toEqual({ backgroundedAt: leaveAt, elapsedMs: 60_000 });
    const paused = mod.getAppState().timer!;
    expect(paused.running).toBe(false);
    expect(paused.backgrounded_at).toBe(leaveAt);
    expect(paused.elapsed_ms_at_leave).toBe(60_000);
    // 저장값에도 이탈 시각·누적 시간이 남는다 (앱이 죽어도 다시 켰을 때 쓴다)
    const saved = JSON.parse(storage.data[STORAGE_KEY]) as { timer: TimerState };
    expect(saved.timer.backgrounded_at).toBe(leaveAt);
    expect(saved.timer.elapsed_ms_at_leave).toBe(60_000);

    // pagehide 가 겹쳐 불려도 최초 이탈 시각을 유지한다
    const again = mod.markSessionBackgrounded(leaveAt + 700);
    expect(again).toEqual({ backgroundedAt: leaveAt, elapsedMs: 60_000 });
    expect(mod.getAppState().timer!.backgrounded_at).toBe(leaveAt);

    // 9분 59초 시점 — 아직 반영하지 않는다
    expect(mod.autoFinishExpiredSession(leaveAt + 10 * MIN - 1_000)).toBeNull();
    expect(mod.getAppState().timer).not.toBeNull();
    expect(mod.getAppState().sessions).toHaveLength(baseline);

    // 10분 도래 — 그 즉시 이탈 직전까지의 60초만 반영하고 종료
    const result = mod.autoFinishExpiredSession(leaveAt + 10 * MIN);
    expect(result).not.toBeNull();
    expect(result!.session.auto_finished).toBe(true);
    expect(result!.session.active_seconds).toBe(60);
    expect(result!.session.active_seconds).not.toBe(60 + 600); // 방치 10분 합산 없음
    expect(result!.session.ended_at).toBe(new Date(leaveAt).toISOString());
    expect(mod.getAppState().timer).toBeNull();
    expect(mod.getAppState().sessions).toHaveLength(baseline + 1);
    expect(mod.getAppState().autoFinishedNotice).toMatchObject({ activeSeconds: 60 });
    expect(formatAutoFinishedNotice(60)).toBe('방금 전 공부 1분 반영됐어요');
    expect(mod.isSessionLiveThisLoad()).toBe(false);

    // 같은 시각에 두 번 불려도 이중 적립 없음
    expect(mod.autoFinishExpiredSession(leaveAt + 10 * MIN + 100)).toBeNull();
    expect(mod.getAppState().sessions).toHaveLength(baseline + 1);
  });

  it('10분 안에 돌아오면 clearSessionBackgrounded 로 이탈 표시만 지우고 세션을 유지한다', async () => {
    const storage = makeStorage();
    const mod = await loadFresh(storage, NOW);
    mod.startTimer({ mode: 'free', lectureMode: false, screenShare: false }, NOW);
    for (let t = 500; t <= 30_000; t += 500) mod.tickTimer(NOW + t);

    const leaveAt = NOW + 30_000;
    expect(mod.markSessionBackgrounded(leaveAt)).toEqual({ backgroundedAt: leaveAt, elapsedMs: 30_000 });
    // 4분 뒤 복귀 — 자동 종료 없음
    const backAt = leaveAt + 4 * MIN;
    expect(mod.autoFinishExpiredSession(backAt)).toBeNull();
    mod.clearSessionBackgrounded(backAt);
    const t = mod.getAppState().timer!;
    expect(t.backgrounded_at).toBeNull();
    expect(t.elapsed_ms_at_leave).toBeNull();
    expect(t.running).toBe(false);
    expect(mod.getFocusElapsedMs(t, backAt + 5 * MIN)).toBe(30_000); // 백그라운드 4분 미합산

    // 다시 이탈하면 그 시점을 새로 기록한다
    const secondLeave = backAt + MIN;
    expect(mod.markSessionBackgrounded(secondLeave)).toEqual({ backgroundedAt: secondLeave, elapsedMs: 30_000 });
  });

  it('자동 반영된 세션은 첫 화면의 `방금 끝난 공부` 카드에도 잡힌다(lastEndedSessionId)', async () => {
    const leaveAt = NOW - 30 * MIN;
    const timer = makeTimer({
      session_started_at: leaveAt - 20 * MIN,
      paused_at: leaveAt,
      last_tick_at: leaveAt,
      running: false,
      segment_elapsed_ms: 10 * MIN,
      backgrounded_at: leaveAt,
      elapsed_ms_at_leave: 10 * MIN,
    });
    const { state } = seedState(timer);
    const storage = makeStorage({ [STORAGE_KEY]: JSON.stringify(state) });
    const mod = await loadFresh(storage, NOW);
    const loaded = mod.getAppState();
    expect(loaded.lastEndedSessionId).toBe(loaded.sessions[0].id);
    expect(loaded.sessions[0].auto_finished).toBe(true);
    expect(loaded.lastEndedSessionId).not.toBeNull();
  });
});

// ---------------------------------------------------------------------------
// F. 재실행 시 첫 화면 · 카메라 미자동 호출 · sw.js notificationclick · v2.0.19
// ---------------------------------------------------------------------------
describe('v2.0.19 재실행 첫 화면 진입 — 카메라는 사용자가 시작·이어하기를 누를 때만', () => {
  it('ChildStudyPage: 살아 있는 세션일 때만 StudySessionView(카메라)를 열고, 복원 세션은 홈 + 이어하기 배너', () => {
    const study = read('src/pages/ChildStudyPage.tsx');
    expect(study).toContain('if (timer && isSessionLiveThisLoad())');
    expect(study).toContain('<StudySessionView subject={subject} />');
    expect(study).toContain('resumeRestoredSession');
    // 복원 세션이 첫 화면에 머무는 동안에도 10분 도래 시 자동 반영
    expect(study).toContain('autoFinishExpiredSession');
    expect(study).toContain('remainingLeaveMs');
    expect(study).toContain('data-testid="resume-session-banner"');
    expect(study).toContain('data-testid="resume-session"');
    expect(study).toContain('이어서 공부하기');
    expect(study).toContain('data-testid="auto-finished-banner"');
    expect(study).toContain('formatAutoFinishedNotice');
    expect(study).toContain('dismissAutoFinishedNotice');
    // 자동 종료 배너는 팝업/모달이 아니라 한 줄 배너다
    expect(study).not.toContain('role="dialog"');
    // 알림 권한은 자동 팝업 없이 한 줄 버튼(사용자 탭)으로만 요청
    expect(study).toContain('data-testid="leave-notify-toggle"');
    expect(study).toContain('requestNotifyPermission');
    expect(study).toContain('getNotifyPermission');
    // 첫 화면에서 카메라 API 를 직접 호출하지 않는다
    expect(study).not.toContain('getUserMedia');
    expect(study).not.toContain('<StudyFocusCamera');
    // 기존 첫 화면 계약 유지 (v2.0.11·v2.0.17)
    expect(study).toContain('data-testid="study-timer-card"');
    expect(study).toContain('data-testid="start-study"');
    expect(study).toContain('formatHmsClock(0)');
    expect(study).toContain('pauseTimer(t)');
    expect(study).toContain('homeLayout.order.map');
  });

  it('App.tsx: 루트(/)는 저장 역할과 무관하게 첫 화면(/start)으로만 보낸다 · SplashScreen 유지', () => {
    const app = read('src/App.tsx');
    expect(app).toContain('<Navigate to="/start" replace />');
    expect(app).not.toContain("currentRole === 'child'");
    expect(app).not.toContain("currentRole === 'parent'");
    expect(app).not.toContain("return <Navigate to=\"/child\"");
    expect(app).not.toContain("return <Navigate to=\"/parent/payouts\"");
    // v2.0.18 스플래시 오버레이는 라우터 위에 그대로 둔다
    expect(app).toContain("import { SplashScreen } from './components/SplashScreen';");
    expect(app.indexOf('<SplashScreen />')).toBeLessThan(app.indexOf('<BrowserRouter'));
    // /start 는 온보딩 전에는 WelcomeFlow, 후에는 StartPage(첫 화면)
    expect(app).toContain('<Route path="/start" element={<StartRoute />} />');
  });

  it('manifest start_url 은 ./start 이고, /child 는 홈(공부 탭)으로만 이어진다', () => {
    const manifest = JSON.parse(read('public/manifest.webmanifest')) as { start_url: string; scope: string };
    expect(manifest.start_url).toBe('./start');
    expect(manifest.scope).toBe('./');
    const app = read('src/App.tsx');
    expect(app).toContain('<Navigate to="/child/study" replace />');
  });

  it('StudySessionView: 이탈 저장·알림·10분 자동 반영·복귀 대기 배선 + v2.0.16 일시정지 유지', () => {
    const session = read('src/components/StudySessionView.tsx');
    expect(session).toContain('markSessionBackgrounded');
    expect(session).toContain('autoFinishExpiredSession');
    expect(session).toContain('clearSessionBackgrounded');
    expect(session).toContain('isLeaveExpired');
    expect(session).toContain('remainingLeaveMs');
    expect(session).toContain('notifyStudyLeft()');
    expect(session).toContain('notifyStudyAutoFinished()');
    expect(session).toContain('awaitingReturn');
    expect(session).toContain('data-testid="return-resume"');
    expect(session).toContain('data-testid="return-banner"');
    // v2.0.16 계약 유지
    expect(session).toContain("document.addEventListener('visibilitychange'");
    expect(session).toContain("window.addEventListener('pagehide'");
    expect(session).toContain('pauseOnLeave');
    expect(session).toContain('pauseTimer(Date.now())');
    expect(session).toContain('pageHidden');
    expect(session).toContain('<StudyFocusCamera');
  });

  it('StudyFocusCamera 의 getUserMedia 는 StudySessionView 안(StudyFocusCamera)에서만 호출된다', () => {
    const cam = read('src/components/StudyFocusCamera.tsx');
    expect(cam).toContain('getUserMedia');
    // 마운트 시 자동으로 카메라를 켜는 컴포넌트이므로, 이것을 마운트하는 곳은 세션 화면 하나뿐이어야 한다
    for (const file of ['src/App.tsx', 'src/pages/ChildStudyPage.tsx', 'src/pages/StartPage.tsx', 'src/pages/WelcomeFlowPage.tsx']) {
      expect(read(file), file).not.toContain('StudyFocusCamera');
    }
    expect(read('src/components/StudySessionView.tsx')).toContain('StudyFocusCamera');
  });

  it('sw.js: v2.0.20 캐시 · notificationclick 은 첫 화면(start)으로 · Range 우회/캐시 전략 유지', () => {
    const sw = read('public/sw.js');
    expect(APP_VERSION).toBe('v2.0.24');
    expect(sw).toContain('study-allowance-shell-v2.0.24');
    expect(sw).not.toContain('study-allowance-shell-v2.0.18');
    expect(sw).toContain("addEventListener('notificationclick'");
    expect(sw).toContain("new URL('start', BASE_URL)");
    expect(sw).toContain('clients.openWindow');
    expect(sw).toContain('notification.close()');
    expect(sw).not.toContain('child/study');
    // v2.0.18 유지 — Range 우회 · navigate 네트워크 우선 · SWR
    expect(sw).toContain("req.headers.has('range')");
    expect(sw).toContain("req.mode === 'navigate'");
    expect(sw).toContain('caches.open(CACHE).then((c) => c.put(req, copy))');
    // 큰 영상은 install precache(CORE)에 넣지 않는다
    const core = sw.slice(sw.indexOf('const CORE'), sw.indexOf('];', sw.indexOf('const CORE')));
    expect(core).not.toContain('splash-');
    // 버전 표기
    expect(JSON.parse(read('package.json')).version).toBe('2.0.24');
  });

  it('leaveNotify.ts: showNotification 우선 · new Notification 폴백 · 조용한 실패', () => {
    const src = read('src/lib/leaveNotify.ts');
    expect(src).toContain('showNotification');
    expect(src).toContain('new Ctor(');
    expect(src).toContain('try {');
    expect(src).toContain('catch {');
    expect(src).toContain('공부중이에요~!!');
    expect(src).toContain('공부 시간이 반영되었어요!');
  });
});
