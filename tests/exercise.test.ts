import { describe, expect, it } from 'vitest';
import {
  DEFAULT_DAILY_CAP_REPS,
  DEFAULT_SQUAT_REWARD_PER_10,
  EXERCISE_COPY,
  SQUAT_CAP_OPTIONS,
  SQUAT_REPS_PER_REWARD,
  SQUAT_REWARD_OPTIONS,
  accumulateDailyReps,
  formatSquatMaxDaily,
  formatSquatProgress,
  formatSquatRewardRateLabel,
  formatSquatRewardSubline,
  formatSquatUnitNote,
  isZeroSquatReward,
  addSquatSession,
  calcMaxDailyReward,
  calcSquatReward,
  normalizeDailyCap,
  parseSquatLocalState,
  setSquatDailyCap,
  setSquatRewardPer10,
  stepSquatReps,
  summarizeSquat,
} from '../src/lib/exercise';
import { FORBIDDEN_CLAIMS, containsForbiddenClaim } from '../src/lib/onboarding';

describe('미션용(스쿼트) 보상 계산 — 10개 단위 적립 (10개 미만 미적립)', () => {
  it('9개=0원, 10개=100원, 23개=200원 — 10개 미만은 이월하지 않고 미적립', () => {
    expect(SQUAT_REPS_PER_REWARD).toBe(10);
    expect(DEFAULT_SQUAT_REWARD_PER_10).toBe(100);
    expect(SQUAT_REWARD_OPTIONS).toEqual([0, 50, 100, 200, 500]);
    expect(calcSquatReward(0)).toBe(0);
    expect(calcSquatReward(9)).toBe(0);
    expect(calcSquatReward(10)).toBe(100);
    expect(calcSquatReward(19)).toBe(100);
    expect(calcSquatReward(23)).toBe(200);
    expect(calcSquatReward(25)).toBe(200);
    expect(calcSquatReward(50)).toBe(500);
    expect(calcSquatReward(100)).toBe(1000);
  });

  it('10개당 금액을 바꾸면 보상도 그만큼 바뀐다 (영구 약속이 아니라 설정값)', () => {
    expect(calcSquatReward(25, 200)).toBe(400);
    expect(calcSquatReward(10, 50)).toBe(50);
    expect(calcSquatReward(30, 500)).toBe(1500);
    expect(calcSquatReward(10, 0)).toBe(0);
    expect(calcSquatReward(10, -100)).toBe(0);
    expect(calcSquatReward(-30, 100)).toBe(0);
    expect(calcSquatReward(Number.NaN, 100)).toBe(0);
    expect(calcSquatReward(10, Number.NaN)).toBe(0);
  });

  it('요약: 세트 수 · 다음 세트까지 남은 개수 · 진행률', () => {
    expect(summarizeSquat(0)).toMatchObject({ earned: 0, doneSets: 0, repsToNext: 10, setProgress: 0 });
    expect(summarizeSquat(7, 200)).toMatchObject({ earned: 0, doneSets: 0, repsToNext: 3 });
    expect(summarizeSquat(23, 100)).toMatchObject({ earned: 200, doneSets: 2, repsToNext: 7, setProgress: 0.3 });
    expect(summarizeSquat(25, 100)).toMatchObject({ earned: 200, doneSets: 2, repsToNext: 5, setProgress: 0.5 });
    expect(summarizeSquat(10, 100)).toMatchObject({ earned: 100, doneSets: 1, repsToNext: 10, setProgress: 0 });
  });

  it('로컬 상태 연산: 횟수 더하기(0 아래로 안 내려감) · 금액 변경', () => {
    const base = { dateKey: '2026-12-30', reps: 0, rewardPer10: 100, dailyCapReps: 100 };
    expect(stepSquatReps(base, 1).reps).toBe(1);
    expect(stepSquatReps(base, 10).reps).toBe(10);
    expect(stepSquatReps({ ...base, reps: 3 }, -10).reps).toBe(0);
    expect(setSquatRewardPer10(base, 500)).toMatchObject({ rewardPer10: 500 });
    // v2.0.3 — 0원(기록만) 옵션 허용, 음수는 기존 값 유지
    expect(setSquatRewardPer10(base, 0)).toMatchObject({ rewardPer10: 0 });
    expect(setSquatRewardPer10(base, -100)).toMatchObject({ rewardPer10: 100 });
    expect(setSquatRewardPer10(base, 999999).rewardPer10).toBe(10000);
  });
});

