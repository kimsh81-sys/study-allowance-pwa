import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SQUAT_PHOTO_MAX_PER_DAY,
  DEFAULT_SQUAT_PHOTO_SETTINGS,
  SQUAT_PHOTO_CAPTURE_WIDTH,
  SQUAT_PHOTO_JPEG_QUALITY,
  SQUAT_PHOTO_MAX_PER_DAY_OPTIONS,
  SQUAT_PHOTO_RETENTION_DAYS,
  SQUAT_PHOTO_RETENTION_MS,
  SQUAT_PHOTO_SETTINGS_KEY,
  SQUAT_PHOTO_STORAGE_KEY,
  SQUAT_SNAPSHOT_COPY,
  SQUAT_SNAPSHOT_REPS_PER_CAPTURE,
  addSquatPhoto,
  canSaveSquatPhoto,
  loadSquatPhotoSettings,
  loadSquatPhotos,
  parseSquatPhotoSettings,
  parseSquatPhotos,
  pruneExpiredSquatPhotos,
  removeSquatPhoto,
  saveSquatPhotoSettings,
  saveSquatPhotos,
  shouldAutoCaptureSquatSnapshot,
  squatPhotoCompleteLine,
  squatPhotoPolicyLine,
  todaySquatPhotos,
  type SquatPhoto,
  type StorageLike,
} from '../src/lib/squatPhotos';

const NOW = 1767120000000; // 2025-12-31T00:00:00Z 부근 (값 자체는 불변 기준)
const DAY = 86400 * 1000;
const DATA = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';

function memStorage(initial: Record<string, string> = {}): StorageLike & { data: Record<string, string> } {
  const data: Record<string, string> = { ...initial };
  return {
    data,
    getItem: (k) => (k in data ? data[k] : null),
    setItem: (k, v) => {
      data[k] = v;
    },
  };
}

describe('v2.0.3 스쿼트 인증 사진 — 설정·정책', () => {
  it('저장 키·보관 기간(7일)·축소 규격(가로 480px, JPEG 0.72)·하루 매수 옵션(1장/2장, 기본 2장)', () => {
    expect(SQUAT_PHOTO_STORAGE_KEY).toBe('study_allowance_squat_photos_v1');
    expect(SQUAT_PHOTO_RETENTION_DAYS).toBe(7);
    expect(SQUAT_PHOTO_RETENTION_MS).toBe(7 * 24 * 60 * 60 * 1000);
    expect(SQUAT_PHOTO_CAPTURE_WIDTH).toBe(480);
    expect(SQUAT_PHOTO_JPEG_QUALITY).toBeCloseTo(0.72, 5);
    expect(SQUAT_PHOTO_MAX_PER_DAY_OPTIONS).toEqual([1, 2]);
    expect(DEFAULT_SQUAT_PHOTO_MAX_PER_DAY).toBe(2);
    // 별도 선택 동의 — 기본 켜짐
    expect(DEFAULT_SQUAT_PHOTO_SETTINGS).toEqual({ enabled: true, maxPerDay: 2 });
  });

  it('설정 해석: 잘못된 값은 기본값으로, 1장/2장만 허용', () => {
    expect(parseSquatPhotoSettings(null)).toEqual({ enabled: true, maxPerDay: 2 });
    expect(parseSquatPhotoSettings('{broken')).toEqual({ enabled: true, maxPerDay: 2 });
    expect(parseSquatPhotoSettings(JSON.stringify({ enabled: false, maxPerDay: 1 }))).toEqual({
      enabled: false,
      maxPerDay: 1,
    });
    expect(parseSquatPhotoSettings(JSON.stringify({ enabled: true, maxPerDay: 5 })).maxPerDay).toBe(2);
    expect(parseSquatPhotoSettings(JSON.stringify({ maxPerDay: 0 })).maxPerDay).toBe(2);
  });

  it('설정 저장·로드는 별도 키를 쓰고 라운드트립된다', () => {
    const storage = memStorage();
    saveSquatPhotoSettings(storage, { enabled: false, maxPerDay: 1 });
    expect(SQUAT_PHOTO_SETTINGS_KEY in storage.data).toBe(true);
    expect(loadSquatPhotoSettings(storage)).toEqual({ enabled: false, maxPerDay: 1 });
  });

  it('정책·완료 문구', () => {
    expect(squatPhotoPolicyLine(2)).toBe('하루 최대 2장 · 기기 내 저장 · 촬영 후 7일 자동 삭제');
    expect(squatPhotoPolicyLine(1)).toBe('하루 최대 1장 · 기기 내 저장 · 촬영 후 7일 자동 삭제');
    expect(squatPhotoCompleteLine(2, 2)).toBe('오늘 사진 저장 완료 (2/2장)');
    expect(squatPhotoCompleteLine(1, 1)).toBe('오늘 사진 저장 완료 (1/1장)');
  });
});

