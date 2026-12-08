// Hero art "pulse": the month as living data art.
// One canvas. Each day is a column of halftone dots, as tall as that day's real spending. Today glows, future days are
// faint rings, the part of a day above the daily pace turns warm. The big "Left" figure sits above the field.
// On load the columns rise day by day; the field breathes; the cursor swells nearby dots; a real new entry drops a dot
// into today's column and the figure rolls to the new value.

const CSS = '/app/ui/hero-pulse.css';
const WARM = [236, 107, 45];
const STOPS = [[47, 160, 112], [110, 205, 120], [190, 240, 100]]; // green -> light green -> fresh lime
const TODAY = [244, 255, 208];
const DOT_GAP = 10;      // row pitch, px
const MAX_ROWS = 18;     // hard cap on rows per column
const STAGGER = 42;      // ms between days on load
const RISE = 16;         // ms between dots inside a column

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const ease = (t) => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
const pop = (t) => { t = clamp(t, 0, 1); const c = 1.9; return t === 0 ? 0 : 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); };
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const ramp = (t) => (t < 0.5 ? mix(STOPS[0], STOPS[1], t * 2) : mix(STOPS[1], STOPS[2], (t - 0.5) * 2));
const rgba = (c, a) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;

function ensureStyles() {
  let link = document.querySelector(`link[href="${CSS}"]`);
  if (link?.sheet) return Promise.resolve();
  if (!link) { link = Object.assign(document.createElement('link'), { rel: 'stylesheet', href: CSS }); document.head.append(link); }
  return new Promise((r) => { link.addEventListener('load', r, { once: true }); link.addEventListener('error', r, { once: true }); setTimeout(r, 1500); });
}

