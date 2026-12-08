// The shell: boots the book, routes between Dashboard / Home / Settings, and owns the pieces every
// screen shares (prefs, toast, bottom sheet, segmented control, the Follow card).
//
// Contract for screens built on this shell (app/ui/home.js, app/ui/settings.js):
//   export async function mountHome(el, ctx)      / mountSettings(el, ctx)
//     el   the empty view element to render into
//     ctx  { book, store, navigate, prefs, toast, openSheet, setBook }
//       book       the live Book (app/lib/book.js); book.isDemo is true for Alex's demo
//       store      the module app/lib/store.js (settings, bookCache, outbox, ...) or undefined if it failed to load
//       navigate(route)   route = '/', '/home' or '/settings'
//       prefs      { get(key), set(key, value) } device-only settings in localStorage, keys 'photo' (data URL),
//                  'name', 'theme' ('light' | 'dark' | 'auto'). set() fires window event 'fyf:prefs' {key, value};
//                  the shell re-renders the rail avatar, the hero photo and greeting, and applies the theme live.
//       toast(text, { action?: { label, onClick }, tone?: 'ok' | 'error' })
//       openSheet(contentEl, { title }) -> close()      glass bottom sheet (centred dialog on desktop)
//       setBook(book)   swap the live book (Settings calls it after Google Drive connects)
//       useLocalBook(text)   keep a book on this device only (cache + outbox), make it live, no demo banner
//       useDriveBook(docId)  open the Google Doc picked in Drive, make it live (cached copy first, then polls)
//       driveRedirect   promise from gdrive.consumeRedirect() when the page opened from a Google sign-in, else null
//   Boot picks the book: 1) a Drive docId in gdrive.js -> the Drive book, 2) else a cached book in
//   store.js -> the local book, 3) else Alex's demo.
//   Return a cleanup function (optional); it runs when the person leaves the screen.
//   Use the classes documented at the top of app/ui/tokens.css.

const PORTRAIT = '/app/assets/alex-photo.webp';      // Alex, the fictional demo person (full frame)
const PORTRAIT_SMALL = '/app/assets/bodila.webp';     // the demo owner's round avatar: Bodila (the owner's X avatar)
const FOLLOW_KEY = 'fyf:follow-closed';
const DAY = 864e5;

export const ICONS = {
  plus: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
  enter: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 5v6a3 3 0 0 1-3 3H6"/><path d="m9.5 10.5-3.5 3.5 3.5 3.5"/></svg>',
  arrow: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 17 17 7M9 7h8v8"/></svg>',
  close: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>',
  camera: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8.5A2.5 2.5 0 0 1 6.5 6h1.6l1.3-2h5.2l1.3 2h1.6A2.5 2.5 0 0 1 20 8.5v8A2.5 2.5 0 0 1 17.5 19h-11A2.5 2.5 0 0 1 4 16.5z"/><circle cx="12" cy="12.5" r="3.4"/></svg>',
  search: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/></svg>',
  wallet: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7.5A2.5 2.5 0 0 1 6.5 5H17v3"/><path d="M4 7.5V17a2 2 0 0 0 2 2h13a1 1 0 0 0 1-1v-9a1 1 0 0 0-1-1H6.5A2.5 2.5 0 0 1 4 7.5Z"/><path d="M16 13.5h.01"/></svg>',
  sun: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2.8v2M12 19.2v2M2.8 12h2M19.2 12h2M5.5 5.5l1.4 1.4M17.1 17.1l1.4 1.4M5.5 18.5l1.4-1.4M17.1 6.9l1.4-1.4"/></svg>',
  out: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11M7.5 10.5 12 15l4.5-4.5"/><path d="M5 19h14"/></svg>',
  trash: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 7h14M10 4h4M7 7l.8 11.2A2 2 0 0 0 9.8 20h4.4a2 2 0 0 0 2-1.8L17 7"/></svg>',
  github: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8z"/></svg>', // GitHub's mark (Octicons, MIT)
  x: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M17.8 3h3.1l-6.8 7.7L22 21h-6.2l-4.9-6.3L5.3 21H2.2l7.2-8.3L1.8 3h6.4l4.4 5.8zm-1.1 16.2h1.7L7.4 4.7H5.6z"/></svg>',
  spark: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.5c.6 4.4 2.1 5.9 6.5 6.5-4.4.6-5.9 2.1-6.5 6.5-.6-4.4-2.1-5.9-6.5-6.5 4.4-.6 5.9-2.1 6.5-6.5z"/></svg>',
  chev: '<svg class="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="m7 10 5 5 5-5"/></svg>',
  check: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5.5 12.5 4 4 9-9.5"/></svg>',
  piggy: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 11.5a6 5.5 0 0 1 11.6-1.9H19l-.6 3 1.6 1v2.4l-2 .5-1.2 2.5h-2.3l-.5-1.4H10l-.5 1.4H7.2l-.9-2.7A5.4 5.4 0 0 1 5 11.5z"/><path d="M9 7.5a2.5 2.5 0 0 1 4-1.6"/><circle cx="15.5" cy="11" r=".6"/></svg>',
  clock: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg>',
  target: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r=".8"/></svg>',
  trend: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m4 16 5-5 3.5 3.5L20 7"/><path d="M15 7h5v5"/></svg>',
  pen: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 19.5h4l10-10a2.8 2.8 0 0 0-4-4l-10 10z"/><path d="m13.5 6.5 4 4"/></svg>',
};

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
export const isDesktop = () => matchMedia('(min-width: 900px)').matches;

