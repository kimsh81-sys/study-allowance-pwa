// 미션용 스쿼트 스냅샷 — 기기 내 로컬 저장 · 7일 자동 삭제 — v2.0.4
// · 자녀가 스쿼트를 할 때 부모가 켜 둔 경우에만 '조용히' 하루 1~2장(기본 2장)을 남긴다.
//   자녀 화면에는 토글·버튼·썸네일 같은 선택 UI가 전혀 없다 (공부할 때 랜덤 스냅샷과 같은 철학).
// · 설정(ON/OFF · 하루 저장 매수)은 부모가 정하고, 저장된 스냅샷 미리보기·삭제도 부모 화면에서만 한다.
// · 부모 본인의 미션(스쿼트)은 사진을 찍거나 저장하지 않는다.
// · 사진은 기기(localStorage)에만 저장한다. 서버·외부 전송 없음. 마이크·영상 저장 없음.
// · 촬영 후 7일이 지나면 로드 시 자동 삭제한다.
// 이 파일의 순수 로직은 단위 테스트(tests/squatPhotos.test.ts)로 검증한다.

export const SQUAT_PHOTO_STORAGE_KEY = 'study_allowance_squat_photos_v1';
export const SQUAT_PHOTO_SETTINGS_KEY = 'study_allowance_squat_photo_settings_v1';
export const SQUAT_PHOTO_RETENTION_DAYS = 7;
export const SQUAT_PHOTO_RETENTION_MS = SQUAT_PHOTO_RETENTION_DAYS * 24 * 60 * 60 * 1000;
export const SQUAT_PHOTO_MAX_PER_DAY_OPTIONS = [1, 2] as const;
export const DEFAULT_SQUAT_PHOTO_MAX_PER_DAY = 2;
/** 스쿼트 10개 세트를 새로 완성할 때마다 스냅샷을 1장 시도한다 */
export const SQUAT_SNAPSHOT_REPS_PER_CAPTURE = 10;
export const SQUAT_PHOTO_CAPTURE_WIDTH = 480;
export const SQUAT_PHOTO_JPEG_QUALITY = 0.72;

export type SquatPhotoMaxPerDay = (typeof SQUAT_PHOTO_MAX_PER_DAY_OPTIONS)[number];

export interface SquatPhoto {
  id: string;
  /** YYYY-MM-DD (로컬) */
  dateKey: string;
  /** 축소 저장한 JPEG dataURL */
  dataUrl: string;
  createdAt: number;
  expiresAt: number;
}

export interface SquatPhotoSettings {
  /** 부모가 정하는 스쿼트 스냅샷 ON/OFF — 끄면 자녀 스쿼트 스냅샷을 저장하지 않는다 */
  enabled: boolean;
  /** 하루 최대 저장 매수 (1장 또는 2장) */
  maxPerDay: SquatPhotoMaxPerDay;
}

/** 부모 설정(규칙 화면) — 스쿼트 스냅샷 남기기 카드 문구 */
export const SQUAT_SNAPSHOT_COPY = {
  title: '스쿼트 스냅샷 남기기',
  on: 'ON',
  off: 'OFF',
  maxPerDayLabel: '하루 저장 매수',
  note: '기기 내 저장 · 촬영 후 7일 자동 삭제 · 마이크·영상 저장 없음',
  scopeNote: '자녀 스쿼트에만 적용 · 부모 미션은 사진 안 찍음',
  offNote: '꺼짐 · 자녀 스쿼트 스냅샷을 저장하지 않아요',
  todayTitle: '오늘 저장된 자녀 스쿼트 스냅샷',
  emptyToday: '오늘 저장된 스쿼트 스냅샷이 없어요',
} as const;

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export const DEFAULT_SQUAT_PHOTO_SETTINGS: SquatPhotoSettings = {
  enabled: true,
  maxPerDay: DEFAULT_SQUAT_PHOTO_MAX_PER_DAY,
};

export function normalizeSquatPhotoMaxPerDay(value: unknown): SquatPhotoMaxPerDay {
  return Number(value) === 1 ? 1 : 2;
}

export function parseSquatPhotoSettings(raw: string | null): SquatPhotoSettings {
  if (!raw) return { ...DEFAULT_SQUAT_PHOTO_SETTINGS };
  try {
    const parsed = JSON.parse(raw) as Partial<SquatPhotoSettings> | null;
    if (!parsed || typeof parsed !== 'object') return { ...DEFAULT_SQUAT_PHOTO_SETTINGS };
    return {
      enabled: typeof parsed.enabled === 'boolean' ? parsed.enabled : DEFAULT_SQUAT_PHOTO_SETTINGS.enabled,
      maxPerDay: normalizeSquatPhotoMaxPerDay(parsed.maxPerDay),
    };
  } catch {
    return { ...DEFAULT_SQUAT_PHOTO_SETTINGS };
  }
}

