// Exchange rates: a downloaded daily table plus manual `rate` lines. Nearest earlier day within 10 days.
import { decimals, pow10, divHalfEven } from './money.js';

const WINDOW = 10;
const SCALE = 18;
const up = (c) => String(c == null ? '' : c).trim().toUpperCase();
const dayNums = new Map();
function dayNum(d) {
  let n = dayNums.get(d);
  if (n === undefined) {
    const y = +d.slice(0, 4), m = +d.slice(5, 7), dd = +d.slice(8, 10);
    n = Math.round(Date.UTC(y, m - 1, dd) / 86400000);
    dayNums.set(d, n);
  }
  return n;
}

// "48.10" -> { n: 4810n, k: 2 }  (value = n / 10^k)
function parseRate(s) {
  const m = /^\s*\+?(\d*)(?:\.(\d*))?\s*$/.exec(String(s));
  if (!m || (!m[1] && !m[2])) return null;
  const frac = m[2] || '';
  return { n: BigInt((m[1] || '0') + frac), k: frac.length };
}
function fmtScaled(n, k) { // n / 10^k as trimmed decimal string
  let s = n.toString();
  if (k > 0) {
    s = s.padStart(k + 1, '0');
    const f = s.slice(s.length - k).replace(/0+$/, '');
    s = s.slice(0, s.length - k) + (f ? '.' + f : '');
  }
  return s;
}
// a / b where both are parsed rates -> decimal string with SCALE digits
function divRates(a, b) {
  if (b.n === 0n) return null;
  // (a.n / 10^a.k) / (b.n / 10^b.k) = a.n * 10^b.k / (b.n * 10^a.k)
  const num = a.n * pow10(b.k) * pow10(SCALE);
  const den = b.n * pow10(a.k);
  return fmtScaled(divHalfEven(num, den), SCALE);
}

export function createRates(table, manual = []) {
  const tbl = table && table.days ? table : { source: 'none', base: 'USD', days: {} };
  const base = up(tbl.base || 'USD');
  const days = Object.keys(tbl.days).sort();
  const parsedDay = new Map();
  const dayRate = (day, cur) => {
    if (cur === base) return { n: 1n, k: 0 };
    let p = parsedDay.get(day);
    if (!p) { p = {}; parsedDay.set(day, p); }
    if (p[cur] === undefined) {
      const raw = tbl.days[day] && tbl.days[day][cur];
      p[cur] = raw === undefined || raw === null ? null : parseRate(raw);
    }
    return p[cur];
  };

  // manual: base/quote pairs, both directions, sorted by date
  const man = new Map(); // "A>B" -> [{ date, rate:string }] sorted asc
  const addMan = (from, to, date, rate) => {
    const key = from + '>' + to;
    if (!man.has(key)) man.set(key, []);
    man.get(key).push({ date, rate });
  };
  for (const e of manual || []) {
    if (!e || !e.date || !e.base || !e.quote) continue;
    const a = up(e.base), b = up(e.quote), r = parseRate(e.rate);
    if (!r || r.n === 0n) continue;
    addMan(a, b, e.date, String(e.rate).replace(/^\+/, ''));
    addMan(b, a, e.date, divRates({ n: 1n, k: 0 }, r));
  }
  for (const list of man.values()) list.sort((x, y) => (x.date < y.date ? -1 : x.date > y.date ? 1 : 0)); // stable: later line wins on the same day

  const cache = new Map();
  function lookup(from, to, date) {
    const dn = dayNum(date);
    let oldManual = null;
    const ml = man.get(from + '>' + to);
    if (ml) {
      let best = null;
      for (let i = ml.length - 1; i >= 0; i--) {
        if (ml[i].date <= date) { best = ml[i]; break; }
      }
      if (best && dn - dayNum(best.date) <= WINDOW) return { rate: best.rate, date: best.date, source: 'manual' };
      if (best) oldManual = { rate: best.rate, date: best.date, source: 'manual' };
    }
    // table: binary search last day <= date
    let lo = 0, hi = days.length - 1, idx = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (days[mid] <= date) { idx = mid; lo = mid + 1; } else hi = mid - 1;
    }
    for (let i = idx; i >= 0 && dn - dayNum(days[i]) <= WINDOW; i--) {
      const a = dayRate(days[i], from), b = dayRate(days[i], to);
      if (!a || !b) continue;
      // rate(from -> to) = (to per base) / (from per base)
      const r = from === base ? fmtScaled(b.n, b.k) : divRates(b, a);
      if (r === null) continue;
      return { rate: r, date: days[i], source: tbl.source || 'table' };
    }
    // FORMAT: nearest earlier day. A manual rate older than the window still beats having none.
    return oldManual || null;
  }

  return {
    source: tbl.source || 'none',
    base,
    get(from, to, date) {
      const f = up(from), t = up(to);
      if (!date) return null;
      date = String(date).slice(0, 10);
      if (f === t) return { rate: '1', date, source: 'same' };
      const key = f + '>' + t + '@' + date;
      if (cache.has(key)) return cache.get(key);
      const r = lookup(f, t, date);
      cache.set(key, r);
      return r;
    },
  };
}

/** convert(minor, from, to, date, rates) -> { minor, rate, rateDate, source } | null */
export function convert(minor, from, to, date, rates) {
  const f = up(from), t = up(to);
  if (f === t) return { minor, rate: '1', rateDate: String(date).slice(0, 10), source: 'same' };
  const r = rates && rates.get ? rates.get(f, t, date) : null;
  if (!r) return null;
  const p = parseRate(r.rate);
  if (!p) return null;
  // minor * rate * 10^dt / 10^df
  const num = BigInt(Math.round(minor)) * p.n * pow10(decimals(t));
  const den = pow10(p.k) * pow10(decimals(f));
  return { minor: Number(divHalfEven(num, den)), rate: r.rate, rateDate: r.date, source: r.source };
}
