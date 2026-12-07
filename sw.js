// Service worker: makes the app open offline and handles notification taps.
// Bump VERSION whenever you change app files so phones pick up the update.
const VERSION = 'v6';
const CACHE = `my-tasks-${VERSION}`;
const SHELL = [
  './', './index.html', './styles.css', './app.js', './store.js', './focus.js', './board.js', './files.js', './firebase-config.js',
  './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png', './icons/badge-96.png',
];
// Third-party files that never change for a given URL (Firebase SDK, fonts,
// and the document readers used by Files).
const CDN_HOSTS = ['www.gstatic.com', 'fonts.googleapis.com', 'fonts.gstatic.com', 'cdnjs.cloudflare.com'];

self.addEventListener('install', (e) => {
  // cache: 'reload' skips the browser's HTTP cache so a new version gets fresh files.
  e.waitUntil(caches.open(CACHE)
    .then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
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
  const url = new URL(req.url);

  // A file shared from another app (Share → My Tasks): keep it for a moment
  // and open the app on the Files screen, which picks it up.
  if (req.method === 'POST' && url.origin === self.location.origin && url.pathname.endsWith('/share-target')) {
    e.respondWith((async () => {
      try {
        const form = await req.formData();
        const file = form.getAll('file').find((f) => f && typeof f !== 'string');
        if (file) {
          const box = await caches.open('share-inbox');
          await box.put('shared-file', new Response(file, {
            headers: { 'content-type': file.type || 'application/octet-stream', 'x-name': encodeURIComponent(file.name || 'shared-file') },
          }));
        }
      } catch (err) { /* open the app anyway */ }
      return Response.redirect(new URL('./?view=files&shared=1', self.registration.scope).href, 303);
    })());
    return;
  }
  if (req.method !== 'GET') return;

  // App files: open instantly from the saved copy, and refresh that copy in the
  // background so the next launch has the latest version. (Waiting for the
  // network first made every launch slow on mobile data.)
  if (url.origin === self.location.origin) {
    if (url.pathname.includes('/__/')) return; // Firebase auth helper pages
    const net = fetch(req).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
      return res;
    });
    e.waitUntil(net.then(() => {}, () => {}));
    e.respondWith(
      caches.match(req, { ignoreSearch: true }).then((hit) => hit
        || net.catch(() => (req.mode === 'navigate' ? caches.match('./index.html') : Response.error()))),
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