export function loadSquatPhotoSettings(storage?: StorageLike | null): SquatPhotoSettings {
  try {
    return parseSquatPhotoSettings(storage ? storage.getItem(SQUAT_PHOTO_SETTINGS_KEY) : null);
  } catch {
    return { ...DEFAULT_SQUAT_PHOTO_SETTINGS };
  }
}

export function saveSquatPhotoSettings(storage: StorageLike | null | undefined, settings: SquatPhotoSettings): void {
  try {
    storage?.setItem(SQUAT_PHOTO_SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // 저장 실패해도 화면 상태로 계속
  }
}

function isSquatPhoto(value: unknown): value is SquatPhoto {
  if (!value || typeof value !== 'object') return false;
  const p = value as Partial<SquatPhoto>;
  return (
    typeof p.id === 'string' &&
    p.id.length > 0 &&
    typeof p.dateKey === 'string' &&
    p.dateKey.length > 0 &&
    typeof p.dataUrl === 'string' &&
    p.dataUrl.length > 0 &&
    typeof p.createdAt === 'number' &&
    Number.isFinite(p.createdAt) &&
    typeof p.expiresAt === 'number' &&
    Number.isFinite(p.expiresAt)
  );
}

/** 7일이 지난 사진을 정리한다 (expiresAt <= now 는 만료) */
export function pruneExpiredSquatPhotos(photos: SquatPhoto[], now: number): SquatPhoto[] {
  const t = Number.isFinite(now) ? now : 0;
  return photos.filter((p) => isSquatPhoto(p) && p.expiresAt > t);
}

/** localStorage 문자열 해석 — 잘못된 값은 버리고 만료된 사진은 자동 정리한다 */
export function parseSquatPhotos(raw: string | null, now: number): SquatPhoto[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const valid = parsed.filter(isSquatPhoto).map((p) => ({
      id: p.id,
      dateKey: p.dateKey,
      dataUrl: p.dataUrl,
      createdAt: p.createdAt,
      expiresAt: p.expiresAt,
    }));
    return pruneExpiredSquatPhotos(valid, now);
  } catch {
    return [];
  }
}

export function todaySquatPhotos(photos: SquatPhoto[], dateKey: string): SquatPhoto[] {
  return photos.filter((p) => p.dateKey === dateKey);
}

export function canSaveSquatPhoto(photos: SquatPhoto[], dateKey: string, maxPerDay: number, now: number): boolean {
  const max = normalizeSquatPhotoMaxPerDay(maxPerDay);
  return todaySquatPhotos(pruneExpiredSquatPhotos(photos, now), dateKey).length < max;
}

export interface AddSquatPhotoInput {
  dateKey: string;
  dataUrl: string;
  now: number;
  id?: string;
}

export type AddSquatPhotoResult =
  | { ok: true; photos: SquatPhoto[]; photo: SquatPhoto }
  | { ok: false; photos: SquatPhoto[]; reason: 'limit' | 'invalid' };

/** 오늘 저장 매수(1~2장)까지 새 사진을 추가한다. 상한에 도달하면 추가하지 않는다. */
export function addSquatPhoto(photos: SquatPhoto[], input: AddSquatPhotoInput, maxPerDay: number): AddSquatPhotoResult {
  const max = normalizeSquatPhotoMaxPerDay(maxPerDay);
  const live = pruneExpiredSquatPhotos(photos, input.now);
  if (
    typeof input.dataUrl !== 'string' ||
    input.dataUrl.length === 0 ||
    typeof input.dateKey !== 'string' ||
    input.dateKey.length === 0 ||
    !Number.isFinite(input.now)
  ) {
    return { ok: false, photos: live, reason: 'invalid' };
  }
  if (todaySquatPhotos(live, input.dateKey).length >= max) {
    return { ok: false, photos: live, reason: 'limit' };
  }
  const photo: SquatPhoto = {
    id: input.id ?? `sq-${Math.trunc(input.now)}-${Math.random().toString(36).slice(2, 8)}`,
    dateKey: input.dateKey,
    dataUrl: input.dataUrl,
    createdAt: input.now,
    expiresAt: input.now + SQUAT_PHOTO_RETENTION_MS,
  };
  return { ok: true, photos: [...live, photo], photo };
}

export function removeSquatPhoto(photos: SquatPhoto[], id: string): SquatPhoto[] {
  return photos.filter((p) => p.id !== id);
}

export function loadSquatPhotos(storage?: StorageLike | null, now = Date.now()): SquatPhoto[] {
  try {
    return parseSquatPhotos(storage ? storage.getItem(SQUAT_PHOTO_STORAGE_KEY) : null, now);
  } catch {
    return [];
  }
}

export function saveSquatPhotos(storage: StorageLike | null | undefined, photos: SquatPhoto[]): void {
  try {
    storage?.setItem(SQUAT_PHOTO_STORAGE_KEY, JSON.stringify(photos));
  } catch {
    // 저장 실패해도 화면 상태로 계속
  }
}

export function squatPhotoPolicyLine(maxPerDay: number): string {
  return `하루 최대 ${normalizeSquatPhotoMaxPerDay(maxPerDay)}장 · 기기 내 저장 · 촬영 후 7일 자동 삭제`;
}

