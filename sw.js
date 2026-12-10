/* monitor-argiminas — guarda o app no aparelho para abrir sem internet.
   Os dados (pacote) ficam guardados pelo próprio app, não aqui. */
const VERSAO = 'ma-v1';
const ARQUIVOS = [
  './', 'index.html', 'style.css?v=2', 'app.js?v=3', 'manifest.webmanifest',
  'vendor/leaflet.js', 'vendor/leaflet.css', 'fontes/quicksand.woff2',
  'img/simbolo.png', 'img/marca.png', 'icones/icone-180.png', 'icones/icone-192.png', 'icones/icone-512.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSAO).then((c) => c.addAll(ARQUIVOS.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSAO).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return; // GitHub, SIGMINE e mapas: direto pela internet
  // rede primeiro (pega atualizações do app); sem internet, usa a cópia guardada
  e.respondWith(
    fetch(e.request.mode === 'navigate' ? e.request.url : e.request, { cache: 'no-cache' })
      .then((r) => {
        if (r.ok) { const copia = r.clone(); caches.open(VERSAO).then((c) => c.put(e.request, copia)); }
        return r;
      })
      .catch(() => caches.match(e.request).then((r) => r || caches.match(e.request, { ignoreSearch: true })).then((r) => r || caches.match('./'))),
  );
});
