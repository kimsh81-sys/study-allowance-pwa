import { describe, expect, it } from 'vitest';
// @ts-expect-error -- @types/node 미설치(번들 의존성 없음). 테스트 런타임(vitest/node)에는 Node 내장 모듈이 있다
import { readFileSync } from 'node:fs';
import { EXERCISE_COPY, formatSquatAppliedRule, summarizeSquat } from '../src/lib/exercise';
import { PARENT_SQUAT_POINTS_COPY } from '../src/lib/parentSquatPoints';

const read = (path: string): string => readFileSync(path, 'utf8');
const stripComments = (src: string): string =>
  src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1').replace(/\{\s*\/\*[\s\S]*?\*\/\s*\}/g, '');

describe('v2.0.11 스쿼트 대기 화면 다이어트 — 진행도 그래프 제거 · 적용 기준 아래로 · N/상한개는 운동 실행 화면 안으로', () => {
  it('학생 대기 화면: 상단 카드에 진행도 그래프·오늘 진행도 줄·0/100개 · 0/1,000원·남은 개수 문구가 없다', () => {
    const child = stripComments(read('src/pages/ChildMissionPage.tsx'));
    for (const banned of [
      'role="progressbar"',
      '오늘 진행도',
      '하루 상한까지',
      'formatSquatProgress',
      'capProgress',
      'style={{ width',
      'data-testid="squat-progress"',
      '남았어요',
    ]) {
      expect(child, `학생 대기 화면에 남으면 안 되는 것: ${banned}`).not.toContain(banned);
    }
    // 상단 카드는 오늘 쌓은 운동 용돈 + 큰 금액 + 오늘 N개 뱃지만
    expect(child).toContain('오늘 쌓은 운동 용돈');
    expect(child).toContain('오늘 {summary.reps}개');
    expect(child).toContain('data-testid="squat-earned"');
    expect(child).toContain('data-testid="squat-today-badge"');
  });

  it('학생 적용 기준: 운동 시작 패널(SquatPosturePanel)보다 아래, 심부름 슬롯보다 위에 읽기 전용 카드로 있다', () => {
    const child = read('src/pages/ChildMissionPage.tsx');
    const panel = child.indexOf('<SquatPosturePanel');
    const rule = child.indexOf('data-testid="squat-applied-rule"');
    const ruleCard = child.indexOf('data-testid="squat-applied-rule-card"');
    const chore = child.indexOf('data-testid="mission-chore-slot"');
    expect(panel).toBeGreaterThan(-1);
    expect(ruleCard).toBeGreaterThan(panel);
    expect(rule).toBeGreaterThan(ruleCard);
    expect(chore).toBeGreaterThan(rule);
    expect(child).toContain('formatSquatAppliedRule(state.rewardPer10, state.dailyCapReps)');
    expect(child).toContain('적용 기준');
    // 100원/100개 기본값 문구 계약
    expect(formatSquatAppliedRule(100, 100)).toBe('10개당 100원 · 하루 최대 1,000원');
  });

  it('부모 대기 화면: 진행도 그래프·오늘 진행도 줄·남은 개수 문구가 없고, 적용 기준이 운동 시작 패널 아래에 있다', () => {
    const parent = stripComments(read('src/pages/ParentMissionPage.tsx'));
    for (const banned of [
      'role="progressbar"',
      '오늘 진행도',
      'copy.progressLabel',
      'parentSquatProgressLine',
      'parent-squat-progress"',
      'capProgress',
      'style={{ width',
      '하루 상한까지',
      '남았어요',
    ]) {
      expect(parent, `부모 대기 화면에 남으면 안 되는 것: ${banned}`).not.toContain(banned);
    }
    expect(parent).toContain('copy.todayLabel');
    expect(parent).toContain('오늘 {summary.reps}개');
    expect(parent).toContain('data-testid="parent-squat-today"');
    const panel = parent.indexOf('<SquatPosturePanel');
    const rule = parent.indexOf('data-testid="parent-squat-rule"');
    expect(panel).toBeGreaterThan(-1);
    expect(rule).toBeGreaterThan(panel);
    expect(parent).toContain('copy.rule');
    expect(PARENT_SQUAT_POINTS_COPY.rule).toBe('10개당 10P · 하루 최대 100P (100개)');
  });

  it('SquatPosturePanel: 실행(active) 화면 안에 {reps} / {capReps}개 진행 배지가 있고 prop 으로 상한을 받는다', () => {
    const panel = stripComments(read('src/components/SquatPosturePanel.tsx'));
    expect(panel).toContain('capReps: number;');
    expect(panel).toContain('activeProgressNote?: string;');
    expect(panel).toContain('{reps} / {capReps}개');
    expect(panel).toContain("t('active-progress')");
    expect(panel).toContain('activeProgressNote');

    // active(카메라 ON) 분기 안 — camera-stage 뒤, camera-stop 앞
    const activeBranch = panel.indexOf("camera.status === 'on'");
    const stage = panel.indexOf("t('camera-stage')");
    const progress = panel.indexOf("t('active-progress')");
    const stop = panel.indexOf("t('camera-stop')");
    const offBranch = panel.indexOf("t('camera-start')");
    expect(activeBranch).toBeGreaterThan(-1);
    expect(stage).toBeGreaterThan(activeBranch);
    expect(progress).toBeGreaterThan(stage);
    expect(progress).toBeLessThan(stop);
    expect(offBranch).toBeGreaterThan(stop);
    // 진행 배지는 실행 화면 안에 한 번만 — 대기(카메라 OFF) 분기에는 없다
    expect(panel.split("t('active-progress')").length - 1).toBe(1);

    // 자녀는 capReps={summary.capReps}, 부모는 100개 상한 + P 표기를 넘긴다
    const child = read('src/pages/ChildMissionPage.tsx');
    const parent = read('src/pages/ParentMissionPage.tsx');
    expect(child).toContain('capReps={summary.capReps}');
    expect(parent).toContain('capReps={PARENT_SQUAT_DAILY_MAX_REPS}');
    expect(parent).toContain('activeProgressNote={`${summary.todayPoints} / ${PARENT_SQUAT_DAILY_MAX_POINTS}P`}');
  });

  it('진행 표시 문자열 계약: 0개 시작 → 0 / 100개, 40개 → 40 / 100개 · 상한 200개 존중', () => {
    const zero = summarizeSquat(0, 100, 100);
    expect(`${zero.reps} / ${zero.capReps}개`).toBe('0 / 100개');
    const mid = summarizeSquat(40, 100, 100);
    expect(`${mid.reps} / ${mid.capReps}개`).toBe('40 / 100개');
    const wide = summarizeSquat(40, 100, 200);
    expect(`${wide.reps} / ${wide.capReps}개`).toBe('40 / 200개');
    expect(EXERCISE_COPY.cameraStart).toBe('운동 시작');
  });
});

