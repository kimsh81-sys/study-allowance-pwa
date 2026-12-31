import { describe, expect, it } from 'vitest';
// @ts-expect-error -- @types/node 미설치(번들 의존성 없음). 테스트 런타임(vitest/node)에는 Node 내장 모듈이 있다
import { readFileSync } from 'node:fs';
import {
  formatSquatAppliedRule,
  formatSquatRulePreview,
  parseSquatLocalState,
  setSquatDailyCap,
  setSquatRewardPer10,
} from '../src/lib/exercise';

const read = (path: string): string => readFileSync(path, 'utf8');
const stripComments = (src: string): string =>
  src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1').replace(/\{\s*\/\*[\s\S]*?\*\/\s*\}/g, '');

describe('v2.0.9 미션(스쿼트) 보상 조건 — 학생 화면에서 설정 UI 제거 · 부모 규칙으로 이전', () => {
  it('학생 /child/mission에는 단가 칩·상한 칩·직접 입력·설정 버튼이 전혀 없다', () => {
    const child = stripComments(read('src/pages/ChildMissionPage.tsx'));
    for (const banned of [
      '<input',
      '<button',
      'type="number"',
      'onChange',
      'SQUAT_REWARD_OPTIONS',
      'SQUAT_CAP_OPTIONS',
      'setSquatRewardPer10',
      'setSquatDailyCap',
      'squat-reward-input',
      'squat-cap-input',
      'reward-${opt}',
      'cap-${opt}',
      '보상 기준',
    ]) {
      expect(child, `학생 화면에 남으면 안 되는 설정 요소: ${banned}`).not.toContain(banned);
    }
  });

  it('학생 화면에는 읽기 전용 기준 한 줄 · 누적 횟수 · 쌓인 금액 · 운동 시작 · 심부름 슬롯만 있고, 기준은 운동 시작 아래 · 진행도는 패널 안에 있다 (v2.0.11)', () => {
    const child = read('src/pages/ChildMissionPage.tsx');
    expect(child).toContain('data-testid="squat-progress-card"');
    expect(child).toContain('data-testid="squat-earned"');
    expect(child).toContain('data-testid="squat-applied-rule"');
    expect(child).toContain('data-testid="squat-today-badge"');
    expect(child).toContain('formatSquatAppliedRule(state.rewardPer10, state.dailyCapReps)');
    expect(child).toContain('오늘 {summary.reps}개');
    expect(child).toContain('<SquatPosturePanel');
    expect(child).toContain('capReps={summary.capReps}');
    expect(child.indexOf('data-testid="squat-applied-rule"')).toBeGreaterThan(child.indexOf('<SquatPosturePanel'));
    // v2.0.11: 대기 화면에서 오늘 진행도·진행도 바는 제거됐다
    expect(child).not.toContain('data-testid="squat-progress"');
    expect(child).not.toContain('오늘 진행도');
    expect(child).not.toContain('하루 상한까지');
    expect(child).toContain('data-testid="mission-chore-slot"');
    expect(child).toContain('EXERCISE_COPY.title');
  });

  it('부모 /parent/rules에 미션(스쿼트) 보상 조건 카드가 붙는다', () => {
    const rules = read('src/pages/ParentRulesPage.tsx');
    expect(rules).toContain("import { SquatRewardSettingCard } from '../components/SquatRewardSettingCard'");
    expect(rules).toContain('<SquatRewardSettingCard />');
    const card = read('src/components/SquatRewardSettingCard.tsx');
    expect(card).toContain('data-testid="parent-mission-reward-card"');
    expect(card).toContain('10개당 금액');
    expect(card).toContain('SQUAT_REWARD_OPTIONS');
    expect(card).toContain('SQUAT_CAP_OPTIONS');
    expect(card).toContain('data-testid={`reward-${opt}`}');
    expect(card).toContain('data-testid={`cap-${opt}`}');
    expect(card).toContain('data-testid="squat-reward-input"');
    expect(card).toContain('data-testid="squat-cap-input"');
    expect(card).toContain('data-testid="squat-max-daily-card"');
    expect(card).toContain('formatSquatRulePreview(state.rewardPer10, state.dailyCapReps)');
  });

  it('부모 미션용(/parent/mission)은 응원 포인트 전용으로 그대로 남는다', () => {
    const parentMission = read('src/pages/ParentMissionPage.tsx');
    expect(parentMission).not.toContain('SquatRewardSettingCard');
    expect(parentMission).not.toContain('setSquatRewardPer10');
    expect(parentMission).toContain('PARENT_SQUAT_POINTS_COPY');
    expect(parentMission).toContain('SquatPosturePanel');
  });

  it('부모 카드와 학생 화면은 같은 스쿼트 localStorage 훅/키를 공유해 즉시 동기화한다', () => {
    const child = read('src/pages/ChildMissionPage.tsx');
    const card = read('src/components/SquatRewardSettingCard.tsx');
    const hook = read('src/lib/useSquatLocalState.ts');
    expect(child).toContain("import { useSquatLocalState } from '../lib/useSquatLocalState'");
    expect(card).toContain("import { useSquatLocalState } from '../lib/useSquatLocalState'");
    expect(hook).toContain('EXERCISE_LOCAL_STORAGE_KEY');
    expect(hook).toContain('localStorage.setItem(EXERCISE_LOCAL_STORAGE_KEY');
    expect(hook).toContain('parseSquatLocalState');
    expect(hook).toContain("addEventListener('storage'");
    expect(hook).toContain('visibilitychange');
    // 학생 화면은 카메라 자동 인식 +1만, 부모 카드는 설정 변경만 훅에 요청한다 (v2.0.15 수동 기록 제거)
    expect(child).toContain('applyToday((prev) => stepSquatReps(prev, 1))');
    expect(child).not.toContain('stepSquatReps(prev, 10)');
    expect(child).not.toContain('resetToday');
    expect(card).toContain('applyToday((prev) => setSquatRewardPer10(prev, amount))');
    expect(card).toContain('applyToday((prev) => setSquatDailyCap(prev, amount))');
  });
});

