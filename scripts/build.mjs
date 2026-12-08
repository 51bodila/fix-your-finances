// Builds the static site into dist/ the way it is served (see README.md).
//   node scripts/build.mjs
// Then: node scripts/deploy.mjs preview | live
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const ROOT = path.resolve(import.meta.dirname, '..');
const DIST = path.join(ROOT, 'dist');
const VERSION = fs.readFileSync(path.join(ROOT, 'VERSION'), 'utf8').trim();
const DOMAIN = 'https://ai-bookkeeping.fullist.dev';

fs.rmSync(DIST, { recursive: true, force: true });
fs.mkdirSync(DIST, { recursive: true });

const skip = (rel) => /(^|[\\/])(\.|test[\\/]|concepts[\\/]|src[\\/])|dev-[^\\/]*$|\.test\.mjs$|README\.md$|generate\.mjs$/.test(rel);
function copyDir(from, to, filter = () => true) {
  if (!fs.existsSync(from)) return 0;
  let n = 0;
  for (const rel of fs.readdirSync(from, { recursive: true })) {
    const src = path.join(from, rel);
    if (fs.statSync(src).isDirectory() || skip(rel) || !filter(rel)) continue;
    const dst = path.join(to, rel);
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.copyFileSync(src, dst);
    n++;
  }
  return n;
}
const copy = (from, to) => { const s = path.join(ROOT, from); if (!fs.existsSync(s)) return false; fs.mkdirSync(path.dirname(path.join(DIST, to)), { recursive: true }); fs.copyFileSync(s, path.join(DIST, to)); return true; };

// `--concepts` (preview only): ship app/concepts/<name>/ at /concepts/<name>/ so the owner can compare design concepts on his phone
const withConcepts = process.argv.includes('--concepts');
const counts = {
  app: copyDir(path.join(ROOT, 'app'), path.join(DIST, 'app'), (rel) => !/^(index\.html|sw\.js|manifest\.webmanifest)$/.test(rel)),
  engine: copyDir(path.join(ROOT, 'engine'), path.join(DIST, 'engine')),
  demo: copyDir(path.join(ROOT, 'demo'), path.join(DIST, 'demo'), (rel) => /\.(txt|js)$/.test(rel)),
  tools: copyDir(path.join(ROOT, 'site', 'tools'), path.join(DIST, 'tools')),
  tax: copyDir(path.join(ROOT, 'tax'), path.join(DIST, 'tax'), (rel) => rel.endsWith('.md')),
  prompts: copyDir(path.join(ROOT, 'prompts'), path.join(DIST, 'prompts'), (rel) => rel.endsWith('.md')),
  concepts: 0,
};
copy('app/index.html', 'index.html');
if (withConcepts) {
  const cdir = path.join(ROOT, 'app', 'concepts');
  for (const name of fs.existsSync(cdir) ? fs.readdirSync(cdir) : []) {
    const from = path.join(cdir, name);
    if (!fs.statSync(from).isDirectory()) continue;
    fs.cpSync(from, path.join(DIST, 'concepts', name), { recursive: true, filter: (src) => !/(^|[\\/])\.|\.private/.test(path.relative(from, src)) });
    counts.concepts++;
  }
}
copy('app/manifest.webmanifest', 'manifest.webmanifest');
for (const [from, to] of [['START.md', 'start.md'], ['RULES.md', 'rules.md'], ['FORMAT.md', 'format.md'], ['VERSION', 'VERSION']]) copy(from, to);

