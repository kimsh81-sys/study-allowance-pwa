import { afterEach, describe, expect, it } from 'vitest';
// @ts-expect-error -- @types/node 미설치(번들 의존성 없음). 테스트 런타임(vitest/node)에는 Node 내장 모듈이 있다
import { readFileSync, readdirSync, statSync } from 'node:fs';
import {
  LEGACY_SQUAT_SNAPSHOT_STORAGE_KEYS,
  purgeLegacySquatSnapshots,
  type LegacySquatPurgeStorage,
} from '../src/lib/purgeLegacySquatSnapshots';

const read = (path: string): string => readFileSync(path, 'utf8');

function sourceFiles(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = `${dir}/${name}`;
    if (statSync(full).isDirectory()) sourceFiles(full, out);
    else if (/\.(ts|tsx)$/.test(name)) out.push(full);
  }
  return out;
}

class MemoryStorage implements LegacySquatPurgeStorage {
  readonly map = new Map<string, string>();

  constructor(initial: Record<string, string> = {}) {
    for (const [key, value] of Object.entries(initial)) this.map.set(key, value);
  }

  getItem(key: string): string | null {
    return this.map.has(key) ? (this.map.get(key) as string) : null;
  }

  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }

  removeItem(key: string): void {
    this.map.delete(key);
  }

  dump(): Record<string, string> {
    return Object.fromEntries(this.map);
  }
}

// v2.0.3(`7fef75b`) src/lib/squatPhotos.ts L7~8, v2.0.4(`91f4e09`) L10~11에서 실제로 쓰인 키
const LEGACY_PHOTOS_KEY = 'study_allowance_squat_photos_v1';
const LEGACY_SETTINGS_KEY = 'study_allowance_squat_photo_settings_v1';

// 보존해야 하는 현재 앱 키들
const STUDY_STATE_KEY = 'study-allowance-v1.8-mock-v2';
const ONBOARDING_KEY = 'study-allowance-v1.8-gongbuyong-onboarding';
const SUBJECT_KEY = 'study-allowance-v2-subject';
const SQUAT_LOCAL_KEY = 'study-allowance-v2-squat-local';
const PARENT_POINTS_KEY = 'study-allowance-parent-squat-points-v1';
// 공부 랜덤 스냅샷 전용 키가 생기더라도(접두어가 비슷해도) 건드리면 안 된다
const STUDY_SNAPSHOT_KEY = 'study_allowance_study_snapshots_v1';
const STUDY_SNAPSHOT_SETTINGS_KEY = 'study_allowance_snapshot_settings_v1';

const legacyPhotos = JSON.stringify([
  {
    id: 'squat_photo_1',
    dateKey: '2026-12-31',
    dataUrl: 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD',
    createdAt: 1_767_000_000_000,
    expiresAt: 1_767_600_000_000,
  },
]);
const legacySettings = JSON.stringify({ enabled: true, maxPerDay: 2 });

// 공부 랜덤 스냅샷(snapshots)·부모의 공부 스냅샷 설정(rules.optional_snapshot_enabled)을 포함한 앱 상태
const studyState = JSON.stringify({
  version: 1,
  family: { id: 'fam_1', name: '우리 가족', created_at: '2026-12-29T00:00:00.000Z' },
  rules: {
    family_id: 'fam_1',
    rate_per_hour: 3000,
    weekly_cap: 15000,
    monthly_cap: 50000,
    optional_snapshot_enabled: true,
    snapshot_retention_days: 7,
  },
  snapshots: [
    {
      id: 'snap_study_1',
      session_id: 'ses_seed_1',
      family_id: 'fam_1',
      child_id: 'child_1',
      storage_label: 'study-random-2026-12-31-01',
      width_px: 320,
      taken_at: '2026-12-31T01:00:00.000Z',
      expires_at: '2027-01-07T01:00:00.000Z',
      deleted_at: null,
    },
  ],
  sessions: [{ id: 'ses_seed_1', active_seconds: 3600, credited: 3000 }],
  ledger: [{ id: 'led_1', entry_type: 'auto_credit', amount: 3000 }],
  payoutRequests: [{ id: 'payout_1', amount: 7000, status: 'sent' }],
  timer: { mode: '25_5', running: true, startedAt: 1_767_000_000_000 },
});