describe('하루 상한 (기본 100개, 수정 가능) 과 실시간 하루 최대 금액', () => {
  it('기본 상한은 100개이고, 상한 100개→1,000원 · 200개→2,000원 · 10개당 200원·상한 200개→4,000원', () => {
    expect(DEFAULT_DAILY_CAP_REPS).toBe(100);
    expect(SQUAT_CAP_OPTIONS).toEqual([50, 100, 150, 200]);
    expect(calcMaxDailyReward(100, 100)).toBe(1000);
    expect(calcMaxDailyReward(200, 100)).toBe(2000);
    expect(calcMaxDailyReward(200, 200)).toBe(4000);
    expect(calcMaxDailyReward(50, 50)).toBe(250);
    expect(calcMaxDailyReward()).toBe(1000); // 기본값: 10개당 100원 · 하루 최대 100개
  });

  it('하루 상한은 10개 단위로 내림 적용되고 최소 10개(값이 없으면 기본 100개)', () => {
    expect(normalizeDailyCap(5)).toBe(10);
    expect(normalizeDailyCap(10)).toBe(10);
    expect(normalizeDailyCap(27)).toBe(20);
    expect(normalizeDailyCap(100)).toBe(100);
    expect(normalizeDailyCap(200)).toBe(200);
    expect(normalizeDailyCap(1005)).toBe(1000);
    expect(normalizeDailyCap(0)).toBe(10);
    expect(normalizeDailyCap(-40)).toBe(10);
    expect(normalizeDailyCap(Number.NaN)).toBe(100);
    expect(normalizeDailyCap(undefined)).toBe(100);
    const base = { dateKey: '2026-12-30', reps: 0, rewardPer10: 100, dailyCapReps: 100 };
    expect(setSquatDailyCap(base, 200)).toMatchObject({ dailyCapReps: 200 });
    expect(setSquatDailyCap(base, 45)).toMatchObject({ dailyCapReps: 40 });
    expect(setSquatDailyCap(base, 5)).toMatchObject({ dailyCapReps: 10 });
  });

  it('요약의 earned는 상한을 넘지 않고 하루 최대 금액을 함께 알려 준다', () => {
    expect(summarizeSquat(80, 100, 100)).toMatchObject({ earned: 800, maxDailyReward: 1000, capReached: false, repsToCap: 20 });
    expect(summarizeSquat(100, 100, 100)).toMatchObject({ earned: 1000, maxDailyReward: 1000, capReached: true, repsToCap: 0 });
    expect(summarizeSquat(200, 100, 200)).toMatchObject({ earned: 2000, maxDailyReward: 2000, capReached: true });
    expect(summarizeSquat(200, 200, 200)).toMatchObject({ earned: 4000, maxDailyReward: 4000, capReached: true });
  });
});

