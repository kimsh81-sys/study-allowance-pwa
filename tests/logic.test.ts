import { describe, expect, it } from 'vitest';
import {
  RuleViolationError,
  applyCaps,
  approvePendingSession,
  buildAutoCreditEntry,
  buildPayoutBuckets,
  calcCapUsage,
  calcSessionAmount,
  computeBalance,
  createPayoutPosting,
  decideSessionCredit,
  deductAndConfirmSession,
  endOfMonth,
  endOfWeek,
  evaluateSessionConfidence,
  getSessionPointState,
  sessionNets,
  startOfMonth,
  startOfWeek,
} from '../src/lib/points';
import {
  CHILD_AD_PLACEMENTS,
  CONTEXT_ADS,
  canShowChildContextualAd,
  getChildPlacementAdMap,
  getContextAdForPlacement,
  isChildAdPlacement,
} from '../src/lib/ads';
import { getAppState } from '../src/data/mockStore';
import type { LedgerEntry, StudySession } from '../src/types/v18';

// 2026-12-29 (화) 12:00 로컬 — 주: 12/28(월)~1/3(일), 월: 12/1~12/31
const NOW = new Date(2026, 11, 29, 12, 0, 0);

let seq = 0;
function makeSession(overrides: Partial<StudySession> = {}): StudySession {
  seq += 1;
  const ended = overrides.ended_at ? new Date(overrides.ended_at) : NOW;
  return {
    id: `ses_test_${seq}`,
    family_id: 'fam_test',
    child_id: 'child_test',
    started_at: new Date(ended.getTime() - 1500 * 1000).toISOString(),
    ended_at: ended.toISOString(),
    active_seconds: 1500,
    paused_seconds: 0,
    timer_mode: '25_5',
    planned_focus_min: 25,
    planned_break_min: 5,
    lecture_mode: false,
    screen_shared: false,
    confidence_level: 'good',
    confidence_reason: '타이머 집중 시간 기준 양호',
    raw_amount: 1250,
    credited_amount: 1250,
    capped_amount: 0,
    cap_hit: null,
    auto_credited: true,
    proof_id: null,
    payout_request_id: null,
    created_at: ended.toISOString(),
    ...overrides,
  };
}

function credit(session: StudySession, bucket: 'confirmed' | 'pending' = 'confirmed'): LedgerEntry {
  return buildAutoCreditEntry(session, bucket, session.ended_at);
}

