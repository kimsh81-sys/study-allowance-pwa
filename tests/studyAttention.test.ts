import { describe, expect, it } from 'vitest';
// @ts-expect-error -- @types/node 미설치(번들 의존성 없음). 테스트 런타임(vitest/node)에는 Node 내장 모듈이 있다
import { readFileSync } from 'node:fs';
import {
  ATTENTION_CONFIRM_SAMPLES,
  ATTENTION_THRESHOLDS,
  EYE_BLINK_THRESHOLD,
  EYES_CLOSED_MIN_SAMPLES,
  createAttentionEngine,
  eyeAspectFromLandmarks,
  gazeFromBlendshapes,
  isEyesClosedFrame,
  judgeStudyAttention,
  stepAttentionEngine,
  stepAttentionStabilizer,
  createAttentionStabilizer,
  type AttentionEngineState,
  type EyeGaze,
  type FaceLandmark,
  type Pose,
} from '../src/lib/focusPose';
import {
  STUDY_GATE_LABELS,
  createIdleStudyTimer,
  evaluateStudyGate,
  shouldAccumulateStudy,
  stepStudyTimer,
  type StudyGateInput,
} from '../src/lib/studyFocus';
import { STUDY_GUIDE_COPY, collectStudyGuideCopy } from '../src/lib/studyGuide';
import { containsForbiddenClaim } from '../src/lib/onboarding';

const read = (path: string): string => readFileSync(path, 'utf8');

const NORMAL = { lectureMode: false };
const LECTURE = { lectureMode: true };

/** 고개 자세 헬퍼 */
const pose = (yaw: number, pitch: number): Pose => ({ yaw, pitch });
/** 눈 시선 헬퍼 — vertical: +위 / −아래, 기본 깜빡임 0 */
const gaze = (vertical: number, blinkLeft = 0, blinkRight = 0): EyeGaze => ({
  vertical,
  horizontal: 0,
  blinkLeft,
  blinkRight,
});
/** 책·노트를 내려다보는 정상 자세 */
const readingPose = pose(0.05, 0.25);
const readingGaze = gaze(-0.35);
/** 측면 45°~90° 카메라에서 본 옆모습 + 아래 숙임 */
const sideReadingPose = pose(0.55, 0.24);
/** 폰(카메라) 정면 응시 */
const phonePose = pose(0.04, 0.05);
/** 고개는 숙였지만 눈만 들어 폰 화면을 봄 */
const eyesUpGaze = gaze(0.3);

function baseGate(over: Partial<StudyGateInput> = {}): StudyGateInput {
  return {
    cameraOn: true,
    cameraError: null,
    aiState: 'ready',
    faceState: 'present',
    verdictStatus: 'focus',
    distractionActive: false,
    ...over,
  };
}

function runEngine(frames: Array<{ pose: Pose | null; gaze: EyeGaze | null; eyeAspect?: number | null }>, options = NORMAL) {
  let state: AttentionEngineState = createAttentionEngine();
  const history: (string | null)[] = [];
  for (const f of frames) {
    state = stepAttentionEngine(state, f, options);
    history.push(state.stabilizer.current);
  }
  return { state, history };
}

