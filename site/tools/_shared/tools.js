// Shared UI for /tools/: the header, the Ctrl+K search sheet, recent + favourites, the Follow card, toasts,
// copy, number fields, the rolling answer figure, scroll reveals and the small SVG charts.
// Everything runs in the browser; the only network request on any tools page is the exchange-rate fetch.

export const CATS = [
  { id: 'taxes', name: 'Taxes', line: 'Know what you owe before the deadline.' },
  { id: 'spending', name: 'Spending', line: 'See where the money quietly goes.' },
  { id: 'saving', name: 'Saving', line: 'Plan the cushion and the goal.' },
  { id: 'debt', name: 'Debt', line: 'Get to zero sooner, for less interest.' },
  { id: 'basics', name: 'Money basics', line: 'Exchange rates and the long view.' },
];

export const TOOLS = [
  { slug: 'crypto-tax', cat: 'taxes', name: 'Crypto tax estimate', job: 'Paste your trades and get the tax for your country.', tag: '6 countries', obj: 'book', icon: 'tax', keys: 'capital gains fifo bitcoin btc eth coin irs hmrc trades exchange binance' },
  { slug: 'salary-after-tax', cat: 'taxes', name: 'Salary after tax', job: 'Your take-home pay in six countries.', tag: 'Take-home pay', obj: 'book', icon: 'salary', keys: 'net pay paycheck income tax national insurance gross brutto netto wage' },
  { slug: 'find-subscriptions', cat: 'spending', name: 'Find your subscriptions', job: 'Drop a bank statement and see every repeating charge.', tag: 'Bank CSV', obj: 'drive', icon: 'repeat', keys: 'recurring bank statement csv cancel streaming membership direct debit' },
  { slug: 'emergency-fund', cat: 'saving', name: 'Emergency fund', job: 'How big a cushion you need and when you will have it.', tag: 'Safety net', obj: 'shield', icon: 'umbrella', keys: 'rainy day cushion buffer savings months of expenses' },
  { slug: 'savings-goal', cat: 'saving', name: 'Savings goal', job: 'What to put away each month to reach a goal on time.', tag: 'Monthly plan', obj: 'jar', icon: 'target', keys: 'goal target save per month house car holiday deposit' },
  { slug: 'debt-payoff', cat: 'debt', name: 'Debt payoff planner', job: 'Avalanche or snowball: which clears your debts sooner.', tag: 'Avalanche vs snowball', obj: 'book', icon: 'debt', keys: 'loan credit card interest apr payoff mortgage' },
  { slug: 'fee-shock', cat: 'basics', name: 'Fee shock', job: 'How much a yearly fund fee takes over the years.', tag: 'Compounding', obj: 'jar', icon: 'fee', keys: 'expense ratio fund fee management ter etf advisor pension' },
  { slug: 'if-nothing-changes', cat: 'basics', name: 'If nothing changes', job: 'Where your savings will be in 1, 3 and 5 years.', tag: '5-year view', obj: 'jar', icon: 'forecast', keys: 'forecast future projection net worth budget income spend' },
  { slug: 'currency-converter', cat: 'basics', name: 'Currency converter', job: 'Today’s ECB rates, kept on your device for offline use.', tag: 'Daily rates', obj: 'drive', icon: 'fx', keys: 'exchange rate fx forex usd eur gbp uah inr convert' },
];

export const RELATED = {
  'crypto-tax': ['fee-shock', 'savings-goal', 'find-subscriptions'],
  'salary-after-tax': ['emergency-fund', 'if-nothing-changes', 'find-subscriptions'],
  'find-subscriptions': ['if-nothing-changes', 'debt-payoff', 'emergency-fund'],
  'emergency-fund': ['savings-goal', 'find-subscriptions', 'debt-payoff'],
  'savings-goal': ['emergency-fund', 'currency-converter', 'salary-after-tax'],
  'debt-payoff': ['find-subscriptions', 'emergency-fund', 'if-nothing-changes'],
  'fee-shock': ['salary-after-tax', 'crypto-tax', 'currency-converter'],
  'if-nothing-changes': ['find-subscriptions', 'emergency-fund', 'salary-after-tax'],
  'currency-converter': ['crypto-tax', 'fee-shock', 'savings-goal'],
};

