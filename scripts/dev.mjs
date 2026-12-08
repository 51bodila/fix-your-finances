// Local dev server: serves the repo the way the live site is laid out (see README.md).
//   node scripts/dev.mjs [port]   (default 8788)
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const PORT = Number(process.argv[2] || process.env.PORT || 8788);
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.avif': 'image/avif', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8', '.md': 'text/markdown; charset=utf-8', '.ics': 'text/calendar; charset=utf-8', '.ico': 'image/x-icon' };

function resolve(urlPath) {
  const p = decodeURIComponent(urlPath.split('?')[0]);
  if (p === '/' || p === '/index.html') return 'app/index.html';
  if (p === '/app' || p === '/app/') return { redirect: '/?install=1' };
  if (p === '/start.md') return 'START.md';
  if (p === '/rules.md') return 'RULES.md';
  if (p === '/format.md') return 'FORMAT.md';
  if (p === '/VERSION') return 'VERSION';
  if (p === '/sw.js') return 'app/sw.js';
  if (p === '/manifest.webmanifest') return 'app/manifest.webmanifest';
  for (const dir of ['engine', 'demo', 'app', 'tax', 'prompts']) if (p.startsWith(`/${dir}/`)) return p.slice(1);
  if (p.startsWith('/concepts/')) { const rest = p.slice('/concepts/'.length); return path.posix.join('app/concepts', rest.endsWith('/') || !rest ? rest + 'index.html' : rest); }
  if (p.startsWith('/tools')) { const rest = p.slice('/tools'.length) || '/'; return path.posix.join('site/tools', rest.endsWith('/') ? rest + 'index.html' : rest); }
  return null;
}

http.createServer((req, res) => {
  const r = resolve(req.url);
  if (r && r.redirect) { res.writeHead(302, { Location: r.redirect }); return res.end(); }
  let file = r && path.join(ROOT, r);
  if (file && fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
  if (!file || !file.startsWith(ROOT) || !fs.existsSync(file)) { res.writeHead(404, { 'Content-Type': 'text/plain' }); return res.end('not found'); }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
  fs.createReadStream(file).pipe(res);
}).listen(PORT, () => console.log(`fix-your-finances dev: http://localhost:${PORT}`));
