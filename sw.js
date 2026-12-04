const CACHE_NAME = 'shopping-list-v18';

const APP_SHELL_ASSETS = [
  './',
  './index.html',
  './style.css',
  './app.js',
  './manifest.json',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png'
];

const EXTERNAL_SDK_ASSETS = [
  'https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js',
  'https://www.gstatic.com/firebasejs/10.14.1/firebase-database.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      // GitHub Pages の HTTP キャッシュに残った古いファイルを掴まないよう no-cache で取得
      await Promise.all(
        APP_SHELL_ASSETS.map((url) => cache.add(new Request(url, { cache: 'no-cache' })))
      );
      await Promise.allSettled(
        EXTERNAL_SDK_ASSETS.map((url) => cache.add(url))
      );
    })
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // Firebase Realtime Database のリアルタイム通信はキャッシュしない
  if (
    url.hostname.endsWith('firebaseio.com') ||
    url.hostname.endsWith('firebasedatabase.app')
  ) {
    return;
  }

  const isSameOrigin = url.origin === self.location.origin;
  const isFirebaseCdn = url.origin === 'https://www.gstatic.com';

  if (!isSameOrigin && !isFirebaseCdn) return;

  // Firebase SDK（バージョン固定）やアイコンは Cache First で高速化
  if (isFirebaseCdn || url.pathname.includes('/icons/')) {
    event.respondWith(
      caches.open(CACHE_NAME).then(async (cache) => {
        const cached = await cache.match(request);
        if (cached) return cached;
        const response = await fetch(request);
        if (response && response.ok) {
          cache.put(request, response.clone());
        }
        return response;
      })
    );
    return;
  }

  // アプリ本体（HTML / CSS / JS / manifest）は Network First（no-cache）＋オフライン時キャッシュ
  // GitHub に更新を上げたら確実に最新版が反映され、オフライン時はキャッシュから起動する
  event.respondWith(
    caches.open(CACHE_NAME).then(async (cache) => {
      try {
        const networkResponse = await fetch(request, { cache: 'no-cache' });
        if (networkResponse && networkResponse.ok) {
          cache.put(request, networkResponse.clone());
          return networkResponse;
        }
      } catch {
        // オフライン時は下のキャッシュへフォールバック
      }

      const cached = await cache.match(request);
      if (cached) {
        return cached;
      }

      if (request.mode === 'navigate') {
        const fallback = await cache.match('./index.html');
        if (fallback) return fallback;
      }

      return new Response('', { status: 503, statusText: 'Offline' });
    })
  );
});
