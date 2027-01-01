import { describe, expect, it } from 'vitest';
// @ts-expect-error -- @types/node 미설치(번들 의존성 없음). 테스트 런타임(vitest/node)에는 Node 내장 모듈이 있다
import { existsSync, readFileSync, statSync } from 'node:fs';
import {
  POSE_LANDMARK,
  POSE_MODEL_PATH,
  POSE_WASM_CDN_URL,
  POSE_WASM_PATH,
  SQUAT_COUNT_COOLDOWN_MS,
  SQUAT_DOWN_ANGLE,
  SQUAT_POSE_COPY,
  SQUAT_STANDING_ANGLE,
  SQUAT_VISIBILITY_MIN,
  angleBetweenJointsDegrees,
  calcKneeAngle,
  createSquatPoseState,
  evaluateSquatFrame,
  formatKneeAngleLabel,
  hasFullBody,
  resolvePoseWasmRoots,
  type PoseLandmark,
  type SquatPoseState,
} from '../src/lib/squatPose';

const VISIBLE = 0.9;

function emptyLandmarks(): PoseLandmark[] {
  return Array.from({ length: 33 }, () => ({ x: 0, y: 0, z: 0, visibility: 0 }));
}

/** 무릎을 꼭짓(각도 deg)으로 엉덩이·발목을 배치한 다리 한쪽을 만든다 (y 아래 방향) */
function placeLeg(landmarks: PoseLandmark[], hip: number, knee: number, ankle: number, deg: number, centerX: number) {
  const cx = centerX;
  const cy = 0.55;
  const d = 0.16;
  const rad = (deg * Math.PI) / 180;
  landmarks[hip] = { x: cx, y: cy - d, z: 0, visibility: VISIBLE };
  landmarks[knee] = { x: cx, y: cy, z: 0, visibility: VISIBLE };
  landmarks[ankle] = { x: cx + d * Math.sin(rad), y: cy - d * Math.cos(rad), z: 0, visibility: VISIBLE };
}

function bodyWithKneeAngle(degLeft: number, degRight: number = degLeft): PoseLandmark[] {
  const lm = emptyLandmarks();
  lm[POSE_LANDMARK.leftShoulder] = { x: 0.32, y: 0.25, z: 0, visibility: VISIBLE };
  lm[POSE_LANDMARK.rightShoulder] = { x: 0.68, y: 0.25, z: 0, visibility: VISIBLE };
  lm[POSE_LANDMARK.leftHip] = { x: 0.42, y: 0.45, z: 0, visibility: VISIBLE };
  lm[POSE_LANDMARK.rightHip] = { x: 0.58, y: 0.45, z: 0, visibility: VISIBLE };
  placeLeg(lm, POSE_LANDMARK.leftHip, POSE_LANDMARK.leftKnee, POSE_LANDMARK.leftAnkle, degLeft, 0.42);
  placeLeg(lm, POSE_LANDMARK.rightHip, POSE_LANDMARK.rightKnee, POSE_LANDMARK.rightAnkle, degRight, 0.58);
  return lm;
}

function step(state: SquatPoseState, deg: number | null, t: number) {
  return evaluateSquatFrame(state, deg === null ? null : bodyWithKneeAngle(deg), t);
}