const P = 'fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"';
export const ICON = {
  tax: `<svg viewBox="0 0 24 24" ${P} aria-hidden="true"><path d="M7 3.5h7l4 4V20a.5.5 0 0 1-.5.5h-10A.5.5 0 0 1 7 20z"/><path d="M14 3.5V8h4"/><path d="m9.5 16.5 5-5"/><circle cx="10" cy="12" r="1"/><circle cx="14" cy="16" r="1"/></svg>`,
  salary: `<svg viewBox="0 0 24 24" ${P} aria-hidden="true"><rect x="3" y="6.5" width="18" height="11" rx="2.5"/><circle cx="12" cy="12" r="2.6"/><path d="M6.5 9.5v.01M17.5 14.5v.01"/></svg>`,
  repeat: `<svg viewBox="0 0 24 24" ${P} aria-hidden="true"><path d="M4.5 11a7 7 0 0 1 12-4.9L19 8.5"/><path d="M19 4v4.5h-4.5"/><path d="M19.5 13a7 7 0 0 1-12 4.9L5 15.5"/><path d="M5 20v-4.5h4.5"/></svg>`,
  umbrella: `<svg viewBox="0 0 24 24" ${P} aria-hidden="true"><path d="M3.5 12a8.5 8.5 0 0 1 17 0z"/><path d="M12 12v6.5a2 2 0 0 1-4 0"/><path d="M12 3.5V2.5"/></svg>`,
  target: `<svg viewBox="0 0 24 24" ${P} aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r=".6"/></svg>`,
  debt: `<svg viewBox="0 0 24 24" ${P} aria-hidden="true"><path d="M4 18.5 9.5 13l3.5 3.5L20 9.5"/><path d="M15 9.5h5v5"/></svg>`,
  crosshair: `<svg viewBox="0 0 24 24" ${P} aria-hidden="true"><circle cx="12" cy="12" r="7.5"/><path d="M12 2.5v4M12 17.5v4M2.5 12h4M17.5 12h4"/></svg>`,
  fee: `<svg viewBox="0 0 24 24" ${P} aria-hidden="true"><path d="M5 19.5 19 5"/><circle cx="7.5" cy="7.5" r="2.5"/><circle cx="16.5" cy="16.5" r="2.5"/></svg>`,
  forecast: `<svg viewBox="0 0 24 24" ${P} aria-hidden="true"><path d="M3.5 19.5h17"/><path d="M5 16l4-4.5 3.5 2.5L19 6.5"/><path d="M15 6.5h4v4"/></svg>`,
  fx: `<svg viewBox="0 0 24 24" ${P} aria-hidden="true"><path d="M4 8.5h14l-3.5-3.5"/><path d="M20 15.5H6l3.5 3.5"/></svg>`,
  search: `<svg viewBox="0 0 24 24" ${P} aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/></svg>`,
  star: `<svg viewBox="0 0 24 24" ${P} aria-hidden="true"><path d="m12 3.8 2.5 5.1 5.6.8-4 3.9.9 5.6-5-2.6-5 2.6.9-5.6-4-3.9 5.6-.8z"/></svg>`,
  arrow: `<svg viewBox="0 0 24 24" ${P} aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>`,
  out: `<svg viewBox="0 0 24 24" ${P} aria-hidden="true"><path d="M7 17 17 7M9 7h8v8"/></svg>`,
  grid: `<svg viewBox="0 0 24 24" ${P} aria-hidden="true"><rect x="3.5" y="3.5" width="7" height="9" rx="2.2"/><rect x="13.5" y="3.5" width="7" height="5" rx="2.2"/><rect x="3.5" y="15.5" width="7" height="5" rx="2.2"/><rect x="13.5" y="11.5" width="7" height="9" rx="2.2"/></svg>`,
  copy: `<svg viewBox="0 0 24 24" ${P} aria-hidden="true"><rect x="8.5" y="8.5" width="11" height="11" rx="2.5"/><path d="M15.5 8.5V6a1.5 1.5 0 0 0-1.5-1.5H6A1.5 1.5 0 0 0 4.5 6v8A1.5 1.5 0 0 0 6 15.5h2.5"/></svg>`,
  check: `<svg viewBox="0 0 24 24" ${P} aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>`,
  close: `<svg viewBox="0 0 24 24" ${P} aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>`,
  plus: `<svg viewBox="0 0 24 24" ${P} aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>`,
  swap: `<svg viewBox="0 0 24 24" ${P} aria-hidden="true"><path d="M7 4v16M3.5 7.5 7 4l3.5 3.5"/><path d="M17 20V4M13.5 16.5 17 20l3.5-3.5"/></svg>`,
  file: `<svg viewBox="0 0 24 24" ${P} aria-hidden="true"><path d="M12 15V4.5M7.5 9 12 4.5 16.5 9"/><path d="M4.5 14.5v3a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-3"/></svg>`,
  github: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8z"/></svg>', // GitHub's mark (Octicons, MIT)
  x: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M17.8 3h3.1l-6.8 7.7L22 21h-6.2l-4.9-6.3L5.3 21H2.2l7.2-8.3L1.8 3h6.4l4.4 5.8zm-1.1 16.2h1.7L7.4 4.7H5.6z"/></svg>',
};

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
export const tool = (slug) => TOOLS.find((t) => t.slug === slug);
export const objSrc = (name, big) => `/app/assets/obj-${name}${big ? '' : '-320'}.webp`;