describe('v2.0.8 blendshape 시선·눈 감김 추출', () => {
  it('eyeLookUp/Down 으로 vertical(+위/−아래), eyeBlinkLeft/Right 를 읽는다', () => {
    const up = gazeFromBlendshapes([
      { categoryName: 'eyeLookUpLeft', score: 0.6 },
      { categoryName: 'eyeLookUpRight', score: 0.4 },
      { categoryName: 'eyeLookDownLeft', score: 0.1 },
      { categoryName: 'eyeLookDownRight', score: 0.05 },
      { categoryName: 'eyeBlinkLeft', score: 0.05 },
      { categoryName: 'eyeBlinkRight', score: 0.1 },
    ]);
    expect(up).not.toBeNull();
    expect(up!.vertical).toBeCloseTo(0.5 - 0.075, 6);
    expect(up!.blinkLeft).toBeCloseTo(0.05, 6);
    expect(up!.blinkRight).toBeCloseTo(0.1, 6);

    const down = gazeFromBlendshapes([
      { categoryName: 'eyeLookUpLeft', score: 0.02 },
      { categoryName: 'eyeLookUpRight', score: 0.02 },
      { categoryName: 'eyeLookDownLeft', score: 0.55 },
      { categoryName: 'eyeLookDownRight', score: 0.45 },
      { categoryName: 'eyeBlinkLeft', score: 0.3 },
      { categoryName: 'eyeBlinkRight', score: 0.32 },
    ]);
    expect(down!.vertical).toBeCloseTo(0.02 - 0.5, 6);
    expect(down!.vertical).toBeLessThan(-ATTENTION_THRESHOLDS.gazeDownMin);
  });

  it('blendshape 가 없거나 eyeLook 항목이 없으면 null 을 돌려준다', () => {
    expect(gazeFromBlendshapes(null)).toBeNull();
    expect(gazeFromBlendshapes([])).toBeNull();
    expect(gazeFromBlendshapes([{ categoryName: 'jawOpen', score: 0.4 }])).toBeNull();
  });

  it('FaceLandmarker 로더는 outputFaceBlendshapes: true 로 생성한다', () => {
    const src = read('src/lib/faceLandmarker.ts');
    expect(src).toContain('outputFaceBlendshapes: true');
    expect(src).toContain('faceBlendshapes');
  });

  it('EAR 폴백: 468 랜드마크 눈꺼풀 높이로 감음을 판정한다', () => {
    const open: FaceLandmark[] = Array.from({ length: 468 }, () => ({ x: 0.5, y: 0.5, z: 0 }));
    // 왼눈: 모서리 33·133, 윗눈꺼풀 159, 아랫눈꺼풀 145 / 오른눈: 362·263, 386·374
    open[33] = { x: 0.3, y: 0.5 };
    open[133] = { x: 0.4, y: 0.5 };
    open[159] = { x: 0.35, y: 0.46 };
    open[145] = { x: 0.35, y: 0.54 };
    open[362] = { x: 0.6, y: 0.5 };
    open[263] = { x: 0.7, y: 0.5 };
    open[386] = { x: 0.65, y: 0.46 };
    open[374] = { x: 0.65, y: 0.54 };
    const earOpen = eyeAspectFromLandmarks(open);
    expect(earOpen).not.toBeNull();
    expect(earOpen!).toBeGreaterThan(0.5);
    expect(isEyesClosedFrame({ gaze: null, eyeAspect: earOpen })).toBe(false);

    const closed = open.map((p) => ({ ...p }));
    closed[159] = { x: 0.35, y: 0.495 };
    closed[145] = { x: 0.35, y: 0.505 };
    closed[386] = { x: 0.65, y: 0.495 };
    closed[374] = { x: 0.65, y: 0.505 };
    const earClosed = eyeAspectFromLandmarks(closed);
    expect(earClosed!).toBeLessThan(0.12);
    expect(isEyesClosedFrame({ gaze: null, eyeAspect: earClosed })).toBe(true);
  });
});

