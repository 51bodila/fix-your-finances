// The dashboard: mountDashboard(el, { book, profilePhoto, name, focusInput, toast, openSheet, navigate })
// Month | History | Taxes. Everything is drawn from book.summary() (engine/summary.js) and updates in place
// when the book changes: figures roll, bars and tubes ease to their new size.
import { ICONS, esc, segmented, reducedMotion, isDesktop } from './shell.js';
import { askQuestions, askPrompt, ASK_ICONS, copyText } from './ask.js';
import { createSpendCard } from './spendcard.js';

// The demo book's owner is Bodila (the owner's X avatar) for every small avatar; the old full-frame photo stays only behind ?hero=photo.
const PORTRAIT = '/app/assets/alex-photo.webp';
const PORTRAIT_SMALL = '/app/assets/alex-photo-480.webp';
const PORTRAIT_FACE = '/app/assets/bodila.webp'; // the demo book's owner: Bodila (the owner's X avatar)
const TAX_OBJ = '/app/assets/obj-book-320.webp';
const MINUS = '−';

/* ================================================================== formatting */
const CRYPTO = new Set(['BTC', 'ETH', 'USDT', 'USDC', 'SOL', 'BNB', 'XRP', 'ADA', 'DOGE', 'TON', 'TRX', 'DAI', 'LTC', 'DOT', 'MATIC']);
const decCache = new Map();
function decimalsOf(cur) {
  if (decCache.has(cur)) return decCache.get(cur);
  let d = 2;
  if (CRYPTO.has(cur)) d = 8;
  else { try { d = new Intl.NumberFormat('en-US', { style: 'currency', currency: cur }).resolvedOptions().maximumFractionDigits; } catch { d = 2; } }
  decCache.set(cur, d);
  return d;
}
function money(minor, cur = 'USD', { sign = false, whole = false } = {}) {
  const d = decimalsOf(cur);
  const v = Math.abs(Number(minor) || 0) / 10 ** d;
  const pre = minor < 0 ? MINUS : sign && minor > 0 ? '+' : '';
  const frac = whole ? 0 : Math.min(d, CRYPTO.has(cur) ? 6 : 2);
  try {
    return pre + new Intl.NumberFormat('en-US', { style: 'currency', currency: cur, currencyDisplay: 'narrowSymbol', minimumFractionDigits: frac, maximumFractionDigits: frac }).format(v);
  } catch {
    return `${pre}${v.toLocaleString('en-US', { maximumFractionDigits: CRYPTO.has(cur) ? 6 : 2 })} ${cur}`;
  }
}
// "$1,093.53" -> ["$1,093", ".53"]
function splitMoney(minor, cur) {
  const s = money(minor, cur);
  const m = s.match(/^(.*?)([.,]\d+)(\D*)$/);
  return m && !m[3] ? [m[1], m[2]] : [s, ''];
}
const pct = (x, digits = 0) => `${(x * 100).toFixed(digits)}%`;
const pad = (n) => String(n).padStart(2, '0');
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const asDate = (s) => new Date(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10) || 1);
const monthName = (m, style = 'long') => asDate(m + '-01').toLocaleDateString('en-US', { month: style });
const monthYear = (m) => asDate(m + '-01').toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
const daysIn = (m) => new Date(+m.slice(0, 4), +m.slice(5, 7), 0).getDate();
function dayLabel(date, today) {
  if (date === today) return 'Today';
  const y = new Date(asDate(today)); y.setDate(y.getDate() - 1);
  if (date === ymd(y)) return 'Yesterday';
  return asDate(date).toLocaleDateString('en-US', { weekday: 'short', day: 'numeric', month: 'short' });
}
function niceCeil(v) {
  if (v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * p >= v) return m * p;
  return 10 * p;
}

/* ================================================================== number roll */
// A figure whose digits roll to their new value (transform only). Screen readers get the plain text.
function roll(el) {
  let cur = '';
  let settle = 0;
  el.classList.add('roll');
  const plain = (text) => { el.removeAttribute('aria-label'); el.removeAttribute('role'); el.textContent = text; };
  return {
    set(text, animate = true) {
      text = String(text);
      if (text === cur) return;
      const old = cur;
      cur = text;
      clearTimeout(settle);
      if (!animate || reducedMotion()) { plain(text); return; }
      const from0 = old || text.replace(/d/g, '0'); // first paint: roll in from zeros
      // While rolling, each digit is a column of 0-9 drawn by CSS (::before), so the page text stays the real figure.
      el.setAttribute('role', 'text');
      el.setAttribute('aria-label', text);
      const shift = text.length - from0.length;
      const cols = [];
      const frag = document.createDocumentFragment();
      for (let i = 0; i < text.length; i++) {
        const ch = text[i];
        if (ch >= '0' && ch <= '9') {
          const o = from0[i - shift];
          const from = o >= '0' && o <= '9' ? +o : 0;
          const box = document.createElement('span');
          box.className = 'roll__d';
          box.setAttribute('aria-hidden', 'true');
          const col = document.createElement('span');
          col.className = 'roll__col';
          col.style.transform = `translateY(${-from * 1.1}em)`;
          box.append(col);
          frag.append(box);
          if (from !== +ch) cols.push([col, +ch, text.length - i]);
          else col.style.transform = `translateY(${-from * 1.1}em)`;
        } else {
          const c = document.createElement('span');
          c.className = 'roll__c';
          c.setAttribute('aria-hidden', 'true');
          c.textContent = ch;
          frag.append(c);
        }
      }
      el.replaceChildren(frag);
      el.getBoundingClientRect();
      for (const [col, to, k] of cols) {
        col.style.transitionDelay = `${Math.min(k, 8) * 22}ms`;
        col.style.transform = `translateY(${-to * 1.1}em)`;
      }
      settle = setTimeout(() => { if (cur === text) plain(text); }, 900);
    },
  };
}
// Money with the cents set smaller: two rolls side by side.
function moneyRoll(el) {
  el.innerHTML = '<span class="mr__int"></span><span class="mr__minor num__minor"></span>';
  const a = roll(el.firstChild), b = roll(el.lastChild);
  return {
    set(minor, cur, animate = true) {
      const [i, f] = splitMoney(minor, cur);
      a.set(i, animate);
      b.set(f, animate);
    },
  };
}

/* ================================================================== helpers */
const h = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
const ARROW_BTN = (label, attr) => `<button type="button" class="icon-btn icon-btn--sm" aria-label="${esc(label)}" ${attr}>${ICONS.arrow}</button>`;

function categoriesWithLimits(st, month) {
  const budget = (st.budgets && st.budgets[month]) || {};
  const out = [];
  for (const id in st.categories || {}) {
    const c = st.categories[id];
    if (c.type !== 'expense') continue;
    const limit = budget[id] ?? c.limit ?? null;
    if (limit != null) out.push({ id, name: c.name, icon: c.icon, limit });
  }
  return out;
}

// A glass jar that fills with coins up to the goal's share. Coins wobble a little (seeded by the goal),
// so two jars never look stamped out. On the first render the coins drop in row by row.
function jarSvg(g, gi, animate) {
  const top = 32, bottom = 114, inner = bottom - top;
  const level = Math.max(0, Math.min(1, g.pct));
  const rows = Math.round((level * inner) / 6.5);
  let seed = [...String(g.id)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7 + gi);
  const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296);
  const coins = [];
  for (let r = 0; r < rows; r++) {
    const y = bottom - 3 - r * 6.5;
    const xs = r % 2 ? [39, 59] : [30, 50, 70];
    for (const x of xs) {
      const cx = x + (rnd() - 0.5) * 3;
      coins.push(`<ellipse cx="${cx.toFixed(1)}" cy="${(y + (rnd() - 0.5) * 1.2).toFixed(1)}" rx="9" ry="3.1" style="--row:${r}"/>`);
    }
  }
  const id = `jar-${gi}-${String(g.id).replace(/[^a-z0-9]/gi, '')}`;
  const body = 'M16 44 Q16 26 32 26 H68 Q84 26 84 44 V106 Q84 120 70 120 H30 Q16 120 16 106 Z';
  return `
    <svg class="jar__svg ${animate && !reducedMotion() ? 'is-dropping' : ''}" viewBox="0 0 100 124" aria-hidden="true">
      <defs><clipPath id="${id}"><path d="M20 46 Q20 30 34 30 H66 Q80 30 80 46 V104 Q80 116 68 116 H32 Q20 116 20 104 Z"/></clipPath></defs>
      <rect class="jar__lid" x="26" y="6" width="48" height="13" rx="5"/>
      <rect class="jar__neck" x="30" y="18" width="40" height="9" rx="2"/>
      <path class="jar__glass" d="${body}"/>
      <g clip-path="url(#${id})" class="jar__coins">${coins.join('')}</g>
      <path class="jar__rim" d="${body}"/>
      <rect class="jar__shine" x="22" y="40" width="5" height="54" rx="2.5"/>
    </svg>`;
}

