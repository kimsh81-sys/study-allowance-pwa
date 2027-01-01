import { afterEach, describe, expect, it, vi } from 'vitest';
// @ts-expect-error -- @types/node 미설치(번들 의존성 없음). 테스트 런타임(vitest/node)에는 Node 내장 모듈이 있다
import { existsSync, readFileSync, statSync } from 'node:fs';
import {
  CALIBRATION_AUDIO_TIMING,
  CALIBRATION_COPY,
  CALIBRATION_FALLBACK_TIMING,
  CAMERA_DEVICE_OPTIONS,
  CAMERA_DEVICE_QUESTION,
  buildCalibrationProfile,
  calibrationCueAt,
  computeMedian,
  getCalibrationProfile,
  getCalibrationProfiles,
  getSelectedCameraDevice,
  isCalibrationSampling,
  resetCameraDeviceCacheForTests,
  setCalibrationProfile,
  setSelectedCameraDevice,
} from '../src/lib/cameraDevice';
import {
  DEVICE_ATTENTION_PROFILES,
  createAttentionEngine,
  judgeStudyAttention,
  stepAttentionEngine,
  type EyeGaze,
  type Pose,
} from '../src/lib/focusPose';
import {
  KNEE_ONLY_DOWN_RATIO,
  KNEE_ONLY_WEBCAM_DOWN_RATIO,
  POSE_LANDMARK,
  SQUAT_DOWN_ANGLE,
  SQUAT_WEBCAM_DOWN_ANGLE,
  SQUAT_WEBCAM_STANDING_ANGLE,
  SQUAT_STANDING_ANGLE,
  createSquatPoseState,
  evaluateSquatFrame,
  type PoseLandmark,
} from '../src/lib/squatPose';
import {
  SNAPSHOT_JPEG_QUALITY,
  SNAPSHOT_MAX_EDGE_PX,
  SNAPSHOT_RESERVOIR_K,
  addSnapshotCandidate,
  createSnapshotReservoir,
  reservoirInclusionProbability,
  snapshotExpiresAt,
  snapshotSlots,
} from '../src/lib/snapshotReservoir';
import { APP_VERSION } from '../src/lib/version';

const read = (path: string): string => readFileSync(path, 'utf8');

function makeStorage(initial: Record<string, string> = {}) {
  const data: Record<string, string> = { ...initial };
  return {
    data,
    getItem: (k: string) => (k in data ? data[k] : null),
    setItem: (k: string, v: string) => {
      data[k] = String(v);
    },
    removeItem: (k: string) => {
      delete data[k];
    },
    clear: () => {
      for (const k of Object.keys(data)) delete data[k];
    },
    key: (i: number) => Object.keys(data)[i] ?? null,
    get length() {
      return Object.keys(data).length;
    },
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
  resetCameraDeviceCacheForTests();
});

const gaze = (vertical: number, blink = 0): EyeGaze => ({
  vertical,
  horizontal: 0,
  blinkLeft: blink,
  blinkRight: blink,
});
const pose = (yaw: number, pitch: number): Pose => ({ yaw, pitch });