/* ------------------------------------------------------------------ device-only storage */
const KEY = { recent: 'fyf:tools:recent', fav: 'fyf:tools:fav', cur: 'fyf:tools:currency' };
function read(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } }
function write(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} }
export const store = { read, write };
export const recent = () => read(KEY.recent, []).filter((s) => tool(s));
export const favs = () => read(KEY.fav, []).filter((s) => tool(s));
export function isFav(slug) { return favs().includes(slug); }
export function toggleFav(slug) {
  const f = favs();
  const on = !f.includes(slug);
  write(KEY.fav, on ? [slug, ...f] : f.filter((s) => s !== slug));
  window.dispatchEvent(new CustomEvent('fyf:favs'));
  return on;
}
function markRecent(slug) { write(KEY.recent, [slug, ...recent().filter((s) => s !== slug)].slice(0, 5)); }

const CURRENCIES = ['USD', 'EUR', 'GBP', 'UAH', 'INR', 'CAD', 'AUD', 'PLN', 'CHF', 'SEK', 'JPY', 'BRL', 'MXN', 'TRY'];
export function preferredCurrency() {
  const saved = read(KEY.cur, null);
  if (saved && CURRENCIES.includes(saved)) return saved;
  const lang = (navigator.language || 'en-US').toLowerCase();
  if (/^uk|-ua$/.test(lang)) return 'UAH';
  if (/-gb$/.test(lang)) return 'GBP';
  if (/-in$|^hi/.test(lang)) return 'INR';
  if (/^(de|fr|es|it|nl|pt-pt|fi|el|bg|sk|sl|et|lv|lt|hr)|-(de|fr|es|it|nl|at|be|ie|fi|gr|bg)$/.test(lang)) return 'EUR';
  return 'USD';
}
/** wire a <select data-currency> to the shared currency preference */
export function currencySelect(sel, onChange) {
  sel.innerHTML = CURRENCIES.map((c) => `<option value="${c}">${c}</option>`).join('');
  sel.value = preferredCurrency();
  sel.addEventListener('change', () => { write(KEY.cur, sel.value); onChange(sel.value); });
  return sel.value;
}

/* ------------------------------------------------------------------ toast */
let toastBox;
export function toast(text, tone = 'ok') {
  if (!toastBox) { toastBox = document.createElement('div'); toastBox.className = 'toasts'; toastBox.setAttribute('aria-live', 'polite'); document.body.append(toastBox); }
  const t = document.createElement('div');
  t.className = 'toast glass'; t.dataset.tone = tone; t.dataset.state = 'enter';
  t.innerHTML = `<span class="toast__dot" aria-hidden="true"></span><span class="toast__text">${esc(text)}</span>`;
  toastBox.append(t);
  requestAnimationFrame(() => requestAnimationFrame(() => (t.dataset.state = '')));
  setTimeout(() => { t.dataset.state = 'exit'; setTimeout(() => t.remove(), 240); }, 2600);
}

export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; }
  catch {
    const ta = document.createElement('textarea'); ta.value = text; ta.setAttribute('readonly', ''); ta.style.cssText = 'position:fixed;opacity:0';
    document.body.append(ta); ta.select();
    let ok = false; try { ok = document.execCommand('copy'); } catch {}
    ta.remove(); return ok;
  }
}
/** a button that copies getText() and says so in place for a moment */
export function copyButton(btn, getText) {
  const label = btn.querySelector('span');
  const idle = label ? label.textContent : '';
  btn.addEventListener('click', async () => {
    const ok = await copyText(getText());
    if (label) label.textContent = ok ? 'Copied' : 'Could not copy';
    btn.dataset.done = ok ? 'true' : 'false';
    toast(ok ? 'Result copied. Paste it anywhere.' : 'Your browser blocked the clipboard. Select the text and copy it.', ok ? 'ok' : 'error');
    setTimeout(() => { if (label) label.textContent = idle; delete btn.dataset.done; }, 1800);
  });
}