describe('v2.0.3 스쿼트 인증 사진 — 하루 상한(1~2장) · 삭제 · 7일 만료', () => {
  it('하루 2장까지 저장하고 3번째는 상한에 막힌다', () => {
    const first = addSquatPhoto([], { dateKey: '2026-12-31', dataUrl: DATA, now: NOW, id: 'p1' }, 2);
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(first.photo).toMatchObject({
      id: 'p1',
      dateKey: '2026-12-31',
      dataUrl: DATA,
      createdAt: NOW,
      expiresAt: NOW + SQUAT_PHOTO_RETENTION_MS,
    });
    const second = addSquatPhoto(first.photos, { dateKey: '2026-12-31', dataUrl: DATA, now: NOW + 1000, id: 'p2' }, 2);
    expect(second.ok).toBe(true);
    if (!second.ok) return;
    expect(todaySquatPhotos(second.photos, '2026-12-31')).toHaveLength(2);
    expect(canSaveSquatPhoto(second.photos, '2026-12-31', 2, NOW + 2000)).toBe(false);
    const third = addSquatPhoto(second.photos, { dateKey: '2026-12-31', dataUrl: DATA, now: NOW + 2000, id: 'p3' }, 2);
    expect(third.ok).toBe(false);
    if (third.ok) return;
    expect(third.reason).toBe('limit');
    expect(third.photos).toHaveLength(2);
  });

  it('하루 1장 설정이면 2번째 저장은 막힌다', () => {
    const first = addSquatPhoto([], { dateKey: '2026-12-31', dataUrl: DATA, now: NOW, id: 'p1' }, 1);
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(canSaveSquatPhoto(first.photos, '2026-12-31', 1, NOW)).toBe(false);
    const second = addSquatPhoto(first.photos, { dateKey: '2026-12-31', dataUrl: DATA, now: NOW + 1, id: 'p2' }, 1);
    expect(second.ok).toBe(false);
    if (second.ok) return;
    expect(second.reason).toBe('limit');
  });

  it('다음 날이면 새로 1~2장 저장할 수 있다 (어제 사진은 남아 있다)', () => {
    const day1 = addSquatPhoto([], { dateKey: '2026-12-31', dataUrl: DATA, now: NOW, id: 'p1' }, 2);
    expect(day1.ok).toBe(true);
    if (!day1.ok) return;
    const day2Now = NOW + DAY;
    expect(canSaveSquatPhoto(day1.photos, '2027-01-01', 2, day2Now)).toBe(true);
    const day2 = addSquatPhoto(day1.photos, { dateKey: '2027-01-01', dataUrl: DATA, now: day2Now, id: 'p2' }, 2);
    expect(day2.ok).toBe(true);
    if (!day2.ok) return;
    expect(day2.photos).toHaveLength(2);
    expect(todaySquatPhotos(day2.photos, '2027-01-01')).toHaveLength(1);
  });

  it('개별 사진을 삭제하면 자리가 비어 다시 저장할 수 있다', () => {
    const a = addSquatPhoto([], { dateKey: '2026-12-31', dataUrl: DATA, now: NOW, id: 'p1' }, 1);
    expect(a.ok).toBe(true);
    if (!a.ok) return;
    expect(canSaveSquatPhoto(a.photos, '2026-12-31', 1, NOW)).toBe(false);
    const removed = removeSquatPhoto(a.photos, 'p1');
    expect(removed).toHaveLength(0);
    expect(canSaveSquatPhoto(removed, '2026-12-31', 1, NOW)).toBe(true);
    const again = addSquatPhoto(removed, { dateKey: '2026-12-31', dataUrl: DATA, now: NOW + 10, id: 'p2' }, 1);
    expect(again.ok).toBe(true);
  });

  it('촬영 후 7일이 지난 사진은 로드·추가 시 자동 정리된다', () => {
    const a = addSquatPhoto([], { dateKey: '2026-12-31', dataUrl: DATA, now: NOW, id: 'p1' }, 2);
    expect(a.ok).toBe(true);
    if (!a.ok) return;
    // 6일 23시간 뒤에는 아직 유효
    expect(pruneExpiredSquatPhotos(a.photos, NOW + 7 * DAY - 1)).toHaveLength(1);
    // 정확히 7일째(expiresAt)에는 만료
    expect(pruneExpiredSquatPhotos(a.photos, NOW + 7 * DAY)).toHaveLength(0);
    expect(parseSquatPhotos(JSON.stringify(a.photos), NOW + 8 * DAY)).toEqual([]);
    // 만료된 사진은 상한 계산에서도 빠져 새 사진을 저장할 수 있다
    expect(canSaveSquatPhoto(a.photos, '2026-12-31', 1, NOW + 7 * DAY)).toBe(true);
    const fresh = addSquatPhoto(a.photos, { dateKey: '2027-01-07', dataUrl: DATA, now: NOW + 7 * DAY, id: 'p2' }, 2);
    expect(fresh.ok).toBe(true);
    if (!fresh.ok) return;
    expect(fresh.photos).toHaveLength(1);
    expect(fresh.photos[0].id).toBe('p2');
  });

  it('localStorage 저장·로드 라운드트립과 잘못된 값 방어', () => {
    const storage = memStorage();
    const a = addSquatPhoto([], { dateKey: '2026-12-31', dataUrl: DATA, now: NOW, id: 'p1' }, 2);
    if (!a.ok) return;
    saveSquatPhotos(storage, a.photos);
    expect(loadSquatPhotos(storage, NOW + 1000)).toEqual(a.photos);
    // 7일 지나면 로드 시 자동 삭제
    expect(loadSquatPhotos(storage, NOW + SQUAT_PHOTO_RETENTION_MS + 1)).toEqual([]);
    expect(parseSquatPhotos('{broken', NOW)).toEqual([]);
    expect(parseSquatPhotos(JSON.stringify([{ id: 'x' }, null]), NOW)).toEqual([]);
    expect(parseSquatPhotos(JSON.stringify({ not: 'array' }), NOW)).toEqual([]);
  });

  it('빈 dataURL 등 잘못된 입력은 저장하지 않는다', () => {
    const bad = addSquatPhoto([], { dateKey: '2026-12-31', dataUrl: '', now: NOW }, 2);
    expect(bad.ok).toBe(false);
    if (bad.ok) return;
    expect(bad.reason).toBe('invalid');
    const stale: SquatPhoto[] = [
      { id: 'old', dateKey: '2026-12-31', dataUrl: DATA, createdAt: NOW - 8 * DAY, expiresAt: NOW - DAY },
    ];
    expect(parseSquatPhotos(JSON.stringify(stale), NOW)).toEqual([]);
  });
});