/* ------------------------------------------------------------------ prefs */
export const prefs = {
  get(key) {
    try { const v = localStorage.getItem('fyf:' + key); return v == null ? null : JSON.parse(v); } catch { return null; }
  },
  set(key, value) {
    try {
      if (value == null || value === '') localStorage.removeItem('fyf:' + key);
      else localStorage.setItem('fyf:' + key, JSON.stringify(value));
    } catch (e) { console.warn('prefs: could not save', key, e); }
    window.dispatchEvent(new CustomEvent('fyf:prefs', { detail: { key, value } }));
  },
};

export function applyTheme(theme) {
  let t = theme || 'light';
  if (t === 'auto') t = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  document.documentElement.dataset.theme = t;
  const meta = document.getElementById('theme-color');
  if (meta) meta.content = getComputedStyle(document.documentElement).getPropertyValue('--page').trim() || '#e4e8ea';
}

/* ------------------------------------------------------------------ toast */
export function toast(text, { action, tone } = {}) {
  const host = document.getElementById('toasts');
  if (!host) return () => {};
  while (host.children.length >= 3) host.firstElementChild.remove();
  const el = document.createElement('div');
  el.className = 'toast glass';
  el.setAttribute('role', tone === 'error' ? 'alert' : 'status');
  if (tone) el.dataset.tone = tone;
  el.dataset.state = 'enter';
  el.innerHTML = `<span class="toast__dot" aria-hidden="true"></span><span class="toast__text">${esc(text)}</span>`;
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    el.dataset.state = 'exit';
    setTimeout(() => el.remove(), 240);
  };
  if (action) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'toast__action';
    b.textContent = action.label;
    b.addEventListener('click', () => { try { action.onClick?.(); } finally { close(); } });
    el.append(b);
  }
  host.append(el);
  requestAnimationFrame(() => requestAnimationFrame(() => { el.dataset.state = ''; }));
  // 5 s, paused while hovered or while the tab is hidden.
  let left = action ? 6000 : 3600, started = Date.now(), timer = setTimeout(close, left);
  const pause = () => { clearTimeout(timer); left -= Date.now() - started; };
  const resume = () => { if (closed) return; started = Date.now(); timer = setTimeout(close, Math.max(1200, left)); };
  el.addEventListener('pointerenter', pause);
  el.addEventListener('pointerleave', resume);
  const vis = () => (document.hidden ? pause() : resume());
  document.addEventListener('visibilitychange', vis);
  setTimeout(() => document.removeEventListener('visibilitychange', vis), 30000);
  return close;
}

