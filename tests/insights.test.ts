import { describe, expect, it } from 'vitest';
import {
  SUBJECTS,
  calcStudyStreak,
  formatWeekOfMonth,
  getSettlementSummary,
  getTodaySummary,
  getWeeklyStudy,
  parseSubject,
  resolveSessionSubject,
} from '../src/lib/insights';
import { buildAutoCreditEntry } from '../src/lib/points';
import { makeFocusAggregation as mkFocus } from '../src/lib/focusPose';
import type { LedgerEntry, StudyProof, StudySession } from '../src/types/v18';

// 2026-12-30 (수) 19:00 — 주: 12/28(월)~1/3(일)
const NOW = new Date(2026, 11, 30, 19, 0, 0);

let seq = 0;
function session(overrides: Partial<StudySession> = {}): StudySession {
  seq += 1;
  const ended = overrides.ended_at ? new Date(overrides.ended_at) : NOW;
  return {
    id: `ses_ins_${seq}`,
    family_id: 'fam',
    child_id: 'child',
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
    confidence_reason: '집중 시간 양호',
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

function proof(id: string, overrides: Partial<StudyProof> = {}): StudyProof {
  const at = NOW.toISOString();
  return {
    id,
    session_id: 'x',
    family_id: 'fam',
    child_id: 'child',
    proof_type: 'summary',
    summary_text: null,
    photo_name: null,
    photo_data_url: null,
    child_confirmed_at: at,
    retention_days: 7,
    created_at: at,
    expires_at: at,
    deleted_at: null,
    ...overrides,
  };
}

function credit(s: StudySession, bucket: 'confirmed' | 'pending'): LedgerEntry {
  return buildAutoCreditEntry(s, bucket, s.ended_at);
}

describe('연속 기록 · 오늘 요약 · 이번 주 막대', () => {
  it('오늘부터 거꾸로 이어진 공부 일수만 센다', () => {
    const s = [
      session({ ended_at: new Date(2026, 11, 30, 9, 0).toISOString() }),
      session({ ended_at: new Date(2026, 11, 29, 20, 0).toISOString() }),
      session({ ended_at: new Date(2026, 11, 28, 20, 0).toISOString() }),
      session({ ended_at: new Date(2026, 11, 25, 20, 0).toISOString() }), // 3일 전 → 끊김
    ];
    expect(calcStudyStreak(s, NOW)).toBe(3);
    // 오늘 기록이 없으면 어제까지 이어진 연속으로 센다
    expect(calcStudyStreak(s.slice(1), NOW)).toBe(2);
    expect(calcStudyStreak([], NOW)).toBe(0);
    // active_seconds 0 세션은 기록으로 치지 않는다
    expect(
      calcStudyStreak([session({ active_seconds: 0 })], NOW),
    ).toBe(0);
  });

  it('이번 주(월~일) 요일별 순공과 합계', () => {
    const s = [
      session({ ended_at: new Date(2026, 11, 29, 20, 0).toISOString(), active_seconds: 3000 }), // 화
      session({ ended_at: new Date(2026, 11, 30, 9, 0).toISOString(), active_seconds: 2000 }), // 수 (오늘)
      session({ ended_at: new Date(2026, 11, 30, 15, 0).toISOString(), active_seconds: 2500 }), // 수 (오늘)
      session({ ended_at: new Date(2026, 11, 27, 20, 0).toISOString(), active_seconds: 1000 }), // 지난 주 (토)
    ];
    const week = getWeeklyStudy(s, NOW);
    expect(week.days.map((d) => d.label)).toEqual(['월', '화', '수', '목', '금', '토', '일']);
    expect(week.days[0].dateKey).toBe('2026-12-28');
    expect(week.days[1].seconds).toBe(3000);
    expect(week.days[2].seconds).toBe(4500);
    expect(week.days[2].isToday).toBe(true);
    expect(week.days[5].seconds).toBe(0);
    expect(week.totalSeconds).toBe(7500);
    expect(week.maxSeconds).toBe(4500);
  });

  it('오늘 요약: 순공 시간 · 적립 예정 · 확인 대기', () => {
    const confirmed = session({ ended_at: new Date(2026, 11, 30, 9, 0).toISOString(), active_seconds: 3000, credited_amount: 2500 });
    const pending = session({
      ended_at: new Date(2026, 11, 30, 10, 0).toISOString(),
      active_seconds: 1500,
      credited_amount: 1250,
      confidence_level: 'needs_review',
    });
    const yesterday = session({ ended_at: new Date(2026, 11, 29, 10, 0).toISOString(), active_seconds: 3600, credited_amount: 3000 });
    const ledger = [credit(confirmed, 'confirmed'), credit(pending, 'pending'), credit(yesterday, 'confirmed')];
    const today = getTodaySummary([confirmed, pending, yesterday], ledger, NOW);
    expect(today).toEqual({ seconds: 4500, earned: 3750, pending: 1250, sessionCount: 2 });
  });
});

describe('과목 분류', () => {
  it('증빙 문구/사진 이름으로 과목을 추정하고 단서가 없으면 자율', () => {
    expect(parseSubject('영어')).toBe('영어');
    expect(parseSubject('음악')).toBe('수학'); // 기본값
    expect(parseSubject(null)).toBe('수학');
    expect(SUBJECTS).toEqual(['수학', '영어', '국어', '자율']);

    expect(resolveSessionSubject({ proof_id: 'p1' }, proof('p1', { summary_text: '영어 단어 30개 암기' }))).toBe('영어');
    expect(resolveSessionSubject({ proof_id: 'p2' }, proof('p2', { photo_name: '수학_오답노트.jpg' }))).toBe('수학');
    expect(resolveSessionSubject({ proof_id: 'p3' }, proof('p3', { summary_text: '수학 연립방정식 문제 12개' }))).toBe('수학');
    expect(resolveSessionSubject({ proof_id: 'p4' }, proof('p4', { photo_name: '국어_문제집_3쪽.jpg' }))).toBe('국어');
    expect(resolveSessionSubject({ proof_id: 'p5' }, proof('p5', { summary_text: '과학 2단원 요점 정리' }))).toBe('자율');
    expect(resolveSessionSubject({ proof_id: null }, null)).toBe('자율');
  });
});

describe('부모 정산서 요약 — 승인 대기 금액 · 과목별 · 평균 집중률 · 이상 신호', () => {
  it('아직 정산되지 않은 세션만 합산하고 과목별 금액 합이 전체와 같다', () => {
    const paid = session({
      ended_at: new Date(2026, 11, 24, 18, 0).toISOString(),
      active_seconds: 5400,
      credited_amount: 4500,
      proof_id: 'p_paid',
      payout_request_id: 'payout_1',
    });
    const mathConfirmed = session({
      ended_at: new Date(2026, 11, 29, 18, 0).toISOString(),
      active_seconds: 3000,
      credited_amount: 2500,
      proof_id: 'p_math',
    });
    const englishPending = session({
      ended_at: new Date(2026, 11, 30, 10, 0).toISOString(),
      active_seconds: 1500,
      credited_amount: 1250,
      confidence_level: 'needs_review',
      proof_id: 'p_eng',
    });
    const freePending = session({
      ended_at: new Date(2026, 11, 30, 11, 0).toISOString(),
      active_seconds: 1500,
      credited_amount: 1250,
      confidence_level: 'needs_review',
      proof_id: null,
    });
    const proofs = [
      proof('p_paid', { summary_text: '국어 독서' }),
      proof('p_math', { photo_name: '수학_오답노트.jpg' }),
      proof('p_eng', { summary_text: '영어 단어 30개 암기' }),
    ];
    const ledger = [
      credit(paid, 'confirmed'),
      { ...credit(paid, 'confirmed'), id: 'led_pay_out', bucket: 'confirmed' as const, amount: -4500 },
      credit(mathConfirmed, 'confirmed'),
      credit(englishPending, 'pending'),
      credit(freePending, 'pending'),
    ];

    const sum = getSettlementSummary([paid, mathConfirmed, englishPending, freePending], ledger, proofs);
    expect(sum.confirmedAmount).toBe(2500);
    expect(sum.pendingAmount).toBe(2500);
    expect(sum.totalAmount).toBe(5000);
    expect(sum.sessionCount).toBe(3);
    expect(sum.pendingCount).toBe(2);
    expect(sum.totalSeconds).toBe(6000);
    expect(sum.avgFocusPct).toBe(50); // 양호 3000초=100%, 확인 필요 3000초=0%
    expect(sum.signalCount).toBe(2);
    expect(sum.bySubject.map((r) => r.subject).sort()).toEqual(['수학', '영어', '자율']);
    expect(sum.bySubject.reduce((a, r) => a + r.amount, 0)).toBe(sum.totalAmount);
    expect(sum.bySubject.find((r) => r.subject === '수학')).toMatchObject({ seconds: 3000, amount: 2500, sessionCount: 1 });
  });

  it('화면 인증 집계가 있으면 focusRatio 가중 평균을 쓰고, 경고·이탈이 있으면 이상 신호로 센다', () => {
    const good = session({
      ended_at: new Date(2026, 11, 30, 9, 0).toISOString(),
      active_seconds: 3000,
      credited_amount: 2500,
      screen_verified: true,
      focus_metrics: mkFocus({ totalSamples: 100, focusSamples: 90, sampledMs: 25000, focusDurationMs: 30000 }),
    });
    const warned = session({
      ended_at: new Date(2026, 11, 30, 10, 0).toISOString(),
      active_seconds: 1500,
      credited_amount: 1250,
      confidence_level: 'needs_review',
      focus_metrics: mkFocus({ totalSamples: 50, focusSamples: 30, warningSamples: 5, awayCount: 1, sampledMs: 12500, focusDurationMs: 15000 }),
    });
    const sum = getSettlementSummary([good, warned], [credit(good, 'confirmed'), credit(warned, 'pending')], []);
    // (3000*0.9 + 1500*0.6) / 4500 = 0.8
    expect(sum.avgFocusPct).toBe(80);
    // 양호 세션은 신호 없음, 경고·이탈이 있는 세션 1건만 이상 신호
    expect(sum.signalCount).toBe(1);
    expect(getSettlementSummary([], [], []).totalAmount).toBe(0);
    expect(getSettlementSummary([], [], []).avgFocusPct).toBe(0);
  });

  it('이번 주 라벨은 그 주 월요일 기준 `N월 N주차`', () => {
    expect(formatWeekOfMonth(NOW)).toBe('12월 4주차');
    expect(formatWeekOfMonth(new Date(2027, 0, 5, 12, 0))).toBe('1월 1주차');
  });
});
