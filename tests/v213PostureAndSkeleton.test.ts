import { describe, expect, it } from 'vitest';
// @ts-expect-error -- @types/node 미설치(번들 의존성 없음). 테스트 런타임(vitest/node)에는 Node 내장 모듈이 있다
import { existsSync, readFileSync, statSync } from 'node:fs';
import { STUDY_GUIDE_COPY } from '../src/lib/studyGuide';
import type { PoseLandmark } from '../src/lib/squatPose';
import {
  SKELETON_BONES,
  SKELETON_COLORS,
  SKELETON_JOINT_INDICES,
  SKELETON_STYLE,
  buildSkeletonJoints,
  buildSkeletonSegments,
  centroidOfVisible,
  computeCoverTransform,
  computeHeadCircle,
  drawSquatSkeleton,
  hexToRgba,
  mapLandmarkToCanvas,
  skeletonColorForStatus,
} from '../src/lib/squatSkeleton';

const read = (path: string): string => readFileSync(path, 'utf8');
const stripComments = (src: string): string =>
  src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

interface ByteBuf {
  length: number;
  [index: number]: number;
  readUInt16BE(offset: number): number;
}

function jpegSize(buf: ByteBuf): { width: number; height: number } {
  let i = 2;
  while (i < buf.length - 8) {
    if (buf[i] !== 0xff) {
      i++;
      continue;
    }
    const marker = buf[i + 1];
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      i += 2;
      continue;
    }
    const len = buf.readUInt16BE(i + 2);
    if (marker >= 0xc0 && marker <= 0xc3) {
      return { height: buf.readUInt16BE(i + 5), width: buf.readUInt16BE(i + 7) };
    }
    i += 2 + len;
  }
  throw new Error('JPEG SOF marker not found');
}

/** 33개 랜드마크 — 서 있는 정면 자세(정규화 좌표) */
function standingLandmarks(): PoseLandmark[] {
  const lm: PoseLandmark[] = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0 }));
  lm[0] = { x: 0.5, y: 0.2, visibility: 0.99 }; // 코
  lm[2] = { x: 0.47, y: 0.18, visibility: 0.95 }; // 눈
  lm[5] = { x: 0.53, y: 0.18, visibility: 0.95 };
  lm[7] = { x: 0.42, y: 0.2, visibility: 0.9 }; // 귀
  lm[8] = { x: 0.58, y: 0.2, visibility: 0.9 };
  lm[11] = { x: 0.4, y: 0.36, visibility: 0.9 }; // 어깨
  lm[12] = { x: 0.6, y: 0.36, visibility: 0.9 };
  lm[13] = { x: 0.36, y: 0.46, visibility: 0.9 }; // 팔꿈치
  lm[14] = { x: 0.64, y: 0.46, visibility: 0.9 };
  lm[15] = { x: 0.34, y: 0.6, visibility: 0.9 }; // 손목
  lm[16] = { x: 0.66, y: 0.6, visibility: 0.9 };
  lm[23] = { x: 0.45, y: 0.55, visibility: 0.9 }; // 골반
  lm[24] = { x: 0.55, y: 0.55, visibility: 0.9 };
  lm[25] = { x: 0.45, y: 0.75, visibility: 0.9 }; // 무릎
  lm[26] = { x: 0.55, y: 0.75, visibility: 0.9 };
  lm[27] = { x: 0.45, y: 0.95, visibility: 0.9 }; // 발목
  lm[28] = { x: 0.55, y: 0.95, visibility: 0.9 };
  return lm;
}

interface RecordedCall {
  op: string;
  args: number[];
  style?: string;
  width?: number;
}

