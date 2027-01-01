/*
 * Opens the app without a connection (ADR-0004). It keeps the files of the app, and never an
 * answer of the API: what the user sees and has not sent lives in src/lib/offline.ts.
 *
 * scripts/list-files.mjs fills in the two values after each build.
 */
const VERSION = '';
const FILES = [];

const CACHE = `app-${VERSION}`;
/** A weak signal can take forever to fail. */
const PATIENCE = 4000;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(FILES.map((file) => new Request(file, { cache: 'no-cache' }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) => Promise.all(names.filter((n) => n !== CACHE).map((n) => caches.delete(n))))
      .then(() => self.clients.claim()),
  );
});

/** The newest page when the server answers in time. Otherwise, the one that is kept. */
async function openPage(request) {
  const kept = await caches.match('/index.html');
  if (!kept) return fetch(request);
  try {
    const page = await fetch(request, { signal: AbortSignal.timeout(PATIENCE) });
    return page.ok ? page : kept;
  } catch {
    return kept;
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/')) return;
  if (request.mode === 'navigate') event.respondWith(openPage(request));
  // Their names change with their content, so a kept one is never old.
  else if (/^\/(_expo|assets)\//.test(url.pathname))
    event.respondWith(caches.match(request).then((kept) => kept ?? fetch(request)));
});