describe('v2.0.11 공부용 — 과목 칩을 공부 시작(어두운 타이머) 카드 안으로 이동', () => {
  it('ChildStudyPage: 과목 칩이 study-timer-card 안, 헤더 아래·00:00:00 위·공부 시작 위에 있다', () => {
    const study = read('src/pages/ChildStudyPage.tsx');
    const earned = study.indexOf('data-testid="study-earned-card"');
    const timer = study.indexOf('data-testid="study-timer-card"');
    const subject = study.indexOf('data-testid="subject-picker"');
    const clock = study.indexOf('data-testid="study-idle-clock"');
    const start = study.indexOf('data-testid="start-study"');
    const cardEnd = study.indexOf('</section>', timer);
    expect(earned).toBeGreaterThan(-1);
    expect(timer).toBeGreaterThan(earned);
    expect(subject).toBeGreaterThan(timer);
    expect(clock).toBeGreaterThan(subject);
    expect(start).toBeGreaterThan(clock);
    expect(subject).toBeLessThan(cardEnd);
    expect(start).toBeLessThan(cardEnd);
    // 헤더는 `공부 타이머` + 대기 중, 과목은 칩으로만 보여 준다
    expect(study).toContain('>공부 타이머<');
    expect(study).not.toContain('공부 타이머 ·');
    // 어두운 카드 위 칩 스타일: 선택 #0B6B50, 비선택 bg-white/10 text-white/80
    expect(study).toContain('bg-[#0B6B50]');
    expect(study).toContain('bg-white/10 text-white/80');
    // 과목 4종 유지
    expect(study).toContain('SUBJECTS.map');
    expect(study).toContain('data-testid={`subject-${s}`}');
    // 스쿼트 문구 0건 유지
    expect(study).not.toContain('스쿼트');
    expect(study).not.toContain('SquatNudge');
  });
});