describe('v2.0.8 일반 공부 모드 판정 — 폰 응시 즉시 중지 · 측면 45°~90° 독서 허용', () => {
  it('고개를 들고 카메라(폰) 정면을 보면 looking_at_phone', () => {
    expect(judgeStudyAttention(phonePose, readingGaze, NORMAL)).toBe('looking_at_phone');
    expect(judgeStudyAttention(pose(0.1, 0.1), gaze(-0.3), NORMAL)).toBe('looking_at_phone');
  });

  it('고개를 숙였어도 눈이 위(폰 화면)를 보면 looking_at_phone', () => {
    expect(judgeStudyAttention(readingPose, eyesUpGaze, NORMAL)).toBe('looking_at_phone');
  });

  it('고개를 숙였지만 눈이 아래(책)를 보지 않으면 looking_at_phone', () => {
    expect(judgeStudyAttention(readingPose, gaze(0), NORMAL)).toBe('looking_at_phone');
    expect(judgeStudyAttention(readingPose, gaze(-0.02), NORMAL)).toBe('looking_at_phone');
  });

  it('정면 카메라: 고개 아래 + 눈 아래 → focused', () => {
    expect(judgeStudyAttention(readingPose, readingGaze, NORMAL)).toBe('focused');
  });

  it('측면 45°~90° 카메라: 고개가 옆으로 크게 돌아 보여도(yaw 0.4~0.7) 아래 숙이고 눈 아래면 focused', () => {
    expect(judgeStudyAttention(sideReadingPose, readingGaze, NORMAL)).toBe('focused');
    expect(judgeStudyAttention(pose(-0.65, 0.2), readingGaze, NORMAL)).toBe('focused');
    // 90° 에 가까워 한쪽 눈만 보여 vertical 이 절반쯤으로 약해져도(예: −0.15) focused
    expect(judgeStudyAttention(pose(0.7, 0.22), gaze(-0.15), NORMAL)).toBe('focused');
  });

  it('측면에서 고개는 들렸지만 눈이 아래를 보고 있으면 focused, 눈도 들리면 not_focused', () => {
    expect(judgeStudyAttention(pose(0.55, 0.05), readingGaze, NORMAL)).toBe('focused');
    expect(judgeStudyAttention(pose(0.55, 0.05), gaze(0), NORMAL)).toBe('not_focused');
    expect(judgeStudyAttention(pose(0.55, 0.05), eyesUpGaze, NORMAL)).toBe('looking_at_phone');
  });

  it('시선 정보가 없는 환경(blendshape 없음)은 고개만으로 판정한다', () => {
    expect(judgeStudyAttention(readingPose, null, NORMAL)).toBe('focused');
    expect(judgeStudyAttention(sideReadingPose, null, NORMAL)).toBe('focused');
    expect(judgeStudyAttention(phonePose, null, NORMAL)).toBe('looking_at_phone');
    expect(judgeStudyAttention(pose(0.55, 0.05), null, NORMAL)).toBe('not_focused');
  });

  it('얼굴이 없으면 no_face — 책만 비추기는 집중이 아니다', () => {
    expect(judgeStudyAttention(null, null, NORMAL)).toBe('no_face');
    expect(judgeStudyAttention(null, null, LECTURE)).toBe('no_face');
  });

  it('PC 인강 모드(lectureMode: true)는 정면 응시도 기존처럼 focused (영향 없음)', () => {
    expect(judgeStudyAttention(phonePose, readingGaze, LECTURE)).toBe('focused');
    expect(judgeStudyAttention(pose(0.55, 0.05), gaze(0), LECTURE)).toBe('focused');
    expect(judgeStudyAttention(readingPose, eyesUpGaze, LECTURE)).toBe('focused');
  });

  it('임계값: downPitch 0.16 · frontYaw 0.22 · gazeUp/Down 0.10', () => {
    expect(ATTENTION_THRESHOLDS).toEqual({
      downPitch: 0.16,
      frontYaw: 0.22,
      gazeUpMin: 0.1,
      gazeDownMin: 0.1,
    });
    // 경계: pitch 0.16 은 아래 숙임으로 인정
    expect(judgeStudyAttention(pose(0, 0.16), gaze(-0.1), NORMAL)).toBe('focused');
    expect(judgeStudyAttention(pose(0, 0.15), gaze(-0.1), NORMAL)).toBe('looking_at_phone');
  });
});

