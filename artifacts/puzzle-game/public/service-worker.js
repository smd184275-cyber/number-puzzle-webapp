/**
 * service-worker.js — PuzzleSlide Service Worker
 *
 * Strategy:
 *  Install  → cache the app shell (HTML + manifest + icon)
 *  Activate → clean up old cache versions
 *  Fetch    → Cache-first for navigation; Stale-While-Revalidate for assets
 *
 * This ensures the game is fully playable offline after the first visit.
 */

const CACHE_NAME   = 'puzzleslide-v1';
const CACHE_SHELL  = [
  './',
  './index.html',
  './manifest.json',
  './icons/icon.svg',
];

/* ── Install ──────────────────────────────────── */

self.addEventListener('install', event => {
  // Cache the minimal app shell so offline works immediately
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache => {
      return cache.addAll(CACHE_SHELL).catch(() => {
        // If one shell asset fails, still proceed (dev env may not have icons yet)
      });
    })
  );
  // Take control of pages immediately — don't wait for old SW to expire
  self.skipWaiting();
});

/* ── Activate ─────────────────────────────────── */

self.addEventListener('activate', event => {
  // Delete all caches that don't match the current version
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(
        keys
          .filter(k => k !== CACHE_NAME)
          .map(k => caches.delete(k))
      )
    )
  );
  // Claim all open clients (tabs) immediately
  self.clients.claim();
});

/* ── Fetch ────────────────────────────────────── */

self.addEventListener('fetch', event => {
  const { request } = event;
  const url = new URL(request.url);

  // Only intercept same-origin GET requests
  if (request.method !== 'GET' || url.origin !== location.origin) return;

  // Navigation requests (HTML): cache-first, fall back to network
  if (request.mode === 'navigate') {
    event.respondWith(
      caches.match(request).then(cached => {
        if (cached) return cached;
        return fetch(request).then(response => {
          const clone = response.clone();
          caches.open(CACHE_NAME).then(c => c.put(request, clone));
          return response;
        }).catch(() => {
          // Offline and not in cache — return root as fallback
          return caches.match('./index.html');
        });
      })
    );
    return;
  }

  // All other assets: Stale-While-Revalidate
  // Return cached immediately, fetch in background and update cache
  event.respondWith(
    caches.open(CACHE_NAME).then(cache =>
      cache.match(request).then(cached => {
        const networkFetch = fetch(request)
          .then(response => {
            if (response.ok) {
              cache.put(request, response.clone());
            }
            return response;
          })
          .catch(() => null);

        return cached || networkFetch;
      })
    )
  );
});
