import { describe, expect, it } from 'vitest';
import swSource from '../public/sw.js?raw';

/**
 * 서비스 워커(public/sw.js)의 캐시 버전·정리 로직 검증
 * - 캐시 이름이 v1.8.4로 올라갔는지
 * - activate 이벤트가 이전 v1.8.3 캐시를 실제로 삭제하는지 (가짜 CacheStorage로 실행)
 */

type EventLike = { waitUntil: (p: Promise<unknown>) => void };
type Listener = (event: EventLike) => void;

function runServiceWorker() {
  const listeners: Record<string, Listener> = {};
  const store = new Map<string, Set<string>>([
    ['study-allowance-shell-v1.8.3', new Set(['/study-allowance-pwa/index.html'])],
    ['study-allowance-shell-v1.8.2', new Set(['/study-allowance-pwa/index.html'])],
    ['other-cache', new Set(['x'])],
  ]);
  const addedUrls: string[] = [];
  let openedName = '';
  let skipWaitingCalled = false;
  let claimCalled = false;

  const caches = {
    open: async (name: string) => {
      openedName = name;
      if (!store.has(name)) store.set(name, new Set());
      return {
        addAll: async (urls: string[]) => {
          addedUrls.push(...urls);
          for (const u of urls) store.get(name)!.add(u);
        },
        put: async () => {},
        match: async () => undefined,
      };
    },
    keys: async () => [...store.keys()],
    delete: async (key: string) => store.delete(key),
    match: async () => undefined,
  };

  const selfObj = {
    registration: { scope: 'https://study.example/study-allowance-pwa/' },
    location: { origin: 'https://study.example' },
    addEventListener: (type: string, fn: Listener) => {
      listeners[type] = fn;
    },
    skipWaiting: async () => {
      skipWaitingCalled = true;
    },
    clients: { claim: async () => {
      claimCalled = true;
    } },
  };

  // 실제 sw.js 소스를 그대로 실행해 이벤트 핸들러를 등록한다
  const register = new Function('self', 'caches', swSource) as (s: unknown, c: unknown) => void;
  register(selfObj, caches);

  return {
    listeners,
    store,
    addedUrls,
    get openedName() {
      return openedName;
    },
    get skipWaitingCalled() {
      return skipWaitingCalled;
    },
    get claimCalled() {
      return claimCalled;
    },
  };
}

function fire(listener: Listener | undefined): Promise<void> {
  const waits: Promise<unknown>[] = [];
  expect(listener).toBeTypeOf('function');
  listener!({ waitUntil: (p) => waits.push(p) });
  return Promise.all(waits).then(() => undefined);
}

describe('서비스 워커 캐시 v1.8.4', () => {
  it('캐시 이름이 study-allowance-shell-v1.8.4로 범프되어 있고 v1.8.3이 남아 있지 않다', () => {
    expect(swSource).toContain("'study-allowance-shell-v1.8.4'");
    expect(swSource).not.toContain('study-allowance-shell-v1.8.3');
  });

  it('install에서 v1.8.4 캐시를 열고 핵심 셸 자산을 캐시한 뒤 skipWaiting한다', async () => {
    const sw = runServiceWorker();
    await fire(sw.listeners.install);
    expect(sw.openedName).toBe('study-allowance-shell-v1.8.4');
    expect(sw.addedUrls).toEqual([
      'https://study.example/study-allowance-pwa/',
      'https://study.example/study-allowance-pwa/index.html',
      'https://study.example/study-allowance-pwa/manifest.webmanifest',
      'https://study.example/study-allowance-pwa/icons/icon-192.png',
      'https://study.example/study-allowance-pwa/icons/icon-512.png',
    ]);
    expect(sw.skipWaitingCalled).toBe(true);
  });

  it('activate에서 이전 v1.8.3 캐시를 삭제하고 현재 v1.8.4 캐시만 남긴 뒤 clients.claim한다', async () => {
    const sw = runServiceWorker();
    await fire(sw.listeners.install);
    expect(sw.store.has('study-allowance-shell-v1.8.3')).toBe(true);

    await fire(sw.listeners.activate);

    expect(sw.store.has('study-allowance-shell-v1.8.3')).toBe(false);
    expect(sw.store.has('study-allowance-shell-v1.8.2')).toBe(false);
    expect(sw.store.has('other-cache')).toBe(false);
    expect(sw.store.has('study-allowance-shell-v1.8.4')).toBe(true);
    expect([...sw.store.keys()]).toEqual(['study-allowance-shell-v1.8.4']);
    expect(sw.claimCalled).toBe(true);
  });

  it('fetch 핸들러는 내비게이션은 네트워크 우선, 정적 자산은 캐시 우선(stale-while-revalidate)을 유지한다', () => {
    expect(swSource).toContain("req.mode === 'navigate'");
    expect(swSource).toMatch(/caches\.match\(INDEX_URL\)/);
    expect(swSource).toContain('caches.match(req)');
  });
});