/* ------------------------------------------------------------------ number fields */
/** read a field's value as a number (accepts 1,200 / 1 200,50 / 90k); NaN when empty or junk */
export function num(el, parse) { return parse(el.value); }
/** mark a field invalid with a message under it; pass '' to clear */
export function fieldError(input, msg) {
  const field = input.closest('.field');
  let m = field && field.querySelector('.tl-err');
  if (!msg) { input.removeAttribute('aria-invalid'); if (m) m.remove(); return; }
  input.setAttribute('aria-invalid', 'true');
  if (!m && field) { m = document.createElement('p'); m.className = 'tl-err'; m.id = input.id + '-err'; field.append(m); input.setAttribute('aria-describedby', m.id); }
  if (m) m.textContent = msg;
}
/** keep the inputs of a form across visits (this device only) */
export function persist(slug, root) {
  const k = 'fyf:tools:in:' + slug;
  const saved = read(k, null);
  const els = [...root.querySelectorAll('[data-k]')];
  if (saved) for (const el of els) if (saved[el.dataset.k] != null) { if (el.type === 'checkbox') el.checked = !!saved[el.dataset.k]; else el.value = saved[el.dataset.k]; }
  const save = () => write(k, Object.fromEntries(els.map((el) => [el.dataset.k, el.type === 'checkbox' ? el.checked : el.value])));
  root.addEventListener('input', save); root.addEventListener('change', save);
  return { clear() { try { localStorage.removeItem(k); } catch {} }, save };
}

/* ------------------------------------------------------------------ the rolling answer */
const ease = (t) => 1 - Math.pow(1 - t, 3);
/** roll el from the figure it shows now to `value`; render(v) returns the HTML for a value */
export function roll(el, value, render) {
  const from = Number.isFinite(el._v) ? el._v : value;
  cancelAnimationFrame(el._raf);
  el._target = value;
  if (reduced() || from === value || !Number.isFinite(value) || !el._v && el._v !== 0) { el._v = value; el.innerHTML = render(value); return; }
  const t0 = performance.now(), dur = 520;
  const step = (now) => {
    const k = Math.min(1, (now - t0) / dur);
    el._v = from + (value - from) * ease(k);
    el.innerHTML = render(k === 1 ? value : el._v);
    if (k < 1) el._raf = requestAnimationFrame(step);
  };
  el._raf = requestAnimationFrame(step);
}
/** "$47,220.44" -> '$47,220<span class="num__minor">.44</span>' */
export function splitMinor(text) {
  const m = /^(.*?)([.,]\d{1,2})(\D*)$/.exec(text);
  return m ? `${esc(m[1])}<span class="tl-minor">${esc(m[2])}</span>${esc(m[3])}` : esc(text);
}

/* ------------------------------------------------------------------ charts (SVG, drawn once, redrawn on resize) */
const NS = 'http://www.w3.org/2000/svg';
function niceMax(v) {
  if (v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v)); const f = v / p;
  return ([1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find((s) => f <= s + 1e-9) || 10) * p;
}
export const compact = (v) => { const a = Math.abs(v); const s = a >= 1e9 ? (a / 1e9).toFixed(1).replace(/\.0$/, '') + 'B' : a >= 1e6 ? (a / 1e6).toFixed(1).replace(/\.0$/, '') + 'M' : a >= 1e4 ? Math.round(a / 1e3) + 'k' : a >= 1e3 ? (a / 1e3).toFixed(1).replace(/\.0$/, '') + 'k' : String(Math.round(a)); return (v < 0 ? '−' : '') + s; };

/**
 * Line chart. series: [{ name, values: number[], tone: 'accent'|'muted'|'warm' }]; x: labels per index.
 * opts: { fmt(v) for the tooltip, yFmt(v) for ticks, xTicks: indexes to label, height }
 */
