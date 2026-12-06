// Service worker: makes the app open offline and handles notification taps.
// Bump VERSION whenever you change app files so phones pick up the update.
const VERSION = 'v3';
const CACHE = `my-tasks-${VERSION}`;
const SHELL = [
  './', './index.html', './styles.css', './app.js', './store.js', './focus.js', './firebase-config.js',
  './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png', './icons/badge-96.png',
];
// Third-party files that never change for a given URL (Firebase SDK, fonts).
const CDN_HOSTS = ['www.gstatic.com', 'fonts.googleapis.com', 'fonts.gstatic.com'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('my-tasks-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // App files: network first (always fresh when online), cache when offline.
  if (url.origin === self.location.origin) {
    if (url.pathname.includes('/__/')) return; // Firebase auth helper pages
    e.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
          return res;
        })
        .catch(() => caches.match(req, { ignoreSearch: true }).then((r) => r || caches.match('./index.html'))),
    );
    return;
  }

  // Firebase SDK + fonts: cache first, update in the background.
  if (CDN_HOSTS.includes(url.hostname)) {
    e.respondWith(
      caches.match(req).then((hit) => {
        const net = fetch(req).then((res) => {
          if (res.ok || res.type === 'opaque') { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
          return res;
        }).catch(() => hit);
        return hit || net;
      }),
    );
  }
  // Everything else (Firestore, Google sign-in) goes straight to the network.
});

// Tapping a reminder opens the app on that task.
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const taskId = e.notification.data && e.notification.data.taskId;
  e.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of all) {
      if ('focus' in c) {
        await c.focus();
        if (taskId) c.postMessage({ openTask: taskId });
        return;
      }
    }
    await self.clients.openWindow(taskId ? `./?task=${encodeURIComponent(taskId)}` : './');
  })());
});
