import { describe, expect, it } from 'vitest';
// @ts-expect-error -- @types/node 미설치(번들 의존성 없음). 테스트 런타임(vitest/node)에는 Node 내장 모듈이 있다
import { readFileSync } from 'node:fs';
import {
  BOOK_DETECTED_LABEL,
  DEFAULT_FACING_MODE,
  STUDY_GATE_LABELS,
  SQUAT_NUDGE_COPY,
  createIdleStudyTimer,
  evaluateStudyGate,
  facingLabelKo,
  formatSquatNudgeSubline,
  formatStudyRewardRule,
  getCameraConstraints,
  isGateFailure,
  isMirroredFacing,
  readSquatRewardPer10,
  resolveSessionBadge,
  shouldAccumulateStudy,
  shouldShowSquatNudge,
  stepStudyTimer,
  toggleFacingMode,
} from '../src/lib/studyFocus';
import { OBJECT_STATUS_LABEL } from '../src/lib/objectDetect';
import { CHILD_BOTTOM_NAV, getChildHeaderTitle } from '../src/lib/onboarding';

const read = (path: string): string => readFileSync(path, 'utf8');

const gateBase = {
  cameraOn: true,
  cameraError: null as string | null,
  aiState: 'ready' as const,
  faceState: 'present' as 'present' | 'none' | null,
  verdictStatus: 'focus' as 'focus' | 'warn' | null,
  distractionActive: false,
};

const focusedGate = evaluateStudyGate(gateBase);
const awayGate = evaluateStudyGate({ ...gateBase, faceState: 'none', verdictStatus: null });
const notFocusedGate = evaluateStudyGate({ ...gateBase, verdictStatus: 'warn' });
const distractedGate = evaluateStudyGate({ ...gateBase, distractionActive: true });

describe('v2.0.7 공부용 타이머 가드 — 진입 대기 · 미공부 자동 일시정지', () => {
  it('진입 직후 타이머는 00:00:00 정지 대기 상태다 (isRunning false, 경과 0초)', () => {
    const idle = createIdleStudyTimer();
    expect(idle).toEqual({ elapsedSec: 0, isRunning: false, isStudying: false });
    expect(shouldAccumulateStudy(null)).toBe(false);
  });

  it('집중 상태(집중 중 · 적립 중)일 때만 경과 시간이 늘어난다', () => {
    expect(focusedGate.studying).toBe(true);
    const next = stepStudyTimer(createIdleStudyTimer(), { gate: focusedGate, deltaSec: 5 });
    expect(next.elapsedSec).toBe(5);
    expect(next.isRunning).toBe(true);
    expect(next.isStudying).toBe(true);
  });

  it('isStudying === false (자리 비움 · 딴짓 · 비집중)이면 elapsedSec 가 절대 늘지 않는다', () => {
    for (const gate of [awayGate, notFocusedGate, distractedGate]) {
      expect(gate.studying).toBe(false);
      let state = createIdleStudyTimer();
      for (let i = 0; i < 10; i += 1) {
        state = stepStudyTimer(state, { gate, deltaSec: 30 });
        expect(state.elapsedSec).toBe(0);
        expect(state.isRunning).toBe(false);
        expect(state.isStudying).toBe(false);
      }
    }
  });

  it('집중하다 자리 비움이 되면 그 뒤로 시간이 쌓이지 않고, 돌아오면 다시 흐른다', () => {
    let state = stepStudyTimer(createIdleStudyTimer(), { gate: focusedGate, deltaSec: 3 });
    expect(state.elapsedSec).toBe(3);
    state = stepStudyTimer(state, { gate: awayGate, deltaSec: 100 });
    expect(state.elapsedSec).toBe(3);
    state = stepStudyTimer(state, { gate: focusedGate, deltaSec: 2 });
    expect(state.elapsedSec).toBe(5);
  });

  it('수동 일시정지(pause) 중에는 시간이 늘지 않고, 카메라/모델 실패의 수동 진행(run)은 흐른다', () => {
    const state = { elapsedSec: 12, isRunning: true, isStudying: true };
    expect(stepStudyTimer(state, { gate: focusedGate, manualOverride: 'pause', deltaSec: 9 }).elapsedSec).toBe(12);
    expect(stepStudyTimer(state, { gate: awayGate, manualOverride: 'run', deltaSec: 9 }).elapsedSec).toBe(21);
    // 카메라 오류 게이트에서는 auto 로는 흐르지 않는다
    const cameraErr = evaluateStudyGate({ ...gateBase, cameraOn: false, cameraError: '카메라 권한이 거부됐어요' });
    expect(shouldAccumulateStudy(cameraErr, 'auto')).toBe(false);
    expect(isGateFailure(cameraErr)).toBe(true);
  });
});

