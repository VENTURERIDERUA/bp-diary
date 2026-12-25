/* Keeps the app on the device so that it opens without internet. web.sh fills in the version and the list of files. */
const NAME = 'bpdiary-f33de65822b3';
const FILES = ["./", "app.js", "calendar.js", "check.js", "core.js", "fonts/golos-text-cyrillic-ext-wght-normal.woff2", "fonts/golos-text-cyrillic-wght-normal.woff2", "fonts/golos-text-latin-ext-wght-normal.woff2", "fonts/golos-text-latin-wght-normal.woff2", "i18n/ar.js", "i18n/de.js", "i18n/en.js", "i18n/es.js", "i18n/fr.js", "i18n/hi.js", "i18n/id.js", "i18n/index.js", "i18n/it.js", "i18n/ja.js", "i18n/ko.js", "i18n/pl.js", "i18n/pt.js", "i18n/ro.js", "i18n/ru.js", "i18n/tr.js", "i18n/uk.js", "i18n/zh.js", "icon-180.png", "icon-192.png", "icon-512.png", "lib/jspdf.js", "lib/pdf-fonts.js", "manifest.webmanifest", "native.js", "pdf.js", "strings.js", "style.css", "web.css"];
self.addEventListener('install', (e) => e.waitUntil(caches.open(NAME).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((all) => Promise.all(all.filter((n) => n.startsWith('bpdiary-') && n !== NAME).map((n) => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || !u.href.startsWith(self.registration.scope)) return;
  e.respondWith(caches.open(NAME).then((c) => c.match(e.request.mode === 'navigate' ? './' : e.request, { ignoreSearch: true })).then((r) => r || fetch(e.request)));
});
