import { describe, expect, it } from 'vitest';
// @ts-expect-error -- @types/node 미설치(번들 의존성 없음). 테스트 런타임(vitest/node)에는 Node 내장 모듈이 있다
import { readFileSync } from 'node:fs';
import { APP_VERSION } from '../src/lib/version';
import {
  FOCUS_FRAME_COLORS,
  contrastRatio,
  getFocusFrameTheme,
  resolveFocusFrameState,
  resolveSquatFrameState,
} from '../src/lib/focusFrame';
import {
  POSE_LANDMARK,
  SQUAT_POSE_COPY,
  calcKneeOnlyThighRatio,
  createSquatPoseState,
  evaluateSquatFrame,
  hasFullBody,
  hasKneeBody,
  type PoseLandmark,
} from '../src/lib/squatPose';
import { buildSkeletonSegments, computeCoverTransform } from '../src/lib/squatSkeleton';

const read = (path: string): string => readFileSync(path, 'utf8');

describe('v2.0.20 화면 주변 상태색 — 집중 중 초록 · 공부중으로 안 읽히면 노랑 (순수 로직)', () => {
  it('집중 중(쉬는 시간 아님 + 타이머가 실제로 흐름)만 초록, 나머지는 모두 노랑이다', () => {
    expect(resolveFocusFrameState({ phase: 'focus', running: true })).toBe('focus');
    expect(resolveFocusFrameState({ phase: 'focus', running: false })).toBe('idle');
    expect(resolveFocusFrameState({ phase: 'break', running: true })).toBe('idle');
    expect(resolveFocusFrameState({ phase: 'break', running: false })).toBe('idle');
  });

  it('집중 중 색은 선명한 에메랄드 초록(#16A34A / #22C55E), 비집중은 선명한 노랑·앰버(#EAB308 / #FACC15)다', () => {
    const focus = getFocusFrameTheme('focus');
    expect(focus.state).toBe('focus');
    expect(focus.bg).toBe('#16A34A');
    expect(focus.border).toBe('#22C55E');
    expect(focus.bg.toLowerCase()).toBe(FOCUS_FRAME_COLORS.focus.bg.toLowerCase());

    const idle = getFocusFrameTheme('idle');
    expect(idle.state).toBe('idle');
    expect(idle.bg).toBe('#EAB308');
    expect(idle.border).toBe('#FACC15');
    expect(idle.bg.toLowerCase()).toBe(FOCUS_FRAME_COLORS.idle.bg.toLowerCase());

    // 초록과 노랑은 색상이 확실히 갈려 곁눈질로도 구분된다 (RGB 각 채널 차이가 큼)
    const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
    const [fr, fg, fb] = rgb(focus.bg);
    const [ir, ig, ib] = rgb(idle.bg);
    expect(fg - fr).toBeGreaterThan(100); // 초록: G 가 R 보다 훨씬 높음
    expect(fg - fb).toBeGreaterThan(80); // 초록: G 가 B 보다 훨씬 높음
    expect(ir - ib).toBeGreaterThan(100); // 노랑: R·G 가 B 보다 높음
    expect(Math.abs(ir - fr) + Math.abs(ig - fg)).toBeGreaterThan(150);
  });

  it('내부 카드 글씨 대비는 WCAG AA(4.5:1) 이상이다 — 카메라·타이머 글씨는 어두운 카드 위에 그대로 둔다', () => {
    // StudySessionView 카드 배경 #0D1110 위 주요 글씨색
    expect(contrastRatio('#F2F5F3', '#0D1110')).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio('#7E938A', '#0D1110')).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio('#9DB0A7', '#0D1110')).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio('#34D399', '#0D1110')).toBeGreaterThanOrEqual(4.5);
    // 노란·초록 상태색 위에 어두운 글씨를 얹어도 충분히 읽힌다
    expect(contrastRatio('#111815', FOCUS_FRAME_COLORS.idle.bg)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio('#111815', FOCUS_FRAME_COLORS.focus.bg)).toBeGreaterThanOrEqual(4.5);
  });
});

