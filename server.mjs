// Local static server for this computer only.
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const PUB = path.join(path.dirname(fileURLToPath(import.meta.url)), 'public'), PORT = +(process.env.PORT || 4173);
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.wasm': 'application/wasm', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.pgn': 'text/plain; charset=utf-8', '.txt': 'text/plain; charset=utf-8' };
http.createServer(async (req, res) => {
  let file;
  try { const p = decodeURIComponent(new URL(req.url, 'http://x').pathname); file = path.join(PUB, p === '/' ? 'index.html' : p); } catch { res.writeHead(400).end(); return; }
  const data = req.method === 'GET' && file.startsWith(PUB + path.sep) ? await readFile(file).catch(() => null) : null;
  if (!data) { res.writeHead(404).end('Not found'); return; }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' }).end(data);
}).on('error', (e) => { console.error(e.message); process.exit(1); })
  .listen(PORT, '127.0.0.1', () => console.log(`http://localhost:${PORT}`));
