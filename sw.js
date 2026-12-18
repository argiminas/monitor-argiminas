/* monitor-argiminas — guarda o app no aparelho para abrir sem internet.
   Os dados (pacote, PDFs do DOU e dados do mapa) ficam guardados pelo próprio app, não aqui. */
const VERSAO = 'ma-v15';
const ARQUIVOS = [
  './', 'index.html', 'style.css?v=12', 'app.js?v=14', 'manifest.webmanifest',
  'fontes/quicksand.woff2', 'img/simbolo.png', 'img/marca.png',
  'icones/icone-180.png?v=3', 'icones/icone-192.png?v=3', 'icones/icone-512.png?v=3',
  'vendor/pdfjs/pdf.min.mjs', 'vendor/pdfjs/pdf.worker.min.mjs',
  'mapa/index.html', 'mapa/style.css?v=22', 'mapa/argiminas.css?v=2', 'mapa/app.js?v=22',
  'mapa/vendor/maplibre-gl.js', 'mapa/vendor/maplibre-gl.css', 'mapa/vendor/pmtiles.js',
  'mapa/fonts/Noto Sans Regular/0-255.pbf', 'mapa/fonts/Noto Sans Regular/256-511.pbf', 'mapa/fonts/Noto Sans Regular/8192-8447.pbf',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSAO).then((c) => c.addAll(ARQUIVOS.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  // apaga só as versões velhas do app (o "ma-pdf", com os PDFs do DOU, fica)
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => /^ma-v/.test(k) && k !== VERSAO).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.endsWith('.zip')) return; // GitHub e mapas: direto
  // rede primeiro (pega atualizações do app); sem internet, usa a cópia guardada
  e.respondWith(
    fetch(e.request.mode === 'navigate' ? e.request.url : e.request, { cache: 'no-cache' })
      .then((r) => {
        if (r.ok) { const copia = r.clone(); caches.open(VERSAO).then((c) => c.put(e.request, copia)); }
        return r;
      })
      .catch(() => caches.match(e.request).then((r) => r || caches.match(e.request, { ignoreSearch: true }))
        .then((r) => r || (e.request.mode === 'navigate' ? caches.match(url.pathname.includes('/mapa/') ? 'mapa/index.html' : './') : r))),
  );
});