describe('v2.0.8 안정화 엔진 — 정지는 즉시, 재개는 연속 3표본', () => {
  it('확정 표본 수: focused 3표본, looking_at_phone 1표본, not_focused·no_face 2표본', () => {
    expect(ATTENTION_CONFIRM_SAMPLES.focused).toBe(3);
    expect(ATTENTION_CONFIRM_SAMPLES.looking_at_phone).toBe(1);
    expect(ATTENTION_CONFIRM_SAMPLES.eyes_closed).toBe(1);
    expect(ATTENTION_CONFIRM_SAMPLES.not_focused).toBe(2);
    expect(ATTENTION_CONFIRM_SAMPLES.no_face).toBe(2);
  });

  it('책·노트 자세가 연속 3표본 유지돼야 focused 로 확정된다', () => {
    const { history } = runEngine([
      { pose: readingPose, gaze: readingGaze },
      { pose: readingPose, gaze: readingGaze },
      { pose: readingPose, gaze: readingGaze },
    ]);
    expect(history).toEqual([null, null, 'focused']);
  });

  it('focused 상태에서 폰 응시가 1표본 들어오면 즉시 looking_at_phone 으로 정지한다', () => {
    const { state, history } = runEngine([
      { pose: readingPose, gaze: readingGaze },
      { pose: readingPose, gaze: readingGaze },
      { pose: readingPose, gaze: readingGaze },
      { pose: phonePose, gaze: readingGaze },
    ]);
    expect(history).toEqual([null, null, 'focused', 'looking_at_phone']);
    expect(state.stabilizer.current).toBe('looking_at_phone');
  });

  it('focused 상태에서 고개 숙임 + 눈만 위로 들어도 1표본에 정지한다', () => {
    const { history } = runEngine([
      { pose: readingPose, gaze: readingGaze },
      { pose: readingPose, gaze: readingGaze },
      { pose: readingPose, gaze: readingGaze },
      { pose: readingPose, gaze: eyesUpGaze },
    ]);
    expect(history[3]).toBe('looking_at_phone');
  });

  it('정지 뒤 재개는 연속 3표본 focused 가 유지돼야 한다', () => {
    const { history } = runEngine([
      { pose: phonePose, gaze: readingGaze }, // 즉시 phone
      { pose: readingPose, gaze: readingGaze }, // 1
      { pose: readingPose, gaze: readingGaze }, // 2
      { pose: readingPose, gaze: readingGaze }, // 3 → focused
    ]);
    expect(history).toEqual(['looking_at_phone', 'looking_at_phone', 'looking_at_phone', 'focused']);
  });

  it('얼굴이 사라지면(책만 비추기) 2표본(≤0.5초) 안에 no_face 로 정지한다', () => {
    const { history } = runEngine([
      { pose: readingPose, gaze: readingGaze },
      { pose: readingPose, gaze: readingGaze },
      { pose: readingPose, gaze: readingGaze },
      { pose: null, gaze: null },
      { pose: null, gaze: null },
    ]);
    expect(history).toEqual([null, null, 'focused', 'focused', 'no_face']);
  });
});