describe('v2.0.24 기기 선택 — 뭘로 판정하나요? 3선택 · 공부↔스쿼트 공유', () => {
  it('질문과 선택지 문구가 승인 사양 그대로다', () => {
    expect(CAMERA_DEVICE_QUESTION).toBe('뭘로 판정하나요?');
    expect(CAMERA_DEVICE_OPTIONS.map((o) => o.kind)).toEqual(['phone_tablet', 'webcam', 'laptop']);
    expect(CAMERA_DEVICE_OPTIONS.map((o) => o.label)).toEqual(['1. 폰, 태블릿', '2. 웹캠', '3. 노트북']);
    expect(CAMERA_DEVICE_OPTIONS.map((o) => o.shortLabel)).toEqual(['폰, 태블릿', '웹캠', '노트북']);
  });

  it('선택값은 localStorage 에 저장되고 캐시를 비워도 그대로 복원된다 (공부·스쿼트 공용)', () => {
    const storage = makeStorage();
    vi.stubGlobal('localStorage', storage);
    resetCameraDeviceCacheForTests();
    expect(getSelectedCameraDevice()).toBeNull();
    setSelectedCameraDevice('webcam');
    expect(getSelectedCameraDevice()).toBe('webcam');
    resetCameraDeviceCacheForTests();
    expect(getSelectedCameraDevice()).toBe('webcam');
    setSelectedCameraDevice('laptop');
    expect(getSelectedCameraDevice()).toBe('laptop');
  });

  it('홈은 기기 미선택이면 선택 카드를 먼저 보여 주고, 세션 카메라에는 자세 조정 버튼이 상시 있다', () => {
    const study = read('src/pages/ChildStudyPage.tsx');
    expect(study).toContain('CAMERA_DEVICE_QUESTION');
    expect(study).toContain('CAMERA_DEVICE_OPTIONS');
    expect(study).toContain('if (!selectedCameraDevice)');
    expect(study).toContain('setSelectedCameraDevice(kind)');
    const cam = read('src/components/StudyFocusCamera.tsx');
    expect(cam).toContain('data-testid="posture-adjust-button"');
    expect(cam).toContain('자세 조정');
    expect(cam).toContain('data-testid="camera-device-current"');
    expect(cam).toContain('useCameraDevice');
    // 공부 화면과 스쿼트 화면 모두 같은 기기 스토어를 쓴다
    expect(read('src/lib/useSquatPoseCamera.ts')).toContain('useCameraDevice');
    expect(read('src/components/SquatPosturePanel.tsx')).toContain('setSelectedCameraDevice');
  });

  it('스쿼트 패널 기기 배지는 탭하면 바뀌고, 공부 화면과 같은 선택을 쓴다', () => {
    const panel = read('src/components/SquatPosturePanel.tsx');
    expect(panel).toContain("t('device-badge')");
    expect(panel).toContain('CameraDevicePicker');
    expect(panel).toContain('cameraDeviceLabel(deviceKind)');
  });
});

