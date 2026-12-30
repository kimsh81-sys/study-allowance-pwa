import { useEffect, useState } from 'react';
import { toDateKey } from '../lib/format';
import {
  SQUAT_PHOTO_MAX_PER_DAY_OPTIONS,
  SQUAT_PHOTO_SETTINGS_KEY,
  SQUAT_PHOTO_STORAGE_KEY,
  SQUAT_SNAPSHOT_COPY,
  loadSquatPhotoSettings,
  loadSquatPhotos,
  parseSquatPhotoSettings,
  parseSquatPhotos,
  removeSquatPhoto,
  saveSquatPhotoSettings,
  saveSquatPhotos,
  todaySquatPhotos,
  type SquatPhoto,
  type SquatPhotoSettings,
} from '../lib/squatPhotos';

function localStore(): Storage | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

/**
 * 부모 `규칙` 화면 — 스쿼트 스냅샷 남기기 설정 카드 (v2.0.4)
 * · 부모가 ON/OFF와 하루 저장 매수(1장/2장, 기본 2장)를 정한다.
 * · 자녀가 스쿼트 세트(10개)를 새로 채울 때 조용히 기기 로컬에 저장되고, 자녀 화면에는 어떤 선택 UI도 없다.
 * · 부모 미션(/parent/mission)은 사진을 찍거나 저장하지 않는다.
 * · 저장된 자녀 스쿼트 스냅샷(오늘 1~2장)의 썸네일 미리보기·개별 삭제는 이 카드에서만 한다.
 */
export function SquatSnapshotSettingCard() {
  const [settings, setSettings] = useState<SquatPhotoSettings>(() => loadSquatPhotoSettings(localStore()));
  const [photos, setPhotos] = useState<SquatPhoto[]>(() => loadSquatPhotos(localStore(), Date.now()));

  useEffect(() => {
    saveSquatPhotoSettings(localStore(), settings);
  }, [settings]);

  useEffect(() => {
    saveSquatPhotos(localStore(), photos);
  }, [photos]);

  // 다른 탭(자녀 화면)에서 저장한 스냅샷·설정을 따라간다
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === SQUAT_PHOTO_STORAGE_KEY) {
        setPhotos(parseSquatPhotos(e.newValue, Date.now()));
        return;
      }
      if (e.key === SQUAT_PHOTO_SETTINGS_KEY) {
        setSettings(parseSquatPhotoSettings(e.newValue));
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  // 7일이 지난 스냅샷은 화면으로 돌아올 때 조용히 정리한다
  useEffect(() => {
    const refresh = () => setPhotos(loadSquatPhotos(localStore(), Date.now()));
    document.addEventListener('visibilitychange', refresh);
    return () => document.removeEventListener('visibilitychange', refresh);
  }, []);

  const today = todaySquatPhotos(photos, toDateKey(new Date()));
  const copy = SQUAT_SNAPSHOT_COPY;

  return (
    <section className="card card-pad" data-testid="squat-snapshot-card">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="section-title">{copy.title}</h2>
          <p className="mt-1 text-[12px] font-semibold text-mint-dark" data-testid="squat-snapshot-scope">
            {copy.scopeNote}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <span
            className={`num text-[12px] font-bold ${settings.enabled ? 'text-mint-dark' : 'text-muted'}`}
            data-testid="squat-snapshot-state"
          >
            {settings.enabled ? copy.on : copy.off}
          </span>
          <button
            type="button"
            role="switch"
            aria-checked={settings.enabled}
            aria-label={copy.title}
            onClick={() => setSettings((prev) => ({ ...prev, enabled: !prev.enabled }))}
            data-testid="squat-snapshot-toggle"
            className={`relative h-[30px] w-[52px] shrink-0 rounded-full transition ${
              settings.enabled ? 'bg-[#0B6B50]' : 'bg-slate-200'
            }`}
          >
            <span
              aria-hidden="true"
              className={`absolute top-[3px] h-6 w-6 rounded-full bg-white shadow transition-all ${
                settings.enabled ? 'left-[25px]' : 'left-[3px]'
              }`}
            />
          </button>
        </div>
      </div>

      <div className="mt-3.5 flex items-center justify-between gap-2">
        <span className="text-[13px] font-semibold text-subink">{copy.maxPerDayLabel}</span>
        <div className="flex items-center gap-1.5" role="group" aria-label={copy.maxPerDayLabel}>
          {SQUAT_PHOTO_MAX_PER_DAY_OPTIONS.map((opt) => {
            const active = settings.maxPerDay === opt;
            return (
              <button
                key={opt}
                type="button"
                aria-pressed={active}
                onClick={() => setSettings((prev) => ({ ...prev, maxPerDay: opt }))}
                data-testid={`squat-snapshot-max-${opt}`}
                className={`num min-h-[40px] min-w-[64px] rounded-full border px-3 text-[13px] font-bold transition ${
                  active
                    ? 'pill-active border-transparent shadow-mint'
                    : 'border-line bg-white text-subink hover:bg-slate-50'
                } ${settings.enabled ? '' : 'opacity-60'}`}
              >
                {opt}장
              </button>
            );
          })}
        </div>
      </div>

      <p className="mt-2.5 text-[12px] font-medium leading-relaxed text-muted" data-testid="squat-snapshot-note">
        {copy.note}
      </p>
      {!settings.enabled && (
        <p
          className="mt-2 rounded-2xl bg-slate-50 px-4 py-3 text-[13px] font-medium text-muted"
          data-testid="squat-snapshot-off-note"
        >
          {copy.offNote}
        </p>
      )}

      <div className="mt-4 border-t border-line pt-4">
        <div className="flex items-baseline justify-between gap-2">
          <h3 className="text-[15px] font-bold text-ink">{copy.todayTitle}</h3>
          <span className="num text-[13px] font-semibold text-muted" data-testid="child-squat-snapshot-count">
            {today.length}/{settings.maxPerDay}장
          </span>
        </div>

        {today.length > 0 ? (
          <ul className="mt-3 grid grid-cols-2 gap-2.5" data-testid="child-squat-snapshot-list">
            {today.map((photo) => (
              <li
                key={photo.id}
                className="relative overflow-hidden rounded-2xl border border-line bg-slate-50"
                data-testid="child-squat-snapshot-item"
              >
                <img src={photo.dataUrl} alt="자녀 스쿼트 스냅샷" className="aspect-[4/5] w-full object-cover" />
                <button
                  type="button"
                  onClick={() => setPhotos((prev) => removeSquatPhoto(prev, photo.id))}
                  aria-label="스냅샷 삭제"
                  data-testid="child-squat-snapshot-delete"
                  className="absolute right-1.5 top-1.5 flex h-8 w-8 items-center justify-center rounded-full bg-ink/70 text-[15px] font-bold text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-mint/50"
                >
                  ×
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-[13px] font-medium text-muted" data-testid="child-squat-snapshot-empty">
            {copy.emptyToday}
          </p>
        )}
      </div>
    </section>
  );
}