describe('v2.0.7 카메라 — 전면 셀프캠 기본 · 전/후면 전환 · 미러링', () => {
  it('기본 facingMode 는 user(셀프캠)이고, 전환하면 environment ↔ user 를 오간다', () => {
    expect(DEFAULT_FACING_MODE).toBe('user');
    expect(toggleFacingMode(DEFAULT_FACING_MODE)).toBe('environment');
    expect(toggleFacingMode('environment')).toBe('user');
    expect(facingLabelKo('user')).toBe('셀프캠');
    expect(facingLabelKo('environment')).toBe('후면캠');
  });

  it('전면(user)은 미러링, 후면(environment)은 미러링 해제', () => {
    expect(isMirroredFacing('user')).toBe(true);
    expect(isMirroredFacing('environment')).toBe(false);
  });

  it('getUserMedia 제약은 facingMode 와 무음성(audio:false)을 쓴다', () => {
    const c = JSON.stringify(getCameraConstraints('user'));
    expect(c).toContain('"facingMode":"user"');
    expect(c).toContain('"audio":false');
    const rear = JSON.stringify(getCameraConstraints('environment'));
    expect(rear).toContain('"facingMode":"environment"');
  });

  it('StudyFocusCamera: 자동 ON · 미러링 클래스 · 전/후면 전환 스위치 · 딴짓 물체 감지가 연결돼 있다', () => {
    const cam = read('src/components/StudyFocusCamera.tsx');
    expect(cam).toContain('startCamera(DEFAULT_FACING_MODE)');
    expect(cam).toContain('data-testid="camera-preview"');
    expect(cam).toContain('data-testid="camera-facing-toggle"');
    expect(cam).toContain("'-scale-x-100'");
    expect(cam).toContain('isMirroredFacing(facing)');
    expect(cam).toContain('toggleFacingMode(facingRef.current)');
    expect(cam).toContain('evaluateObjectFrame');
    expect(cam).toContain('evaluateStudyGate');
  });
});

describe('v2.0.7 집중 게이트 상태 배지', () => {
  it('집중 · 자리 비움 · 비집중 · 딴짓 감지 배지 문구가 정확하다', () => {
    expect(focusedGate).toMatchObject({ status: 'focused', label: '집중 중 · 적립 중', studying: true });
    expect(awayGate).toMatchObject({ status: 'away', label: '자리 비움 · 일시정지', studying: false });
    expect(notFocusedGate).toMatchObject({ status: 'not-focused', label: '집중 안 됨 · 일시정지', studying: false });
    expect(distractedGate).toMatchObject({ status: 'distracted', label: '딴짓 감지 · 일시정지', studying: false });
    expect(STUDY_GATE_LABELS.distracted).toBe('딴짓 감지 · 일시정지');
  });

  it('책 감지 배지와 딴짓 우선순위 — 딴짓 물체가 잡히면 얼굴이 집중이어도 멈춘다', () => {
    expect(BOOK_DETECTED_LABEL).toBe('책 감지됨');
    expect(OBJECT_STATUS_LABEL.book).toBe('책 감지됨');
    expect(distractedGate.studying).toBe(false);
    expect(distractedGate.canAutoJudge).toBe(true);
  });

  it('카메라/모델 실패는 canAutoJudge=false 로 수동 폴백을 허용한다', () => {
    const camErr = evaluateStudyGate({ ...gateBase, cameraError: '카메라 권한이 거부됐어요' });
    expect(camErr).toMatchObject({ status: 'camera-error', canAutoJudge: false, studying: false });
    const aiErr = evaluateStudyGate({ ...gateBase, aiState: 'error' });
    expect(aiErr).toMatchObject({ status: 'ai-error', canAutoJudge: false, studying: false });
    expect(isGateFailure(camErr)).toBe(true);
    expect(isGateFailure(aiErr)).toBe(true);
    expect(isGateFailure(focusedGate)).toBe(false);
  });

  it('세션 상태 배지: 쉬는 시간 · 수동 일시정지 · 자동 집중', () => {
    expect(resolveSessionBadge({ phase: 'break', gate: awayGate, manualOverride: 'auto' })).toEqual({
      label: '쉬는 시간',
      tone: 'break',
    });
    expect(resolveSessionBadge({ phase: 'focus', gate: focusedGate, manualOverride: 'pause' }).label).toBe(
      '잠깐 멈춤 · 일시정지',
    );
    expect(resolveSessionBadge({ phase: 'focus', gate: focusedGate, manualOverride: 'auto' })).toEqual({
      label: '집중 중 · 적립 중',
      tone: 'focus',
    });
  });

  it('용돈 누계 카드 보상 한 줄은 실제 단가 규칙에서 계산한다', () => {
    expect(formatStudyRewardRule(3000)).toBe('60분마다 3,000원 · 1분마다 50원');
    expect(formatStudyRewardRule(6000)).toBe('60분마다 6,000원 · 1분마다 100원');
    expect(formatStudyRewardRule(1)).toBe('60분마다 1원');
  });
});

