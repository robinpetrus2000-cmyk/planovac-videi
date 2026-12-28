// Vlastní soubory: nejdřív síť (vždy nová verze), bez internetu z cache. Data a videa se neukládají.
const VERZE = 'pv-1';
const SHELL = ['./', 'app.css', 'app.js', 'data.js', 'config.js', 'vendor/supabase.js', 'icon.svg', 'fonts/schibsted-grotesk-latin-wght-normal.woff2', 'fonts/schibsted-grotesk-latin-ext-wght-normal.woff2'];
self.addEventListener('install', e => e.waitUntil(caches.open(VERZE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('pv-') && x !== VERZE).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.search) return; // adresy s přihlašovacím kódem se neukládají
  e.respondWith(fetch(e.request).then(r => { if (r.ok) { const k = r.clone(); caches.open(VERZE).then(c => c.put(e.request, k)); } return r; }).catch(() => caches.match(e.request).then(m => m || caches.match('./'))));
});