describe('v2.0.5 무릎 각도 계산', () => {
  it('직립 180° · 스쿼트 90° 를 정확히 계산한다', () => {
    const straight = angleBetweenJointsDegrees({ x: 0.5, y: 0.3 }, { x: 0.5, y: 0.5 }, { x: 0.5, y: 0.7 });
    expect(straight).toBeCloseTo(180, 4);
    const bent = angleBetweenJointsDegrees({ x: 0.5, y: 0.3 }, { x: 0.5, y: 0.5 }, { x: 0.7, y: 0.5 });
    expect(bent).toBeCloseTo(90, 4);
    expect(calcKneeAngle(bodyWithKneeAngle(180))).toBeCloseTo(180, 3);
    expect(calcKneeAngle(bodyWithKneeAngle(90))).toBeCloseTo(90, 3);
  });

  it('양쪽이 보이면 평균, 한쪽만 보이면 그쪽, 둘 다 안 보이면 null', () => {
    expect(calcKneeAngle(bodyWithKneeAngle(90, 180))).toBeCloseTo(135, 3);

    const oneSide = bodyWithKneeAngle(120, 120);
    oneSide[POSE_LANDMARK.leftAnkle].visibility = 0.2; // 왼쪽 발목 안 보임 → 오른쪽만
    expect(calcKneeAngle(oneSide)).toBeCloseTo(120, 3);

    const hidden = bodyWithKneeAngle(90);
    for (const idx of [
      POSE_LANDMARK.leftHip,
      POSE_LANDMARK.leftKnee,
      POSE_LANDMARK.leftAnkle,
      POSE_LANDMARK.rightHip,
      POSE_LANDMARK.rightKnee,
      POSE_LANDMARK.rightAnkle,
    ]) {
      hidden[idx].visibility = 0.1;
    }
    expect(calcKneeAngle(hidden)).toBeNull();
    expect(calcKneeAngle(null)).toBeNull();
    expect(calcKneeAngle([])).toBeNull();
  });

  it('전신(어깨·엉덩이·무릎·발목)이 보이지 않으면 전신 미감지로 본다', () => {
    const ok = bodyWithKneeAngle(170);
    expect(hasFullBody(ok)).toBe(true);
    const noShoulders = bodyWithKneeAngle(170);
    noShoulders[POSE_LANDMARK.leftShoulder].visibility = 0.1;
    noShoulders[POSE_LANDMARK.rightShoulder].visibility = 0.1;
    expect(hasFullBody(noShoulders)).toBe(false);
    expect(calcKneeAngle(noShoulders)).toBeCloseTo(170, 3); // 각도 자체는 다리만으로 계산되지만
    const res = evaluateSquatFrame(createSquatPoseState(), noShoulders, 1000);
    expect(res.status).toBe('no_body'); // 판정은 카운트하지 않는다
    expect(res.counted).toBe(false);
  });

  it('임계값 상수: 서 있음 155° · 앉음 105° · visibility 0.45 · 쿨다운 450ms', () => {
    expect(SQUAT_STANDING_ANGLE).toBe(155);
    expect(SQUAT_DOWN_ANGLE).toBe(105);
    expect(SQUAT_VISIBILITY_MIN).toBe(0.45);
    expect(SQUAT_COUNT_COOLDOWN_MS).toBe(450);
  });
});

describe('v2.0.5 스쿼트 상태머신', () => {
  it('170° → 95° → 165° 는 +1회 카운트된다 (down → standing 전환)', () => {
    let s = createSquatPoseState();
    const r1 = step(s, 170, 0);
    expect(r1.status).toBe('standing');
    expect(r1.counted).toBe(false);
    expect(r1.cue).toBe('서 있음');
    s = r1.state;
    expect(s.reps).toBe(0);

    const r2 = step(s, 95, 500);
    expect(r2.status).toBe('down');
    expect(r2.cue).toBe('앉음! 올라오세요');
    expect(r2.counted).toBe(false);
    s = r2.state;

    const r3 = step(s, 165, 1000);
    expect(r3.status).toBe('standing');
    expect(r3.counted).toBe(true);
    expect(r3.state.reps).toBe(1);
    expect(r3.cue).toBe('서 있음');
  });

  it('얕은 굽힘(170° → 130° → 170°)은 0회 — 히스테리시스', () => {
    let s = createSquatPoseState();
    s = step(s, 170, 0).state;
    const mid = step(s, 130, 500);
    expect(mid.counted).toBe(false);
    expect(mid.status).toBe('standing');
    s = mid.state;
    const back = step(s, 170, 1000);
    expect(back.counted).toBe(false);
    expect(back.state.reps).toBe(0);
  });

  it('down 판정은 105° 이하일 때만 — 110°는 down 이 아니다', () => {
    let s = step(createSquatPoseState(), 170, 0).state;
    const notDown = step(s, 110, 300);
    expect(notDown.status).toBe('standing');
    expect(notDown.counted).toBe(false);
    s = notDown.state;
    const down = step(s, 105, 500);
    expect(down.status).toBe('down');
  });

  it('쿨다운 450ms 안의 연속 전환은 중복 카운트하지 않는다', () => {
    let s = createSquatPoseState();
    s = step(s, 170, 0).state;
    s = step(s, 95, 400).state;
    const first = step(s, 170, 600);
    expect(first.counted).toBe(true);
    expect(first.state.reps).toBe(1);
    s = first.state;

    // 200ms 뒤 다시 down → standing: 쿨다운 안이라 카운트하지 않는다
    s = step(s, 95, 700).state;
    const tooSoon = step(s, 170, 800);
    expect(tooSoon.counted).toBe(false);
    expect(tooSoon.state.reps).toBe(1);
    expect(tooSoon.status).toBe('standing');
    s = tooSoon.state;

    // 600ms (>= 450ms) 뒤에는 다시 카운트
    s = step(s, 95, 1100).state;
    const later = step(s, 170, 1400);
    expect(later.counted).toBe(true);
    expect(later.state.reps).toBe(2);
  });

  it('전신이 안 보이면 "무릎까지만 보이게 물러서 주세요" 안내를 돌려주고 카운트하지 않는다 (phase 초기화)', () => {
    let s = step(createSquatPoseState(), 170, 0).state;
    s = step(s, 95, 400).state;
    const lost = evaluateSquatFrame(s, null, 800);
    expect(lost.status).toBe('no_body');
    expect(lost.cue).toBe('무릎까지만 보이게 물러서 주세요');
    expect(lost.counted).toBe(false);
    expect(lost.angle).toBeNull();
    expect(lost.state.reps).toBe(0);
    expect(lost.state.phase).toBe('idle');
    // 다시 서 있는 모습으로 돌아와도 down 이 풀렸으므로 카운트되지 않는다
    const back = step(lost.state, 170, 1200);
    expect(back.counted).toBe(false);
    expect(back.state.reps).toBe(0);
  });

  it('idle 상태에서 130°만 보이면 standing 으로 넘어가지 않는다', () => {
    const r = step(createSquatPoseState(), 130, 0);
    expect(r.status).toBe('idle');
    expect(r.counted).toBe(false);
    expect(r.cue).toBe(SQUAT_POSE_COPY.idle);
  });

  it('배지 문구: 서 있음 / 앉음! 올라오세요 / 무릎까지만 보이게 물러서 주세요 / 무릎 {angle}° / +1', () => {
    expect(SQUAT_POSE_COPY.standing).toBe('서 있음');
    expect(SQUAT_POSE_COPY.down).toBe('앉음! 올라오세요');
    expect(SQUAT_POSE_COPY.noBody).toBe('무릎까지만 보이게 물러서 주세요');
    expect(SQUAT_POSE_COPY.count).toBe('+1');
    expect(formatKneeAngleLabel(123.6)).toBe('무릎 124°');
    const r = step(createSquatPoseState(), 140, 0);
    expect(r.angleLabel).toBe('무릎 140°');
  });
});

