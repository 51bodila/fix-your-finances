// Settings: your book (Google Drive or this device), you (photo, name), look (theme), bank sync,
// Claude (copy / paste), reminders and backup, install, delete local data.
// Every platform module is loaded with a guarded import: a missing one shows a calm "Coming soon" row.
import { ICONS, esc, reducedMotion } from './shell.js';

const REPO = 'https://github.com/51bodila/fix-your-finances';
const X_URL = 'https://x.com/51bodila';
const MONO_KEY = 'monobank-token';
const MONO_LAST = 'monobank-last-sync';
const MONO_WAIT = 60;

const I = {
  drive: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4h7l5 5v10a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1Z"/><path d="M14 4v5h5M9 13h6M9 16.5h4"/></svg>',
  user: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8.5" r="3.5"/><path d="M5 19.5c1.2-3.2 3.8-4.8 7-4.8s5.8 1.6 7 4.8"/></svg>',
  look: ICONS.sun,
  bank: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.5 12 5l8 4.5M5.5 10v7M10 10v7M14 10v7M18.5 10v7M4 19.5h16"/></svg>',
  chat: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 6.5A2.5 2.5 0 0 1 7.5 4h9A2.5 2.5 0 0 1 19 6.5v6a2.5 2.5 0 0 1-2.5 2.5H11l-4 4v-4h0A2 2 0 0 1 5 13Z"/></svg>',
  bell: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.5 16.5V11a5.5 5.5 0 0 1 11 0v5.5l1.5 2h-14Z"/><path d="M10 20.5a2 2 0 0 0 4 0"/></svg>',
  phone: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="7" y="3" width="10" height="18" rx="2.5"/><path d="M11 18h2"/></svg>',
  trash: ICONS.trash,
  out: ICONS.out,
  camera: ICONS.camera,
};

