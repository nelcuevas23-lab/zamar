/* Primero la red; si falla o tarda, la copia guardada. Así la app abre aunque se caiga el Wi-Fi. */
const K = 'zamar-2', A = ['./', 'index.html', 'app.js', 'nube.js', 'config.js', 'manifest.webmanifest', 'icono-192.png'];
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(K).then(c => c.addAll(A))); });
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || !(u.origin === location.origin || /(^|\.)(gstatic|googleapis)\.com$/.test(u.hostname) && /firebasejs|^\/css2|^\/s\//.test(u.pathname))) return;
  e.respondWith((async () => {
    const c = await caches.open(K), old = await c.match(e.request, { ignoreSearch: u.origin === location.origin });
    const net = fetch(e.request).then(r => { if (r.ok || r.type === 'opaque') c.put(e.request, r.clone()); return r; });
    if (!old) return net;
    net.catch(() => {});
    return Promise.race([net.catch(() => old), new Promise(r => setTimeout(() => r(old), 3000))]);
  })());
});