export interface SquatSnapshotTriggerInput {
  /** 횟수를 세기 전 오늘 누적 */
  prevReps: number;
  /** 횟수를 세고 난 뒤 오늘 누적 */
  nextReps: number;
  settings: SquatPhotoSettings;
  photos: SquatPhoto[];
  /** YYYY-MM-DD (로컬) */
  dateKey: string;
  now: number;
}

/**
 * 자녀가 스쿼트를 하다가 '조용히' 스냅샷을 남길지 결정한다 (v2.0.4).
 * · 부모가 스쿼트 스냅샷 남기기를 ON으로 둔 경우에만 저장한다.
 * · 스쿼트 10개 세트가 새로 완성된 순간(세트 수가 늘었을 때)에만 1장 시도한다.
 * · 그날 저장 매수(부모 설정 1~2장)에 도달했거나 7일이 지난 사진은 자동 정리 후 판단한다.
 * · 자녀 화면에는 어떤 선택·버튼도 노출하지 않는다 — 저장 여부는 전적으로 부모 설정이 정한다.
 */
export function shouldAutoCaptureSquatSnapshot(input: SquatSnapshotTriggerInput): boolean {
  if (!input.settings || input.settings.enabled !== true) return false;
  const prev = Math.max(0, Math.floor(Number.isFinite(input.prevReps) ? input.prevReps : 0));
  const next = Math.max(0, Math.floor(Number.isFinite(input.nextReps) ? input.nextReps : 0));
  if (next <= prev) return false;
  const setsBefore = Math.floor(prev / SQUAT_SNAPSHOT_REPS_PER_CAPTURE);
  const setsAfter = Math.floor(next / SQUAT_SNAPSHOT_REPS_PER_CAPTURE);
  if (setsAfter <= setsBefore) return false;
  return canSaveSquatPhoto(input.photos, input.dateKey, input.settings.maxPerDay, input.now);
}

export function squatPhotoCompleteLine(count: number, maxPerDay: number): string {
  return `오늘 사진 저장 완료 (${count}/${normalizeSquatPhotoMaxPerDay(maxPerDay)}장)`;
}

function drawSampleSquatPhoto(dateKey: string, now: number): string {
  const canvas = document.createElement('canvas');
  canvas.width = SQUAT_PHOTO_CAPTURE_WIDTH;
  canvas.height = 640;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  const d = new Date(now);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  ctx.fillStyle = '#0B6B50';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#34D399';
  ctx.beginPath();
  ctx.arc(canvas.width / 2, 250, 96, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#F7F6F2';
  ctx.font = 'bold 44px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('SQUAT', canvas.width / 2, 430);
  ctx.font = 'bold 28px sans-serif';
  ctx.fillText(dateKey, canvas.width / 2, 480);
  ctx.font = '24px sans-serif';
  ctx.fillText(`${hh}:${mm}`, canvas.width / 2, 520);
  return canvas.toDataURL('image/jpeg', SQUAT_PHOTO_JPEG_QUALITY);
}

/**
 * 자녀 스쿼트 스냅샷 1장을 촬영해 축소된 JPEG dataURL(가로 480px, quality 0.72)로 돌려준다.
 * 자녀 화면에서 부모 설정이 ON일 때만 조용히 호출된다. 부모 미션 화면에서는 호출하지 않는다.
 * 카메라가 없거나 권한이 거부되면 같은 크기의 샘플 사진으로 안전하게 대체한다.
 */
export async function captureSquatPhotoDataUrl(dateKey: string, now: number): Promise<string> {
  const md = typeof navigator !== 'undefined' ? navigator.mediaDevices : undefined;
  if (md && typeof md.getUserMedia === 'function') {
    let stream: MediaStream | null = null;
    let video: HTMLVideoElement | null = null;
    try {
      stream = await md.getUserMedia({ video: { facingMode: 'user', width: { ideal: 640 } }, audio: false });
      video = document.createElement('video');
      video.muted = true;
      video.playsInline = true;
      video.srcObject = stream;
      await video.play();
      await new Promise<void>((resolve) => {
        if (video && video.readyState >= 2) return resolve();
        const timer = setTimeout(resolve, 800);
        if (video) {
          video.onloadeddata = () => {
            clearTimeout(timer);
            resolve();
          };
        }
      });
      const vw = video.videoWidth || 640;
      const vh = video.videoHeight || 480;
      const w = SQUAT_PHOTO_CAPTURE_WIDTH;
      const h = Math.max(1, Math.round(vh * (w / vw)));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (ctx) ctx.drawImage(video, 0, 0, w, h);
      const url = canvas.toDataURL('image/jpeg', SQUAT_PHOTO_JPEG_QUALITY);
      if (url.startsWith('data:image/')) return url;
    } catch {
      // 카메라 없음/권한 거부 → 아래 샘플로 대체
    } finally {
      stream?.getTracks().forEach((t) => t.stop());
      if (video) video.srcObject = null;
    }
  }
  return drawSampleSquatPhoto(dateKey, now);
}
