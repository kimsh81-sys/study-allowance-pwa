// MediaPipe FaceLandmarker 로더 (CDN 동적 로드) — 공부용 새 카메라 패널이 공유하는 캐시
// · CDN 번들·모델은 한 번만 받아 재사용한다 (카메라를 껐다 켜도 다시 받지 않음)
// · v2.0.8: outputFaceBlendshapes: true — eyeLookIn/Out/Up/Down(시선), eyeBlinkLeft/Right(눈 감음)를
//   함께 받아 '폰 응시·눈 감음' 판정에 쓴다. 얼굴 랜드마크(468) 순서는 그대로다.
// · 모델 로드에 실패하면 캐시를 비워 다음에 켤 때 다시 시도한다
import type { FaceLandmark } from './focusPose';
import type { BlendshapeCategoryLike } from './focusPose';
import { silenceTfliteInfoLogs } from './mediapipeNoise';

const MEDIAPIPE_VERSION = '0.10.14';
const VISION_BUNDLE_URL = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MEDIAPIPE_VERSION}/vision_bundle.mjs`;
const WASM_URL = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MEDIAPIPE_VERSION}/wasm`;
const FACE_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';

export interface FaceBlendshapeLike {
  categories?: BlendshapeCategoryLike[];
}

export interface FaceLandmarkerResultLike {
  faceLandmarks?: FaceLandmark[][];
  /** outputFaceBlendshapes: true 일 때만 채워진다 (52개 ARKit 형식 blendshape) */
  faceBlendshapes?: FaceBlendshapeLike[];
}

export interface FaceLandmarkerLike {
  detectForVideo(video: HTMLVideoElement, timestampMs: number): FaceLandmarkerResultLike;
  close?: () => void;
}

interface VisionModuleLike {
  FilesetResolver: { forVisionTasks(path: string): Promise<unknown> };
  FaceLandmarker: {
    createFromOptions(fileset: unknown, options: Record<string, unknown>): Promise<FaceLandmarkerLike>;
  };
}

let landmarkerPromise: Promise<FaceLandmarkerLike> | null = null;

export function loadFaceLandmarker(): Promise<FaceLandmarkerLike> {
  silenceTfliteInfoLogs();
  if (!landmarkerPromise) {
    landmarkerPromise = (async () => {
      const vision = (await import(/* @vite-ignore */ VISION_BUNDLE_URL)) as unknown as VisionModuleLike;
      const fileset = await vision.FilesetResolver.forVisionTasks(WASM_URL);
      return vision.FaceLandmarker.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: FACE_MODEL_URL },
        runningMode: 'VIDEO',
        numFaces: 1,
        outputFaceBlendshapes: true,
      });
    })().catch((err: unknown) => {
      landmarkerPromise = null; // 실패하면 다음에 켤 때 다시 시도
      throw err;
    });
  }
  return landmarkerPromise;
}