// service worker: stamp the version and precache every shipped file
const swSrc = path.join(ROOT, 'app', 'sw.js');
if (fs.existsSync(swSrc)) {
  const shipped = fs.readdirSync(DIST, { recursive: true })
    .map((f) => '/' + f.split(path.sep).join('/'))
    .filter((f) => /\.(js|css|woff2|webp|png|svg|txt|webmanifest)$/.test(f) && !/^\/(tools|tax|prompts)\//.test(f) && !/\/icon-|apple-touch|favicon/.test(f));
  // the cache name changes whenever any shipped file changes, so a fix reaches installed apps without a version bump
  const hash = crypto.createHash('sha256');
  for (const f of [...shipped, '/index.html'].sort()) if (fs.existsSync(path.join(DIST, f))) hash.update(f).update(fs.readFileSync(path.join(DIST, f)));
  let sw = fs.readFileSync(swSrc, 'utf8').replaceAll('__VERSION__', `${VERSION}-${hash.digest('hex').slice(0, 10)}`);
  sw = sw.replace('/*__PRECACHE_EXTRA__*/', JSON.stringify(shipped).slice(1, -1));
  fs.writeFileSync(path.join(DIST, 'sw.js'), sw);
}

// /app -> the app with the install hint (Claude's message sends people here)
fs.writeFileSync(path.join(DIST, 'app', 'index.html'), `<!doctype html><meta charset="utf-8"><title>Fix your finances</title><meta http-equiv="refresh" content="0; url=/?install=1"><script>location.replace('/?install=1')</script><a href="/?install=1">Open the dashboard</a>`);
fs.writeFileSync(path.join(DIST, '404.html'), `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Not here</title></head><body style="font:18px/1.5 system-ui;padding:20vh 24px;background:#EEF2F8;color:#0b1220"><p>This page doesn't exist. <a href="/">Open the dashboard</a></p></body></html>`);
fs.writeFileSync(path.join(DIST, 'robots.txt'), 'User-agent: *\nAllow: /\n');
// inline <script> blocks in shipped pages are allowed by their exact hash, nothing else inline runs
const inlineHashes = new Set();
for (const f of fs.readdirSync(DIST, { recursive: true }).filter((f) => f.endsWith('.html'))) {
  const html = fs.readFileSync(path.join(DIST, f), 'utf8');
  for (const m of html.matchAll(/<script(?![^>]*src=)[^>]*>([\s\S]*?)<\/script>/g)) {
    // the HTML parser turns CRLF into LF before the browser hashes a script, so hash the normalised text
    const code = m[1].replace(/\r\n?/g, '\n');
    if (code.trim()) inlineHashes.add(`'sha256-${crypto.createHash('sha256').update(code).digest('base64')}'`);
  }
}
const scriptSrc = ["'self'", ...inlineHashes, 'https://accounts.google.com', 'https://apis.google.com'].join(' ');
fs.writeFileSync(path.join(DIST, '_headers'), `/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  Permissions-Policy: camera=(), microphone=(), geolocation=(), interest-cohort=()
  Content-Security-Policy: default-src 'self'; script-src ${scriptSrc}; style-src 'self' 'unsafe-inline' https://accounts.google.com; img-src 'self' data: blob: https://*.googleusercontent.com https://*.gstatic.com; font-src 'self'; connect-src 'self' https://www.googleapis.com https://docs.googleapis.com https://oauth2.googleapis.com https://accounts.google.com https://api.monobank.ua https://cdn.jsdelivr.net https://*.currency-api.pages.dev https://api.frankfurter.dev https://api.frankfurter.app; frame-src https://docs.google.com https://drive.google.com https://accounts.google.com https://content.googleapis.com; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'
/sw.js
  Cache-Control: no-cache
/start.md
  Content-Type: text/markdown; charset=utf-8
  Access-Control-Allow-Origin: *
/rules.md
  Content-Type: text/markdown; charset=utf-8
  Access-Control-Allow-Origin: *
/format.md
  Content-Type: text/markdown; charset=utf-8
  Access-Control-Allow-Origin: *
/tax/*
  Content-Type: text/markdown; charset=utf-8
  Access-Control-Allow-Origin: *
/prompts/*
  Content-Type: text/markdown; charset=utf-8
  Access-Control-Allow-Origin: *
`);

// guards: no share cards, no service files, no private briefs
const all = fs.readdirSync(DIST, { recursive: true }).map((f) => f.split(path.sep).join('/'));
const bad = all.filter((f) => /^\.|\/\.|\.private|wrangler|\.jsonc$|\.log$/.test(f));
if (bad.length) throw new Error('service or private files in dist: ' + bad.join(', '));
for (const f of all.filter((f) => f.endsWith('.html'))) {
  const t = fs.readFileSync(path.join(DIST, f), 'utf8');
  if (/property=["']og:|name=["']twitter:/i.test(t)) throw new Error(`${f} has og:/twitter: tags (the owner: never)`);
}
console.log(`built dist/ v${VERSION}:`, all.length, 'files', JSON.stringify(counts), `(${DOMAIN})`);