describe('v2.0.4 부모 설정 스쿼트 스냅샷 — 자녀 스쿼트 중 조용히 저장 · 부모 미션은 사진 안 찍음', () => {
  const ON = { enabled: true, maxPerDay: 2 as const };
  const OFF = { enabled: false, maxPerDay: 2 as const };
  const TODAY = '2026-12-31';

  it('부모 규칙 카드 문구: 스쿼트 스냅샷 남기기 · 7일 자동 삭제 · 자녀 스쿼트에만 적용', () => {
    expect(SQUAT_SNAPSHOT_COPY.title).toBe('스쿼트 스냅샷 남기기');
    expect(SQUAT_SNAPSHOT_COPY.on).toBe('ON');
    expect(SQUAT_SNAPSHOT_COPY.off).toBe('OFF');
    expect(SQUAT_SNAPSHOT_COPY.maxPerDayLabel).toBe('하루 저장 매수');
    expect(SQUAT_SNAPSHOT_COPY.note).toBe('기기 내 저장 · 촬영 후 7일 자동 삭제 · 마이크·영상 저장 없음');
    expect(SQUAT_SNAPSHOT_COPY.scopeNote).toBe('자녀 스쿼트에만 적용 · 부모 미션은 사진 안 찍음');
    expect(SQUAT_PHOTO_MAX_PER_DAY_OPTIONS).toEqual([1, 2]);
    expect(SQUAT_SNAPSHOT_REPS_PER_CAPTURE).toBe(10);
    // 7일 자동 삭제 정책은 그대로다
    expect(SQUAT_PHOTO_RETENTION_DAYS).toBe(7);
    expect(squatPhotoPolicyLine(2)).toBe('하루 최대 2장 · 기기 내 저장 · 촬영 후 7일 자동 삭제');
  });

  it('부모 설정 ON일 때만, 세트(10개)를 새로 채운 순간에만 저장한다', () => {
    const base = { settings: ON, photos: [], dateKey: TODAY, now: NOW };
    expect(shouldAutoCaptureSquatSnapshot({ ...base, prevReps: 0, nextReps: 1 })).toBe(false);
    expect(shouldAutoCaptureSquatSnapshot({ ...base, prevReps: 0, nextReps: 9 })).toBe(false);
    expect(shouldAutoCaptureSquatSnapshot({ ...base, prevReps: 0, nextReps: 10 })).toBe(true);
    expect(shouldAutoCaptureSquatSnapshot({ ...base, prevReps: 10, nextReps: 11 })).toBe(false);
    expect(shouldAutoCaptureSquatSnapshot({ ...base, prevReps: 10, nextReps: 19 })).toBe(false);
    expect(shouldAutoCaptureSquatSnapshot({ ...base, prevReps: 10, nextReps: 20 })).toBe(true);
    // 부모가 끄면(OFF) 몇 개를 세도 저장하지 않는다
    expect(shouldAutoCaptureSquatSnapshot({ ...base, settings: OFF, prevReps: 0, nextReps: 10 })).toBe(false);
    expect(shouldAutoCaptureSquatSnapshot({ ...base, settings: OFF, prevReps: 20, nextReps: 30 })).toBe(false);
    // 초기화처럼 줄어드는 변화·같은 값은 저장하지 않는다
    expect(shouldAutoCaptureSquatSnapshot({ ...base, prevReps: 30, nextReps: 0 })).toBe(false);
    expect(shouldAutoCaptureSquatSnapshot({ ...base, prevReps: 10, nextReps: 10 })).toBe(false);
    expect(shouldAutoCaptureSquatSnapshot({ ...base, prevReps: Number.NaN, nextReps: 10 })).toBe(true);
  });

  it('하루 저장 매수(1장/2장)에 도달하면 더 저장하지 않는다', () => {
    const first = addSquatPhoto([], { dateKey: TODAY, dataUrl: DATA, now: NOW, id: 'p1' }, 2);
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(shouldAutoCaptureSquatSnapshot({ prevReps: 10, nextReps: 20, settings: ON, photos: first.photos, dateKey: TODAY, now: NOW + 1 })).toBe(true);
    const second = addSquatPhoto(first.photos, { dateKey: TODAY, dataUrl: DATA, now: NOW + 1, id: 'p2' }, 2);
    expect(second.ok).toBe(true);
    if (!second.ok) return;
    expect(shouldAutoCaptureSquatSnapshot({ prevReps: 20, nextReps: 30, settings: ON, photos: second.photos, dateKey: TODAY, now: NOW + 2 })).toBe(false);
    // 1장 설정이면 1장에서 이미 멈춘다
    const one = addSquatPhoto([], { dateKey: TODAY, dataUrl: DATA, now: NOW, id: 'p1' }, 1);
    expect(one.ok).toBe(true);
    if (!one.ok) return;
    expect(
      shouldAutoCaptureSquatSnapshot({
        prevReps: 10,
        nextReps: 20,
        settings: { enabled: true, maxPerDay: 1 },
        photos: one.photos,
        dateKey: TODAY,
        now: NOW + 1,
      }),
    ).toBe(false);
    // 상한을 2장으로 바꾸면 다시 저장된다
    expect(
      shouldAutoCaptureSquatSnapshot({
        prevReps: 10,
        nextReps: 20,
        settings: { enabled: true, maxPerDay: 2 },
        photos: one.photos,
        dateKey: TODAY,
        now: NOW + 1,
      }),
    ).toBe(true);
  });

  it('어제 사진은 오늘 매수에 세지 않고, 7일 지난 사진은 자동 정리되어 자리를 비운다', () => {
    const yesterday = addSquatPhoto([], { dateKey: '2026-12-30', dataUrl: DATA, now: NOW - DAY, id: 'y1' }, 2);
    if (!yesterday.ok) return;
    // 어제 2장이 차 있어도 오늘은 새로 저장할 수 있다
    const y2 = addSquatPhoto(yesterday.photos, { dateKey: '2026-12-30', dataUrl: DATA, now: NOW - DAY + 1, id: 'y2' }, 2);
    if (!y2.ok) return;
    expect(shouldAutoCaptureSquatSnapshot({ prevReps: 0, nextReps: 10, settings: ON, photos: y2.photos, dateKey: TODAY, now: NOW })).toBe(true);
    // 오늘 2장을 채운 뒤 7일이 지나면 그 사진들은 만료되어 다시 저장할 수 있다
    const t1 = addSquatPhoto([], { dateKey: TODAY, dataUrl: DATA, now: NOW, id: 't1' }, 2);
    if (!t1.ok) return;
    const t2 = addSquatPhoto(t1.photos, { dateKey: TODAY, dataUrl: DATA, now: NOW + 1, id: 't2' }, 2);
    if (!t2.ok) return;
    expect(shouldAutoCaptureSquatSnapshot({ prevReps: 20, nextReps: 30, settings: ON, photos: t2.photos, dateKey: TODAY, now: NOW + 2 })).toBe(false);
    expect(
      shouldAutoCaptureSquatSnapshot({ prevReps: 20, nextReps: 30, settings: ON, photos: t2.photos, dateKey: TODAY, now: NOW + SQUAT_PHOTO_RETENTION_MS + 10 }),
    ).toBe(true);
    // 7일 뒤 로드하면 만료된 사진은 사라진다
    expect(loadSquatPhotos(memStorage({ [SQUAT_PHOTO_STORAGE_KEY]: JSON.stringify(t2.photos) }), NOW + SQUAT_PHOTO_RETENTION_MS + 1)).toEqual([]);
  });
});
