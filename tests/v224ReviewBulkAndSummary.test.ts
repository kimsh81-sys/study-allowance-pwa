import { afterEach, describe, expect, it, vi } from 'vitest';
// @ts-expect-error -- @types/node 미설치(번들 의존성 없음). 테스트 런타임(vitest/node)에는 Node 내장 모듈이 있다
import { readFileSync } from 'node:fs';
import { PARENT_BOTTOM_NAV } from '../src/lib/onboarding';
import { getStudyPeriodSummary } from '../src/lib/insights';
import type { StudySession } from '../src/types/v18';

const read = (path: string): string => readFileSync(path, 'utf8');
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
async function loadFresh(storage: MemStorage): Promise<StoreModule> {
  vi.resetModules();
  vi.stubGlobal('localStorage', storage);
  return import('../src/data/mockStore');
}

const FAKE_JPEG = `data:image/jpeg;base64,${'A'.repeat(80)}`;

function advance(mod: StoreModule, t0: number, untilMs: number, stepMs = 10_000) {
  for (let t = t0 + stepMs; t <= untilMs; t += stepMs) mod.tickTimer(t);
}

function session(over: Partial<StudySession> = {}): StudySession {
  return {
    id: 'ses_x',
    family_id: 'fam',
    child_id: 'mem_child',
    started_at: '2027-01-03T09:30:00.000Z',
    ended_at: '2027-01-03T10:00:00.000Z',
    active_seconds: 1800,
    paused_seconds: 0,
    timer_mode: '50_10',
    planned_focus_min: 50,
    planned_break_min: 10,
    lecture_mode: false,
    screen_shared: false,
    confidence_level: 'good',
    confidence_reason: '양호',
    raw_amount: 1500,
    credited_amount: 1500,
    capped_amount: 0,
    cap_hit: null,
    auto_credited: true,
    proof_id: null,
    payout_request_id: null,
    created_at: '2027-01-03T10:00:00.000Z',
    ...over,
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe('v2.0.24 용어 정리 — 정산서는 유지하고 용돈 내역으로 통일', () => {
  it('부모 하단 탭 라벨이 정산서 · 규칙 · 미션용 · 용돈 내역 · 설정이다', () => {
    expect(PARENT_BOTTOM_NAV.map((i) => i.label)).toEqual(['정산서', '규칙', '미션용', '용돈 내역', '설정']);
    expect(PARENT_BOTTOM_NAV.map((i) => i.href)).toEqual([
      '/parent/payouts',
      '/parent/rules',
      '/parent/mission',
      '/parent/ledger',
      '/parent/my',
    ]);
  });

  it('정산서 이름은 그대로 두고, 용돈 내역 헤더·카드 제목이 일관되게 바뀌었다', () => {
    const review = read('src/pages/ParentReviewPage.tsx');
    expect(review).toContain('이번 주 정산서');
    expect(review).not.toContain('용돈 내역');
    const ledger = read('src/pages/ParentLedgerPage.tsx');
    expect(ledger).toContain('>용돈 내역</h1>');
    expect(ledger).toContain('>용돈 내역</h2>');
    expect(ledger).not.toContain(['포인트', '원장'].join(' '));
    expect(ledger).not.toContain(['정산', '원장'].join(' '));
    const wallet = read('src/pages/ChildWalletPage.tsx');
    expect(wallet).toContain('용돈 내역');
    expect(wallet).not.toContain(['포인트', '원장'].join(' '));
    const my = read('src/pages/ParentMyPage.tsx');
    expect(my).toContain("label: '용돈 내역'");
    expect(my).not.toContain('공부 원장');
  });
});

describe('v2.0.24 정산서 전체 선택 · 전체 승인 — 원자적 일괄 처리 가드레일', () => {
  it('확인 필요 세션·약속 변경 제안·기타 사진 인증을 한 번에 승인하고 사진은 즉시 삭제한다', async () => {
    const storage = makeStorage();
    const mod = await loadFresh(storage);
    const t0 = new Date('2027-01-01T10:00:00.000Z').getTime();

    // 승인 대기 세션 1건 만들기 (화면 인증·결과 인증 없음 → pending)
    mod.startTimer(
      { mode: '50_10', customFocusMin: 50, customBreakMin: 10, lectureMode: false, screenShare: false },
      t0,
    );
    advance(mod, t0, t0 + 10 * 60 * 1000);
    const finished = mod.finishSessionNow({}, t0 + 10 * 60 * 1000)!;
    const pendingBefore = mod
      .getAppState()
      .ledger.filter((e) => e.session_id === finished.session.id && e.bucket === 'pending')
      .reduce((a, e) => a + e.amount, 0);
    expect(pendingBefore).toBeGreaterThan(0);

    // 약속 변경 제안 1건
    const req = mod.requestPromiseChangeAction('prm_seed_study', { target: 7, amount: 15000 });
    // 기타 결과물 사진 인증 1건
    const proof = mod.submitChorePhotoAction('prm_seed_chore', { photoDataUrl: FAKE_JPEG });

    const before = mod.getAppState();
    const res = mod.approvePendingBatchAction({
      sessionIds: [finished.session.id],
      promiseChangeRequestIds: [req.id],
      choreProofIds: [proof.id],
    });
    expect(res).toMatchObject({ approvedCount: 3, sessions: 1, promiseChanges: 1, choreProofs: 1 });

    const after = mod.getAppState();
    const pendingAfter = after.ledger
      .filter((e) => e.session_id === finished.session.id && e.bucket === 'pending')
      .reduce((a, e) => a + e.amount, 0);
    const confirmedAfter = after.ledger
      .filter((e) => e.session_id === finished.session.id && e.bucket === 'confirmed')
      .reduce((a, e) => a + e.amount, 0);
    expect(pendingAfter).toBe(0);
    expect(confirmedAfter).toBeGreaterThan(0);
    expect(after.ledger.length).toBeGreaterThan(before.ledger.length);

    const promiseAfter = after.promises.find((p) => p.id === 'prm_seed_study')!;
    expect(promiseAfter.target).toBe(7);
    expect(promiseAfter.amount).toBe(15000);
    expect(after.promiseChangeRequests.find((r) => r.id === req.id)?.status).toBe('approved');

    const proofAfter = after.choreProofs.find((p) => p.id === proof.id)!;
    expect(proofAfter.status).toBe('approved');
    expect(proofAfter.photo_data_url).toBeNull();
    expect(proofAfter.photo_purged).toBe(true);
    expect(proofAfter.purged_at).toBeTruthy();

    // 같은 항목을 다시 일괄 승인해도 중복 적립되지 않는다
    const ledgerCount = after.ledger.length;
    const again = mod.approvePendingBatchAction({
      sessionIds: [finished.session.id],
      promiseChangeRequestIds: [req.id],
      choreProofIds: [proof.id],
    });
    expect(again.approvedCount).toBe(0);
    expect(mod.getAppState().ledger.length).toBe(ledgerCount);
  });

  it('선택한 항목만 승인하고, 선택하지 않은 승인 대기 항목은 그대로 남긴다', async () => {
    const storage = makeStorage();
    const mod = await loadFresh(storage);
    const t0 = new Date('2027-01-02T10:00:00.000Z').getTime();
    mod.startTimer(
      { mode: '50_10', customFocusMin: 50, customBreakMin: 10, lectureMode: false, screenShare: false },
      t0,
    );
    advance(mod, t0, t0 + 10 * 60 * 1000);
    const s1 = mod.finishSessionNow({}, t0 + 10 * 60 * 1000)!;
    const req = mod.requestPromiseChangeAction('prm_seed_study', { target: 7, amount: 15000 });
    const res = mod.approvePendingBatchAction({ promiseChangeRequestIds: [req.id] }, new Date(t0 + 11 * 60 * 1000));
    expect(res.approvedCount).toBe(1);
    expect(res.sessions).toBe(0);
    const state = mod.getAppState();
    // 세션은 여전히 확인 대기 금액이 남아 있다
    const pending = state.ledger
      .filter((e) => e.session_id === s1.session.id && e.bucket === 'pending')
      .reduce((a, e) => a + e.amount, 0);
    expect(pending).toBeGreaterThan(0);
  });

  it('정산서 UI에 전체 선택 체크박스·전체/선택 승인 버튼·개별 카드 체크박스·완료 토스트가 있다', () => {
    const review = read('src/pages/ParentReviewPage.tsx');
    expect(review).toContain('approvePendingBatchAction');
    expect(review).toContain('data-testid="review-select-all"');
    expect(review).toContain('data-testid="review-bulk-approve"');
    expect(review).toContain('전체 선택');
    expect(review).toContain('전체 승인 (${bulkKeys.length}건)');
    expect(review).toContain('선택 승인 (${selectedBulkKeys.length}건)');
    expect(review).toContain('review-select-${session.id}');
    expect(review).toContain('data-testid="review-bulk-toast"');
    expect(review).toContain('건 승인했어요');
    // 기존 개별 승인/차감 버튼은 그대로
    expect(review).toContain('data-testid="approve-session"');
    expect(review).toContain('deductSessionAction');
    const panel = read('src/components/ParentPromisesPanel.tsx');
    expect(panel).toContain('select-change-${r.id}');
    expect(panel).toContain('select-chore-${p.id}');
    expect(panel).toContain('사진 확인 대기');
  });
});

describe('v2.0.24 오늘 · 이번 주 공부 요약 — KST 월~일 경계 · 자녀 분리', () => {
  it('오늘(일요일)과 이번 주 월요일부터의 합계만 세고 지난주·다른 자녀는 뺀다', () => {
    const now = new Date('2027-01-03T14:00:00.000Z'); // 2027-01-03(일) 23:00 KST
    const sessions = [
      session({ id: 'today', ended_at: '2027-01-03T10:00:00.000Z', active_seconds: 1800, credited_amount: 1500 }),
      session({ id: 'mon', ended_at: '2026-12-28T00:30:00.000Z', active_seconds: 3600, credited_amount: 3000 }),
      session({ id: 'lastweek', ended_at: '2026-12-27T14:00:00.000Z', active_seconds: 7200, credited_amount: 6000 }),
      session({
        id: 'otherchild',
        child_id: 'mem_other',
        ended_at: '2027-01-03T08:00:00.000Z',
        active_seconds: 900,
        credited_amount: 1000,
      }),
    ];
    const sum = getStudyPeriodSummary(sessions, now, 'mem_child');
    expect(sum.todaySeconds).toBe(1800);
    expect(sum.todayAmount).toBe(1500);
    expect(sum.todaySessionCount).toBe(1);
    expect(sum.weekSeconds).toBe(5400);
    expect(sum.weekAmount).toBe(4500);
    expect(sum.weekSessionCount).toBe(2);
    expect(sum.dayStartMs).toBe(new Date('2027-01-02T15:00:00.000Z').getTime()); // KST 1/3 00:00
    expect(sum.weekStartMs).toBe(new Date('2026-12-27T15:00:00.000Z').getTime()); // KST 12/28 월 00:00
  });

  it('KST 월요일 00:00 경계 — 일요일 23:30은 지난주, 월요일 00:30은 이번 주·오늘', () => {
    const now = new Date('2027-01-04T01:00:00.000Z'); // 2027-01-04(월) 10:00 KST
    const sessions = [
      session({ id: 'sun_late', ended_at: '2027-01-03T14:30:00.000Z', active_seconds: 1200, credited_amount: 1000 }),
      session({ id: 'mon_early', ended_at: '2027-01-03T15:30:00.000Z', active_seconds: 600, credited_amount: 500 }),
    ];
    const sum = getStudyPeriodSummary(sessions, now, 'mem_child');
    expect(sum.todaySeconds).toBe(600);
    expect(sum.todayAmount).toBe(500);
    expect(sum.weekSeconds).toBe(600);
    expect(sum.weekAmount).toBe(500);
  });

  it('자녀 id를 주지 않으면 전체 자녀를 합산한다', () => {
    const now = new Date('2027-01-03T14:00:00.000Z');
    const sessions = [
      session({ id: 'a', active_seconds: 600, credited_amount: 500 }),
      session({ id: 'b', child_id: 'mem_other', active_seconds: 1200, credited_amount: 1000 }),
    ];
    const sum = getStudyPeriodSummary(sessions, now);
    expect(sum.todaySeconds).toBe(1800);
    expect(sum.todayAmount).toBe(1500);
  });

  it('정산서·용돈 내역 상단에 큼직한 2칸 요약 카드가 있고 활성 자녀 기준으로 계산한다', () => {
    const review = read('src/pages/ParentReviewPage.tsx');
    expect(review).toContain('getStudyPeriodSummary(childSessions, now, child.id)');
    expect(review).toContain('data-testid="today-study-card"');
    expect(review).toContain('data-testid="week-study-card"');
    expect(review).toContain('오늘 공부');
    expect(review).toContain('이번 주 공부');
    const ledgerPage = read('src/pages/ParentLedgerPage.tsx');
    expect(ledgerPage).toContain('getStudyPeriodSummary(');
    expect(ledgerPage).toContain('activeChild.id');
    expect(ledgerPage).toContain('data-testid="ledger-today-study-card"');
    expect(ledgerPage).toContain('data-testid="ledger-week-study-card"');
  });
});
