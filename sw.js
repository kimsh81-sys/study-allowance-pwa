// 공부하면 용돈줌 v2.0.24 — 최소 오프라인 셸 서비스 워커
// 프로덕션 빌드에서만 등록됩니다 (src/main.tsx 참고).
const CACHE = 'study-allowance-shell-v2.0.24';
const BASE_URL = new URL('./', self.registration.scope);
const INDEX_URL = new URL('index.html', BASE_URL).href;
const CORE = [
  BASE_URL.href,
  INDEX_URL,
  new URL('manifest.webmanifest', BASE_URL).href,
  new URL('favicon.ico', BASE_URL).href,
  new URL('icons/icon-192.png', BASE_URL).href,
  new URL('icons/icon-512.png', BASE_URL).href,
  new URL('mascot/dino-mark.png', BASE_URL).href,
  new URL('mascot/mascot-study.png', BASE_URL).href,
  // v2.0.24 — 진짜 명언·책 발췌 글귀 (계속 디벨롭하는 자산, 오프라인 캐시에 포함)
  new URL('quotes.json', BASE_URL).href,
  // v2.0.24 — 2초 자세 캘리브레이션 여자 AI 음성 (오프라인 캐시 포함)
  new URL('audio/calib-start.mp3', BASE_URL).href,
  new URL('audio/calib-done.mp3', BASE_URL).href,
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(CORE))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // v2.0.18 — 스플래시 영상(splash-light.mp4 · splash-dark.mp4) 등 Range 요청은 가로채지 않는다.
  // 206 부분 응답은 Cache Storage 에 넣을 수 없고, 캐시된 200 전체 응답을 Range 요청에 돌려주면
  // iOS Safari 등에서 영상 재생이 깨질 수 있어 브라우저가 네트워크에서 직접 받도록 둔다.
  // (일반 요청은 아래 stale-while-revalidate 로 200 전체 응답만 캐시한다)
  if (req.headers.has('range')) return;

  // SPA 내비게이션: 네트워크 우선, 실패 시 캐시된 셸
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(INDEX_URL, copy));
          return res;
        })
        .catch(() => caches.match(INDEX_URL)),
    );
    return;
  }

  // 정적 자산: 캐시 우선 + 백그라운드 갱신(stale-while-revalidate)
  event.respondWith(
    caches.match(req).then((cached) => {
      const network = fetch(req)
        .then((res) => {
          if (res && res.status === 200) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(req, copy));
          }
          return res;
        })
        .catch(() => cached);
      return cached || network;
    }),
  );
});

// v2.0.19 — 공부 중 이탈 알림(`공부중이에요~!!`) · 자동 반영 알림을 누르면
// 공부/카메라 화면이 아니라 앱 첫 화면(start)으로 연다.
self.addEventListener('notificationclick', (event) => {
  const notification = event.notification;
  if (notification && typeof notification.close === 'function') notification.close();
  const startUrl = new URL('start', BASE_URL).href;
  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((clientList) => {
        for (const client of clientList) {
          if ('focus' in client) {
            const focused = client.url !== startUrl && typeof client.navigate === 'function'
              ? client.navigate(startUrl).catch(() => client)
              : Promise.resolve(client);
            return focused.then((target) => (target && 'focus' in target ? target.focus() : undefined));
          }
        }
        if (self.clients.openWindow) return self.clients.openWindow(startUrl);
        return undefined;
      })
      .catch(() => undefined),
  );
});