export function lineChart(host, series, x, opts = {}) {
  const draw = (animate) => {
    const W = Math.max(260, host.clientWidth), H = opts.height || (W < 480 ? 200 : 240);
    const padL = 44, padR = 14, padT = 14, padB = 30;
    const all = series.flatMap((s) => s.values).filter(Number.isFinite);
    const lo = Math.min(0, ...all), hi = niceMax(Math.max(...all, 1));
    const ymin = lo < 0 ? -niceMax(-lo) : 0;
    const n = Math.max(...series.map((s) => s.values.length));
    const X = (i) => padL + (i / Math.max(1, n - 1)) * (W - padL - padR);
    const Y = (v) => padT + (1 - (v - ymin) / (hi - ymin)) * (H - padT - padB);
    const ticks = [ymin, ymin + (hi - ymin) / 2, hi];
    const xt = opts.xTicks || [0, Math.round((n - 1) / 2), n - 1];
    const path = (vals) => vals.map((v, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join('');
    host.innerHTML = `
      <svg class="tl-svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${esc(opts.label || '')}">
        <defs><clipPath id="${host.id}-clip"><rect class="tl-clip" x="0" y="0" width="${W}" height="${H}"/></clipPath></defs>
        ${ticks.map((t) => `<line class="tl-grid" x1="${padL}" x2="${W - padR}" y1="${Y(t)}" y2="${Y(t)}"/><text class="tl-tick" x="${padL - 8}" y="${Y(t) + 4}" text-anchor="end">${esc((opts.yFmt || compact)(t))}</text>`).join('')}
        ${xt.map((i) => `<text class="tl-tick" x="${X(i)}" y="${H - 8}" text-anchor="${i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle'}">${esc(x[i] ?? '')}</text>`).join('')}
        <g clip-path="url(#${host.id}-clip)">
          ${series.map((s) => `<path class="tl-line tl-line--${s.tone}" d="${path(s.values)}"/>`).join('')}
          ${series.map((s) => `<circle class="tl-end tl-end--${s.tone}" cx="${X(s.values.length - 1)}" cy="${Y(s.values[s.values.length - 1])}" r="4.5"/>`).join('')}
        </g>
        <line class="tl-cross" x1="0" x2="0" y1="${padT}" y2="${H - padB}" visibility="hidden"/>
        <rect class="tl-hit" x="${padL}" y="0" width="${W - padL - padR}" height="${H}" fill="transparent"/>
      </svg>
      <div class="tl-tip" hidden></div>`;
    const svg = host.querySelector('svg'), tip = host.querySelector('.tl-tip'), cross = host.querySelector('.tl-cross');
    const move = (e) => {
      const r = svg.getBoundingClientRect();
      const px = ((e.clientX - r.left) / r.width) * W;
      const i = Math.max(0, Math.min(n - 1, Math.round(((px - padL) / (W - padL - padR)) * (n - 1))));
      cross.setAttribute('x1', X(i)); cross.setAttribute('x2', X(i)); cross.setAttribute('visibility', 'visible');
      tip.hidden = false;
      tip.innerHTML = `<strong>${esc(x[i] ?? '')}</strong>` + series.map((s) => `<span><i class="tl-key tl-key--${s.tone}"></i>${esc(s.name)}: ${esc((opts.fmt || compact)(s.values[i]))}</span>`).join('');
      const left = Math.min(Math.max(8, (X(i) / W) * r.width - tip.offsetWidth / 2), r.width - tip.offsetWidth - 8);
      tip.style.transform = `translate(${left}px, 0)`;
    };
    svg.addEventListener('pointermove', move);
    svg.addEventListener('pointerdown', move);
    svg.addEventListener('pointerleave', () => { tip.hidden = true; cross.setAttribute('visibility', 'hidden'); });
    if (animate && !reduced()) {
      const clip = host.querySelector('.tl-clip');
      clip.style.transformBox = 'fill-box'; clip.style.transformOrigin = '0 0';
      clip.animate([{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], { duration: 900, easing: 'cubic-bezier(0.23, 1, 0.32, 1)', fill: 'backwards' });
      host.querySelectorAll('.tl-end').forEach((c) => c.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300, delay: 700, fill: 'backwards' }));
    }
  };
  chartOnce(host, draw);
}

/** horizontal bars: rows [{ label, value, tone, text }] (value >= 0, or signed with opts.signed) */
export function barList(host, rows, opts = {}) {
  const max = Math.max(...rows.map((r) => Math.abs(r.value)), 1);
  host.innerHTML = `<ul class="tl-bars" role="list">${rows.map((r) => `
    <li class="tl-bars__row">
      <span class="tl-bars__label">${esc(r.label)}</span>
      <span class="tl-bars__val num">${esc(r.text)}</span>
      <span class="tl-bars__track" aria-hidden="true"><span class="tl-bars__fill tl-bars__fill--${r.tone || 'accent'}" style="transform:scaleX(${(Math.abs(r.value) / max).toFixed(4)})"></span></span>
    </li>`).join('')}</ul>`;
  if (!host._drawn && !reduced()) host.querySelectorAll('.tl-bars__fill').forEach((b, i) => b.animate([{ transform: 'scaleX(0)' }, { transform: b.style.transform }], { duration: 700, delay: 60 * i, easing: 'cubic-bezier(0.23, 1, 0.32, 1)', fill: 'backwards' }));
  host._drawn = true;
}

/** one whole split into parts: parts [{ label, value, tone }] */
export function splitBar(host, parts, fmt) {
  const total = parts.reduce((s, p) => s + Math.max(0, p.value), 0) || 1;
  host.innerHTML = `
    <div class="tl-split" role="img" aria-label="${esc(parts.map((p) => `${p.label} ${fmt(p.value)}`).join(', '))}">
      ${parts.filter((p) => p.value > 0).map((p) => `<span class="tl-split__part tl-split__part--${p.tone}" style="flex-grow:${(p.value / total).toFixed(4)}">${p.value / total >= 0.12 ? `<b>${Math.round((p.value / total) * 100)}%</b>` : ''}</span>`).join('')}
    </div>
    <ul class="tl-legend" role="list">${parts.map((p) => `<li><i class="tl-key tl-key--${p.tone}"></i>${esc(p.label)} <span class="num">${esc(fmt(p.value))}</span></li>`).join('')}</ul>`;
  if (!host._drawn && !reduced()) { const bar = host.querySelector('.tl-split'); bar.animate([{ transform: 'scaleX(0.6)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 600, easing: 'cubic-bezier(0.23, 1, 0.32, 1)', fill: 'backwards' }); }
  host._drawn = true;
}

function chartOnce(host, draw) {
  const first = !host._drawn;
  host._draw = draw;
  // draw in once, when the chart first comes into view; later updates redraw without the sweep
  if (first && 'IntersectionObserver' in window && !reduced()) {
    host._drawn = true;
    draw(false);
    host.querySelector('svg')?.style.setProperty('opacity', '0');
    const io = new IntersectionObserver((ents) => { if (ents.some((e) => e.isIntersecting)) { io.disconnect(); host._draw(true); } }, { threshold: 0.25 });
    io.observe(host);
  } else draw(false);
  host._drawn = true;
  if (!host._ro) {
    let w = host.clientWidth;
    host._ro = new ResizeObserver(() => { if (Math.abs(host.clientWidth - w) > 4) { w = host.clientWidth; host._draw(false); } });
    host._ro.observe(host);
  }
}

/* ------------------------------------------------------------------ search sheet */
function score(t, q) {
  if (!q) return 1;
  const hay = `${t.name} ${t.job} ${t.tag} ${CATS.find((c) => c.id === t.cat).name} ${t.keys}`.toLowerCase();
  return q.toLowerCase().split(/\s+/).filter(Boolean).every((w) => hay.includes(w)) ? (t.name.toLowerCase().includes(q.toLowerCase()) ? 2 : 1) : 0;
}
let sheet;
export function openSearch(viaKeyboard) {
  if (!sheet) sheet = buildSearch();
  sheet.layer.hidden = false;
  sheet.layer.dataset.instant = viaKeyboard ? 'true' : 'false';
  requestAnimationFrame(() => (sheet.layer.dataset.open = 'true'));
  sheet.last = document.activeElement;
  sheet.input.value = '';
  sheet.render('');
  sheet.input.focus();
  document.documentElement.classList.add('tl-locked');
}
function closeSearch() {
  if (!sheet || sheet.layer.hidden) return;
  sheet.layer.dataset.open = 'false';
  document.documentElement.classList.remove('tl-locked');
  const done = () => { sheet.layer.hidden = true; };
  if (sheet.layer.dataset.instant === 'true' || reduced()) done(); else setTimeout(done, 160);
  sheet.last?.focus?.();
}
function buildSearch() {
  const layer = document.createElement('div');
  layer.className = 'tl-search'; layer.hidden = true;
  layer.innerHTML = `
    <div class="tl-search__scrim" data-close></div>
    <div class="tl-search__panel glass" role="dialog" aria-modal="true" aria-label="Search the tools">
      <div class="tl-search__field">
        ${ICON.search}
        <input class="tl-search__input" type="search" placeholder="Search 10 free tools" aria-label="Search the tools" autocomplete="off" spellcheck="false" enterkeyhint="go" role="combobox" aria-expanded="true" aria-controls="tl-search-list" aria-autocomplete="list">
        <button type="button" class="tl-search__esc" data-close aria-label="Close search"><span>Esc</span>${ICON.close}</button>
      </div>
      <ul class="tl-search__list" id="tl-search-list" role="listbox" aria-label="Tools"></ul>
    </div>`;
  document.body.append(layer);
  const input = layer.querySelector('input'), list = layer.querySelector('ul');
  let active = 0, items = [];
  const render = (q) => {
    const r = recent();
    items = TOOLS.map((t) => ({ t, s: score(t, q) })).filter((x) => x.s > 0)
      .sort((a, b) => b.s - a.s || (q ? 0 : (r.indexOf(a.t.slug) + 1 || 99) - (r.indexOf(b.t.slug) + 1 || 99))).map((x) => x.t);
    active = 0;
    list.innerHTML = items.length ? items.map((t, i) => `
      <li role="option" id="tl-opt-${t.slug}" aria-selected="${i === 0}">
        <a href="/tools/${t.slug}/" tabindex="-1">
          <span class="tl-chip" aria-hidden="true">${ICON[t.icon]}</span>
          <span class="tl-search__txt"><b>${esc(t.name)}</b><span>${esc(t.job)}</span></span>
          ${isFav(t.slug) ? `<span class="tl-search__fav" aria-label="In favourites">${ICON.star}</span>` : r.includes(t.slug) ? '<span class="tl-search__meta">Recent</span>' : ''}
        </a>
      </li>`).join('') : `<li class="tl-search__none">No tool matches “${esc(q)}”. Try “tax”, “debt” or “rate”.</li>`;
    input.setAttribute('aria-activedescendant', items[0] ? 'tl-opt-' + items[0].slug : '');
  };
  const setActive = (i) => {
    if (!items.length) return;
    active = (i + items.length) % items.length;
    list.querySelectorAll('[role=option]').forEach((li, k) => li.setAttribute('aria-selected', String(k === active)));
    const li = list.children[active]; li.scrollIntoView({ block: 'nearest' });
    input.setAttribute('aria-activedescendant', li.id);
  };
  input.addEventListener('input', () => render(input.value.trim()));
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive(active + 1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive(active - 1); }
    else if (e.key === 'Enter' && items[active]) { e.preventDefault(); location.href = `/tools/${items[active].slug}/`; }
  });
  layer.addEventListener('click', (e) => { if (e.target.closest('[data-close]')) closeSearch(); });
  layer.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { e.preventDefault(); closeSearch(); }
    if (e.key === 'Tab') { // keep focus inside the sheet
      const f = [...layer.querySelectorAll('input, button')];
      const i = f.indexOf(document.activeElement);
      if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); }
      else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); }
    }
  });
  return { layer, input, render };
}
function shortcuts() {
  document.addEventListener('keydown', (e) => {
    const typing = e.target.closest?.('input, textarea, select, [contenteditable="true"]');
    if ((e.key === 'k' || e.key === 'K') && (e.ctrlKey || e.metaKey)) { e.preventDefault(); sheet && !sheet.layer.hidden ? closeSearch() : openSearch(true); }
    else if (e.key === '/' && !typing && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); openSearch(true); }
  });
  for (const b of document.querySelectorAll('[data-search]')) b.addEventListener('click', () => openSearch(false));
  const mac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
  for (const k of document.querySelectorAll('[data-kbd]')) k.textContent = mac ? '⌘ K' : 'Ctrl K';
}