const preserved: Record<string, string> = {
  [STUDY_STATE_KEY]: studyState,
  [ONBOARDING_KEY]: JSON.stringify({ completed: true, role: 'child', language: 'ko', provider: 'google', completedAt: '2026-12-30T00:00:00.000Z' }),
  [SUBJECT_KEY]: 'math',
  [SQUAT_LOCAL_KEY]: JSON.stringify({ dateKey: '2026-12-31', reps: 30, rewardPer10: 100, dailyCapReps: 100 }),
  [PARENT_POINTS_KEY]: JSON.stringify({ dateKey: '2026-12-31', reps: 20, bankedPoints: 40 }),
  [STUDY_SNAPSHOT_KEY]: JSON.stringify([{ id: 'study_snap_1', dataUrl: 'data:image/jpeg;base64,U1RVRA==' }]),
  [STUDY_SNAPSHOT_SETTINGS_KEY]: JSON.stringify({ enabled: true, maxPerDay: 3 }),
  'some-other-app-state': 'keep-me',
};

function seededStorage(): MemoryStorage {
  return new MemoryStorage({
    [LEGACY_PHOTOS_KEY]: legacyPhotos,
    [LEGACY_SETTINGS_KEY]: legacySettings,
    ...preserved,
  });
}

describe('레거시 스쿼트 스냅샷 localStorage 키 선별 purge', () => {
  it('커밋 근거에서 찾은 레거시 키는 정확히 2개다 (사진 목록 · 부모 설정)', () => {
    expect([...LEGACY_SQUAT_SNAPSHOT_STORAGE_KEYS]).toEqual([LEGACY_PHOTOS_KEY, LEGACY_SETTINGS_KEY]);
  });

  it('발견된 레거시 스쿼트 키 2개가 실제로 삭제된다', () => {
    const store = seededStorage();
    expect(store.getItem(LEGACY_PHOTOS_KEY)).toBe(legacyPhotos);
    expect(store.getItem(LEGACY_SETTINGS_KEY)).toBe(legacySettings);

    const result = purgeLegacySquatSnapshots(store);

    expect(result.removed).toEqual([LEGACY_PHOTOS_KEY, LEGACY_SETTINGS_KEY]);
    expect(result.failed).toEqual([]);
    expect(store.getItem(LEGACY_PHOTOS_KEY)).toBeNull();
    expect(store.getItem(LEGACY_SETTINGS_KEY)).toBeNull();
    expect(store.map.has(LEGACY_PHOTOS_KEY)).toBe(false);
    expect(store.map.has(LEGACY_SETTINGS_KEY)).toBe(false);
  });

  it('공부 랜덤 스냅샷·부모의 공부 스냅샷 설정·일반 앱 상태 키는 100% 그대로 보존된다', () => {
    const store = seededStorage();
    const before = store.dump();

    const result = purgeLegacySquatSnapshots(store);

    expect(result.removed).toHaveLength(2);
    expect(store.dump()).toEqual(preserved);
    // 지운 것은 레거시 키 2개뿐 — 키 개수도 정확히 2만 줄었다
    expect(store.map.size).toBe(Object.keys(before).length - 2);

    // 공부 랜덤 스냅샷 데이터와 부모의 공부 스냅샷 설정(rule-snapshot-toggle 이 바꾸는 값)이 그대로다
    const state = JSON.parse(store.getItem(STUDY_STATE_KEY) as string) as {
      rules: { optional_snapshot_enabled: boolean };
      snapshots: { id: string; storage_label: string }[];
    };
    expect(state.rules.optional_snapshot_enabled).toBe(true);
    expect(state.snapshots).toHaveLength(1);
    expect(state.snapshots[0].id).toBe('snap_study_1');
    expect(state.snapshots[0].storage_label).toBe('study-random-2026-12-31-01');

    // 원문 문자열도 한 글자도 바뀌지 않았다
    for (const [key, value] of Object.entries(preserved)) {
      expect(store.getItem(key)).toBe(value);
    }
  });

  it('부모가 꺼 둔 공부 스냅샷 설정(OFF)도 덮지 않고 그대로 둔다', () => {
    const offState = JSON.stringify({
      version: 1,
      rules: { optional_snapshot_enabled: false, snapshot_retention_days: 7 },
      snapshots: [],
      ledger: [],
    });
    const store = new MemoryStorage({
      [LEGACY_PHOTOS_KEY]: legacyPhotos,
      [LEGACY_SETTINGS_KEY]: legacySettings,
      [STUDY_STATE_KEY]: offState,
    });

    purgeLegacySquatSnapshots(store);

    expect(store.getItem(STUDY_STATE_KEY)).toBe(offState);
    expect(JSON.parse(store.getItem(STUDY_STATE_KEY) as string).rules.optional_snapshot_enabled).toBe(false);
  });

  it('정확히 같은 이름의 레거시 키만 지운다 — 비슷한 이름·접두어 키는 건드리지 않는다', () => {
    const lookalikes = {
      study_allowance_squat_photos_v1_backup: 'backup',
      study_allowance_squat_photos_v2: 'future',
      study_allowance_squat_photo_settings_v1_old: 'old',
      x_study_allowance_squat_photos_v1: 'prefixed',
      'study-allowance-v2-squat-local': 'active-squat',
    };
    const store = new MemoryStorage({
      [LEGACY_PHOTOS_KEY]: legacyPhotos,
      ...lookalikes,
    });

    const result = purgeLegacySquatSnapshots(store);

    expect(result.removed).toEqual([LEGACY_PHOTOS_KEY]);
    expect(store.getItem(LEGACY_PHOTOS_KEY)).toBeNull();
    expect(store.dump()).toEqual(lookalikes);
  });

  it('재실행해도 안전하다 (idempotent) — 두 번째 호출은 아무것도 지우지 않는다', () => {
    const store = seededStorage();

    const first = purgeLegacySquatSnapshots(store);
    const afterFirst = store.dump();
    const second = purgeLegacySquatSnapshots(store);
    const third = purgeLegacySquatSnapshots(store);

    expect(first.removed).toHaveLength(2);
    expect(second).toEqual({ removed: [], failed: [] });
    expect(third).toEqual({ removed: [], failed: [] });
    expect(store.dump()).toEqual(afterFirst);
    expect(store.dump()).toEqual(preserved);
  });

  it('레거시 키가 없던 기기(신규 사용자)에서는 아무 일도 하지 않는다', () => {
    const store = new MemoryStorage({ ...preserved });
    const result = purgeLegacySquatSnapshots(store);
    expect(result).toEqual({ removed: [], failed: [] });
    expect(store.dump()).toEqual(preserved);
  });

  it('localStorage 접근·삭제가 예외를 던져도 밖으로 던지지 않고 실패 키만 보고한다', () => {
    const throwingRead: LegacySquatPurgeStorage = {
      getItem: () => {
        throw new DOMException('SecurityError');
      },
      removeItem: () => {
        throw new DOMException('SecurityError');
      },
    };
    let result = { removed: [] as string[], failed: [] as string[] };
    expect(() => {
      result = purgeLegacySquatSnapshots(throwingRead);
    }).not.toThrow();
    expect(result).toEqual({ removed: [], failed: [LEGACY_PHOTOS_KEY, LEGACY_SETTINGS_KEY] });

    // 읽기는 되지만 첫 번째 키 삭제만 실패하는 경우 — 두 번째 키는 계속 지운다
    const removeFailsForFirst: LegacySquatPurgeStorage = {
      getItem: (key) => (key === LEGACY_PHOTOS_KEY || key === LEGACY_SETTINGS_KEY ? 'x' : null),
      removeItem: (key) => {
        if (key === LEGACY_PHOTOS_KEY) throw new Error('remove failed');
      },
    };
    expect(purgeLegacySquatSnapshots(removeFailsForFirst)).toEqual({
      removed: [LEGACY_SETTINGS_KEY],
      failed: [LEGACY_PHOTOS_KEY],
    });

    expect(purgeLegacySquatSnapshots(null)).toEqual({ removed: [], failed: [] });
  });

  describe('전역 localStorage가 없거나 접근 자체가 막혀도 부팅을 막지 않는다', () => {
    const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');

    afterEach(() => {
      if (original) Object.defineProperty(globalThis, 'localStorage', original);
      else delete (globalThis as { localStorage?: unknown }).localStorage;
    });

    it('localStorage가 undefined인 환경', () => {
      Object.defineProperty(globalThis, 'localStorage', { value: undefined, configurable: true, writable: true });
      expect(() => purgeLegacySquatSnapshots()).not.toThrow();
      expect(purgeLegacySquatSnapshots()).toEqual({ removed: [], failed: [] });
    });

    it('localStorage 접근(getter)이 예외를 던지는 환경(쿠키·저장소 차단)', () => {
      Object.defineProperty(globalThis, 'localStorage', {
        configurable: true,
        get() {
          throw new DOMException('The operation is insecure.', 'SecurityError');
        },
      });
      expect(() => purgeLegacySquatSnapshots()).not.toThrow();
      expect(purgeLegacySquatSnapshots()).toEqual({ removed: [], failed: [] });
    });

    it('전역 localStorage가 있으면 주입 없이도 레거시 키만 지운다', () => {
      const store = seededStorage();
      Object.defineProperty(globalThis, 'localStorage', { value: store, configurable: true, writable: true });
      const result = purgeLegacySquatSnapshots();
      expect(result.removed).toEqual([LEGACY_PHOTOS_KEY, LEGACY_SETTINGS_KEY]);
      expect(store.dump()).toEqual(preserved);
    });
  });
});