describe('하루 누적 합산 — 세션을 나눠 해도 같은 날이면 합산, 날짜가 바뀌면 초기화', () => {
  it('40개 + 60개 = 100개 / 1,000원', () => {
    const total = accumulateDailyReps(40, 60);
    expect(total).toBe(100);
    expect(summarizeSquat(total, 100, 100)).toMatchObject({ earned: 1000, capReached: true });
  });

  it('100개 도달 후 추가 세션(+30개)에서는 적립 금액이 늘지 않는다', () => {
    const reached = summarizeSquat(100, 100, 100);
    expect(reached.earned).toBe(1000);
    const after = summarizeSquat(accumulateDailyReps(100, 30), 100, 100);
    expect(after.reps).toBe(130);
    expect(after.earned).toBe(1000); // 상한 도달 후 추가 세션은 적립 없음
    expect(after.capReached).toBe(true);
    expect(after.extraReps).toBe(30); // 연습 기록으로만 남는다
    // 40 + 60 + 30 누적도 동일
    const three = summarizeSquat(accumulateDailyReps(accumulateDailyReps(40, 60), 30), 100, 100);
    expect(three.earned).toBe(1000);
  });

  it('상한 200개 · 10개당 200원이면 100개 + 100개 = 200개 / 4,000원, 그 뒤 +30개는 그대로', () => {
    const total = accumulateDailyReps(100, 100);
    expect(summarizeSquat(total, 200, 200)).toMatchObject({ earned: 4000, maxDailyReward: 4000, capReached: true });
    expect(summarizeSquat(accumulateDailyReps(total, 30), 200, 200).earned).toBe(4000);
  });

  it('날짜가 바뀌면 하루 누적이 0으로 초기화된다 (금액·상한 설정은 유지)', () => {
    const day1 = JSON.stringify({ dateKey: '2026-12-30', reps: 100, rewardPer10: 200, dailyCapReps: 200 });
    expect(parseSquatLocalState(day1, '2026-12-30')).toEqual({
      dateKey: '2026-12-30',
      reps: 100,
      rewardPer10: 200,
      dailyCapReps: 200,
    });
    const day2 = parseSquatLocalState(day1, '2026-12-31');
    expect(day2).toEqual({ dateKey: '2026-12-31', reps: 0, rewardPer10: 200, dailyCapReps: 200 });
    expect(summarizeSquat(day2.reps, day2.rewardPer10, day2.dailyCapReps)).toMatchObject({
      earned: 0,
      capReached: false,
      maxDailyReward: 4000,
    });
    // addSquatSession 도 날짜가 다르면 오늘 횟수를 0에서 새로 센다
    const next = addSquatSession(
      { dateKey: '2026-12-30', reps: 100, rewardPer10: 100, dailyCapReps: 100 },
      '2026-12-31',
      20,
    );
    expect(next).toEqual({ dateKey: '2026-12-31', reps: 20, rewardPer10: 100, dailyCapReps: 100 });
    // 같은 날 세션 합산은 기존 누적에 더한다
    const same = addSquatSession(
      { dateKey: '2026-12-30', reps: 40, rewardPer10: 100, dailyCapReps: 100 },
      '2026-12-30',
      60,
    );
    expect(same.reps).toBe(100);
  });

  it('localStorage 해석: 같은 날은 횟수 유지, 날짜가 바뀌면 횟수만 0으로 리셋, 상한 없는 구버전 값은 기본 100개', () => {
    const raw = JSON.stringify({ dateKey: '2026-12-30', reps: 30, rewardPer10: 200 });
    expect(parseSquatLocalState(null, '2026-12-30')).toEqual({
      dateKey: '2026-12-30',
      reps: 0,
      rewardPer10: 100,
      dailyCapReps: 100,
    });
    expect(parseSquatLocalState(raw, '2026-12-30')).toEqual({
      dateKey: '2026-12-30',
      reps: 30,
      rewardPer10: 200,
      dailyCapReps: 100,
    });
    expect(parseSquatLocalState(raw, '2026-12-31')).toEqual({
      dateKey: '2026-12-31',
      reps: 0,
      rewardPer10: 200,
      dailyCapReps: 100,
    });
    expect(parseSquatLocalState('{broken', '2026-12-30')).toEqual({
      dateKey: '2026-12-30',
      reps: 0,
      rewardPer10: 100,
      dailyCapReps: 100,
    });
    expect(parseSquatLocalState(JSON.stringify({ dateKey: '2026-12-30', reps: -5 }), '2026-12-30').reps).toBe(0);
  });
});

describe('미션용 문구 (v2.0.1): 풀네임 · 세워두기 안내 · 10개 단위 · 하루 상한 · 수동 연습 · 솔직한 한계', () => {
  it('v2.0.1 필수 문구가 들어 있고, 달리기·과장·허위 문구는 없다', () => {
    const copy = Object.values(EXERCISE_COPY).join('\n');
    expect(EXERCISE_COPY.sectionLabel).toBe('미션용');
    expect(EXERCISE_COPY.fullTitle).toBe('미션하면 용돈줌');
    expect(EXERCISE_COPY.setupCue).toBe('폰을 세워두고 무릎까지 보이게 서세요');
    expect(EXERCISE_COPY.ruleLead).toContain('기본 예시: 10개당 100원');
    expect(EXERCISE_COPY.ruleLead).toContain('부모님이 금액 변경 가능');
    expect(EXERCISE_COPY.unitNote).toBe('10개 단위로만 적립돼요(10개 미만 미적립)');
    expect(EXERCISE_COPY.capLead).toBe('하루 상한');
    expect(EXERCISE_COPY.capReached).toBe('오늘은 여기까지');
    expect(EXERCISE_COPY.capNote).toContain('10개 단위');
    // v2.0.5 — 카메라 자세 판독, 사족 문구 제거 / v2.0.15 — 수동 기록 문구 제거
    expect(EXERCISE_COPY.cameraStart).toBe('운동 시작');
    expect(EXERCISE_COPY.cameraStop).toBe('카메라 끄기');
    expect('manualToggle' in EXERCISE_COPY).toBe(false);
    expect(Object.values(EXERCISE_COPY).join('\n')).not.toContain('수동 기록');
    expect(EXERCISE_COPY.localNote).toBe('부모 확인 후 수동 송금');
    expect(EXERCISE_COPY.choreTitle).toBe('심부름');
    expect(EXERCISE_COPY.choreNote).toContain('준비 중');
    // 달리기 없음 — 미션용은 스쿼트만
    expect(copy).not.toMatch(/달리기|러닝|5km|km/i);
    // 과장·허위·이의제기 문구 없음
    expect(FORBIDDEN_CLAIMS).toContain('이의제기');
    expect(containsForbiddenClaim(copy)).toBe(false);
    expect(copy).not.toMatch(/금감원|정부\s*보증|원천\s*차단|국내\s*저장|자동\s*이체|자동\s*충전|지갑/);
  });
});

