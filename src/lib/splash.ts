/**
 * 공부하면 용돈줌 v2.0.18 — 가입 전 첫 화면(스플래시) 영상 헬퍼
 * · 라이트(#FFFFFF)·다크(#0D1110) 2종 mp4 중 현재 테마에 맞는 영상을 고른다.
 * · 노출 규칙: 앱 첫 진입 시 세션당 1회(sessionStorage), ?splash=1 로 테스트 강제 재생, ?splash=0 으로 숨김.
 * · 단위 테스트(tests/v218Splash.test.ts)로 검증한다.
 */

export type SplashVariant = 'light' | 'dark';

export const SPLASH_LIGHT_FILE = 'splash-light.mp4';
export const SPLASH_DARK_FILE = 'splash-dark.mp4';

/** 영상 배경색 — 화면 배경도 같은 색으로 칠해 첫 프레임 전 깜빡임을 막는다 */
export const SPLASH_LIGHT_BG = '#FFFFFF';
export const SPLASH_DARK_BG = '#0D1110';

/** 세션당 1회 노출 플래그 (sessionStorage) */
export const SPLASH_SESSION_KEY = 'study-allowance-v2.0.18-splash-shown';

/** 안전장치 — 영상(5.9초)이 끝나지 않거나 로드가 늦어도 최대 이 시간 뒤에는 앱으로 진입한다 */
export const SPLASH_MAX_MS = 6500;

/** localStorage 테마 설정을 읽을 때 확인하는 키 후보(있으면 시스템 설정보다 우선한다) */
export const THEME_STORAGE_KEYS = [
  'theme',
  'color-theme',
  'colorScheme',
  'study-allowance-theme',
  'study-allowance-v2-theme',
] as const;

export interface ThemeProbe {
  /** <html class="..."> 전체 문자열 */
  htmlClass?: string | null;
  /** <html data-theme="..."> */
  htmlDataTheme?: string | null;
  /** <body data-theme="..."> */
  bodyDataTheme?: string | null;
  /** localStorage 에 저장된 테마 설정값 */
  storedTheme?: string | null;
  /** window.matchMedia('(prefers-color-scheme: dark)').matches */
  prefersDark?: boolean | null;
}

export interface SplashStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export type SplashQuery = 'force' | 'off' | null;

/** 'dark' / 'light' 같은 테마 문자열을 정규화한다. 모르는 값(auto·system 등)은 null */
export function normalizeThemeValue(value: string | null | undefined): SplashVariant | null {
  if (!value) return null;
  const v = value.trim().toLowerCase();
  if (!v) return null;
  if (v === 'dark' || v === 'night' || v === 'dim' || v === 'black') return 'dark';
  if (v === 'light' || v === 'day' || v === 'white' || v === 'bright') return 'light';
  return null;
}

/**
 * 현재 테마가 다크인지 판정한다.
 * 우선순위: html.dark 클래스 → data-theme(html/body) → localStorage 테마 설정 → prefers-color-scheme: dark.
 * (앱의 실제 색은 index.css 의 prefers-color-scheme 미디어 쿼리가 칠하므로, 별도 설정이 없으면 시스템 값을 따른다)
 */
export function resolveSplashVariant(probe: ThemeProbe): SplashVariant {
  const classTokens = (probe.htmlClass ?? '').split(/\s+/).filter(Boolean);
  if (classTokens.some((t) => t === 'dark' || t === 'theme-dark' || t === 'dark-mode')) return 'dark';

  const htmlTheme = normalizeThemeValue(probe.htmlDataTheme);
  if (htmlTheme) return htmlTheme;

  const bodyTheme = normalizeThemeValue(probe.bodyDataTheme);
  if (bodyTheme) return bodyTheme;

  const stored = normalizeThemeValue(probe.storedTheme);
  if (stored) return stored;

  return probe.prefersDark ? 'dark' : 'light';
}

/** ?splash=1(true/on) → 강제 재생, ?splash=0(false/off) → 숨김 */
export function parseSplashQuery(search: string | null | undefined): SplashQuery {
  if (!search) return null;
  let params: URLSearchParams;
  try {
    params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  } catch {
    return null;
  }
  const raw = params.get('splash');
  if (raw == null) return null;
  const v = raw.trim().toLowerCase();
  if (v === '1' || v === 'true' || v === 'on' || v === 'yes') return 'force';
  if (v === '0' || v === 'false' || v === 'off' || v === 'no') return 'off';
  return null;
}

