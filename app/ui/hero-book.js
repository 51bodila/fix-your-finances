// Hero art "book": the person's "My Finances" Doc as a printed page. Their AI receives a line in a small
// chat pill and writes the record onto the page letter by letter; the page scrolls and the total rolls.
//   mountHeroArt(el, { book, toast, reducedMotion }) -> cleanup()
const MINUS = '−';
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ease = (t) => 1 - Math.pow(1 - t, 3);

function ensureStyles() {
  const href = '/app/ui/hero-book.css';
  let link = document.querySelector(`link[href="${href}"]`);
  if (link?.sheet) return Promise.resolve();
  if (!link) { link = Object.assign(document.createElement('link'), { rel: 'stylesheet', href }); document.head.append(link); }
  return new Promise((r) => { link.addEventListener('load', r, { once: true }); link.addEventListener('error', r, { once: true }); setTimeout(r, 1500); });
}

const digitsOf = (cur) => { try { return new Intl.NumberFormat('en-US', { style: 'currency', currency: cur }).resolvedOptions().maximumFractionDigits; } catch { return 2; } };
function fmt(minor, cur, { sign = false, plain = false } = {}) {
  const d = digitsOf(cur), v = Math.abs(minor) / 10 ** d;
  const pre = minor < 0 ? MINUS : sign && minor > 0 ? '+' : '';
  try {
    if (plain) return pre + new Intl.NumberFormat('en-US', { minimumFractionDigits: 0, maximumFractionDigits: d }).format(v);
    return pre + new Intl.NumberFormat('en-US', { style: 'currency', currency: cur, currencyDisplay: 'narrowSymbol', minimumFractionDigits: d, maximumFractionDigits: d }).format(v);
  } catch { return `${pre}${v.toFixed(d)} ${cur}`; }
}
const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : 'Entry');
const dateLabel = (d) => new Date(`${d}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
const monthLabel = (ym, long) => new Date(`${ym}-01T12:00:00`).toLocaleDateString('en-US', long ? { month: 'long' } : { month: 'long', year: 'numeric' });

const SPARK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2c.6 5.4 4.6 9.4 10 10-5.4.6-9.4 4.6-10 10-.6-5.4-4.6-9.4-10-10 5.4-.6 9.4-4.6 10-10z"/></svg>';
const DOC = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h8l5 5v13H6z"/><path d="M14 3v5h5M9 13h7M9 17h7"/></svg>';

export async function mountHeroArt(el, { book, reducedMotion = false } = {}) {
  await ensureStyles();
  const motion = !reducedMotion;
  const st = () => book.state();
  const sum = () => book.summary();
  const cur = () => sum().currency || st().profile?.currency || 'USD';

  el.innerHTML = `<div class="bk">
    <div class="bk-chat is-off" data-bk-chat><span class="bk-who">${SPARK}</span><span class="bk-msg" data-bk-msg></span><svg class="bk-ok" viewBox="0 0 16 16"><path d="M3 8.5 6.5 12 13 4.5"/></svg></div>
    <div class="bk-stage"><div class="bk-sheet-back"></div>
      <div class="bk-sheet">
        <div class="bk-head">${DOC}<span class="bk-title">My Finances</span><span class="bk-month" data-bk-month></span></div>
        <div class="bk-win" data-bk-win><ul class="bk-list" data-bk-list></ul></div>
        <div class="bk-foot"><span class="bk-flab" data-bk-flab></span><span class="bk-sum"><span data-bk-sum></span><span class="bk-delta" data-bk-delta></span></span></div>
      </div></div></div>`;
  const $ = (s) => el.querySelector(s);
  const chat = $('[data-bk-chat]'), msgEl = $('[data-bk-msg]'), win = $('[data-bk-win]'), list = $('[data-bk-list]');
  const sumEl = $('[data-bk-sum]'), deltaEl = $('[data-bk-delta]');

  let alive = true, onScreen = true, wakeFn = null, gateRes = null;
  let pool = [], shown = 0, base = 0, loopIdx = 0, rowH = 40;
  const known = new Set(), pending = [];
  const pen = Object.assign(document.createElement('i'), { className: 'bk-pen' });

  const paused = () => !alive || !onScreen || document.hidden;
  const gate = () => (paused() && alive ? new Promise((r) => { gateRes = r; }) : Promise.resolve());
  const release = () => { if (!paused() && gateRes) { const r = gateRes; gateRes = null; r(); } };
  const sleep = (ms) => new Promise((r) => { const t = setTimeout(done, ms); function done() { clearTimeout(t); wakeFn = null; r(); } wakeFn = done; });

  const expenses = () => {
    const s = sum();
    return (st().ops || []).filter((o) => o.amount < 0 && String(o.date).slice(0, 7) === s.month).slice(-8);
  };
  const catName = (o) => { const c = st().categories?.[o.cat]; return o.catName || c?.name || o.cat || ''; };

  function makeRow(o, fresh) {
    const li = document.createElement('li');
    li.className = 'bk-row' + (fresh ? ' is-fresh' : '');
    li.dataset.id = o.id || '';
    li.innerHTML = `<span class="bk-d"></span><span class="bk-w"><b class="bk-desc"></b><i class="bk-cat"></i></span><span class="bk-amt${o.amount > 0 ? ' is-in' : ''}"></span>`;
    return li;
  }
  const fill = (li, o) => {
    li.querySelector('.bk-d').textContent = dateLabel(o.date);
    li.querySelector('.bk-desc').textContent = cap(o.desc);
    li.querySelector('.bk-cat').textContent = catName(o);
    li.querySelector('.bk-amt').textContent = fmt(o.amount, o.currency || cur(), { sign: true });
  };

  async function typeInto(node, text, ms) {
    const t = document.createTextNode('');
    node.replaceChildren(t); node.append(pen);
    for (let i = 1; i <= text.length; i++) {
      await gate(); if (!alive) return;
      t.data = text.slice(0, i);
      await sleep(ms + Math.random() * ms * 0.5);
    }
  }

  function setTotal(v) { sumEl.textContent = fmt(v, cur()); }
  let rollRaf = 0;
  function rollTo(target, ms = 800) {
    cancelAnimationFrame(rollRaf);
    const from = shown, t0 = performance.now();
    shown = target;
    if (!motion || from === target) { setTotal(target); return; }
    const tick = (now) => {
      const p = Math.min(1, (now - t0) / ms);
      setTotal(Math.round(from + (target - from) * ease(p)));
      if (p < 1) rollRaf = requestAnimationFrame(tick);
    };
    rollRaf = requestAnimationFrame(tick);
  }
  function showDelta(minor) {
    deltaEl.textContent = fmt(-Math.abs(minor), cur(), { sign: false }).replace(MINUS, '+');
    deltaEl.classList.remove('is-on'); void deltaEl.offsetWidth; deltaEl.classList.add('is-on');
  }

  function showChat(text, on) { msgEl.textContent = text; chat.classList.toggle('is-off', !on); if (!on) chat.classList.remove('is-done'); }
  const chatText = (o) => `${String(o.desc || 'entry').toLowerCase()} ${fmt(Math.abs(o.amount), o.currency || cur(), { plain: true })}`;

  async function writeEntry(o, { total } = {}) {
    // 1. the message lands in the chat pill
    const text = o.said || chatText(o);
    chat.classList.remove('is-done'); msgEl.textContent = ''; chat.classList.remove('is-off');
    await typeInto(msgEl, text, 38); pen.remove();
    if (!alive) return;
    await sleep(380); await gate();
    chat.classList.add('is-done');
    await sleep(420); await gate();
    // 2. a fresh line slides in at the foot of the page and is written by hand
    const li = makeRow(o, true);
    list.append(li);
    while (list.children.length > 14) list.firstElementChild.remove();
    li.querySelector('.bk-d').textContent = dateLabel(o.date);
    slide();
    await sleep(300);
    await typeInto(li.querySelector('.bk-desc'), cap(o.desc), 42); await gate(); if (!alive) return;
    await typeInto(li.querySelector('.bk-cat'), catName(o), 22); await gate(); if (!alive) return;
    await typeInto(li.querySelector('.bk-amt'), fmt(o.amount, o.currency || cur(), { sign: true }), 55);
    pen.remove();
    li.classList.remove('is-fresh');
    // 3. the total rolls to the new value
    const next = total ?? shown + Math.abs(o.amount);
    showDelta(o.amount);
    rollTo(next);
    await sleep(500);
    showChat(msgEl.textContent, false);
  }

  function slide() {
    // the newest row sits at the bottom of the window; the list is anchored there, so it only needs to rise into place
    list.style.transition = 'none'; list.style.transform = `translateY(${rowH}px)`; void list.offsetWidth;
    list.style.transition = ''; list.style.transform = 'translateY(0)';
  }

  function paintStatic(o2 = pool) {
    list.replaceChildren();
    o2.forEach((o) => { const li = makeRow(o, false); fill(li, o); list.append(li); });
  }

  function load() {
    const s = sum();
    $('[data-bk-month]').textContent = monthLabel(s.month);
    $('[data-bk-flab]').textContent = `Spent in ${monthLabel(s.month, true)}`;
    pool = expenses();
    pool.forEach((o) => known.add(o.id));
    (st().ops || []).forEach((o) => known.add(o.id));
    const sumPool = pool.reduce((a, o) => a + Math.abs(o.amount), 0);
    base = Math.max(0, s.spent - sumPool);
    return s;
  }

  const measure = () => { const r = list.firstElementChild; if (r) rowH = r.getBoundingClientRect().height || rowH; };

  let s0 = load();
  const startN = Math.min(3, Math.max(0, pool.length - 1));
  const frame = (n) => pool.slice(0, n);
  if (!motion) {
    paintStatic(pool.slice(-4));
    shown = s0.spent; setTotal(shown);
    const last = pool[pool.length - 1];
    if (last) { msgEl.textContent = chatText(last); chat.classList.remove('is-off'); chat.classList.add('is-done'); }
    const off = book.on('change', () => {
      s0 = load(); paintStatic(pool.slice(-4)); shown = s0.spent; setTotal(shown);
      const l = pool[pool.length - 1]; if (l) msgEl.textContent = chatText(l);
    });
    return () => { alive = false; off(); el.replaceChildren(); };
  }

  paintStatic(frame(startN));
  measure();
  shown = base + pool.slice(0, startN).reduce((a, o) => a + Math.abs(o.amount), 0);
  setTotal(shown);
  loopIdx = startN;

  const io = 'IntersectionObserver' in window ? new IntersectionObserver((es) => { onScreen = es.some((e) => e.isIntersecting); release(); }) : null;
  io?.observe(el);
  const onVis = () => release();
  document.addEventListener('visibilitychange', onVis);

  const off = book.on('change', () => {
    const ops = st().ops || [];
    const now = new Set(ops.map((o) => o.id));
    const fresh = ops.filter((o) => o.id && !known.has(o.id));
    fresh.forEach((o) => known.add(o.id));
    // an undo: drop its row and re-sync the total
    [...list.children].forEach((li) => { if (li.dataset.id && !now.has(li.dataset.id)) { li.classList.add('is-out'); setTimeout(() => li.remove(), 280); } });
    const s = sum();
    if (fresh.length) {
      fresh.forEach((o) => { if (o.amount < 0) pending.push(o); });
      wakeFn?.();
    } else if (list.children.length) {
      pool = expenses(); loopIdx = pool.length;
      base = Math.max(0, s.spent - pool.reduce((a, x) => a + Math.abs(x.amount), 0));
      rollTo(s.spent);
    }
  });

  (async function run() {
    await sleep(900);
    while (alive) {
      await gate(); if (!alive) break;
      if (pending.length) {
        const o = pending.shift();
        const s = sum();
        o.said = chatText(o);
        await writeEntry(o, { total: s.spent });
        // the book changed: re-base the loop on the new month so its running total stays honest
        pool = expenses(); loopIdx = pool.length;
        base = Math.max(0, s.spent - pool.reduce((a, x) => a + Math.abs(x.amount), 0));
        await sleep(2200);
        continue;
      }
      if (!pool.length) { await sleep(1500); continue; }
      if (loopIdx >= pool.length) {
        // end of the page: it turns over and starts again from the first lines
        await sleep(1800); await gate();
        list.classList.add('is-flip'); await sleep(300);
        paintStatic(frame(startN)); list.classList.remove('is-flip');
        shown = base + pool.slice(0, startN).reduce((a, o) => a + Math.abs(o.amount), 0);
        rollTo(shown, 500);
        loopIdx = startN; await sleep(1400); continue;
      }
      const o = pool[loopIdx++];
      await writeEntry(o);
      await sleep(2400);
    }
  })();

  const ro = 'ResizeObserver' in window ? new ResizeObserver(measure) : null;
  ro?.observe(win);

  return () => {
    alive = false; io?.disconnect(); ro?.disconnect(); off(); cancelAnimationFrame(rollRaf);
    document.removeEventListener('visibilitychange', onVis);
    wakeFn?.(); gateRes?.(); el.replaceChildren();
  };
}
