/* Тримає застосунок на пристрої, щоб він відкривався без інтернету. Версію й перелік файлів підставляє web.sh. */
const NAME = 'tysk-41bcdfc7d4ac';
const FILES = ["./", "app.js", "calendar.js", "cloud.js", "core.js", "fonts/golos-text-cyrillic-ext-wght-normal.woff2", "fonts/golos-text-cyrillic-wght-normal.woff2", "fonts/golos-text-latin-ext-wght-normal.woff2", "fonts/golos-text-latin-wght-normal.woff2", "icon-180.png", "icon-192.png", "icon-512.png", "lib/jspdf.umd.min.js", "lib/pdf-fonts.js", "manifest.webmanifest", "native.js", "pdf.js", "style.css", "web.css"];
self.addEventListener('install', (e) => e.waitUntil(caches.open(NAME).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((all) => Promise.all(all.filter((n) => n.startsWith('tysk-') && n !== NAME).map((n) => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || !u.href.startsWith(self.registration.scope)) return;
  e.respondWith(caches.open(NAME).then((c) => c.match(e.request.mode === 'navigate' ? './' : e.request, { ignoreSearch: true })).then((r) => r || fetch(e.request)));
});
