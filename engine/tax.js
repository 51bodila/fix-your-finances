// Yearly tax estimate from the book's trades and pnl lines. Estimate, not tax advice.
import { fifo, decimalsOf } from './fifo.js';

// fx.js and the registry are loaded softly so the engine still loads while a sibling file is missing.
let fxConvert = null;
try { ({ convert: fxConvert } = await import('./fx.js')); } catch { /* injected converter only */ }
let registry = null;
try { registry = await import('./tax/index.js'); } catch { /* rules must then be injected */ }

/** taxRules('UK') -> CountryRules | null (re-export of ./tax/index.js). */
export function taxRules(code) {
  return registry && registry.taxRules ? registry.taxRules(code) : null;
}

export const DISCLAIMER = 'Estimate, not tax advice.';
const STABLES = new Set(['USDT', 'USDC', 'DAI', 'BUSD', 'TUSD', 'FDUSD']);

function isObj(x) { return x && typeof x === 'object' && !Array.isArray(x); }
function deepMerge(a, b) {
  if (!isObj(b)) return a;
  const out = { ...a };
  for (const k of Object.keys(b)) out[k] = isObj(b[k]) && isObj(a ? a[k] : null) ? deepMerge(a[k], b[k]) : b[k];
  return out;
}
function rnd(x) { // half-even to integer
  const f = Math.floor(x), d = x - f;
  if (d > 0.5 + 1e-12) return f + 1;
  if (d < 0.5 - 1e-12) return f;
  return f % 2 === 0 ? f : f + 1;
}
const pad = (n) => String(n).padStart(2, '0');

function period(year, yearStart) {
  const [mm, dd] = (yearStart || '01-01').split('-').map(Number);
  const from = `${year}-${pad(mm)}-${pad(dd)}`;
  const end = new Date(Date.UTC(year + 1, mm - 1, dd) - 86400000);
  const to = `${end.getUTCFullYear()}-${pad(end.getUTCMonth() + 1)}-${pad(end.getUTCDate())}`;
  return { from, to };
}

export function effectiveRules(rules, year) {
  const by = rules.byYear && (rules.byYear[year] || rules.byYear[String(year)]);
  return by ? deepMerge(rules, by) : rules;
}

