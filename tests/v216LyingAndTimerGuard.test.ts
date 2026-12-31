import { afterEach, describe, expect, it, vi } from 'vitest';
// @ts-expect-error -- @types/node 미설치(번들 의존성 없음). 테스트 런타임(vitest/node)에는 Node 내장 모듈이 있다
import { readFileSync } from 'node:fs';
import {
  ATTENTION_CONFIRM_SAMPLES,
  LYING_THRESHOLDS,
  ROLL_EYE_LANDMARKS,
  createAttentionEngine,
  estimateRollDeg,
  isLyingPose,
  stepAttentionEngine,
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
import {
  MOTION_THRESHOLDS,
  PHONE_TILT_THRESHOLDS,
  createMotionGuard,
  createPhoneTiltGuard,
  evaluatePhoneTilt,
  stepMotionGuard,
  stepPhoneTiltGuard,
  toMotionReading,
  type MotionGuardState,
} from '../src/lib/deviceSensors';
import {
  MAX_TICK_DELTA_MS,
  STALE_TIMER_RESUME_GAP_MS,
  getFocusElapsedMs,
  getSegmentElapsedMs,
  recoverStaleTimerOnLoad,
  startTimer,
  tickTimer,
  getAppState,
  cancelTimer,
} from '../src/data/mockStore';
import type { TimerState } from '../src/types/v18';

const read = (path: string): string => readFileSync(path, 'utf8');
const STORAGE_KEY = 'study-allowance-v1.8-mock-v2';

// ---------------------------------------------------------------------------
// 헬퍼
// ---------------------------------------------------------------------------
const NORMAL = { lectureMode: false };
const LECTURE = { lectureMode: true };

const pose = (yaw: number, pitch: number): Pose => ({ yaw, pitch });
const gaze = (vertical: number, blinkLeft = 0, blinkRight = 0): EyeGaze => ({
  vertical,
  horizontal: 0,
  blinkLeft,
  blinkRight,
});
/** 책·노트를 내려다보는 정상 자세 */
const readingPose = pose(0.05, 0.25);
const readingGaze = gaze(-0.35);

/** 눈 중심선을 rollDeg 만큼 기울인 468 랜드마크를 만든다 */
function landmarksWithRoll(rollDeg: number): FaceLandmark[] {
  const lm: FaceLandmark[] = Array.from({ length: 468 }, () => ({ x: 0.5, y: 0.5, z: 0 }));
  const rad = (rollDeg * Math.PI) / 180;
  const centerX = 0.5;
  const centerY = 0.5;
  const half = 0.12;
  // 왼눈 중심 = (-half, 0), 오른눈 중심 = (+half, 0) 을 roll 만큼 회전
  const leftX = centerX - half * Math.cos(rad);
  const leftY = centerY - half * Math.sin(rad);
  const rightX = centerX + half * Math.cos(rad);
  const rightY = centerY + half * Math.sin(rad);
  for (const id of ROLL_EYE_LANDMARKS.left) lm[id] = { x: leftX, y: leftY, z: 0 };
  for (const id of ROLL_EYE_LANDMARKS.right) lm[id] = { x: rightX, y: rightY, z: 0 };
  return lm;
}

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

function runEngine(
  frames: Array<{ pose: Pose | null; gaze: EyeGaze | null; rollDeg?: number | null }>,
  options = NORMAL,
) {
  let state: AttentionEngineState = createAttentionEngine();
  const history: (string | null)[] = [];
  for (const f of frames) {
    state = stepAttentionEngine(state, f, options);
    history.push(state.stabilizer.current);
  }
  return { state, history };
}

// ---------------------------------------------------------------------------
// A. 누운 자세(침대) 즉시 일시정지 — roll 계산 + 눕기 판정
// ---------------------------------------------------------------------------
describe('v2.0.16 roll(고개 좌우 기울기) 계산', () => {
  it('0° 똑바로 세운 얼굴은 0°, ±35° 옆으로 누운 얼굴은 ±35°, 90° 완전 누움은 90°', () => {
    expect(estimateRollDeg(landmarksWithRoll(0))).toBeCloseTo(0, 4);
    expect(estimateRollDeg(landmarksWithRoll(35))).toBeCloseTo(35, 3);
    expect(estimateRollDeg(landmarksWithRoll(-35))).toBeCloseTo(-35, 3);
    expect(estimateRollDeg(landmarksWithRoll(90))).toBeCloseTo(90, 3);
    expect(estimateRollDeg(landmarksWithRoll(-90))).toBeCloseTo(-90, 3);
  });

  it('미러링(부호 반전)과 무관하게 절대값으로 판정한다 — -35° 도 누움', () => {
    expect(Math.abs(estimateRollDeg(landmarksWithRoll(-35)))).toBeGreaterThanOrEqual(LYING_THRESHOLDS.enterRollDeg);
    expect(Math.abs(estimateRollDeg(landmarksWithRoll(35)))).toBeGreaterThanOrEqual(LYING_THRESHOLDS.enterRollDeg);
  });

  it('눈 랜드마크가 없으면 볼(234·454) 선으로 폴백하고, 그것도 없으면 0°', () => {
    const lm: FaceLandmark[] = Array.from({ length: 468 }, () => ({ x: 0.5, y: 0.5 }));
    lm[234] = { x: 0.4, y: 0.5 };
    lm[454] = { x: 0.6, y: 0.5 };
    expect(estimateRollDeg(lm)).toBeCloseTo(0, 4);
    expect(estimateRollDeg([])).toBe(0);
  });

  it('임계값 상수: 진입 28°, 재개 20°, 확정 2표본', () => {
    expect(LYING_THRESHOLDS.enterRollDeg).toBe(28);
    expect(LYING_THRESHOLDS.resumeRollDeg).toBe(20);
    expect(ATTENTION_CONFIRM_SAMPLES.lying).toBe(2);
  });
});

describe('v2.0.16 누운 자세 차단 — 일반·PC 인강 모드 모두, 2표본 지속 → 누워 있음 · 일시정지', () => {
  it('|rollDeg| >= 28° 가 연속 2표본 지속되면 lying (일반 모드)', () => {
    const { history } = runEngine([
      { pose: readingPose, gaze: readingGaze, rollDeg: 0 },
      { pose: readingPose, gaze: readingGaze, rollDeg: 0 },
      { pose: readingPose, gaze: readingGaze, rollDeg: 0 },
      // 1표본만 기울어짐 → 아직 focused 유지
      { pose: readingPose, gaze: readingGaze, rollDeg: 35 },
      // 2표본 연속 → lying
      { pose: readingPose, gaze: readingGaze, rollDeg: 35 },
    ]);
    expect(history).toEqual([null, null, 'focused', 'focused', 'lying']);
  });

  it('PC 인강 모드에서도 |rollDeg| >= 28° 2표본이면 lying 으로 정지한다', () => {
    const { history } = runEngine(
      [
        { pose: readingPose, gaze: readingGaze, rollDeg: 0 },
        { pose: readingPose, gaze: readingGaze, rollDeg: 0 },
        { pose: readingPose, gaze: readingGaze, rollDeg: 0 },
        { pose: readingPose, gaze: readingGaze, rollDeg: -40 },
        { pose: readingPose, gaze: readingGaze, rollDeg: -40 },
      ],
      LECTURE,
    );
    expect(history).toEqual([null, null, 'focused', 'focused', 'lying']);
    expect(history[history.length - 1]).toBe('lying');
  });

  it('|rollDeg| = 12° (정상 앉음·45° 측면 촬영 시뮬)은 통과해 focused 로 확정된다', () => {
    const { history } = runEngine([
      { pose: readingPose, gaze: readingGaze, rollDeg: 12 },
      { pose: readingPose, gaze: readingGaze, rollDeg: 12 },
      { pose: readingPose, gaze: readingGaze, rollDeg: 12 },
    ]);
    expect(history).toEqual([null, null, 'focused']);
    expect(isLyingPose(readingPose, 12)).toBe(false);
  });

  it('고개를 크게 뒤로 젖힌 자세(극단적 음수 pitch <= -0.14)도 lying 으로 본다', () => {
    expect(isLyingPose(pose(0, -0.14), 0)).toBe(true);
    expect(isLyingPose(pose(0, -0.05), 0)).toBe(false);
    const { history } = runEngine([
      { pose: readingPose, gaze: readingGaze, rollDeg: 0 },
      { pose: readingPose, gaze: readingGaze, rollDeg: 0 },
      { pose: readingPose, gaze: readingGaze, rollDeg: 0 },
      { pose: pose(0.05, -0.2), gaze: readingGaze, rollDeg: 0 },
      { pose: pose(0.05, -0.2), gaze: readingGaze, rollDeg: 0 },
    ]);
    expect(history[history.length - 1]).toBe('lying');
  });

  it('재개 보수화: lying 뒤에는 |rollDeg| < 20° + 기존 집중 조건이 연속 3표본 유지돼야 focused', () => {
    const frames = [
      { pose: readingPose, gaze: readingGaze, rollDeg: 0 },
      { pose: readingPose, gaze: readingGaze, rollDeg: 0 },
      { pose: readingPose, gaze: readingGaze, rollDeg: 0 },
      { pose: readingPose, gaze: readingGaze, rollDeg: 35 },
      { pose: readingPose, gaze: readingGaze, rollDeg: 35 }, // lying 확정
      { pose: readingPose, gaze: readingGaze, rollDeg: 10 }, // 1표본
      { pose: readingPose, gaze: readingGaze, rollDeg: 10 }, // 2표본 → 아직 lying
    ];
    const partial = runEngine(frames);
    expect(partial.history.slice(4)).toEqual(['lying', 'lying', 'lying']);
    const full = runEngine([...frames, { pose: readingPose, gaze: readingGaze, rollDeg: 10 }]);
    expect(full.history.slice(4)).toEqual(['lying', 'lying', 'lying', 'focused']);
  });

  it('히스테리시스: lying 상태에서는 20°~27°(예: 25°)가 계속되면 계속 lying 을 유지한다', () => {
    expect(isLyingPose(readingPose, 25, true)).toBe(true);
    expect(isLyingPose(readingPose, 25, false)).toBe(false);
    const { history } = runEngine([
      { pose: readingPose, gaze: readingGaze, rollDeg: 0 },
      { pose: readingPose, gaze: readingGaze, rollDeg: 0 },
      { pose: readingPose, gaze: readingGaze, rollDeg: 0 },
      { pose: readingPose, gaze: readingGaze, rollDeg: 35 },
      { pose: readingPose, gaze: readingGaze, rollDeg: 35 },
      { pose: readingPose, gaze: readingGaze, rollDeg: 25 },
      { pose: readingPose, gaze: readingGaze, rollDeg: 25 },
      { pose: readingPose, gaze: readingGaze, rollDeg: 25 },
    ]);
    expect(history.slice(4)).toEqual(['lying', 'lying', 'lying', 'lying']);
  });

  it('gate: verdictStatus lying → `누워 있음 · 일시정지`, studying false, elapsedSec 증가 0', () => {
    expect(STUDY_GATE_LABELS.lying).toBe('누워 있음 · 일시정지');
    const lyingGate = evaluateStudyGate(baseGate({ verdictStatus: 'lying' }));
    expect(lyingGate).toMatchObject({
      status: 'lying',
      label: '누워 있음 · 일시정지',
      studying: false,
      tone: 'warn',
      canAutoJudge: true,
    });
    expect(shouldAccumulateStudy(lyingGate)).toBe(false);
    const t = stepStudyTimer(createIdleStudyTimer(), { gate: lyingGate, deltaSec: 30 });
    expect(t.elapsedSec).toBe(0);
    expect(t.isRunning).toBe(false);
  });

  it('우선순위: 자리 비움 > 누워 있음 (얼굴 없음이면 away)', () => {
    const away = evaluateStudyGate(baseGate({ faceState: 'none', verdictStatus: null }));
    expect(away.status).toBe('away');
    const lying = evaluateStudyGate(baseGate({ verdictStatus: 'lying' }));
    expect(lying.status).toBe('lying');
  });

  it('StudyFocusCamera 는 estimateRollDeg → stepAttentionEngine(rollDeg) → lying verdict 로 연결한다', () => {
    const cam = read('src/components/StudyFocusCamera.tsx');
    expect(cam).toContain('estimateRollDeg');
    expect(cam).toContain('rollDeg');
    expect(cam).toContain("setVerdictStatus('lying')");
    const session = read('src/components/StudySessionView.tsx');
    expect(session).toContain("case 'lying'");
  });
});

// ---------------------------------------------------------------------------
// B. 폰 거치 각도(DeviceOrientationEvent) · 폰 움직임(DeviceMotionEvent)
// ---------------------------------------------------------------------------
describe('v2.0.16 폰 거치 각도 판정 — beta/gamma', () => {
  it('정상 거치(beta=70, gamma=2)와 가로 거치(beta=10, gamma=75)는 통과(ok)', () => {
    expect(evaluatePhoneTilt(70, 2)).toBe('ok');
    expect(evaluatePhoneTilt(10, 75)).toBe('ok');
    expect(evaluatePhoneTilt(90, 0)).toBe('ok');
  });

  it('바닥에 눕힘(beta=5, gamma=3) · 천장 위 뒤집어 듦(beta=165, gamma=0) · beta=-40 은 bad', () => {
    expect(evaluatePhoneTilt(5, 3)).toBe('bad');
    expect(evaluatePhoneTilt(165, 0)).toBe('bad');
    expect(evaluatePhoneTilt(-40, 0)).toBe('bad');
    expect(evaluatePhoneTilt(0, 0)).toBe('bad');
  });

  it('센서 값이 없으면(null) null — 차단하지 않는 안전 폴백', () => {
    expect(evaluatePhoneTilt(null, null)).toBeNull();
    expect(evaluatePhoneTilt(undefined, 0)).toBeNull();
    expect(evaluatePhoneTilt(Number.NaN, 0)).toBeNull();
  });

  it("'거치해야만 시작': pending 상태에서는 정상 각도 2표본이 쌓여야 ok 로 확정된다", () => {
    let s = createPhoneTiltGuard();
    expect(s.status).toBe('pending');
    s = stepPhoneTiltGuard(s, 70, 2);
    expect(s.status).toBe('pending');
    s = stepPhoneTiltGuard(s, 70, 2);
    expect(s.status).toBe('ok');
    // 값이 끊기면 다시 pending(폴백)
    expect(stepPhoneTiltGuard(s, null, null).status).toBe('pending');
  });

  it('bad 확정은 연속 2표본, 정상 복귀는 연속 3표본(재개 보수화)', () => {
    let s = createPhoneTiltGuard();
    s = stepPhoneTiltGuard(s, 70, 2);
    s = stepPhoneTiltGuard(s, 70, 2);
    expect(s.status).toBe('ok');
    s = stepPhoneTiltGuard(s, 5, 3);
    expect(s.status).toBe('ok'); // 1표본은 아직 유지
    s = stepPhoneTiltGuard(s, 5, 3);
    expect(s.status).toBe('bad');
    // 2표본 정상은 아직 bad 유지, 3표본째 ok
    s = stepPhoneTiltGuard(s, 70, 2);
    s = stepPhoneTiltGuard(s, 70, 2);
    expect(s.status).toBe('bad');
    s = stepPhoneTiltGuard(s, 70, 2);
    expect(s.status).toBe('ok');
  });

  it('히스테리시스: bad 상태에서는 25~29°가 계속되면 계속 bad 를 유지한다', () => {
    expect(evaluatePhoneTilt(27, 0, true)).toBe('bad');
    expect(evaluatePhoneTilt(27, 0, false)).toBe('ok');
    expect(evaluatePhoneTilt(70, 0, true)).toBe('ok');
  });
});

describe('v2.0.16 폰 움직임 판정 — DeviceMotionEvent 가속도 진폭', () => {
  it('정지 책상 미세 진동(중력 포함 delta ~ 0.1, 선형 0.1) 은 통과(움직임 아님)', () => {
    let s: MotionGuardState = createMotionGuard();
    // 중력 포함: z 가 9.8 ± 0.1 로 흔들림
    let t = 0;
    for (let i = 0; i < 20; i += 1) {
      t += 16;
      const z = 9.8 + (i % 2 === 0 ? 0.1 : -0.1);
      s = stepMotionGuard(s, t, { mode: 'gravity', vector: { x: 0, y: 0, z } });
      expect(s.moving).toBe(false);
    }
    // 선형 가속도: 0.1 정도
    let l = createMotionGuard();
    for (let i = 0; i < 20; i += 1) {
      l = stepMotionGuard(l, i * 16, { mode: 'linear', vector: { x: 0.1, y: 0, z: 0 } });
      expect(l.moving).toBe(false);
    }
  });

  it('손에 들고 흔듦(진폭 >= 1.2 가 연속 2표본) → moving, 이후 1.5초 이상 조용해야 재개', () => {
    let s = createMotionGuard();
    s = stepMotionGuard(s, 0, { mode: 'linear', vector: { x: 1.5, y: 0, z: 0 } });
    expect(s.moving).toBe(false); // 1표본
    s = stepMotionGuard(s, 16, { mode: 'linear', vector: { x: 1.5, y: 0, z: 0 } });
    expect(s.moving).toBe(true);
    // 조용하지만 1.5초가 지나기 전에는 계속 moving
    let t = 32;
    for (let i = 0; i < 5; i += 1) {
      s = stepMotionGuard(s, t, { mode: 'linear', vector: { x: 0.1, y: 0, z: 0 } });
      t += 100;
    }
    expect(s.moving).toBe(true);
    // 1.5초 이상 조용 (연속 3표본 + calmMs)
    s = stepMotionGuard(s, t + 1500, { mode: 'linear', vector: { x: 0.1, y: 0, z: 0 } });
    s = stepMotionGuard(s, t + 1600, { mode: 'linear', vector: { x: 0.1, y: 0, z: 0 } });
    s = stepMotionGuard(s, t + 1700, { mode: 'linear', vector: { x: 0.1, y: 0, z: 0 } });
    expect(s.moving).toBe(false);
  });

  it('중력 포함 가속도(고역 통과 변화량)로도 흔들림을 잡는다 — delta >= 1.2 두 번', () => {
    let s = createMotionGuard();
    s = stepMotionGuard(s, 0, { mode: 'gravity', vector: { x: 0, y: 9.8, z: 0 } });
    expect(s.moving).toBe(false);
    s = stepMotionGuard(s, 16, { mode: 'gravity', vector: { x: 0, y: 11.2, z: 0 } }); // delta 1.4
    expect(s.moving).toBe(false);
    s = stepMotionGuard(s, 32, { mode: 'gravity', vector: { x: 0, y: 12.6, z: 0 } }); // delta 1.4 → 2표본
    expect(s.moving).toBe(true);
  });

  it('toMotionReading: 실값 선형 가속도 우선, 없으면 중력 포함, 둘 다 없으면 null', () => {
    expect(toMotionReading({ acceleration: { x: 0.5, y: 0, z: 0 }, accelerationIncludingGravity: { x: 0, y: 9.8, z: 0 } })).toEqual({
      mode: 'linear',
      vector: { x: 0.5, y: 0, z: 0 },
    });
    expect(toMotionReading({ acceleration: { x: 0, y: 0, z: 0 }, accelerationIncludingGravity: { x: 0, y: 9.8, z: 0 } })).toEqual({
      mode: 'gravity',
      vector: { x: 0, y: 9.8, z: 0 },
    });
    expect(toMotionReading({ acceleration: null, accelerationIncludingGravity: null })).toBeNull();
    expect(toMotionReading(null)).toBeNull();
  });

  it('임계값: 진입 1.2 m/s² · 연속 2표본, 조용함 0.6 · 1.5초', () => {
    expect(MOTION_THRESHOLDS.enterAmplitude).toBe(1.2);
    expect(MOTION_THRESHOLDS.enterSamples).toBe(2);
    expect(MOTION_THRESHOLDS.calmAmplitude).toBe(0.6);
    expect(MOTION_THRESHOLDS.calmMs).toBe(1500);
    expect(PHONE_TILT_THRESHOLDS.minTiltDeg).toBe(25);
    expect(PHONE_TILT_THRESHOLDS.maxTiltDeg).toBe(145);
  });
});

describe('v2.0.16 게이트 — 거치해야만 시작 · 폰 각도/움직임 우선순위 · 안전 폴백', () => {
  it('라벨 문구가 정확하다', () => {
    expect(STUDY_GATE_LABELS.phoneTilt).toBe('거치해 주세요 · 일시정지');
    expect(STUDY_GATE_LABELS.phoneMotion).toBe('폰 움직임 · 일시정지');
  });

  it('센서 이벤트가 오는데 아직 정상 거치 확인 전(pending)이거나 bad 면 타이머가 0초에서 출발하지 않는다', () => {
    for (const phonePosture of ['pending', 'bad'] as const) {
      const gate = evaluateStudyGate(baseGate({ phonePosture }));
      expect(gate).toMatchObject({
        status: 'phone-tilt',
        label: '거치해 주세요 · 일시정지',
        studying: false,
        tone: 'warn',
      });
      expect(shouldAccumulateStudy(gate)).toBe(false);
      const t = stepStudyTimer(createIdleStudyTimer(), { gate, deltaSec: 5 });
      expect(t.elapsedSec).toBe(0);
      expect(t.isRunning).toBe(false);
    }
  });

  it('정상 거치 확인(ok) + 정지 상태면 focused 로 흐른다', () => {
    const gate = evaluateStudyGate(baseGate({ phonePosture: 'ok', phoneMoving: false }));
    expect(gate).toMatchObject({ status: 'focused', studying: true });
    const t = stepStudyTimer(createIdleStudyTimer(), { gate, deltaSec: 5 });
    expect(t.elapsedSec).toBe(5);
  });

  it('손에 들고 흔들리면(phoneMoving) → `폰 움직임 · 일시정지` studying false', () => {
    const gate = evaluateStudyGate(baseGate({ phonePosture: 'ok', phoneMoving: true }));
    expect(gate).toMatchObject({
      status: 'phone-motion',
      label: '폰 움직임 · 일시정지',
      studying: false,
      tone: 'warn',
    });
    expect(shouldAccumulateStudy(gate)).toBe(false);
  });

  it('안전 폴백: 센서 미지원(null/undefined)이면 기존 카메라 판정만으로 focused 가 흐른다', () => {
    const gateNull = evaluateStudyGate(baseGate({ phonePosture: null, phoneMoving: false }));
    expect(gateNull).toMatchObject({ status: 'focused', studying: true });
    const gateUndef = evaluateStudyGate(baseGate());
    expect(gateUndef).toMatchObject({ status: 'focused', studying: true });
  });

  it('우선순위: 자리 비움 > 누워 있음 > 눈 감음 > 폰 보는 중 > 폰 각도 이상 > 폰 움직임', () => {
    const lyingAndBad = evaluateStudyGate(baseGate({ verdictStatus: 'lying', phonePosture: 'bad', phoneMoving: true }));
    expect(lyingAndBad.status).toBe('lying');
    const eyesAndBad = evaluateStudyGate(baseGate({ verdictStatus: 'eyes_closed', phonePosture: 'bad' }));
    expect(eyesAndBad.status).toBe('eyes-closed');
    const phoneAndBad = evaluateStudyGate(baseGate({ verdictStatus: 'phone', phonePosture: 'bad' }));
    expect(phoneAndBad.status).toBe('phone');
    const badAndMoving = evaluateStudyGate(baseGate({ phonePosture: 'bad', phoneMoving: true }));
    expect(badAndMoving.status).toBe('phone-tilt');
    const onlyMoving = evaluateStudyGate(baseGate({ phonePosture: 'ok', phoneMoving: true }));
    expect(onlyMoving.status).toBe('phone-motion');
  });

  it('세션 화면에 새 상태 안내 문구가 있고, 공부 시작 핸들러가 iOS 센서 권한을 요청한다', () => {
    const session = read('src/components/StudySessionView.tsx');
    expect(session).toContain("case 'phone-tilt'");
    expect(session).toContain("case 'phone-motion'");
    const study = read('src/pages/ChildStudyPage.tsx');
    expect(study).toContain('requestDeviceSensorPermissions()');
    const hook = read('src/lib/useDevicePosture.ts');
    expect(hook).toContain("addEventListener('deviceorientation'");
    expect(hook).toContain("addEventListener('devicemotion'");
    expect(hook).toContain('requestPermission');
    const cam = read('src/components/StudyFocusCamera.tsx');
    expect(cam).toContain('useDevicePosture');
    expect(cam).toContain('phonePosture');
    expect(cam).toContain('phoneMoving');
  });
});

// ---------------------------------------------------------------------------
// C. 앱/탭 닫힘·백그라운드 시간 합산 버그 수정
// ---------------------------------------------------------------------------
interface MemStorage {
  data: Record<string, string>;
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem: (key: string) => void;
  clear: () => void;
  key: (index: number) => string | null;
  readonly length: number;
}

function makeStorage(initial: Record<string, string> = {}): MemStorage {
  const data: Record<string, string> = { ...initial };
  return {
    data,
    getItem: (key: string) => (key in data ? data[key] : null),
    setItem: (key: string, value: string) => {
      data[key] = String(value);
    },
    removeItem: (key: string) => {
      delete data[key];
    },
    clear: () => {
      for (const k of Object.keys(data)) delete data[k];
    },
    key: (index: number) => Object.keys(data)[index] ?? null,
    get length() {
      return Object.keys(data).length;
    },
  };
}

type StoreModule = typeof import('../src/data/mockStore');

async function loadFresh(storage: MemStorage, now?: number): Promise<StoreModule> {
  vi.resetModules();
  vi.stubGlobal('localStorage', storage);
  const spy = now != null ? vi.spyOn(Date, 'now').mockReturnValue(now) : null;
  try {
    return await import('../src/data/mockStore');
  } finally {
    spy?.mockRestore();
  }
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
  vi.restoreAllMocks();
});

