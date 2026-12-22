// Magic Kamera service worker — lets the app open with a weak or no signal.
// Only the app's own files are cached. Calls to Google Gemini, gofile, preset
// sources and every non-GET request go straight to the network untouched.
const CACHE = 'mk-shell-v26';

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(['./', './index.html', './manifest.webmanifest', './icons/icon-192.png'])).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

const refreshed = new Set();
self.addEventListener('fetch', e => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;

  // Pages and the preset library: newest copy when online, saved copy offline.
  if (req.mode === 'navigate' || url.pathname.endsWith('presets.json')) {
    e.respondWith(fetch(req).then(res => {
      const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); return res;
    }).catch(() => caches.match(req).then(r => r || caches.match('./index.html'))));
    return;
  }
  // Preview pictures: show the saved copy instantly, but always fetch a fresh
  // one in the background, so a picture you replace on GitHub (same name)
  // shows up on the next visit instead of being stuck on the old copy.
  if (url.pathname.includes('/public/')) {
    e.respondWith(caches.open(CACHE).then(c => c.match(req).then(hit => {
      // A saved picture is re-checked at most once per app session, so fast
      // scrolling doesn't flood the connection with repeat downloads.
      if (hit && refreshed.has(req.url)) return hit;
      refreshed.add(req.url);
      const fresh = fetch(req).then(res => {
        if (res.ok) c.put(req, res.clone()); else if (res.status === 404) c.delete(req);
        return res;
      }).catch(() => hit);
      return hit || fresh;
    })));
    return;
  }
  // Hashed build files and icons: saved copy first.
  e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(res => {
    if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
    return res;
  })));
});
