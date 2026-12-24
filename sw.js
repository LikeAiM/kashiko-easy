// 通信なしで動かすための係。版と一覧は tools/build.mjs が書きこむ。
const VERSION = '2e7e6c5cfc07', FILES = ["./","index.html","oya.html","oya.webmanifest","style.css","app.js","manifest.webmanifest","data/content-g1.json","data/content-g5.json","data/index.json","data/strokes.json","icons/icon-180.png","icons/icon-192.png","icons/icon-512.png","icons/oya-180.png","icons/oya-192.png","icons/oya-512.png","art/chizuma-2.webp","art/chizuma-3.webp","art/chizuma.webp","art/fuderia-2.webp","art/fuderia-3.webp","art/fuderia.webp","art/gianote-2.webp","art/gianote-3.webp","art/gianote.webp","art/hello-2.webp","art/hello-3.webp","art/hello.webp","art/king.webp","art/kokemaru-2.webp","art/kokemaru-3.webp","art/kokemaru.webp","art/moyan.webp","art/pitariku-2.webp","art/pitariku-3.webp","art/pitariku.webp"], CACHE = 'kashiko-' + VERSION;
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('kashiko-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(CACHE).then(c => c.match(e.request, { ignoreSearch: true })).then(r => r || fetch(e.request)));
});