describe('v2.0.24 기기별 2초 캘리브레이션 — 분리 저장 · 중앙값 · 오디오 실측/폴백', () => {
  it('기기별 기준점은 서로 덮어쓰지 않고 따로 저장된다', () => {
    const storage = makeStorage();
    vi.stubGlobal('localStorage', storage);
    resetCameraDeviceCacheForTests();
    setCalibrationProfile('phone_tablet', { yaw: 0.02, pitch: 0.18, eyeGazeVertical: -0.2, calibratedAt: 1 });
    setCalibrationProfile('webcam', { yaw: -0.25, pitch: 0.08, calibratedAt: 2 });
    setCalibrationProfile('laptop', { yaw: 0.1, pitch: 0.1, calibratedAt: 3 });
    expect(getCalibrationProfile('phone_tablet')?.yaw).toBe(0.02);
    expect(getCalibrationProfile('webcam')?.pitch).toBe(0.08);
    expect(getCalibrationProfile('laptop')?.calibratedAt).toBe(3);
    resetCameraDeviceCacheForTests();
    const p = getCalibrationProfiles();
    expect(p.phone_tablet?.pitch).toBe(0.18);
    expect(p.webcam?.yaw).toBe(-0.25);
    expect(p.laptop?.yaw).toBe(0.1);
  });

  it('computeMedian: 홀수는 가운데 값, 짝수는 가운데 두 값 평균, 비유한수는 무시', () => {
    expect(computeMedian([0.4, 0.1, 0.3, 0.2, 0.5])).toBe(0.3);
    expect(computeMedian([0.4, 0.1, 0.3, 0.2])).toBe(0.25);
    expect(computeMedian([Number.NaN, 1, 3])).toBe(2);
    expect(computeMedian([])).toBeNull();
  });

  it('프레임 pose 중앙값으로 프로필을 만들고 시선 중앙값은 있을 때만 넣는다', () => {
    const profile = buildCalibrationProfile(
      [
        { yaw: 0.05, pitch: 0.1, eyeGazeVertical: -0.1 },
        { yaw: 0.2, pitch: 0.14, eyeGazeVertical: -0.3 },
        { yaw: 0.12, pitch: 0.2, eyeGazeVertical: null },
        { yaw: 0.08, pitch: 0.06, eyeGazeVertical: -0.2 },
        { yaw: 0.11, pitch: 0.18 },
      ],
      123,
    );
    expect(profile).not.toBeNull();
    expect(profile!.yaw).toBeCloseTo(0.11, 4);
    expect(profile!.pitch).toBeCloseTo(0.14, 4);
    expect(profile!.eyeGazeVertical).toBeCloseTo(-0.2, 4);
    expect(profile!.calibratedAt).toBe(123);
    expect(buildCalibrationProfile([], 9)).toBeNull();
    const noGaze = buildCalibrationProfile([{ yaw: 0.1, pitch: 0.2, eyeGazeVertical: null }], 9);
    expect(noGaze).toEqual({ yaw: 0.1, pitch: 0.2, calibratedAt: 9 });
  });

  it('ffmpeg 실측 시이작~둘 구간(3.61s~7.69s)에 맞춰 샘플링하고, 폴백은 정확히 2초 구간이다', () => {
    expect(CALIBRATION_AUDIO_TIMING.samplingStartMs).toBe(3610);
    expect(CALIBRATION_AUDIO_TIMING.samplingEndMs).toBe(7690);
    expect(CALIBRATION_AUDIO_TIMING.samplingEndMs - CALIBRATION_AUDIO_TIMING.samplingStartMs).toBe(4080);
    expect(CALIBRATION_FALLBACK_TIMING.samplingEndMs - CALIBRATION_FALLBACK_TIMING.samplingStartMs).toBe(2000);
    expect(isCalibrationSampling(3609, 'audio')).toBe(false);
    expect(isCalibrationSampling(3610, 'audio')).toBe(true);
    expect(isCalibrationSampling(7689, 'audio')).toBe(true);
    expect(isCalibrationSampling(7690, 'audio')).toBe(false);
    expect(isCalibrationSampling(500, 'fallback')).toBe(true);
    expect(isCalibrationSampling(2499, 'fallback')).toBe(true);
    expect(isCalibrationSampling(2500, 'fallback')).toBe(false);
    expect(calibrationCueAt(0, 'audio')).toBe('prompt');
    expect(calibrationCueAt(3610, 'audio')).toBe('start');
    expect(calibrationCueAt(5280, 'audio')).toBe('one');
    expect(calibrationCueAt(6940, 'audio')).toBe('two');
    expect(calibrationCueAt(0, 'fallback')).toBe('prompt');
    expect(calibrationCueAt(500, 'fallback')).toBe('start');
    expect(calibrationCueAt(1100, 'fallback')).toBe('one');
    expect(calibrationCueAt(1700, 'fallback')).toBe('two');
  });

  it('카운트다운·완료 문구가 정확하고, 오디오 실패 시 타이머 폴백이 소스에 연결돼 있다', () => {
    expect(CALIBRATION_COPY.prompt).toBe('평소처럼 공부하는 자세로 2초만 있어주세요.');
    expect(CALIBRATION_COPY.start).toBe('시이작!');
    expect(CALIBRATION_COPY.one).toBe('하나!');
    expect(CALIBRATION_COPY.two).toBe('둘!');
    expect(CALIBRATION_COPY.done).toBe(
      '앞으로 이 위치에서 이 자세로 판정하고, 변경이 필요하면 자세 조정 버튼을 눌러주세요.',
    );
    const cam = read('src/components/StudyFocusCamera.tsx');
    expect(cam).toContain("new Audio(calibrationAudioUrl('calib-start.mp3'))");
    expect(cam).toContain("new Audio(calibrationAudioUrl('calib-done.mp3'))");
    expect(cam).toContain('Promise.race');
    expect(cam).toContain("run.mode = 'fallback'");
    expect(cam).toContain('calibrationCueAt');
    expect(cam).toContain('isCalibrationSampling');
    expect(cam).toContain('buildCalibrationProfile');
    expect(cam).toContain('data-testid="calibration-overlay"');
    expect(cam).toContain('calibration-done-message');
  });

  it('음성 mp3 2개가 public/audio 에 번들되고 sw.js 프리캐시에 들어간다', () => {
    for (const f of ['calib-start.mp3', 'calib-done.mp3']) {
      const path = `public/audio/${f}`;
      expect(existsSync(path)).toBe(true);
      expect(statSync(path).size).toBeGreaterThan(40_000);
    }
    const sw = read('public/sw.js');
    expect(sw).toContain("new URL('audio/calib-start.mp3', BASE_URL)");
    expect(sw).toContain("new URL('audio/calib-done.mp3', BASE_URL)");
  });
});

