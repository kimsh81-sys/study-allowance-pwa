// 공부하면 용돈줌 — 스쿼트 카메라 졸라맨(스틱맨) 스켈레톤 오버레이 v2.0.13
//
// · PoseLandmarker 가 돌려주는 33개 랜드마크를 카메라 <video> 위 <canvas> 에
//   "얼굴 원 + 몸통 중심선 + 팔·다리 관절 뼈대" 졸라맨으로 그린다.
// · 좌표 보정: <video> 는 object-cover 로 잘려 보이므로 computeCoverTransform 으로
//   잘림(offset)·배율을 맞추고, 전면 카메라 미러링(scaleX(-1))에 맞춰 x 를 뒤집는다.
// · 상태 색: 서 있음/대기 = 에메랄드 #34D399 · 스쿼트 내려감 = 엠버 #FBBF24 · 전신 미감지 = 캔버스만 비움.
// · 이 파일의 순수 기하·색 로직은 단위 테스트(tests/v213PostureAndSkeleton.test.ts)로 검증한다.
import type { PoseLandmark, SquatPhase, SquatPoseStatus } from './squatPose';

export type SkeletonStatus = SquatPoseStatus | SquatPhase | 'squatting';

export const SKELETON_VISIBILITY_MIN = 0.45;

export const SKELETON_COLORS = {
  /** 서 있음 · 대기 */
  standing: '#34D399',
  /** 스쿼트 내려감(앉음) */
  squatting: '#FBBF24',
} as const;

export const SKELETON_STYLE = {
  lineWidth: 3.5,
  underlayWidth: 6,
  underlay: 'rgba(13, 17, 16, 0.45)',
  headStrokeWidth: 3,
  headFillAlpha: 0.16,
  jointRadius: 4.2,
  jointRingWidth: 1.8,
  jointRing: '#FFFFFF',
  eyeRadius: 2.4,
  /** 머리 반지름 보정 — 양 귀 거리(≈ 머리 폭)의 절반보다 살짝 넉넉하게 */
  earRadiusFactor: 0.62,
  /** 양 눈 거리(≈ 눈동자 간격) 기반 머리 반지름 보정 */
  eyeRadiusFactor: 1.35,
  /** 어깨 거리 기반 머리 반지름 보정 */
  shoulderRadiusFactor: 0.32,
} as const;

export interface CanvasPoint {
  x: number;
  y: number;
}

export interface CoverTransform {
  scale: number;
  drawWidth: number;
  drawHeight: number;
  offsetX: number;
  offsetY: number;
}

export interface HeadCircle {
  cx: number;
  cy: number;
  r: number;
}

export interface SkeletonSegment {
  id: string;
  from: CanvasPoint;
  to: CanvasPoint;
}

export interface SkeletonJoint {
  index: number;
  point: CanvasPoint;
}

export interface SkeletonGeometryOptions {
  /** 전면 카메라 미러링(기본 true) */
  mirrored?: boolean;
  visibilityMin?: number;
}

/** 상태 → 졸라맨 선 색. 전신 미감지(no_body)·없음은 null(캔버스를 비운다) */
export function skeletonColorForStatus(status: SkeletonStatus | null | undefined): string | null {
  if (!status || status === 'no_body') return null;
  if (status === 'down' || status === 'squatting') return SKELETON_COLORS.squatting;
  return SKELETON_COLORS.standing;
}