/**
 * 스플래시를 이번 페이지 로드에서 보여 줄지 정하고, 세션 플래그를 세운다.
 * · ?splash=0 → 항상 숨김
 * · ?splash=1 → 플래그와 무관하게 강제 재생(세션 플래그도 세워 둔다)
 * · 그 외 → 이번 세션에 처음일 때만 재생하고 플래그를 세운다
 */
export function resolveSplashShow(options: {
  search?: string | null;
  storage?: SplashStorage | null;
}): { show: boolean; marked: boolean } {
  const query = parseSplashQuery(options.search);
  if (query === 'off') return { show: false, marked: false };

  const storage = options.storage ?? null;

  if (query === 'force') {
    const marked = markShown(storage);
    return { show: true, marked };
  }

  if (!storage) return { show: true, marked: false };

  try {
    if (storage.getItem(SPLASH_SESSION_KEY) === '1') return { show: false, marked: false };
    storage.setItem(SPLASH_SESSION_KEY, '1');
    return { show: true, marked: true };
  } catch {
    // sessionStorage 접근 불가(프라이빗 모드 등) — 이번 로드에서만 보여 주고 넘어간다
    return { show: true, marked: false };
  }
}

function markShown(storage: SplashStorage | null): boolean {
  if (!storage) return false;
  try {
    storage.setItem(SPLASH_SESSION_KEY, '1');
    return true;
  } catch {
    return false;
  }
}

/** GitHub Pages 하위 경로(/study-allowance-pwa/)에서도 깨지지 않게 BASE_URL 기준 URL 을 만든다 */
export function splashVideoUrl(variant: SplashVariant, baseUrl: string): string {
  const base = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  return `${base}${variant === 'dark' ? SPLASH_DARK_FILE : SPLASH_LIGHT_FILE}`;
}

function readStoredTheme(): string | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    for (const key of THEME_STORAGE_KEYS) {
      const value = localStorage.getItem(key);
      if (normalizeThemeValue(value)) return value;
    }
  } catch {
    // localStorage 접근 불가 — 무시
  }
  return null;
}

function prefersDarkNow(): boolean | null {
  try {
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      return window.matchMedia('(prefers-color-scheme: dark)').matches;
    }
  } catch {
    // ignore
  }
  return null;
}

/** 브라우저의 현재 테마를 읽어 스플래시 영상 종류를 고른다 */
export function detectSplashVariant(): SplashVariant {
  if (typeof document === 'undefined') return 'light';
  const html = document.documentElement;
  const body = document.body;
  return resolveSplashVariant({
    htmlClass: html?.className ?? '',
    htmlDataTheme: html?.getAttribute('data-theme') ?? null,
    bodyDataTheme: body?.getAttribute('data-theme') ?? null,
    storedTheme: readStoredTheme(),
    prefersDark: prefersDarkNow(),
  });
}

/** 스플래시가 떠 있는 동안 테마 변경(시스템 다크 전환·html.dark/data-theme 변경·저장값 변경)을 구독한다 */
export function subscribeSplashVariant(onChange: (variant: SplashVariant) => void): () => void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return () => {};
  const emit = () => onChange(detectSplashVariant());
  const cleanups: Array<() => void> = [];

  try {
    if (typeof window.matchMedia === 'function') {
      const mql = window.matchMedia('(prefers-color-scheme: dark)');
      if (typeof mql.addEventListener === 'function') {
        const handler = () => emit();
        mql.addEventListener('change', handler);
        cleanups.push(() => mql.removeEventListener('change', handler));
      } else if (typeof mql.addListener === 'function') {
        const legacyHandler = () => emit();
        mql.addListener(legacyHandler);
        cleanups.push(() => mql.removeListener(legacyHandler));
      }
    }
  } catch {
    // ignore
  }

  try {
    if (typeof MutationObserver !== 'undefined') {
      const observer = new MutationObserver(() => emit());
      const html = document.documentElement;
      observer.observe(html, { attributes: true, attributeFilter: ['class', 'data-theme'] });
      if (document.body) {
        observer.observe(document.body, { attributes: true, attributeFilter: ['class', 'data-theme'] });
      }
      cleanups.push(() => observer.disconnect());
    }
  } catch {
    // ignore
  }

  try {
    const onStorage = () => emit();
    window.addEventListener('storage', onStorage);
    cleanups.push(() => window.removeEventListener('storage', onStorage));
  } catch {
    // ignore
  }

  return () => {
    for (const cleanup of cleanups) {
      try {
        cleanup();
      } catch {
        // ignore
      }
    }
  };
}
