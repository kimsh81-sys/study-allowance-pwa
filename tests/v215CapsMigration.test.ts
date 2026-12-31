import { afterEach, describe, expect, it, vi } from 'vitest';
// @ts-expect-error -- @types/node 미설치(번들 의존성 없음). 테스트 런타임(vitest/node)에는 Node 내장 모듈이 있다
import { readFileSync } from 'node:fs';
import {
  CAPS_UNLIMITED_MIGRATION_FLAG_KEY,
  LEGACY_DEFAULT_MONTHLY_CAP,
  LEGACY_DEFAULT_WEEKLY_CAP,
  migrateLegacyCaps,
} from '../src/data/mockStore';

const STORAGE_KEY = 'study-allowance-v1.8-mock-v2';

interface MemStorage {
  data: Record<string, string>;
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem: (key: string) => void;
  clear: () => void;
  key: (index: number) => string | null;
  readonly length: number;
}

function makeStorage(initial: Record<string, string> = {}): MemStorage {
  const data: Record<string, string> = { ...initial };
  return {
    data,
    getItem: (key: string) => (key in data ? data[key] : null),
    setItem: (key: string, value: string) => {
      data[key] = String(value);
    },
    removeItem: (key: string) => {
      delete data[key];
    },
    clear: () => {
      for (const k of Object.keys(data)) delete data[k];
    },
    key: (index: number) => Object.keys(data)[index] ?? null,
    get length() {
      return Object.keys(data).length;
    },
  };
}

type StoreModule = typeof import('../src/data/mockStore');

/** localStorage 를 꽂은 채 mockStore 를 새로 로드한다(모듈 최상단의 초기 로드가 실행됨) */
async function loadFresh(storage: MemStorage): Promise<StoreModule> {
  vi.resetModules();
  vi.stubGlobal('localStorage', storage);
  return import('../src/data/mockStore');
}

function readStoredRules(storage: MemStorage): { weekly_cap: number; monthly_cap: number } {
  const raw = storage.data[STORAGE_KEY];
  expect(raw).toBeTruthy();
  const parsed = JSON.parse(raw) as { rules: { weekly_cap: number; monthly_cap: number } };
  return { weekly_cap: parsed.rules.weekly_cap, monthly_cap: parsed.rules.monthly_cap };
}

