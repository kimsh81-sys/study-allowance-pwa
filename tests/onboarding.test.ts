import { describe, expect, it } from 'vitest';
import {
  CHILD_BOTTOM_NAV,
  CHILD_ONBOARDING_CARDS,
  FORBIDDEN_CLAIMS,
  LANGUAGE_OPTIONS,
  ONBOARDING_STORAGE_KEY,
  PARENT_BOTTOM_NAV,
  PARENT_ONBOARDING_CARDS,
  ROLE_OPTIONS,
  SOCIAL_PROVIDERS,
  collectOnboardingCopy,
  completeOnboarding,
  containsForbiddenClaim,
  getBottomNavItems,
  getOnboardingCards,
  hasCompletedOnboarding,
  isBottomNavActive,
  parseOnboardingState,
  readOnboardingState,
  resetOnboardingState,
  resolveSocialLoginAction,
  writeOnboardingState,
  type KeyValueStorage,
} from '../src/lib/onboarding';

function memoryStorage(): KeyValueStorage & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => {
      data.set(k, v);
    },
    removeItem: (k) => {
      data.delete(k);
    },
  };
}

describe('공부용 온보딩 문구 (v1.8.2 교정안)', () => {
  it('자녀 온보딩은 3장, 부모 온보딩은 4장이다', () => {
    expect(CHILD_ONBOARDING_CARDS).toHaveLength(3);
    expect(PARENT_ONBOARDING_CARDS).toHaveLength(4);
    expect(getOnboardingCards('child')).toEqual(CHILD_ONBOARDING_CARDS);
    expect(getOnboardingCards('parent')).toEqual(PARENT_ONBOARDING_CARDS);
  });

  it('자녀 3장 제목·본문이 확정 교정안과 일치한다', () => {
    expect(CHILD_ONBOARDING_CARDS.map((c) => [c.title, c.body])).toEqual([
      ['공부한 만큼, 직접 벌어요', '용돈을 달라고 하지 말고, 집중해서 받아요.'],
      ['목표를 세우면 보너스까지', '주별·월별 목표를 세우고, 넘기면 보너스가 쌓여요.'],
      ['집중한 시간만 인정해요', '딴짓은 빼고, 책상 앞 집중 시간만 차곡차곡 적립돼요.'],
    ]);
  });

  it('부모 4장 제목·본문이 확정 교정안과 일치한다', () => {
    expect(PARENT_ONBOARDING_CARDS.map((c) => [c.title, c.body])).toEqual([
      ['용돈, 그냥 주지 마세요', '스스로 벌어 쓰는 습관이 돈의 가치를 알려줘요.'],
      ['기준은 부모님이 정해요', '시간당 단가와 주·월 한도, 지급 주기를 직접 정해요.'],
      ['돈은 앱에 맡기지 않아요', '기록만 쌓고, 용돈은 부모님이 확인 후 직접 보내요.'],
      ['집중 기록, 한눈에 확인', '공부 결과를 보고, 한 번에 승인하거나 조정해요.'],
    ]);
  });

  it('과장·허위 표시 위험 문구(금융감독원·정부 보증·수수료 무료·원천 차단·자동 충전 …)가 없다', () => {
    // 교정 전 초안의 위험 문구가 금지 목록에 포함돼 있어야 한다
    for (const claim of ['금융감독원', '정부 보증', '수수료 무료', '원천 차단', '자동 충전']) {
      expect(FORBIDDEN_CLAIMS).toContain(claim);
    }
    for (const text of collectOnboardingCopy()) {
      expect(containsForbiddenClaim(text), text).toBe(false);
    }
    for (const card of [...CHILD_ONBOARDING_CARDS, ...PARENT_ONBOARDING_CARDS]) {
      expect(containsForbiddenClaim(card.title), card.title).toBe(false);
      expect(containsForbiddenClaim(card.body), card.body).toBe(false);
    }
  });

  it('이의제기(dispute) 관련 문구가 없다', () => {
    for (const text of collectOnboardingCopy()) {
      expect(text).not.toMatch(/이의\s*(제기|신청)/);
    }
  });

  it('문구는 짧고 담백하다 (제목 30자·본문 55자 이내)', () => {
    for (const card of [...CHILD_ONBOARDING_CARDS, ...PARENT_ONBOARDING_CARDS]) {
      expect(card.title.length, card.title).toBeLessThanOrEqual(30);
      expect(card.body.length, card.body).toBeLessThanOrEqual(55);
    }
  });

  it('역할 선택·간편 로그인·언어 선택 문구가 있다', () => {
    expect(ROLE_OPTIONS.map((r) => r.title)).toEqual(['용돈을 줄 부모님', '용돈을 받을 학생']);
    expect(SOCIAL_PROVIDERS.map((p) => p.label)).toEqual([
      'Google로 계속하기',
      '네이버로 계속하기',
      '카카오로 계속하기',
    ]);
    expect(LANGUAGE_OPTIONS[0]).toMatchObject({ value: 'ko', label: '한국어', available: true });
  });
});