/* ------------------------------------------------------------------ favourites stars */
export function wireStars(root = document) {
  const sync = () => root.querySelectorAll('[data-star]').forEach((b) => {
    const on = isFav(b.dataset.star);
    b.setAttribute('aria-pressed', String(on));
    const t = tool(b.dataset.star);
    b.setAttribute('aria-label', on ? `Remove ${t.name} from favourites` : `Add ${t.name} to favourites`);
    const span = b.querySelector('span'); if (span) span.textContent = on ? 'Saved' : 'Save';
  });
  root.addEventListener('click', (e) => {
    const b = e.target.closest('[data-star]'); if (!b) return;
    e.preventDefault(); e.stopPropagation();
    const on = toggleFav(b.dataset.star);
    toast(on ? `${tool(b.dataset.star).name} is in your favourites.` : 'Removed from favourites.');
  });
  window.addEventListener('fyf:favs', sync);
  sync();
}

/* ------------------------------------------------------------------ Follow card (same as the app's) */
const FOLLOW_KEY = 'fyf:follow-closed';
function followCard() {
  let closedAt = 0;
  try { closedAt = Number(localStorage.getItem(FOLLOW_KEY) || 0); } catch {}
  if (Date.now() - closedAt < 864e5) return;
  setTimeout(() => {
    const card = document.createElement('aside');
    card.className = 'follow glass';
    card.setAttribute('aria-label', 'Follow the maker');
    card.innerHTML = `
      <span class="follow__mark" aria-hidden="true"><img src="/app/assets/bodila-96.webp" alt="" width="52" height="52"></span>
      <div>
        <p class="follow__title">Follow @51bodila</p>
        <p class="follow__text">I made these free tools. Follow to see what I build next.</p>
      </div>
      <button type="button" class="icon-btn follow__close" aria-label="Close for a day">${ICON.close}</button>
      <div class="follow__actions">
        <a class="btn btn--dark follow__go" href="https://x.com/51bodila" target="_blank" rel="noopener">Follow on X</a>
        <a class="btn follow__gh" href="https://github.com/51bodila/fix-your-finances" target="_blank" rel="noopener" aria-label="GitHub repo">${ICON.github}<span>GitHub repo</span></a>
      </div>`;
    document.body.append(card);
    requestAnimationFrame(() => requestAnimationFrame(() => (card.dataset.state = 'in')));
    card.querySelector('.follow__close').addEventListener('click', () => {
      try { localStorage.setItem(FOLLOW_KEY, String(Date.now())); } catch {}
      card.dataset.state = 'out';
      setTimeout(() => card.remove(), 260);
    });
  }, 5000);
}