function storedStateJson(rules: { weekly_cap: number; monthly_cap: number }): string {
  return JSON.stringify({ version: 1, ledger: [], rules });
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe('v2.0.15 옛날 기본 상한 1회성 마이그레이션 — 순수 함수', () => {
  it('플래그 키와 옛날 기본값 상수가 스펙과 같다', () => {
    expect(CAPS_UNLIMITED_MIGRATION_FLAG_KEY).toBe('study-allowance-v2-caps-unlimited-migrated-v1');
    expect(LEGACY_DEFAULT_WEEKLY_CAP).toBe(15000);
    expect(LEGACY_DEFAULT_MONTHLY_CAP).toBe(50000);
  });

  it('옛날 기본값 15000 / 50000 만 0 / 0 으로 바꾼다', () => {
    const legacy = { weekly_cap: 15000, monthly_cap: 50000 };
    const migrated = migrateLegacyCaps(legacy);
    expect(migrated).toEqual({ weekly_cap: 0, monthly_cap: 0 });
    // 원본 객체는 건드리지 않는다
    expect(legacy).toEqual({ weekly_cap: 15000, monthly_cap: 50000 });
  });

  it('한쪽만 옛날 기본값이면 그쪽만 0 으로 바꾸고 다른 쪽은 보존한다', () => {
    expect(migrateLegacyCaps({ weekly_cap: 15000, monthly_cap: 80000 })).toEqual({
      weekly_cap: 0,
      monthly_cap: 80000,
    });
    expect(migrateLegacyCaps({ weekly_cap: 20000, monthly_cap: 50000 })).toEqual({
      weekly_cap: 20000,
      monthly_cap: 0,
    });
  });

  it('옛날 기본값이 아닌 사용자 커스텀 값(20000 / 80000)은 그대로 같은 객체를 돌려준다', () => {
    const custom = { weekly_cap: 20000, monthly_cap: 80000 };
    const result = migrateLegacyCaps(custom);
    expect(result).toBe(custom);
    expect(result).toEqual({ weekly_cap: 20000, monthly_cap: 80000 });
    expect(migrateLegacyCaps({ weekly_cap: 0, monthly_cap: 0 })).toEqual({ weekly_cap: 0, monthly_cap: 0 });
  });
});

describe('v2.0.15 첫 로드 마이그레이션 — localStorage 상태', () => {
  it('옛날 기본값(15000 / 50000)이 저장된 기기: 첫 로드에 0 / 0 으로 전환 + 플래그 기록 + 저장값 갱신', async () => {
    // 실제 v2.0.15 시드의 전체 스키마를 먼저 얻어 옛 상한만 심는다
    const seedMod = await loadFresh(makeStorage());
    const legacyState = {
      ...seedMod.getAppState(),
      rules: { ...seedMod.getAppState().rules, weekly_cap: 15000, monthly_cap: 50000 },
    };
    const storage = makeStorage({ [STORAGE_KEY]: JSON.stringify(legacyState) });
    expect(storage.getItem(CAPS_UNLIMITED_MIGRATION_FLAG_KEY)).toBeNull();

    const mod = await loadFresh(storage);
    expect(mod.getAppState().rules.weekly_cap).toBe(0);
    expect(mod.getAppState().rules.monthly_cap).toBe(0);
    expect(storage.getItem(CAPS_UNLIMITED_MIGRATION_FLAG_KEY)).toBe('1');
    // 플래그만 남기고 끝내면 다음 로드에서 옛 값이 되살아나므로 저장값도 0/0 으로 갱신돼야 한다
    expect(readStoredRules(storage)).toEqual({ weekly_cap: 0, monthly_cap: 0 });
  });

  it('마이그레이션 뒤 사용자가 다시 15000 / 50000 을 설정·저장하면 재로드해도 그 값이 유지된다', async () => {
    const seedMod = await loadFresh(makeStorage());
    const legacyState = {
      ...seedMod.getAppState(),
      rules: { ...seedMod.getAppState().rules, weekly_cap: 15000, monthly_cap: 50000 },
    };
    const storage = makeStorage({ [STORAGE_KEY]: JSON.stringify(legacyState) });

    // 1차 로드: 마이그레이션
    const first = await loadFresh(storage);
    expect(first.getAppState().rules.weekly_cap).toBe(0);
    expect(storage.getItem(CAPS_UNLIMITED_MIGRATION_FLAG_KEY)).toBe('1');

    // 사용자가 부모 규칙 화면에서 15000 / 50000 을 다시 선택해 저장
    first.updateRules({ weekly_cap: 15000, monthly_cap: 50000 });
    expect(readStoredRules(storage)).toEqual({ weekly_cap: 15000, monthly_cap: 50000 });

    // 재로드(새 모듈 인스턴스): 플래그가 있으니 다시 0 으로 덮어쓰지 않는다
    const second = await loadFresh(storage);
    expect(second.getAppState().rules.weekly_cap).toBe(15000);
    expect(second.getAppState().rules.monthly_cap).toBe(50000);
    expect(storage.getItem(CAPS_UNLIMITED_MIGRATION_FLAG_KEY)).toBe('1');
  });

  it('옛날 기본값이 아닌 커스텀 값(20000 / 80000)은 첫 로드에도 그대로 보존 + 플래그만 기록', async () => {
    const seedMod = await loadFresh(makeStorage());
    const customState = {
      ...seedMod.getAppState(),
      rules: { ...seedMod.getAppState().rules, weekly_cap: 20000, monthly_cap: 80000 },
    };
    const rawBefore = JSON.stringify(customState);
    const storage = makeStorage({ [STORAGE_KEY]: rawBefore });

    const mod = await loadFresh(storage);
    expect(mod.getAppState().rules.weekly_cap).toBe(20000);
    expect(mod.getAppState().rules.monthly_cap).toBe(80000);
    expect(storage.getItem(CAPS_UNLIMITED_MIGRATION_FLAG_KEY)).toBe('1');
    expect(storage.getItem(STORAGE_KEY)).toBe(rawBefore);
  });

  it('옛 상한이 한쪽만 남은 기기: 그쪽만 0 으로, 사용자가 정한 다른 쪽은 보존', async () => {
    const storage = makeStorage({ [STORAGE_KEY]: storedStateJson({ weekly_cap: 15000, monthly_cap: 80000 }) });
    const mod = await loadFresh(storage);
    expect(mod.getAppState().rules.weekly_cap).toBe(0);
    expect(mod.getAppState().rules.monthly_cap).toBe(80000);
    expect(readStoredRules(storage)).toEqual({ weekly_cap: 0, monthly_cap: 80000 });
  });

  it('새 기기(저장값 없음): 0 / 0 시드 + 플래그 기록 → 그 뒤 고른 15000 / 50000 은 재로드해도 유지', async () => {
    const storage = makeStorage();
    const first = await loadFresh(storage);
    expect(first.getAppState().rules.weekly_cap).toBe(0);
    expect(first.getAppState().rules.monthly_cap).toBe(0);
    expect(storage.getItem(CAPS_UNLIMITED_MIGRATION_FLAG_KEY)).toBe('1');

    first.updateRules({ weekly_cap: 15000, monthly_cap: 50000 });
    const second = await loadFresh(storage);
    expect(second.getAppState().rules.weekly_cap).toBe(15000);
    expect(second.getAppState().rules.monthly_cap).toBe(50000);
  });

  it('이미 플래그가 있는 기기는 저장된 15000 / 50000 을 그대로 둔다', async () => {
    const storage = makeStorage({
      [STORAGE_KEY]: storedStateJson({ weekly_cap: 15000, monthly_cap: 50000 }),
      [CAPS_UNLIMITED_MIGRATION_FLAG_KEY]: '1',
    });
    const mod = await loadFresh(storage);
    expect(mod.getAppState().rules.weekly_cap).toBe(15000);
    expect(mod.getAppState().rules.monthly_cap).toBe(50000);
    expect(readStoredRules(storage)).toEqual({ weekly_cap: 15000, monthly_cap: 50000 });
  });
});

describe('v2.0.15 마이그레이션 — 화면 문구 계약 (제한 없음 표시)', () => {
  const read = (path: string): string => readFileSync(path, 'utf8');

  it('두 상한이 모두 0 이면 부모 규칙·학생 공부·부모 원장·세션 화면이 제한 없음으로 표시된다', () => {
    const presets = read('src/lib/allowancePresets.ts');
    expect(presets).toContain("export const CAP_SECTION_LABEL = '상한 걸기 (선택)';");
    expect(presets).toContain("export const CAP_NONE_STATE_TEXT = '현재 제한 없음';");
    expect(presets).toContain("if (isCapUnlimited(cap)) return `${formatWon(safeUsed)} / 제한 없음`;");

    const parentRules = read('src/pages/ParentRulesPage.tsx');
    expect(parentRules).toContain('{CAP_SECTION_LABEL}');
    expect(parentRules).toContain('formatCapState(weeklyCap, monthlyCap)');
    expect(parentRules).toContain('제한 없음 · 공부한 만큼 그대로 적립돼요');

    const childStudy = read('src/pages/ChildStudyPage.tsx');
    expect(childStudy).toContain('formatCapProgress(usage.weekUsed, rules.weekly_cap)');
    expect(childStudy).toContain('formatCapProgress(usage.monthUsed, rules.monthly_cap)');

    const parentLedger = read('src/pages/ParentLedgerPage.tsx');
    expect(parentLedger).toContain('formatCapProgress(usage.weekUsed, state.rules.weekly_cap)');
    expect(parentLedger).toContain('formatCapProgress(usage.monthUsed, state.rules.monthly_cap)');

    const session = read('src/components/StudySessionView.tsx');
    expect(session).toContain("isCapUnlimited(rules.weekly_cap) ? '주 상한 없음'");
  });

  it('마이그레이션 경로는 옛 값과 정확히 같은 값만 바꾸고, 바꾼 결과를 다시 저장한다', () => {
    const store = read('src/data/mockStore.ts');
    expect(store).toContain("study-allowance-v2-caps-unlimited-migrated-v1");
    expect(store).toContain('rules.weekly_cap === LEGACY_DEFAULT_WEEKLY_CAP ? 0 : rules.weekly_cap');
    expect(store).toContain('rules.monthly_cap === LEGACY_DEFAULT_MONTHLY_CAP ? 0 : rules.monthly_cap');
    expect(store).toContain('localStorage.setItem(STORAGE_KEY, JSON.stringify(parsed));');
    expect(store).toContain('localStorage.setItem(CAPS_UNLIMITED_MIGRATION_FLAG_KEY, \'1\');');
  });
});

describe('v2.0.15 미션용(스쿼트) 수동 기록 UI 전면 제거 — 학생 /child/mission · 부모 /parent/mission', () => {
  const read = (path: string): string => readFileSync(path, 'utf8');
  const stripComments = (src: string): string =>
    src
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/(^|[^:])\/\/.*$/gm, '$1')
      .replace(/\{\s*\/\*[\s\S]*?\*\/\s*\}/g, '');

  it('학생·부모 미션용 화면과 공유 패널에 `수동 기록`·`+1개`·`+10개` 버튼/문구가 0건이다', () => {
    const files = [
      'src/components/SquatPosturePanel.tsx',
      'src/pages/ChildMissionPage.tsx',
      'src/pages/ParentMissionPage.tsx',
    ];
    const banned = [
      '수동 기록',
      '+1개',
      '+10개',
      'manualToggle',
      'manual-toggle',
      'manual-details',
      'plus-1',
      'plus-10',
      'onAddTen',
      'onMinusTen',
      'onReset',
      'recordedLabel',
    ];
    for (const f of files) {
      const visible = stripComments(read(f));
      for (const token of banned) {
        expect(visible, `${f} 에 남으면 안 되는 수동 기록 요소: ${token}`).not.toContain(token);
      }
    }
  });

  it('스쿼트 횟수는 카메라 자동 인식(onCount)으로만 올라간다 — 접힌 details·수동 버튼 없음', () => {
    const panel = read('src/components/SquatPosturePanel.tsx');
    expect(panel).toContain('onCount: () => void;');
    expect(panel).toContain('useSquatPoseCamera(onCount)');
    expect(panel).not.toContain('<details');
    expect(panel).not.toContain('<summary');
    expect(panel).not.toContain('onReset');
    expect(panel).toContain("t('posture-reps')");

    const child = read('src/pages/ChildMissionPage.tsx');
    expect(child).toContain('onCount={addOne}');
    expect(child).toContain('applyToday((prev) => stepSquatReps(prev, 1))');
    expect(child).not.toContain('stepSquatReps(prev, 10)');
    expect(child).not.toContain('resetToday');

    const parent = read('src/pages/ParentMissionPage.tsx');
    expect(parent).toContain('onCount={addOne}');
    expect(parent).toContain('addParentSquatReps(prev, toDateKey(new Date()), 1)');
    expect(parent).not.toContain('step(10)');
    expect(parent).not.toContain('resetParentSquatToday');
  });

  it('카메라 에러 문구는 수동 기록을 안내하지 않고, 순수 계산 유틸은 단위 테스트용으로 남아 있다', () => {
    const hook = read('src/lib/useSquatPoseCamera.ts');
    expect(stripComments(hook)).not.toContain('수동 기록');
    expect(hook).toContain('카메라 권한을 확인해 주세요');
    expect(hook).toContain('잠시 뒤 다시 시도해 주세요');

    const exercise = read('src/lib/exercise.ts');
    expect(exercise).toContain('export function stepSquatReps');
    expect(stripComments(exercise)).not.toContain('수동 기록');

    const parentPoints = read('src/lib/parentSquatPoints.ts');
    expect(parentPoints).toContain('export function addParentSquatReps');
    expect(stripComments(parentPoints)).not.toContain('+10개 기록');
    expect(stripComments(parentPoints)).not.toContain('+1개 기록');
  });
});
