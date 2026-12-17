// Keep PWA caches separate from DB Lab and other apps on the same origin.
const CACHE = 'my-keiba-lab-v83-chara33-basefix';
const CACHE_PREFIX = 'my-keiba-lab-';
const CORE_ASSETS = [
  './', './index.html', './styles.css', './integrated-v4.css',
  './lapkun-v5.css', './lapkun-v6.css', './editorial-v8.css',
  './race-storage-v1.js?v=20261211-latest-paper',
  './factor-storage-v1.js?v=20261212',
  './race-bootstrap-v1.js?v=20261212-factor-idb',
  './app.js?store=20261211-latest-paper',
  './data-model-v16.js?store=20261204',
  './premium-v3.js?v=20261211-latest-paper&store=20261211',
  './premium-v3-fix.js?store=20261204',
  './integrated-v4.js?v=20261117-tabletdebug3&store=20261204',
  './lapkun-v5.js?store=20261204',
  './lapkun-v6.js?v=20261016-unified-consult-v62&store=20261204',
  './lapkun-v7-fix.js?store=20261204',
  './editorial-v8.js?store=20261204',
  './quality-v9.js?store=20261204',
  './quality-v10.js?store=20261204',
  './hole-manual-v11.js?store=20261204',
  './odds-v12.js?store=20261204',
  './odds-live-v49.js?v=20261010-mobile-grid-1&store=20261204',
  './shota-v13-fix.js?store=20261204',
  './stability-v15.js?store=20261204',
  './editorial-import-v14.js?store=20261204',
  './editorial-ui-v14-fix.js?v=20261204-match-report&store=20261204',
  './lapkun-consult-v46.js?v=20261004-1841&store=20261204',
  './lapkun-roundtrip-v61.js?v=20261212-factor-idb&store=20261204',
  './smartrc-sync-core-v1.js?v=20261204-match-report&store=20261204',
  './smartrc-backup-v1.js?v=20261204-idb&store=20261204',
  './smartrc-sync-v1.js?v=20261204-idb&store=20261204',
  './ten-pattern-core-v69.js?v=20261201-v75&store=20261204',
  './ten-pattern-persist-v70.js?v=20261204-idb&store=20261204',
  './ten-pattern-sim-v69.js?v=20261217-v77-basefix&store=20261204',
  './race-review-v71.js?v=20261121-prefinal&store=20261204',
  './device-transfer-v1.js?v=20261118-metaempty6&store=20261204',
  './race-reviews/2026-11-21.json',
  './race-number-repair-v28.js?store=20261204', './venue-going-v27.js?store=20261204',
  './avg33-sync-v35.js?store=20261204', './odds-live-v49.js?store=20261204',
  './manifest.webmanifest', './icons/icon-192.png',
  './icons/icon-512.png', './icons/icon-maskable-512.png'
];
const APP_PATH = new URL(self.registration.scope).pathname;
const DB_LAB_PATH = new URL('./db-lab/', self.registration.scope).pathname;
const CHARANIZE_DB_PATH = new URL('./charanize-db/', self.registration.scope).pathname;
const KAIKO_DB_PATH = new URL('./kaiko-db-lab/', self.registration.scope).pathname;

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(async cache => {
    await Promise.allSettled(CORE_ASSETS.map(asset => cache.add(asset)));
    await self.skipWaiting();
  }));
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith(CACHE_PREFIX) && key !== CACHE)
      .map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

async function networkFirst(request) {
  const cache = await caches.open(CACHE);
  try {
    const response = await fetch(request);
    if (response && response.ok) {
      try { await cache.put(request, response.clone()); } catch (_) {}
    }
    return response;
  } catch (_) {
    const cached = await cache.match(request);
    if (cached) return cached;
    if (request.mode === 'navigate') {
      const home = await cache.match('./index.html');
      if (home) return home;
    }
    return Response.error();
  }
}

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  // Keep both DB Lab sites independent of the MY KEIBA LAB PWA cache.
  // Do not intercept external PDF/CDN requests.
  if (url.origin !== self.location.origin || !url.pathname.startsWith(APP_PATH)
      || url.pathname.startsWith(DB_LAB_PATH)
      || url.pathname.startsWith(CHARANIZE_DB_PATH)
      || url.pathname.startsWith(KAIKO_DB_PATH)) return;
  // Rank feed must never silently fall back to an older cached revision.
  if (url.pathname.endsWith('/smartrc-ranks-v1.json')) { event.respondWith(fetch(request)); return; }
  event.respondWith(networkFirst(request));
});