describe('v2.0.8 눈 감음(졸음) 감지 — 1프레임 깜빡임은 통과, 1초 이상 지속은 즉시 정지', () => {
  it('임계값: 양쪽 eyeBlink >= 0.55, 4표본(≈1.0초) 지속', () => {
    expect(EYE_BLINK_THRESHOLD).toBe(0.55);
    expect(EYES_CLOSED_MIN_SAMPLES).toBe(4);
    // 고개를 숙일 때 윗눈꺼풀 0.3~0.45 는 감음으로 보지 않는다
    expect(isEyesClosedFrame({ gaze: gaze(-0.3, 0.45, 0.4) })).toBe(false);
    expect(isEyesClosedFrame({ gaze: gaze(-0.3, 0.6, 0.6) })).toBe(true);
    // 한쪽만 높으면 감음 아님
    expect(isEyesClosedFrame({ gaze: gaze(-0.3, 0.9, 0.1) })).toBe(false);
  });

  it('1프레임(깜빡임)은 판정을 바꾸지 않는다 — focused 유지', () => {
    const blink = gaze(-0.3, 0.95, 0.95);
    const { history, state } = runEngine([
      { pose: readingPose, gaze: readingGaze },
      { pose: readingPose, gaze: readingGaze },
      { pose: readingPose, gaze: readingGaze },
      { pose: readingPose, gaze: blink },
    ]);
    expect(history).toEqual([null, null, 'focused', 'focused']);
    expect(state.closedSamples).toBe(1);
  });

  it('연속 3프레임(≈0.75초)까지는 아직 정지하지 않고, 4프레임(≈1.0초)째 eyes_closed 로 즉시 정지한다', () => {
    const blink = gaze(-0.3, 0.9, 0.9);
    const { history, state } = runEngine([
      { pose: readingPose, gaze: readingGaze },
      { pose: readingPose, gaze: readingGaze },
      { pose: readingPose, gaze: readingGaze },
      { pose: readingPose, gaze: blink },
      { pose: readingPose, gaze: blink },
      { pose: readingPose, gaze: blink },
      { pose: readingPose, gaze: blink },
    ]);
    expect(history).toEqual([null, null, 'focused', 'focused', 'focused', 'focused', 'eyes_closed']);
    expect(state.stabilizer.current).toBe('eyes_closed');
  });

  it('눈을 뜨고 책을 보는 자세가 연속 3표본 유지돼야 재개한다', () => {
    const blink = gaze(-0.3, 0.9, 0.9);
    const { history } = runEngine([
      { pose: readingPose, gaze: readingGaze },
      { pose: readingPose, gaze: readingGaze },
      { pose: readingPose, gaze: readingGaze },
      { pose: readingPose, gaze: blink },
      { pose: readingPose, gaze: blink },
      { pose: readingPose, gaze: blink },
      { pose: readingPose, gaze: blink }, // eyes_closed
      { pose: readingPose, gaze: readingGaze }, // 1
      { pose: readingPose, gaze: readingGaze }, // 2
      { pose: readingPose, gaze: readingGaze }, // 3 → focused
    ]);
    expect(history.slice(6)).toEqual(['eyes_closed', 'eyes_closed', 'eyes_closed', 'focused']);
  });

  it('PC 인강 모드(lectureMode: true)에서도 눈 감음이 지속되면 eyes_closed 로 정지한다', () => {
    const blink = gaze(0, 0.9, 0.9);
    const { history } = runEngine(
      [
        { pose: phonePose, gaze: gaze(0) },
        { pose: phonePose, gaze: gaze(0) },
        { pose: phonePose, gaze: gaze(0) },
        { pose: phonePose, gaze: blink },
        { pose: phonePose, gaze: blink },
        { pose: phonePose, gaze: blink },
        { pose: phonePose, gaze: blink },
      ],
      LECTURE,
    );
    expect(history).toEqual([null, null, 'focused', 'focused', 'focused', 'focused', 'eyes_closed']);
  });

  it('blendshape 가 없으면 EAR 폴백으로 눈 감음을 판정한다', () => {
    const { history } = runEngine([
      { pose: readingPose, gaze: null, eyeAspect: 0.3 },
      { pose: readingPose, gaze: null, eyeAspect: 0.3 },
      { pose: readingPose, gaze: null, eyeAspect: 0.3 },
      { pose: readingPose, gaze: null, eyeAspect: 0.05 },
      { pose: readingPose, gaze: null, eyeAspect: 0.05 },
      { pose: readingPose, gaze: null, eyeAspect: 0.05 },
      { pose: readingPose, gaze: null, eyeAspect: 0.05 },
    ]);
    expect(history.slice(2)).toEqual(['focused', 'focused', 'focused', 'focused', 'eyes_closed']);
  });

  it('안정화기 단독: looking_at_phone 은 1표본에 교체, focused 는 3표본', () => {
    let s = createAttentionStabilizer();
    s = stepAttentionStabilizer(s, 'focused');
    expect(s.current).toBeNull();
    s = stepAttentionStabilizer(s, 'looking_at_phone');
    expect(s.current).toBe('looking_at_phone');
    s = stepAttentionStabilizer(s, 'focused');
    s = stepAttentionStabilizer(s, 'focused');
    expect(s.current).toBe('looking_at_phone');
    s = stepAttentionStabilizer(s, 'focused');
    expect(s.current).toBe('focused');
  });
});