describe('하단 내비게이션 — 자녀(공부용 · 미션용 · 마이) / 부모(정산서 · 규칙 · 미션용 · 용돈 내역 · 설정)', () => {
  it('자녀 3탭: 공부용 · 미션용 · 마이 — 홈 탭은 제거됐고 각 탭이 실제 라우트로 이동한다', () => {
    expect(CHILD_BOTTOM_NAV.map((i) => i.label)).toEqual(['공부용', '미션용', '마이']);
    expect(CHILD_BOTTOM_NAV.map((i) => i.href)).toEqual([
      '/child/study',
      '/child/mission',
      '/child/my',
    ]);
    expect(CHILD_BOTTOM_NAV.some((i) => (i.key as string) === 'home')).toBe(false);
    expect(CHILD_BOTTOM_NAV.some((i) => i.label === '홈')).toBe(false);
    expect(getBottomNavItems('child')).toEqual(CHILD_BOTTOM_NAV);
  });

  it('부모 5탭: 정산서 · 규칙 · 미션용 · 용돈 내역 · 설정 — 기존 부모 라우트를 그대로 잇는다', () => {
    expect(PARENT_BOTTOM_NAV.map((i) => i.label)).toEqual(['정산서', '규칙', '미션용', '용돈 내역', '설정']);
    expect(PARENT_BOTTOM_NAV.map((i) => i.href)).toEqual([
      '/parent/payouts',
      '/parent/rules',
      '/parent/mission',
      '/parent/ledger',
      '/parent/my',
    ]);
    expect(getBottomNavItems('parent')).toEqual(PARENT_BOTTOM_NAV);
  });

  it('기존 라우트가 탭 활성 상태로 이어진다 (자녀: /child → 공부용, 기록·용돈 → 마이, 미션 → 미션용)', () => {
    const childNav = (key: string) => CHILD_BOTTOM_NAV.find((i) => i.key === key)!;
    expect(isBottomNavActive(childNav('study'), '/child/study', 'child')).toBe(true);
    expect(isBottomNavActive(childNav('study'), '/child', 'child')).toBe(true);
    expect(isBottomNavActive(childNav('mission'), '/child/mission', 'child')).toBe(true);
    expect(isBottomNavActive(childNav('my'), '/child/my', 'child')).toBe(true);
    expect(isBottomNavActive(childNav('my'), '/child/records', 'child')).toBe(true);
    expect(isBottomNavActive(childNav('my'), '/child/wallet', 'child')).toBe(true);
    expect(isBottomNavActive(childNav('mission'), '/child', 'child')).toBe(false);
    expect(isBottomNavActive(childNav('study'), '/child/mission', 'child')).toBe(false);
  });

  it('기존 라우트가 탭 활성 상태로 이어진다 (부모: 정산서 · 규칙 · 미션용 · 용돈 내역 · 설정)', () => {
    const parentNav = (key: string) => PARENT_BOTTOM_NAV.find((i) => i.key === key)!;
    expect(isBottomNavActive(parentNav('settlement'), '/parent', 'parent')).toBe(true);
    expect(isBottomNavActive(parentNav('settlement'), '/parent/payouts', 'parent')).toBe(true);
    expect(isBottomNavActive(parentNav('rules'), '/parent/rules', 'parent')).toBe(true);
    expect(isBottomNavActive(parentNav('mission'), '/parent/mission', 'parent')).toBe(true);
    expect(isBottomNavActive(parentNav('mission'), '/parent/rules', 'parent')).toBe(false);
    expect(isBottomNavActive(parentNav('ledger'), '/parent/ledger', 'parent')).toBe(true);
    expect(isBottomNavActive(parentNav('settings'), '/parent/my', 'parent')).toBe(true);
    expect(isBottomNavActive(parentNav('ledger'), '/parent/payouts', 'parent')).toBe(false);
  });
});

