import { describe, expect, it } from 'vitest';
import {
  CHILD_BOTTOM_NAV,
  CHILD_ONBOARDING_CARDS,
  EXERCISE_COMING_SOON,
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
      ['매번 용돈 사정해야 할까요?', '당당하게 공부하고 직접 받아요!'],
      ['주별·월별 목표를 세워요!', '계획 있게 공부하고, 초과 달성 보너스도!'],
      ['AI로 순공% 확인!', '문제집도 인강도 OK · 절전 모드 · 화면 인증만으로 자동 적립!'],
    ]);
  });

  it('부모 4장 제목·본문이 확정 교정안과 일치한다', () => {
    expect(PARENT_ONBOARDING_CARDS.map((c) => [c.title, c.body])).toEqual([
      ['용돈, 그냥 주고 계셨나요?', '노력해서 받는 용돈이 돈의 가치를 알려줘요.'],
      ['목표 설정부터 특별 포상까지!', '앱 이탈은 자동 감지! 세뱃돈·칭찬 포상도 한 번에 기록해요.'],
      ['돈을 앱에 맡기지 않아요!', '공부 기록만 투명하게 쌓고, 용돈은 부모님이 확인 후 직접 보내세요.'],
      ['AI가 순공%를 확인해요!', '아이의 한 시간을 5초 만에 확인하고, 클릭 한 번으로 승인해요.'],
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

describe('공부용 하단 내비게이션 (홈 · 공부용 · 운동용(곧 오픈) · 마이)', () => {
  it('자녀·부모 모두 4탭이고 운동용은 곧 오픈 배지로만 둔다', () => {
    for (const nav of [CHILD_BOTTOM_NAV, PARENT_BOTTOM_NAV]) {
      expect(nav.map((i) => i.label)).toEqual(['홈', '공부용', '운동용', '마이']);
      const exercise = nav.find((i) => i.key === 'exercise');
      expect(exercise).toMatchObject({ comingSoon: true, badge: '곧 오픈' });
      expect(exercise?.href).toBeUndefined();
      expect(nav.filter((i) => i.href).every((i) => !i.comingSoon)).toBe(true);
    }
    expect(getBottomNavItems('child')).toEqual(CHILD_BOTTOM_NAV);
    expect(getBottomNavItems('parent')).toEqual(PARENT_BOTTOM_NAV);
  });

  it('운동용 예고 문구는 부모-자녀 운동 계약(스쿼트 50개·달리기 5km)을 짧게 안내한다', () => {
    expect(EXERCISE_COMING_SOON.body).toContain('스쿼트 하루 50개');
    expect(EXERCISE_COMING_SOON.body).toContain('달리기 하루 5km');
    expect(containsForbiddenClaim(EXERCISE_COMING_SOON.body)).toBe(false);
  });

  it('기존 라우트가 탭 활성 상태로 이어진다 (자녀: 기록·용돈 → 마이)', () => {
    const childNav = (key: string) => CHILD_BOTTOM_NAV.find((i) => i.key === key)!;
    expect(isBottomNavActive(childNav('home'), '/child', 'child')).toBe(true);
    expect(isBottomNavActive(childNav('study'), '/child/study', 'child')).toBe(true);
    expect(isBottomNavActive(childNav('my'), '/child/my', 'child')).toBe(true);
    expect(isBottomNavActive(childNav('my'), '/child/records', 'child')).toBe(true);
    expect(isBottomNavActive(childNav('my'), '/child/wallet', 'child')).toBe(true);
    expect(isBottomNavActive(childNav('exercise'), '/child', 'child')).toBe(false);
  });

  it('기존 라우트가 탭 활성 상태로 이어진다 (부모: 규칙 → 마이, 원장 → 공부용)', () => {
    const parentNav = (key: string) => PARENT_BOTTOM_NAV.find((i) => i.key === key)!;
    expect(isBottomNavActive(parentNav('home'), '/parent/payouts', 'parent')).toBe(true);
    expect(isBottomNavActive(parentNav('study'), '/parent/ledger', 'parent')).toBe(true);
    expect(isBottomNavActive(parentNav('my'), '/parent/my', 'parent')).toBe(true);
    expect(isBottomNavActive(parentNav('my'), '/parent/rules', 'parent')).toBe(true);
    expect(isBottomNavActive(parentNav('study'), '/parent/payouts', 'parent')).toBe(false);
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