describe('v2.0.16 타이머 방치(닫힘) 시간 합산 버그 차단', () => {
  const HOUR = 3600 * 1000;
  const NOW = 1_800_000_000_000;

  it('상수: tick 최대 delta 10초 · 방치 판정 5초', () => {
    expect(MAX_TICK_DELTA_MS).toBe(10_000);
    expect(STALE_TIMER_RESUME_GAP_MS).toBe(5_000);
  });

  it('recoverStaleTimerOnLoad: running + 32시간 전 last_tick_at → running false · paused_at=now · 경과 증가 0', () => {
    const timer: TimerState = {
      mode: 'free',
      phase: 'focus',
      running: true,
      session_started_at: NOW - 32 * HOUR,
      last_tick_at: NOW - 32 * HOUR,
      paused_at: null,
      segment_elapsed_ms: 60_000,
      focus_accum_ms: 120_000,
      paused_ms: 0,
      cycle: 1,
      planned_focus_sec: null,
      planned_break_sec: null,
      lecture_mode: false,
      screen_share_enabled: false,
    };
    const recovered = recoverStaleTimerOnLoad(timer, NOW)!;
    expect(recovered.running).toBe(false);
    expect(recovered.paused_at).toBe(NOW);
    expect(recovered.last_tick_at).toBe(NOW);
    expect(recovered.segment_elapsed_ms).toBe(60_000);
    expect(recovered.focus_accum_ms).toBe(120_000);
    expect(getFocusElapsedMs(recovered, NOW)).toBe(180_000);
    // 5초 이내(빠른 새로고침)면 건드리지 않는다
    const fresh = { ...timer, last_tick_at: NOW - 3000 };
    expect(recoverStaleTimerOnLoad(fresh, NOW)).toBe(fresh);
    expect(recoverStaleTimerOnLoad(null, NOW)).toBeNull();
  });

  it('저장 state 로드: running + 32시간 전 last_tick_at → 집중 시간 증가 0 + running false(일시정지)로 복구', async () => {
    const seedMod = await loadFresh(makeStorage(), NOW);
    const seed = seedMod.getAppState();
    const staleTimer: TimerState = {
      mode: 'free',
      phase: 'focus',
      running: true,
      session_started_at: NOW - 32 * HOUR,
      last_tick_at: NOW - 32 * HOUR,
      paused_at: null,
      segment_elapsed_ms: 60_000,
      focus_accum_ms: 120_000,
      paused_ms: 0,
      cycle: 1,
      planned_focus_sec: null,
      planned_break_sec: null,
      lecture_mode: false,
      screen_share_enabled: false,
    };
    const state = { ...seed, timer: staleTimer };
    const storage = makeStorage({ [STORAGE_KEY]: JSON.stringify(state) });

    const mod = await loadFresh(storage, NOW);
    const loaded = mod.getAppState();
    expect(loaded.timer).not.toBeNull();
    expect(loaded.timer!.running).toBe(false);
    expect(loaded.timer!.paused_at).toBe(NOW);
    expect(loaded.timer!.last_tick_at).toBe(NOW);
    // 32시간(115,200,000ms)이 아니라 기존 값 그대로 — 경과 증가 0
    expect(mod.getFocusElapsedMs(loaded.timer!, NOW)).toBe(180_000);
    expect(mod.getFocusElapsedMs(loaded.timer!, NOW + 32 * HOUR)).toBe(180_000);
    // 복구된 일시정지 상태가 저장값에도 반영된다
    const stored = JSON.parse(storage.data[STORAGE_KEY]) as { timer: TimerState };
    expect(stored.timer.running).toBe(false);
    expect(stored.timer.paused_at).toBe(NOW);
    expect(stored.timer.segment_elapsed_ms).toBe(60_000);
  });

  it('getSegmentElapsedMs: running 중 거대한 delta(1시간 점프)는 10초로 안전 캡핑', () => {
    const t: TimerState = {
      mode: 'free',
      phase: 'focus',
      running: true,
      session_started_at: 0,
      last_tick_at: 0,
      paused_at: null,
      segment_elapsed_ms: 5_000,
      focus_accum_ms: 0,
      paused_ms: 0,
      cycle: 1,
      planned_focus_sec: null,
      planned_break_sec: null,
      lecture_mode: false,
      screen_share_enabled: false,
    };
    expect(getSegmentElapsedMs(t, HOUR)).toBe(5_000 + MAX_TICK_DELTA_MS);
    expect(getSegmentElapsedMs({ ...t, running: false }, HOUR)).toBe(5_000);
  });

  it('tickTimer: 1시간 점프 delta 는 10초만 더한다 (32시간 방치해도 10초가 상한)', () => {
    cancelTimer();
    startTimer({ mode: 'free', lectureMode: false, screenShare: false }, NOW);
    expect(getAppState().timer!.running).toBe(true);
    tickTimer(NOW + HOUR);
    const t = getAppState().timer!;
    expect(t.segment_elapsed_ms).toBe(MAX_TICK_DELTA_MS);
    expect(t.last_tick_at).toBe(NOW + HOUR);
    // 다시 정상 500ms 틱이면 그만큼만 늘어난다
    tickTimer(NOW + HOUR + 500);
    expect(getAppState().timer!.segment_elapsed_ms).toBe(MAX_TICK_DELTA_MS + 500);
    cancelTimer();
  });

  it('탭이 hidden 으로 넘어가면 즉시 일시정지하고, 다시 보이기 전까지 자동 재개하지 않는다', () => {
    const session = read('src/components/StudySessionView.tsx');
    expect(session).toContain("document.addEventListener('visibilitychange'");
    expect(session).toContain("window.addEventListener('pagehide'");
    expect(session).toContain('pauseOnLeave');
    expect(session).toContain('pauseTimer(Date.now())');
    expect(session).toContain('pageHidden');
    // 숨겨질 때 카메라 판정 엔진도 초기화해 돌아왔을 때 이전 '집중'으로 바로 재개되지 않는다
    const cam = read('src/components/StudyFocusCamera.tsx');
    expect(cam).toContain('createAttentionEngine()');
    expect(cam).toContain("document.visibilityState === 'hidden'");
  });

  it('mockStore: tickTimer·getSegmentElapsedMs·로드 복구가 모두 MAX_TICK_DELTA_MS 안전장치를 쓴다', () => {
    const store = read('src/data/mockStore.ts');
    expect(store).toContain('const delta = Math.min(MAX_TICK_DELTA_MS, rawDelta);');
    expect(store).toContain('Math.min(MAX_TICK_DELTA_MS, Math.max(0, rawDelta))');
    expect(store).toContain('recoverStaleTimerOnLoad(parsed.timer, Date.now())');
  });
});
