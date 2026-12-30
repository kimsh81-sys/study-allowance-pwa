// 공부하면 용돈줌 — 기기 내 물체 인식(딴짓 물체 감지) 로직 v2.0.2
//
// · 모든 추론은 브라우저(기기) 안에서만 실행한다. 프레임·영상은 외부로 전송하지 않는다.
// · 모델: MediaPipe Tasks Vision ObjectDetector (efficientdet_lite0 TFLite, CDN 로드)
//     float16 → int8 순으로 시도하고, 로드/추론 실패 시 null 로 우아하게 폴백한다
//     (타이머는 물체 감지 없이도 그대로 동작).
// · COCO 80 클래스에는 guitar·joystick(게임 컨트롤러) 전용 클래스가 없다.
//     - 휴대폰(cell phone)·리모컨/게임패드 유사(remote)·TV(tv)·공(sports ball)을 감지한다.
//     - 기타·조이스틱 자동 인식은 커스텀 ONNX/TFLite 모델을 꽂을 수 있는
//       ObjectDetectorProvider 슬롯(FUTURE_CUSTOM_OBJECT_LABELS)으로 확장한다.
// · 오탐 방지: score >= 0.50 인 딴짓 물체가 연속 2프레임(≈ 1~2초, 1초 간격) 잡히면
//     타이머를 자동 일시정지한다. 단일 프레임은 무시한다.
// 이 파일의 로직은 단위 테스트(tests/objectDetect.test.ts)로 검증한다.

import { silenceTfliteInfoLogs } from './mediapipeNoise';

export const OBJECT_DETECT_INTERVAL_MS = 1000;
export const DISTRACTION_MIN_SCORE = 0.5;
export const DISTRACTION_CONSECUTIVE_FRAMES = 2;

/** 학습 보조 물체 — 화면에 보이면 '책 감지됨' 상태를 보여 준다 */
export const STUDY_OBJECT_LABELS = ['book'] as const;

/** 딴짓/중단 물체 — 연속 감지 시 타이머를 자동 일시정지한다 (COCO 클래스명) */
export const DISTRACTION_OBJECT_LABELS = ['cell phone', 'remote', 'tv', 'sports ball'] as const;

/** 커스텀 모델 확장 슬롯 — COCO 80 클래스에는 없는 클래스 (기타·조이스틱·게임 컨트롤러) */
export const FUTURE_CUSTOM_OBJECT_LABELS = ['guitar', 'joystick', 'game controller'] as const;

export const OBJECT_LABEL_KO: Record<string, string> = {
  book: '책·노트',
  'cell phone': '휴대폰',
  remote: '리모컨',
  tv: 'TV',
  'sports ball': '공',
  guitar: '기타',
  joystick: '조이스틱',
  'game controller': '게임기',
};

export interface DetectedObject {
  /** COCO/커스텀 모델 클래스명 (예: 'book', 'cell phone') */
  label: string;
  /** 0~1 신뢰도 */
  score: number;
}

/** 기기 내 물체 감지 제공자 — MediaPipe ObjectDetector 또는 커스텀 ONNX/TFLite 모델을 꽂는 슬롯 */
export interface ObjectDetectorProvider {
  name: string;
  detect(source: HTMLVideoElement): Promise<DetectedObject[]>;
  close?(): void;
}

export interface DistractionTrigger {
  label: string;
  labelKo: string;
  score: number;
}

export interface DistractionTrackerState {
  /** 연속으로 딴짓 물체가 잡힌 프레임 수 */
  consecutive: number;
  /** 마지막 프레임의 대표 딴짓 물체 */
  last: DistractionTrigger | null;
}

export type ObjectStatus = 'book' | 'distraction' | null;

export const OBJECT_STATUS_LABEL: Record<'book' | 'distraction', string> = {
  book: '책 감지됨',
  distraction: '딴짓 감지',
};

export interface ObjectFrameResult {
  /** score 기준을 넘은 학습 보조 물체 */
  studyObjects: DetectedObject[];
  /** score 기준을 넘은 딴짓 물체 */
  distractions: DetectedObject[];
  /** 이번 프레임까지 연속 감지가 임계치에 도달해 자동 일시정지를 트리거했는지 */
  shouldPause: boolean;
  /** 일시정지를 일으킨 대표 물체 (트리거된 프레임에만 값이 있다) */
  trigger: DistractionTrigger | null;
  /** 화면 상태 알약용 상태 */
  status: ObjectStatus;
  /** 화면 상태 알약 문구 ('책 감지됨' | '딴짓 감지' | null) */
  statusPill: string | null;
  /** 이번 프레임 처리 후 연속 프레임 수 */
  consecutive: number;
}

export function labelKo(label: string): string {
  return OBJECT_LABEL_KO[label] ?? label;
}

/** 자동 일시정지 안내 배너 문구 */
export function formatDistractionBanner(labelKoText: string): string {
  return `${labelKoText}이(가) 감지돼 잠깐 멈췄어요. 책·노트만 두고 다시 이어가요!`;
}

export function createDistractionTracker(): DistractionTrackerState {
  return { consecutive: 0, last: null };
}

/**
 * 물체 감지 결과 한 프레임을 평가한다 (순수 함수, 상태는 tracker 에 누적).
 * - score >= DISTRACTION_MIN_SCORE 인 물체만 센다.
 * - 딴짓 물체가 연속 DISTRACTION_CONSECUTIVE_FRAMES 프레임 잡히면 shouldPause = true,
 *   트리거 후 연속 카운터는 0으로 초기화한다 (다음 감지는 새로 센다).
 * - 단일 프레임 오탐, 또는 중간에 딴짓 물체가 사라진 프레임이 끼면 초기화되어 정지하지 않는다.
 */