describe('타이머 금액 계산 · 주/월 상한', () => {
  it('1시간 = 3,000원, 시간 비례 + 10원 단위 내림', () => {
    expect(calcSessionAmount(3600, 3000)).toBe(3000);
    expect(calcSessionAmount(1800, 3000)).toBe(1500);
    expect(calcSessionAmount(1500, 3000)).toBe(1250); // 25분
    expect(calcSessionAmount(3000, 3000)).toBe(2500); // 50분
    expect(calcSessionAmount(5400, 3000)).toBe(4500); // 90분
    expect(calcSessionAmount(60, 3000)).toBe(50);
    expect(calcSessionAmount(6, 3000)).toBe(0); // 5원 → 내림 0
    expect(calcSessionAmount(12, 3000)).toBe(10);
    expect(calcSessionAmount(0, 3000)).toBe(0);
    expect(calcSessionAmount(3600, 0)).toBe(0);
  });

  it('주 상한이 먼저 걸리면 주 상한만큼만 적립', () => {
    const r = applyCaps(2000, 14000, 20000, 15000, 50000);
    expect(r.creditedAmount).toBe(1000);
    expect(r.cappedAmount).toBe(1000);
    expect(r.capHit).toBe('weekly');
  });

  it('월 상한이 더 작게 남으면 월 상한이 걸린다', () => {
    const r = applyCaps(2000, 0, 49500, 15000, 50000);
    expect(r.creditedAmount).toBe(500);
    expect(r.cappedAmount).toBe(1500);
    expect(r.capHit).toBe('monthly');
  });

  it('상한을 모두 소진하면 0원 적립', () => {
    const r = applyCaps(2000, 15000, 50000, 15000, 50000);
    expect(r.creditedAmount).toBe(0);
    expect(r.cappedAmount).toBe(2000);
    expect(r.capHit).toBe('weekly');
  });

  it('상한 전에 여유가 있으면 그대로 적립', () => {
    const r = applyCaps(1250, 0, 0, 15000, 50000);
    expect(r.creditedAmount).toBe(1250);
    expect(r.cappedAmount).toBe(0);
    expect(r.capHit).toBeNull();
  });

  it('주 경계는 월요일 00:00, 월 경계는 1일 00:00', () => {
    // 2026-12-29(화) → 주 시작 12/28(월), 주 끝(다음 월요일) 1/4
    expect(startOfWeek(NOW).getDay()).toBe(1);
    expect(startOfWeek(NOW).getDate()).toBe(28);
    expect(startOfWeek(NOW).getMonth()).toBe(11);
    expect(endOfWeek(NOW).getDate()).toBe(4);
    expect(endOfWeek(NOW).getMonth()).toBe(0);
    expect(startOfMonth(NOW).getDate()).toBe(1);
    expect(endOfMonth(NOW).getMonth()).toBe(0);
    expect(endOfMonth(NOW).getDate()).toBe(1);
    // 일요일은 같은 주로 묶인다
    const sunday = new Date(2027, 0, 3, 23, 59);
    expect(startOfWeek(sunday).getDate()).toBe(28);
    expect(startOfWeek(sunday).getMonth()).toBe(11);
  });

  it('이번 주/이번 달 사용량은 각 기간 경계 안의 세션만 합산', () => {
    const sessions = [
      makeSession({ ended_at: new Date(2026, 11, 28, 10, 0).toISOString(), credited_amount: 2500 }), // 이번 주·이번 달
      makeSession({ ended_at: new Date(2026, 11, 27, 23, 59).toISOString(), credited_amount: 1250 }), // 지난 주·이번 달
      makeSession({ ended_at: new Date(2026, 10, 30, 23, 0).toISOString(), credited_amount: 3000 }), // 지난 달
      makeSession({ ended_at: new Date(2026, 11, 29, 9, 0).toISOString(), credited_amount: 0 }), // 적립 0
    ];
    const usage = calcCapUsage(sessions, NOW);
    expect(usage.weekUsed).toBe(2500);
    expect(usage.monthUsed).toBe(3750);
  });

  it('세션 종료 자동 적립 결정: good → confirmed, needs_review → pending + 상한 적용', () => {
    const good = decideSessionCredit({
      activeSeconds: 1500,
      ratePerHour: 3000,
      weekUsed: 0,
      monthUsed: 0,
      weeklyCap: 15000,
      monthlyCap: 50000,
      confidence: 'good',
    });
    expect(good.bucket).toBe('confirmed');
    expect(good.creditedAmount).toBe(1250);

    const review = decideSessionCredit({
      activeSeconds: 1500,
      ratePerHour: 3000,
      weekUsed: 0,
      monthUsed: 0,
      weeklyCap: 15000,
      monthlyCap: 50000,
      confidence: 'needs_review',
    });
    expect(review.bucket).toBe('pending');

    const capped = decideSessionCredit({
      activeSeconds: 3600,
      ratePerHour: 3000,
      weekUsed: 13000,
      monthUsed: 0,
      weeklyCap: 15000,
      monthlyCap: 50000,
      confidence: 'good',
    });
    expect(capped.creditedAmount).toBe(2000);
    expect(capped.cappedAmount).toBe(1000);
    expect(capped.capHit).toBe('weekly');
  });
});