describe('v2.0.7 쉬는 시간/휴식 → 스쿼트(미션용) 유도', () => {
  it('쉬는 시간 · 직접 일시정지 · 눈 감음(졸음) · 세션 종료 직후에만 유도 문구를 보여 주고, 다른 카메라 자동 일시정지에서는 숨긴다', () => {
    expect(shouldShowSquatNudge({ phase: 'break' })).toBe(true);
    expect(shouldShowSquatNudge({ phase: 'focus', manualPaused: true })).toBe(true);
    expect(shouldShowSquatNudge({ phase: null, justFinished: true })).toBe(true);
    // 자리 비움·딴짓·폰 보는 중·비집중 자동 일시정지 → 상태 배지 우선, 스쿼트 유도 없음
    expect(shouldShowSquatNudge({ phase: 'focus', autoPaused: true })).toBe(false);
    expect(shouldShowSquatNudge({ phase: 'focus', autoPaused: true, manualPaused: true })).toBe(false);
    expect(shouldShowSquatNudge({ phase: 'focus' })).toBe(false);
    // v2.0.8 눈 감음(졸음) 자동 일시정지 → '공부하다 졸릴 때 스쿼트 한 번!' 유도 표시
    expect(shouldShowSquatNudge({ phase: 'focus', autoPaused: true, eyesClosed: true })).toBe(true);
  });

  it('문구·링크 계약: `공부하다 졸릴 때 스쿼트 한 번!` + 10개당 보상 + `/child/mission` 링크', () => {
    expect(SQUAT_NUDGE_COPY.title).toBe('공부하다 졸릴 때 스쿼트 한 번!');
    expect(SQUAT_NUDGE_COPY.cta).toBe('스쿼트 하러 가기');
    expect(SQUAT_NUDGE_COPY.href).toBe('/child/mission');
    expect(formatSquatNudgeSubline(100)).toBe('10개당 100원');
    expect(formatSquatNudgeSubline(0)).toBe('10개당 기록만 · 용돈 없음');
    // node 테스트 환경에는 localStorage 가 없어 기본값 100원으로 폴백한다
    expect(readSquatRewardPer10()).toBe(100);

    const nudge = read('src/components/SquatNudge.tsx');
    expect(nudge).toContain('SQUAT_NUDGE_COPY.title');
    expect(nudge).toContain('SQUAT_NUDGE_COPY.href');
    expect(nudge).toContain('data-testid="squat-nudge"');
    expect(nudge).toContain('data-testid="squat-nudge-link"');

    const session = read('src/components/StudySessionView.tsx');
    expect(session).toContain('shouldShowSquatNudge');
    expect(session).toContain('<SquatNudge tone="dark" />');
    expect(session).toContain('eyesClosedPaused');
    // 잠깐 쉬기 버튼은 공부 중·자동 일시정지 중 버튼 줄에 항상 보이는 자리에 둔다
    expect(session).toContain("data-testid=\"pause-study\"");
    // 스쿼트 유도는 카메라보다 위에 두어 쉬는 상태에서 바로 보인다
    expect(session.indexOf('study-squat-nudge-wrap')).toBeLessThan(session.indexOf('<StudyFocusCamera'));

    // v2.0.10: 공부용 첫 화면(ChildStudyPage)에서는 스쿼트 유도를 완전히 뺐다 — 세션 화면 안에만 남는다
    const study = read('src/pages/ChildStudyPage.tsx');
    expect(study).toContain('lastEnded &&');
    expect(study).not.toContain('SquatNudge');
    expect(study).not.toContain('스쿼트');
  });
});

