import { describe, expect, it } from 'vitest';
// @ts-expect-error -- @types/node 미설치(번들 의존성 없음). 테스트 런타임(vitest/node)에는 Node 내장 모듈이 있다
import { existsSync, readFileSync, statSync } from 'node:fs';
import { APP_VERSION } from '../src/lib/version';
import {
  SPLASH_DARK_BG,
  SPLASH_DARK_FILE,
  SPLASH_LIGHT_BG,
  SPLASH_LIGHT_FILE,
  SPLASH_MAX_MS,
  SPLASH_SESSION_KEY,
  detectSplashVariant,
  normalizeThemeValue,
  parseSplashQuery,
  resolveSplashShow,
  resolveSplashVariant,
  splashVideoUrl,
  type SplashStorage,
} from '../src/lib/splash';

const read = (path: string): string => readFileSync(path, 'utf8');

function memoryStorage(initial: Record<string, string> = {}): SplashStorage & { dump(): Record<string, string> } {
  const data: Record<string, string> = { ...initial };
  return {
    getItem: (key) => (key in data ? data[key] : null),
    setItem: (key, value) => {
      data[key] = value;
    },
    removeItem: (key) => {
      delete data[key];
    },
    dump: () => ({ ...data }),
  };
}

describe('v2.0.18 스플래시 영상 에셋 (라이트 · 다크)', () => {
  it('public/splash-light.mp4 · splash-dark.mp4 가 존재하고 확정본과 크기가 같다', () => {
    const light = 'public/splash-light.mp4';
    const dark = 'public/splash-dark.mp4';
    expect(existsSync(light)).toBe(true);
    expect(existsSync(dark)).toBe(true);
    expect(statSync(light).size).toBe(1_007_135);
    expect(statSync(dark).size).toBe(1_064_066);
    // mp4 컨테이너(ftyp 박스) 확인
    for (const file of [light, dark]) {
      const head = readFileSync(file).subarray(4, 8).toString('ascii');
      expect(head, file).toBe('ftyp');
    }
  });

  it('파일명은 한글·괄호 없는 소문자 영문이고 배경색 상수가 스펙과 같다', () => {
    expect(SPLASH_LIGHT_FILE).toBe('splash-light.mp4');
    expect(SPLASH_DARK_FILE).toBe('splash-dark.mp4');
    expect(SPLASH_LIGHT_BG).toBe('#FFFFFF');
    expect(SPLASH_DARK_BG).toBe('#0D1110');
    expect(SPLASH_MAX_MS).toBe(6500);
    expect(SPLASH_SESSION_KEY).toContain('splash');
  });
});

describe('v2.0.18 테마 판정 — html.dark · data-theme · localStorage · prefers-color-scheme', () => {
  it('normalizeThemeValue: dark/light 계열 문자열만 인정한다', () => {
    expect(normalizeThemeValue('dark')).toBe('dark');
    expect(normalizeThemeValue(' DARK ')).toBe('dark');
    expect(normalizeThemeValue('light')).toBe('light');
    expect(normalizeThemeValue('auto')).toBeNull();
    expect(normalizeThemeValue('')).toBeNull();
    expect(normalizeThemeValue(null)).toBeNull();
  });

  it('아무 신호도 없으면 라이트, prefers-color-scheme: dark 면 다크다', () => {
    expect(resolveSplashVariant({})).toBe('light');
    expect(resolveSplashVariant({ prefersDark: false })).toBe('light');
    expect(resolveSplashVariant({ prefersDark: true })).toBe('dark');
  });

  it('html.dark 클래스는 다른 신호보다 우선하고, dark-ready 같은 클래스는 다크가 아니다', () => {
    expect(resolveSplashVariant({ htmlClass: 'dark-ready', prefersDark: false })).toBe('light');
    expect(resolveSplashVariant({ htmlClass: 'dark-ready dark', prefersDark: false })).toBe('dark');
    expect(resolveSplashVariant({ htmlClass: 'dark', htmlDataTheme: 'light', prefersDark: false })).toBe('dark');
  });

  it('data-theme(html·body) → localStorage 테마 설정 → prefers-color-scheme 순서로 따른다', () => {
    expect(resolveSplashVariant({ htmlDataTheme: 'dark', prefersDark: false })).toBe('dark');
    expect(resolveSplashVariant({ htmlDataTheme: 'light', prefersDark: true })).toBe('light');
    expect(resolveSplashVariant({ bodyDataTheme: 'dark', storedTheme: 'light', prefersDark: false })).toBe('dark');
    expect(resolveSplashVariant({ storedTheme: 'dark', prefersDark: false })).toBe('dark');
    expect(resolveSplashVariant({ storedTheme: 'light', prefersDark: true })).toBe('light');
    expect(resolveSplashVariant({ storedTheme: 'system', prefersDark: true })).toBe('dark');
  });

  it('detectSplashVariant 는 DOM 이 없는 테스트 환경에서도 안전하게 기본값을 돌려준다', () => {
    expect(detectSplashVariant()).toBe('light');
  });
});