describe('v2.0.20 StudySessionView — 화면 주변 전체 + 두꺼운 외곽 테두리 상태색', () => {
  const session = read('src/components/StudySessionView.tsx');

  it('타이머 상태로 초록/노랑을 고르고 화면을 고정 전체(viewport) 상태색으로 감싼다', () => {
    expect(session).toContain("import { getFocusFrameTheme, resolveFocusFrameState } from '../lib/focusFrame';");
    expect(session).toContain('resolveFocusFrameState({ phase: timer.phase, running: timer.running })');
    expect(session).toContain('getFocusFrameTheme(frameState)');
    // 뷰포트 전체를 덮는 고정 레이어 + 외곽 여백(4 = 16px, 데스크톱 8 = 32px)이 상태색 배경
    expect(session).toMatch(/<section[\s\S]*?fixed inset-0 z-40 overflow-y-auto p-4 transition-colors duration-300 sm:p-8/);
    expect(session).toContain('style={{ backgroundColor: frame.bg }}');
    expect(session).toContain('data-testid="focus-immersive"');
    expect(session).toContain('data-focus-frame={frame.state}');
    expect(session).toContain('data-focus-frame-color={frame.bg}');
  });

  it('두꺼운 테두리(border 3px + 3px 링 + 글로우)가 상태색으로 함께 바뀌고 부드럽게 전환된다', () => {
    expect(session).toContain('border-[3px]');
    expect(session).toContain('borderColor: frame.border');
    expect(session).toContain('boxShadow: `0 0 0 3px ${frame.border}, 0 0 32px 6px ${frame.glow}`');
    expect(session).toContain('transition-colors duration-300');
    expect(session).toContain('transition-[background-color,border-color,box-shadow] duration-300');
    // 깜빡임 방지: 상태 판정은 기존 타이머 running/phase 만 따른다 (새 setInterval 없음)
    expect(session).not.toContain('requestAnimationFrame');
  });

  it('카메라 프리뷰·타이머는 상태색 테두리 안쪽 어두운 카드에 그대로 있어 가리지 않는다', () => {
    const cardStart = session.indexOf('data-testid="focus-frame-card"');
    const cameraAt = session.indexOf('<StudyFocusCamera');
    const clockAt = session.indexOf('data-testid="timer-clock"');
    const cardEnd = session.indexOf('<StudyGuideSheet');
    expect(cardStart).toBeGreaterThan(-1);
    expect(cameraAt).toBeGreaterThan(cardStart);
    expect(clockAt).toBeGreaterThan(cameraAt);
    expect(cardEnd).toBeGreaterThan(clockAt);
    // 카드 자체는 어두운 배경·밝은 글씨 유지 (카메라 영상 위에 상태색 오버레이를 덮지 않는다)
    expect(session).toContain('bg-[#0D1110] px-4 pb-6 pt-5 text-[#F2F5F3]');
    // 상태색을 카메라/프리뷰 위에 얹는 오버레이 레이어가 없다
    expect(session).not.toMatch(/pointer-events-none[^"]*bg-\[#(16A34A|EAB308|22C55E|FACC15)\]/);
  });
});

describe('v2.0.20 SplashScreen — 첫 화면 소리 켜기 버튼 제거, 건너뛰기만 유지', () => {
  const splash = read('src/components/SplashScreen.tsx');

  it('소리 켜기/끄기 버튼·토글 상태·아이콘이 완전히 사라졌다', () => {
    expect(splash).not.toContain('소리 켜기');
    expect(splash).not.toContain('소리 끄기');
    expect(splash).not.toContain('splash-sound');
    expect(splash).not.toContain('toggleSound');
    expect(splash).not.toContain('SoundIcon');
    expect(splash).not.toContain('setMuted');
    expect(splash).not.toContain('aria-pressed');
  });

  it('건너뛰기 버튼은 우상단에 남고 무음 자동재생·세션 1회·안전장치·테마 선택은 그대로다', () => {
    expect(splash).toContain('data-testid="splash-skip"');
    expect(splash).toContain('건너뛰기');
    expect(splash).toContain('onClick={dismiss}');
    expect(splash).toMatch(/<video[\s\S]*?autoPlay[\s\S]*?playsInline[\s\S]*?\bmuted\b[\s\S]*?preload="auto"/);
    expect(splash).toContain('video.muted = true');
    expect(splash).toContain('SPLASH_MAX_MS');
    expect(splash).toContain('resolveSplashShow');
    expect(splash).toContain('detectSplashVariant');
    expect(splash).toContain('onEnded={dismiss}');
    expect(splash).toContain('onError={dismiss}');
    // 버튼은 건너뛰기 하나뿐이다
    const buttons = splash.match(/<button\b/g) ?? [];
    expect(buttons.length).toBe(1);
  });
});

describe('v2.0.20 버전 · 서비스워커', () => {
  it('APP_VERSION v2.0.20 · package 2.0.20 · sw.js 캐시 study-allowance-shell-v2.0.20', () => {
    expect(APP_VERSION).toBe('v2.0.20');
    expect(JSON.parse(read('package.json')).version).toBe('2.0.20');
    expect(JSON.parse(read('package-lock.json')).version).toBe('2.0.20');
    const sw = read('public/sw.js');
    expect(sw).toContain("study-allowance-shell-v2.0.20");
    expect(sw).not.toContain('study-allowance-shell-v2.0.19');
    // 기존 동작 유지 — Range 우회 · navigate 네트워크 우선 · notificationclick → 첫 화면
    expect(sw).toContain("req.headers.has('range')");
    expect(sw).toContain("req.mode === 'navigate'");
    expect(sw).toContain("addEventListener('notificationclick'");
    expect(sw).toContain("new URL('start', BASE_URL)");
    const core = sw.slice(sw.indexOf('const CORE'), sw.indexOf('];', sw.indexOf('const CORE')));
    expect(core).not.toContain('splash-');
  });
});

// ---------------------------------------------------------------------------
// v2.0.20 추가 지시 — 스쿼트 전체화면 + 무릎까지만 보여도 인식
// ---------------------------------------------------------------------------

/** 발목이 화면 밖(visibility 0)인 '무릎까지만' 정면 자세 랜드마크 (y 아래 방향) */
function kneeOnlyBody(opts: {
  shoulderY: number;
  hipY: number;
  kneeY: number;
  ankleVis?: number;
  kneeVis?: number;
}): PoseLandmark[] {
  const lm: PoseLandmark[] = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0 }));
  lm[POSE_LANDMARK.leftShoulder] = { x: 0.42, y: opts.shoulderY, visibility: 0.95 };
  lm[POSE_LANDMARK.rightShoulder] = { x: 0.58, y: opts.shoulderY, visibility: 0.95 };
  lm[POSE_LANDMARK.leftHip] = { x: 0.42, y: opts.hipY, visibility: 0.95 };
  lm[POSE_LANDMARK.rightHip] = { x: 0.58, y: opts.hipY, visibility: 0.95 };
  lm[POSE_LANDMARK.leftKnee] = { x: 0.42, y: opts.kneeY, visibility: opts.kneeVis ?? 0.95 };
  lm[POSE_LANDMARK.rightKnee] = { x: 0.58, y: opts.kneeY, visibility: opts.kneeVis ?? 0.95 };
  const ankleVis = opts.ankleVis ?? 0;
  lm[POSE_LANDMARK.leftAnkle] = { x: 0.42, y: 0.95, visibility: ankleVis };
  lm[POSE_LANDMARK.rightAnkle] = { x: 0.58, y: 0.95, visibility: ankleVis };
  return lm;
}

