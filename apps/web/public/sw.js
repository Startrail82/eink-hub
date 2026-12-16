// Minimal service worker: makes the hub installable and lets the shell open offline.
// API calls and photos always go to the network — the hub is the source of truth.
const CACHE = 'eink-hub-v3';
const SHELL = ['/', '/manifest.webmanifest', '/favicon.svg', '/icon-192.png', '/icon-512.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;
  // Virtual frame pages and pictures are the hub's, not the app's: never cached as the app shell.
  if (url.pathname.startsWith('/v/')) return;

  // Pages: network first so a new deploy shows up immediately; cached shell when offline.
  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok && res.headers.get('content-type')?.includes('text/html')) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put('/', copy));
          }
          return res;
        })
        .catch(() => caches.match('/')),
    );
    return;
  }

  // Hashed build assets never change: cache first.
  if (url.pathname.startsWith('/assets/')) {
    e.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            if (res.ok && !res.headers.get('content-type')?.includes('text/html')) {
              const copy = res.clone();
              caches.open(CACHE).then((c) => c.put(req, copy));
            }
            return res;
          }),
      ),
    );
  }
});

// Low-battery alerts: the hub pushes { title, body, url, tag }.
self.addEventListener('push', (e) => {
  let data = {};
  try {
    data = e.data ? e.data.json() : {};
  } catch {
    // Not JSON: still show something rather than drop the alert.
    data = { title: 'Eink Hub', body: e.data ? e.data.text() : '' };
  }
  const { title = 'Eink Hub', body = '', url = '/', tag } = data && typeof data === 'object' ? data : {};
  e.waitUntil(
    self.registration.showNotification(title, {
      body,
      tag,
      icon: '/icon-192.png',
      badge: '/icon-192.png',
      data: { url },
    }),
  );
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const target = new URL(e.notification.data?.url || '/', self.location.origin);
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      // An absolute URL on another origin can't be navigated from a same-origin client: open a window.
      if (target.origin !== self.location.origin) return self.clients.openWindow(target.href);
      // Virtual-frame display tabs (/v/...) must keep showing their picture: never navigate those.
      const client = list.find((c) => {
        const u = new URL(c.url);
        return u.origin === self.location.origin && !u.pathname.startsWith('/v/');
      });
      if (client) {
        return client
          .focus()
          .then((c) => (c || client).navigate(target.href))
          .catch(() => self.clients.openWindow(target.href));
      }
      return self.clients.openWindow(target.href);
    }),
  );
});