describe('v2.0.8 집중 게이트 — 폰 보는 중 · 눈 감음 · 책만 비추기', () => {
  const phoneGate = evaluateStudyGate(baseGate({ verdictStatus: 'phone' }));
  const eyesClosedGate = evaluateStudyGate(baseGate({ verdictStatus: 'eyes_closed' }));
  const awayGate = evaluateStudyGate(baseGate({ faceState: 'none', verdictStatus: null, bookDetected: true }));
  const bookPhoneGate = evaluateStudyGate(baseGate({ verdictStatus: 'phone', bookDetected: true }));
  const focusedGate = evaluateStudyGate(baseGate({ bookDetected: true }));

  it('배지 문구가 정확하다', () => {
    expect(STUDY_GATE_LABELS.phone).toBe('폰 보는 중 · 일시정지');
    expect(STUDY_GATE_LABELS.eyesClosed).toBe('눈 감음 · 일시정지');
    expect(phoneGate).toMatchObject({ status: 'phone', label: '폰 보는 중 · 일시정지', studying: false, tone: 'warn' });
    expect(eyesClosedGate).toMatchObject({
      status: 'eyes-closed',
      label: '눈 감음 · 일시정지',
      studying: false,
      tone: 'warn',
    });
  });

  it('폰 정면 응시 → shouldTick(shouldAccumulateStudy) false · elapsedSec 증가 0', () => {
    expect(shouldAccumulateStudy(phoneGate)).toBe(false);
    let t = createIdleStudyTimer();
    for (let i = 0; i < 8; i += 1) {
      t = stepStudyTimer(t, { gate: phoneGate, deltaSec: 1 });
      expect(t.elapsedSec).toBe(0);
      expect(t.isRunning).toBe(false);
    }
  });

  it('눈 감음 · 일시정지 → shouldTick false · elapsedSec 증가 0', () => {
    expect(shouldAccumulateStudy(eyesClosedGate)).toBe(false);
    let t = createIdleStudyTimer();
    for (let i = 0; i < 8; i += 1) {
      t = stepStudyTimer(t, { gate: eyesClosedGate, deltaSec: 1 });
      expect(t.elapsedSec).toBe(0);
    }
  });

  it('book 감지됨 + no_face(책만 비추기) → 자리 비움 · studying false · 타이머 정지', () => {
    expect(awayGate).toMatchObject({ status: 'away', label: '자리 비움 · 일시정지', studying: false });
    expect(shouldAccumulateStudy(awayGate)).toBe(false);
    const t = stepStudyTimer(createIdleStudyTimer(), { gate: awayGate, deltaSec: 30 });
    expect(t.elapsedSec).toBe(0);
  });

  it('book 감지됨 + 폰 응시 → 폰 보는 중 · studying false (책 pill 은 타이머 조건이 아님)', () => {
    expect(bookPhoneGate).toMatchObject({ status: 'phone', studying: false });
    expect(shouldAccumulateStudy(bookPhoneGate)).toBe(false);
  });

  it('얼굴 · 아래 숙임 · 눈 아래 · 딴짓 없음일 때만 focused → 타이머 진행', () => {
    expect(focusedGate).toMatchObject({ status: 'focused', label: '집중 중 · 적립 중', studying: true });
    expect(shouldAccumulateStudy(focusedGate)).toBe(true);
    const t = stepStudyTimer(createIdleStudyTimer(), { gate: focusedGate, deltaSec: 5 });
    expect(t.elapsedSec).toBe(5);
    expect(t.isRunning).toBe(true);
  });

  it('딴짓 물체는 폰 응시·눈 감음보다 우선해 딴짓 감지로 표시된다', () => {
    const d = evaluateStudyGate(baseGate({ verdictStatus: 'phone', distractionActive: true }));
    expect(d).toMatchObject({ status: 'distracted', label: '딴짓 감지 · 일시정지', studying: false });
  });
});