const ago = (iso) => {
  if (!iso) return '';
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (!Number.isFinite(s)) return '';
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86400)} d ago`;
};

async function load(path) {
  try { return await import(path); } catch (e) { console.warn('settings: could not load', path, e?.message || e); return null; }
}

async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch {}
  try {
    const ta = Object.assign(document.createElement('textarea'), { value: text });
    ta.setAttribute('readonly', ''); ta.style.cssText = 'position:fixed;opacity:0;top:0';
    document.body.append(ta); ta.select();
    const ok = document.execCommand('copy'); ta.remove(); return ok;
  } catch { return false; }
}

function h(html) {
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  return t.content.firstElementChild;
}

function card(id, icon, title, aside = '') {
  return h(`
    <section class="card set-card" aria-labelledby="set-${id}">
      <header class="set-card__head">
        <span class="set-chip" aria-hidden="true">${icon}</span>
        <h2 class="card__title" id="set-${id}">${esc(title)}</h2>
        ${aside ? `<span class="card__aside">${aside}</span>` : ''}
      </header>
      <div class="set-card__body"></div>
    </section>`);
}

function row({ title, meta = '', action = '', id = '' }) {
  return `
    <div class="set-row"${id ? ` id="${id}"` : ''}>
      <div class="set-row__text">
        <div class="set-row__title">${title}</div>
        ${meta ? `<div class="set-row__meta">${meta}</div>` : ''}
      </div>
      ${action ? `<div class="set-row__action">${action}</div>` : ''}
    </div>`;
}

function confirmSheet(ctx, { title, body, confirm, danger = false }) {
  return new Promise((resolve) => {
    const el = h(`
      <div class="set-sheet">
        <div class="set-sheet__body">${body}</div>
        <div class="set-sheet__actions">
          <button type="button" class="btn" data-no>Cancel</button>
          <button type="button" class="btn ${danger ? 'btn--dark set-btn--danger' : 'btn--primary'}" data-yes>${esc(confirm)}</button>
        </div>
      </div>`);
    let done = false;
    const finish = (v) => { if (done) return; done = true; resolve(v); close(); };
    el.querySelector('[data-no]').addEventListener('click', () => finish(false));
    el.querySelector('[data-yes]').addEventListener('click', () => finish(true));
    const close = ctx.openSheet(el, { title });
    // A sheet closed by its scrim, the close button or Escape counts as "no".
    const obs = new MutationObserver(() => { if (!document.contains(el)) { obs.disconnect(); if (!done) { done = true; resolve(false); } } });
    obs.observe(document.body, { childList: true, subtree: true });
  });
}

// index.html loads only the shell and dashboard styles; this screen brings its own.
function ensureStyles() {
  const href = '/app/ui/settings.css';
  let link = document.querySelector(`link[href="${href}"]`);
  if (link?.sheet) return Promise.resolve();
  if (!link) {
    link = Object.assign(document.createElement('link'), { rel: 'stylesheet', href });
    document.head.append(link);
  }
  return new Promise((r) => { link.addEventListener('load', r, { once: true }); link.addEventListener('error', r, { once: true }); setTimeout(r, 1500); });
}

/* ------------------------------------------------------------------ the screen */
export async function mountSettings(el, ctx) {
  const stylesReady = ensureStyles();
  const store = ctx.store || (await load('/app/lib/store.js'));
  const [g, cfg, mono, ics, backup, ce, inst, engine] = await Promise.all([
    load('/app/lib/gdrive.js'), load('/app/config.js'), load('/app/lib/monobank.js'), load('/app/lib/ics.js'),
    load('/app/lib/backup.js'), load('/app/lib/claude-export.js'), load('/app/lib/install.js'), load('/engine/index.js'),
  ]);
  const offs = [];
  await stylesReady;

  el.innerHTML = `
    <div class="settings">
      <header class="settings__head">
        <h1 class="settings__title">Settings</h1>
        <p class="settings__lede t-label">Everything here stays on this device or in your own Google Drive. We never see it.</p>
      </header>
      <div class="settings__grid">
        <div class="settings__col" data-col="1"></div>
        <div class="settings__col" data-col="2"></div>
      </div>
      <footer class="settings__foot">
        <span data-version>fix-your-finances</span>
        <a href="${REPO}" target="_blank" rel="noopener">Open source</a>
        <a href="${X_URL}" target="_blank" rel="noopener">Made by @51bodila</a>
        <a href="/tools/">Free calculators</a>
      </footer>
    </div>`;
  const col1 = el.querySelector('[data-col="1"]');
  const col2 = el.querySelector('[data-col="2"]');
  fetch('/VERSION').then((r) => (r.ok ? r.text() : '')).then((v) => {
    if (v.trim()) el.querySelector('[data-version]').textContent = `fix-your-finances v${v.trim()}`;
  }).catch(() => {});

  /* ---------------------------------------------------------------- 1. Your book */
  const cBook = card('book', I.drive, 'Your book');
  col1.append(cBook);
  const bookBody = cBook.querySelector('.set-card__body');

  async function drawBook() {
    const configured = !!(cfg?.isGoogleConfigured?.());
    const docId = g?.getSelectedDocId?.() || null;
    let cached = null;
    try { cached = store ? await store.bookCache.get() : null; } catch {}
    const lines = ctx.book.state().lineCount || 0;
    let status, actions;
    if (docId) {
      const when = cached?.modifiedTime ? ` · synced ${ago(cached.modifiedTime)}` : '';
      status = `<span class="set-dot set-dot--ok"></span>Connected: My Finances${when}`;
      actions = `<button type="button" class="btn btn--sm" data-act="sync">Sync now</button>
                 <button type="button" class="btn btn--sm btn--ghost" data-act="disconnect">Disconnect</button>`;
    } else {
      status = ctx.book.isDemo
        ? `<span class="set-dot"></span>Not connected · showing Bodila's demo book`
        : `<span class="set-dot set-dot--warm"></span>On this device only · ${lines} ${lines === 1 ? "line" : "lines"}, not in Google Drive yet`;
      actions = !g
        ? `<button type="button" class="btn btn--sm" disabled>Coming soon</button>`
        : configured
          ? `<button type="button" class="btn btn--primary btn--sm" data-act="connect">Connect Google Drive</button>`
          : `<button type="button" class="btn btn--sm" disabled>Google sign-in is being set up</button>`;
    }
    bookBody.innerHTML = `
      <p class="set-status" role="status">${status}</p>
      <p class="set-note">Your AI writes your book into one Google Doc called "My Finances". This app can open only that one Doc.</p>
      <div class="set-actions">${actions}</div>`;
  }

  async function finishConnect(picked) {
    if (!picked?.id) { ctx.toast('No Doc picked. Your book was not changed.'); return; }
    // A book kept on this device: offer to add the lines the Doc doesn't have yet (matched by id).
    let cached = null;
    try { cached = store ? await store.bookCache.get() : null; } catch {}
    const hadLocal = !ctx.book.isDemo && cached?.text?.trim();
    if (hadLocal && engine) {
      const r = await g.readText(picked.id);
      const driveText = typeof r?.text === 'string' ? r.text : '';
      const driveIds = new Set(engine.parse(driveText).map((e) => e.id).filter(Boolean));
      const missing = engine.parse(cached.text).filter((e) => e.id && !driveIds.has(e.id) && e.type !== 'unknown').map((e) => e.raw);
      const pending = await store.outbox.list().catch(() => []);
      if (pending.length) await store.outbox.clear(pending.length).catch(() => {});
      if (missing.length) {
        const yes = await confirmSheet(ctx, {
          title: 'Add this device\'s entries?',
          body: `<p><b class="num">${missing.length}</b> ${missing.length === 1 ? 'entry' : 'entries'} on this device ${missing.length === 1 ? 'is' : 'are'} not in your Google Doc yet.</p><p class="set-note">Add them to the end of "My Finances" so Claude and this dashboard see the same book.</p>`,
          confirm: `Add ${missing.length}`,
        });
        if (yes) {
          const res = await g.append(picked.id, missing);
          if (res && res.status && res.status !== 'ok') ctx.toast('Could not add them to the Doc. They stay on this device.', { tone: 'error' });
          else ctx.toast(`Added ${missing.length} ${missing.length === 1 ? 'entry' : 'entries'} to your Google Doc`, { tone: 'ok' });
        }
      }
      await store.bookCache.set({ text: driveText, modifiedTime: new Date().toISOString() }).catch(() => {});
    }
    await ctx.useDriveBook(picked.id);
    ctx.toast('Connected to your Google Doc', { tone: 'ok' });
  }

  bookBody.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-act]');
    if (!b || b.disabled) return;
    const act = b.dataset.act;
    b.disabled = true;
    try {
      if (act === 'connect') {
        const picked = await g.connect();
        await finishConnect(picked);
      } else if (act === 'sync') {
        const docId = g.getSelectedDocId();
        let r = await g.readText(docId);
        if (r?.status === 'needs-tap') { await g.ensureToken({ interactive: true }); r = await g.readText(docId); }
        if (typeof r?.text === 'string') {
          await store?.bookCache.set({ text: r.text, modifiedTime: r.modifiedTime || new Date().toISOString() });
          await ctx.useDriveBook(docId);
          ctx.toast('Synced with Google Drive', { tone: 'ok' });
        } else if (r?.status === 'lost-access') {
          ctx.toast('This app lost access to the Doc. Disconnect and connect it again.', { tone: 'error' });
        } else {
          ctx.toast('Could not reach Google Drive. Try again in a moment.', { tone: 'error' });
        }
      } else if (act === 'disconnect') {
        const yes = await confirmSheet(ctx, {
          title: 'Disconnect Google Drive?',
          body: '<p>This app stops reading your Doc. The Doc stays in your Google Drive, untouched, and Claude keeps using it.</p>',
          confirm: 'Disconnect',
        });
        if (!yes) return;
        try { await g.disconnect(); } catch (err) { console.warn('drive: revoke failed', err?.message || err); }
        try { await store?.bookCache.set({ text: '', modifiedTime: null }); } catch {}
        ctx.toast('Disconnected. Your Doc is still in Google Drive.', { tone: 'ok' });
        setTimeout(() => { location.hash = '#/settings'; location.reload(); }, 700);
      }
    } catch (err) {
      console.warn('settings: book action failed', err);
      ctx.toast('Something went wrong. Nothing was changed.', { tone: 'error' });
    } finally {
      if (document.contains(b)) b.disabled = false;
    }
  });
  await drawBook();
  // Back from the Google sign-in page (iPhone): finish what Connect or Sync started.
  if (ctx.driveRedirect && g) {
    Promise.resolve(ctx.driveRedirect).then(async (res) => {
      if (res?.id) await finishConnect(res);
      else if (res?.status === 'ok') ctx.toast('Signed in to Google', { tone: 'ok' });
      else if (res) ctx.toast('Google sign-in did not finish. Tap Connect to try again.', { tone: 'error' });
    }).catch(() => {});
  }

  /* ---------------------------------------------------------------- 2. You */
  const cYou = card('you', I.user, 'You', 'only on this device');
  col1.append(cYou);
  const youBody = cYou.querySelector('.set-card__body');
  const profileName = (ctx.book.state().profile?.name || '').trim();

  function drawYou() {
    const photo = ctx.prefs.get('photo');
    const shown = photo || (ctx.book.isDemo ? '/app/assets/bodila.webp' : '');
    const name = ctx.prefs.get('name') || '';
    youBody.innerHTML = `
      <div class="set-photo">
        <div class="set-photo__img">${shown ? `<img src="${esc(shown)}" alt="Your photo" width="72" height="72">` : `<span aria-hidden="true">${esc((profileName || name || 'You').charAt(0).toUpperCase())}</span>`}</div>
        <div class="set-photo__text">
          <div class="set-row__title">Your photo</div>
          <div class="set-row__meta">${photo ? 'Shown on your dashboard. Stays only on this device.' : ctx.book.isDemo ? 'Showing Bodila, the demo person. Pick yours.' : 'Add one: it makes the dashboard yours.'}</div>
          <div class="set-actions">
            <label class="btn btn--sm btn--primary set-file">${I.camera}<span>${photo ? 'Change photo' : 'Choose photo'}</span><input type="file" accept="image/*" data-photo></label>
            ${photo ? '<button type="button" class="btn btn--sm btn--ghost" data-act="photo-remove">Remove</button>' : ''}
          </div>
        </div>
      </div>
      <form class="field set-name" data-name-form>
        <label class="field__label" for="set-name">Name for the greeting</label>
        <div class="set-inline">
          <input class="input" id="set-name" name="name" autocomplete="given-name" maxlength="40" placeholder="${esc(profileName || 'Your first name')}" value="${esc(name)}">
          <button class="btn btn--sm" type="submit">Save</button>
        </div>
        <span class="t-meta">${profileName && !ctx.book.isDemo ? `Your book says "${esc(profileName)}"; the book's name is used first.` : 'Shown as "Welcome, name" on the dashboard.'}</span>
      </form>`;
  }
  drawYou();
  youBody.addEventListener('submit', (e) => {
    if (!e.target.closest('[data-name-form]')) return;
    e.preventDefault();
    const before = (ctx.prefs.get('name') || '').trim();
    const v = youBody.querySelector('#set-name').value.trim();
    if (!v && !before) return; // no name on this device: nothing to remove, so no toast
    ctx.prefs.set('name', v || null);
    ctx.toast(v ? `Saved. Hi, ${v}.` : 'Name removed', { tone: 'ok' });
  });
  youBody.addEventListener('click', (e) => {
    if (e.target.closest('[data-act="photo-remove"]')) {
      ctx.prefs.set('photo', null);
      drawYou();
      ctx.toast('Photo removed from this device', { tone: 'ok' });
    }
  });
  youBody.addEventListener('change', (e) => {
    const input = e.target.closest('[data-photo]');
    if (!input || !input.files?.[0]) return;
    const file = input.files[0];
    input.value = '';
    if (!/^image\//.test(file.type)) { ctx.toast('That file is not a picture', { tone: 'error' }); return; }
    cropSheet(ctx, file).then((url) => {
      if (!url) return;
      try { ctx.prefs.set('photo', url); } catch { ctx.toast('Could not save the photo on this device', { tone: 'error' }); return; }
      drawYou();
      ctx.toast('Photo saved on this device', { tone: 'ok' });
    });
  });

  /* ---------------------------------------------------------------- 3. Look */
  const cLook = card('look', I.look, 'Look');
  col1.append(cLook);
  const lookBody = cLook.querySelector('.set-card__body');
  const themes = readThemes();
  const current = ctx.prefs.get('theme') || 'light';
  lookBody.innerHTML = `
    <div class="set-swatches" role="radiogroup" aria-label="Theme">
      ${themes.map((t) => `
        <button type="button" class="set-swatch" role="radio" aria-checked="${t.id === current}" data-theme-id="${t.id}">
          <span class="set-swatch__dot" style="${t.style}" aria-hidden="true"></span>
          <span class="set-swatch__name">${esc(t.label)}</span>
        </button>`).join('')}
    </div>
    <p class="set-note">More colour styles are coming. Your choice stays on this device.</p>`;
  lookBody.addEventListener('click', (e) => {
    const b = e.target.closest('[data-theme-id]');
    if (!b) return;
    lookBody.querySelectorAll('[data-theme-id]').forEach((x) => x.setAttribute('aria-checked', String(x === b)));
    ctx.prefs.set('theme', b.dataset.themeId);
  });
  lookBody.addEventListener('keydown', (e) => {
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return;
    const all = [...lookBody.querySelectorAll('[data-theme-id]')];
    const i = all.indexOf(document.activeElement);
    if (i < 0) return;
    e.preventDefault();
    const next = all[(i + (e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? all.length - 1 : 1)) % all.length];
    next.focus(); next.click();
  });

  /* ---------------------------------------------------------------- 4. Bank sync */
  const cBank = card('bank', I.bank, 'Bank sync');
  col2.append(cBank);
  const bankBody = cBank.querySelector('.set-card__body');
  let tick = null;

  async function drawBank() {
    clearInterval(tick);
    if (!mono || !store) {
      bankBody.innerHTML = row({ title: 'monobank', meta: 'Coming soon', action: '<button type="button" class="btn btn--sm" disabled>Coming soon</button>' });
      return;
    }
    const token = await store.settings.get(MONO_KEY).catch(() => null);
    const last = Number(await store.settings.get(MONO_LAST).catch(() => 0)) || 0;
    const wait = Math.max(0, MONO_WAIT - Math.floor((Date.now() - last) / 1000));
    bankBody.innerHTML = token ? `
      <p class="set-status"><span class="set-dot set-dot--ok"></span>monobank key saved on this device${last ? ` · last sync ${ago(new Date(last).toISOString())}` : ''}</p>
      ${ctx.book.isDemo ? '<p class="set-note">This is Bodila\'s demo book. Connect your own book first, then sync your card into it.</p>' : ''}
      <div class="set-actions">
        <button type="button" class="btn btn--primary btn--sm" data-act="mono-sync" ${ctx.book.isDemo || wait ? 'disabled' : ''}>${wait ? `Sync again in ${wait} s` : 'Sync now'}</button>
        <button type="button" class="btn btn--sm btn--ghost" data-act="mono-forget">Forget key</button>
      </div>
      <p class="set-note">Other banks: send Claude a monthly statement and it adds everything at once.</p>`
      : `
      <form class="field" data-mono-form>
        <label class="field__label" for="set-mono">monobank personal key</label>
        <div class="set-inline">
          <input class="input" id="set-mono" type="password" autocomplete="off" spellcheck="false" inputmode="text" placeholder="Paste your key">
          <button class="btn btn--sm" type="submit">Save key</button>
        </div>
        <span class="t-meta">Get it with the QR code at <a href="https://api.monobank.ua/" target="_blank" rel="noopener">api.monobank.ua</a>. Your key stays on this device, never in your Drive or with us.</span>
      </form>
      <p class="set-note">Other banks: send Claude a monthly statement and it adds everything at once.</p>`;
    if (wait && token) {
      tick = setInterval(() => {
        const left = Math.max(0, MONO_WAIT - Math.floor((Date.now() - last) / 1000));
        const btn = bankBody.querySelector('[data-act="mono-sync"]');
        if (!btn) return clearInterval(tick);
        if (left) btn.textContent = `Sync again in ${left} s`;
        else { clearInterval(tick); btn.textContent = 'Sync now'; btn.disabled = !!ctx.book.isDemo; }
      }, 1000);
    }
  }
  offs.push(() => clearInterval(tick));
  bankBody.addEventListener('submit', async (e) => {
    e.preventDefault();
    const v = bankBody.querySelector('#set-mono').value.trim();
    if (!/^[A-Za-z0-9_-]{20,}$/.test(v)) { ctx.toast('That doesn\'t look like a monobank key', { tone: 'error' }); return; }
    await store.settings.set(MONO_KEY, v);
    ctx.toast('Key saved on this device', { tone: 'ok' });
    drawBank();
  });
  bankBody.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-act]');
    if (!b || b.disabled) return;
    if (b.dataset.act === 'mono-forget') {
      await store.settings.remove(MONO_KEY);
      ctx.toast('Key removed from this device', { tone: 'ok' });
      drawBank();
      return;
    }
    if (b.dataset.act === 'mono-sync') {
      b.disabled = true; b.textContent = 'Syncing…';
      try {
        const token = await store.settings.get(MONO_KEY);
        const storage = {
          get: (k) => store.settings.get('mono:' + k),
          set: (k, v) => store.settings.set('mono:' + k, v),
        };
        const res = await mono.sync({ token, bookState: ctx.book.state(), storage, now: () => new Date() });
        await store.settings.set(MONO_LAST, Date.now());
        if (res?.wait) ctx.toast(`monobank asks to wait ${res.wait} s. Try again then.`);
        else if (res?.lines?.length) {
          await ctx.book.appendRaw(res.lines);
          ctx.toast(`Added ${res.lines.length} ${res.lines.length === 1 ? 'line' : 'lines'} from monobank`, { tone: 'ok' });
        } else ctx.toast('No new card payments', { tone: 'ok' });
      } catch (err) {
        console.warn('monobank sync failed', err?.message || err);
        ctx.toast('monobank sync failed. Check the key and try again in a minute.', { tone: 'error' });
      }
      drawBank();
    }
  });
  await drawBank();

  /* ---------------------------------------------------------------- 5. Claude */
  const cClaude = card('claude', I.chat, 'Claude');
  col2.append(cClaude);
  const clBody = cClaude.querySelector('.set-card__body');
  clBody.innerHTML = `
    ${row({ title: 'Copy for Claude', meta: 'This month\'s totals, without names or account numbers.', action: `<button type="button" class="btn btn--sm" data-act="copy-month" ${ce ? '' : 'disabled'}>${ce ? 'Copy' : 'Coming soon'}</button>` })}
    ${row({ title: 'Copy book for Claude', meta: 'The whole book as text, for a chat without the Google Drive connector.', action: '<button type="button" class="btn btn--sm" data-act="copy-book">Copy</button>' })}
    <div class="set-paste">
      <label class="field__label" for="set-paste">Paste from your AI</label>
      <textarea class="input set-paste__area" id="set-paste" rows="4" spellcheck="false" placeholder="Paste the lines your AI printed under &quot;Copy to app&quot;"></textarea>
      <div class="set-paste__foot">
        <span class="t-meta" data-paste-status aria-live="polite">Your AI prints these when it can't write to your Doc.</span>
        <button type="button" class="btn btn--primary btn--sm" data-act="paste" disabled>Add lines</button>
      </div>
    </div>`;
  const area = clBody.querySelector('#set-paste');
  const pasteStatus = clBody.querySelector('[data-paste-status]');
  const pasteBtn = clBody.querySelector('[data-act="paste"]');
  let ready = [];
  function checkPaste() {
    const lines = area.value.split(/\r?\n/).map((l) => l.trimEnd()).filter((l) => l.trim());
    if (!lines.length) { ready = []; pasteBtn.disabled = true; pasteStatus.textContent = 'Your AI prints these when it can\'t write to your Doc.'; return; }
    if (!engine) { ready = lines; pasteBtn.disabled = false; pasteStatus.textContent = `${lines.length} lines`; return; }
    const evs = engine.parse(lines.join('\n') + '\n');
    const good = [], bad = [];
    for (const ev of evs) {
      if (!ev || ev.raw == null) continue;
      if (/^\s*#/.test(ev.raw)) { good.push(ev.raw); continue; }
      (ev.type === 'unknown' ? bad : good).push(ev.raw);
    }
    ready = good;
    const nGood = good.filter((l) => !/^\s*#/.test(l)).length;
    pasteStatus.innerHTML = `<b class="num">${nGood}</b> ${nGood === 1 ? 'line' : 'lines'} ready${bad.length ? `, <span class="neg">${bad.length} not understood</span> (left out)` : ''}`;
    pasteBtn.disabled = !nGood;
    pasteBtn.textContent = nGood ? `Add ${nGood} ${nGood === 1 ? 'line' : 'lines'}` : 'Add lines';
  }
  area.addEventListener('input', checkPaste);
  clBody.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-act]');
    if (!b || b.disabled) return;
    const act = b.dataset.act;
    if (act === 'copy-month') {
      let text = '';
      try { text = ce.forClaude(ctx.book.summary()); } catch (err) { console.warn(err); }
      const ok = text && (await copyText(text));
      ctx.toast(ok ? 'Copied. Paste it into Claude.' : 'Could not copy. Try again.', { tone: ok ? 'ok' : 'error' });
    } else if (act === 'copy-book') {
      const ok = await copyText(ctx.book.text());
      ctx.toast(ok ? 'Book copied. Paste it into Claude.' : 'Could not copy. Try again.', { tone: ok ? 'ok' : 'error' });
    } else if (act === 'paste') {
      if (!ready.length) return;
      b.disabled = true;
      const n = ready.filter((l) => !/^\s*#/.test(l)).length;
      try {
        if (ctx.book.isDemo) {
          // From the demo: these lines start the person's own book, kept on this device.
          await ctx.useLocalBook(ready.join('\n') + '\n');
          ctx.toast(`Your book is on this device now: ${n} ${n === 1 ? 'line' : 'lines'}`, { tone: 'ok' });
        } else {
          await ctx.book.appendRaw(ready);
          area.value = ''; checkPaste();
          ctx.toast(`Added ${n} ${n === 1 ? 'line' : 'lines'} to your book`, { tone: 'ok' });
        }
      } catch (err) {
        console.warn('paste failed', err);
        ctx.toast('Could not add the lines. Nothing was changed.', { tone: 'error' });
        b.disabled = false;
      }
    }
  });

  /* ---------------------------------------------------------------- 6. Reminders and backup */
  const cKeep = card('keep', I.bell, 'Reminders and backup');
  col2.append(cKeep);
  cKeep.querySelector('.set-card__body').innerHTML = `
    ${row({ title: 'Remind me monthly', meta: 'A calendar reminder on the 1st: "Close my month" with Claude.', action: `<button type="button" class="btn btn--sm" data-act="ics" ${ics ? '' : 'disabled'}>${ics ? 'Add to calendar' : 'Coming soon'}</button>` })}
    ${row({ title: 'Save backup', meta: 'Your whole book as one text file.', action: `<button type="button" class="btn btn--sm" data-act="backup" ${backup ? '' : 'disabled'}>${backup ? 'Save file' : 'Coming soon'}</button>` })}`;
  cKeep.addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]');
    if (!b || b.disabled) return;
    try {
      if (b.dataset.act === 'ics') {
        ics.download('Close my month.ics', ics.makeMonthlyReminder(), 'text/calendar;charset=utf-8');
        ctx.toast('Reminder file saved. Open it to add it to your calendar.', { tone: 'ok' });
      } else {
        backup.downloadBackup(ctx.book.text());
        ctx.toast('Backup saved', { tone: 'ok' });
      }
    } catch (err) {
      console.warn(err);
      ctx.toast('Could not save the file', { tone: 'error' });
    }
  });

  /* ---------------------------------------------------------------- 7. Install */
  const cInst = card('install', I.phone, 'Install the dashboard');
  col1.append(cInst);
  const instBody = cInst.querySelector('.set-card__body');
  function drawInstall() {
    if (!inst) { instBody.innerHTML = row({ title: 'Install', meta: 'Coming soon' }); return; }
    const s = inst.getInstallState();
    const C = inst.INSTALL_COPY || {};
    let html;
    if (s.installed || s.platform === 'ios-standalone') {
      html = `<p class="set-status"><span class="set-dot set-dot--ok"></span>Installed on this device</p>`;
    } else if (s.platform === 'ios-safari' || s.platform === 'ios-other') {
      html = `<p class="set-status">${esc(C[s.platform] || 'Tap Share, then Add to Home Screen.')}</p>
              <p class="set-note">${esc(C.installFirst || 'Install first, then connect Google Drive.')} iPhone keeps the icon's storage apart from Safari.</p>`;
    } else if (s.canPrompt) {
      html = `<p class="set-note">Get an icon on your home screen or dock. It opens straight to your dashboard and works offline.</p>
              <div class="set-actions"><button type="button" class="btn btn--primary btn--sm" data-act="install">${esc(C[s.platform] || 'Install')}</button></div>`;
    } else {
      html = `<p class="set-note">Open your browser menu and choose "Install app" or "Add to Home screen". On iPhone, use Safari: Share, then Add to Home Screen.</p>`;
    }
    instBody.innerHTML = html;
  }
  drawInstall();
  instBody.addEventListener('click', async (e) => {
    if (!e.target.closest('[data-act="install"]')) return;
    const out = await inst.promptInstall().catch(() => null);
    if (out === 'accepted') ctx.toast('Installed. Find the icon on your home screen.', { tone: 'ok' });
    drawInstall();
  });
  const onInstalled = () => drawInstall();
  window.addEventListener('appinstalled', onInstalled);
  offs.push(() => window.removeEventListener('appinstalled', onInstalled));

  /* ---------------------------------------------------------------- 8. Danger zone */
  const cDel = card('delete', I.trash, 'Delete local data');
  col2.append(cDel);
  cDel.classList.add('set-card--danger');
  cDel.querySelector('.set-card__body').innerHTML = `
    <p class="set-note">Removes everything this app keeps on this device. Your Google Doc is not touched.</p>
    <div class="set-actions"><button type="button" class="btn btn--sm set-btn--danger" data-act="wipe">Delete local data</button></div>`;
  cDel.addEventListener('click', async (e) => {
    if (!e.target.closest('[data-act="wipe"]')) return;
    const yes = await confirmSheet(ctx, {
      title: 'Delete local data?',
      body: `<p>This removes from this device:</p>
        <ul class="set-list"><li>your photo and name</li><li>your theme</li><li>the monobank key</li><li>the cached copy of your book and lines waiting to be sent</li><li>the link to your Google Doc</li></ul>
        <p class="set-note">Your Google Doc stays in your Drive, untouched. A book kept only on this device is gone: save a backup first if you need it.</p>`,
      confirm: 'Delete',
      danger: true,
    });
    if (!yes) return;
    try { await g?.disconnect?.(); } catch {}
    try { await store?.wipeAll?.(); } catch (err) { console.warn('wipe failed', err); }
    try { Object.keys(localStorage).filter((k) => k.startsWith('fyf')).forEach((k) => localStorage.removeItem(k)); } catch {}
    ctx.toast('Local data deleted', { tone: 'ok' });
    setTimeout(() => { location.hash = '#/'; location.reload(); }, 700);
  });

  return () => offs.forEach((f) => { try { f(); } catch {} });
}

