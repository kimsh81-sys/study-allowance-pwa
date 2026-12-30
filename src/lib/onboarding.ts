// 공부용 시작·온보딩 UI 문구/상태 — v1.8.2 사용자 확정 원칙 유지
// · 짧고 담백한 문구(문구 과다 금지)
// · 과장·허위 표시 위험 문구(금감원, 정부 보증, 수수료 무료, 원천 차단, 국내 저장, 자동 충전 …) 전면 제외
// · 이의제기(dispute) 관련 UI/문구 없음
// · 개인정보·자동판정 문구는 src/lib/privacyCopy.ts 에서 관리한다
// 이 파일의 상수는 단위 테스트(tests/onboarding.test.ts)로 검증한다.

import type { Role } from '../types/v18';

export type GongbuyongMascotVariant = 'reading' | 'avatar' | 'trophy' | 'goal' | 'ai' | 'piggy' | 'shield';

export interface OnboardingCard {
  id: string;
  /** 카드 제목 (질문/문제 제기) */
  title: string;
  /** 카드 본문 (짧은 답/설명) */
  body: string;
  mascot: GongbuyongMascotVariant;
}

/** 자녀 온보딩 3장 — 간결·당당한 톤 */
export const CHILD_ONBOARDING_CARDS: OnboardingCard[] = [
  {
    id: 'child-1',
    title: '매번 용돈 사정해야 할까요?',
    body: '당당하게 공부하고 직접 받아요!',
    mascot: 'trophy',
  },
  {
    id: 'child-2',
    title: '주별·월별 목표를 세워요!',
    body: '계획 있게 공부하고, 초과 달성 보너스도!',
    mascot: 'goal',
  },
  {
    id: 'child-3',
    title: 'AI로 순공% 확인!',
    body: '문제집도 인강도 OK · 절전 모드 · 화면 인증만으로 자동 적립!',
    mascot: 'ai',
  },
];

/** 부모 온보딩 4장 — 안심·투명·과장 금지 */
export const PARENT_ONBOARDING_CARDS: OnboardingCard[] = [
  {
    id: 'parent-1',
    title: '용돈, 그냥 주고 계셨나요?',
    body: '노력해서 받는 용돈이 돈의 가치를 알려줘요.',
    mascot: 'piggy',
  },
  {
    id: 'parent-2',
    title: '목표 설정부터 특별 포상까지!',
    body: '앱 이탈은 자동 감지! 세뱃돈·칭찬 포상도 한 번에 기록해요.',
    mascot: 'goal',
  },
  {
    id: 'parent-3',
    title: '돈을 앱에 맡기지 않아요!',
    body: '공부 기록만 투명하게 쌓고, 용돈은 부모님이 확인 후 직접 보내세요.',
    mascot: 'shield',
  },
  {
    id: 'parent-4',
    title: 'AI가 순공%를 확인해요!',
    body: '아이의 한 시간을 5초 만에 확인하고, 클릭 한 번으로 승인해요.',
    mascot: 'ai',
  },
];

export function getOnboardingCards(role: Role): OnboardingCard[] {
  return role === 'parent' ? PARENT_ONBOARDING_CARDS : CHILD_ONBOARDING_CARDS;
}

/** 과장·허위 표시 위험이 있어 쓰지 않는 문구 (v1.8.2 확정 원칙) */
export const FORBIDDEN_CLAIMS: string[] = [
  '금감원',
  '금융감독원',
  '정부 보증',
  '수수료 무료',
  '충전',
  '환급',
  '스마트폰 원천 차단',
  '원천 차단',
  '국내 저장',
  '자동 충전',
  '이의제기',
  '이의 신청',
];

export function containsForbiddenClaim(text: string): boolean {
  return FORBIDDEN_CLAIMS.some((claim) => text.includes(claim));
}

/** 온보딩·시작 화면에서 사용자에게 보이는 모든 문구 */
export function collectOnboardingCopy(): string[] {
  const cards = [...CHILD_ONBOARDING_CARDS, ...PARENT_ONBOARDING_CARDS];
  return [
    '공부하면 용돈줌',
    '공부용',
    '공부하면 용돈 받는, 공부용!',
    '간편하게 시작해요',
    '이미 계정이 있어요? 로그인',
    '어떤 역할로 시작할까요?',
    '나에게 맞는 역할을 선택해 주세요',
    ...ROLE_OPTIONS.flatMap((r) => [r.title, r.desc]),
    ...SOCIAL_PROVIDERS.map((p) => p.label),
    ...cards.flatMap((c) => [c.title, c.body]),
    EXERCISE_COMING_SOON.title,
    EXERCISE_COMING_SOON.body,
  ];
}

