import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SQUAT_REWARD_PER_10,
  EXERCISE_COPY,
  SQUAT_REPS_PER_REWARD,
  SQUAT_REWARD_OPTIONS,
  calcSquatReward,
  parseSquatLocalState,
  setSquatRewardPer10,
  stepSquatReps,
  summarizeSquat,
} from '../src/lib/exercise';
import { FORBIDDEN_CLAIMS, containsForbiddenClaim } from '../src/lib/onboarding';

describe('미션용(스쿼트) 보상 계산 — 10개당 예시 금액 × Math.floor(횟수 / 10)', () => {
  it('기본 예시는 10개당 100원이고, 완료한 세트 수만큼만 계산한다', () => {
    expect(SQUAT_REPS_PER_REWARD).toBe(10);
    expect(DEFAULT_SQUAT_REWARD_PER_10).toBe(100);
    expect(SQUAT_REWARD_OPTIONS).toEqual([50, 100, 200, 500]);
    expect(calcSquatReward(0)).toBe(0);
    expect(calcSquatReward(9)).toBe(0);
    expect(calcSquatReward(10)).toBe(100);
    expect(calcSquatReward(19)).toBe(100);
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
    expect(summarizeSquat(25, 100)).toMatchObject({ earned: 200, doneSets: 2, repsToNext: 5, setProgress: 0.5 });
    expect(summarizeSquat(10, 100)).toMatchObject({ earned: 100, doneSets: 1, repsToNext: 10, setProgress: 0 });
  });

  it('로컬 상태 연산: 횟수 더하기(0 아래로 안 내려감) · 금액 변경', () => {
    const base = { dateKey: '2026-12-30', reps: 0, rewardPer10: 100 };
    expect(stepSquatReps(base, 1).reps).toBe(1);
    expect(stepSquatReps(base, 10).reps).toBe(10);
    expect(stepSquatReps({ ...base, reps: 3 }, -10).reps).toBe(0);
    expect(setSquatRewardPer10(base, 500)).toMatchObject({ rewardPer10: 500 });
    expect(setSquatRewardPer10(base, 0)).toMatchObject({ rewardPer10: 100 });
    expect(setSquatRewardPer10(base, 999999).rewardPer10).toBe(10000);
  });

  it('localStorage 해석: 같은 날은 횟수 유지, 날짜가 바뀌면 횟수만 0으로 리셋(금액 설정은 유지)', () => {
    const raw = JSON.stringify({ dateKey: '2026-12-30', reps: 30, rewardPer10: 200 });
    expect(parseSquatLocalState(null, '2026-12-30')).toEqual({ dateKey: '2026-12-30', reps: 0, rewardPer10: 100 });
    expect(parseSquatLocalState(raw, '2026-12-30')).toEqual({ dateKey: '2026-12-30', reps: 30, rewardPer10: 200 });
    expect(parseSquatLocalState(raw, '2026-12-31')).toEqual({ dateKey: '2026-12-31', reps: 0, rewardPer10: 200 });
    expect(parseSquatLocalState('{broken', '2026-12-30')).toEqual({
      dateKey: '2026-12-30',
      reps: 0,
      rewardPer10: 100,
    });
    expect(parseSquatLocalState(JSON.stringify({ dateKey: '2026-12-30', reps: -5 }), '2026-12-30').reps).toBe(0);
  });

  it('미션용 문구: 풀네임 · 세워두기 안내 · 솔직한 한계 표기, 달리기 없음, 금지 문구 없음', () => {
    const copy = Object.values(EXERCISE_COPY).join('\n');
    expect(EXERCISE_COPY.sectionLabel).toBe('미션용');
    expect(EXERCISE_COPY.fullTitle).toBe('미션하면 용돈줌');
    expect(EXERCISE_COPY.setupCue).toBe('폰을 세워두고 전신이 보이게 서세요');
    expect(EXERCISE_COPY.ruleLead).toContain('기본 예시: 10개당 100원');
    expect(EXERCISE_COPY.ruleLead).toContain('부모님이 금액 변경 가능');
    expect(EXERCISE_COPY.localNote).toContain('로컬 기록');
    expect(EXERCISE_COPY.localNote).toContain('카메라 자동 횟수 인식 준비 중');
    expect(EXERCISE_COPY.localNote).toContain('부모 확인 후 수동 송금');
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