/* ------------------------------------------------------------------ reveals and the sticky bar */
function reveals() {
  const els = document.querySelectorAll('[data-reveal]');
  if (!('IntersectionObserver' in window) || reduced()) { els.forEach((e) => e.classList.add('is-in')); return; }
  const io = new IntersectionObserver((ents) => ents.forEach((en) => { if (en.isIntersecting) { en.target.classList.add('is-in'); io.unobserve(en.target); } }), { rootMargin: '0px 0px -8% 0px' });
  els.forEach((e) => io.observe(e));
}
function stickyBar() {
  const bar = document.querySelector('.tl-bar'); if (!bar) return;
  const on = () => bar.classList.toggle('is-stuck', scrollY > 8);
  addEventListener('scroll', on, { passive: true }); on();
}

/** boot every tools page: shortcuts, stars, reveals, follow card; on a tool page also remember it as recent */
export function boot({ slug } = {}) {
  document.documentElement.classList.add('js');
  if (slug) markRecent(slug);
  shortcuts();
  wireStars();
  reveals();
  stickyBar();
  followCard();
}

/* ------------------------------------------------------------------ tool page kit */
/** segmented radio groups: a hidden input holds the value, the thumb slides to the chosen button */
export function wireSegs(root = document) {
  root.querySelectorAll('[data-seg]').forEach((seg) => {
    const hidden = seg.closest('.field').querySelector('input[type=hidden]');
    const btns = [...seg.querySelectorAll('.seg__btn')];
    const thumb = seg.querySelector('.seg__thumb');
    const place = () => {
      const b = btns.find((x) => x.dataset.v === hidden.value) || btns[0];
      btns.forEach((x) => { const on = x === b; x.setAttribute('aria-checked', String(on)); x.tabIndex = on ? 0 : -1; });
      thumb.style.width = b.offsetWidth + 'px';
      thumb.style.transform = `translateX(${b.offsetLeft - 4}px)`;
    };
    const pick = (b) => { if (!b || hidden.value === b.dataset.v) return; hidden.value = b.dataset.v; place(); hidden.dispatchEvent(new Event('input', { bubbles: true })); };
    seg.addEventListener('click', (e) => pick(e.target.closest('.seg__btn')));
    seg.addEventListener('keydown', (e) => {
      const i = btns.findIndex((x) => x.dataset.v === hidden.value);
      const d = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
      if (!d) return;
      e.preventDefault();
      const b = btns[(i + d + btns.length) % btns.length]; pick(b); b.focus();
    });
    seg._place = place;
    place();
    new ResizeObserver(place).observe(seg);
  });
}