/** #RRGGBB → rgba(r, g, b, alpha) */
export function hexToRgba(hex: string, alpha: number): string {
  const h = hex.replace('#', '');
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function visibilityOf(lm: PoseLandmark | undefined): number {
  if (!lm) return 0;
  return typeof lm.visibility === 'number' && Number.isFinite(lm.visibility) ? lm.visibility : 1;
}

function isVisible(lm: PoseLandmark | undefined, min: number): lm is PoseLandmark {
  return !!lm && visibilityOf(lm) >= min;
}

/**
 * `<video>` 가 CSS object-cover 로 렌더될 때의 배율·그리기 크기·잘림 오프셋.
 * 영상 비율과 캔버스 비율 중 더 크게 채워야 하는 쪽(최대 배율)으로 맞추고 가운데 정렬한다.
 */
export function computeCoverTransform(
  videoWidth: number,
  videoHeight: number,
  canvasWidth: number,
  canvasHeight: number,
): CoverTransform {
  const vw = Number.isFinite(videoWidth) && videoWidth > 0 ? videoWidth : 1;
  const vh = Number.isFinite(videoHeight) && videoHeight > 0 ? videoHeight : 1;
  const cw = Number.isFinite(canvasWidth) && canvasWidth > 0 ? canvasWidth : 1;
  const ch = Number.isFinite(canvasHeight) && canvasHeight > 0 ? canvasHeight : 1;
  const scale = Math.max(cw / vw, ch / vh);
  const drawWidth = vw * scale;
  const drawHeight = vh * scale;
  return {
    scale,
    drawWidth,
    drawHeight,
    offsetX: (cw - drawWidth) / 2,
    offsetY: (ch - drawHeight) / 2,
  };
}

/** 정규화 랜드마크(0~1) → object-cover 캔버스 좌표. mirrored 면 x 를 좌우 반전한다 */
export function mapLandmarkToCanvas(
  lm: Pick<PoseLandmark, 'x' | 'y'>,
  transform: CoverTransform,
  options: { mirrored?: boolean } = {},
): CanvasPoint {
  const mirrored = options.mirrored !== false;
  const nx = mirrored ? 1 - lm.x : lm.x;
  return {
    x: transform.offsetX + nx * transform.drawWidth,
    y: transform.offsetY + lm.y * transform.drawHeight,
  };
}

function midpoint(a: CanvasPoint, b: CanvasPoint): CanvasPoint {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

function distance(a: CanvasPoint, b: CanvasPoint): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/** 졸라맨 뼈대 연결(어깨선·골반선·양팔·양다리) — 화면에 그릴 순서 */
export const SKELETON_BONES: readonly (readonly [number, number, string])[] = [
  [11, 12, 'shoulders'],
  [23, 24, 'hips'],
  [11, 13, 'left-upper-arm'],
  [13, 15, 'left-forearm'],
  [12, 14, 'right-upper-arm'],
  [14, 16, 'right-forearm'],
  [23, 25, 'left-thigh'],
  [25, 27, 'left-shin'],
  [24, 26, 'right-thigh'],
  [26, 28, 'right-shin'],
];

/** 관절 점으로 찍을 랜드마크(어깨·팔꿈치·손목·골반·무릎·발목) */
export const SKELETON_JOINT_INDICES: readonly number[] = [11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28];

/** 눈(2·5) 랜드마크 */
export const SKELETON_EYE_INDICES: readonly number[] = [2, 5];
/** 귀(8=왼귀, 7=오른귀) 랜드마크 */
export const SKELETON_EAR_INDICES: readonly number[] = [8, 7];

function visiblePoint(
  landmarks: PoseLandmark[] | null | undefined,
  index: number,
  transform: CoverTransform,
  options: SkeletonGeometryOptions,
): CanvasPoint | null {
  const min = options.visibilityMin ?? SKELETON_VISIBILITY_MIN;
  if (!landmarks) return null;
  const lm = landmarks[index];
  if (!isVisible(lm, min)) return null;
  return mapLandmarkToCanvas(lm, transform, { mirrored: options.mirrored });
}

/** 보이는 관절들의 평균 위치(없으면 null) */
export function centroidOfVisible(
  landmarks: PoseLandmark[] | null | undefined,
  indices: readonly number[],
  transform: CoverTransform,
  options: SkeletonGeometryOptions = {},
): CanvasPoint | null {
  const pts = indices
    .map((i) => visiblePoint(landmarks, i, transform, options))
    .filter((p): p is CanvasPoint => p !== null);
  if (pts.length === 0) return null;
  const sum = pts.reduce((acc, p) => ({ x: acc.x + p.x, y: acc.y + p.y }), { x: 0, y: 0 });
  return { x: sum.x / pts.length, y: sum.y / pts.length };
}

/**
 * 뼈대 선분 목록.
 * · 어깨선(11-12)·골반선(23-24) · 양팔(11-13-15 / 12-14-16) · 양다리(23-25-27 / 24-26-28)
 * · 몸통 중심선: 어깨 중앙 → 골반 중앙
 * · 양 끝 관절이 모두 visibility ≥ min 인 선분만 그린다.
 */
export function buildSkeletonSegments(
  landmarks: PoseLandmark[] | null | undefined,
  transform: CoverTransform,
  options: SkeletonGeometryOptions = {},
): SkeletonSegment[] {
  if (!landmarks || landmarks.length === 0) return [];
  const segments: SkeletonSegment[] = [];
  for (const [a, b, id] of SKELETON_BONES) {
    const from = visiblePoint(landmarks, a, transform, options);
    const to = visiblePoint(landmarks, b, transform, options);
    if (from && to) segments.push({ id, from, to });
  }
  const shoulderCenter = centroidOfVisible(landmarks, [11, 12], transform, options);
  const hipCenter = centroidOfVisible(landmarks, [23, 24], transform, options);
  if (shoulderCenter && hipCenter) {
    segments.push({ id: 'torso', from: shoulderCenter, to: hipCenter });
  }
  return segments;
}

/** visibility ≥ min 인 관절 점 목록 */
export function buildSkeletonJoints(
  landmarks: PoseLandmark[] | null | undefined,
  transform: CoverTransform,
  options: SkeletonGeometryOptions = {},
): SkeletonJoint[] {
  if (!landmarks || landmarks.length === 0) return [];
  const joints: SkeletonJoint[] = [];
  for (const index of SKELETON_JOINT_INDICES) {
    const point = visiblePoint(landmarks, index, transform, options);
    if (point) joints.push({ index, point });
  }
  return joints;
}

/**
 * 얼굴(머리) 원 계산.
 * · 중심: 코(0) 우선 → 양 귀 중점 → 양 눈 중점 → 어깨 중점 위쪽
 * · 반지름: 양 귀(7·8) 거리 × 0.62 → 양 눈(2·5) 거리 × 1.35 → 어깨(11·12) 거리 × 0.32
 * 보이는 단서가 없으면 null(머리 원을 그리지 않는다).
 */
export function computeHeadCircle(
  landmarks: PoseLandmark[] | null | undefined,
  transform: CoverTransform,
  options: SkeletonGeometryOptions = {},
): HeadCircle | null {
  if (!landmarks || landmarks.length === 0) return null;
  const nose = visiblePoint(landmarks, 0, transform, options);
  const earLeft = visiblePoint(landmarks, SKELETON_EAR_INDICES[0], transform, options);
  const earRight = visiblePoint(landmarks, SKELETON_EAR_INDICES[1], transform, options);
  const eyeLeft = visiblePoint(landmarks, 2, transform, options);
  const eyeRight = visiblePoint(landmarks, 5, transform, options);
  const shoulderLeft = visiblePoint(landmarks, 11, transform, options);
  const shoulderRight = visiblePoint(landmarks, 12, transform, options);

  let radius = 0;
  let center: CanvasPoint | null = null;

  if (earLeft && earRight) {
    center = midpoint(earLeft, earRight);
    radius = distance(earLeft, earRight) * SKELETON_STYLE.earRadiusFactor;
  } else if (eyeLeft && eyeRight) {
    center = midpoint(eyeLeft, eyeRight);
    radius = distance(eyeLeft, eyeRight) * SKELETON_STYLE.eyeRadiusFactor;
  } else if (shoulderLeft && shoulderRight) {
    const shoulderMid = midpoint(shoulderLeft, shoulderRight);
    radius = distance(shoulderLeft, shoulderRight) * SKELETON_STYLE.shoulderRadiusFactor;
    center = { x: shoulderMid.x, y: shoulderMid.y - radius * 1.6 };
  }

  if (nose) center = nose;
  if (!center || !(radius > 0)) return null;

  const maxRadius = Math.max(transform.drawWidth, transform.drawHeight) * 0.5;
  radius = Math.max(4, Math.min(radius, maxRadius));
  return { cx: center.x, cy: center.y, r: radius };
}

export interface DrawSquatSkeletonOptions {
  /** evaluateSquatFrame 의 status — standing/idle = 에메랄드, down/squatting = 엠버, no_body = 비움 */
  status: SkeletonStatus | null | undefined;
  videoWidth: number;
  videoHeight: number;
  /** 오버레이 캔버스의 CSS 크기(px) */
  width: number;
  height: number;
  /** 캔버스 백킹 스토어 크기(px) = CSS 크기 × dpr */
  pixelWidth: number;
  pixelHeight: number;
  dpr?: number;
  mirrored?: boolean;
  visibilityMin?: number;
}

export interface SkeletonDrawResult {
  drawn: boolean;
  color: string | null;
  segments: number;
  joints: number;
  head: HeadCircle | null;
}

/**
 * 졸라맨 스켈레톤을 캔버스에 그린다 (항상 먼저 캔버스를 비운다).
 * · 전신 미감지(no_body)·랜드마크 없음 → 비우기만 하고 끝낸다(고정 그림 남기지 않음).
 * · 반환값은 이번 프레임에 실제로 그린 색·선분·관절 수(테스트·검증용).
 */
export function drawSquatSkeleton(
  ctx: CanvasRenderingContext2D,
  landmarks: PoseLandmark[] | null | undefined,
  options: DrawSquatSkeletonOptions,
): SkeletonDrawResult {
  const dpr = Number.isFinite(options.dpr) && (options.dpr as number) > 0 ? (options.dpr as number) : 1;
  const { width, height, pixelWidth, pixelHeight } = options;
  const empty: SkeletonDrawResult = { drawn: false, color: null, segments: 0, joints: 0, head: null };

  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, pixelWidth, pixelHeight);

  const color = skeletonColorForStatus(options.status);
  if (!color || !landmarks || landmarks.length === 0 || width <= 0 || height <= 0) {
    ctx.restore();
    return empty;
  }

  const transform = computeCoverTransform(options.videoWidth, options.videoHeight, width, height);
  const geometry: SkeletonGeometryOptions = { mirrored: options.mirrored, visibilityMin: options.visibilityMin };
  const segments = buildSkeletonSegments(landmarks, transform, geometry);
  const joints = buildSkeletonJoints(landmarks, transform, geometry);
  const head = computeHeadCircle(landmarks, transform, geometry);

  if (segments.length === 0 && joints.length === 0 && !head) {
    ctx.restore();
    return empty;
  }

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const strokeLine = (from: CanvasPoint, to: CanvasPoint, lineWidth: number, strokeStyle: string) => {
    ctx.strokeStyle = strokeStyle;
    ctx.lineWidth = lineWidth;
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.lineTo(to.x, to.y);
    ctx.stroke();
  };

  // 1) 뼈대 선 — 어두운 밑선 위에 상태 색(밝은 영상 위에서도 또렷하게)
  const allSegments: SkeletonSegment[] = [...segments];
  const shoulderCenter = centroidOfVisible(landmarks, [11, 12], transform, geometry);
  let neck: SkeletonSegment | null = null;
  if (head && shoulderCenter) {
    const dx = head.cx - shoulderCenter.x;
    const dy = head.cy - shoulderCenter.y;
    const d = Math.hypot(dx, dy);
    if (d > head.r) {
      neck = {
        id: 'neck',
        from: shoulderCenter,
        to: { x: head.cx - (dx / d) * head.r, y: head.cy - (dy / d) * head.r },
      };
      allSegments.push(neck);
    }
  }
  for (const s of allSegments) strokeLine(s.from, s.to, SKELETON_STYLE.underlayWidth, SKELETON_STYLE.underlay);
  for (const s of allSegments) strokeLine(s.from, s.to, SKELETON_STYLE.lineWidth, color);

  // 2) 얼굴(머리) 원 + 눈 점
  if (head) {
    ctx.beginPath();
    ctx.arc(head.cx, head.cy, head.r, 0, Math.PI * 2);
    ctx.fillStyle = hexToRgba(color, SKELETON_STYLE.headFillAlpha);
    ctx.fill();
    ctx.strokeStyle = SKELETON_STYLE.underlay;
    ctx.lineWidth = SKELETON_STYLE.headStrokeWidth + 2.5;
    ctx.stroke();
    ctx.strokeStyle = color;
    ctx.lineWidth = SKELETON_STYLE.headStrokeWidth;
    ctx.stroke();

    for (const eyeIndex of SKELETON_EYE_INDICES) {
      const eye = visiblePoint(landmarks, eyeIndex, transform, geometry);
      if (!eye) continue;
      ctx.beginPath();
      ctx.arc(eye.x, eye.y, SKELETON_STYLE.eyeRadius, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
    }
  }

  // 3) 관절 점 — 상태 색 + 밝은 흰 테두리
  for (const joint of joints) {
    ctx.beginPath();
    ctx.arc(joint.point.x, joint.point.y, SKELETON_STYLE.jointRadius, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.strokeStyle = SKELETON_STYLE.jointRing;
    ctx.lineWidth = SKELETON_STYLE.jointRingWidth;
    ctx.stroke();
  }

  ctx.restore();
  return {
    drawn: true,
    color,
    segments: allSegments.length,
    joints: joints.length,
    head,
  };
}