export interface RoleOption {
  role: Role;
  title: string;
  desc: string;
}

export const ROLE_OPTIONS: RoleOption[] = [
  { role: 'parent', title: '용돈을 줄 부모님', desc: '자녀의 공부 습관을 관리하고 용돈을 줘요' },
  { role: 'child', title: '용돈을 받을 학생', desc: '공부 목표를 달성하고 용돈을 받아요' },
];

export type SocialProviderId = 'google' | 'naver' | 'kakao';

export interface SocialProvider {
  id: SocialProviderId;
  label: string;
  /** Supabase OAuth 로 바로 연결할 수 있는지 (네이버는 미지원 → 체험/초대 흐름으로 연결) */
  supabaseOAuth: boolean;
}

export const SOCIAL_PROVIDERS: SocialProvider[] = [
  { id: 'google', label: 'Google로 계속하기', supabaseOAuth: true },
  { id: 'naver', label: '네이버로 계속하기', supabaseOAuth: false },
  { id: 'kakao', label: '카카오로 계속하기', supabaseOAuth: true },
];

/**
 * 간편 로그인 버튼을 눌렀을 때의 동작.
 * · 'oauth' — Supabase OAuth 로 리다이렉트 (provider 활성화 + VITE_SUPABASE_OAUTH=1 일 때만)
 * · 'role'  — 체험 흐름처럼 역할 선택 단계로 진행
 */
export type SocialLoginAction = 'oauth' | 'role';

/**
 * VITE_SUPABASE_OAUTH 플래그(기본 off)가 켜져 있고, Supabase 클라이언트와 provider 가 준비됐을 때만 OAuth 를 시도한다.
 * 플래그가 꺼져 있으면 signInWithOAuth 를 호출하지 않고 역할 선택으로 넘어간다.
 * (provider 미활성 상태에서 OAuth 로 보내면 Supabase 400 JSON 페이지로 빠지기 때문)
 */
export function resolveSocialLoginAction(
  provider: SocialProvider,
  options: { oauthFlag?: string | boolean | null; hasSupabaseClient?: boolean },
): SocialLoginAction {
  const flagOn = options.oauthFlag === true || options.oauthFlag === '1';
  const supported = provider.supabaseOAuth && (provider.id === 'google' || provider.id === 'kakao');
  return flagOn && options.hasSupabaseClient === true && supported ? 'oauth' : 'role';
}

export type AppLanguage = 'ko' | 'en';

export const LANGUAGE_OPTIONS: { value: AppLanguage; label: string; available: boolean }[] = [
  { value: 'ko', label: '한국어', available: true },
  { value: 'en', label: 'English', available: false },
];

// ---------------------------------------------------------------------------
// 온보딩 진행 상태 (localStorage) — 재방문 사용자·체험 흐름 보호
// ---------------------------------------------------------------------------
export const ONBOARDING_STORAGE_KEY = 'study-allowance-v1.8-gongbuyong-onboarding';

export interface OnboardingState {
  completed: boolean;
  role: Role | null;
  language: AppLanguage;
  provider: SocialProviderId | null;
  completedAt: string | null;
}

export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export function defaultOnboardingState(): OnboardingState {
  return { completed: false, role: null, language: 'ko', provider: null, completedAt: null };
}

/** 저장값(JSON 문자열)을 안전하게 해석한다 — 깨진 값은 기본값으로 대체 */
export function parseOnboardingState(raw: string | null): OnboardingState {
  const base = defaultOnboardingState();
  if (!raw) return base;
  try {
    const parsed = JSON.parse(raw) as Partial<OnboardingState> | null;
    if (!parsed || typeof parsed !== 'object') return base;
    const role = parsed.role === 'parent' || parsed.role === 'child' ? parsed.role : null;
    const provider =
      parsed.provider === 'google' || parsed.provider === 'naver' || parsed.provider === 'kakao'
        ? parsed.provider
        : null;
    const language: AppLanguage = parsed.language === 'en' ? 'en' : 'ko';
    return {
      completed: parsed.completed === true,
      role,
      language,
      provider,
      completedAt: typeof parsed.completedAt === 'string' ? parsed.completedAt : null,
    };
  } catch {
    return base;
  }
}

