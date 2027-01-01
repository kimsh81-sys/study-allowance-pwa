// 공부하면 용돈줌 v2.0.24 — 스냅샷 3장 저수지 샘플링(Reservoir Sampling)
//
// · 부모가 켠 선택 스냅샷(optional_snapshot_enabled)이 ON 일 때만 공부 중 후보를 뽑는다.
// · 집중 상태에서 12초마다 후보 1장이 들어오면, 메모리에 딱 k=3칸만 두고
//   n번째 후보마다 i = floor(random * n) < k 이면 slots[i] 를 교체한다.
// · 1분이든 60분이든 전체 후보 구간에서 균등 랜덤 3장이 남는다(수학적으로 각 후보 포함확률 k/n).
// · 후보 JPEG은 최대 480px·quality 0.72 로 canvas 재인코딩하며 EXIF(위치정보 포함)는 생기지 않는다.
// · 보관은 기존 원칙대로 7일 뒤 자동 삭제 대상이다.
export const SNAPSHOT_RESERVOIR_K = 3;
export const SNAPSHOT_CAPTURE_INTERVAL_MS = 12_000;
export const SNAPSHOT_MAX_EDGE_PX = 480;
export const SNAPSHOT_JPEG_QUALITY = 0.72;
export const SNAPSHOT_RETENTION_DAYS = 7;

export interface SnapshotReservoirState<T> {
  /** 항상 k칸 (기본 3칸) */
  readonly k: number;
  /** 지금까지 들어온 후보 수 n */
  readonly seen: number;
  /** 길이 k 고정. 아직 후보가 k장 미만이면 빈 칸은 null */
  readonly slots: readonly (T | null)[];
}

export function createSnapshotReservoir<T>(k: number = SNAPSHOT_RESERVOIR_K): SnapshotReservoirState<T> {
  const size = Number.isFinite(k) ? Math.max(1, Math.floor(k)) : SNAPSHOT_RESERVOIR_K;
  return { k: size, seen: 0, slots: Array.from({ length: size }, () => null) };
}

/**
 * n번째 후보(1-based)를 저수지에 넣는다. 원본 state 는 바꾸지 않는다.
 * · n <= k: 비어 있는 n-1 칸에 그대로 들어간다.
 * · n > k: i = floor(rng() * n). i < k 일 때만 slots[i] 를 새 후보로 교체한다.
 */
export function addSnapshotCandidate<T>(
  state: SnapshotReservoirState<T>,
  candidate: T,
  rng: () => number = Math.random,
): SnapshotReservoirState<T> {
  const k = state.k;
  const n = state.seen + 1;
  const slots = [...state.slots];
  if (n <= k) {
    slots[n - 1] = candidate;
    return { k, seen: n, slots };
  }
  const r = rng();
  const normalized = Number.isFinite(r) ? Math.min(0.999999999, Math.max(0, r)) : 0;
  const i = Math.floor(normalized * n);
  if (i < k) slots[i] = candidate;
  return { k, seen: n, slots };
}

/** 현재 채워진 스냅샷만 꺼낸다 (최대 k장) */
export function snapshotSlots<T>(state: SnapshotReservoirState<T>): T[] {
  return state.slots.filter((slot): slot is T => slot !== null);
}

/** 후보 수 n일 때 새 후보가 들어갈 확률(테스트·문서용) */
export function reservoirInclusionProbability(n: number, k: number = SNAPSHOT_RESERVOIR_K): number {
  if (n <= 0 || k <= 0) return 0;
  return Math.min(1, k / n);
}

/**
 * 영상 프레임을 최대 480px JPEG(data URL)로 캡처한다.
 * canvas 에 다시 그려 JPEG 로 인코딩하므로 원본의 EXIF(위치정보 등)는 따라오지 않는다.
 * 브라우저 DOM 이 없거나 영상이 아직 준비되지 않았으면 null.
 */
export function captureLowQualitySnapshotJpeg(
  video: Pick<HTMLVideoElement, 'videoWidth' | 'videoHeight'> | null | undefined,
  options: { maxEdgePx?: number; quality?: number } = {},
): string | null {
  if (!video || !video.videoWidth || !video.videoHeight) return null;
  if (typeof document === 'undefined') return null;
  try {
    const maxEdge = options.maxEdgePx ?? SNAPSHOT_MAX_EDGE_PX;
    const quality = options.quality ?? SNAPSHOT_JPEG_QUALITY;
    const scale = Math.min(1, maxEdge / Math.max(video.videoWidth, video.videoHeight));
    const width = Math.max(1, Math.round(video.videoWidth * scale));
    const height = Math.max(1, Math.round(video.videoHeight * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(video as HTMLVideoElement, 0, 0, width, height);
    const url = canvas.toDataURL('image/jpeg', quality);
    return url.startsWith('data:image/jpeg') ? url : null;
  } catch {
    return null;
  }
}

/** 촬영 시각 + 보관 일수(기본 7일)로 삭제 예정 시각을 만든다 */
export function snapshotExpiresAt(takenAtMs: number, retentionDays: number = SNAPSHOT_RETENTION_DAYS): number {
  const base = Number.isFinite(takenAtMs) ? takenAtMs : Date.now();
  const days = Number.isFinite(retentionDays) && retentionDays > 0 ? retentionDays : SNAPSHOT_RETENTION_DAYS;
  return base + days * 24 * 3600 * 1000;
}
