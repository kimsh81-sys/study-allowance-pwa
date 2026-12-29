import { beforeEach, describe, expect, it } from 'vitest';
import {
  finishSessionNow,
  getAppState,
  resetDemoData,
  startTimer,
  tickTimer,
} from '../data/mockStore';
import { computeBalance } from './points';

// 2026-12-30 (수) 09:00 로컬 — 주: 12/28(월)~1/3(일), 월: 12/1~12/31
const T0 = new Date(2026, 11, 30, 9, 0, 0).getTime();

function start(lectureMode = false) {
  startTimer({ mode: 'free', lectureMode, screenShare: false }, T0);
}

beforeEach(() => {
  resetDemoData(new Date(T0));
});

describe('공부 끝내기 — 수동 결과 인증 없이 즉시 종료 + 자동 적립', () => {
  it('화면 인증(웹캠 고개 판정)으로 6분 집중 → 모달 없이 바로 확정 적립', () => {
    start();
    tickTimer(T0 + 6 * 60 * 1000);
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
    tickTimer(T0 + 10 * 60 * 1000);
    const res = finishSessionNow({ screenVerified: true }, T0 + 10 * 60 * 1000)!;
    expect(res.session.confidence_level).toBe('good');
    expect(res.session.confidence_reason).toBe('PC 인강 모드');
    expect(res.decision.bucket).toBe('confirmed');
  });

  it('웹캠 없이(화면 인증 없음) 끝내도 모달 없이 종료되고 기존 규칙대로 확인 대기로 적립', () => {
    start();
    tickTimer(T0 + 10 * 60 * 1000);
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
    tickTimer(T0 + 2 * 60 * 1000);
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