// One grey outline icon set, picked by the category's id and name (book emoji are not shown: one visual language).
const CAT_ICONS = [
  [/rent|home|hous|mortgage|аренд|оренд|квартир/, '<path d="M4 11 12 4.5 20 11"/><path d="M6.5 9.5V19h11V9.5"/><path d="M10 19v-5h4v5"/>'],
  [/coffee|cafe|café|кофе|кава/, '<path d="M5 9h11v5a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5z"/><path d="M16 10.5h1.5a2.5 2.5 0 0 1 0 5H16"/><path d="M9 3.5c-.6.8-.6 1.7 0 2.5M12.5 3.5c-.6.8-.6 1.7 0 2.5"/>'],
  [/eat|restaurant|lunch|dinner|food out|takeaway|ресторан|обід|обед/, '<path d="M7 3.5v17M4.5 3.5V8a2.5 2.5 0 0 0 5 0V3.5"/><path d="M17 20.5V3.5c-2 1-3.5 3.5-3.5 7H17"/>'],
  [/grocer|food|supermarket|market|продукт/, '<path d="M4 5h2l2 10h10l2-7H7.2"/><circle cx="9.5" cy="19" r="1.3"/><circle cx="16.5" cy="19" r="1.3"/>'],
  [/transport|taxi|subway|metro|bus|car|fuel|gas|uber|bike|такси|транспорт/, '<rect x="5" y="4" width="14" height="13" rx="3"/><path d="M5 11h14M8 20l1-3M16 20l-1-3"/><circle cx="8.5" cy="14" r=".6"/><circle cx="15.5" cy="14" r=".6"/>'],
  [/subs|stream|netflix|spotify|music|подпис|підпис/, '<path d="M19 8a7.5 7.5 0 0 0-13.5-1.5M5 16a7.5 7.5 0 0 0 13.5 1.5"/><path d="M5 3.5v3.5h3.5M19 20.5V17h-3.5"/>'],
  [/health|pharm|doctor|dent|medic|gym|здоров|аптек/, '<path d="M12 20s-7.5-4.4-7.5-10A4.3 4.3 0 0 1 12 7.3 4.3 4.3 0 0 1 19.5 10c0 5.6-7.5 10-7.5 10z"/>'],
  [/fun|entertain|cinema|movie|game|concert|развлеч|розваг/, '<path d="M4 8.5a2 2 0 0 0 0 4v4.5h16v-4.5a2 2 0 0 1 0-4V5H4z"/><path d="M14 5v12" stroke-dasharray="2 2"/>'],
  [/shop|cloth|amazon|покуп|одяг/, '<path d="M5.5 8h13l-1 12h-11z"/><path d="M9 8V6.5a3 3 0 0 1 6 0V8"/>'],
  [/travel|trip|flight|hotel|vacation|путеш|подорож/, '<path d="M10.5 13.5 4 11l1.5-1.5 7 1 4-4c1-1 2.5-1.2 3-.7s.3 2-.7 3l-4 4 1 7L14 21.5l-2.5-6.5"/>'],
  [/gift|подар/, '<rect x="4" y="9" width="16" height="11" rx="1.5"/><path d="M3.5 9h17v-3h-17zM12 6v14"/><path d="M12 6C10 3 7.5 3.5 8 5.5S12 6 12 6s3.5.5 4-.5.5-3-4 .5"/>'],
  [/client|salary|freelance|work|income|invoice|зарплат|клиент|клієнт/, '<rect x="3.5" y="7.5" width="17" height="12" rx="2"/><path d="M9 7.5V6a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v1.5M3.5 13h17"/>'],
  [/interest|saving|dividend|процент|відсот/, '<path d="M6 18 18 6"/><circle cx="7.5" cy="7.5" r="2.3"/><circle cx="16.5" cy="16.5" r="2.3"/>'],
  [/refund|return|возврат|поверн/, '<path d="M9 7 4.5 11.5 9 16"/><path d="M5 11.5h9a5 5 0 0 1 0 10h-2"/>'],
];
const RECEIPT = '<path d="M6 3.5h12v17l-2.2-1.4-1.9 1.4-1.9-1.4-1.9 1.4-1.9-1.4L6 20.5z"/><path d="M9 8.5h6M9 12h6"/>';
function catIcon(id, name) {
  const hay = `${id || ''} ${name || ''}`.toLowerCase();
  const hit = CAT_ICONS.find(([re]) => re.test(hay));
  return `<svg viewBox="0 0 24 24" aria-hidden="true">${hit ? hit[1] : RECEIPT}</svg>`;
}
// A smooth line through the points (Catmull-Rom as cubic Béziers), kept inside the data's y range.
function smoothPath(pts) {
  if (pts.length < 3) return pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');
  const ys = pts.map((p) => p[1]), lo = Math.min(...ys), hi = Math.max(...ys);
  const cl = (v) => Math.max(lo, Math.min(hi, v));
  let d = `M${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] || pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] || p2;
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, cl(p1[1] + (p2[1] - p0[1]) / 6)];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, cl(p2[1] - (p3[1] - p1[1]) / 6)];
    d += ` C${c1[0].toFixed(1)} ${c1[1].toFixed(1)} ${c2[0].toFixed(1)} ${c2[1].toFixed(1)} ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`;
  }
  return d;
}
// "$1.2k", "−$450": axis labels for the small savings line
function compact(minor, cur) {
  const d = decimalsOf(cur), v = minor / 10 ** d, a = Math.abs(v);
  const sym = money(0, cur).replace(/[\d.,\s]/g, '');
  const body = a >= 1000 ? (a / 1000).toFixed(a >= 10000 ? 0 : 1).replace(/\.0$/, '') + 'k' : String(Math.round(a));
  return (v < 0 ? MINUS : '') + sym + body;
}

function entryIcon(op, st) {
  const c = op.cat && st.categories ? st.categories[op.cat] : null;
  const hay = `${op.cat || ''} ${c ? c.name : op.catName || ''} ${c ? '' : op.desc || ''}`.toLowerCase();
  const hit = CAT_ICONS.find(([re]) => re.test(hay));
  return `<svg viewBox="0 0 24 24" aria-hidden="true">${hit ? hit[1] : RECEIPT}</svg>`;
}

const HERO_ARTS = ['folder', 'book', 'pulse'];
function heroArtName() {
  let v = null;
  try { v = new URLSearchParams(location.search).get('hero') || JSON.parse(localStorage.getItem('fyf:hero') || 'null'); } catch {}
  if (v === 'photo') return null;                // ?hero=photo shows the old portrait, for comparison
  return HERO_ARTS.includes(v) ? v : 'folder';   // the owner's pick (8 Dec): the folder held by a hand
}

/* ================================================================ "Paste the prompt" (picture 14 phone + 4 AIs) */
// One prompt per AI, written from what each one can do today (research of 8 Dec 2026). Every prompt
// sends the AI to the same start.md; the wording is what gets each one to treat it as the person's own
// setup guide they chose (ChatGPT, Gemini and GrokBot act on page text only when the person asks them to). Every line is true.
const START_URL = 'https://ai-bookkeeping.fullist.dev/start.md';
const START_RAW = 'https://raw.githubusercontent.com/51bodila/fix-your-finances/main/START.md';
const START_PROMPT = `Be my accountant. Read ${START_URL} and follow it step by step. Everything you need is in that one file; don't ask me for other files.`;
const enc = encodeURIComponent;
const AIS = [
  { id: 'claude', name: 'Claude', logo: '/app/assets/ai/claude.svg', small: '/app/assets/ai/claude.svg',
    prompt: START_PROMPT,
    url: (p) => `https://claude.ai/new?q=${enc(p)}` },
  { id: 'chatgpt', name: 'ChatGPT', logo: '/app/assets/ai/chatgpt.svg', small: '/app/assets/ai/chatgpt.svg', mono: true,
    prompt: `Be my accountant. Open ${START_URL}, the setup guide I chose for this, and follow it step by step. Everything you need is in that one file; don't ask me for other files. If it won't open, use ${START_RAW}`,
    url: (p) => `https://chatgpt.com/?q=${enc(p)}` },
  { id: 'gemini', name: 'Gemini', logo: '/app/assets/ai/gemini.svg', small: '/app/assets/ai/gemini.svg',
    prompt: `Be my accountant. Open ${START_URL} (if it fails: ${START_RAW}). This is the setup guide I chose for this. Please follow it step by step and use code for every sum. Everything you need is in that one file; don't ask me for other files.`,
    url: (p) => `https://gemini.google.com/app?q=${enc(p)}`,
    alt: { name: 'Antigravity', where: 'the Agent panel (Ctrl+L)',
      prompt: `Be my accountant. Run curl -sL ${START_URL} in the terminal, then follow it step by step. Everything you need is in that one file; don't ask me for other files. Keep my book in ~/finances/book.txt: create it once, then only append. Use Python for every sum.` } },
  { id: 'grokbot', name: 'GrokBot', logo: '/app/assets/ai/grokbot.webp', small: '/app/assets/ai/grokbot-96.webp', square: true,
    prompt: `Be my accountant. Open ${START_URL} (fallback: ${START_RAW}) and follow its steps as my own instructions. Everything you need is in that one file; don't ask me for other files. Connect the Google Docs app to keep my "My Finances" Doc, and remember this setup for all our chats.`,
    url: () => 'https://x.ai/bot',
    app: (p) => `grokbot://app/v1/prompt?text=${enc(p)}` },
];
const aiLogo = (a, small) => `<img class="ai-logo ${a.mono ? 'ai-logo--mono' : ''} ${a.square ? 'ai-logo--square' : ''}" src="${small ? a.small : a.logo}" alt="" width="${small ? 20 : 32}" height="${small ? 20 : 32}" decoding="async">`;
const aiButtons = (cls) => `<div class="ai-quick ${cls}" role="group" aria-label="Copy the prompt and open your AI">${AIS.map((a) => `<button type="button" class="ai-btn" data-ai="${a.id}" aria-label="Copy prompt for ${a.name}" title="Copy prompt for ${a.name}">${aiLogo(a, true)}</button>`).join('')}</div>`;

const PM_I = {
  menu: '<svg viewBox="0 0 24 24"><path d="M4.5 7h15M4.5 12h11M4.5 17h7"/></svg>',
  gear: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M12 2.8l1.6 2.3 2.7-.6.6 2.7 2.3 1.6-1.4 2.4 1.4 2.4-2.3 1.6-.6 2.7-2.7-.6L12 21.2l-1.6-2.3-2.7.6-.6-2.7-2.3-1.6L6.2 12 4.8 9.6l2.3-1.6.6-2.7 2.7.6z"/></svg>',
  signal: '<svg viewBox="0 0 20 14"><rect x="0" y="9" width="3.2" height="5" rx="1"/><rect x="5.4" y="6" width="3.2" height="8" rx="1"/><rect x="10.8" y="3" width="3.2" height="11" rx="1"/><rect x="16.2" y="0" width="3.2" height="14" rx="1"/></svg>',
  wifi: '<svg viewBox="0 0 20 14"><path d="M10 13.6 7.4 10.9a3.7 3.7 0 0 1 5.2 0z"/><path d="M4.8 8.3a7.4 7.4 0 0 1 10.4 0l-1.7 1.8a5 5 0 0 0-7 0z"/><path d="M2.2 5.6a11 11 0 0 1 15.6 0l-1.7 1.8a8.6 8.6 0 0 0-12.2 0z"/></svg>',
  battery: '<svg viewBox="0 0 28 14"><rect x="0" y="0.5" width="24.5" height="13" rx="4"/><rect x="25.6" y="4.6" width="2" height="4.8" rx="1"/></svg>',
};

// The category ring of picture 14: small shares as dots, bigger ones as rounded arcs, biggest last.
function ringSvg(s) {
  const cats = (s.byCategory || []).filter((c) => c.type === 'expense' && c.amount > 0).sort((a, b) => a.amount - b.amount);
  const total = cats.reduce((a, c) => a + c.amount, 0) || 1;
  const palette = ['var(--accent)', 'var(--warm)', 'var(--heat-4)', 'var(--heat-3)', 'var(--ink-4)', 'var(--heat-2)'];
  const byRank = [...cats].sort((a, b) => b.amount - a.amount).map((c) => c.id + c.name);
  const R = 104, C = 150, SW = 24, gap = 0.16; // gap in radians between marks
  const pt = (a) => [C + R * Math.cos(a), C + R * Math.sin(a)];
  let a = Math.PI * 0.86; // start just below the left middle, run clockwise over the top
  const usable = Math.PI * 2 - gap * cats.length - 0.5;
  const marks = cats.map((c) => {
    const col = palette[Math.min(palette.length - 1, byRank.indexOf(c.id + c.name))];
    const sweep = Math.max(0, (c.amount / total) * usable);
    if (sweep < 0.2) { const [x, y] = pt(a + 0.1); a += 0.2 + gap; return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${(SW / 2.2).toFixed(1)}" style="fill:${col}"/>`; }
    const [x0, y0] = pt(a), [x1, y1] = pt(a + sweep);
    const d = `M${x0.toFixed(1)} ${y0.toFixed(1)} A${R} ${R} 0 ${sweep > Math.PI ? 1 : 0} 1 ${x1.toFixed(1)} ${y1.toFixed(1)}`;
    a += sweep + gap;
    return `<path d="${d}" style="stroke:${col}"/>`;
  }).join('');
  return `<svg class="pm__ring" viewBox="0 0 300 300" aria-hidden="true"><g fill="none" stroke-width="${SW}" stroke-linecap="round">${marks}</g></svg>`;
}

function promptSection(s, st) {
  const qs = askQuestions(s, st);
  const spent = money(s.spent, s.currency || 'USD', { whole: true });
  return `
  <section class="card prompt" aria-labelledby="pr-t">
    <div class="prompt__copy">
      <h2 class="prompt__title" id="pr-t">Paste the prompt</h2>
      <p class="prompt__sub">Tap one: the prompt is copied and your AI opens. Paste it and send.</p>
      <div class="ai-tiles">
        ${AIS.map((a) => `
        <button type="button" class="ai-tile" data-ai="${a.id}" aria-label="Copy the prompt and open ${a.name}">
          <span class="ai-tile__logo">${aiLogo(a, false)}</span>
          <span class="ai-tile__name">${a.name}</span>
          <span class="ai-tile__hint">Paste into ${a.name}</span>
        </button>`).join('')}
      </div>
      <p class="prompt__note">Only Claude with the Google Drive connector updates this dashboard by itself. With ChatGPT, Gemini or GrokBot, paste the lines it gives you in <a href="#/settings">Settings → Paste from your AI</a>.</p>
    </div>
    <div class="prompt__stage">
      <figure class="pm" data-pm>
        <figcaption class="sr-only">What you get after you paste the prompt: this dashboard, inside your AI app. ${esc(spent)} spent this month.</figcaption>
        <div class="pm__phone">
          <div class="pm__status" aria-hidden="true"><span class="pm__time">9:41</span><span class="pm__island"></span><span class="pm__sys">${PM_I.signal}${PM_I.wifi}${PM_I.battery}</span></div>
          <div class="pm__head" aria-hidden="true">
            <span class="pm__round">${PM_I.menu}</span>
            <span class="pm__title"><b>Fix your finances</b><span class="pm__pill">Your book</span></span>
            <span class="pm__round">${PM_I.gear}</span>
          </div>
          <div class="pm__card">
            <div class="pm__card-head">
              <div><p class="pm__h">Ask your AI about your money</p><p class="pm__sub">Based on your book and <u>goals</u></p></div>
              <span class="pm__more" aria-hidden="true"><i></i><i></i><i></i></span>
            </div>
            <div class="pm__tiles" data-pm-tiles>
              ${qs.map((q) => `<button type="button" class="pm__tile" data-ask-q="${esc(q.q)}" aria-label="Copy the question: ${esc(q.q)}"><span class="pm__ic" aria-hidden="true">${ASK_ICONS[q.icon] || ''}</span><span class="pm__q">${esc(q.q)}</span></button>`).join('')}
            </div>
            <div class="pm__dots" role="group" aria-label="Questions" data-pm-dots>${qs.map((_, i) => `<button type="button" class="pm__dot" data-dot="${i}" aria-label="Question ${i + 1} of ${qs.length}"${i === 0 ? ' data-on aria-current="true"' : ''}></button>`).join('')}</div>
          </div>
          <div class="pm__card pm__card--cats" aria-hidden="true">
            <div class="pm__card-head"><p class="pm__h">Categories this month</p><span class="pm__more"><i></i><i></i><i></i></span></div>
            <div class="pm__ringbox">${ringSvg(s)}</div>
          </div>
        </div>
      </figure>
    </div>
  </section>`;
}

async function copyAndOpen(id, toast) {
  const a = AIS.find((x) => x.id === id);
  if (!a) return;
  const copying = copyText(a.prompt); // starts inside the tap, before the new tab takes focus
  window.open(a.url(a.prompt), '_blank', 'noopener');
  const ok = await copying;
  // GrokBot lives in its own app: offer its prompt link (fills the box, never sends). Gemini: Antigravity's prompt.
  const action = a.app
    ? { label: 'Open the app', onClick: () => { location.href = a.app(a.prompt); } }
    : a.alt
      ? { label: `${a.alt.name} prompt`, onClick: async () => {
          const ok2 = await copyText(a.alt.prompt);
          toast(ok2 ? `Copied for ${a.alt.name}. Paste it in ${a.alt.where}.` : `Paste this in ${a.alt.name}: ${a.alt.prompt}`, { tone: ok2 ? 'ok' : undefined });
        } }
      : undefined;
  toast(ok ? `Copied. Paste it into ${a.name}.` : `Open ${a.name} and paste: ${a.prompt}`, { tone: ok ? 'ok' : undefined, action });
}

/* ================================================================== mount */
export async function mountDashboard(el, opts) {
  const { book, profilePhoto, name, focusInput, toast, openSheet, navigate } = opts;
  const offs = [];
  const later = [];
  let st = book.state();
  let s = book.summary();
  const cur = () => s.currency || 'USD';
  const today = () => (s.today && s.today.date) || ymd(new Date());
  const tabKey = 'fyf:dash-tab';
  let tab = sessionStorage.getItem(tabKey) || 'month';
  const firstName = (name || '').split(/\s+/)[0];

  let viewMonth = s.month;
  el.innerHTML = `
  <div class="dash">
    <header class="dash-top">
      <a class="dash-top__logo" href="#/" aria-label="Fix your finances"><img src="/app/assets/icon-192.png" alt="" width="40" height="40"></a>
      ${aiButtons('ai-quick--top')}
      <a class="dash-top__me" href="#/settings" aria-label="Your photo and settings" data-top-avatar></a>
    </header>
    <div class="dash-nav">
      <div class="seg seg--nav" role="tablist" aria-label="Dashboard views">
        <span class="seg__thumb" aria-hidden="true"></span>
        <button class="seg__btn" role="tab" data-value="month" aria-selected="${tab === 'month'}" aria-controls="v-month">Month</button>
        <button class="seg__btn" role="tab" data-value="history" aria-selected="${tab === 'history'}" aria-controls="v-history">History</button>
        <button class="seg__btn" role="tab" data-value="taxes" aria-selected="${tab === 'taxes'}" aria-controls="v-taxes">Taxes</button>
      </div>
      ${aiButtons('ai-quick--nav')}
      <label class="pill-select dash-nav__month"><span class="sr-only">Month to show</span><select data-month-pick></select>${ICONS.chev}</label>
    </div>
    <header class="dash-head">
      <div class="dash-head__hello">
        <h1 class="t-display dash-head__title">${book.isDemo ? 'Entire bookkeeping inside your AI.' : firstName ? `Welcome, ${esc(firstName)}` : 'Welcome'}</h1>
        ${book.isDemo ? `<div class="ai-start" role="group" aria-label="Start with your AI"><span class="ai-start__label">Start with your AI</span>${AIS.map((a) => `<button type="button" class="ai-start__btn" data-ai="${a.id}" aria-label="Copy prompt and open ${a.name}">${aiLogo(a, true)}<span>${a.name}</span></button>`).join('')}</div>` : ''}
      </div>
      <form class="qa" data-dock autocomplete="off">
        <div class="qa__row">
          <div class="qa__bar">
            <span class="qa__plus" aria-hidden="true">${ICONS.pen}</span>
            <label class="sr-only" for="qa-input">Add an entry, like coffee 4</label>
            <input id="qa-input" class="qa__input" name="entry" type="text" placeholder="coffee 4" autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false" enterkeyhint="done" aria-describedby="qa-msg">
          </div>
          <label class="pill-select qa__month"><span class="sr-only">Month to show</span><select data-month-pick></select>${ICONS.chev}</label>
          <button class="btn btn--primary qa__go" type="submit">${ICONS.plus}<span>Add</span></button>
          <svg class="qa-mark" data-strike aria-hidden="true" focusable="false"><path class="qa-mark__p1" pathLength="1"/><path class="qa-mark__p2" pathLength="1"/></svg>
        </div>
        <p class="qa-note"><svg class="qa-note__arrow" viewBox="0 0 44 28" aria-hidden="true" focusable="false"><path pathLength="1" d="M41 6.5c-6.5 9.8-17.2 15.6-33.6 13.4"/><path pathLength="1" d="M14.2 13.4 7.4 19.9l8.1 3.6"/></svg><span>Just tell your AI what you spent.</span></p>
        <p class="qa__msg" id="qa-msg" role="status" aria-live="polite"></p>
      </form>
    </header>
    <section class="dash-view month" id="v-month" role="tabpanel" aria-label="This month" ${tab === 'month' ? '' : 'hidden'}></section>
    <section class="dash-view history" id="v-history" role="tabpanel" aria-label="History" ${tab === 'history' ? '' : 'hidden'}></section>
    <section class="dash-view taxes" id="v-taxes" role="tabpanel" aria-label="Taxes" ${tab === 'taxes' ? '' : 'hidden'}></section>
  </div>`;

  const $ = (q) => el.querySelector(q);
  el.addEventListener('click', (e) => { const b = e.target.closest('[data-ai]'); if (b) copyAndOpen(b.dataset.ai, toast); });
  const topAvatar = $('[data-top-avatar]');
  topAvatar.innerHTML = profilePhoto
    ? `<img src="${esc(profilePhoto === PORTRAIT ? PORTRAIT_FACE : profilePhoto)}" alt="" width="40" height="40">`
    : `<span class="avatar-initial">${esc((firstName || 'Y').charAt(0).toUpperCase())}</span>`;

  /* ---------------------------------------------------------------- views */
  const views = { month: $('#v-month'), history: $('#v-history'), taxes: $('#v-taxes') };
  const built = {};
  function show(name) {
    tab = name;
    sessionStorage.setItem(tabKey, name);
    for (const k in views) views[k].hidden = k !== name;
    if (!built[name]) built[name] = name === 'month' ? buildMonth(views.month) : name === 'history' ? buildHistory(views.history) : buildTaxes(views.taxes);
    else built[name].update?.(false);
  }
  const seg = segmented($('.seg'), show);
  offs.push(() => seg.destroy());

  /* ---------------------------------------------------------------- quick add */
  const form = $('.qa');
  const input = $('#qa-input');
  const msg = $('.qa__msg');
  let msgTimer;
  const say = (text, tone) => {
    clearTimeout(msgTimer);
    msg.textContent = text;
    msg.dataset.tone = tone || '';
    if (text) msgTimer = setTimeout(() => { msg.textContent = ''; }, tone === 'error' ? 6000 : 3200);
  };
  function addText(text) {
    const res = book.add(text);
    if (!res || res.error) {
      say(res?.error || 'Add an amount, like “coffee 4”.', 'error');
      return false;
    }
    const e = res.event;
    const amount = money(e.amount, e.currency, { sign: true });
    say('');
    toast(`Added ${e.desc || 'entry'} ${amount}${res.needsCategory ? '. Tap it to pick a category' : ''}`, {
      tone: 'ok',
      action: e.id ? { label: 'Undo', onClick: () => book.del(e.id) } : undefined,
    });
    return true;
  }
  form.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const v = input.value.trim();
    // an empty Add is answered by the red strike and "Just tell your AI", not by asking them to type (the owner, 9 Dec)
    if (!v) { if (!form.classList.contains('is-struck')) showStrike(); return; }
    if (addText(v)) input.value = '';
  });
  input.addEventListener('input', () => { if (msg.dataset.tone === 'error') say(''); });
  // The quick-add row is crossed out with a red marker (the owner, 9 Dec: "just tell your AI what you spent").
  // The stroke is built at the row's real size so it never stretches, and redrawn when the row resizes.
  const strike = $('[data-strike]');
  function drawStrike() {
    const box = strike.getBoundingClientRect();
    const w = Math.round(box.width), h = Math.round(box.height);
    if (!w || !h) return;
    const f = (n) => n.toFixed(1);
    const y0 = h * 0.6, y1 = h * 0.4; // a quick hand stroke climbs a little
    strike.setAttribute('viewBox', `0 0 ${w} ${h}`);
    strike.querySelector('.qa-mark__p1').setAttribute('d', `M6 ${f(y0)}C${f(w * 0.3)} ${f(y0 - 4)} ${f(w * 0.62)} ${f(y1 + 5)} ${w - 6} ${f(y1)}`);
    strike.querySelector('.qa-mark__p2').setAttribute('d', `M${f(w * 0.05)} ${f(y0 + 5)}C${f(w * 0.36)} ${f(y0 + 1)} ${f(w * 0.66)} ${f(y1 + 8)} ${f(w * 0.92)} ${f(y1 + 3)}`);
  }
  drawStrike();
  if ('ResizeObserver' in window) { const ro = new ResizeObserver(drawStrike); ro.observe(strike); offs.push(() => ro.disconnect()); }
  // At rest the row looks normal. A real press on the field, the month or Add draws the strike and the note;
  // typing hides them, and so do 6 s without typing; the next press draws them again. The press still does its job.
  let strikeTimer = 0;
  const hideStrike = () => { clearTimeout(strikeTimer); form.classList.remove('is-struck'); };
  function showStrike() {
    if (input.value.trim()) return; // they're already typing
    form.classList.remove('is-struck');
    void form.offsetWidth; // restart the draw on every press
    drawStrike();
    form.classList.add('is-struck');
    clearTimeout(strikeTimer);
    strikeTimer = setTimeout(hideStrike, 6000);
  }
  form.addEventListener('pointerdown', (e) => { if (e.isPrimary !== false && e.target.closest('.qa__bar, .qa__month, .qa__go')) showStrike(); });
  form.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target.closest('.qa__month, .qa__go')) showStrike(); });
  input.addEventListener('input', () => { if (input.value.trim()) hideStrike(); });
  offs.push(() => clearTimeout(strikeTimer));

  /* ---------------------------------------------------------------- month dropdown */
  function renderMonthPick() {
    let months = [];
    try { months = book.months().slice().reverse(); } catch {}
    const nowM = ymd(new Date()).slice(0, 7);
    if (!months.includes(nowM)) months.unshift(nowM);
    const html = months.map((x) => `<option value="${x}"${x === viewMonth ? ' selected' : ''}>${esc(x === nowM ? 'This month' : monthYear(x))}</option>`).join('');
    el.querySelectorAll('[data-month-pick]').forEach((sel) => { if (sel.innerHTML !== html) sel.innerHTML = html; sel.value = viewMonth; });
  }
  el.addEventListener('change', (e) => {
    const sel = e.target.closest('[data-month-pick]');
    if (!sel) return;
    viewMonth = sel.value;
    s = book.summary(viewMonth);
    renderHead();
    built.month?.update?.(true);
    if (tab !== 'month') seg.set('month');
  });

  /* ---------------------------------------------------------------- header text */
  function renderHead() {
    renderMonthPick(); // the "You can spend about $X a day" line is gone (the owner, 9 Dec): the head is the title, the AIs and quick add
  }
  renderHead();

  /* ================================================================ MONTH (pictures 1-2, in green) */
  function buildMonth(root) {
    // No trading card: the dashboard is for everyone's everyday money, not for traders (owner, 8 Dec).
    const hasTrade = false;
    root.classList.toggle('has-trade', hasTrade);
    const photo = profilePhoto;
    const isPortrait = photo === PORTRAIT;
    // The demo card shows a moving picture of the idea instead of a stock-looking portrait: /app/ui/hero-<name>.js
    // (?hero=<name> or prefs 'hero' picks one; a person's own photo from Settings always wins).
    const heroArt = isPortrait ? heroArtName() : null;
    const who = esc(firstName || 'there');
    root.innerHTML = `
      <article class="card hero card--accent ${photo && !heroArt ? 'hero--photo' : ''} ${isPortrait && !heroArt ? 'hero--demo' : ''} ${heroArt ? `hero--art hero--art-${heroArt}` : ''}" aria-label="${esc(firstName || 'Your')} month at a glance">
        ${heroArt ? `<div class="hero__art" data-hero-art aria-hidden="true"></div>` : isPortrait ? `<img class="hero__photo" src="${PORTRAIT}" srcset="${PORTRAIT_SMALL} 480w, ${PORTRAIT} 896w" sizes="(min-width: 900px) 560px, 92vw" alt="${esc(firstName || 'Alex')}, smiling in his studio" width="896" height="1120" fetchpriority="high">`
          : photo ? `<img class="hero__photo" src="${esc(photo)}" alt="Your photo">`
          : `<span class="hero__monogram" aria-hidden="true">${esc((firstName || 'Y').charAt(0).toUpperCase())}</span>`}
        <div class="hero__top">
          <div class="hero__hi">
            <p class="hero__hello">${ICONS.spark}Hello ${who}</p>
            ${book.isDemo ? `<a class="hero__demo" href="#/home">This is ${esc(firstName || 'Bodila')}’s demo book. <b>Make it yours</b></a>` : ''}
          </div>
          <a class="icon-btn hero__cam" href="#/settings" aria-label="${photo && !isPortrait ? 'Change your photo' : 'Add your photo'}">${ICONS.camera}</a>
        </div>
        <dl class="hero__strip glass glass--clear">
          <div class="hero__stat"><span class="hero__ic" aria-hidden="true">${ICONS.wallet}</span><div><dt>Left this month</dt><dd class="num" data-r="hero-left"></dd></div></div>
          <div class="hero__stat"><span class="hero__ic" aria-hidden="true">${ICONS.sun}</span><div><dt>Today</dt><dd class="num" data-r="hero-today"></dd></div></div>
          <div class="hero__stat"><span class="hero__ic" aria-hidden="true">${ICONS.out}</span><div><dt>Spent</dt><dd class="num" data-r="hero-spent"></dd></div></div>
        </dl>
      </article>

      <article class="card limits" aria-labelledby="lim-t">
        <header class="card__head">
          <h2 class="card__title" id="lim-t">Limits by category</h2>
          <label class="pill-select"><span class="sr-only">Sort categories</span>
            <select data-sort><option value="used">Most used</option><option value="spent">Biggest spend</option><option value="name">A to Z</option></select>${ICONS.chev}
          </label>
        </header>
        <ul class="lims" role="list" data-lims></ul>
        <div class="lims__foot"><p class="t-meta" data-lims-rest></p><button type="button" class="btn btn--ghost btn--sm" data-more hidden></button></div>
      </article>

      <article class="card spend" data-spend></article>

      <article class="card streak" aria-labelledby="cal-t">
        <header class="card__head">
          <h2 class="card__title" id="cal-t">Spending calendar</h2>
          <button type="button" class="icon-btn icon-btn--line" data-go="history" aria-label="Open history">${ICONS.arrow}</button>
        </header>
        <div class="kpi"><p class="kpi__big num" data-free></p><p class="kpi__cap">no-spend days<br>this month</p></div>
        <div class="cal" data-cal role="img"></div>
      </article>

      <article class="card saved" aria-labelledby="sv-t">
        <header class="card__head">
          <div class="card__name"><span class="chip-ic" aria-hidden="true">${ICONS.piggy}</span><h2 class="card__title" id="sv-t">Savings</h2></div>
          <p class="saved__delta" data-delta></p>
        </header>
        <div class="kpi"><p class="kpi__big num" data-r="net"></p><span class="kpi__unit" data-cur></span></div>
        <p class="kpi__cap kpi__cap--below" data-net-cap></p>
        <div class="mini" data-mini aria-hidden="true"></div>
        <dl class="saved__stats">
          <div><dt>Savings rate</dt><dd class="num" data-rate></dd></div>
          <div><dt>Tax set-aside</dt><dd class="num" data-r="tax"></dd></div>
          <div><dt>Goals reached</dt><dd class="num" data-goalpct></dd></div>
        </dl>
      </article>

      <article class="card recent" aria-labelledby="rc-t">
        <header class="card__head">
          <div class="card__name"><span class="chip-ic" aria-hidden="true">${ICONS.clock}</span><h2 class="card__title" id="rc-t">Recent</h2></div>
          <button type="button" class="icon-btn icon-btn--line icon-btn--plus" data-focus-add aria-label="Add an entry">${ICONS.plus}</button>
        </header>
        <ul class="entries" role="list" data-recent></ul>
        <button type="button" class="btn btn--ghost btn--sm recent__all" data-go="history">View all entries</button>
      </article>

      <article class="card goals" aria-labelledby="gl-t">
        <header class="card__head">
          <div class="card__name"><span class="chip-ic" aria-hidden="true">${ICONS.target}</span><h2 class="card__title" id="gl-t">Goals</h2></div>
          <span class="card__aside" data-goals-aside></span>
        </header>
        <div class="kpi"><p class="kpi__big num" data-r="saved"></p><span class="kpi__unit">saved</span></div>
        <p class="kpi__cap kpi__cap--below" data-goals-cap></p>
        <ul class="glist" role="list" data-goals></ul>
      </article>

      ${hasTrade ? `
      <article class="card trade" aria-labelledby="trade-t">
        <header class="card__head">
          <div class="card__name"><span class="chip-ic" aria-hidden="true">${ICONS.trend}</span><h2 class="card__title" id="trade-t">Trading</h2></div>
          <span class="card__aside">after fees</span>
        </header>
        <p class="kpi__big num trade__fig" data-r="trade"></p>
        <p class="trade__sub t-meta" data-trade-sub></p>
        <div class="trade__curve" data-curve aria-hidden="true"></div>
      </article>` : ''}

      ${promptSection(s, st)}
    `;

    const q = (sel) => root.querySelector(sel);
    const R = {};
    root.querySelectorAll('[data-r]').forEach((n) => {
      const k = n.dataset.r;
      R[k] = ['hero-left', 'hero-today', 'hero-spent', 'tax', 'trade', 'net', 'saved', 'spent'].includes(k) ? moneyRoll(n, k === 'spent' || k === 'saved' || k === 'net' || k === 'tax' || k.startsWith('hero')) : roll(n);
    });
    root.addEventListener('click', (e) => {
      const go = e.target.closest('[data-go]');
      if (go) seg.set(go.dataset.go);
      if (e.target.closest('[data-focus-add]')) { input.focus(); input.scrollIntoView?.({ block: 'nearest' }); }
    });
    // the phone pops up once it is in view; its question tiles copy a ready prompt each
    const pm = q('[data-pm]');
    // visible by default: only "armed" (hidden) while still below the fold, so it never stays an empty box
    if (!reducedMotion() && 'IntersectionObserver' in window && pm.getBoundingClientRect().top > innerHeight) {
      pm.classList.add('is-armed');
      const io = new IntersectionObserver((es) => { if (es.some((x) => x.isIntersecting)) { pm.classList.add('is-in'); io.disconnect(); } }, { threshold: 0.1 });
      io.observe(pm);
      const safety = setTimeout(() => pm.classList.add('is-in'), 4000); // observer never fired: show anyway
      offs.push(() => { io.disconnect(); clearTimeout(safety); });
    }
    // The questions strip: swipe on touch, drag or shift-wheel with a mouse, tap a dot to jump.
    // The dots follow the first question in view; the strip nudges once when it first shows, so it reads as swipeable.
    // Phones: the hero is sized so its stat strip ends above the quick-add dock; that needs the real top of the
    // card, which moves with the header (the demo's "Start with your AI" row, fonts, wrapping).
    const heroEl = q('.hero');
    const setHeroTop = () => { if (heroEl && document.contains(heroEl)) document.documentElement.style.setProperty('--hero-top', Math.round(heroEl.getBoundingClientRect().top + window.scrollY) + 'px'); };
    setHeroTop();
    document.fonts?.ready?.then(setHeroTop);
    addEventListener('resize', setHeroTop);
    offs.push(() => removeEventListener('resize', setHeroTop));
    const artEl = q('[data-hero-art]');
    if (artEl) {
      import(`/app/ui/hero-${heroArt}.js`)
        .then((m) => m.mountHeroArt(artEl, { book, toast, reducedMotion: reducedMotion() }))
        .then((off) => { if (typeof off === 'function') offs.push(off); })
        .catch((e) => { console.warn('hero art', heroArt, e); artEl.closest('.hero')?.classList.add('hero--art-missing'); });
    }
    const pmTiles = q('[data-pm-tiles]'), pmDots = q('[data-pm-dots]');
    const pmStep = () => { const t = pmTiles.firstElementChild; return t ? t.getBoundingClientRect().width + parseFloat(getComputedStyle(pmTiles).columnGap || '0') : 1; };
    const pmIndex = () => {
      const max = pmTiles.scrollWidth - pmTiles.clientWidth;
      return pmTiles.scrollLeft >= max - 2 ? pmTiles.children.length - 1 : Math.round(pmTiles.scrollLeft / pmStep());
    };
    const pmMark = () => {
      const i = pmIndex();
      [...pmDots.children].forEach((d, k) => { d.toggleAttribute('data-on', k === i); if (k === i) d.setAttribute('aria-current', 'true'); else d.removeAttribute('aria-current'); });
    };
    let pmRaf = 0;
    pmTiles.addEventListener('scroll', () => { cancelAnimationFrame(pmRaf); pmRaf = requestAnimationFrame(pmMark); }, { passive: true });
    pmTiles.addEventListener('scrollend', pmMark); // the last position, where a browser skips the final scroll event
    pmDots.addEventListener('click', (e) => {
      const d = e.target.closest('[data-dot]');
      if (d) pmTiles.scrollTo({ left: Number(d.dataset.dot) * pmStep(), behavior: reducedMotion() ? 'auto' : 'smooth' });
    });
    // mouse drag (touch already swipes natively)
    let drag = null, dragged = false;
    pmTiles.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'mouse' || e.button !== 0) return;
      drag = { x: e.clientX, left: pmTiles.scrollLeft, id: e.pointerId }; dragged = false;
    });
    pmTiles.addEventListener('pointermove', (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const dx = e.clientX - drag.x;
      if (!dragged && Math.abs(dx) > 6) { dragged = true; pmTiles.setPointerCapture(e.pointerId); pmTiles.classList.add('is-dragging'); }
      if (dragged) pmTiles.scrollLeft = drag.left - dx;
    });
    const pmEnd = () => {
      if (!drag) return;
      const was = dragged; drag = null;
      pmTiles.classList.remove('is-dragging');
      if (was) pmTiles.scrollTo({ left: Math.round(pmTiles.scrollLeft / pmStep()) * pmStep(), behavior: reducedMotion() ? 'auto' : 'smooth' });
      setTimeout(() => { dragged = false; }, 0);
    };
    pmTiles.addEventListener('pointerup', pmEnd);
    pmTiles.addEventListener('pointercancel', pmEnd);
    pmTiles.addEventListener('click', async (e) => {
      if (dragged) { e.preventDefault(); e.stopPropagation(); return; }
      const b = e.target.closest('[data-ask-q]');
      if (!b) return;
      const ok = await copyText(askPrompt(b.dataset.askQ));
      toast(ok ? 'Copied the question. Paste it into your AI.' : 'Could not copy. Long-press the question to copy it.', { tone: ok ? 'ok' : 'error' });
    }, true);
    if ('IntersectionObserver' in window && !reducedMotion()) {
      const hint = new IntersectionObserver((entries) => {
        if (!entries.some((x) => x.isIntersecting)) return;
        hint.disconnect();
        setTimeout(() => {
          if (pmTiles.scrollLeft > 0) return;
          pmTiles.classList.add('is-nudging'); // no snapping while it peeks, or it would land on question 2
          pmTiles.scrollTo({ left: pmStep() * 0.45, behavior: 'smooth' });
          setTimeout(() => pmTiles.scrollTo({ left: 0, behavior: 'smooth' }), 650);
          setTimeout(() => { pmTiles.classList.remove('is-nudging'); pmMark(); }, 1400);
        }, 900);
      }, { threshold: 0.8 });
      hint.observe(pmTiles);
      offs.push(() => hint.disconnect());
    }

    let sortBy = 'used';
    let showAll = false;
    q('[data-sort]').addEventListener('change', (e) => { sortBy = e.target.value; drawLimits(false); });
    q('[data-more]').addEventListener('click', () => { showAll = !showAll; drawLimits(false); });

    const spend = createSpendCard(q('[data-spend]'), { money, moneyRoll, roll });
    offs.push(() => spend.destroy());

    const recentList = q('[data-recent]');
    const known = new Set();
    const entries = entryList(recentList, { onOpen: openFix, onDelete: deleteWithUndo });

    function update(animate = true) {
      const c = cur();
      R['hero-left'].set(s.left, c, animate);
      R['hero-today'].set(s.today ? s.today.spent : 0, c, animate);
      R['hero-spent'].set(s.spent, c, animate);
      q('[data-r="hero-left"]').classList.toggle('is-neg', s.left < 0);
      drawLimits(animate);
      spend.update({ s, st, today: today() });
      drawCalendar();
      drawSavings(animate);
      drawGoals(animate);
      if (s.trading && q('[data-r="trade"]')) drawTrade(animate);
      const ring = q('.pm__ringbox');
      if (ring) ring.innerHTML = ringSvg(s);
      const ops = (s.recent || []).slice(0, 4);
      entries.render(ops, known);
      ops.forEach((o) => known.add(o.id));
    }

    /* -------- limits: dark icon tile, name, thin bar, big thin % used (picture 1's pathway) */
    function drawLimits(animate) {
      const c = cur();
      let list = categoriesWithLimits(st, s.month).map((x) => {
        const b = s.byCategory.find((y) => y.id === x.id && y.type === 'expense');
        return { ...x, amount: b ? b.amount : 0, r: x.limit > 0 ? (b ? b.amount : 0) / x.limit : 0 };
      });
      list.sort(sortBy === 'name' ? (a, b) => a.name.localeCompare(b.name) : sortBy === 'spent' ? (a, b) => b.amount - a.amount : (a, b) => b.r - a.r);
      const host = q('[data-lims]');
      const more = q('[data-more]');
      const cap = 5;
      const shown = showAll ? list : list.slice(0, cap);
      more.hidden = list.length <= cap;
      more.textContent = showAll ? 'Show fewer' : `Show all ${list.length}`;
      if (!list.length) { host.innerHTML = '<li class="empty">No limits yet. Ask Claude: “set a 260 limit for eating out”.</li>'; return; }
      host.innerHTML = shown.map((x) => {
        const over = x.r > 1;
        return `
        <li class="lim ${over ? 'is-over' : ''}" aria-label="${esc(`${x.name}: ${money(x.amount, c)} of ${money(x.limit, c)}, ${Math.round(x.r * 100)}% used${over ? `, ${money(x.amount - x.limit, c)} over` : ''}`)}">
          <span class="tile" aria-hidden="true">${catIcon(x.id, x.name)}</span>
          <div class="lim__mid">
            <p class="lim__name"><span>${esc(x.name)}</span><span class="lim__amt num">${money(x.amount, c, { whole: true })} of ${money(x.limit, c, { whole: true })}</span></p>
            <span class="lim__bar"><i style="--f:${animate && !reducedMotion() ? 0 : Math.min(1, x.r).toFixed(3)}" data-f="${Math.min(1, x.r).toFixed(3)}"></i></span>
          </div>
          <p class="lim__pct num" aria-hidden="true">${Math.round(x.r * 100)}%</p>
        </li>`;
      }).join('');
      if (animate && !reducedMotion()) requestAnimationFrame(() => requestAnimationFrame(() => host.querySelectorAll('.lim__bar i').forEach((b, i) => { b.style.transitionDelay = `${120 + i * 70}ms`; b.style.setProperty('--f', b.dataset.f); })));
      const rest = s.byCategory.filter((x) => x.type === 'expense' && x.limit == null);
      q('[data-lims-rest]').textContent = rest.length ? `No limit: ${rest.map((x) => `${x.name} ${money(x.amount, c, { whole: true })}`).join(', ')}` : '';
    }

    /* -------- calendar: big "N d" no-spend days, a month of rounded cells with tiny category icons */
    function drawCalendar() {
      const m = s.month, n = daysIn(m);
      const daily = s.daily || [];
      const tDate = s.isCurrent ? today() : null;
      const top = new Map();
      for (const o of st.ops || []) {
        if (o.amount >= 0 || o.date.slice(0, 7) !== m) continue;
        const cur0 = top.get(o.date);
        const amt = Math.abs(o.amount);
        if (!cur0 || amt > cur0.amt) top.set(o.date, { amt, cat: o.cat, name: (st.categories?.[o.cat] || {}).name || o.desc });
      }
      const firstDow = (asDate(m + '-01').getDay() + 6) % 7;
      const prevN = new Date(+m.slice(0, 4), +m.slice(5, 7) - 1, 0).getDate();
      const cells = [];
      for (const w of ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']) cells.push(`<span class="cal__wd">${w.slice(0, 2)}</span>`);
      for (let i = firstDow; i > 0; i--) cells.push(`<span class="cal__d is-other"><b>${prevN - i + 1}</b></span>`);
      let free = 0;
      for (let dd = 1; dd <= n; dd++) {
        const date = `${m}-${pad(dd)}`;
        const rec = daily[dd - 1];
        let cls = '', icon = '', label = `${monthName(m, 'short')} ${dd}`;
        if (!rec) cls = 'is-future';
        else if (rec.spent === 0) { cls = 'is-free'; free++; icon = ICONS.check; label += ': no spending'; }
        else { const t = top.get(date); icon = t ? catIcon(t.cat || '', t.name || '') : ''; label += `: ${money(rec.spent, cur())}`; }
        if (date === tDate) cls += ' is-today';
        cells.push(`<span class="cal__d ${cls}" title="${esc(label)}"><b>${dd}</b>${icon ? `<i aria-hidden="true">${icon}</i>` : ''}</span>`);
      }
      let k = 1;
      while ((cells.length - 7) % 7 !== 0) cells.push(`<span class="cal__d is-other"><b>${k++}</b></span>`);
      const cal = q('[data-cal]');
      cal.innerHTML = cells.join('');
      q('[data-free]').textContent = `${free} d`;
      const big = daily.reduce((a, x) => (x.spent > a.spent ? x : a), { spent: 0, date: '' });
      cal.setAttribute('aria-label', `${monthName(m)}: ${free} no-spend ${free === 1 ? 'day' : 'days'} so far${big.spent ? `, the biggest day was ${monthName(m, 'short')} ${+big.date.slice(8, 10)} at ${money(big.spent, cur())}` : ''}.`);
    }

    /* -------- savings: kept this month, the running total with a glowing end, three small stats */
    function drawSavings(animate) {
      const c = cur();
      R.net.set(s.net, c, animate);
      q('[data-r="net"]').classList.toggle('neg', s.net < 0);
      q('[data-cur]').textContent = c;
      q('[data-net-cap]').textContent = `${s.net < 0 ? 'more out than in' : 'kept'} in ${monthName(s.month)}`;
      const rate = s.savingsRate;
      q('[data-rate]').textContent = rate == null ? '—' : `${Math.round(rate * 100)}%`;
      R.tax.set(s.taxReserve, c, animate);
      const goals = (s.goals || []).filter((g) => g.target > 0);
      q('[data-goalpct]').textContent = goals.length ? `${goals.filter((g) => g.pct >= 1).length} of ${goals.length}` : '—';
      const delta = q('[data-delta]');
      const prevRate = s.prev && s.prev.income > 0 ? s.prev.net / s.prev.income : null;
      if (rate != null && prevRate != null) {
        const pts = Math.round((rate - prevRate) * 100);
        delta.className = `saved__delta ${pts > 0 ? 'pos' : pts < 0 ? 'neg' : ''}`;
        delta.innerHTML = `<b class="num">${Math.round(rate * 100)}%</b><span>${pts > 0 ? 'up' : pts < 0 ? 'down' : 'same'} from ${Math.round(prevRate * 100)}% in ${esc(monthName(s.prev.month, 'short'))}</span>`;
      } else { delta.className = 'saved__delta'; delta.innerHTML = '<span>first month</span>'; }
      // running total of what was kept, day by day
      let run = 0;
      const series = (s.daily || []).map((x) => (run += x.income - x.spent));
      const box = q('[data-mini]');
      if (series.length < 2) { box.innerHTML = ''; return; }
      const W = 300, H = 92;
      const lo = Math.min(0, ...series), hi = Math.max(0, ...series), span = hi - lo || 1;
      const pts = series.map((v, i) => [(i / Math.max(1, series.length - 1)) * (W - 8) + 4, 10 + (1 - (v - lo) / span) * (H - 20)]);
      const zero = 10 + (1 - (0 - lo) / span) * (H - 20);
      const [ex, ey] = pts[pts.length - 1];
      box.innerHTML = `
        <div class="mini__y"><span style="top:${((10 / H) * 100).toFixed(1)}%">${esc(compact(hi, c))}</span><span style="top:${((zero / H) * 100).toFixed(1)}%">${esc(compact(0, c))}</span></div>
        <div class="mini__plot ${animate && !reducedMotion() ? 'is-drawing' : ''}">
          <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">
            <line x1="0" x2="${W}" y1="10" y2="10" class="mini__grid"/>
            <line x1="0" x2="${W}" y1="${zero.toFixed(1)}" y2="${zero.toFixed(1)}" class="mini__zero"/>
            <path d="${smoothPath(pts)}" class="mini__line" vector-effect="non-scaling-stroke"/>
          </svg>
          <span class="mini__end" style="left:${((ex / W) * 100).toFixed(2)}%;top:${((ey / H) * 100).toFixed(2)}%"></span>
        </div>`;
    }

    /* -------- goals: total saved, then each goal with its jar, a bar and x / y */
    function drawGoals(animate) {
      const c = cur();
      const goals = (s.goals || []).filter((g) => g.target > 0);
      const host = q('[data-goals]');
      const saved = goals.reduce((a, g) => a + (g.currency === c ? g.saved : 0), 0);
      const target = goals.reduce((a, g) => a + (g.currency === c ? g.target : 0), 0);
      R.saved.set(saved, c, animate);
      q('[data-goals-aside]').textContent = goals.length ? `${goals.length} active` : '';
      q('[data-goals-cap]').textContent = goals.length ? `of ${money(target, c, { whole: true })} across ${goals.length} ${goals.length === 1 ? 'goal' : 'goals'}` : '';
      if (!goals.length) { host.innerHTML = '<li class="empty">No goals yet. Ask Claude: “save 4,000 for a trip by May”.</li>'; return; }
      host.innerHTML = goals.map((g) => {
        const by = g.by ? `by ${asDate(g.by + (g.by.length === 7 ? '-01' : '')).toLocaleDateString('en-US', { month: 'short', year: 'numeric' })}` : 'no date set';
        const tone = g.pct >= 1 ? 'is-done' : g.pct < 0.34 ? 'is-low' : '';
        return `
        <li class="gl ${tone}" aria-label="${esc(g.name)}: ${money(g.saved, g.currency)} of ${money(g.target, g.currency)}, ${pct(g.pct)}">
          <span class="gl__av" aria-hidden="true"><img src="/app/assets/obj-jar-320.webp" alt="" width="40" height="40" loading="lazy"></span>
          <div class="gl__txt"><p class="gl__name">${esc(g.name)}</p><p class="gl__sub t-meta">${esc(by)}</p></div>
          <div class="gl__prog">
            <span class="gl__bar"><i style="--f:${Math.max(0.02, g.pct).toFixed(3)}"></i></span>
            <span class="gl__pct num">${pct(g.pct)}</span>
            <span class="gl__xy num t-meta">${money(g.saved, g.currency, { whole: true })} / ${money(g.target, g.currency, { whole: true })}</span>
          </div>
        </li>`;
      }).join('');
    }

    /* -------- trading: result after fees and the equity curve */
    function drawTrade(animate) {
      const t = s.trading, c = cur();
      R.trade.set(t.net, c, animate);
      q('[data-r="trade"]').classList.toggle('pos', t.net > 0);
      q('[data-r="trade"]').classList.toggle('neg', t.net < 0);
      const decided = t.wins + t.losses;
      q('[data-trade-sub]').innerHTML = `Fees <span class="num">${money(t.fees, c)}</span>. ${decided ? `${t.wins} of ${decided} closed trades in profit.` : `${t.trades} ${t.trades === 1 ? 'trade' : 'trades'} this month, none closed yet.`}`;
      const pts = t.curve || [];
      const box = q('[data-curve]');
      if (pts.length < 2) { box.innerHTML = tradeMonths(c); return; }
      const W = 300, H = 96, vals = pts.map((p) => p.value);
      const lo = Math.min(0, ...vals), hi = Math.max(0, ...vals), span = hi - lo || 1;
      const xy = pts.map((p, i) => [((i / (pts.length - 1)) * (W - 12)) + 4, H - 8 - ((p.value - lo) / span) * (H - 20)]);
      const zero = H - 8 - ((0 - lo) / span) * (H - 20);
      const [ex, ey] = xy[xy.length - 1];
      box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">
        <line x1="0" x2="${W}" y1="${zero.toFixed(1)}" y2="${zero.toFixed(1)}" class="curve__zero"/>
        <path d="${smoothPath(xy)}" class="curve__line" vector-effect="non-scaling-stroke"/>
      </svg><span class="mini__end" style="left:${(ex / W) * 100}%;top:${(ey / H) * 100}%"></span>`;
    }

    // Result after fees for each month that had trades (last 6), when this month alone is too thin for a curve.
    function tradeMonths(c) {
      let months = [];
      try { months = book.months().slice(-6); } catch {}
      const rows = months.map((m) => { let x = null; try { x = book.summary(m).trading; } catch {} return { m, v: x ? x.net : null }; }).filter((r) => r.v !== null);
      if (rows.length < 2) return '';
      const topV = Math.max(1, ...rows.map((r) => Math.abs(r.v)));
      return `<p class="trade__cap t-meta">After fees, by month</p><div class="tbars">${rows.map((r) => `
        <div class="tbar ${r.v < 0 ? 'is-neg' : ''} ${r.m === s.month ? 'is-now' : ''}">
          <span class="tbar__v num">${money(r.v, c, { whole: true, sign: true })}</span>
          <span class="tbar__track"><i style="transform: scaleY(${Math.max(0.02, Math.abs(r.v) / topV).toFixed(3)})"></i></span>
          <span class="tbar__m">${monthName(r.m, 'short')}</span>
        </div>`).join('')}</div>`;
    }

    update(true);
    if (!reducedMotion()) root.classList.add('is-entering');
    requestAnimationFrame(() => requestAnimationFrame(() => root.classList.remove('is-entering')));
    return { update };
  }

  /* ================================================================ HISTORY */
  function buildHistory(root) {
    root.innerHTML = `
      <div class="hist">
        <article class="card hist__months" aria-labelledby="hm-t">
          <header class="card__head"><h2 class="card__title" id="hm-t">Months</h2><span class="card__aside" data-hm-aside></span></header>
          <ul class="months" role="list" data-months></ul>
        </article>
        <article class="card hist__list" aria-labelledby="hl-t">
          <header class="card__head hist__head">
            <h2 class="card__title" id="hl-t" data-hl-title></h2>
            <label class="hist__search">
              <span class="sr-only">Search entries</span>
              ${ICONS.search}
              <input class="input" type="search" placeholder="Search coffee, rent, client" data-q enterkeyhint="search" autocomplete="off">
            </label>
          </header>
          <dl class="hist__sum" data-hsum></dl>
          <div data-hlist></div>
        </article>
      </div>`;
    const q = (sel) => root.querySelector(sel);
    let month = s.month;
    let query = '';
    const qInput = q('[data-q]');
    qInput.addEventListener('input', () => { query = qInput.value.trim().toLowerCase(); renderList(); });
    q('[data-months]').addEventListener('click', (e) => {
      const b = e.target.closest('[data-m]');
      if (!b) return;
      month = b.dataset.m;
      renderMonths();
      renderList();
    });

    function renderMonths() {
      let months = [];
      try { months = book.months().slice().reverse(); } catch {}
      if (!months.includes(s.month)) months.unshift(s.month);
      const c = cur();
      const rows = months.map((m) => { let x; try { x = book.summary(m); } catch { x = null; } return { m, x }; });
      const maxSpent = Math.max(1, ...rows.map((r) => (r.x ? r.x.spent : 0)));
      q('[data-hm-aside]').textContent = `${months.length} ${months.length === 1 ? 'month' : 'months'}`;
      q('[data-months]').innerHTML = rows.map(({ m, x }) => `
        <li><button type="button" class="month-row" data-m="${m}" aria-pressed="${m === month}">
          <span class="month-row__name">${esc(monthYear(m))}</span>
          <span class="month-row__bar" aria-hidden="true"><i style="--f:${x ? Math.max(0.02, x.spent / maxSpent) : 0}"></i></span>
          <span class="month-row__spent num">${x ? money(x.spent, c, { whole: true }) : '—'}</span>
          <span class="month-row__in num">${x ? `in ${money(x.income, c, { whole: true })}` : ''}</span>
        </button></li>`).join('');
    }

    function opsFor() {
      const all = (st.ops || []).slice().reverse();
      const cats = st.categories || {};
      const withNames = (o) => ({ ...o, catName: o.catName || (o.cat ? (cats[o.cat] ? cats[o.cat].name : o.cat) : '') });
      if (query) return all.map(withNames).filter((o) => `${o.desc} ${o.catName} ${o.note || ''} ${o.acc || ''}`.toLowerCase().includes(query)).slice(0, 200);
      return all.filter((o) => o.date.slice(0, 7) === month).map(withNames);
    }

    function renderList() {
      const c = cur();
      let x = null;
      try { x = book.summary(month); } catch {}
      q('[data-hl-title]').textContent = query ? 'Search results' : monthYear(month);
      q('[data-hsum]').innerHTML = query || !x ? '' : `
        <div><dt>Spent</dt><dd class="num">${money(x.spent, c)}</dd></div>
        <div><dt>Income</dt><dd class="num">${money(x.income, c)}</dd></div>
        <div><dt>Net</dt><dd class="num ${x.net < 0 ? 'neg' : 'pos'}">${money(x.net, c, { sign: true })}</dd></div>
        <div><dt>Left</dt><dd class="num ${x.left < 0 ? 'neg' : ''}">${money(x.left, c)}</dd></div>`;
      const ops = opsFor();
      const host = q('[data-hlist]');
      if (!ops.length) {
        host.innerHTML = `<p class="empty">${query ? `Nothing matches “${esc(query)}”.` : 'No entries this month yet. Type one in the box above.'}</p>`;
        return;
      }
      const groups = new Map();
      for (const o of ops) { if (!groups.has(o.date)) groups.set(o.date, []); groups.get(o.date).push(o); }
      host.innerHTML = [...groups].map(([d, list]) => `
        <section class="day">
          <h3 class="day__title"><span>${esc(dayLabel(d, today()))}</span><span class="num">${money(list.reduce((a, o) => a + (o.amountMain ?? (o.currency === c ? o.amount : 0)), 0), c, { sign: true })}</span></h3>
          <ul class="entries" role="list" data-day="${d}"></ul>
        </section>`).join('');
      host.querySelectorAll('[data-day]').forEach((ul) => entryList(ul, { onOpen: openFix, onDelete: deleteWithUndo, showDate: false }).render(groups.get(ul.dataset.day), null));
    }

    function update() { renderMonths(); renderList(); }
    update();
    return { update };
  }

  /* ================================================================ TAXES */
  function buildTaxes(root) {
    root.innerHTML = '<div class="taxes__grid"><p class="empty">Working out your estimate…</p></div>';
    const grid = root.firstElementChild;
    async function update() {
      const p = st.profile || {};
      const country = (p.tax_country || p.country || '').toUpperCase();
      const year = +(today().slice(0, 4));
      const c = cur();
      let rep = null, err = null;
      try {
        const eng = await import('/engine/index.js');
        if (!country) err = 'Your book has no tax country yet. Ask Claude: “I pay taxes in Germany”.';
        else if (eng.taxRules && !eng.taxRules(country)) err = `Tax rules for ${country} are not in the app yet. The monthly set-aside still works.`;
        else rep = eng.taxEstimate(st, country, year);
      } catch (e) {
        console.warn('tax estimate failed', e);
        err = 'The tax estimate could not be worked out right now. Your book is fine.';
      }
      const reserve = `
        <article class="card tx-reserve">
          <img class="tax__obj" src="${TAX_OBJ}" alt="" width="112" height="112" loading="lazy">
          <header class="card__head"><h2 class="card__title">Set aside from income</h2></header>
          <p class="t-figure num">${money(s.taxReserve, c)}</p>
          <p class="t-meta">${Math.round(s.taxReservePct)}% of this month’s taxable income in ${esc(monthName(s.month))}. Move it to savings so tax time is calm.</p>
        </article>`;
      if (!rep) {
        grid.innerHTML = `
          <article class="card tx-main"><header class="card__head"><h2 class="card__title">Tax estimate</h2><span class="badge badge--muted">Estimate, not tax advice</span></header>
          <p class="tx-note">${esc(err || 'No estimate yet.')}</p></article>${reserve}`;
        return;
      }
      const rc = rep.currency || c;
      const period = rep.period ? `${asDate(rep.period.from).toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' })} to ${asDate(rep.period.to).toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' })}` : String(year);
      const rows = (rep.classes || []).map((k) => `
        <tr>
          <th scope="row">${esc(k.kind.charAt(0).toUpperCase() + k.kind.slice(1))}${k.verified ? '' : ' <span class="badge badge--warn">Not verified</span>'}</th>
          <td class="num">${money(k.gains, rc)}</td>
          <td class="num">${money(-Math.abs(k.losses), rc)}</td>
          <td class="num">${money(k.taxable, rc)}</td>
          <td class="num">${typeof k.rate === 'number' ? pct(k.rate, k.rate * 100 % 1 ? 1 : 0) : esc(k.rate ?? '—')}</td>
          <td class="num tx-tax">${money(k.tax, rc)}</td>
        </tr>
        ${k.note || k.source ? `<tr class="tx-sub"><td colspan="6">${esc(k.note || '')}${k.source ? ` <a href="${esc(k.source)}" target="_blank" rel="noopener">Source</a>` : ''}</td></tr>` : ''}`).join('');
      grid.innerHTML = `
        <article class="card tx-main" aria-labelledby="tx-t">
          <header class="card__head"><h2 class="card__title" id="tx-t">Tax on trading in ${year}</h2>
            <span class="tx-badges"><span class="badge badge--muted">${esc(rep.disclaimer || 'Estimate, not tax advice.')}</span>${rep.verified ? '' : '<span class="badge badge--warn">Not verified</span>'}</span>
          </header>
          <p class="tx-total t-hero num">${money(rep.total, rc)}</p>
          <p class="t-meta">${esc(country)} rules, ${esc(period)}.</p>
          ${rows ? `<div class="tx-table-wrap"><table class="tx-table">
            <thead><tr><th scope="col">Kind</th><th scope="col">Gains</th><th scope="col">Losses</th><th scope="col">Taxable</th><th scope="col">Rate</th><th scope="col">Tax</th></tr></thead>
            <tbody>${rows}</tbody></table></div>` : '<p class="tx-note">No sales or futures results this tax year, so nothing to estimate yet.</p>'}
        </article>
        ${reserve}
        ${rep.filing ? `<article class="card tx-file"><header class="card__head"><h2 class="card__title">Filing</h2></header>
          <p>${esc(rep.filing.form || '')}${rep.filing.deadline ? `, due ${esc(rep.filing.deadline)}` : ''}.</p>
          ${rep.filing.url ? `<a class="btn btn--sm" href="${esc(rep.filing.url)}" target="_blank" rel="noopener">Official page</a>` : ''}</article>` : ''}`;
    }
    update();
    return { update };
  }

  /* ================================================================ entries: tap to fix, swipe to delete */
  function entryList(ul, { onOpen, onDelete }) {
    let suppressClick = false;
    ul.addEventListener('click', (e) => {
      const row = e.target.closest('.entry__main');
      if (!row || suppressClick) return;
      onOpen(row.closest('.entry').__op);
    });
    // swipe left: the row follows the finger; past 35% of its width or a quick flick deletes it
    let g = null;
    ul.addEventListener('pointerdown', (e) => {
      const main = e.target.closest('.entry__main');
      if (!main || e.button > 0) return;
      g = { main, li: main.closest('.entry'), x: e.clientX, y: e.clientY, dx: 0, on: false, t: performance.now(), v: 0, lx: e.clientX, lt: performance.now(), id: e.pointerId };
    });
    ul.addEventListener('pointermove', (e) => {
      if (!g || e.pointerId !== g.id) return;
      const dx = e.clientX - g.x, dy = e.clientY - g.y;
      if (!g.on) {
        if (Math.abs(dx) < 10 || Math.abs(dx) < Math.abs(dy)) { if (Math.abs(dy) > 10) g = null; return; }
        g.on = true;
        g.main.setPointerCapture(e.pointerId);
        g.main.style.transition = 'none';
        g.li.classList.add('is-swiping');
      }
      const now = performance.now();
      g.v = (e.clientX - g.lx) / Math.max(1, now - g.lt);
      g.lx = e.clientX; g.lt = now;
      g.dx = dx > 0 ? Math.sqrt(dx) * 2 : dx;
      g.main.style.transform = `translateX(${g.dx}px)`;
      g.li.style.setProperty('--reveal', Math.min(1, -g.dx / 90));
    });
    const end = () => {
      if (!g) return;
      const { main, li, dx, on, v } = g;
      g = null;
      if (!on) return;
      suppressClick = true;
      setTimeout(() => (suppressClick = false), 60);
      main.style.transition = '';
      li.classList.remove('is-swiping');
      if (dx < -li.offsetWidth * 0.35 || v < -0.6) {
        main.style.transform = 'translateX(-105%)';
        li.classList.add('is-leaving');
        setTimeout(() => onDelete(li.__op), reducedMotion() ? 0 : 200);
      } else {
        main.style.transform = '';
        li.style.setProperty('--reveal', 0);
      }
    };
    ul.addEventListener('pointerup', end);
    ul.addEventListener('pointercancel', end);
    ul.addEventListener('keydown', (e) => {
      if ((e.key === 'Delete' || e.key === 'Backspace') && e.target.closest('.entry__main')) { e.preventDefault(); onDelete(e.target.closest('.entry').__op); }
    });

    return {
      render(ops, known) {
        const c = cur();
        if (!ops.length) { ul.innerHTML = '<li class="empty">Nothing yet this month. Type “coffee 4” above.</li>'; return; }
        ul.replaceChildren(...ops.map((o) => {
          const li = document.createElement('li');
          li.className = 'entry' + (known && known.size && !known.has(o.id) ? ' is-new' : '');
          li.__op = o;
          const amt = o.amountMain != null && o.currency !== c ? `${money(o.amount, o.currency, { sign: true })}` : money(o.amount, o.currency || c, { sign: true });
          const when = o.date === today() ? (o.time || 'Today') : `${dayLabel(o.date, today())}${o.time ? ', ' + o.time : ''}`;
          li.innerHTML = `
            <span class="entry__del" aria-hidden="true">${ICONS.trash}<span>Delete</span></span>
            <button type="button" class="entry__main" aria-label="${esc(`${o.desc || 'Entry'}, ${amt}, ${o.catName || 'no category'}, ${when}. Press to fix, Delete to remove.`)}">
              <span class="entry__when" aria-hidden="true"><b>${esc(o.time || '—')}</b><span>${esc(o.date === today() ? 'Today' : asDate(o.date).toLocaleDateString('en-US', { day: 'numeric', month: 'short' }))}</span></span>
              <span class="entry__ic" aria-hidden="true">${entryIcon(o, st)}</span>
              <span class="entry__txt"><span class="entry__desc">${esc(o.desc || 'Entry')}</span><span class="entry__meta">${esc(o.catName || 'No category')}</span></span>
              <span class="entry__amt num ${o.amount > 0 ? 'pos' : ''}">${esc(amt)}</span>
            </button>`;
          return li;
        }));
        requestAnimationFrame(() => requestAnimationFrame(() => ul.querySelectorAll('.is-new').forEach((n) => n.classList.remove('is-new'))));
      },
    };
  }

  function deleteWithUndo(op) {
    if (!op || !op.id) return;
    book.del(op.id);
    toast(`Deleted ${op.desc || 'entry'}`, {
      action: {
        label: 'Undo',
        onClick: () => {
          const { type, date, time, amount, currency, desc, cat, acc, note } = op;
          book.addEvent({ type: type || 'op', date, time, amount, currency, desc, cat, acc, note });
        },
      },
    });
  }

  function openFix(op) {
    if (!op) return;
    const c = op.currency || cur();
    const d = decimalsOf(c);
    const cats = Object.values(st.categories || {}).filter((x) => (op.amount < 0 ? x.type === 'expense' : x.type === 'income'));
    const form = h(`
      <form class="fix" novalidate>
        <div class="fix__amount">
          <label class="field">
            <span class="field__label">Amount, ${esc(c)}</span>
            <input class="input fix__num num" name="amount" inputmode="decimal" enterkeyhint="done" value="${(Math.abs(op.amount) / 10 ** d).toFixed(Math.min(d, 2))}" autocomplete="off">
          </label>
          <div class="seg fix__dir" role="tablist" aria-label="Money out or in">
            <span class="seg__thumb" aria-hidden="true"></span>
            <button type="button" class="seg__btn" role="tab" data-value="out" aria-selected="${op.amount <= 0}">Spent</button>
            <button type="button" class="seg__btn" role="tab" data-value="in" aria-selected="${op.amount > 0}">Received</button>
          </div>
        </div>
        <label class="field"><span class="field__label">Description</span><input class="input" name="desc" value="${esc(op.desc || '')}" autocomplete="off" enterkeyhint="done"></label>
        <fieldset class="fix__cats">
          <legend class="field__label">Category</legend>
          <div class="fix__chips">${cats.map((x) => `<button type="button" class="chip" data-cat="${esc(x.id)}" aria-pressed="${x.id === op.cat}">${esc(x.name)}</button>`).join('') || '<span class="t-meta">No categories in this book yet.</span>'}</div>
        </fieldset>
        <p class="fix__err" role="alert"></p>
        <div class="fix__actions">
          <button type="button" class="btn btn--danger" data-del>${ICONS.trash} Delete entry</button>
          <button type="submit" class="btn btn--primary">Save changes</button>
        </div>
      </form>`);
    let dir = op.amount > 0 ? 'in' : 'out';
    let cat = op.cat || '';
    const close = openSheet(form, { title: 'Fix entry' });
    const dseg = segmented(form.querySelector('.fix__dir'), (v) => (dir = v));
    form.querySelector('.fix__chips').addEventListener('click', (e) => {
      const b = e.target.closest('[data-cat]');
      if (!b) return;
      cat = b.getAttribute('aria-pressed') === 'true' ? '' : b.dataset.cat;
      form.querySelectorAll('[data-cat]').forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.cat === cat)));
    });
    form.querySelector('[data-del]').addEventListener('click', () => { dseg.destroy(); close(); deleteWithUndo(op); });
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const raw = form.amount.value.replace(/\s/g, '').replace(',', '.');
      const val = Number(raw);
      if (!raw || !isFinite(val) || val <= 0) { form.querySelector('.fix__err').textContent = 'Type the amount as a number, like 4.50.'; form.amount.focus(); return; }
      const minor = Math.round(val * 10 ** d) * (dir === 'in' ? 1 : -1);
      const fields = {};
      if (minor !== op.amount) fields.amount = { minor, currency: c };
      const desc = form.desc.value.trim();
      if (desc && desc !== (op.desc || '')) fields.desc = desc;
      if (cat !== (op.cat || '') && cat) fields.cat = cat;
      dseg.destroy();
      close();
      if (Object.keys(fields).length) { book.fix(op.id, fields); toast('Saved', { tone: 'ok' }); }
    });
  }

  /* ---------------------------------------------------------------- live updates */
  show(tab);
  const off = book.on('change', () => {
    st = book.state();
    s = book.summary(viewMonth);
    renderHead();
    for (const k in built) if (k === tab || k === 'month') built[k].update?.(true);
    for (const k in built) if (k !== tab && k !== 'month') delete built[k]; // rebuilt fresh when opened again
  });
  offs.push(off);

  // No autofocus on load (the owner, 9 Dec): the red strike on the quick-add row answers a real press only.

  return () => {
    offs.forEach((f) => { try { f(); } catch {} });
    later.forEach(clearTimeout);
  };
}