describe('v2.0.18 세션당 1회 노출 · ?splash=1 강제 재생', () => {
  it('parseSplashQuery: 1/true/on → force, 0/false/off → off, 없으면 null', () => {
    expect(parseSplashQuery('?splash=1')).toBe('force');
    expect(parseSplashQuery('splash=true')).toBe('force');
    expect(parseSplashQuery('?foo=bar&splash=on')).toBe('force');
    expect(parseSplashQuery('?splash=0')).toBe('off');
    expect(parseSplashQuery('?splash=false')).toBe('off');
    expect(parseSplashQuery('?foo=bar')).toBeNull();
    expect(parseSplashQuery('')).toBeNull();
    expect(parseSplashQuery(null)).toBeNull();
  });

  it('같은 세션에서는 처음 한 번만 보여 주고 sessionStorage 플래그를 세운다', () => {
    const storage = memoryStorage();
    const first = resolveSplashShow({ search: '', storage });
    expect(first).toEqual({ show: true, marked: true });
    expect(storage.getItem(SPLASH_SESSION_KEY)).toBe('1');

    const second = resolveSplashShow({ search: '', storage });
    expect(second).toEqual({ show: false, marked: false });
    expect(resolveSplashShow({ search: '?foo=1', storage }).show).toBe(false);
  });

  it('?splash=1 은 이미 본 세션이어도 강제로 다시 재생한다', () => {
    const storage = memoryStorage({ [SPLASH_SESSION_KEY]: '1' });
    expect(resolveSplashShow({ search: '?splash=1', storage }).show).toBe(true);
    expect(resolveSplashShow({ search: '?splash=1', storage }).show).toBe(true);
  });

  it('?splash=0 은 처음 방문이어도 숨기고 플래그를 세우지 않는다', () => {
    const storage = memoryStorage();
    expect(resolveSplashShow({ search: '?splash=0', storage })).toEqual({ show: false, marked: false });
    expect(storage.getItem(SPLASH_SESSION_KEY)).toBeNull();
  });

  it('sessionStorage 가 없거나 접근이 막혀도 앱 진입은 막지 않는다', () => {
    expect(resolveSplashShow({ search: '', storage: null })).toEqual({ show: true, marked: false });
    const broken: SplashStorage = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
      removeItem: () => {},
    };
    expect(resolveSplashShow({ search: '', storage: broken })).toEqual({ show: true, marked: false });
    expect(resolveSplashShow({ search: '?splash=1', storage: broken })).toEqual({ show: true, marked: false });
  });
});

describe('v2.0.18 GitHub Pages 하위 경로(BASE_URL) · 컴포넌트 연동', () => {
  it('splashVideoUrl 은 BASE_URL 뒤에 mp4 를 붙이고 슬래시 누락도 보정한다', () => {
    expect(splashVideoUrl('light', '/study-allowance-pwa/')).toBe('/study-allowance-pwa/splash-light.mp4');
    expect(splashVideoUrl('dark', '/study-allowance-pwa/')).toBe('/study-allowance-pwa/splash-dark.mp4');
    expect(splashVideoUrl('dark', '/study-allowance-pwa')).toBe('/study-allowance-pwa/splash-dark.mp4');
    expect(splashVideoUrl('light', '/')).toBe('/splash-light.mp4');
  });

  it('SplashScreen 은 테마별 영상 · 세션 1회 · 건너뛰기 · 무음 자동재생 · 안전장치를 갖추고 소리 버튼은 없다', () => {
    const splash = read('src/components/SplashScreen.tsx');
    expect(splash).toContain('import.meta.env.BASE_URL');
    expect(splash).toContain('splashVideoUrl(variant, BASE_URL)');
    expect(splash).toContain('detectSplashVariant');
    expect(splash).toContain('resolveSplashShow');
    expect(splash).toContain('<video');
    expect(splash).toContain('autoPlay');
    expect(splash).toContain('playsInline');
    expect(splash).toMatch(/<video[\s\S]*?\bmuted\b/);
    expect(splash).toContain('preload="auto"');
    expect(splash).toContain('onEnded={dismiss}');
    expect(splash).toContain('onError={dismiss}');
    expect(splash).toContain('SPLASH_MAX_MS');
    expect(splash).toContain('건너뛰기');
    expect(splash).toContain('data-testid="splash-screen"');
    expect(splash).toContain('data-testid="splash-skip"');
    // v2.0.20 — 소리 켜기/끄기 버튼·토글 UI 완전 제거
    expect(splash).not.toContain('소리 켜기');
    expect(splash).not.toContain('소리 끄기');
    expect(splash).not.toContain('splash-sound');
    expect(splash).not.toContain('toggleSound');
    expect(splash).not.toContain('SoundIcon');
    // 자동재생 차단 시 즉시 닫기
    expect(splash).toContain('played.catch');
  });

  it('App 은 라우터 위에 SplashScreen 오버레이를 렌더하고, 온보딩 화면은 중복 스플래시 단계를 갖지 않는다', () => {
    const app = read('src/App.tsx');
    expect(app).toContain("import { SplashScreen } from './components/SplashScreen';");
    expect(app).toContain('<SplashScreen />');
    expect(app.indexOf('<SplashScreen />')).toBeLessThan(app.indexOf('<BrowserRouter'));

    const welcome = read('src/pages/WelcomeFlowPage.tsx');
    expect(welcome).not.toContain('SPLASH_MS');
    expect(welcome).not.toContain("'splash'");
    expect(welcome).toContain("useState<Stage>('login')");
  });

  it('서비스워커는 v2.0.20 캐시를 쓰고 mp4 Range 요청은 가로채지 않으며 기존 캐시 전략은 그대로다', () => {
    const sw = read('public/sw.js');
    expect(APP_VERSION).toBe('v2.0.21');
    expect(sw).toContain('study-allowance-shell-v2.0.21');
    expect(sw).toContain("req.headers.has('range')");
    expect(sw).toContain("req.mode === 'navigate'");
    expect(sw).toContain('caches.open(CACHE).then((c) => c.put(req, copy))');
    // 큰 영상은 install precache(CORE)에 넣지 않고 런타임 캐시에 맡긴다
    const core = sw.slice(sw.indexOf('const CORE'), sw.indexOf('];', sw.indexOf('const CORE')));
    expect(core).not.toContain('splash-');
  });
});