function resolveStorage(storage?: KeyValueStorage | null): KeyValueStorage | null {
  if (storage) return storage;
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

export function readOnboardingState(storage?: KeyValueStorage | null): OnboardingState {
  const store = resolveStorage(storage);
  if (!store) return defaultOnboardingState();
  try {
    return parseOnboardingState(store.getItem(ONBOARDING_STORAGE_KEY));
  } catch {
    return defaultOnboardingState();
  }
}

export function writeOnboardingState(
  patch: Partial<OnboardingState>,
  storage?: KeyValueStorage | null,
): OnboardingState {
  const next: OnboardingState = { ...readOnboardingState(storage), ...patch };
  const store = resolveStorage(storage);
  if (store) {
    try {
      store.setItem(ONBOARDING_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // 저장 실패해도 화면 흐름은 계속 동작
    }
  }
  return next;
}

export function completeOnboarding(
  role: Role,
  extra: Partial<OnboardingState> = {},
  storage?: KeyValueStorage | null,
): OnboardingState {
  return writeOnboardingState(
    { completed: true, role, completedAt: new Date().toISOString(), ...extra },
    storage,
  );
}

export function resetOnboardingState(storage?: KeyValueStorage | null): void {
  const store = resolveStorage(storage);
  if (!store) return;
  try {
    store.removeItem(ONBOARDING_STORAGE_KEY);
  } catch {
    // ignore
  }
}

export function hasCompletedOnboarding(storage?: KeyValueStorage | null): boolean {
  return readOnboardingState(storage).completed;
}

// ---------------------------------------------------------------------------
// 하단 내비게이션 (홈 · 공부용 · 운동용(곧 오픈) · 마이)
// ---------------------------------------------------------------------------
export type BottomNavKey = 'home' | 'study' | 'exercise' | 'my';

export interface BottomNavItem {
  key: BottomNavKey;
  label: string;
  href?: string;
  comingSoon?: boolean;
  badge?: string;
}

export const EXERCISE_COMING_SOON = {
  title: '운동용은 곧 오픈해요!',
  body: '스쿼트 하루 50개, 달리기 하루 5km처럼 부모님과 운동 계약을 맺고 인증하면 용돈을 받아요.',
  confirm: '확인',
};

export const CHILD_BOTTOM_NAV: BottomNavItem[] = [
  { key: 'home', label: '홈', href: '/child' },
  { key: 'study', label: '공부용', href: '/child/study' },
  { key: 'exercise', label: '운동용', comingSoon: true, badge: '곧 오픈' },
  { key: 'my', label: '마이', href: '/child/my' },
];

export const PARENT_BOTTOM_NAV: BottomNavItem[] = [
  { key: 'home', label: '홈', href: '/parent/payouts' },
  { key: 'study', label: '공부용', href: '/parent/ledger' },
  { key: 'exercise', label: '운동용', comingSoon: true, badge: '곧 오픈' },
  { key: 'my', label: '마이', href: '/parent/my' },
];

export function getBottomNavItems(role: Role): BottomNavItem[] {
  return role === 'parent' ? PARENT_BOTTOM_NAV : CHILD_BOTTOM_NAV;
}

function normalizePath(pathname: string): string {
  if (!pathname) return '/';
  const trimmed = pathname.replace(/\/+$/, '');
  return trimmed === '' ? '/' : trimmed;
}

/** 기존 라우트(기록·용돈·규칙)도 마이 탭 아래로 묶어 활성 표시한다 */
export function isBottomNavActive(item: BottomNavItem, pathname: string, role: Role): boolean {
  const path = normalizePath(pathname);
  if (role === 'parent') {
    if (item.key === 'home') return path === '/parent' || path === '/parent/payouts';
    if (item.key === 'study') return path === '/parent/ledger';
    if (item.key === 'my') return path === '/parent/my' || path === '/parent/rules';
    return false;
  }
  if (item.key === 'home') return path === '/child';
  if (item.key === 'study') return path === '/child/study';
  if (item.key === 'my') return path === '/child/my' || path === '/child/records' || path === '/child/wallet';
  return false;
}