describe('신뢰도 배지 판정 (심판관 X → 배지)', () => {
  it('결과 인증이 없으면 확인 필요', () => {
    const r = evaluateSessionConfidence({ activeSeconds: 1500, pausedSeconds: 0, proofSubmitted: false, lectureMode: false });
    expect(r.level).toBe('needs_review');
    expect(r.reason).toContain('결과 인증');
  });

  it('5분 미만은 확인 필요', () => {
    const r = evaluateSessionConfidence({ activeSeconds: 240, pausedSeconds: 0, proofSubmitted: true, lectureMode: false });
    expect(r.level).toBe('needs_review');
  });

  it('잠깐 쉬기가 공부 시간보다 길면 확인 필요', () => {
    const r = evaluateSessionConfidence({ activeSeconds: 1500, pausedSeconds: 2000, proofSubmitted: true, lectureMode: false });
    expect(r.level).toBe('needs_review');
  });

  it('증거 있고 충분히 집중했으면 양호', () => {
    const r = evaluateSessionConfidence({ activeSeconds: 1500, pausedSeconds: 0, proofSubmitted: true, lectureMode: false });
    expect(r.level).toBe('good');
    const lecture = evaluateSessionConfidence({ activeSeconds: 1500, pausedSeconds: 0, proofSubmitted: true, lectureMode: true });
    expect(lecture.level).toBe('good');
    expect(lecture.reason).toContain('PC 인강 모드');
  });
});

describe('append-only 원장: 자동 적립 · 확인 후 확정 · 차감', () => {
  it('자동 적립 행은 auto_credited = true 이고 확인 후 잔액이 버킷별로 계산된다', () => {
    const good = makeSession({ credited_amount: 2500, raw_amount: 2500 });
    const review = makeSession({ credited_amount: 1250, raw_amount: 1250, confidence_level: 'needs_review' });
    const ledger = [credit(good, 'confirmed'), credit(review, 'pending')];

    expect(ledger[0].entry_type).toBe('auto_credit');
    expect(ledger[0].auto_credited).toBe(true);
    expect(ledger[1].auto_credited).toBe(true);

    const bal = computeBalance(ledger);
    expect(bal).toEqual({ confirmed: 2500, pending: 1250, paidOut: 0 });
    expect(getSessionPointState(ledger, good)).toBe('confirmed');
    expect(getSessionPointState(ledger, review)).toBe('pending');
  });

  it('확인 필요 세션을 차감하고 확정할 수 있다', () => {
    const s = makeSession({ credited_amount: 1250, confidence_level: 'needs_review' });
    const ledger = [credit(s, 'pending')];

    const res = deductAndConfirmSession(s, ledger, 500, '엄마', '결과 인증 없음', NOW);
    const after = [...ledger, ...res.entries];
    const bal = computeBalance(after);
    expect(bal.pending).toBe(0);
    expect(bal.confirmed).toBe(750);
    expect(after.filter((e) => e.entry_type === 'deduction')[0].amount).toBe(-500);
  });

  it('확인 필요 세션을 그대로 승인하면 pending → confirmed 로 전액 확정', () => {
    const s = makeSession({ credited_amount: 1250, confidence_level: 'needs_review' });
    const ledger = [credit(s, 'pending')];
    const res = approvePendingSession(s, ledger, '엄마', NOW);
    const after = [...ledger, ...res.entries];
    expect(computeBalance(after)).toEqual({ confirmed: 1250, pending: 0, paidOut: 0 });
    expect(getSessionPointState(after, s)).toBe('confirmed');
    // 두 번 승인할 수 없다
    expect(() => approvePendingSession(res.session, after, '엄마', NOW)).toThrow(RuleViolationError);
  });
});

