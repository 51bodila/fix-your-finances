// Hero art "folder": the person's book as a physical file folder. The "Left" figure of the month is
// printed on its front as a halftone, and real book lines are filed into it like sheets of paper.
//   mountHeroArt(el, { book, toast, reducedMotion }) -> cleanup()
// SVG + DOM only. Motion is transform/opacity (WAAPI + CSS). One offscreen canvas is used once per
// number to measure the glyph's ink; nothing is drawn to the screen with it.
const SVGNS = 'http://www.w3.org/2000/svg';
const W = 400, H = 300;             // the folder's own coordinate box, scaled to fit the card
const GW = 344, GH = 120;           // the halftone box on the front leaf
const COLS = 60;                    // dots per row
const FILE_EVERY = 3800;            // ms between idle sheets
const MAX_SHEETS = 3;
const HAND_SRC = '/app/assets/hand.webp';

// remembered between mounts: if the dashboard redraws after an entry, the new line still files in at once
const mem = { ids: null, left: null };

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function ensureStyles() {
  const href = '/app/ui/hero-folder.css';
  let link = document.querySelector(`link[href="${href}"]`);
  if (link?.sheet) return Promise.resolve();
  if (!link) { link = Object.assign(document.createElement('link'), { rel: 'stylesheet', href }); document.head.append(link); }
  return new Promise((r) => { link.addEventListener('load', r, { once: true }); link.addEventListener('error', r, { once: true }); setTimeout(r, 1500); });
}