export function taxEstimate(state, country, year, opts = {}) {
  year = Number(year);
  const base = opts.rules || taxRules(country);
  const code = String(country || '').toUpperCase();
  if (!base) {
    return { country: code, year, currency: null, period: null, classes: [], total: 0, verified: false,
      filing: null, missingRates: [], unsupported: true, disclaimer: DISCLAIMER };
  }
  const rules = effectiveRules(base, year);
  const cur = rules.currency;
  const per = period(year, rules.yearStart);
  const conv = opts.convert || fxConvert;
  const missing = new Set();
  let excluded = 0;

  const toRules = (minor, from, date) => {
    if (!minor) return 0;
    if (from === cur) return minor;
    let r = conv ? conv(minor, from, cur, date, state && state.rates) : null;
    if (r == null && STABLES.has(from) && conv) {
      // stablecoin without its own rate: treat as 1 USD
      const usd = Math.round(minor / 10 ** (decimalsOf(from) - decimalsOf('USD')));
      r = cur === 'USD' ? usd : conv(usd, 'USD', cur, date, state && state.rates);
    } else if (r == null && STABLES.has(from) && cur === 'USD') {
      r = Math.round(minor / 10 ** (decimalsOf(from) - 2));
    }
    if (r == null) { missing.add(`${from}/${cur} ${date}`); return null; }
    return typeof r === 'number' ? r : r.minor;
  };

  // 1) collect realized items in the period
  const items = []; // { kind, gain (rules-currency minor), holdingDays }
  const { realized } = fifo((state && state.trades) || []);
  for (const e of realized) {
    if (e.sellDate < per.from || e.sellDate > per.to) continue;
    const p = toRules(e.proceeds.minor, e.proceeds.currency, e.sellDate);
    const c = toRules(e.cost.minor, e.cost.currency, e.buyDate || e.sellDate);
    let g = p == null || c == null ? null : p - c;
    for (const f of e.feesOther || []) {
      const x = toRules(f.minor, f.currency, e.sellDate);
      g = g == null || x == null ? null : g - x;
    }
    if (g == null) { excluded++; continue; }
    items.push({ kind: e.class || 'crypto', gain: g, days: e.unmatched ? 0 : e.holdingDays });
  }
  for (const p of (state && state.pnls) || []) {
    if (p.date < per.from || p.date > per.to) continue;
    let g = toRules(p.amount, p.currency, p.date);
    if (g != null && p.fee) {
      const f = toRules(p.fee, p.feeCurrency || p.currency, p.date);
      g = f == null ? null : g - f;
    }
    if (g == null) { excluded++; continue; }
    items.push({ kind: p.class || 'futures', gain: g, days: 0 });
  }

  // 2) group per class and bucket
  const kinds = [];
  const byKind = {};
  for (const it of items) {
    if (!byKind[it.kind]) { byKind[it.kind] = []; kinds.push(it.kind); }
    byKind[it.kind].push(it);
  }

  const income = rules.incomeRate || null;
  const rateOf = (v) => {
    if (v === 'income') return income && typeof income.rate === 'number' ? income.rate : null;
    return typeof v === 'number' ? v : null;
  };
  const allowMinor = (cfg) => Math.round((cfg.allowance || 0) * 10 ** decimalsOf(cur));

  const rows = [];
  for (const kind of kinds) {
    const cfg = rules.classes && rules.classes[kind];
    const list = byKind[kind];
    const gains = list.reduce((a, i) => a + (i.gain > 0 ? i.gain : 0), 0);
    const losses = list.reduce((a, i) => a + (i.gain < 0 ? -i.gain : 0), 0);
    if (!cfg) {
      missing.add(`class:${kind}`);
      rows.push({ kind, gains, losses, net: gains - losses, allowanceUsed: 0, taxable: 0, rate: null, tax: 0,
        verified: false, source: null, note: 'No rules for this asset class; excluded.', excluded: true });
      continue;
    }
    const longAfter = cfg.longAfterDays;
    const bucket = (i) => (longAfter != null && i.days >= longAfter ? 'long' : 'short');
    const rates = { short: rateOf(cfg.shortRate), long: rateOf(cfg.longRate) };
    // with no long rule, everything is short
    const b = { short: { pos: 0, neg: 0 }, long: { pos: 0, neg: 0 } };
    let exemptNet = 0, missingBucket = false;
    for (const it of list) {
      const k = bucket(it);
      if (rates[k] == null) { missing.add(`${kind}:${k} rate`); missingBucket = true; excluded++; continue; }
      if (rates[k] === 0) { exemptNet += it.gain; continue; }
      if (it.gain > 0) b[k].pos += it.gain; else b[k].neg += -it.gain;
    }
    const mode = cfg.lossOffset || 'class';
    let s, l, classLoss = 0;
    if (mode === 'none') { s = b.short.pos; l = b.long.pos; }
    else {
      s = b.short.pos - b.short.neg; l = b.long.pos - b.long.neg;
      if (s < 0 && l > 0) { l = Math.max(0, l + s); s = 0; }
      else if (l < 0 && s > 0) { s = Math.max(0, s + l); l = 0; }
      if (s < 0 || l < 0) { classLoss = -(Math.min(0, s) + Math.min(0, l)); s = Math.max(0, s); l = Math.max(0, l); }
    }
    rows.push({ kind, cfg, rates, gains, losses, exemptNet, s, l, classLoss, mode, lossIn: 0, missingBucket });
  }

  // cross-class loss pool for lossOffset 'all'
  let pool = rows.reduce((a, r) => a + (!r.excluded && r.mode === 'all' ? r.classLoss : 0), 0);
  for (const r of rows) {
    if (r.excluded || pool <= 0 || r.mode === 'none') continue;
    const useS = Math.min(pool, r.s); r.s -= useS; pool -= useS; r.lossIn += useS;
    const useL = Math.min(pool, r.l); r.l -= useL; pool -= useL; r.lossIn += useL;
  }

  // 3) allowance, rates, levy, surcharge
  let sharedLeft = Math.round((rules.sharedAllowance || 0) * 10 ** decimalsOf(cur));
  let total = 0;
  const classes = [];
  let verified = true;
  for (const r of rows) {
    if (r.excluded) { classes.push(r); verified = false; continue; }
    const { cfg } = r;
    let s = r.s, l = r.l, used = 0;
    // allowanceShared: one yearly allowance for all classes that say so (UK: one £3,000 for every asset), used in class order
    const A = cfg.allowanceShared ? sharedLeft : allowMinor(cfg);
    if (A > 0) {
      if (cfg.allowanceType === 'threshold') {
        if (s + l <= A) { used = s + l; s = 0; l = 0; }
      } else {
        const us = Math.min(s, A); s -= us;
        const ul = Math.min(l, A - us); l -= ul;
        used = us + ul;
      }
    }
    if (cfg.allowanceShared) sharedLeft -= used;
    const taxable = s + l;
    let tax = rnd(s * r.rates.short) + rnd(l * r.rates.long);
    const rs = r.rates.short, rl = r.rates.long;
    if (cfg.levy) tax += rnd(taxable * cfg.levy);
    if (cfg.surcharge) tax += rnd(tax * cfg.surcharge);
    total += tax;
    const usesIncome = cfg.shortRate === 'income' || cfg.longRate === 'income';
    const v = cfg.verified === true && (!usesIncome || (income && income.verified === true));
    if (!v || r.missingBucket) verified = false;
    const row = {
      kind: r.kind, gains: r.gains, losses: r.losses, net: r.gains - r.losses + (0), allowanceUsed: used,
      taxable, rate: rs == null ? null : rs, longRate: rl == null ? null : rl, tax,
      verified: v, source: cfg.source || null, note: cfg.note || '',
    };
    if (r.exemptNet) row.exemptNet = r.exemptNet;
    if (r.lossIn) row.lossFromOtherClasses = r.lossIn;
    classes.push(row);
  }

  const missingRates = [...missing];
  return {
    country: (rules.code || code).toUpperCase(), year, currency: cur, period: per, classes, total,
    verified: classes.length ? verified : true, filing: rules.filing || null, missingRates,
    excluded, disclaimer: DISCLAIMER,
  };
}

export default taxEstimate;