describe('송금 주기 묶기 (weekly 기본 / daily 선택) + 송금 완료 체크', () => {
  // 두 주 · 세 날짜에 걸친 확정 세션 + 확인 대기 1개
  const s1 = makeSession({ ended_at: new Date(2026, 11, 22, 18, 0).toISOString(), credited_amount: 2500, raw_amount: 2500 }); // 지난 주 화요일
  const s2 = makeSession({ ended_at: new Date(2026, 11, 22, 20, 0).toISOString(), credited_amount: 1250, raw_amount: 1250 }); // 지난 주 같은 날
  const s3 = makeSession({ ended_at: new Date(2026, 11, 28, 18, 0).toISOString(), credited_amount: 2500, raw_amount: 2500 }); // 이번 주 월요일
  const s4 = makeSession({ ended_at: new Date(2026, 11, 29, 9, 0).toISOString(), credited_amount: 1250, raw_amount: 1250 }); // 이번 주 화요일
  const pending = makeSession({
    ended_at: new Date(2026, 11, 29, 10, 0).toISOString(),
    credited_amount: 1250,
    raw_amount: 1250,
    confidence_level: 'needs_review',
  });
  const baseLedger = [
    credit(s1, 'confirmed'),
    credit(s2, 'confirmed'),
    credit(s3, 'confirmed'),
    credit(s4, 'confirmed'),
    credit(pending, 'pending'),
  ];

  it('weekly: 주 단위로 묶고 확인 대기 세션은 제외한다', () => {
    const buckets = buildPayoutBuckets([s1, s2, s3, s4, pending], baseLedger, 'weekly');
    expect(buckets).toHaveLength(2);
    expect(buckets[0].amount).toBe(3750); // 지난 주: 2500 + 1250
    expect(buckets[0].sessions).toHaveLength(2);
    expect(buckets[0].period_start).toBe('2026-12-21');
    expect(buckets[0].period_end).toBe('2026-12-27');
    expect(buckets[1].amount).toBe(3750); // 이번 주: 2500 + 1250
    expect(buckets[1].sessions.map((s) => s.id).sort()).toEqual([s3.id, s4.id].sort());
    expect(buckets[1].period_start).toBe('2026-12-28');
    expect(buckets[1].period_end).toBe('2027-01-03');
    expect(buckets[1].period_label).toContain('12월 28일');
  });

  it('daily: 날짜별로 묶는다 (같은 날 세션은 합산)', () => {
    const buckets = buildPayoutBuckets([s1, s2, s3, s4, pending], baseLedger, 'daily');
    expect(buckets).toHaveLength(3);
    expect(buckets.map((b) => b.amount)).toEqual([3750, 2500, 1250]);
    expect(buckets.map((b) => b.period_start)).toEqual(['2026-12-22', '2026-12-28', '2026-12-29']);
  });

  it('확인 대기 세션은 송금 묶음에 들어가지 않는다', () => {
    const buckets = buildPayoutBuckets([s1, s2, s3, s4, pending], baseLedger, 'daily');
    expect(buckets.flatMap((b) => b.sessions).some((s) => s.id === pending.id)).toBe(false);
    expect(sessionNets(baseLedger, pending.id).pending).toBe(1250);
  });

  it('송금 완료 체크: 확정 → paid_out 이동, 원장 append-only, 요청은 marked_sent', () => {
    const buckets = buildPayoutBuckets([s1, s2, s3, s4, pending], baseLedger, 'weekly');
    const target = buckets[1]; // 이번 주 3750
    const before = computeBalance(baseLedger);

    const { request, ledgerEntries } = createPayoutPosting({
      bucket: target,
      ledger: baseLedger,
      familyId: 'fam_test',
      childId: 'child_test',
      cycle: 'weekly',
      method: 'manual_transfer',
      transferRef: '토스 송금',
      markedBy: 'parent_test',
      markedByName: '엄마',
      now: NOW,
    });

    expect(request.status).toBe('marked_sent');
    expect(request.amount).toBe(3750);
    expect(request.method).toBe('manual_transfer');
    expect(request.session_ids.sort()).toEqual([s3.id, s4.id].sort());
    expect(ledgerEntries).toHaveLength(2);
    expect(ledgerEntries[0].bucket).toBe('confirmed');
    expect(ledgerEntries[0].amount).toBe(-3750);
    expect(ledgerEntries[1].bucket).toBe('paid_out');
    expect(ledgerEntries[1].amount).toBe(3750);
    expect(ledgerEntries[0].transfer_group_id).toBe(ledgerEntries[1].transfer_group_id);

    const afterLedger = [...baseLedger, ...ledgerEntries];
    const after = computeBalance(afterLedger);
    expect(after.confirmed).toBe(before.confirmed - 3750);
    expect(after.paidOut).toBe(3750);
    expect(after.pending).toBe(1250);
    // 송금된 세션은 payout_request_id 가 붙어 다시 묶이지 않는다
    const updatedSessions = [s1, s2, s3, s4, pending].map((s) =>
      request.session_ids.includes(s.id) ? { ...s, payout_request_id: request.id } : s,
    );
    const remaining = buildPayoutBuckets(updatedSessions, afterLedger, 'weekly');
    expect(remaining).toHaveLength(1);
    expect(remaining[0].amount).toBe(3750); // 지난 주만 남음
    expect(getSessionPointState(afterLedger, updatedSessions[2])).toBe('paid_out');
  });

  it('묶음 금액이 실제 확정 잔액과 다르면 송금 완료 체크를 거부한다', () => {
    const buckets = buildPayoutBuckets([s1, s2, s3, s4, pending], baseLedger, 'weekly');
    const forged = { ...buckets[0], amount: buckets[0].amount + 100 };
    expect(() =>
      createPayoutPosting({
        bucket: forged,
        ledger: baseLedger,
        familyId: 'fam_test',
        childId: 'child_test',
        cycle: 'weekly',
        method: 'manual_transfer',
        transferRef: null,
        markedBy: 'parent_test',
        markedByName: '엄마',
        now: NOW,
      }),
    ).toThrow(RuleViolationError);
  });
});

