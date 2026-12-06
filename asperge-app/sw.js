/* Service worker : cache hors-ligne + clic sur notification */
const CACHE = 'asperge-v1';
const FILES = ['./','./index.html','./css/app.css','./js/core.js','./js/charts.js','./js/pages.js','./js/app.js','./manifest.webmanifest','./icons/icon.svg'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  if (url.origin !== location.origin) return; // API météo : toujours réseau
  e.respondWith(fetch(e.request).then(r => { const cp = r.clone(); caches.open(CACHE).then(c => c.put(e.request, cp)); return r; }).catch(() => caches.match(e.request).then(r => r || caches.match('./index.html'))));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(cs => {
    const hash = (e.notification.data && e.notification.data.hash) || '#home';
    if (cs.length) { cs[0].focus(); cs[0].postMessage({ goto: hash }); } else self.clients.openWindow('./index.html' + hash);
  }));
});
