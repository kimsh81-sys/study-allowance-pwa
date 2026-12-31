import { beforeEach, describe, expect, it } from 'vitest';
import {
  finishSessionNow,
  getAppState,
  resetDemoData,
  startTimer,
  tickTimer,
} from '../data/mockStore';
import { computeBalance } from './points';
import { makeFocusAggregation } from './focusPose';

// 2026-12-30 (수) 09:00 로컬 — 주: 12/28(월)~1/3(일), 월: 12/1~12/31
const T0 = new Date(2026, 11, 30, 9, 0, 0).getTime();

function start(lectureMode = false) {
  startTimer({ mode: 'free', lectureMode, screenShare: false }, T0);
}

/** v2.0.16: tick 하나의 delta 상한이 10초라, 실제 1초 틱처럼 10초 단위로 나눠 진행한다 */
function advance(untilMs: number, stepMs = 10_000) {
  for (let t = T0 + stepMs; t < untilMs; t += stepMs) tickTimer(t);
  tickTimer(untilMs);
}

beforeEach(() => {
  resetDemoData(new Date(T0));
});

describe('공부 끝내기 — 수동 결과 인증 없이 즉시 종료 + 자동 적립', () => {
  it('화면 인증(웹캠 고개 판정)으로 6분 집중 → 모달 없이 바로 확정 적립', () => {
    start();
    advance(T0 + 6 * 60 * 1000);
    const before = computeBalance(getAppState().ledger);

    const res = finishSessionNow({ screenVerified: true }, T0 + 6 * 60 * 1000);
    expect(res).not.toBeNull();

    const after = getAppState();
    // 수동 인증 모달(pendingFinish)이 남지 않고 타이머가 즉시 종료된다
    expect(after.pendingFinish).toBeNull();
    expect(after.timer).toBeNull();
    expect(after.lastEndedSessionId).toBe(res!.session.id);

    // 화면 인증 = 결과 인증을 대신하는 신뢰 근거 → 신뢰도 양호 → 확정 버킷
    expect(res!.session.screen_verified).toBe(true);
    expect(res!.session.proof_id).toBeNull(); // 사진·요약 같은 수동 증거 없음
    expect(res!.session.confidence_level).toBe('good');
    expect(res!.session.confidence_reason).toBe('화면 인증으로 확인');
    expect(res!.decision.bucket).toBe('confirmed');
    expect(res!.session.credited_amount).toBe(300); // 6분 × 3,000원/시간
    expect(after.ledger.some((e) => e.session_id === res!.session.id && e.bucket === 'confirmed' && e.amount === 300)).toBe(
      true,
    );
    expect(computeBalance(after.ledger).confirmed).toBe(before.confirmed + 300);
  });

  it('화면 인증이어도 PC 인강 모드면 사유가 PC 인강 모드로 남는다', () => {
    start(true);
    advance(T0 + 10 * 60 * 1000);
    const res = finishSessionNow({ screenVerified: true }, T0 + 10 * 60 * 1000)!;
    expect(res.session.confidence_level).toBe('good');
    expect(res.session.confidence_reason).toBe('PC 인강 모드');
    expect(res.decision.bucket).toBe('confirmed');
  });

  it('웹캠 없이(화면 인증 없음) 끝내도 모달 없이 종료되고 기존 규칙대로 확인 대기로 적립', () => {
    start();
    advance(T0 + 10 * 60 * 1000);
    const res = finishSessionNow({}, T0 + 10 * 60 * 1000)!;
    expect(getAppState().pendingFinish).toBeNull();
    expect(getAppState().timer).toBeNull();
    expect(res.session.screen_verified).toBe(false);
    expect(res.session.confidence_level).toBe('needs_review');
    expect(res.confidenceReason).toContain('결과 인증');
    expect(res.decision.bucket).toBe('pending');
    expect(res.session.credited_amount).toBe(500); // 10분 × 3,000원/시간
  });

  it('화면 인증이어도 5분 미만은 기존 신뢰도 규칙대로 확인 대기', () => {
    start();
    advance(T0 + 2 * 60 * 1000);
    const res = finishSessionNow({ screenVerified: true }, T0 + 2 * 60 * 1000)!;
    expect(res.session.confidence_level).toBe('needs_review');
    expect(res.confidenceReason).toContain('5분 미만');
    expect(res.decision.bucket).toBe('pending');
  });

  it('진행 중인 세션이 없으면 null 을 돌려주고 아무것도 만들지 않는다', () => {
    const count = getAppState().sessions.length;
    expect(finishSessionNow({ screenVerified: true }, T0)).toBeNull();
    expect(getAppState().sessions.length).toBe(count);
  });
});