describe('v2.0.24 공부 판정 — 웹캠 완화 · 노트북 소폭 완화 · 졸음/자리비움/누움 유지', () => {
  const NORMAL = { lectureMode: false };

  it('기본 phone_tablet 판정은 기존과 똑같다 (하위 호환)', () => {
    expect(DEVICE_ATTENTION_PROFILES.phone_tablet.downPitch).toBe(0.16);
    expect(judgeStudyAttention(pose(0.1, 0.1), gaze(-0.3), NORMAL)).toBe('looking_at_phone');
    expect(judgeStudyAttention(pose(0.1, 0.25), gaze(0), NORMAL)).toBe('looking_at_phone');
    expect(judgeStudyAttention(pose(0.1, 0.25), gaze(-0.3), NORMAL)).toBe('focused');
  });

  it('웹캠은 높은 각도에서 eyeLookDown 없이도 pitch>=0.06 이면 순공, 정면 부근도 여유 있게 인정한다', () => {
    const opts = { lectureMode: false, deviceKind: 'webcam' as const };
    expect(judgeStudyAttention(pose(0.1, 0.07), gaze(0), opts)).toBe('focused');
    expect(judgeStudyAttention(pose(0.1, 0.07), null, opts)).toBe('focused');
    expect(judgeStudyAttention(pose(0.05, 0.02), null, opts)).toBe('focused');
    expect(judgeStudyAttention(pose(0.38, 0.02), gaze(-0.05), opts)).toBe('focused');
    // 고개 이탈·강한 위쪽 시선은 계속 걸러 낸다
    expect(judgeStudyAttention(pose(0.5, 0.1), gaze(-0.1), opts)).toBe('not_focused');
    expect(judgeStudyAttention(pose(0.1, 0.02), gaze(0.4), opts)).toBe('looking_at_phone');
  });

  it('웹캠 캘리브레이션 기준점 주변은 yaw ±0.30 · pitch ±0.24 로 넓게 인정한다', () => {
    const cal = { yaw: 0.05, pitch: 0.1, eyeGazeVertical: -0.2, calibratedAt: 1 };
    const opts = { lectureMode: false, deviceKind: 'webcam' as const, calibration: cal };
    expect(judgeStudyAttention(pose(0.33, 0.33), gaze(-0.1), opts)).toBe('focused');
    expect(judgeStudyAttention(pose(0.36, 0.1), gaze(-0.1), opts)).toBe('not_focused');
    expect(judgeStudyAttention(pose(0.05, 0.35), gaze(-0.1), opts)).toBe('not_focused');
    // 기준 자세에서 시선만 크게 위(폰)로 들면 막는다
    expect(judgeStudyAttention(pose(0.05, 0.1), gaze(0.3), opts)).toBe('looking_at_phone');
  });

  it('노트북은 소폭 완화(pitch>=0.12)하고, 캘리브레이션 기준점을 우선 적용한다', () => {
    const opts = { lectureMode: false, deviceKind: 'laptop' as const };
    expect(judgeStudyAttention(pose(0.1, 0.13), gaze(-0.15), opts)).toBe('focused');
    expect(judgeStudyAttention(pose(0.1, 0.11), gaze(-0.1), opts)).toBe('looking_at_phone');
    const cal = { yaw: 0.1, pitch: 0.08, calibratedAt: 2 };
    const withCal = { ...opts, calibration: cal };
    expect(judgeStudyAttention(pose(0.3, 0.24), gaze(-0.1), withCal)).toBe('focused');
    expect(judgeStudyAttention(pose(0.4, 0.08), gaze(0), withCal)).toBe('not_focused');
  });

  it('웹캠에서도 눈 감음(약 1초)은 eyes_closed 로 즉시 정지한다', () => {
    const opts = { lectureMode: false, deviceKind: 'webcam' as const };
    let state = createAttentionEngine();
    const closed = { pose: pose(0.1, 0.1), gaze: gaze(0, 0.9), eyeAspect: null };
    for (let i = 0; i < 3; i += 1) state = stepAttentionEngine(state, closed, opts);
    expect(state.stabilizer.current).not.toBe('eyes_closed');
    state = stepAttentionEngine(state, closed, opts);
    expect(state.stabilizer.current).toBe('eyes_closed');
  });

  it('웹캠에서도 자리 비움(얼굴 없음)·누운 자세는 유지된다', () => {
    const opts = { lectureMode: false, deviceKind: 'webcam' as const };
    let state = createAttentionEngine();
    state = stepAttentionEngine(state, { pose: pose(0.1, 0.1), gaze: gaze(-0.1) }, opts);
    state = stepAttentionEngine(state, { pose: pose(0.1, 0.1), gaze: gaze(-0.1) }, opts);
    state = stepAttentionEngine(state, { pose: pose(0.1, 0.1), gaze: gaze(-0.1) }, opts);
    expect(state.stabilizer.current).toBe('focused');
    state = stepAttentionEngine(state, { pose: null, gaze: null }, opts);
    state = stepAttentionEngine(state, { pose: null, gaze: null }, opts);
    expect(state.stabilizer.current).toBe('no_face');

    let lying = createAttentionEngine();
    const tilted = { pose: pose(0.1, 0.1), gaze: gaze(-0.1), rollDeg: 32 };
    lying = stepAttentionEngine(lying, tilted, opts);
    lying = stepAttentionEngine(lying, tilted, opts);
    expect(lying.stabilizer.current).toBe('lying');
  });
});