describe('v2.0.5 온디바이스 모델 정적 번들', () => {
  it('pose_landmarker_lite.task 가 public/mediapipe 에 번들되어 있고 1MB 이상이다', () => {
    expect(POSE_MODEL_PATH).toBe('mediapipe/pose_landmarker_lite.task');
    expect(POSE_WASM_PATH).toBe('mediapipe/wasm');
    const modelFile = `public/${POSE_MODEL_PATH}`;
    expect(existsSync(modelFile)).toBe(true);
    expect(statSync(modelFile).size).toBeGreaterThan(1_000_000);
    for (const f of ['vision_wasm_internal.js', 'vision_wasm_internal.wasm']) {
      expect(existsSync(`public/${POSE_WASM_PATH}/${f}`)).toBe(true);
    }
  });

  it('서비스워커 precache(CORE)에는 큰 .task 모델을 넣지 않고 런타임 캐시에 맡긴다', () => {
    const sw = readFileSync('public/sw.js', 'utf8');
    const core = sw.slice(sw.indexOf('const CORE'), sw.indexOf('];', sw.indexOf('const CORE')));
    expect(core).not.toContain('pose_landmarker_lite.task');
    expect(core).not.toContain('vision_wasm');
    // 같은 오리진 정적 자산은 fetch 핸들러가 런타임 캐시한다
    expect(sw).toContain('caches.open(CACHE).then((c) => c.put(req, copy))');
  });

  it('squatPose.ts 는 외부로 영상을 보내지 않고, 모델은 정적 경로 · wasm 은 로컬→같은 버전 CDN 순서다', () => {
    const src = readFileSync('src/lib/squatPose.ts', 'utf8');
    // 외부 URL 은 wasm CDN 로더(@mediapipe/tasks-vision@0.10.14, objectDetect 와 동일) 하나뿐이다
    const urls = src.match(/https?:\/\/[^'"\s]+/g) ?? [];
    expect(urls).toEqual(['https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm']);
    expect(src).not.toContain('XMLHttpRequest');
    expect(src).not.toContain('fetch(');
    expect(src).toContain("import('@mediapipe/tasks-vision')");
    expect(src).toContain('PoseLandmarker.createFromOptions');
    expect(src).toContain("runningMode: 'VIDEO'");
    expect(src).toContain('resolvePoseWasmRoots');
  });

  it('wasm 로더 경로: 기본은 로컬→CDN, VITE_POSE_WASM_LOCAL=0 이면 CDN만', () => {
    const localRoots = resolvePoseWasmRoots(true);
    expect(localRoots).toHaveLength(2);
    expect(localRoots[0]).toMatch(/mediapipe\/wasm$/);
    expect(localRoots[1]).toBe(POSE_WASM_CDN_URL);
    expect(resolvePoseWasmRoots(false)).toEqual([POSE_WASM_CDN_URL]);
  });
});