export function evaluateObjectFrame(tracker: DistractionTrackerState, detections: DetectedObject[]): ObjectFrameResult {
  const valid = detections.filter((d) => typeof d.score === 'number' && d.score >= DISTRACTION_MIN_SCORE);
  const studyObjects = valid.filter((d) => (STUDY_OBJECT_LABELS as readonly string[]).includes(d.label));
  const distractions = valid.filter((d) => (DISTRACTION_OBJECT_LABELS as readonly string[]).includes(d.label));

  let trigger: DistractionTrigger | null = null;
  let shouldPause = false;

  if (distractions.length > 0) {
    const top = distractions.reduce((best, cur) => (cur.score > best.score ? cur : best), distractions[0]);
    tracker.last = { label: top.label, labelKo: labelKo(top.label), score: top.score };
    tracker.consecutive += 1;
    if (tracker.consecutive >= DISTRACTION_CONSECUTIVE_FRAMES) {
      shouldPause = true;
      trigger = tracker.last;
      tracker.consecutive = 0;
      tracker.last = null;
    }
  } else {
    tracker.consecutive = 0;
    tracker.last = null;
  }

  const status: ObjectStatus =
    distractions.length > 0 || tracker.consecutive > 0
      ? 'distraction'
      : studyObjects.length > 0
        ? 'book'
        : null;

  return {
    studyObjects,
    distractions,
    shouldPause,
    trigger,
    status,
    statusPill: status ? OBJECT_STATUS_LABEL[status] : null,
    consecutive: tracker.consecutive,
  };
}

// ---------------------------------------------------------------------------
// MediaPipe Tasks Vision ObjectDetector 어댑터 (CDN 동적 로드)
// ---------------------------------------------------------------------------
const MEDIAPIPE_VERSION = '0.10.14';
const VISION_BUNDLE_URL = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MEDIAPIPE_VERSION}/vision_bundle.mjs`;
const WASM_URL = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MEDIAPIPE_VERSION}/wasm`;
/** efficientdet_lite0 — float16 우선, 실패 시 int8 */
const OBJECT_MODEL_URLS = [
  'https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite0/float16/1/efficientdet_lite0.tflite',
  'https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite0/int8/1/efficientdet_lite0.tflite',
] as const;

interface MpDetectionLike {
  categories?: { categoryName?: string; score?: number }[];
}

interface MpObjectDetectorLike {
  detectForVideo(video: HTMLVideoElement, timestampMs: number): { detections?: MpDetectionLike[] };
  close?: () => void;
}

interface VisionModuleLike {
  FilesetResolver: { forVisionTasks(path: string): Promise<unknown> };
  ObjectDetector: {
    createFromOptions(fileset: unknown, options: Record<string, unknown>): Promise<MpObjectDetectorLike>;
  };
}

export function mapMpDetections(detections: MpDetectionLike[]): DetectedObject[] {
  const out: DetectedObject[] = [];
  for (const d of detections) {
    const top = d.categories?.[0];
    if (!top || typeof top.categoryName !== 'string' || typeof top.score !== 'number') continue;
    out.push({ label: top.categoryName, score: top.score });
  }
  return out;
}

async function createMediaPipeObjectDetector(): Promise<ObjectDetectorProvider> {
  silenceTfliteInfoLogs();
  const vision = (await import(/* @vite-ignore */ VISION_BUNDLE_URL)) as unknown as VisionModuleLike;
  const fileset = await vision.FilesetResolver.forVisionTasks(WASM_URL);
  let lastErr: unknown = null;
  for (const modelUrl of OBJECT_MODEL_URLS) {
    for (const delegate of ['GPU', 'CPU'] as const) {
      try {
        const detector = await vision.ObjectDetector.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: modelUrl, delegate },
          runningMode: 'VIDEO',
          scoreThreshold: 0.4,
          maxResults: 8,
        });
        let lastTs = 0;
        const variant = modelUrl.includes('int8') ? 'int8' : 'float16';
        return {
          name: `mediapipe-efficientdet_lite0-${variant}-${delegate.toLowerCase()}`,
          async detect(video: HTMLVideoElement): Promise<DetectedObject[]> {
            // VIDEO 모드 타임스탬프는 단조 증가해야 한다
            const ts = Math.max(performance.now(), lastTs + 1);
            lastTs = ts;
            const res = detector.detectForVideo(video, ts);
            return mapMpDetections(res?.detections ?? []);
          },
          close() {
            detector.close?.();
          },
        };
      } catch (err) {
        lastErr = err;
      }
    }
  }
  throw lastErr ?? new Error('object detector could not be created');
}

/**
 * 물체 감지기를 로드한다. 어떤 이유로든 실패하면 throw 하지 않고 null 을 돌려준다
 * (타이머·화면 인증은 물체 감지 없이도 정상 동작).
 */
export async function loadObjectDetector(
  factory: () => Promise<ObjectDetectorProvider> = createMediaPipeObjectDetector,
): Promise<ObjectDetectorProvider | null> {
  try {
    return await factory();
  } catch {
    return null;
  }
}

/** 감지 호출 안전 래퍼 — provider 없음/추론 예외 모두 빈 배열로 폴백 */
export async function detectObjectsSafe(
  provider: ObjectDetectorProvider | null,
  video: HTMLVideoElement,
): Promise<DetectedObject[]> {
  if (!provider) return [];
  try {
    const list = await provider.detect(video);
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}