// 정면에서 본 자연스러운 자세: 몸통 길이(0.22)는 유지되고 무게중심만 내려간다
const KNEE_STAND = kneeOnlyBody({ shoulderY: 0.2, hipY: 0.42, kneeY: 0.72 });
const KNEE_DOWN = kneeOnlyBody({ shoulderY: 0.42, hipY: 0.64, kneeY: 0.7 });

describe('v2.0.20 스쿼트 — 발목 visibility 0(무릎까지만 보임)이어도 1회를 센다', () => {
  it('발목이 안 보이고 어깨·엉덩이·무릎만 보이면 knee 모드로 판정 재료를 만든다', () => {
    expect(hasFullBody(KNEE_STAND)).toBe(false);
    expect(hasKneeBody(KNEE_STAND)).toBe(true);
    const ratio = calcKneeOnlyThighRatio(KNEE_STAND);
    expect(ratio).not.toBeNull();
    expect(ratio as number).toBeGreaterThan(1.0); // 서 있음: 허벅지가 세로로 길다
    expect(calcKneeOnlyThighRatio(KNEE_DOWN) as number).toBeLessThan(0.5); // 앉음: 엉덩이가 무릎 높이까지 내려온다

    const r = evaluateSquatFrame(createSquatPoseState(), KNEE_STAND, 0);
    expect(r.mode).toBe('knee');
    expect(r.status).toBe('standing');
    expect(r.angle).toBeNull(); // 무릎 각도(발목 포함)는 못 구하지만 판정은 된다
    expect(r.angleLabel).toContain('무릎 높이');
  });

  it('서기 → 앉기 → 서기 가 발목 없이도 +1, 다시 반복하면 +2 로 쌓인다', () => {
    let s = createSquatPoseState();
    const r1 = evaluateSquatFrame(s, KNEE_STAND, 0);
    expect(r1.status).toBe('standing');
    expect(r1.counted).toBe(false);
    s = r1.state;

    const r2 = evaluateSquatFrame(s, KNEE_DOWN, 500);
    expect(r2.status).toBe('down');
    expect(r2.counted).toBe(false);
    expect(r2.cue).toBe(SQUAT_POSE_COPY.down);
    s = r2.state;

    const r3 = evaluateSquatFrame(s, KNEE_STAND, 1000);
    expect(r3.status).toBe('standing');
    expect(r3.counted).toBe(true);
    expect(r3.state.reps).toBe(1);
    s = r3.state;

    // 쿨다운(450ms) 뒤 다시 내려갔다 올라오면 한 번 더
    s = evaluateSquatFrame(s, KNEE_DOWN, 1700).state;
    const r4 = evaluateSquatFrame(s, KNEE_STAND, 2300);
    expect(r4.counted).toBe(true);
    expect(r4.state.reps).toBe(2);
  });

  it('오탐 방지 — 허리만 숙이거나 살짝 앉았다 펴는 것으로는 카운트되지 않는다', () => {
    let s = evaluateSquatFrame(createSquatPoseState(), KNEE_STAND, 0).state;
    expect(s.phase).toBe('standing');

    // 허리 숙임: 엉덩이는 그대로(0.42)이고 어깨·머리만 내려온 자세 → 엉덩이-무릎 수직거리는 그대로
    const bentOver = kneeOnlyBody({ shoulderY: 0.34, hipY: 0.42, kneeY: 0.72 });
    const b = evaluateSquatFrame(s, bentOver, 400);
    expect(b.status).not.toBe('down');
    expect(b.counted).toBe(false);
    s = b.state;

    // 얕은 굽힘(무게중심이 조금 내려온 정도, 기준 대비 73%) → 히스테리시스로 down 아님
    const shallow = kneeOnlyBody({ shoulderY: 0.28, hipY: 0.5, kneeY: 0.72 });
    const sh = evaluateSquatFrame(s, shallow, 900);
    expect(sh.status).toBe('standing');
    expect(sh.counted).toBe(false);
    s = sh.state;

    // 다시 서도 down 을 거친 적이 없으므로 0회
    const back = evaluateSquatFrame(s, KNEE_STAND, 1400);
    expect(back.counted).toBe(false);
    expect(back.state.reps).toBe(0);

    // 반대로 처음부터 앉은 자세로 시작하면 down 으로 들어가고, 일어날 때 1회
    let t = createSquatPoseState();
    const downFirst = evaluateSquatFrame(t, KNEE_DOWN, 2000);
    expect(downFirst.status).toBe('down');
    t = downFirst.state;
    const up = evaluateSquatFrame(t, KNEE_STAND, 2600);
    expect(up.counted).toBe(true);
    expect(up.state.reps).toBe(1);
  });

  it('무릎조차 안 보이면 카운트하지 않고 "무릎까지만 보이게 물러서 주세요" 안내만 돌려준다', () => {
    let s = evaluateSquatFrame(createSquatPoseState(), KNEE_STAND, 0).state;
    s = evaluateSquatFrame(s, KNEE_DOWN, 500).state;
    expect(s.phase).toBe('down');

    const noKnees = kneeOnlyBody({ shoulderY: 0.42, hipY: 0.64, kneeY: 0.7, kneeVis: 0.1 });
    const lost = evaluateSquatFrame(s, noKnees, 900);
    expect(lost.mode).toBe('none');
    expect(lost.status).toBe('no_body');
    expect(lost.counted).toBe(false);
    expect(lost.cue).toBe('무릎까지만 보이게 물러서 주세요');
    expect(lost.state.phase).toBe('idle');
    expect(lost.angleLabel).toBeNull();
    expect(SQUAT_POSE_COPY.noBody).toBe('무릎까지만 보이게 물러서 주세요');
    expect(SQUAT_POSE_COPY.noBody).not.toMatch(/전신|발끝/);

    // no_body 로 끊긴 뒤 다시 서도 down 이 풀렸으므로 카운트되지 않는다
    const back = evaluateSquatFrame(lost.state, KNEE_STAND, 1200);
    expect(back.counted).toBe(false);
    expect(back.state.reps).toBe(0);
  });

  it('전신(발목 포함)이 보이면 기존 무릎 각도 방식(full)을 그대로 쓴다', () => {
    const full = kneeOnlyBody({ shoulderY: 0.2, hipY: 0.42, kneeY: 0.72, ankleVis: 0.95 });
    expect(hasFullBody(full)).toBe(true);
    const r = evaluateSquatFrame(createSquatPoseState(), full, 0);
    expect(r.mode).toBe('full');
    expect(r.angle).not.toBeNull();
    expect(r.angleLabel).toMatch(/^무릎 \d+°$/);
  });

  it('스켈레톤은 발목이 안 보이면 어깨·엉덩이·무릎까지만 자연스럽게 그린다', () => {
    const transform = computeCoverTransform(640, 480, 390, 844);
    const segments = buildSkeletonSegments(KNEE_STAND, transform);
    const ids = segments.map((s) => s.id);
    expect(ids).toContain('shoulders');
    expect(ids).toContain('hips');
    expect(ids).toContain('torso');
    expect(ids).toContain('left-thigh');
    expect(ids).toContain('right-thigh');
    expect(ids).not.toContain('left-shin');
    expect(ids).not.toContain('right-shin');

    // 발목이 보이는 전신이면 정강이 선분도 그려진다
    const full = kneeOnlyBody({ shoulderY: 0.2, hipY: 0.42, kneeY: 0.72, ankleVis: 0.95 });
    const fullIds = buildSkeletonSegments(full, transform).map((s) => s.id);
    expect(fullIds).toContain('left-shin');
    expect(fullIds).toContain('right-shin');
  });
});

