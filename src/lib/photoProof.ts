// 공부하면 용돈줌 v2.0.22 — 기타 약속 결과물 사진: 클라이언트 리사이즈 + 캔버스 재인코딩
//
// 원본 파일(EXIF·위치정보 포함 가능)은 저장하지 않는다.
// 파일 → (메모리에서만) 이미지 디코드 → 캔버스에 축소해 다시 그림 → toDataURL('image/jpeg') 로 새 JPEG 생성.
// 캔버스로 다시 그린 JPEG 에는 원본 EXIF(GPS 등) 메타데이터가 들어가지 않는다.
// 저장·전송·미리보기 모두 이 재인코딩본(dataURL)만 사용한다.

export const PHOTO_PROOF_MAX_SIDE = 1024;
export const PHOTO_PROOF_JPEG_QUALITY = 0.82;
/** 저장을 허용하는 재인코딩 JPEG dataURL 최대 길이(문자) — 1024px JPEG 이면 넉넉한 상한 */
export const PHOTO_PROOF_MAX_DATAURL_LEN = 1_500_000;

export interface ResizedSize {
  width: number;
  height: number;
}

/** 긴 변이 maxSide 를 넘지 않도록 비율을 유지해 줄인다 (넘지 않으면 원본 크기) */
export function computeResizedSize(width: number, height: number, maxSide: number = PHOTO_PROOF_MAX_SIDE): ResizedSize {
  const w = Math.max(1, Math.round(Number(width) || 0));
  const h = Math.max(1, Math.round(Number(height) || 0));
  const limit = Math.max(1, Math.floor(maxSide));
  const longest = Math.max(w, h);
  if (longest <= limit) return { width: w, height: h };
  const scale = limit / longest;
  return {
    width: Math.max(1, Math.round(w * scale)),
    height: Math.max(1, Math.round(h * scale)),
  };
}

/** 재인코딩 결과로만 저장을 허용한다 — JPEG dataURL 이 아니면 거절 */
export function isSanitizedPhotoDataUrl(value: unknown): value is string {
  return (
    typeof value === 'string'
    && value.startsWith('data:image/jpeg;base64,')
    && value.length > 'data:image/jpeg;base64,'.length + 32
    && value.length <= PHOTO_PROOF_MAX_DATAURL_LEN
  );
}

export interface PhotoCanvas2DLike {
  drawImage(image: unknown, dx: number, dy: number, dw: number, dh: number): void;
}

export interface PhotoCanvasLike {
  width: number;
  height: number;
  getContext(contextId: '2d'): PhotoCanvas2DLike | null;
  toDataURL(type?: string, quality?: number): string;
}

export interface LoadedPhotoImage {
  image: unknown;
  width: number;
  height: number;
}

export interface PhotoEncodeDeps {
  loadImage: (file: Blob) => Promise<LoadedPhotoImage>;
  createCanvas: (width: number, height: number) => PhotoCanvasLike;
}

/** 브라우저 기본 구현 — 파일을 메모리에서만 디코드한다 (원본은 어디에도 저장하지 않음) */
async function defaultLoadImage(file: Blob): Promise<LoadedPhotoImage> {
  if (typeof createImageBitmap === 'function') {
    const bitmap = await createImageBitmap(file);
    return { image: bitmap, width: bitmap.width, height: bitmap.height };
  }
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('사진을 읽을 수 없어요.'));
      el.src = url;
    });
    return { image: img, width: img.naturalWidth || img.width, height: img.naturalHeight || img.height };
  } finally {
    URL.revokeObjectURL(url);
  }
}

function defaultCreateCanvas(width: number, height: number): PhotoCanvasLike {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas as unknown as PhotoCanvasLike;
}

export const DEFAULT_PHOTO_ENCODE_DEPS: PhotoEncodeDeps = {
  loadImage: defaultLoadImage,
  createCanvas: defaultCreateCanvas,
};

/**
 * 파일을 최대 1024px 로 줄여 캔버스에 다시 그리고 JPEG dataURL 로 돌려준다.
 * 돌려주는 값은 새로 인코딩한 JPEG 뿐이며 원본 파일 바이트·EXIF 는 전달되지 않는다.
 */
export async function reencodePhotoFile(
  file: Blob,
  deps: PhotoEncodeDeps = DEFAULT_PHOTO_ENCODE_DEPS,
  maxSide: number = PHOTO_PROOF_MAX_SIDE,
): Promise<string> {
  const loaded = await deps.loadImage(file);
  const { width, height } = computeResizedSize(loaded.width, loaded.height, maxSide);
  const canvas = deps.createCanvas(width, height);
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('사진을 처리할 수 없어요.');
  ctx.drawImage(loaded.image, 0, 0, width, height);
  const dataUrl = canvas.toDataURL('image/jpeg', PHOTO_PROOF_JPEG_QUALITY);
  if (!isSanitizedPhotoDataUrl(dataUrl)) {
    throw new Error('사진을 JPEG 로 바꾸지 못했어요.');
  }
  return dataUrl;
}