/** shrink the big figure as it gets longer, so a 20-digit input wraps instead of running off the card */
function sizeBig(el, len) {
  el.classList.toggle('tl-big--md', len > 10);
  el.classList.toggle('tl-big--sm', len > 16);
  el.classList.toggle('tl-big--xs', len > 22);
}

/** the answer card of a tool page */
export function answerCard() {
  const q = (s) => document.querySelector(s);
  const big = q('[data-big]'), mean = q('[data-mean]');
  return {
    big(value, fmt) { sizeBig(big, fmt(value).length); roll(big, value, (v) => splitMinor(fmt(v))); },
    bigText(text) { cancelAnimationFrame(big._raf); big._v = undefined; sizeBig(big, text.length); big.innerHTML = splitMinor(text); },
    mean(html) { mean.innerHTML = html; },
    stat(k, text) { const el = q(`[data-s="${k}"]`); if (el) { el.textContent = text; el.title = text; } },
    copy(getText) { copyButton(q('[data-copy]'), getText); },
  };
}

/** call fn on every change inside the inputs card, batched to one frame */
export function onInput(root, fn) {
  let raf = 0;
  const run = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(fn); };
  root.addEventListener('input', run);
  root.addEventListener('change', run);
  return run;
}

/** set the currency sign in front of money inputs */
export function currencySign(cur) {
  let sym = cur;
  try { sym = new Intl.NumberFormat('en-US', { style: 'currency', currency: cur, currencyDisplay: 'narrowSymbol' }).formatToParts(0).find((p) => p.type === 'currency').value; } catch {}
  document.querySelectorAll('[data-sym]').forEach((s) => {
    s.textContent = sym;
    const w = Math.ceil(sym.length * 9.5) + 2;
    s.closest('.tl-affix').style.setProperty('--pre', w + 'px');
  });
}