describe('온보딩 진행 상태 (localStorage) — 재방문 사용자 보호', () => {
  it('저장값이 없거나 깨져 있으면 기본값(미완료 · 한국어)이다', () => {
    expect(parseOnboardingState(null)).toEqual({
      completed: false,
      role: null,
      language: 'ko',
      provider: null,
      completedAt: null,
    });
    expect(parseOnboardingState('{not-json')).toEqual(parseOnboardingState(null));
    expect(parseOnboardingState(JSON.stringify({ completed: 'yes', role: 'teacher' })).completed).toBe(false);
    expect(parseOnboardingState(JSON.stringify({ completed: true, role: 'teacher' })).role).toBeNull();
    expect(readOnboardingState()).toEqual(parseOnboardingState(null));
  });

  it('역할·언어·제공자를 저장하고 완료 시 completed=true 가 된다', () => {
    const store = memoryStorage();
    expect(hasCompletedOnboarding(store)).toBe(false);

    writeOnboardingState({ provider: 'kakao', language: 'ko' }, store);
    expect(readOnboardingState(store)).toMatchObject({ completed: false, provider: 'kakao' });

    const done = completeOnboarding('parent', {}, store);
    expect(done.completed).toBe(true);
    expect(done.role).toBe('parent');
    expect(done.provider).toBe('kakao');
    expect(done.completedAt).not.toBeNull();
    expect(hasCompletedOnboarding(store)).toBe(true);
    expect(store.data.has(ONBOARDING_STORAGE_KEY)).toBe(true);

    resetOnboardingState(store);
    expect(hasCompletedOnboarding(store)).toBe(false);
    expect(store.data.has(ONBOARDING_STORAGE_KEY)).toBe(false);
  });
});

describe('간편 로그인 버튼 동작 (VITE_SUPABASE_OAUTH 플래그, 기본 off)', () => {
  const byId = (id: string) => SOCIAL_PROVIDERS.find((p) => p.id === id)!;

  it('플래그가 꺼져 있으면(기본) Google·카카오·네이버 모두 signInWithOAuth 없이 역할 선택으로 간다', () => {
    for (const provider of SOCIAL_PROVIDERS) {
      // 플래그 미설정 · 빈 문자열 · '0' 모두 off — Supabase 클라이언트가 있어도 OAuth 로 보내지 않는다
      for (const oauthFlag of [undefined, '', '0']) {
        expect(
          resolveSocialLoginAction(provider, { oauthFlag, hasSupabaseClient: true }),
          `${provider.id} (flag=${String(oauthFlag)})`,
        ).toBe('role');
      }
    }
  });

  it('플래그가 1이고 Supabase 클라이언트가 있을 때만 Google·카카오가 OAuth 로 간다', () => {
    expect(resolveSocialLoginAction(byId('google'), { oauthFlag: '1', hasSupabaseClient: true })).toBe('oauth');
    expect(resolveSocialLoginAction(byId('kakao'), { oauthFlag: '1', hasSupabaseClient: true })).toBe('oauth');
    // 네이버는 Supabase OAuth 미지원 → 항상 역할 선택
    expect(resolveSocialLoginAction(byId('naver'), { oauthFlag: '1', hasSupabaseClient: true })).toBe('role');
    // Supabase 클라이언트가 없으면 플래그가 켜져 있어도 역할 선택
    expect(resolveSocialLoginAction(byId('google'), { oauthFlag: '1', hasSupabaseClient: false })).toBe('role');
  });
});
