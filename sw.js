const CACHE = 'learning-language-sctop-tutor-drive-3';
const ASSETS = [
  './',
  './index.html',
  './styles.css',
  './premium.css',
  './premium.js',
  './tocfl-exam.js',
  './sctop-model.js',
  './sctop-images.js',
  './vendor/pinyin-pro/pinyin-pro.js',
  './sctop-tutor.js',
  './sctop-drive.js',
  './sctop-progress.js',
  './sctop-library.js',
  './vendor/pdfjs/pdf.min.mjs',
  './vendor/pdfjs/pdf.worker.min.mjs',
  './data/tocfl-practice.json',
  './app.js',
  './reading.js',
  './midterm.js',
  './toeic.js',
  './toeic-study.js',
  './toeic-source.js',
  './toeic-study.css',
  './auth.js',
  './pinyin-helper.js',
  './radicals.js',
  './data/radicals.json',
  './data/a1.json',
  './data/a2.json',
  './data/toeic.json',
  './data/forum.json',
  './data/research.json',
  './data/readings.json',
  './data/enrichment_day1.json',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png'
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE)
      .then(cache => cache.addAll(ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(key => key !== CACHE).map(key => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;

  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  // Always get config from the network when possible.
  if (url.pathname.endsWith('/config.js')) {
    event.respondWith(
      fetch(event.request, { cache: 'no-store' })
        .catch(() => caches.match(event.request))
    );
    return;
  }

  // Textbook PDFs are split by lesson. Stream them directly and do not keep them in Service Worker cache.
  if (/\/data\/textbook\/lesson\d{2}\.pdf$/.test(url.pathname)) {
    event.respondWith(fetch(event.request));
    return;
  }

  // Network-first for files that change during development/deployment.
  const isFreshAsset =
    event.request.mode === 'navigate' ||
    url.pathname.endsWith('/index.html') ||
    url.pathname.endsWith('/styles.css') ||
    url.pathname.endsWith('/premium.css') ||
    url.pathname.endsWith('/premium.js') ||
    url.pathname.endsWith('/tocfl-exam.js') ||
    url.pathname.endsWith('/sctop-model.js') ||
    url.pathname.endsWith('/sctop-images.js') ||
    url.pathname.endsWith('/sctop-tutor.js') ||
    url.pathname.endsWith('/sctop-drive.js') ||
    url.pathname.endsWith('/sctop-progress.js') ||
    url.pathname.endsWith('/sctop-library.js') ||
    url.pathname.endsWith('/app.js') ||
    url.pathname.endsWith('/auth.js') ||
    url.pathname.endsWith('/reading.js') ||
    url.pathname.endsWith('/midterm.js') ||
    url.pathname.endsWith('/toeic.js') ||
    url.pathname.endsWith('/radicals.js') ||
    url.pathname.endsWith('/pinyin-helper.js') ||
    url.pathname.includes('/data/') && url.pathname.endsWith('.json') ||
    url.pathname.endsWith('/sw.js');

  if (isFreshAsset) {
    event.respondWith(
      fetch(event.request, { cache: 'no-store' })
        .then(response => {
          // Do not cache 404/5xx placeholders for future level files.
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE).then(cache => cache.put(event.request, copy));
          }
          return response;
        })
        .catch(async () => {
          const cached = await caches.match(event.request);
          if (cached) return cached;
          if (url.pathname.includes('/data/') && url.pathname.endsWith('.json')) {
            return new Response('', { status: 404, statusText: 'Offline data file unavailable' });
          }
          return caches.match('./index.html');
        })
    );
    return;
  }

  // Cache-first for static data/icons, with network fallback.
  event.respondWith(
    caches.match(event.request).then(cached => {
      if (cached) return cached;
      return fetch(event.request).then(response => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE).then(cache => cache.put(event.request, copy));
        }
        return response;
      });
    })
  );
});