describe('화면 인증 집계(focusMetrics) 기반 confirmed / pending — 한 프레임 확정 차단', () => {
  it('① focus 1틱 후 카메라 OFF(커버리지 0%) → 확정이 아니라 확인 대기(pending), 차감 없음', () => {
    start();
    advance(T0 + 6 * 60 * 1000);
    const before = computeBalance(getAppState().ledger);
    const focusMetrics = makeFocusAggregation({
      totalSamples: 1,
      focusSamples: 1,
      sampledMs: 250, // 250ms 한 틱
      focusDurationMs: 6 * 60 * 1000,
    });

    const res = finishSessionNow({ focusMetrics }, T0 + 6 * 60 * 1000)!;
    expect(res).not.toBeNull();
    // 모달·추가 확인 없이 바로 종료되지만,
    expect(getAppState().pendingFinish).toBeNull();
    expect(getAppState().timer).toBeNull();
    // 한 틱만으로는 화면 인증이 성립하지 않는다
    expect(res.session.screen_verified).toBe(false);
    expect(res.session.confidence_level).toBe('needs_review');
    expect(res.session.confidence_reason).toBe('화면 인증 커버리지 부족 (0%)');
    expect(res.decision.bucket).toBe('pending');
    // 처벌·차감·반려가 아니라 기존처럼 확인 대기로 적립된다
    expect(res.session.credited_amount).toBe(300);
    expect(res.session.focus_metrics?.coverageRatio).toBeLessThan(0.5);
    const after = getAppState();
    expect(computeBalance(after.ledger).pending).toBe(before.pending + 300);
    expect(computeBalance(after.ledger).confirmed).toBe(before.confirmed);
  });

  it('② 얼굴 없음(noFaceSamples)이 다수라 순공 비율 40% → 확인 대기(pending)', () => {
    start();
    advance(T0 + 6 * 60 * 1000);
    const focusMetrics = makeFocusAggregation({
      totalSamples: 10,
      focusSamples: 4,
      noFaceSamples: 6,
      sampledMs: 250_000,
      focusDurationMs: 6 * 60 * 1000,
    });
    const res = finishSessionNow({ focusMetrics }, T0 + 6 * 60 * 1000)!;
    expect(res.session.screen_verified).toBe(false);
    expect(res.session.confidence_level).toBe('needs_review');
    expect(res.session.confidence_reason).toBe('화면 인증 순공 비율 낮음 (40%)');
    expect(res.decision.bucket).toBe('pending');
    expect(res.session.credited_amount).toBe(300);
    expect(res.session.focus_metrics?.noFaceSamples).toBe(6);
  });

  it('③ 정상 지속 사용(순공 82% · 커버리지 83%) → 모달 없이 확정(confirmed) 적립', () => {
    start();
    advance(T0 + 6 * 60 * 1000);
    const before = computeBalance(getAppState().ledger);
    const focusMetrics = makeFocusAggregation({
      totalSamples: 100,
      focusSamples: 82,
      noFaceSamples: 10,
      warningSamples: 8,
      awayCount: 0,
      sampledMs: 300_000,
      focusDurationMs: 6 * 60 * 1000,
    });
    const res = finishSessionNow({ focusMetrics }, T0 + 6 * 60 * 1000)!;
    expect(res.session.screen_verified).toBe(true);
    expect(res.session.confidence_level).toBe('good');
    expect(res.session.confidence_reason).toBe('화면 인증 82% · 커버리지 83%');
    expect(res.decision.bucket).toBe('confirmed');
    expect(res.session.credited_amount).toBe(300);
    expect(res.session.focus_metrics?.focusRatio).toBeCloseTo(0.82, 6);
    expect(res.session.focus_metrics?.coverageRatio).toBeCloseTo(300_000 / 360_000, 6);
    expect(computeBalance(getAppState().ledger).confirmed).toBe(before.confirmed + 300);
  });

  it('지표가 기준을 넘어도 5분 미만은 기존 신뢰도 규칙대로 확인 대기', () => {
    start();
    advance(T0 + 2 * 60 * 1000);
    const focusMetrics = makeFocusAggregation({
      totalSamples: 100,
      focusSamples: 100,
      sampledMs: 120_000,
      focusDurationMs: 120_000,
    });
    const res = finishSessionNow({ focusMetrics }, T0 + 2 * 60 * 1000)!;
    expect(res.session.confidence_level).toBe('needs_review');
    expect(res.session.confidence_reason).toContain('5분 미만');
    expect(res.decision.bucket).toBe('pending');
  });

  it('PC 인강 모드 + 지표 통과면 사유는 PC 인강 모드로 남는다', () => {
    start(true);
    advance(T0 + 10 * 60 * 1000);
    const focusMetrics = makeFocusAggregation({
      totalSamples: 100,
      focusSamples: 90,
      sampledMs: 600_000,
      focusDurationMs: 600_000,
    });
    const res = finishSessionNow({ focusMetrics }, T0 + 10 * 60 * 1000)!;
    expect(res.session.confidence_level).toBe('good');
    expect(res.session.confidence_reason).toBe('PC 인강 모드');
    expect(res.decision.bucket).toBe('confirmed');
  });

  it('집계는 세션 focus_metrics 에 숫자로만 남고, 이벤트 payload 에도 비율이 기록된다', () => {
    start();
    advance(T0 + 6 * 60 * 1000);
    const focusMetrics = makeFocusAggregation({
      totalSamples: 100,
      focusSamples: 82,
      noFaceSamples: 10,
      warningSamples: 8,
      awayCount: 1,
      sampledMs: 300_000,
      focusDurationMs: 6 * 60 * 1000,
    });
    const res = finishSessionNow({ focusMetrics }, T0 + 6 * 60 * 1000)!;
    expect(res.session.focus_metrics).toMatchObject({
      totalSamples: 100,
      focusSamples: 82,
      noFaceSamples: 10,
      warningSamples: 8,
      awayCount: 1,
      sampledMs: 300_000,
    });
    const evt = getAppState().metricsEvents.find(
      (e) => e.event_type === 'session_completed' && e.session_id === res.session.id,
    );
    expect(evt?.payload.screen_verified).toBe(true);
    expect(evt?.payload.focus_ratio).toBe(0.82);
    expect(evt?.payload.coverage_ratio).toBe(0.83);
  });
});
