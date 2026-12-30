/**
 * 레거시 스쿼트 스냅샷 localStorage 키 선별 정리 — 앱 부팅 시 1회 실행하는 안전한 마이그레이션.
 *
 * 근거 (실제 커밋 확인):
 * - v2.0.3(`7fef75b`) `src/lib/squatPhotos.ts` L7~8 에서 아래 두 키를 새로 저장했다.
 *   · `study_allowance_squat_photos_v1`        — 스쿼트 인증 사진(dataURL) 목록.
 *     썸네일은 별도 키 없이 이 목록의 같은 dataURL 로 그렸다.
 *   · `study_allowance_squat_photo_settings_v1` — 부모의 스쿼트 스냅샷 설정(enabled·maxPerDay).
 * - v2.0.4(`91f4e09`) `src/lib/squatPhotos.ts` L10~11 에서도 같은 키를 그대로 사용했다.
 * - v2.0.5(`3002172`)에서 기능과 함께 파일이 삭제됐지만, 이미 기기에 저장된 값은 남아 있다.
 *
 * 원칙:
 * - 삭제 대상은 위 레거시 키 2개뿐이며, 정확히 같은 이름의 키만 지운다.
 * - 전체 초기화(clear 메서드 호출)나 전체 키 순회는 절대 하지 않는다.
 * - 공부 랜덤 스냅샷(`study-allowance-v1.8-mock-v2` 안의 `snapshots`)과 부모의 공부 스냅샷 설정
 *   (`rules.optional_snapshot_enabled`, 규칙 화면 `rule-snapshot-toggle`), 타이머·포인트·정산서·
 *   온보딩·현행 스쿼트 기록(`study-allowance-v2-squat-local`, `study-allowance-parent-squat-points-v1`)은
 *   건드리지 않는다.
 * - localStorage가 없거나 접근·삭제가 예외를 던져도(프라이빗 모드·저장소 차단 등) 앱 부팅을 막지 않는다.
 */

/** v2.0.3(`7fef75b`)~v2.0.4(`91f4e09`)에서만 쓰였고 v2.0.5(`3002172`)에서 제거된 레거시 키 (정확 일치만 삭제) */
export const LEGACY_SQUAT_SNAPSHOT_STORAGE_KEYS = [
  'study_allowance_squat_photos_v1',
  'study_allowance_squat_photo_settings_v1',
] as const;

export type LegacySquatSnapshotStorageKey = (typeof LEGACY_SQUAT_SNAPSHOT_STORAGE_KEYS)[number];

export interface LegacySquatPurgeStorage {
  getItem(key: string): string | null;
  removeItem(key: string): void;
}

export interface LegacySquatPurgeResult {
  /** 실제로 존재해서 지워진 레거시 키 */
  removed: string[];
  /** 접근·삭제가 실패한 레거시 키 (예외는 삼키고 앱은 그대로 계속 동작) */
  failed: string[];
}

function resolveLocalStorage(): LegacySquatPurgeStorage | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    return localStorage;
  } catch {
    // 쿠키·저장소가 차단된 환경에서는 localStorage 접근 자체가 예외를 던질 수 있다
    return null;
  }
}

/**
 * 레거시 스쿼트 스냅샷·설정 키만 선별 삭제한다. 여러 번 호출해도 안전(idempotent)하다.
 * @param storage 테스트용 주입. 생략하면 전역 localStorage를 사용한다.
 */
export function purgeLegacySquatSnapshots(storage?: LegacySquatPurgeStorage | null): LegacySquatPurgeResult {
  const result: LegacySquatPurgeResult = { removed: [], failed: [] };

  let store: LegacySquatPurgeStorage | null;
  if (storage === undefined) {
    store = resolveLocalStorage();
  } else {
    store = storage;
  }
  if (!store) return result;

  for (const key of LEGACY_SQUAT_SNAPSHOT_STORAGE_KEYS) {
    try {
      const exists = store.getItem(key) !== null;
      if (!exists) continue;
      store.removeItem(key);
      result.removed.push(key);
    } catch {
      result.failed.push(key);
    }
  }

  return result;
}