describe('v2.0.3 미션용 0원(기록만) 옵션 — 계산·표시·하루 상한', () => {
  it('10개당 보상이 0원이면 횟수를 세어도 적립은 0원이고 하루 상한은 그대로 동작한다', () => {
    expect(calcSquatReward(10, 0)).toBe(0);
    expect(calcSquatReward(100, 0)).toBe(0);
    expect(calcMaxDailyReward(100, 0)).toBe(0);
    expect(summarizeSquat(100, 0, 100)).toMatchObject({
      reps: 100,
      earned: 0,
      maxDailyReward: 0,
      capReached: true,
      repsToCap: 0,
      doneSets: 10,
    });
    expect(summarizeSquat(130, 0, 100)).toMatchObject({ earned: 0, capReached: true, extraReps: 30 });
    expect(summarizeSquat(50, 0, 100)).toMatchObject({ earned: 0, maxDailyReward: 0, capReached: false, repsToCap: 50 });
    // 금액이 0원이어도 상한을 200개로 바꾸면 하루 최대 200개
    expect(summarizeSquat(200, 0, 200)).toMatchObject({ earned: 0, capReached: true, capReps: 200 });
  });

  it('로컬 상태 해석에서도 0원 설정이 유지된다', () => {
    const raw = JSON.stringify({ dateKey: '2026-12-30', reps: 40, rewardPer10: 0, dailyCapReps: 150 });
    expect(parseSquatLocalState(raw, '2026-12-30')).toEqual({
      dateKey: '2026-12-30',
      reps: 40,
      rewardPer10: 0,
      dailyCapReps: 150,
    });
    expect(parseSquatLocalState(raw, '2026-12-31').rewardPer10).toBe(0);
  });

  it('0원일 때 표시 문구가 자연스럽게 분기된다', () => {
    const zero = summarizeSquat(30, 0, 100);
    expect(isZeroSquatReward(0)).toBe(true);
    expect(isZeroSquatReward(100)).toBe(false);
    expect(formatSquatRewardSubline(0)).toBe('용돈 없음 · 건강 기록만');
    expect(formatSquatUnitNote(0)).toBe('기록만 쌓여요');
    expect(formatSquatProgress(zero, 0)).toBe('30/100개 · 기록만');
    expect(formatSquatMaxDaily(zero, 0)).toBe('하루 최대 100개 · 용돈 0원 (기록만)');
    expect(formatSquatRewardRateLabel(0, 100)).toBe('용돈 없음 · 하루 100개');
    // 100원일 때 기존 표시는 그대로 유지된다
    const paid = summarizeSquat(30, 100, 100);
    expect(formatSquatRewardSubline(100)).toBe('10개마다 100원 · 부모 용돈에서 지급');
    expect(formatSquatUnitNote(100)).toBe('10개 단위로만 적립돼요(10개 미만 미적립)');
    expect(formatSquatProgress(paid, 100)).toBe('30/100개 · 300/1,000원');
    expect(formatSquatMaxDaily(paid, 100)).toBe('하루 최대 1,000원');
    expect(formatSquatRewardRateLabel(100, 100)).toBe('10개당 100원 · 하루 100개');
  });
});