describe('v2.0.24 스쿼트 웹캠 완화 — 125°/150° · 0.74/0.86, 기존 기기 기준 유지', () => {
  const VIS = 0.95;
  function legBody(deg: number): PoseLandmark[] {
    const lm: PoseLandmark[] = Array.from({ length: 33 }, () => ({ x: 0, y: 0, visibility: 0 }));
    lm[POSE_LANDMARK.leftShoulder] = { x: 0.32, y: 0.25, visibility: VIS };
    lm[POSE_LANDMARK.rightShoulder] = { x: 0.68, y: 0.25, visibility: VIS };
    lm[POSE_LANDMARK.leftHip] = { x: 0.42, y: 0.45, visibility: VIS };
    lm[POSE_LANDMARK.rightHip] = { x: 0.58, y: 0.45, visibility: VIS };
    const place = (hip: number, knee: number, ankle: number, cx: number) => {
      const cy = 0.55;
      const d = 0.16;
      const rad = (deg * Math.PI) / 180;
      lm[hip] = { x: cx, y: cy - d, visibility: VIS };
      lm[knee] = { x: cx, y: cy, visibility: VIS };
      lm[ankle] = { x: cx + d * Math.sin(rad), y: cy - d * Math.cos(rad), visibility: VIS };
    };
    place(POSE_LANDMARK.leftHip, POSE_LANDMARK.leftKnee, POSE_LANDMARK.leftAnkle, 0.42);
    place(POSE_LANDMARK.rightHip, POSE_LANDMARK.rightKnee, POSE_LANDMARK.rightAnkle, 0.58);
    return lm;
  }
  function kneeBody(shoulderY: number, hipY: number, kneeY: number): PoseLandmark[] {
    const lm: PoseLandmark[] = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0 }));
    lm[POSE_LANDMARK.leftShoulder] = { x: 0.42, y: shoulderY, visibility: VIS };
    lm[POSE_LANDMARK.rightShoulder] = { x: 0.58, y: shoulderY, visibility: VIS };
    lm[POSE_LANDMARK.leftHip] = { x: 0.42, y: hipY, visibility: VIS };
    lm[POSE_LANDMARK.rightHip] = { x: 0.58, y: hipY, visibility: VIS };
    lm[POSE_LANDMARK.leftKnee] = { x: 0.42, y: kneeY, visibility: VIS };
    lm[POSE_LANDMARK.rightKnee] = { x: 0.58, y: kneeY, visibility: VIS };
    return lm;
  }

  it('임계값 상수 — 기존 105°/155° · 0.62/0.85 는 그대로, 웹캠은 125°/150° · 0.74/0.86', () => {
    expect(SQUAT_DOWN_ANGLE).toBe(105);
    expect(SQUAT_STANDING_ANGLE).toBe(155);
    expect(KNEE_ONLY_DOWN_RATIO).toBe(0.62);
    expect(SQUAT_WEBCAM_DOWN_ANGLE).toBe(125);
    expect(SQUAT_WEBCAM_STANDING_ANGLE).toBe(150);
    expect(KNEE_ONLY_WEBCAM_DOWN_RATIO).toBe(0.74);
  });

  it('전신 무릎 모드: 웹캠은 120° 앉음 → 152° 서기로 +1 카운트, 기존 폰 기준은 0회', () => {
    let web = createSquatPoseState();
    web = evaluateSquatFrame(web, legBody(160), 0, { deviceKind: 'webcam' }).state;
    const down = evaluateSquatFrame(web, legBody(120), 500, { deviceKind: 'webcam' });
    expect(down.status).toBe('down');
    web = down.state;
    const up = evaluateSquatFrame(web, legBody(152), 1000, { deviceKind: 'webcam' });
    expect(up.status).toBe('standing');
    expect(up.counted).toBe(true);
    expect(up.state.reps).toBe(1);

    let phone = createSquatPoseState();
    phone = evaluateSquatFrame(phone, legBody(160), 0).state;
    phone = evaluateSquatFrame(phone, legBody(120), 500).state;
    const phoneUp = evaluateSquatFrame(phone, legBody(152), 1000);
    expect(phoneUp.counted).toBe(false);
    expect(phoneUp.state.reps).toBe(0);
  });

  it('무릎까지만 모드: 웹캠은 기준 대비 70% 깊이도 앉음으로 보고 +1, 기존 폰은 히스테리시스', () => {
    const stand = kneeBody(0.2, 0.42, 0.72); // ratio ≈ 1.36 (기준)
    // 서기 기준(1.36) 대비 ≈ 0.70 인 깊이
    const shallow = kneeBody(0.25, 0.47, 0.47 + 1.36 * 0.7 * 0.22);
    let web = createSquatPoseState();
    web = evaluateSquatFrame(web, stand, 0, { deviceKind: 'webcam' }).state;
    const down = evaluateSquatFrame(web, shallow, 500, { deviceKind: 'webcam' });
    expect(down.mode).toBe('knee');
    expect(down.status).toBe('down');
    web = down.state;
    const up = evaluateSquatFrame(web, stand, 1000, { deviceKind: 'webcam' });
    expect(up.counted).toBe(true);

    let phone = createSquatPoseState();
    phone = evaluateSquatFrame(phone, stand, 0, { deviceKind: 'phone_tablet' }).state;
    const phoneDown = evaluateSquatFrame(phone, shallow, 500, { deviceKind: 'phone_tablet' });
    expect(phoneDown.status).toBe('standing');
    expect(phoneDown.counted).toBe(false);
    // 노트북은 기존 기준 유지
    let laptop = createSquatPoseState();
    laptop = evaluateSquatFrame(laptop, stand, 0, { deviceKind: 'laptop' }).state;
    expect(evaluateSquatFrame(laptop, shallow, 500, { deviceKind: 'laptop' }).status).toBe('standing');
  });

  it('useSquatPoseCamera 가 공유 스토어 기기를 evaluateSquatFrame 옵션으로 전달한다', () => {
    const hook = read('src/lib/useSquatPoseCamera.ts');
    expect(hook).toContain('deviceKind: deviceKindRef.current');
    expect(hook).toContain('useCameraDevice');
  });
});