const decCache = {};
function decimalsOf(cur) {
  if (cur in decCache) return decCache[cur];
  let d = 2;
  try { d = new Intl.NumberFormat('en-US', { style: 'currency', currency: cur }).resolvedOptions().maximumFractionDigits; } catch {}
  return (decCache[cur] = d);
}
function fmtMoney(minor, cur) {
  const v = Math.round(Math.abs(minor) / 10 ** decimalsOf(cur));
  let s;
  try { s = new Intl.NumberFormat('en-US', { style: 'currency', currency: cur, currencyDisplay: 'narrowSymbol', maximumFractionDigits: 0 }).format(v); }
  catch { s = `${v.toLocaleString('en-US')} ${cur}`; }
  return (minor < 0 ? '−' : '') + s;
}
const daysIn = (month) => { const [y, m] = month.split('-').map(Number); return new Date(y, m, 0).getDate(); };
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export async function mountHeroArt(el, { book, toast, reducedMotion = false } = {}) {
  await ensureStyles();
  const hero = el.closest('.hero') || el.parentElement;
  const cs = getComputedStyle(el);
  const FONT = (getComputedStyle(document.documentElement).getPropertyValue('--font') || cs.fontFamily || 'serif').trim();

  el.innerHTML = `<canvas class="pulse__canvas"></canvas>
    <div class="pulse__fig"><p class="pulse__cap"></p><p class="pulse__num num"></p></div>`;
  const canvas = el.querySelector('canvas');
  const capEl = el.querySelector('.pulse__cap');
  const numEl = el.querySelector('.pulse__num');
  const ctx = canvas.getContext('2d');
  const bg = document.createElement('canvas');
  const bgx = bg.getContext('2d');

  // ---- data ----
  let cur = 'USD', days = 30, todayIdx = -1, monthLabel = '';
  let target = [], shown = [];     // minor units per day: where it should be / where it is drawn
  let maxT = 1, maxS = 1, pace = null;
  let leftT = 0, leftS = 0;
  let tweens = [];                 // { t0, dur, fn(p) }
  let drop = null, ripple = null;

  function read() {
    const s = book.summary();
    cur = s.currency || 'USD';
    days = daysIn(s.month);
    const d = s.daily || [];
    const next = new Array(days).fill(null);
    d.forEach((x, i) => { const idx = Number(x.date.slice(8, 10)) - 1; if (idx >= 0 && idx < days) next[idx] = x.spent || 0; });
    todayIdx = s.isCurrent && s.today ? Number(s.today.date.slice(8, 10)) - 1 : -1;
    const budget = s.left + s.spent;
    pace = budget > 0 ? budget / days : null;
    monthLabel = `${MONTHS[Number(s.month.slice(5, 7)) - 1]} ${s.month.slice(0, 4)}`;
    return { s, next };
  }

  let first = read();
  target = first.next.slice();
  // One huge day (rent) must not flatten the other thirty: the scale is set by the daily pace, taller days are clipped.
  const peak = (arr) => {
    if (pace) return pace * 2.2;
    const v = arr.filter((x) => x).sort((a, b) => a - b);
    return Math.max(1, (v[Math.floor(v.length * 0.8)] || 1) * 1.5);
  };
  maxT = maxS = peak(target);
  leftT = first.s.left;
  leftS = reducedMotion ? leftT : 0;
  shown = target.slice();

  // ---- geometry (read once per resize, never inside the frame) ----
  let W = 0, H = 0, dpr = 1, padX = 20, fieldTop = 0, base = 0, R = 8, colP = 10, dia = 6, figTop = 84, figFs = 64;
  function layout() {
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) return false;
    W = r.width; H = r.height;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    padX = parseFloat(getComputedStyle(hero).paddingLeft) || 20;
    const hr = hero.getBoundingClientRect();
    const top = hero.querySelector('.hero__top')?.getBoundingClientRect();
    const strip = hero.querySelector('.hero__strip')?.getBoundingClientRect();
    const yTop = (top ? top.bottom - hr.top : 80) + 14;
    const yBot = (strip ? strip.top - hr.top : H - 120) - 14;
    const mid = Math.max(120, yBot - yTop);
    figFs = clamp(Math.min(W * 0.17, mid * 0.31), 44, 92);
    figTop = yTop;
    const figH = 12 + 6 + figFs;
    base = yBot - 16;
    fieldTop = yTop + figH + 14;
    R = clamp(Math.floor((base - fieldTop) / DOT_GAP), 5, MAX_ROWS);
    colP = (W - padX * 2) / days;
    dia = Math.min(colP * 0.72, DOT_GAP * 0.8);
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    el.style.setProperty('--pulse-top', figTop + 'px');
    el.style.setProperty('--pulse-fs', figFs.toFixed(1) + 'px');
    el.style.setProperty('--pulse-x', padX + 'px');
    paintBg();
    return true;
  }

  // Static halftone screen (the reference's feel): a lime glow top right, drawn once into an offscreen canvas.
  function paintBg() {
    bg.width = Math.round(W * dpr); bg.height = Math.round(H * dpr);
    bgx.setTransform(dpr, 0, 0, dpr, 0, 0);
    bgx.clearRect(0, 0, W, H);
    // the ground of the picture: deep green with a lime light from the top right and a shade at the bottom (part of the art)
    const g1 = bgx.createLinearGradient(0, 0, W * 0.35, H);
    g1.addColorStop(0, '#0a6e4d'); g1.addColorStop(0.6, '#06412f'); g1.addColorStop(1, '#04281e');
    bgx.fillStyle = g1; bgx.fillRect(0, 0, W, H);
    const g2 = bgx.createRadialGradient(W, 0, 0, W, 0, Math.max(W, H) * 0.9);
    g2.addColorStop(0, 'rgba(168,226,92,0.34)'); g2.addColorStop(0.62, 'rgba(168,226,92,0)');
    bgx.fillStyle = g2; bgx.fillRect(0, 0, W, H);
    const pitch = W < 500 ? 7 : 8;
    const cx = W * 1.0, cy = -H * 0.02, rad = Math.max(W * 0.95, H * 0.9);
    bgx.fillStyle = 'rgba(196, 238, 104, 0.5)';
    bgx.beginPath();
    for (let row = 0, y = 0; y < H + pitch; row++, y += pitch * 0.866) {
      for (let x = (row % 2) * pitch * 0.5; x < W + pitch; x += pitch) {
        const d = Math.hypot(x - cx, y - cy) / rad;
        // the screen fades out before it reaches the figure, so the number stays clean
        let v = Math.pow(clamp(1 - d, 0, 1), 1.5);
        v *= clamp((x / W - 0.18) / 0.5, 0, 1);
        const r = pitch * 0.46 * v;
        if (r < 0.3) continue;
        bgx.moveTo(x + r, y); bgx.arc(x, y, r, 0, 6.2832);
      }
    }
    bgx.fill();
  }

  // ---- frame ----
  let t0 = 0, started = false, visible = false, tabOn = !document.hidden, raf = 0, last = 0, frameN = 0;
  let px = -999, py = -999, pTarget = 0, pAmt = 0;
  let introEnd = 0;

  const colX = (i) => padX + (i + 0.5) * colP;
  const rowsOf = (v) => (v == null ? 0 : Math.min(R, (v / maxS) * R));

  function draw(now) {
    const t = now - t0;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.drawImage(bg, 0, 0, W, H);
    const breathe = reducedMotion ? 0 : 1;
    const sec = now / 1000;

    // daily pace guide: a row of tiny dots
    let paceY = null;
    if (pace) {
      const pr = (pace / maxS) * R;
      if (pr > 0 && pr < R + 1) {
        paceY = base - pr * DOT_GAP;
        ctx.fillStyle = 'rgba(236, 250, 200, 0.34)';
        ctx.beginPath();
        for (let i = 0; i < days; i++) { const x = colX(i); ctx.moveTo(x + 1.1, paceY); ctx.arc(x, paceY, 1.1, 0, 6.2832); }
        ctx.fill();
      }
    }

    // today's halo
    if (todayIdx >= 0 && started) {
      const x = colX(todayIdx), hgt = Math.max(rowsOf(shown[todayIdx]) * DOT_GAP, DOT_GAP * 2);
      const a = 0.2 + 0.07 * Math.sin(sec * 2.2) * breathe;
      const g = ctx.createRadialGradient(x, base - hgt * 0.55, 0, x, base - hgt * 0.55, Math.max(hgt, 46) * 1.1 + colP * 2);
      g.addColorStop(0, `rgba(226,255,150,${a})`); g.addColorStop(1, 'rgba(226,255,150,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - 90, base - hgt - 90, 180, hgt + 130);
    }

    const pointerOn = pAmt > 0.01;
    const swellR = 78;
    for (let i = 0; i < days; i++) {
      const x = colX(i);
      const v = shown[i];
      const isToday = i === todayIdx;
      const future = v == null;

      if (future) {
        // faint dot outlines
        ctx.lineWidth = 1;
        for (let k = 0; k < 2; k++) {
          const y = base - (k + 0.5) * DOT_GAP;
          let rr = dia * 0.5 * (k ? 0.82 : 1);
          if (breathe) rr *= 1 + 0.05 * Math.sin(sec * 1.1 + i * 0.4 + k);
          if (pointerOn) { const d = Math.hypot(x - px, y - py); if (d < swellR) rr *= 1 + 0.5 * pAmt * Math.pow(1 - d / swellR, 2); }
          ctx.strokeStyle = `rgba(226,250,180,${k ? 0.12 : 0.24})`;
          ctx.beginPath(); ctx.arc(x, y, rr, 0, 6.2832); ctx.stroke();
        }
        continue;
      }

      const colT = t - i * STAGGER;      // column local time
      const rowsF = rowsOf(v);
      const paceRow = pace ? (pace / maxS) * R : Infinity;
      const over = v > (pace || Infinity);
      const n = Math.min(MAX_ROWS + 2, Math.ceil(rowsF - 0.001));
      for (let k = 0; k < n; k++) {
        let s = clamp(rowsF - k, 0, 1);
        if (s <= 0) continue;
        if (!started || !reducedMotion) {
          const dt = colT - k * RISE;
          s *= started ? pop(dt / 380) : 0;
        }
        if (s <= 0.02) continue;
        const y = base - (k + 0.5) * DOT_GAP;
        let rr = dia * 0.5 * s;
        if (breathe) rr *= 1 + 0.06 * Math.sin(sec * 1.3 + i * 0.36 + k * 0.22);
        if (isToday) rr *= 1.1;
        if (pointerOn) { const d = Math.hypot(x - px, y - py); if (d < swellR) rr *= 1 + 0.65 * pAmt * Math.pow(1 - d / swellR, 2); }
        let c, a = 0.96;
        if (isToday) c = TODAY;
        else if (over && k >= paceRow - 0.01) { c = WARM; a = 0.98; }
        else { c = ramp(k / Math.max(1, R - 1)); a = 0.9; }
        ctx.fillStyle = rgba(c, a);
        ctx.beginPath(); ctx.arc(x, y, Math.max(0.1, rr), 0, 6.2832); ctx.fill();
      }
      if (isToday && n === 0 && started) {
        ctx.fillStyle = rgba(TODAY, 0.7);
        ctx.beginPath(); ctx.arc(x, base - 0.5 * DOT_GAP, dia * 0.4, 0, 6.2832); ctx.fill();
      }
    }

    // today pulse ring (a slow expanding ring from the top of today's column)
    if (todayIdx >= 0 && started && !reducedMotion && t > introEnd) {
      const p = ((sec * 0.42) % 1), x = colX(todayIdx);
      const y = base - Math.max(rowsOf(shown[todayIdx]), 0.6) * DOT_GAP + DOT_GAP * 0.5;
      ctx.strokeStyle = `rgba(236,255,170,${0.5 * (1 - p)})`; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.arc(x, y, dia * 0.5 + p * 26, 0, 6.2832); ctx.stroke();
    }

    // falling dot for a real new entry
    if (drop) {
      const p = (now - drop.t0) / drop.dur;
      if (p >= 0 && p <= 1) {
        const y = drop.y0 + (drop.y1 - drop.y0) * (p * p);
        ctx.fillStyle = rgba(TODAY, 1);
        ctx.shadowColor = 'rgba(226,255,150,0.9)'; ctx.shadowBlur = 10;
        ctx.beginPath(); ctx.arc(drop.x, y, dia * 0.55, 0, 6.2832); ctx.fill();
        ctx.shadowBlur = 0;
      }
    }
    if (ripple) {
      const p = (now - ripple.t0) / 700;
      if (p > 1) ripple = null;
      else {
        ctx.strokeStyle = `rgba(236,255,170,${0.7 * (1 - p)})`; ctx.lineWidth = 1.4;
        ctx.beginPath(); ctx.arc(ripple.x, ripple.y, dia * 0.5 + ease(p) * 34, 0, 6.2832); ctx.stroke();
      }
    }

    // editorial micro type
    ctx.font = `500 9.5px ${FONT}`;
    ctx.textBaseline = 'alphabetic';
    if ('letterSpacing' in ctx) ctx.letterSpacing = '1.2px';
    const ly = base + 14;
    ctx.fillStyle = 'rgba(232,250,205,0.62)';
    ctx.textAlign = 'left'; ctx.fillText('01', padX, ly);
    ctx.textAlign = 'right'; ctx.fillText(String(days), W - padX, ly);
    if (todayIdx >= 0 && todayIdx > 2 && todayIdx < days - 3) {
      ctx.fillStyle = rgba(TODAY, 0.95);
      ctx.textAlign = 'center'; ctx.fillText(String(todayIdx + 1).padStart(2, '0') + ' TODAY', clamp(colX(todayIdx), padX + 30, W - padX - 30), ly);
    }
    if (pace && paceY != null && base - fieldTop > 60) {
      ctx.fillStyle = 'rgba(232,250,205,0.6)';
      ctx.textAlign = 'right';
      ctx.fillText(`PACE ${fmtMoney(pace, cur)}/DAY`, W - padX, Math.max(fieldTop - 4, paceY - 7));
    }
    if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
  }

  function setFig() {
    numEl.textContent = fmtMoney(leftS, cur);
    numEl.classList.toggle('is-neg', leftT < 0);
  }
  function setCap() {
    capEl.textContent = `Left to spend · ${monthLabel}`;
  }

  function step(now) {
    raf = 0;
    if (!visible || !tabOn) return;
    if (!started) { started = true; t0 = now; introEnd = days * STAGGER + R * RISE + 400; if (!reducedMotion) startIntro(now); }
    // tweens
    let busy = false;
    if (tweens.length) {
      tweens = tweens.filter((tw) => {
        const p = (now - tw.t0) / tw.dur;
        if (p < 0) { busy = true; return true; }
        tw.fn(Math.min(1, p));
        if (p < 1) { busy = true; return true; }
        return false;
      });
    }
    maxS += (maxT - maxS) * 0.14; if (Math.abs(maxT - maxS) < maxT * 0.001) maxS = maxT;
    pAmt += (pTarget - pAmt) * 0.16;
    const idle = !busy && !drop && !ripple && (now - t0 > introEnd) && Math.abs(pTarget - pAmt) < 0.01 && px < -900;
    frameN++;
    if (!reducedMotion || busy) {
      if (!(idle && frameN % 2)) draw(now);   // idle breathing runs at half rate
    }
    if (drop && now - drop.t0 > drop.dur + 50) drop = null;
    if (!reducedMotion || busy || drop || ripple) raf = requestAnimationFrame(step);
  }

  function startIntro(now) {
    const li = { from: 0, to: leftT };
    tweens.push({ t0: now + 300, dur: 1100, fn: (p) => { leftS = li.to * ease(p); setFig(); } });
  }

  function kick() { if (!raf && visible && tabOn) raf = requestAnimationFrame(step); }

  // ---- changes (a real new entry) ----
  const off = book.on?.('change', () => {
    const { s, next } = read();
    const nowT = performance.now();
    setCap();
    const newMax = peak(next);
    let didDrop = false;
    for (let i = 0; i < days; i++) {
      const a = shown[i], b = next[i];
      if (a === b || (a == null && b == null)) continue;
      if (i === todayIdx && b != null && (a || 0) < b && !reducedMotion && started) {
        // a dot falls into today's column; the column and the figure answer when it lands
        const dur = 520;
        const rows = (b / newMax) * R;
        drop = { x: colX(i), y0: fieldTop - 26, y1: base - Math.min(rows, R + 1) * DOT_GAP + DOT_GAP * 0.5, t0: nowT, dur };
        const from = a || 0;
        tweens.push({ t0: nowT + dur - 30, dur: 520, fn: (p) => { shown[i] = from + (b - from) * pop(p); if (p === 1) shown[i] = b; } });
        ripple = null;
        setTimeout(() => { ripple = { x: colX(i), y: drop ? drop.y1 : base, t0: performance.now() }; kick(); }, dur - 30);
        didDrop = true;
      } else {
        const from = a || 0;
        tweens.push({ t0: nowT, dur: 520, fn: (p) => { shown[i] = b == null ? null : from + (b - from) * ease(p); } });
      }
    }
    target = next;
    maxT = newMax;
    const fromL = leftS, toL = s.left;
    leftT = toL;
    tweens.push({ t0: nowT + (didDrop ? 480 : 0), dur: 900, fn: (p) => { leftS = fromL + (toL - fromL) * ease(p); setFig(); } });
    if (reducedMotion) { shown = next.slice(); maxS = maxT; leftS = toL; setFig(); draw(performance.now()); }
    kick();
  });

  // ---- lifecycle ----
  setCap(); setFig();
  const ro = new ResizeObserver(() => { if (layout()) { if (started) draw(performance.now()); else if (reducedMotion) { /* drawn below */ } } });
  ro.observe(el);
  layout();

  const io = new IntersectionObserver((es) => {
    visible = es.some((e) => e.isIntersecting);
    if (visible) {
      if (reducedMotion && !started) { started = true; t0 = performance.now() - 1e5; introEnd = 0; shown = target.slice(); leftS = leftT; setFig(); draw(performance.now()); }
      else kick();
    } else if (raf) { cancelAnimationFrame(raf); raf = 0; }
  }, { threshold: 0.05 });
  io.observe(el);
  const onVis = () => { tabOn = !document.hidden; if (tabOn) kick(); else if (raf) { cancelAnimationFrame(raf); raf = 0; } };
  document.addEventListener('visibilitychange', onVis);

  // cursor (desktop only)
  const onMove = (e) => {
    if (e.pointerType !== 'mouse' || reducedMotion) return;
    const r = canvas.getBoundingClientRect();
    px = e.clientX - r.left; py = e.clientY - r.top; pTarget = 1; kick();
  };
  const onLeave = () => { pTarget = 0; px = -999; py = -999; kick(); };
  hero.addEventListener('pointermove', onMove);
  hero.addEventListener('pointerleave', onLeave);

  if (document.fonts?.ready) document.fonts.ready.then(() => { if (started) draw(performance.now()); });

  return () => {
    if (raf) cancelAnimationFrame(raf);
    ro.disconnect(); io.disconnect();
    document.removeEventListener('visibilitychange', onVis);
    hero.removeEventListener('pointermove', onMove);
    hero.removeEventListener('pointerleave', onLeave);
    off?.();
    tweens = [];
    el.replaceChildren();
  };
}