describe('v2.0.8 StudyFocusCamera 연결 — 블렌드셰이프 시선·엔진·눈감음 사용', () => {
  const cam = read('src/components/StudyFocusCamera.tsx');
  it('엔진·시선·EAR 폴백을 사용하고 judgeFocusPose 구판정은 더 이상 쓰지 않는다', () => {
    expect(cam).toContain('stepAttentionEngine');
    expect(cam).toContain('gazeFromBlendshapes');
    expect(cam).toContain('eyeAspectFromLandmarks');
    expect(cam).toContain('faceBlendshapes');
    expect(cam).toContain('createAttentionEngine');
    expect(cam).not.toContain('judgeFocusPose');
    expect(cam).toContain("setVerdictStatus('eyes_closed')");
    expect(cam).toContain("setVerdictStatus('phone')");
  });
  it('세션 화면은 폰 응시·눈 감음 상태 안내와 스쿼트 유도를 그대로 유지한다', () => {
    const session = read('src/components/StudySessionView.tsx');
    expect(session).toContain("case 'phone'");
    expect(session).toContain("case 'eyes-closed'");
    expect(session).toContain('shouldAccumulateStudy(gate, manualOverride)');
  });
});

describe('v2.0.8/v2.0.13 추천 자세 예시 — 약 50cm · 정면 또는 측면 45° 실사 2장', () => {
  it('추천 자세 문구가 정확하다', () => {
    expect(STUDY_GUIDE_COPY.postureTitle).toBe('추천 자세');
    expect(STUDY_GUIDE_COPY.postureAngle).toBe('약 50cm 거리 · 정면 또는 측면 45°');
    expect(STUDY_GUIDE_COPY.postureLine).toBe('책과 공부하는 자세가 함께 보이게 놓아 주세요');
  });

  it('안내 문구에 금지 문구·기타/조이스틱/게임기 언급이 없다', () => {
    const all = collectStudyGuideCopy().join('\n');
    expect(containsForbiddenClaim(all)).toBe(false);
    expect(all).not.toMatch(/기타|조이스틱|게임기/);
  });

  it('예시 실사 사진 2장과 안내 시트·첫 화면 카드 연결이 들어 있다', () => {
    const diagram = read('src/components/StudyPostureDiagram.tsx');
    expect(diagram).toContain('study-posture-diagram');
    expect(diagram).toContain('guide/study-pov-front-50cm.jpg');
    expect(diagram).toContain('guide/study-pov-side45-50cm.jpg');
    expect(diagram).toContain('postureFrontLabel');
    expect(diagram).toContain('postureSideLabel');
    expect(diagram).toContain('약 50cm');
    expect(diagram).not.toContain('<svg');
    const sheet = read('src/components/StudyGuideSheet.tsx');
    expect(sheet).toContain('StudyPostureDiagram');
    expect(sheet).toContain('STUDY_GUIDE_COPY.postureAngle');
    const page = read('src/pages/ChildStudyPage.tsx');
    expect(page).toContain('StudyGuideSheet');
    expect(page).toContain('setGuideOpen(true)');
    expect(page).toContain('STUDY_GUIDE_COPY.postureAngle');
    // 첫 화면 스크롤 0 배치(용돈 누계 → 과목 → 타이머 → 공부 시작)가 유지되고 촬영 안내는 그 아래다
    const startBtn = page.indexOf('data-testid="start-study"');
    const guide = page.indexOf('data-testid="home-study-guide"');
    expect(guide).toBeGreaterThan(startBtn);
  });
});