describe('v2.0.20 스쿼트 전체화면 — 공부 화면처럼 뷰포트 전체 몰입형 + 상태 테두리', () => {
  const panel = read('src/components/SquatPosturePanel.tsx');

  it('카메라 ON 실행 화면이 fixed inset-0 뷰포트 전체를 쓰고 카메라·스켈레톤이 화면을 채운다', () => {
    expect(panel).toContain('fixed inset-0 z-50 flex flex-col overflow-hidden');
    expect(panel).toContain("t('fullscreen')");
    // 카메라·캔버스가 전체화면 스테이지를 꽉 채운다
    expect(panel).toContain('absolute inset-0 h-full w-full scale-x-[-1] object-cover');
    expect(panel).toContain('pointer-events-none absolute inset-0 h-full w-full');
    // 상·하단 플로팅 오버레이는 안전영역을 지킨다
    expect(panel).toContain('env(safe-area-inset-top)');
    expect(panel).toContain('env(safe-area-inset-bottom)');
    expect(panel).toContain("t('pose-status')");
    expect(panel).toContain("t('active-progress')");
    expect(panel).toContain("t('camera-stop')");
    // 전체화면 블록(카메라 ON)이 먼저, 카메라 OFF 대기 카드가 뒤에 온다
    expect(panel.indexOf("t('fullscreen')")).toBeLessThan(panel.indexOf("t('camera-start')"));
    expect(panel.indexOf("t('camera-stop')")).toBeLessThan(panel.indexOf("t('camera-start')"));
  });

  it('인식 상태(서 있음/앉음/읽는 중 = 초록 · 미인식/준비 전 = 노랑) 외곽 테두리를 공부 화면과 같은 색으로 쓴다', () => {
    expect(panel).toContain("import { getFocusFrameTheme, resolveSquatFrameState } from '../lib/focusFrame';");
    expect(panel).toContain('resolveSquatFrameState(camera.poseStatus)');
    expect(panel).toContain('style={{ backgroundColor: frame.bg }}');
    expect(panel).toContain('borderColor: frame.border');
    expect(panel).toContain('data-squat-frame={frame.state}');
    expect(panel).toContain('border-[3px]');
    expect(panel).toContain('transition-colors duration-300');

    expect(resolveSquatFrameState('standing')).toBe('focus');
    expect(resolveSquatFrameState('down')).toBe('focus');
    expect(resolveSquatFrameState('idle')).toBe('focus');
    expect(resolveSquatFrameState('no_body')).toBe('idle');
    expect(resolveSquatFrameState(null)).toBe('idle');
    expect(getFocusFrameTheme(resolveSquatFrameState('no_body')).bg).toBe(FOCUS_FRAME_COLORS.idle.bg);
  });
});