function makeMockCtx() {
  const calls: RecordedCall[] = [];
  const ctx = {
    _strokeStyle: '',
    _fillStyle: '',
    _lineWidth: 0,
    _lineCap: '',
    _lineJoin: '',
    get strokeStyle() {
      return this._strokeStyle;
    },
    set strokeStyle(v: string) {
      this._strokeStyle = v;
    },
    get fillStyle() {
      return this._fillStyle;
    },
    set fillStyle(v: string) {
      this._fillStyle = v;
    },
    get lineWidth() {
      return this._lineWidth;
    },
    set lineWidth(v: number) {
      this._lineWidth = v;
    },
    get lineCap() {
      return this._lineCap;
    },
    set lineCap(v: string) {
      this._lineCap = v;
    },
    get lineJoin() {
      return this._lineJoin;
    },
    set lineJoin(v: string) {
      this._lineJoin = v;
    },
    save() {
      calls.push({ op: 'save', args: [] });
    },
    restore() {
      calls.push({ op: 'restore', args: [] });
    },
    setTransform(a: number, b: number, c: number, d: number, e: number, f: number) {
      calls.push({ op: 'setTransform', args: [a, b, c, d, e, f] });
    },
    clearRect(x: number, y: number, w: number, h: number) {
      calls.push({ op: 'clearRect', args: [x, y, w, h] });
    },
    beginPath() {
      calls.push({ op: 'beginPath', args: [] });
    },
    moveTo(x: number, y: number) {
      calls.push({ op: 'moveTo', args: [x, y] });
    },
    lineTo(x: number, y: number) {
      calls.push({ op: 'lineTo', args: [x, y] });
    },
    arc(x: number, y: number, r: number, s: number, e: number) {
      calls.push({ op: 'arc', args: [x, y, r, s, e] });
    },
    stroke() {
      calls.push({ op: 'stroke', args: [], style: ctx._strokeStyle, width: ctx._lineWidth });
    },
    fill() {
      calls.push({ op: 'fill', args: [], style: ctx._fillStyle });
    },
  };
  return { ctx, calls };
}

describe('v2.0.13 추천 자세 — 약 50cm 실사 사진 4장 2×2(정면·측면 45° × 눈높이·낮은 거치대)', () => {
  it('문구가 통일됐다: 약 50cm 거리 · 정면 또는 측면 45° + 사진 라벨 4개', () => {
    expect(STUDY_GUIDE_COPY.postureAngle).toBe('약 50cm 거리 · 정면 또는 측면 45°');
    expect(STUDY_GUIDE_COPY.postureFrontLabel).toBe('정면 · 눈높이');
    expect(STUDY_GUIDE_COPY.postureSideLabel).toBe('측면 45° · 눈높이');
    expect(STUDY_GUIDE_COPY.postureLowFrontLabel).toBe('정면 · 낮은 거치대');
    expect(STUDY_GUIDE_COPY.postureLowSideLabel).toBe('측면 45° · 낮은 거치대');
    for (const src of [
      'src/lib/studyGuide.ts',
      'src/components/StudyGuideSheet.tsx',
      'src/components/StudyPostureDiagram.tsx',
      'src/pages/ChildStudyPage.tsx',
    ]) {
      expect(stripComments(read(src)), src).not.toContain('45°~90°');
    }
  });

  it('StudyPostureDiagram: 2×2 그리드(grid-cols-2 gap-2) · BASE_URL 경로 · alt · 미니멀 라벨 뱃지 · aspect-square object-cover object-top', () => {
    const src = read('src/components/StudyPostureDiagram.tsx');
    const code = stripComments(src);
    expect(code).toContain('grid grid-cols-2 gap-2');
    expect(code).toContain('import.meta.env.BASE_URL');
    for (const file of [
      'guide/study-pov-front-50cm.jpg',
      'guide/study-pov-side45-50cm.jpg',
      'guide/study-pov-low-front-50cm.jpg',
      'guide/study-pov-low-side45-50cm.jpg',
    ]) {
      expect(code, file).toContain(file);
    }
    expect(code).toContain('alt={photo.alt}');
    for (const key of ['postureFrontLabel', 'postureSideLabel', 'postureLowFrontLabel', 'postureLowSideLabel']) {
      expect(src, key).toContain(`label: STUDY_GUIDE_COPY.${key}`);
    }
    expect(code).toContain('aspect-square');
    expect(code).toContain('object-cover object-top');
    expect(code).toContain('rounded-2xl');
    expect(code).toContain('data-testid="study-posture-diagram"');
    expect(code).toContain('study-posture-photo-${photo.key}');
    expect(code).toContain('study-posture-label-${photo.key}');
    // v2.0.17 — 사진 프레임·라벨은 CSS 토큰 클래스(posture-photo / posture-label)로 칠한다
    expect(code).toContain('posture-photo');
    expect(code).toContain('posture-label');
    expect(code).not.toContain('dark:');
    expect(code).not.toContain('<svg');
    // 사진은 정확히 4장
    expect(src.split("file: 'guide/").length - 1).toBe(4);
    expect(src.split('label: STUDY_GUIDE_COPY.').length - 1).toBe(4);
  });

  it('실사 JPEG 4장이 public/guide 에 있고, 180KB 이하 · JPEG 매직 · 기대 해상도', () => {
    const files: [string, { width: number; height: number }][] = [
      ['public/guide/study-pov-front-50cm.jpg', { width: 960, height: 540 }],
      ['public/guide/study-pov-side45-50cm.jpg', { width: 960, height: 720 }],
      ['public/guide/study-pov-low-front-50cm.jpg', { width: 864, height: 1152 }],
      ['public/guide/study-pov-low-side45-50cm.jpg', { width: 864, height: 1152 }],
    ];
    for (const [path, expected] of files) {
      expect(existsSync(path), path).toBe(true);
      const buf = readFileSync(path) as ByteBuf;
      expect(buf[0]).toBe(0xff);
      expect(buf[1]).toBe(0xd8);
      expect(jpegSize(buf)).toEqual(expected);
      expect(statSync(path).size).toBeLessThanOrEqual(180 * 1024);
      expect(statSync(path).size).toBeGreaterThan(50 * 1024);
    }
  });

  it('StudyGuideSheet 와 ChildStudyPage 촬영 안내 카드가 새 문구·사진 컴포넌트를 쓰고, 시트 여백이 컴팩트하다', () => {
    const sheet = read('src/components/StudyGuideSheet.tsx');
    expect(sheet).toContain('StudyPostureDiagram');
    expect(sheet).toContain('STUDY_GUIDE_COPY.postureAngle');
    expect(sheet).toContain('space-y-3 overflow-y-auto');
    expect(sheet).toContain('pb-5 pt-2.5');
    expect(sheet).not.toContain('space-y-5 overflow-y-auto');
    const page = read('src/pages/ChildStudyPage.tsx');
    expect(page).toContain('STUDY_GUIDE_COPY.postureAngle');
    expect(page).toContain('data-testid="home-guide-posture"');
  });
});