describe('v2.0.24 저수지 샘플링 3장 · 기본 ON · 7일 자동 삭제', () => {
  it('상수: k=3, 480px, quality 0.72, 간격 12초, 7일', () => {
    expect(SNAPSHOT_RESERVOIR_K).toBe(3);
    expect(SNAPSHOT_MAX_EDGE_PX).toBe(480);
    expect(SNAPSHOT_JPEG_QUALITY).toBeCloseTo(0.72, 2);
    expect(reservoirInclusionProbability(100, 3)).toBe(0.03);
    const taken = 1_700_000_000_000;
    expect(snapshotExpiresAt(taken, 7) - taken).toBe(7 * 24 * 3600 * 1000);
  });

  it('처음 3장은 그대로 채워지고, 100장을 넣어도 슬롯 길이는 항상 3칸이며 중복 없이 3장만 남는다', () => {
    let r = createSnapshotReservoir<number>(3);
    expect(r.slots).toHaveLength(3);
    expect(snapshotSlots(r)).toEqual([]);
    for (let n = 1; n <= 100; n += 1) {
      r = addSnapshotCandidate(r, n);
      expect(r.slots).toHaveLength(3);
    }
    const slots = snapshotSlots(r);
    expect(slots).toHaveLength(3);
    expect(new Set(slots).size).toBe(3);
    expect(r.seen).toBe(100);
    // 100번째 후보가 마지막에 들어왔거나, 들어오지 않았으면 기존 3장 유지
    expect(slots.every((x) => x !== null && x <= 100)).toBe(true);
  });

  it('통계적 균등성: 100장 중 마지막 후보가 살아남을 확률이 k/n=0.03 근처다', () => {
    let seed = 123456789;
    const rng = () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed / 4294967296;
    };
    const trials = 20_000;
    let kept = 0;
    for (let t = 0; t < trials; t += 1) {
      let r = createSnapshotReservoir<number>(3);
      for (let n = 1; n <= 100; n += 1) r = addSnapshotCandidate(r, n, rng);
      if (snapshotSlots(r).includes(100)) kept += 1;
    }
    const rate = kept / trials;
    expect(rate).toBeGreaterThan(0.022);
    expect(rate).toBeLessThan(0.038);
  });

  it('교체 확률은 n번째 후보마다 floor(random*n)<k — rng 값으로 정확한 슬롯 교체를 확인한다', () => {
    let r = createSnapshotReservoir<string>(3);
    r = addSnapshotCandidate(r, 'a', () => 0.99);
    r = addSnapshotCandidate(r, 'b', () => 0.99);
    r = addSnapshotCandidate(r, 'c', () => 0.99);
    expect(snapshotSlots(r)).toEqual(['a', 'b', 'c']);
    // n=4: random=0.8 → floor(3.2)=3 (>=k) → 교체 없음
    r = addSnapshotCandidate(r, 'd', () => 0.8);
    expect(snapshotSlots(r)).toEqual(['a', 'b', 'c']);
    // n=5: random=0.5 → floor(2.5)=2 → slot 2 교체
    r = addSnapshotCandidate(r, 'e', () => 0.5);
    expect(snapshotSlots(r)).toEqual(['a', 'b', 'e']);
  });

  it('새 시드 기본값은 ON(true)이고 캡처는 선택 스냅샷이 켜진 집중 상태에서만 돈다', async () => {
    const storage = makeStorage();
    vi.stubGlobal('localStorage', storage);
    const mod = await import('../src/data/mockStore');
    expect(mod.DEFAULT_OPTIONAL_SNAPSHOT_ENABLED).toBe(true);
    const s = mod.getAppState();
    expect(s.rules.optional_snapshot_enabled).toBe(true);
    expect(s.rules.snapshot_retention_days).toBe(7);
    expect(mod.canCollectOptionalSnapshot(s)).toBe(true);
    mod.updateRules({ optional_snapshot_enabled: false }, '엄마', new Date());
    expect(mod.canCollectOptionalSnapshot()).toBe(false);
    const cam = read('src/components/StudyFocusCamera.tsx');
    expect(cam).toContain('canCollectOptionalSnapshot(getAppState())');
    expect(cam).toContain('captureLowQualitySnapshotJpeg(video)');
    expect(cam).toContain('SNAPSHOT_CAPTURE_INTERVAL_MS');
    expect(cam).toContain('addSnapshotCandidate');
    expect(read('src/components/StudySessionView.tsx')).toContain('snapshotDataUrls');
    const lib = read('src/lib/snapshotReservoir.ts');
    expect(lib).toContain('toDataURL(\'image/jpeg\', quality)');
    expect(lib).toContain('SNAPSHOT_JPEG_QUALITY = 0.72');
    expect(lib).toContain('SNAPSHOT_MAX_EDGE_PX = 480');
    expect(lib).not.toContain('exif');
  });

  it('공부 종료 시 저수지 3장이 세션에 붙고 7일 뒤 만료로 저장된다 · 스냅샷 OFF 면 저장하지 않는다', async () => {
    const storage = makeStorage();
    vi.stubGlobal('localStorage', storage);
    const mod = await import('../src/data/mockStore');
    const t0 = new Date('2027-01-01T10:00:00.000Z').getTime();
    mod.startTimer(
      { mode: '50_10', customFocusMin: 50, customBreakMin: 10, lectureMode: false, screenShare: false },
      t0,
    );
    mod.pauseTimer(t0);
    const urls = ['data:image/jpeg;base64,AAA', 'data:image/jpeg;base64,BBB', 'data:image/jpeg;base64,CCC', 'data:image/jpeg;base64,DDD'];
    const res = mod.finishSessionNow({ screenVerified: true, snapshotDataUrls: urls }, t0 + 10 * 60 * 1000);
    expect(res).not.toBeNull();
    const after = mod.getAppState();
    expect(after.snapshots).toHaveLength(3);
    for (const snap of after.snapshots) {
      expect(snap.session_id).toBe(res!.session.id);
      expect(snap.width_px).toBe(480);
      expect(snap.image_data_url?.startsWith('data:image/jpeg')).toBe(true);
      expect(new Date(snap.expires_at).getTime() - new Date(snap.taken_at).getTime()).toBe(7 * 24 * 3600 * 1000);
    }
    // OFF 로 바꾸면 다음 세션 스냅샷은 저장되지 않는다
    mod.updateRules({ optional_snapshot_enabled: false }, '엄마', new Date(t0));
    mod.startTimer(
      { mode: '50_10', customFocusMin: 50, customBreakMin: 10, lectureMode: false, screenShare: false },
      t0 + 20 * 60 * 1000,
    );
    mod.pauseTimer(t0 + 20 * 60 * 1000);
    mod.finishSessionNow({ screenVerified: true, snapshotDataUrls: urls }, t0 + 30 * 60 * 1000);
    expect(mod.getAppState().snapshots).toHaveLength(3);
  });

  it('보관 7일이 지난 스냅샷은 다음 로드 때 이미지와 함께 자동 삭제된다', async () => {
    const storage = makeStorage();
    vi.stubGlobal('localStorage', storage);
    const mod = await import('../src/data/mockStore');
    const t0 = new Date('2027-01-01T10:00:00.000Z').getTime();
    mod.startTimer(
      { mode: '50_10', customFocusMin: 50, customBreakMin: 10, lectureMode: false, screenShare: false },
      t0,
    );
    mod.pauseTimer(t0);
    mod.finishSessionNow(
      { screenVerified: true, snapshotDataUrls: ['data:image/jpeg;base64,AAA'] },
      t0 + 10 * 60 * 1000,
    );
    const rawKey = 'study-allowance-v1.8-mock-v2';
    const saved = JSON.parse(storage.getItem(rawKey)!) as { snapshots: Array<Record<string, unknown>> };
    saved.snapshots[0].expires_at = new Date(0).toISOString();
    storage.setItem(rawKey, JSON.stringify(saved));
    vi.resetModules();
    vi.stubGlobal('localStorage', storage);
    const reloaded = await import('../src/data/mockStore');
    expect(reloaded.getAppState().snapshots).toHaveLength(0);
  });
});

