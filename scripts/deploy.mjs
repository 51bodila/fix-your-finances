// Deploys dist/ as a Cloudflare Worker with static files only.
//   node scripts/build.mjs && node scripts/deploy.mjs preview   (any time: a separate workers.dev address)
//   node scripts/build.mjs && node scripts/deploy.mjs live      (only after the owner says "деплой")
// wrangler runs in a fresh temp folder, so it never sees the repo's own files.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const ROOT = path.resolve(import.meta.dirname, '..');
const DIST = path.join(ROOT, 'dist');
const mode = process.argv[2];
if (!['preview', 'live'].includes(mode)) { console.log('use: preview | live'); process.exit(1); }
if (!fs.existsSync(path.join(DIST, 'index.html'))) { console.log('run node scripts/build.mjs first'); process.exit(1); }

// WRANGLER_JS = path to wrangler's bin/wrangler.js if it isn't installed in this project
const WRANGLER = process.env.WRANGLER_JS || path.join(path.resolve(import.meta.dirname, '..'), 'node_modules/wrangler/bin/wrangler.js');
const work = path.join(os.tmpdir(), `fyf-${mode}-${Date.now()}`);
fs.cpSync(DIST, path.join(work, 'site'), { recursive: true });
const config = mode === 'live'
  ? { name: 'ai-bookkeeping', workers_dev: false, preview_urls: false, routes: [{ pattern: 'ai-bookkeeping.fullist.dev', custom_domain: true }] }
  : { name: 'fix-your-finances-preview', workers_dev: true, preview_urls: false };
fs.writeFileSync(path.join(work, 'wrangler.jsonc'), JSON.stringify({
  ...config,
  compatibility_date: '2026-11-01',
  assets: { directory: './site', not_found_handling: '404-page', html_handling: 'auto-trailing-slash' },
}, null, 2));
const r = spawnSync(process.execPath, [WRANGLER, 'deploy'], { cwd: work, stdio: 'inherit', env: { ...process.env, NODE_OPTIONS: '--use-system-ca' } });
process.exit(r.status ?? 1);