/* ------------------------------------------------------------------ sheet */
export function openSheet(contentEl, { title = '' } = {}) {
  const returnTo = document.activeElement;
  const layer = document.createElement('div');
  layer.className = 'sheet-layer';
  const id = 'sheet-' + Math.random().toString(36).slice(2, 8);
  layer.innerHTML = `
    <div class="sheet-scrim" data-close></div>
    <section class="sheet glass" role="dialog" aria-modal="true" aria-labelledby="${id}">
      <div class="sheet__grip" aria-hidden="true"></div>
      <header class="sheet__head">
        <h2 class="sheet__title" id="${id}">${esc(title)}</h2>
        <button type="button" class="icon-btn sheet__close" data-close aria-label="Close">${ICONS.close}</button>
      </header>
    </section>`;
  const sheet = layer.querySelector('.sheet');
  sheet.append(contentEl);
  document.body.append(layer);
  const shellParts = [document.getElementById('app'), document.querySelector('.tabbar'), document.querySelector('.follow')].filter(Boolean);
  shellParts.forEach((n) => (n.inert = true));
  document.body.classList.add('has-sheet');

  let isOpen = true;
  const close = () => {
    if (!isOpen) return;
    isOpen = false;
    layer.dataset.open = 'false';
    sheet.style.transform = '';
    shellParts.forEach((n) => (n.inert = false));
    document.body.classList.remove('has-sheet');
    document.removeEventListener('keydown', onKey);
    setTimeout(() => layer.remove(), reducedMotion() ? 0 : 420);
    if (returnTo && document.contains(returnTo)) returnTo.focus({ preventScroll: true });
  };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey);
  layer.addEventListener('click', (e) => { if (e.target.closest('[data-close]')) close(); });

  // Drag down to dismiss (phone): the sheet follows the finger 1:1, a flick or a long pull closes it.
  let drag = null;
  const handle = (e) => e.target.closest('.sheet__grip, .sheet__head') && !e.target.closest('button');
  sheet.addEventListener('pointerdown', (e) => {
    if (isDesktop() || !handle(e)) return;
    drag = { y: e.clientY, t: performance.now(), dy: 0, v: 0, last: e.clientY, lt: performance.now() };
    sheet.setPointerCapture(e.pointerId);
    sheet.style.transition = 'none';
  });
  sheet.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const now = performance.now();
    drag.v = (e.clientY - drag.last) / Math.max(1, now - drag.lt);
    drag.last = e.clientY; drag.lt = now;
    let dy = e.clientY - drag.y;
    if (dy < 0) dy = -Math.sqrt(-dy) * 2; // resist pulling up
    drag.dy = dy;
    sheet.style.transform = `translateY(${dy}px)`;
  });
  const end = () => {
    if (!drag) return;
    const { dy, v } = drag;
    drag = null;
    sheet.style.transition = '';
    if (dy > 140 || v > 0.6) close();
    else sheet.style.transform = '';
  };
  sheet.addEventListener('pointerup', end);
  sheet.addEventListener('pointercancel', end);

  requestAnimationFrame(() => requestAnimationFrame(() => {
    layer.dataset.open = 'true';
    const first = contentEl.querySelector('input, select, textarea, button');
    (first || sheet.querySelector('.sheet__close')).focus({ preventScroll: true });
  }));
  return close;
}

/* ------------------------------------------------------------------ segmented control */
// <div class="seg" role="tablist"><span class="seg__thumb"></span><button class="seg__btn" role="tab" aria-selected="true" data-value="a">A</button>...</div>
export function segmented(root, onChange) {
  const thumb = root.querySelector('.seg__thumb');
  const btns = [...root.querySelectorAll('.seg__btn')];
  const place = (animate = true) => {
    const cur = btns.find((b) => b.getAttribute('aria-selected') === 'true') || btns[0];
    if (!cur || !thumb) return;
    if (!animate) thumb.style.transition = 'none';
    thumb.style.width = cur.offsetWidth + 'px';
    thumb.style.transform = `translateX(${cur.offsetLeft}px)`;
    if (!animate) requestAnimationFrame(() => (thumb.style.transition = ''));
  };
  const select = (btn, focus) => {
    btns.forEach((b) => { const on = b === btn; b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1; });
    place(true);
    if (focus) btn.focus();
    onChange?.(btn.dataset.value);
  };
  btns.forEach((b) => b.addEventListener('click', () => { if (b.getAttribute('aria-selected') !== 'true') select(b); }));
  root.addEventListener('keydown', (e) => {
    const i = btns.indexOf(document.activeElement);
    if (i < 0) return;
    const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    select(btns[(i + d + btns.length) % btns.length], true);
  });
  btns.forEach((b) => (b.tabIndex = b.getAttribute('aria-selected') === 'true' ? 0 : -1));
  const ro = new ResizeObserver(() => place(false));
  ro.observe(root);
  document.fonts?.ready.then(() => place(false));
  place(false);
  return {
    set(value) { const b = btns.find((x) => x.dataset.value === value); if (b) select(b); },
    destroy() { ro.disconnect(); },
  };
}