describe('v2.0.9 적용 기준 · 실시간 최대 금액 문구', () => {
  it('학생 읽기 전용 한 줄: 100원/100개 → 하루 최대 1,000원, 200개 → 2,000원, 0원 → 기록만', () => {
    expect(formatSquatAppliedRule(100, 100)).toBe('10개당 100원 · 하루 최대 1,000원');
    expect(formatSquatAppliedRule(100, 200)).toBe('10개당 100원 · 하루 최대 2,000원');
    expect(formatSquatAppliedRule(200, 200)).toBe('10개당 200원 · 하루 최대 4,000원');
    expect(formatSquatAppliedRule(0, 100)).toBe('기록만 · 용돈 없음');
    expect(formatSquatAppliedRule(0, 200)).toBe('기록만 · 용돈 없음');
  });

  it('부모 실시간 미리보기: 100원/100개 → 1,000원, 200개 → 2,000원, 0원 → 기록만 · 용돈 지급 없음', () => {
    expect(formatSquatRulePreview(100, 100)).toBe('10개당 100원 · 하루 최대 100개 → 하루 최대 1,000원');
    expect(formatSquatRulePreview(100, 200)).toBe('10개당 100원 · 하루 최대 200개 → 하루 최대 2,000원');
    expect(formatSquatRulePreview(0, 100)).toBe('기록만 · 용돈 지급 없음');
    expect(formatSquatRulePreview(0, 200)).toBe('기록만 · 용돈 지급 없음');
  });

  it('부모 규칙에서 단가·상한을 바꾼 저장값을 학생 화면이 읽으면 같은 날 횟수를 유지한 채 안내가 즉시 바뀐다', () => {
    const today = '2026-12-31';
    const initial = JSON.stringify({ dateKey: today, reps: 40, rewardPer10: 100, dailyCapReps: 100 });
    let parentState = parseSquatLocalState(initial, today);
    parentState = setSquatRewardPer10(parentState, 100);
    parentState = setSquatDailyCap(parentState, 200);
    expect(formatSquatRulePreview(parentState.rewardPer10, parentState.dailyCapReps)).toContain('하루 최대 2,000원');
    let childState = parseSquatLocalState(JSON.stringify(parentState), today);
    expect(childState.reps).toBe(40); // 학생 기록 유지
    expect(formatSquatAppliedRule(childState.rewardPer10, childState.dailyCapReps)).toBe('10개당 100원 · 하루 최대 2,000원');

    parentState = setSquatRewardPer10(childState, 0);
    childState = parseSquatLocalState(JSON.stringify(parentState), today);
    expect(childState.reps).toBe(40);
    expect(formatSquatAppliedRule(childState.rewardPer10, childState.dailyCapReps)).toBe('기록만 · 용돈 없음');
  });
});