/* ------------------------------------------------------------------ themes from tokens.css */
function readThemes() {
  const ids = new Set(['light']);
  for (const sheet of document.styleSheets) {
    let rules;
    try { rules = sheet.cssRules; } catch { continue; }
    for (const r of rules || []) {
      const m = r.selectorText && r.selectorText.matchAll(/\[data-theme=['"]?([\w-]+)['"]?\]/g);
      if (m) for (const x of m) ids.add(x[1]);
    }
  }
  const probe = document.createElement('div');
  probe.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden';
  document.body.append(probe);
  const list = [...ids].map((id) => {
    probe.dataset.theme = id;
    const cs = getComputedStyle(probe);
    const page = cs.getPropertyValue('--page').trim() || '#dce3ed';
    const card = cs.getPropertyValue('--card').trim() || '#fff';
    const accent = cs.getPropertyValue('--accent').trim() || '#2b5cff';
    return { id, label: id.charAt(0).toUpperCase() + id.slice(1), style: `--a:${page};--b:${card};--c:${accent}` };
  });
  probe.remove();
  list.push({ id: 'auto', label: 'Auto', style: '--a:var(--page);--b:var(--card);--c:var(--accent)', auto: true });
  return list;
}

/* ------------------------------------------------------------------ photo crop sheet */
function cropSheet(ctx, file) {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onerror = () => { URL.revokeObjectURL(url); ctx.toast('Could not open that picture', { tone: 'error' }); resolve(null); };
    img.onload = () => {
      const VIEW = 280, OUT = 512;
      const el = h(`
        <div class="crop">
          <div class="crop__stage" style="--view:${VIEW}px">
            <canvas class="crop__canvas" width="${VIEW * 2}" height="${VIEW * 2}" aria-label="Drag to move your photo"></canvas>
            <div class="crop__ring" aria-hidden="true"></div>
          </div>
          <label class="crop__zoom"><span class="t-label">Zoom</span><input type="range" min="1" max="4" step="0.01" value="1" aria-label="Zoom"></label>
          <p class="set-note">Drag to move. Pinch or use the slider to zoom. The photo stays only on this device.</p>
          <div class="set-sheet__actions">
            <button type="button" class="btn" data-no>Cancel</button>
            <button type="button" class="btn btn--primary" data-yes>Use photo</button>
          </div>
        </div>`);
      const cv = el.querySelector('canvas');
      const c2 = cv.getContext('2d');
      const range = el.querySelector('input[type=range]');
      const base = Math.max(VIEW / img.naturalWidth, VIEW / img.naturalHeight);
      let zoom = 1, x = 0, y = 0; // offset of the image centre from the circle centre, in view px
      const clamp = () => {
        const w = img.naturalWidth * base * zoom, hh = img.naturalHeight * base * zoom;
        const mx = Math.max(0, (w - VIEW) / 2), my = Math.max(0, (hh - VIEW) / 2);
        x = Math.min(mx, Math.max(-mx, x)); y = Math.min(my, Math.max(-my, y));
      };
      const draw = (ctx2 = c2, size = VIEW * 2) => {
        const k = size / VIEW;
        const w = img.naturalWidth * base * zoom * k, hh = img.naturalHeight * base * zoom * k;
        ctx2.clearRect(0, 0, size, size);
        ctx2.drawImage(img, size / 2 - w / 2 + x * k, size / 2 - hh / 2 + y * k, w, hh);
      };
      draw();
      const pts = new Map();
      let pinch0 = 0, zoom0 = 1;
      cv.addEventListener('pointerdown', (e) => { cv.setPointerCapture(e.pointerId); pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch0 = Math.hypot(a.x - b.x, a.y - b.y); zoom0 = zoom; } });
      cv.addEventListener('pointermove', (e) => {
        const p = pts.get(e.pointerId);
        if (!p) return;
        if (pts.size === 1) { x += e.clientX - p.x; y += e.clientY - p.y; }
        pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (pts.size === 2 && pinch0) { const [a, b] = [...pts.values()]; zoom = Math.min(4, Math.max(1, zoom0 * Math.hypot(a.x - b.x, a.y - b.y) / pinch0)); range.value = zoom; }
        clamp(); draw();
      });
      const up = (e) => { pts.delete(e.pointerId); if (pts.size < 2) pinch0 = 0; };
      cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
      cv.addEventListener('wheel', (e) => { e.preventDefault(); zoom = Math.min(4, Math.max(1, zoom * (e.deltaY < 0 ? 1.06 : 0.94))); range.value = zoom; clamp(); draw(); }, { passive: false });
      range.addEventListener('input', () => { zoom = Number(range.value); clamp(); draw(); });
      let done = false;
      const finish = (v) => { if (done) return; done = true; URL.revokeObjectURL(url); resolve(v); close(); };
      el.querySelector('[data-no]').addEventListener('click', () => finish(null));
      el.querySelector('[data-yes]').addEventListener('click', () => {
        const out = document.createElement('canvas');
        out.width = out.height = OUT;
        draw(out.getContext('2d'), OUT);
        let data = '';
        try { data = out.toDataURL('image/jpeg', 0.86); } catch {}
        finish(data || null);
      });
      const close = ctx.openSheet(el, { title: 'Your photo' });
      const obs = new MutationObserver(() => { if (!document.contains(el)) { obs.disconnect(); if (!done) { done = true; URL.revokeObjectURL(url); resolve(null); } } });
      obs.observe(document.body, { childList: true, subtree: true });
      if (!reducedMotion()) cv.animate?.([{ opacity: 0, transform: 'scale(0.96)' }, { opacity: 1, transform: 'none' }], { duration: 260, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' });
    };
    img.src = url;
  });
}