// ---------------------------------------------------------------- money text
function parts(minor, currency, { sign = false, cents = false } = {}) {
  const v = Math.abs(minor) / 100;
  let f;
  try {
    f = new Intl.NumberFormat('en-US', { style: 'currency', currency: currency || 'USD', minimumFractionDigits: cents && v % 1 ? 2 : 0, maximumFractionDigits: cents ? 2 : 0 });
  } catch { f = new Intl.NumberFormat('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 0 }); }
  const s = f.format(cents ? v : Math.round(v));
  return (minor < 0 ? '−' : sign && minor > 0 ? '+' : '') + s;
}
const lineText = (op) => `${parts(op.amount, op.currency, { sign: true, cents: true })} ${String(op.desc || op.catName || 'entry').toLowerCase()}`;
const opKey = (op) => op.id || `${op.date}|${op.time || ''}|${op.amount}|${op.desc}`;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const shortDate = (d) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(d || ''); return m ? `${+m[3]} ${MONTHS[+m[2] - 1]}` : ''; };

// ---------------------------------------------------------------- halftone
// Rasterise the text once, then place dots on a staggered grid; dot area follows the ink coverage.
function halftone(text, family) {
  const SS = 4;                                   // samples per cell side
  const pitch = GW / COLS;
  const rows = Math.round(GH / pitch);
  const cw = COLS * SS, ch = rows * SS;
  const cv = document.createElement('canvas');
  cv.width = cw; cv.height = ch;
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  let size = ch * 1.1;
  ctx.font = `600 ${size}px ${family}`;
  const m0 = ctx.measureText(text);
  size = Math.min(size * (cw * 0.96) / m0.width, ch * 1.12);
  ctx.font = `600 ${size}px ${family}`;
  const m = ctx.measureText(text);
  const inkH = m.actualBoundingBoxAscent + m.actualBoundingBoxDescent;
  ctx.fillStyle = '#000';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(text, (cw - m.width) / 2, (ch - inkH) / 2 + m.actualBoundingBoxAscent);
  const px = ctx.getImageData(0, 0, cw, ch).data;
  const cov = (x, y) => {                          // average ink in one cell around (x,y), canvas px
    let a = 0, n = 0;
    const x0 = Math.round(x - SS / 2), y0 = Math.round(y - SS / 2);
    for (let j = 0; j < SS; j++) for (let i = 0; i < SS; i++) {
      const xx = x0 + i, yy = y0 + j;
      n++;
      if (xx >= 0 && yy >= 0 && xx < cw && yy < ch) a += px[(yy * cw + xx) * 4 + 3] / 255;
    }
    return a / n;
  };
  const BANDS = 10;
  const bands = Array.from({ length: BANDS }, () => []);
  for (let r = 0; r < rows + 1; r++) {
    for (let c = 0; c < COLS + 1; c++) {
      const cx = (c + (r % 2 ? 0.5 : 0)) * pitch, cy = (r + 0.5) * pitch * 0.94;
      const k = cov(cx * SS / pitch, cy * SS / pitch);
      if (k < 0.1) continue;
      // the print thins out toward the lower left, like ink running out of the roller
      const fade = 0.62 + 0.38 * Math.min(1, Math.max(0, (cx / GW) * 0.7 + (1 - cy / GH) * 0.3 + 0.1));
      const rad = pitch * 0.66 * Math.sqrt(Math.min(1, k * 1.15)) * fade;
      bands[Math.min(BANDS - 1, Math.floor((cx / GW) * BANDS))].push(`<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${rad.toFixed(2)}"/>`);
    }
  }
  return `<svg class="ff__ht-svg" viewBox="0 0 ${GW} ${GH}" preserveAspectRatio="xMidYMid meet" aria-hidden="true">${bands.map((b, i) => `<g class="ff__band" style="--i:${i}">${b.join('')}</g>`).join('')}</svg>`;
}

// ---------------------------------------------------------------- folder markup
const frontPath = 'M16 34 H108 Q122 34 128 44 Q134 58 152 58 H384 Q400 58 400 74 V284 Q400 300 384 300 H16 Q0 300 0 284 V50 Q0 34 16 34Z';
const backPath = 'M14 24 H252 Q266 24 272 14 Q278 0 296 0 H386 Q400 0 400 14 V286 Q400 300 386 300 H14 Q0 300 0 286 V38 Q0 24 14 24Z';

function build(label) {
  return `
<div class="ff" data-ff>
  <div class="ff__stage">
    <div class="ff__float" data-ff-float>
      <div class="ff__tilt" data-ff-tilt>
        <div class="ff__shadow"></div>
        <div class="ff__folder" data-ff-folder>
          <svg class="ff__leaf ff__leaf--back" viewBox="0 0 ${W} ${H}" aria-hidden="true">
            <defs>
              <linearGradient id="ffb" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#0d8a5f"/><stop offset="1" stop-color="#074a35"/></linearGradient>
            </defs>
            <path d="${backPath}" fill="url(#ffb)"/>
          </svg>
          <div class="ff__year" data-ff-year>${label.year}</div>
          <div class="ff__sheets" data-ff-sheets></div>
          <div class="ff__front">
            <svg class="ff__leaf ff__leaf--front" viewBox="0 0 ${W} ${H}" aria-hidden="true">
              <defs>
                <linearGradient id="fff" gradientUnits="userSpaceOnUse" x1="400" y1="40" x2="40" y2="300">
                  <stop offset="0" stop-color="#0a7a55"/><stop offset=".3" stop-color="#3fae62"/><stop offset=".62" stop-color="#b3df55"/><stop offset="1" stop-color="#f1fbb0"/>
                </linearGradient>
                <radialGradient id="ffs" cx=".18" cy=".95" r=".7"><stop offset="0" stop-color="#fff" stop-opacity=".85"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
                <filter id="ffn" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" seed="4"/><feColorMatrix values="0 0 0 0 .02  0 0 0 0 .16  0 0 0 0 .09  0 0 0 .5 0"/></filter>
                <clipPath id="ffc"><path d="${frontPath}"/></clipPath>
              </defs>
              <path d="${frontPath}" fill="url(#fff)"/>
              <path d="${frontPath}" fill="url(#ffs)"/>
              <g clip-path="url(#ffc)"><rect width="${W}" height="${H}" filter="url(#ffn)" opacity=".5"/></g>
              <path d="M16 34.6 H108 Q122 34.6 128 44.6 Q134 58.6 152 58.6 H384" fill="none" stroke="#fff" stroke-opacity=".7" stroke-width="1.2"/>
            </svg>
            <span class="ff__tag ff__tag--tab" data-ff-brand>${esc(label.brand)}</span>
            <span class="ff__tag ff__tag--lines" data-ff-lines>${esc(label.lines)}</span>
            <div class="ff__ht" data-ff-ht></div>
            <span class="ff__tag ff__tag--name" data-ff-name>${esc(label.name)}</span>
            <span class="ff__tag ff__tag--cap" data-ff-cap>${esc(label.cap)}</span>
          </div>
          <img class="ff__hand" data-ff-hand alt="" width="709" height="615" draggable="false" src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7">
        </div>
      </div>
    </div>
  </div>
</div>`;
}

// ---------------------------------------------------------------- mount
export async function mountHeroArt(el, { book, reducedMotion = false } = {}) {
  await ensureStyles();
  const hero = el.closest('.hero') || el.parentElement;
  const fam = (getComputedStyle(document.documentElement).getPropertyValue('--font') || '').trim() || 'serif';
  const family = fam.split(',')[0].trim() || 'serif';
  try { await Promise.race([document.fonts.load(`600 80px ${family}`, '$0123456789'), new Promise((r) => setTimeout(r, 1200))]); } catch { /* fall back to the system serif */ }

  let s = book.summary();
  let st = book.state();
  const nameOf = () => {
    const p = st?.profile || {};
    const n = p.name ?? p.fields?.name ?? '';
    return String(n || '').trim();
  };
  const labels = () => ({
    year: String(s.month || '').slice(0, 4) || String(new Date().getFullYear()),
    brand: 'My Finances',
    lines: `${st?.lineCount ?? s.lines ?? 0} lines`,
    name: nameOf() || '',
    cap: `left in ${new Date(`${s.month}-01T12:00:00`).toLocaleDateString('en-US', { month: 'long' }).toLowerCase()}`,
  });

  el.innerHTML = build(labels());
  const root = el.querySelector('[data-ff]');
  const q = (sel) => el.querySelector(sel);
  const tilt = q('[data-ff-tilt]'), floatEl = q('[data-ff-float]'), sheetsEl = q('[data-ff-sheets]'), htEl = q('[data-ff-ht]');
  const offs = [];
  const timers = new Set();
  const later = (fn, ms) => { const t = setTimeout(() => { timers.delete(t); fn(); }, ms); timers.add(t); return t; };

  // ---------- fit the 400x300 folder (and the hand) into the space between the top row and the strip.
  // Positioning is set inline too, so the art never depends on the dashboard stylesheet being fresh.
  Object.assign(el.style, { position: 'absolute', inset: '0', zIndex: '-1', overflow: 'hidden', borderRadius: 'inherit' });
  if (hero && getComputedStyle(hero).position === 'static') hero.style.position = 'relative';
  const handEl = q('[data-ff-hand]');
  const HAND_RATIO = 615 / 709, FING_X = 0.28, FING_Y = 0.1;   // the photo: fingertips sit about 28% / 10% in
  const fit = () => {
    const hr = (hero || el).getBoundingClientRect();
    const w = hr.width, h = hr.height;
    if (!w || !h) return;
    const topEl = hero?.querySelector('.hero__top'), stripEl = hero?.querySelector('.hero__strip');
    const top = topEl ? topEl.getBoundingClientRect().bottom - hr.top + 10 : 90;
    const bottom = stripEl ? hr.bottom - stripEl.getBoundingClientRect().top + 8 : 120;
    const availH = Math.max(60, h - top - bottom);
    const k = Math.min((w * 0.84) / W, availH / (H + 26), 1.4);
    const y = top + (availH - (H + 14) * k) / 2;
    root.style.setProperty('--k', k.toFixed(4));
    root.style.setProperty('--top', y.toFixed(1) + 'px');
    // hand: fingertips on the folder's lower right; wide enough that its right edge is past the card edge
    const x0 = (w - W * k) / 2;
    const cardRight = (w - x0) / k, cardBottom = (h - y) / k;
    const Fx = W * 0.64, Fy = H * 0.78;
    const hw = Math.max(380, (cardRight + 40 - Fx) / (1 - FING_X), (cardBottom + 60 - Fy) / (HAND_RATIO * (1 - FING_Y)) * 0.0 + 0);
    root.style.setProperty('--hand-w', hw.toFixed(1) + 'px');
    root.style.setProperty('--hand-x', (Fx - FING_X * hw).toFixed(1) + 'px');
    root.style.setProperty('--hand-y', (Fy - FING_Y * hw * HAND_RATIO).toFixed(1) + 'px');
  };
  fit();
  const ro = new ResizeObserver(fit);
  [hero, el, hero?.querySelector('.hero__top'), hero?.querySelector('.hero__strip')].filter(Boolean).forEach((n) => ro.observe(n));
  offs.push(() => ro.disconnect());
  if (document.fonts?.ready) document.fonts.ready.then(fit);

  // ---------- halftone figure
  let htLayer = null;
  const leftText = () => {
    const c = s.currency || 'USD';
    return parts(s.left ?? 0, c);
  };
  function drawFigure(animate) {
    const next = document.createElement('div');
    next.className = 'ff__ht-layer';
    next.innerHTML = halftone(leftText(), `"${family}", serif`);
    htEl.append(next);
    if (htLayer) {
      const old = htLayer;
      old.classList.add('is-out');
      later(() => old.remove(), 420);
    }
    htLayer = next;
    if (animate && !reducedMotion) {
      next.classList.add('is-in');
    }
  }
  drawFigure(!reducedMotion);
  mem.left = s.left;

  // ---------- sheets
  let seq = 0;
  function fileSheet(op, { instant = false } = {}) {
    const sheet = document.createElement('div');
    sheet.className = 'ff__sheet';
    const rot = ((seq++ % 3) - 1) * 0.9;
    sheet.style.setProperty('--rot', `${rot}deg`);
    sheet.style.zIndex = String(seq);
    const neg = op.amount < 0;
    sheet.innerHTML = `<b class="${neg ? '' : 'is-in-money'}">${esc(lineText(op))}</b><i>${esc(shortDate(op.date))}${op.catName ? ` · ${esc(String(op.catName).toLowerCase())}` : ''}</i><u></u><u></u><u></u>`;
    sheetsEl.append(sheet);
    // older sheets sink a little and the oldest leaves the stack
    const all = [...sheetsEl.children];
    all.slice(0, -1).forEach((o, i, a) => {
      const depth = a.length - i;
      o.style.setProperty('--sink', `${depth * 7}px`);
      if (!reducedMotion) o.animate([{ transform: `translateY(${(depth - 1) * 7}px) rotate(var(--rot))` }, { transform: `translateY(${depth * 7}px) rotate(var(--rot))` }], { duration: 420, easing: 'cubic-bezier(0.23, 1, 0.32, 1)', fill: 'forwards' });
      else o.style.transform = `translateY(${depth * 7}px) rotate(var(--rot))`;
    });
    while (sheetsEl.children.length > MAX_SHEETS) sheetsEl.firstElementChild.remove();
    if (reducedMotion) { sheet.style.transform = `rotate(${rot}deg)`; return sheet; }
    const dur = instant ? 640 : 1000;
    sheet.animate([
      { transform: `translateY(-74px) rotate(${rot - 3}deg)`, opacity: 0, offset: 0 },
      { opacity: 1, offset: 0.22 },
      { transform: `translateY(7px) rotate(${rot}deg)`, opacity: 1, offset: 0.62 },
      { transform: `translateY(0) rotate(${rot}deg)`, opacity: 1, offset: 1 },
    ], { duration: dur, easing: 'cubic-bezier(0.23, 1, 0.32, 1)', fill: 'both' });
    // the front leaf takes the paper with a tiny press
    q('.ff__leaf--front')?.animate([{ transform: 'translateY(0)' }, { transform: 'translateY(2px)', offset: 0.5 }, { transform: 'translateY(0)' }], { duration: 420, delay: dur * 0.5, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' });
    return sheet;
  }

  // the lines we file when nothing is happening: real recent lines, one at a time
  let cycle = 0;
  const pool = () => (s.recent || []).filter((o) => o && o.amount).slice(0, 12);
  const fileNext = () => {
    const p = pool();
    if (!p.length) return;
    fileSheet(p[cycle % p.length]);
    cycle++;
  };

  // first frame: two sheets already in the folder, so the still frame is complete
  const p0 = pool();
  if (p0.length > 1) { fileSheet(p0[1], { instant: true }); }
  if (p0.length) {
    if (reducedMotion) fileSheet(p0[0]);
    else later(() => fileSheet(p0[0]), 450);
    cycle = 1;
  }

  // ---------- real entries
  mem.ids = mem.ids || new Set((s.recent || []).map(opKey));
  const seen = mem.ids;
  (s.recent || []).forEach((o) => seen.add(opKey(o)));
  function onChange() {
    s = book.summary(); st = book.state();
    const fresh = (s.recent || []).filter((o) => !seen.has(opKey(o)));
    (s.recent || []).forEach((o) => seen.add(opKey(o)));
    const l = labels();
    q('[data-ff-lines]').textContent = l.lines;
    q('[data-ff-cap]').textContent = l.cap;
    q('[data-ff-year]').textContent = l.year;
    q('[data-ff-name]').textContent = l.name;
    fresh.slice(0, 2).reverse().forEach((o, i) => later(() => fileSheet(o, { instant: true }), i * 260));
    cycle = Math.max(cycle, 0);
    if (s.left !== mem.left) { mem.left = s.left; later(() => drawFigure(true), fresh.length ? 320 : 0); }
    restartIdle();
  }
  offs.push(book.on('change', onChange));

  // ---------- idle filing, paused when hidden or off screen
  let visible = true, running = !reducedMotion, idle = null;
  const restartIdle = () => { clearTimeout(idle); timers.delete(idle); if (running && visible && !document.hidden) idle = later(tick, FILE_EVERY); };
  const tick = () => { fileNext(); idle = later(tick, FILE_EVERY); };
  const setRun = () => {
    const on = !reducedMotion && visible && !document.hidden;
    root.classList.toggle('is-paused', !on);
    if (on && !idle) idle = later(tick, 2600);
    if (!on && idle) { clearTimeout(idle); timers.delete(idle); idle = null; }
    running = on;
  };
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver((es) => { visible = es.some((e) => e.isIntersecting); setRun(); }, { threshold: 0.05 });
    io.observe(el); offs.push(() => io.disconnect());
  }
  const vis = () => setRun();
  document.addEventListener('visibilitychange', vis);
  offs.push(() => document.removeEventListener('visibilitychange', vis));
  setRun();

  // ---------- tilt toward the cursor (mouse only), eased with one rAF loop that sleeps when settled
  if (!reducedMotion && hero && matchMedia('(hover: hover) and (pointer: fine)').matches) {
    let tx = 0, ty = 0, cx = 0, cy = 0, raf = 0;
    const loop = () => {
      cx += (tx - cx) * 0.09; cy += (ty - cy) * 0.09;
      tilt.style.transform = `rotateX(${(-cy).toFixed(2)}deg) rotateY(${cx.toFixed(2)}deg)`;
      raf = (Math.abs(tx - cx) + Math.abs(ty - cy) > 0.02) ? requestAnimationFrame(loop) : 0;
    };
    const kick = () => { if (!raf) raf = requestAnimationFrame(loop); };
    const move = (e) => {
      if (e.pointerType && e.pointerType !== 'mouse') return;
      const r = hero.getBoundingClientRect();
      tx = Math.max(-1, Math.min(1, ((e.clientX - r.left) / r.width - 0.5) * 2)) * 9;
      ty = Math.max(-1, Math.min(1, ((e.clientY - r.top) / r.height - 0.5) * 2)) * 7;
      kick();
    };
    const leave = () => { tx = 0; ty = 0; kick(); };
    hero.addEventListener('pointermove', move);
    hero.addEventListener('pointerleave', leave);
    offs.push(() => { hero.removeEventListener('pointermove', move); hero.removeEventListener('pointerleave', leave); cancelAnimationFrame(raf); });
  }

  // the hand photo: loaded off-screen first, swapped in only when it exists (until then a clear placeholder)
  const probe = new Image();
  probe.onload = () => { if (probe.naturalWidth > 8) { handEl.src = probe.src; handEl.classList.add('is-on'); } };
  probe.src = HAND_SRC;

  root.classList.add('is-ready');
  return () => {
    offs.forEach((f) => { try { f(); } catch { /* already gone */ } });
    timers.forEach(clearTimeout); timers.clear();
    el.replaceChildren();
  };
}