describe('자녀 화면 문맥 광고 (추적 없음 · 집중 보호)', () => {
  it('문맥 광고는 학습 카테고리만 담고 화면별로 다른 광고 1개씩 고른다', () => {
    const categories = new Set(['인강', '문제집', '문구', '독서실', '독서', '영단어']);
    for (const ad of CONTEXT_ADS) {
      expect(categories.has(ad.category)).toBe(true);
      expect(ad.title.length).toBeGreaterThan(0);
      expect(ad.subtitle.length).toBeGreaterThan(0);
      expect(ad.cta.length).toBeGreaterThan(0);
    }
    const map = getChildPlacementAdMap();
    const ids = new Set([map['child-home'].id, map['child-records'].id, map['child-wallet'].id]);
    expect(ids.size).toBe(3);
    expect(getContextAdForPlacement('child-home').id).toBe(map['child-home'].id);
  });

  it('광고 배치 대상은 홈·기록·용돈이고 공부 탭은 제외된다', () => {
    expect(CHILD_AD_PLACEMENTS).toEqual(['child-home', 'child-records', 'child-wallet']);
    expect(isChildAdPlacement('child-home')).toBe(true);
    expect(isChildAdPlacement('child-records')).toBe(true);
    expect(isChildAdPlacement('child-wallet')).toBe(true);
    expect(isChildAdPlacement('child-study')).toBe(false);
    expect(CHILD_AD_PLACEMENTS).not.toContain('child-study');
  });

  it('공부 타이머가 진행 중이거나 일시정지 중이면 자녀 광고를 표시하지 않는다', () => {
    expect(canShowChildContextualAd(false)).toBe(true);
    expect(canShowChildContextualAd(true)).toBe(false);
  });
});

describe('저화질 스냅샷 기본값', () => {
  it('v2.0.17 부터 기본 OFF(false)이고 보관 기간은 7일이다', () => {
    const rules = getAppState().rules;
    expect(rules.optional_snapshot_enabled).toBe(false);
    expect(rules.proof_retention_days).toBe(7);
  });
});