/* ------------------------------------------------------------------ person */
function personPhoto(book) {
  return prefs.get('photo') || (book?.isDemo ? PORTRAIT : null);
}
function personName(book) {
  const p = book?.state?.().profile || {};
  return (p.name || prefs.get('name') || '').trim();
}

function renderAvatar() {
  const el = document.querySelector('[data-avatar]');
  if (!el) return;
  const photo = personPhoto(state.book);
  const name = personName(state.book);
  el.innerHTML = photo
    ? `<img src="${esc(photo === PORTRAIT ? PORTRAIT_SMALL : photo)}" alt="" width="44" height="44">`
    : `<span class="avatar-initial" aria-hidden="true">${esc((name || 'You').charAt(0).toUpperCase())}</span>`;
  el.setAttribute('aria-label', name ? `${name}: photo and settings` : 'Your photo and settings');
}

/* ------------------------------------------------------------------ follow card */
function followCard() {
  let closedAt = 0;
  try { closedAt = Number(localStorage.getItem(FOLLOW_KEY) || 0); } catch {}
  if (Date.now() - closedAt < DAY) return;
  setTimeout(() => {
    const card = document.createElement('aside');
    card.className = 'follow glass';
    card.setAttribute('aria-label', 'Follow the maker');
    card.innerHTML = `
      <span class="follow__mark" aria-hidden="true"><img src="/app/assets/bodila-96.webp" alt="" width="52" height="52"></span>
      <div>
        <p class="follow__title">Follow @51bodila</p>
        <p class="follow__text">I made this free dashboard. Follow to see what I build next.</p>
      </div>
      <button type="button" class="icon-btn follow__close" aria-label="Close for a day">${ICONS.close}</button>
      <div class="follow__actions">
        <a class="btn btn--dark follow__go" href="https://x.com/51bodila" target="_blank" rel="noopener">Follow on X</a>
        <a class="btn follow__gh" href="https://github.com/51bodila/fix-your-finances" target="_blank" rel="noopener" aria-label="GitHub repo">${ICONS.github}<span>GitHub repo</span></a>
      </div>`;
    document.body.append(card);
    // Reserve room under the page so the card never has to sit on a control at the end of a view.
    document.body.classList.add('has-follow');
    document.body.style.setProperty('--follow-pad', card.offsetHeight + 16 + 'px');
    requestAnimationFrame(() => requestAnimationFrame(() => (card.dataset.state = 'in')));
    card.querySelector('.follow__close').addEventListener('click', () => {
      try { localStorage.setItem(FOLLOW_KEY, String(Date.now())); } catch {}
      card.dataset.state = 'out';
      document.body.classList.remove('has-follow');
      document.body.style.removeProperty('--follow-pad');
      setTimeout(() => card.remove(), 260);
    });
  }, 5000);
}

/* ------------------------------------------------------------------ phone keyboard */
function watchTyping() {
  // While the quick-add field has focus on a phone, hide the tab bar so the field sits on the keyboard.
  const typing = (on) => document.body.classList.toggle('is-typing', on && !isDesktop());
  document.addEventListener('focusin', (e) => typing(!!e.target.closest?.('[data-dock] input')));
  document.addEventListener('focusout', () => setTimeout(() => typing(!!document.activeElement?.closest?.('[data-dock] input')), 120));
  const vv = window.visualViewport;
  if (!vv) return;
  const sync = () => {
    const kb = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
    document.documentElement.style.setProperty('--kb', kb > 60 ? kb + 'px' : '0px');
  };
  vv.addEventListener('resize', sync);
  vv.addEventListener('scroll', sync);
}

