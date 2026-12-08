const CACHE = 'fyf-__VERSION__';
const PRECACHE = [
  '/', '/manifest.webmanifest', '/app/config.js',
  '/app/ui/shell.js', '/app/ui/shell.css', '/app/ui/tokens.css',
  '/app/ui/dashboard.js', '/app/ui/dashboard.css', '/app/ui/home.js',
  '/app/ui/home.css', '/app/ui/settings.js', '/app/ui/settings.css',
  '/app/lib/book.js', '/app/lib/gdrive.js', '/app/lib/monobank.js', '/app/lib/mcc.js', '/app/lib/rates.js',
  '/app/lib/store.js', '/app/lib/ics.js', '/app/lib/backup.js',
  '/app/lib/claude-export.js', '/app/lib/install.js',
  '/engine/index.js', '/engine/money.js', '/engine/fx.js', '/engine/parse.js',
  '/engine/replay.js', '/engine/summary.js', '/engine/quickparse.js',
  '/engine/fifo.js', '/engine/tax.js', '/engine/tax/index.js',
  '/engine/tax/us.js', '/engine/tax/uk.js', '/engine/tax/de.js',
  '/engine/tax/ua.js', '/engine/tax/in.js', '/engine/tax/bg.js',
  '/demo/alex.txt', '/demo/shift.js', '/app/assets/icon-192.png',
  '/app/assets/icon-512.png', '/app/assets/icon-maskable-512.png',
  '/app/assets/apple-touch-icon.png', '/app/assets/favicon-32.png',
  /*__PRECACHE_EXTRA__*/
];

self.addEventListener('install', event => {
  // take over at once: code is network-first below, so a new worker never serves a mix of old and new files
  event.waitUntil(caches.open(CACHE).then(cache =>
    Promise.allSettled([...new Set(PRECACHE)].map(path => cache.add(new Request(path, { cache: 'reload' })))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith('fyf-') && key !== CACHE)
      .map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', event => {
  if (event.data === 'skip-waiting') event.waitUntil(self.skipWaiting());
});

async function remember(key, response) {
  if (response.ok && response.type === 'basic' && !response.redirected) {
    // A full cache must not prevent an online page from loading.
    await caches.open(CACHE).then(cache => cache.put(key, response.clone())).catch(() => {});
  }
  return response;
}

async function navigate(request, url) {
  let response;
  try {
    response = await fetch(request);
    if (response.status < 500) {
      if (url.pathname === '/' && (!url.search || url.search === '?source=pwa' || url.search === '?install=1')) {
        return remember('/', response);
      }
      return response;
    }
  } catch {
    // Hash routes all use the same offline document.
  }
  return await caches.match('/', { cacheName: CACHE }) || response || Response.error();
}

self.addEventListener('fetch', event => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (request.mode === 'navigate') {
    event.respondWith(navigate(request, url));
  } else if (!request.headers.has('range') &&
      (PRECACHE.includes(url.pathname) || /\.(?:css|js|html|woff2?|ttf|svg|png|jpe?g|webp|avif|ico|txt|md|webmanifest)$/i.test(url.pathname))) {
    // Code, styles and text: network first, so every screen gets one consistent version; the cache is only for offline.
    // Pictures and fonts never change under the same name: cache first.
    const isCode = /\.(?:m?js|css|html|txt|md|json|webmanifest)$/i.test(url.pathname) || url.pathname === '/';
    event.respondWith((async () => {
      if (isCode) {
        try { return await remember(request, await fetch(request)); }
        catch { return (await caches.match(request, { cacheName: CACHE })) || Response.error(); }
      }
      const cached = await caches.match(request, { cacheName: CACHE });
      return cached || remember(request, await fetch(request));
    })());
  }
});