describe('v2.0.24 화면 정리 · 버전 · 금지 문구', () => {
  it('부모 규칙 제목은 용돈 규칙이고, 중복 약속 빌더는 빠지고 기존 약속 현황은 유지된다', () => {
    const rules = read('src/pages/ParentRulesPage.tsx');
    expect(rules).toContain('<h2 className="section-title">용돈 규칙</h2>');
    expect(rules).not.toContain(['포인트', '규칙'].join(' '));
    expect(rules).not.toContain('PromiseBuilderCard');
    expect(rules).toContain('PromiseListCard');
    expect(rules).toContain('기본 ON · 부모가 끌 수 있어요 · 최대 3장 · 7일 이내 삭제');
    // 스토어의 약속 변경 제안·사진 인증 로직은 그대로 남아 있다
    const store = read('src/data/mockStore.ts');
    expect(store).toContain('requestPromiseChangeAction');
    expect(store).toContain('submitChorePhotoAction');
    expect(store).toContain('approveChoreProofAction');
  });

  it('자녀에게 공부 내용을 타이핑시키는 금지 문구·요약 입력 UI가 없다', () => {
    const files = [
      'src/pages/ChildStudyPage.tsx',
      'src/pages/ChildRecordsPage.tsx',
      'src/pages/ChildMissionPage.tsx',
      'src/pages/ParentReviewPage.tsx',
      'src/components/StudySessionView.tsx',
      'src/components/StudyFocusCamera.tsx',
      'src/components/SessionCard.tsx',
      'src/data/mockStore.ts',
    ];
    for (const f of files) {
      const src = read(f);
      expect(src, f).not.toContain(['수학', '연립방정식'].join(' '));
      expect(src, f).not.toContain(['오답', '표시'].join(' '));
      expect(src, f).not.toContain(['한 줄로', '적어'].join(' '));
    }
    const store = read('src/data/mockStore.ts');
    expect(store).toContain("const text = '오늘 공부 완료';");
  });

  it('버전 v2.0.24 · package 2.0.24 · sw.js study-allowance-shell-v2.0.24', () => {
    expect(APP_VERSION).toBe('v2.0.24');
    expect(JSON.parse(read('package.json')).version).toBe('2.0.24');
    expect(JSON.parse(read('package-lock.json')).version).toBe('2.0.24');
    const sw = read('public/sw.js');
    expect(sw).toContain('study-allowance-shell-v2.0.24');
    expect(sw).not.toContain('study-allowance-shell-v2.0.23');
    expect(sw).toContain("new URL('audio/calib-start.mp3', BASE_URL)");
    expect(sw).toContain("new URL('audio/calib-done.mp3', BASE_URL)");
  });
});
