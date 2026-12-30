// Offline shell + the share-menu receiver.
const CACHE = 'mahalach-v1', INBOX = 'mahalach-inbox';
const SHELL = ['./', 'style.css', 'js/app.js', 'js/core.js', 'js/uci.js', 'js/engine.js', 'js/store.js', 'js/incoming.js', 'js/board.js', 'js/charts.js',
  'vendor/chess.js', 'vendor/stockfish-19-lite-single.js', 'vendor/stockfish-19-lite-single.wasm', 'sample.pgn', 'manifest.webmanifest'];
addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => skipWaiting())));
addEventListener('activate', (e) => e.waitUntil(caches.keys()
  .then((ks) => Promise.all(ks.filter((k) => k.startsWith('mahalach-v') && k !== CACHE).map((k) => caches.delete(k)))).then(() => clients.claim())));

async function receive(request) {
  const form = await request.formData();
  const files = await Promise.all(form.getAll('files').filter((f) => typeof f !== 'string').map((f) => f.text()));
  // A PGN file beats the caption that comes with it.
  const text = files.length ? files.join('\n\n') : ['text', 'url', 'title'].map((k) => form.get(k)).filter(Boolean).join('\n');
  await (await caches.open(INBOX)).put('inbox', new Response(text));
  return Response.redirect('./?shared=1', 303);
}
addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (url.origin !== location.origin) return;
  if (e.request.method === 'POST' && url.pathname === new URL('share', registration.scope).pathname) return e.respondWith(receive(e.request));
  if (e.request.method !== 'GET') return;
  e.respondWith(fetch(e.request).then((r) => {
    if (r.ok) { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(url.pathname, copy)); }
    return r;
  }).catch(async () => (await caches.match(url.pathname)) || Response.error()));
});