describe('v2.0.7 공부용 첫 화면 계약 — 3탭 · 헤더 풀네임 · 과목 칩 4종 · 00:00:00 대기', () => {
  it('자녀 하단 탭은 정확히 3개(공부용/미션용/마이)이고 홈 탭이 없다', () => {
    expect(CHILD_BOTTOM_NAV).toHaveLength(3);
    expect(CHILD_BOTTOM_NAV.map((i) => i.label)).toEqual(['공부용', '미션용', '마이']);
    expect(CHILD_BOTTOM_NAV.map((i) => i.href)).toEqual(['/child/study', '/child/mission', '/child/my']);
    expect(CHILD_BOTTOM_NAV.some((i) => i.key === ('home' as never))).toBe(false);
  });

  it('헤더: 공부용 `공부하면 용돈줌` / 미션용 `미션하면 용돈줌` / 마이 `마이`', () => {
    expect(getChildHeaderTitle('/child')).toBe('공부하면 용돈줌');
    expect(getChildHeaderTitle('/child/study')).toBe('공부하면 용돈줌');
    expect(getChildHeaderTitle('/child/mission')).toBe('미션하면 용돈줌');
    expect(getChildHeaderTitle('/child/my')).toBe('마이');
  });

  it('공부용 화면: 과목 칩 4종 · 00:00:00 정지 대기 · 58px `공부 시작` 버튼이 스크롤 위에 순서대로 있다', () => {
    const study = read('src/pages/ChildStudyPage.tsx');
    expect(study).toContain('SUBJECTS.map');
    expect(study).toContain('data-testid={`subject-${s}`}');
    expect(study).toContain('formatHmsClock(0)');
    expect(study).toContain('data-testid="study-idle-clock"');
    // v2.0.8: 360×640 짧은 뷰포트에서도 스크롤 0에 보이도록 CTA 를 58px 로 단단하게
    expect(study).toContain('min-h-[58px]');
    expect(study).toContain('공부 시작');
    expect(study).toContain('formatStudyRewardRule');
    expect(study).toContain('data-testid="today-earned"');
    // 공부 시작 직후에는 타이머를 즉시 멈춰 둔다 (00:00:00 대기 — 카메라 확인 후에만 흐른다)
    expect(study).toContain('pauseTimer(t)');
  });

  it('공부 시작 → StudySessionView 가 마운트되어 자동 카메라 + 집중 게이트로 타이머를 제어한다', () => {
    const study = read('src/pages/ChildStudyPage.tsx');
    expect(study).toContain('<StudySessionView subject={subject} />');
    const session = read('src/components/StudySessionView.tsx');
    expect(session).toContain('<StudyFocusCamera');
    expect(session).toContain('shouldAccumulateStudy(gate, manualOverride)');
    expect(session).toContain('pauseTimer(t)');
    expect(session).toContain('resumeTimer(t)');
    expect(session).toContain("'manual-timer-toggle'");
    expect(session).toContain('data-testid="camera-fallback-banner"');
    expect(session).toContain('data-testid="study-status-chip"');
  });

  it('과목 칩은 어두운 타이머 카드 안(헤더 아래·00:00:00 위)에 있고, 공부 시작 버튼은 그 아래이며 이번 주 막대·촬영 안내는 스크롤 아래에 있다 (v2.0.11)', () => {
    const study = read('src/pages/ChildStudyPage.tsx');
    const timerIdx = study.indexOf('data-testid="study-timer-card"');
    const subjectIdx = study.indexOf('data-testid="subject-picker"');
    const clockIdx = study.indexOf('data-testid="study-idle-clock"');
    const startIdx = study.indexOf('data-testid="start-study"');
    const weekIdx = study.indexOf('data-testid="study-week-card"');
    const guideIdx = study.indexOf('data-testid="home-study-guide"');
    expect(timerIdx).toBeGreaterThan(-1);
    expect(subjectIdx).toBeGreaterThan(timerIdx);
    expect(clockIdx).toBeGreaterThan(subjectIdx);
    expect(startIdx).toBeGreaterThan(clockIdx);
    expect(weekIdx).toBeGreaterThan(startIdx);
    expect(guideIdx).toBeGreaterThan(weekIdx);
    // 어두운 카드 안 선택/비선택 칩 스타일
    expect(study).toContain('bg-[#0B6B50]');
    expect(study).toContain('bg-white/10 text-white/80');
  });
});