describe('레거시 purge 부팅 호출 · 안전 불변식', () => {
  it('main.tsx가 렌더 전에 purgeLegacySquatSnapshots()를 1회 호출한다', () => {
    const main = read('src/main.tsx');
    expect(main).toContain("import { purgeLegacySquatSnapshots } from './lib/purgeLegacySquatSnapshots'");
    const callIndex = main.indexOf('purgeLegacySquatSnapshots();');
    const renderIndex = main.indexOf('createRoot(');
    expect(callIndex).toBeGreaterThan(-1);
    expect(renderIndex).toBeGreaterThan(-1);
    expect(callIndex).toBeLessThan(renderIndex);
    // 호출은 정확히 1번
    expect(main.split('purgeLegacySquatSnapshots();').length - 1).toBe(1);
  });

  it('전체 초기화(clear 메서드) · 전체 키 순회 · 다른 저장소 접근이 없다', () => {
    const src = read('src/lib/purgeLegacySquatSnapshots.ts');
    // 주석을 뺀 실제 코드만 검사한다
    const code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
    expect(code).not.toMatch(/\.clear\s*\(/);
    expect(code).not.toContain('sessionStorage');
    expect(code).not.toContain('indexedDB');
    expect(code).not.toContain('caches');
    expect(code).not.toContain('Object.keys');
    expect(code).not.toContain('localStorage.key');
    expect(code).not.toContain('startsWith');
    expect(code).not.toContain('endsWith');
    // 컬렉션을 순회하며 지우지 않는다 — 고정된 키 배열만 for..of 로 돌고, 지우는 곳은 removeItem 하나뿐
    expect(code.match(/\.removeItem\(/g)).toHaveLength(1);
    expect(code.match(/\.setItem\(/g)).toBeNull();
  });

  it('모듈 주석에 커밋 근거(v2.0.3 7fef75b · v2.0.4 91f4e09 · v2.0.5 3002172)가 적혀 있다', () => {
    const src = read('src/lib/purgeLegacySquatSnapshots.ts');
    expect(src).toContain('7fef75b');
    expect(src).toContain('91f4e09');
    expect(src).toContain('3002172');
    expect(src).toContain('v2.0.3');
    expect(src).toContain('v2.0.4');
    expect(src).toContain('v2.0.5');
  });

  it('레거시 키 문자열을 참조하는 소스는 purgeLegacySquatSnapshots.ts 뿐이다', () => {
    const hits: string[] = [];
    for (const file of sourceFiles('src')) {
      if (file === 'src/lib/purgeLegacySquatSnapshots.ts') continue;
      const text = read(file);
      for (const key of [LEGACY_PHOTOS_KEY, LEGACY_SETTINGS_KEY]) {
        if (text.includes(key)) hits.push(`${file}: ${key}`);
      }
    }
    expect(hits).toEqual([]);
  });
});