describe('v2.0.13 졸라맨 스켈레톤 — 좌표 보정(object-cover) · 미러링 · 머리 원 · 상태 색', () => {
  it('computeCoverTransform: 640×480 영상이 342×320 스테이지에 object-cover 로 채워질 때 가운데 크롭', () => {
    const t = computeCoverTransform(640, 480, 342, 320);
    expect(t.scale).toBeCloseTo(320 / 480, 6);
    expect(t.drawWidth).toBeCloseTo(640 * (320 / 480), 6);
    expect(t.drawHeight).toBeCloseTo(320, 6);
    expect(t.offsetX).toBeCloseTo((342 - 640 * (320 / 480)) / 2, 6);
    expect(t.offsetX).toBeLessThan(0); // 좌우가 잘린다
    expect(t.offsetY).toBeCloseTo(0, 6);
  });

  it('computeCoverTransform: 세로로 긴 캔버스에서는 위아래를 자르고, 비율이 같으면 잘림 0', () => {
    const tall = computeCoverTransform(640, 480, 300, 400);
    expect(tall.scale).toBeCloseTo(400 / 480, 6);
    expect(tall.drawWidth).toBeCloseTo(640 * (400 / 480), 6);
    expect(tall.offsetY).toBeCloseTo(0, 6);
    expect(tall.offsetX).toBeCloseTo((300 - (640 * 400) / 480) / 2, 6);
    expect(tall.offsetX).toBeLessThan(0);

    const same = computeCoverTransform(640, 480, 320, 240);
    expect(same.offsetX).toBeCloseTo(0, 6);
    expect(same.offsetY).toBeCloseTo(0, 6);
    // 0/비정상 크기도 0 나눗셈 없이 처리
    expect(Number.isFinite(computeCoverTransform(0, 0, 0, 0).scale)).toBe(true);
  });

  it('mapLandmarkToCanvas: 전면 미러링(기본)은 x 를 1-x 로 뒤집고 y 는 그대로', () => {
    const t = computeCoverTransform(640, 480, 342, 320);
    const lm = { x: 0.2, y: 0.3 };
    const mirrored = mapLandmarkToCanvas(lm, t, { mirrored: true });
    expect(mirrored.x).toBeCloseTo(t.offsetX + 0.8 * t.drawWidth, 6);
    expect(mirrored.y).toBeCloseTo(0.3 * t.drawHeight, 6);
    const plain = mapLandmarkToCanvas(lm, t, { mirrored: false });
    expect(plain.x).toBeCloseTo(t.offsetX + 0.2 * t.drawWidth, 6);
    // 기본값은 미러링
    expect(mapLandmarkToCanvas(lm, t).x).toBeCloseTo(mirrored.x, 6);
  });

  it('상태 색: standing/idle → #34D399 · down/squatting → #FBBF24 · no_body/null → null', () => {
    expect(skeletonColorForStatus('standing')).toBe('#34D399');
    expect(skeletonColorForStatus('idle')).toBe('#34D399');
    expect(skeletonColorForStatus('down')).toBe('#FBBF24');
    expect(skeletonColorForStatus('squatting')).toBe('#FBBF24');
    expect(skeletonColorForStatus('no_body')).toBeNull();
    expect(skeletonColorForStatus(null)).toBeNull();
    expect(skeletonColorForStatus(undefined)).toBeNull();
    expect(SKELETON_COLORS.standing).toBe('#34D399');
    expect(SKELETON_COLORS.squatting).toBe('#FBBF24');
    expect(SKELETON_STYLE.lineWidth).toBeGreaterThanOrEqual(3);
    expect(SKELETON_STYLE.lineWidth).toBeLessThanOrEqual(4);
  });

  it('buildSkeletonSegments: 어깨선·골반선·양팔·양다리·몸통 중심선을 모두 연결한다', () => {
    const lm = standingLandmarks();
    const t = computeCoverTransform(640, 480, 342, 320);
    const segs = buildSkeletonSegments(lm, t, { mirrored: true });
    const ids = segs.map((s) => s.id);
    for (const id of [
      'shoulders',
      'hips',
      'left-upper-arm',
      'left-forearm',
      'right-upper-arm',
      'right-forearm',
      'left-thigh',
      'left-shin',
      'right-thigh',
      'right-shin',
      'torso',
    ]) {
      expect(ids, id).toContain(id);
    }
    expect(new Set(ids).size).toBe(ids.length);

    // 어깨선은 11(0.4)→12(0.6) 를 미러링한 좌표
    const shoulders = segs.find((s) => s.id === 'shoulders')!;
    const s11 = mapLandmarkToCanvas(lm[11], t, { mirrored: true });
    const s12 = mapLandmarkToCanvas(lm[12], t, { mirrored: true });
    expect(shoulders.from.x).toBeCloseTo(s11.x, 6);
    expect(shoulders.from.y).toBeCloseTo(s11.y, 6);
    expect(shoulders.to.x).toBeCloseTo(s12.x, 6);
    expect(shoulders.to.y).toBeCloseTo(s12.y, 6);

    // 몸통 중심선: 어깨 중앙 → 골반 중앙
    const torso = segs.find((s) => s.id === 'torso')!;
    const shMid = centroidOfVisible(lm, [11, 12], t, { mirrored: true })!;
    const hipMid = centroidOfVisible(lm, [23, 24], t, { mirrored: true })!;
    expect(torso.from.x).toBeCloseTo(shMid.x, 6);
    expect(torso.from.y).toBeCloseTo(shMid.y, 6);
    expect(torso.to.x).toBeCloseTo(hipMid.x, 6);
    expect(torso.to.y).toBeCloseTo(hipMid.y, 6);
  });

  it('visibility 필터: 0.45 미만 관절이 끝인 뼈대·관절 점은 그리지 않는다', () => {
    const t = computeCoverTransform(640, 480, 342, 320);

    // 왼쪽 엉덩이(23)가 안 보이면 왼쪽 허벅지가 빠진다 — 무릎·발목은 보이므로 정강이는 남는다
    const hiddenHip = standingLandmarks();
    hiddenHip[23] = { ...hiddenHip[23], visibility: 0.2 };
    const segs1 = buildSkeletonSegments(hiddenHip, t).map((s) => s.id);
    expect(segs1).not.toContain('left-thigh');
    expect(segs1).toContain('left-shin');
    expect(segs1).toContain('right-thigh');
    expect(segs1).toContain('right-shin');

    // 왼쪽 무릎(25)이 안 보이면 왼쪽 허벅지·정강이가 둘 다 빠진다
    const hiddenKnee = standingLandmarks();
    hiddenKnee[25] = { ...hiddenKnee[25], visibility: 0.2 };
    const segsKnee = buildSkeletonSegments(hiddenKnee, t).map((s) => s.id);
    expect(segsKnee).not.toContain('left-thigh');
    expect(segsKnee).not.toContain('left-shin');
    expect(segsKnee).toContain('right-thigh');
    expect(segsKnee).toContain('right-shin');

    // 왼손목(15)이 안 보이면 왼쪽 아래팔만 빠지고 왼쪽 위팔은 남는다
    const hiddenWrist = standingLandmarks();
    hiddenWrist[15] = { ...hiddenWrist[15], visibility: 0.1 };
    const segs2 = buildSkeletonSegments(hiddenWrist, t).map((s) => s.id);
    expect(segs2).toContain('left-upper-arm');
    expect(segs2).not.toContain('left-forearm');

    // 관절 점은 visibility ≥ 0.45 인 것만
    const joints = buildSkeletonJoints(hiddenWrist, t);
    expect(joints.map((j) => j.index)).not.toContain(15);
    expect(joints.map((j) => j.index)).toContain(13);
    expect(joints).toHaveLength(SKELETON_JOINT_INDICES.length - 1);
    expect(SKELETON_BONES.length).toBe(10);

    // 아무도 안 보이면 빈 배열
    const none = standingLandmarks().map(() => ({ x: 0.5, y: 0.5, visibility: 0 }));
    expect(buildSkeletonSegments(none, t)).toEqual([]);
    expect(buildSkeletonJoints(none, t)).toEqual([]);
    expect(computeHeadCircle(none, t)).toBeNull();
  });

  it('computeHeadCircle: 코 중심 + 양 귀 거리 × 0.62 반지름, 귀가 안 보이면 눈 거리로 폴백', () => {
    const lm = standingLandmarks();
    const t = computeCoverTransform(640, 480, 342, 320);
    const head = computeHeadCircle(lm, t, { mirrored: true })!;
    const nose = mapLandmarkToCanvas(lm[0], t, { mirrored: true });
    const ear7 = mapLandmarkToCanvas(lm[7], t, { mirrored: true });
    const ear8 = mapLandmarkToCanvas(lm[8], t, { mirrored: true });
    const earDist = Math.hypot(ear8.x - ear7.x, ear8.y - ear7.y);
    expect(head.cx).toBeCloseTo(nose.x, 6);
    expect(head.cy).toBeCloseTo(nose.y, 6);
    expect(head.r).toBeCloseTo(earDist * 0.62, 5);

    // 귀가 안 보임 → 양 눈(2·5) 거리 × 1.35
    const noEars = standingLandmarks();
    noEars[7] = { ...noEars[7], visibility: 0.1 };
    noEars[8] = { ...noEars[8], visibility: 0.1 };
    const eyeHead = computeHeadCircle(noEars, t, { mirrored: true })!;
    const eye2 = mapLandmarkToCanvas(noEars[2], t, { mirrored: true });
    const eye5 = mapLandmarkToCanvas(noEars[5], t, { mirrored: true });
    const eyeDist = Math.hypot(eye5.x - eye2.x, eye5.y - eye2.y);
    expect(eyeHead.r).toBeCloseTo(eyeDist * 1.35, 5);

    // 귀·눈·코가 안 보이고 어깨만 보임 → 어깨 거리 × 0.32, 어깨 중점 위쪽에 원 중심
    const onlyShoulders = standingLandmarks();
    for (const i of [0, 2, 5, 7, 8]) onlyShoulders[i] = { ...onlyShoulders[i], visibility: 0.05 };
    const shHead = computeHeadCircle(onlyShoulders, t, { mirrored: true })!;
    const sh11 = mapLandmarkToCanvas(onlyShoulders[11], t, { mirrored: true });
    const sh12 = mapLandmarkToCanvas(onlyShoulders[12], t, { mirrored: true });
    const shDist = Math.hypot(sh12.x - sh11.x, sh12.y - sh11.y);
    expect(shHead.r).toBeCloseTo(shDist * 0.32, 5);
    expect(shHead.cy).toBeLessThan((sh11.y + sh12.y) / 2);
  });

  it('hexToRgba: #34D399 → rgba(52, 211, 153, a)', () => {
    expect(hexToRgba('#34D399', 0.16)).toBe('rgba(52, 211, 153, 0.16)');
    expect(hexToRgba('#FBBF24', 0.5)).toBe('rgba(251, 191, 36, 0.5)');
  });

  it('drawSquatSkeleton: standing 이면 에메랄드 얼굴 원(눈 2점)+뼈대+관절 점, 매 프레임 먼저 clearRect', () => {
    const lm = standingLandmarks();
    const { ctx, calls } = makeMockCtx();
    const width = 342;
    const height = 320;
    const dpr = 2;
    const result = drawSquatSkeleton(ctx as unknown as CanvasRenderingContext2D, lm, {
      status: 'standing',
      videoWidth: 640,
      videoHeight: 480,
      width,
      height,
      pixelWidth: width * dpr,
      pixelHeight: height * dpr,
      dpr,
      mirrored: true,
    });

    expect(result.drawn).toBe(true);
    expect(result.color).toBe('#34D399');
    // 먼저 clearRect, 그 다음 dpr 배율로 setTransform
    const clearIdx = calls.findIndex((c) => c.op === 'clearRect');
    expect(clearIdx).toBeGreaterThan(-1);
    expect(calls[clearIdx].args).toEqual([0, 0, width * dpr, height * dpr]);
    expect(calls.findIndex((c) => c.op === 'setTransform')).toBeLessThan(clearIdx);
    expect(calls.some((c) => c.op === 'setTransform' && c.args[0] === dpr && c.args[3] === dpr)).toBe(true);

    // 스트로크 색: 밑선(어두운 rgba) + 상태 색 #34D399 만, 앰버 없음
    const strokeStyles = new Set(calls.filter((c) => c.op === 'stroke').map((c) => c.style));
    expect(strokeStyles.has('#34D399')).toBe(true);
    expect(strokeStyles.has('#FBBF24')).toBe(false);
    expect(strokeStyles.has(SKELETON_STYLE.underlay)).toBe(true);
    expect(strokeStyles.has(SKELETON_STYLE.jointRing)).toBe(true);

    // 머리 원 arc 가 계산값과 일치
    const t = computeCoverTransform(640, 480, width, height);
    const head = computeHeadCircle(lm, t, { mirrored: true })!;
    const headArc = calls.find((c) => c.op === 'arc' && Math.abs(c.args[2] - head.r) < 1e-6 && Math.abs(c.args[0] - head.cx) < 1e-6);
    expect(headArc).toBeTruthy();
    // 머리 원은 한 번의 arc + 반투명 채움 + 밑선·상태 색 두 번의 테두리로 그려진다
    const headArcs = calls.filter((c) => c.op === 'arc' && Math.abs(c.args[2] - head.r) < 1e-6);
    expect(headArcs).toHaveLength(1);
    const headFill = calls.filter((c) => c.op === 'fill' && c.style === hexToRgba('#34D399', SKELETON_STYLE.headFillAlpha));
    expect(headFill).toHaveLength(1);
    const headRingStrokes = calls.filter(
      (c) => c.op === 'stroke' && (c.style === SKELETON_STYLE.underlay || c.style === '#34D399') && c.width === SKELETON_STYLE.headStrokeWidth,
    );
    expect(headRingStrokes).toHaveLength(1); // 상태 색 머리 테두리 3px
    const headUnderlayStroke = calls.filter(
      (c) => c.op === 'stroke' && c.style === SKELETON_STYLE.underlay && c.width === SKELETON_STYLE.headStrokeWidth + 2.5,
    );
    expect(headUnderlayStroke).toHaveLength(1);

    // 눈(2·5) 점 2개: 눈 반지름 arc
    const eyeArcs = calls.filter((c) => c.op === 'arc' && Math.abs(c.args[2] - SKELETON_STYLE.eyeRadius) < 1e-6);
    expect(eyeArcs).toHaveLength(2);
    const eye2 = mapLandmarkToCanvas(lm[2], t, { mirrored: true });
    expect(eyeArcs.some((c) => Math.abs(c.args[0] - eye2.x) < 1e-6 && Math.abs(c.args[1] - eye2.y) < 1e-6)).toBe(true);

    // 관절 점: 보이는 12개 모두 + 흰 테두리
    const jointArcs = calls.filter((c) => c.op === 'arc' && Math.abs(c.args[2] - SKELETON_STYLE.jointRadius) < 1e-6);
    expect(jointArcs).toHaveLength(SKELETON_JOINT_INDICES.length);

    // 첫 뼈대(어깨선)는 미러링·object-cover 보정된 좌표로 그려진다
    const s11 = mapLandmarkToCanvas(lm[11], t, { mirrored: true });
    const s12 = mapLandmarkToCanvas(lm[12], t, { mirrored: true });
    const moveTos = calls.filter((c) => c.op === 'moveTo');
    expect(moveTos.some((c) => Math.abs(c.args[0] - s11.x) < 1e-6 && Math.abs(c.args[1] - s11.y) < 1e-6)).toBe(true);
    expect(moveTos.some((c) => Math.abs(c.args[0] - s12.x) < 1e-6 && Math.abs(c.args[1] - s12.y) < 1e-6)).toBe(true);

    expect(result.joints).toBe(SKELETON_JOINT_INDICES.length);
    expect(result.segments).toBe(12); // 뼈대 10 + 몸통 1 + 목 1
  });

  it('drawSquatSkeleton: down/squatting 이면 엠버 #FBBF24, no_body·랜드마크 없음이면 비우기만 한다', () => {
    const lm = standingLandmarks();
    const { ctx, calls } = makeMockCtx();
    const base = { videoWidth: 640, videoHeight: 480, width: 342, height: 320, pixelWidth: 684, pixelHeight: 640, dpr: 2, mirrored: true };

    const down = drawSquatSkeleton(ctx as unknown as CanvasRenderingContext2D, lm, { ...base, status: 'down' });
    expect(down.drawn).toBe(true);
    expect(down.color).toBe('#FBBF24');
    const downStrokes = new Set(calls.filter((c) => c.op === 'stroke').map((c) => c.style));
    expect(downStrokes.has('#FBBF24')).toBe(true);
    expect(downStrokes.has('#34D399')).toBe(false);

    // no_body: 캔버스 비우기만, 그리기 없음
    const c2 = makeMockCtx();
    const noBody = drawSquatSkeleton(c2.ctx as unknown as CanvasRenderingContext2D, lm, { ...base, status: 'no_body' });
    expect(noBody.drawn).toBe(false);
    expect(noBody.color).toBeNull();
    expect(c2.calls.filter((c) => c.op === 'clearRect')).toHaveLength(1);
    expect(c2.calls.some((c) => c.op === 'stroke' || c.op === 'arc' || c.op === 'fill')).toBe(false);

    // 랜드마크 없음: 비우기만
    const c3 = makeMockCtx();
    const gone = drawSquatSkeleton(c3.ctx as unknown as CanvasRenderingContext2D, null, { ...base, status: 'standing' });
    expect(gone.drawn).toBe(false);
    expect(c3.calls.filter((c) => c.op === 'clearRect')).toHaveLength(1);
    expect(c3.calls.some((c) => c.op === 'stroke' || c.op === 'arc')).toBe(false);
    // restore 는 항상 호출
    expect(c3.calls.some((c) => c.op === 'restore')).toBe(true);
  });

  it('스쿼트 훅·패널: 판독 status 를 스켈레톤에 넘기고, video object-cover + 미러 + 캔버스 오버레이', () => {
    const hook = read('src/lib/useSquatPoseCamera.ts');
    expect(hook).toContain("from './squatSkeleton'");
    expect(hook).toContain('drawSquatSkeleton(ctx, landmarks,');
    expect(hook).toContain('status: poseStatus');
    expect(hook).toContain('drawSkeleton(landmarks, result.status)');
    expect(hook).toContain('mirrored: true');

    const panel = read('src/components/SquatPosturePanel.tsx');
    expect(panel).toContain('scale-x-[-1] object-cover');
    expect(panel).toContain("t('skeleton-canvas')");
    expect(panel).toContain('pointer-events-none absolute inset-0 h-full w-full');
  });
});
