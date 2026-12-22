/* Vibling offline support. Pages load from the network when online (so updates show up right away)
   and from this cache when offline. Build files have content hashes in their names, so they're cached for good.
   This worker replaced the classic site's worker at the same address: on first run it removes the classic
   app's old cache and reloads open tabs so nobody keeps seeing the old page. The classic site, now at
   /classic/, has its own worker and is left to the network here. */
const CACHE = 'vibling-next-v3';
const SHELL = ['./', 'index.html', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png', 'icons/favicon-32.png'];
const OLD = k => /^vibling-v\d+$/.test(k) || (/^vibling-next-/.test(k) && k !== CACHE);

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).catch(() => {}).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    const old = (await caches.keys()).filter(OLD);
    const upgrading = old.some(k => /^vibling-v\d+$/.test(k));
    await Promise.all(old.map(k => caches.delete(k)));
    await self.clients.claim();
    if (upgrading) {
      for (const c of await self.clients.matchAll({ type: 'window' })) {
        if (!new URL(c.url).pathname.includes('/classic/') && 'navigate' in c) c.navigate(c.url).catch(() => {});
      }
    }
  })());
});

self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET') return;
  const u = new URL(r.url);
  // The classic site, the calendar feed and the feed server are always left to the network.
  if (u.origin !== location.origin || /\/(classic|cal|api)\//.test(u.pathname)) return;
  if (r.mode === 'navigate') {
    e.respondWith(fetch(r).then(res => {
      if (res.ok) { const cp = res.clone(); caches.open(CACHE).then(c => c.put('index.html', cp)); }
      return res;
    }).catch(async () => (await caches.match('index.html')) || Response.error()));
    return;
  }
  e.respondWith(caches.match(r).then(hit => hit || fetch(r).then(res => {
    if (res.ok && (u.pathname.includes('/assets/') || u.pathname.includes('/icons/'))) { const cp = res.clone(); caches.open(CACHE).then(c => c.put(r, cp)); }
    return res;
  })));
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then(cs => {
    for (const c of cs) if ('focus' in c) return c.focus();
    return self.clients.openWindow('./#/payments');
  }));
});