/* ------------------------------------------------------------------ router */
const ROUTES = { '/': 'dashboard', '': 'dashboard', '/home': 'home', '/settings': 'settings' };
const state = { book: null, store: undefined, cleanup: null, route: null, renderId: 0, firstRender: true };

export function navigate(route) {
  const r = route.startsWith('#') ? route : '#' + route;
  if (location.hash === r) render();
  else location.hash = r;
}

function routeName() {
  const h = location.hash.replace(/^#/, '').replace(/\/$/, '') || '/';
  return ROUTES[h] || ROUTES[h + '/'] || 'dashboard';
}

function markNav(name) {
  document.querySelectorAll('[data-route]').forEach((a) => {
    if (a.dataset.route === name) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
  const i = ['dashboard', 'home', 'settings'].indexOf(name);
  const bubble = document.querySelector('.tabbar__bubble');
  if (bubble) bubble.style.transform = `translateX(${Math.max(0, i) * 100}%)`;
}

function placeholder(el, name) {
  const what = name === 'home' ? { t: 'How it works', p: 'This page is being written. The dashboard works now: type “coffee 4” and watch the numbers change.' }
    : { t: 'Settings', p: 'Settings are on their way: your photo, Google Drive, themes and backups.' };
  el.innerHTML = `
    <section class="placeholder">
      <img src="/app/assets/obj-book-320.webp" alt="" width="168" height="168">
      <h1>${what.t}</h1>
      <p>${what.p}</p>
      <a class="btn btn--primary" href="#/">Open the dashboard</a>
    </section>`;
}

export function ctx() {
  return { book: state.book, store: state.store, navigate, prefs, toast, openSheet, setBook, useLocalBook, useDriveBook, driveRedirect: state.redirect };
}

async function render() {
  const name = routeName();
  const view = document.getElementById('view');
  if (!view || !state.book) return;
  const id = ++state.renderId;
  markNav(name);
  try { state.cleanup?.(); } catch (e) { console.error(e); }
  state.cleanup = null;
  state.route = name;
  document.body.dataset.route = name;
  view.style.removeProperty('--dock-h');

  const first = state.firstRender;
  state.firstRender = false;
  if (!first && !reducedMotion()) view.setAttribute('data-entering', '');
  view.replaceChildren();

  let cleanup = null;
  try {
    if (name === 'dashboard') {
      const { mountDashboard } = await import('./dashboard.js');
      if (id !== state.renderId) return;
      cleanup = await mountDashboard(view, {
        book: state.book,
        profilePhoto: personPhoto(state.book),
        name: personName(state.book),
        focusInput: first && isDesktop(),
        ...ctx(),
      });
    } else {
      let mod = null;
      try { mod = await import(name === 'home' ? '/app/ui/home.js' : '/app/ui/settings.js'); } catch { mod = null; }
      if (id !== state.renderId) return;
      const mount = mod && (name === 'home' ? mod.mountHome : mod.mountSettings);
      if (mount) cleanup = await mount(view, ctx());
      else placeholder(view, name);
    }
  } catch (e) {
    console.error('screen failed', name, e);
    placeholder(view, name === 'dashboard' ? 'home' : name);
  }
  if (id !== state.renderId) { try { cleanup?.(); } catch {} return; }
  state.cleanup = typeof cleanup === 'function' ? cleanup : null;
  if (!first) {
    window.scrollTo({ top: 0, behavior: 'instant' });
    requestAnimationFrame(() => requestAnimationFrame(() => view.removeAttribute('data-entering')));
  }
}

/* ------------------------------------------------------------------ book */
export function setBook(book) {
  if (state.book && state.book !== book) { try { state.book.__stop?.(); } catch {} }
  state.book = book;
  renderAvatar();
  render();
}
export const getBook = () => state.book;

// Exchange rates for the days the book uses another currency (cached on the device by store.js).
// The first screen waits at most RATES_WAIT ms; if rates come later the book is refreshed with them.
const RATES_WAIT = 350;
async function ratesFor(text, engine) {
  try {
    const [{ loadRates, ratesNeeded }] = await Promise.all([import('/app/lib/rates.js')]);
    const need = ratesNeeded(engine.replay(engine.parse(text)));
    if (need.currencies.length < 2) return { now: undefined, later: null };
    const cache = state.store?.settings;
    const job = loadRates({ ...need, cache, today: ymdLocal(new Date()) }).catch((e) => { console.warn('rates: offline, using the book’s own rate lines', e); return undefined; });
    const now = await Promise.race([job, new Promise((r) => setTimeout(() => r(undefined), RATES_WAIT))]);
    return { now, later: now ? null : job };
  } catch (e) {
    console.warn('rates: not loaded', e);
    return { now: undefined, later: null };
  }
}
const ymdLocal = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

async function withRates(text, make) {
  const [{ createBook }, engine] = await Promise.all([import('/app/lib/book.js'), import('/engine/index.js')]);
  const { now, later } = await ratesFor(text, engine);
  const book = make(createBook, now);
  later?.then((table) => { if (table) book.setRates(table); });
  watchMissingRates(book);
  return book;
}

// A line in a currency the book has no rate for yet (quick add "taxi 120 uah" on a EUR book) would not count until
// a reload. After any change that leaves rates missing, load them the same way boot does (debounced), so the line
// counts within a second. The same set of days and currencies is asked for once, so being offline never loops.
function watchMissingRates(book) {
  let timer = 0, busy = false, lastKey = '';
  book.on('change', () => {
    clearTimeout(timer);
    timer = setTimeout(async () => {
      if (busy) return;
      let missing = [];
      try { missing = book.summary().missingRates || []; } catch { return; }
      if (!missing.length) return;
      busy = true;
      try {
        const { loadRates, ratesNeeded } = await import('/app/lib/rates.js');
        const need = ratesNeeded(book.state());
        const key = `${need.currencies.join(',')}|${need.dates.join(',')}`;
        if (need.currencies.length < 2 || key === lastKey) return;
        lastKey = key;
        const table = await loadRates({ ...need, cache: state.store?.settings, today: ymdLocal(new Date()) });
        if (table) book.setRates(table);
      } catch (e) {
        console.warn('rates: could not load for the new line', e);
      } finally {
        busy = false;
      }
    }, 250);
  });
}

// 3) Alex's demo: shifted so its last month is this month. Writes go nowhere.
async function demoBook() {
  const { shiftBook } = await import('/demo/shift.js');
  let text = '';
  try {
    const res = await fetch('/demo/alex.txt', { cache: 'no-cache' });
    if (res.ok) text = shiftBook(await res.text(), new Date());
  } catch (e) {
    console.warn('demo book did not load, showing an empty book', e);
  }
  // No demo file (offline on the very first visit): an empty book, the dashboard shows its empty state.
  return await withRates(text, (createBook, rates) => createBook({ text, isDemo: true, rates, write: async () => {} }));
}

// 2) A book that lives only on this device (the no-connector path in START.md): every new line is
// appended to the cached text and queued in the outbox, so it can be sent to Drive later.
export async function localBook(text) {
  const store = state.store;
  let book;
  book = await withRates(text, (createBook, rates) => createBook({
    text, isDemo: false, rates,
    write: async (lines) => {
      if (!store) return;
      await store.outbox.add(lines);
      await store.bookCache.set({ text: book.text(), modifiedTime: null });
    },
  }));
  return book;
}

// 1) The person's Google Doc: show the cached copy at once, then refresh from Drive and poll every 30 s.
// New lines go to the outbox first and are sent in order; offline they wait for the network.
export async function driveBook(docId, cachedText = '') {
  const store = state.store;
  const g = await import('/app/lib/gdrive.js');
  let book;
  const flush = () => store?.outbox.flush((lines) => g.append(docId, lines).then((r) => {
    if (r && r.status && r.status !== 'ok') throw Object.assign(new Error('drive: ' + r.status), { status: r.status });
  })).catch((e) => console.warn('drive: lines wait in the outbox', e?.status || e));
  book = await withRates(cachedText, (createBook, rates) => createBook({
    text: cachedText, isDemo: false, rates,
    write: async (lines) => {
      if (!store) { await g.append(docId, lines); return; }
      await store.outbox.add(lines);
      await store.bookCache.set({ text: book.text(), modifiedTime: null });
      await flush();
    },
  }));
  const apply = async (text, modifiedTime = null) => {
    const pending = store ? await store.outbox.list() : [];
    const full = pending.length ? text.replace(/\n?$/, '\n') + pending.join('\n') + '\n' : text;
    if (full !== book.text()) book.setText(full);
    await store?.bookCache.set({ text: full, modifiedTime });
  };
  let warned = false;
  const onStatus = (status) => {
    if (status === 'needs-tap' && !warned) {
      warned = true;
      toast('Tap Sync to load your latest book from Google Drive', { action: { label: 'Sync', onClick: () => navigate('/settings') } });
    }
    if (status === 'lost-access') toast('This dashboard lost access to your Google Doc. Connect it again in Settings', { tone: 'error' });
  };
  const stopPoll = g.startPolling(docId, (text) => apply(text), 30000, onStatus);
  const offOnline = store?.onOnline(flush);
  flush();
  book.__stop = () => { stopPoll?.(); offOnline?.(); };
  return book;
}

async function chooseBook() {
  const store = state.store;
  let docId = null;
  try { docId = (await import('/app/lib/gdrive.js')).getSelectedDocId(); } catch {}
  let cached = null;
  try { cached = store ? await store.bookCache.get() : null; } catch {}
  const text = cached && typeof cached.text === 'string' ? cached.text : '';
  try {
    if (docId) return await driveBook(docId, text);
    if (text.trim()) return await localBook(text);
  } catch (e) {
    console.warn('could not open your book, showing the demo', e);
  }
  return demoBook();
}

// For Settings: switch the live book. useLocalBook(text) keeps it on this device;
// useDriveBook(docId) opens the Google Doc picked in Drive (the cached copy shows first).
export async function useLocalBook(text) {
  await state.store?.bookCache.set({ text, modifiedTime: null });
  const b = await localBook(text);
  setBook(b);
  return b;
}
export async function useDriveBook(docId) {
  let cached = '';
  try { cached = (await state.store?.bookCache.get())?.text || ''; } catch {}
  const b = await driveBook(docId, cached);
  setBook(b);
  return b;
}

// Google sign-in on iPhone returns to "#access_token=...". gdrive.js must read and clear that hash
// before anything treats it as a route. The result (a promise or null) is kept for Settings.
async function consumeDriveRedirect() {
  if (!/access_token=|[#&]error=/.test(location.hash)) return null;
  try {
    const { consumeRedirect } = await import('/app/lib/gdrive.js');
    return consumeRedirect();
  } catch (e) {
    console.warn('drive: could not read the sign-in redirect', e);
    history.replaceState(history.state, '', '#/settings');
    return null;
  }
}

// boot(): theme, person, book, first screen, the Follow card. Google Drive is wired later:
// Settings connects it and calls ctx.setBook(realBook); until then the demo book is shown.
export async function boot() {
  applyTheme(prefs.get('theme') || 'light');
  state.redirect = consumeDriveRedirect(); // must run before the router reads location.hash
  watchTyping();
  try { state.store = await import('/app/lib/store.js'); } catch { state.store = undefined; }
  await state.redirect;
  state.book = await chooseBook();
  renderAvatar();
  window.addEventListener('hashchange', render);
  window.addEventListener('fyf:prefs', (e) => {
    const { key, value } = e.detail || {};
    if (key === 'theme') applyTheme(value || 'light');
    if (key === 'photo' || key === 'name') {
      renderAvatar();
      if (state.route === 'dashboard') render();
    }
  });
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { if (prefs.get('theme') === 'auto') applyTheme('auto'); });
  await render();
  followCard();
}

boot();

// Loaded at boot (imports are hoisted) so the browser's install prompt is caught before anyone opens Home.
import '/app/lib/install.js';

// Offline support: the service worker keeps a copy for when there's no network (code is still fetched fresh when online).
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  addEventListener('load', () => { navigator.serviceWorker.register('/sw.js').catch(() => {}); });
}
