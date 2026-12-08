// The math behind every calculator on /tools/. Pure functions, no DOM: the pages import them, and so does
// check.mjs (node site/tools/_shared/check.mjs). Money that is summed or shown exactly runs through the engine
// (integer minor units); projections with growth use floats and are rounded to minor units at the end.
import { toMinor, fromMinor, formatMoney, decimals, fifo, taxEstimate, createRates } from '../../../engine/index.js';

export { toMinor, fromMinor, formatMoney, decimals };

const DAY = 864e5;
const round2 = (x) => Math.round(x * 100) / 100;
/** major-unit float -> minor int for `cur` */
export const minorOf = (x, cur) => Math.round(Number(x || 0) * 10 ** decimals(cur));
/** major-unit float -> "$1,234.56" through the engine formatter */
export const money = (x, cur, opts) => formatMoney(minorOf(x, cur), cur, opts);

/* ------------------------------------------------------------------ number input parsing */
/** "1 200,50" / "1,200.50" / "4,5" / "$90k" -> 1200.5 / 1200.5 / 4.5 / 90000; '' or junk -> NaN */
export function parseNum(v) {
  if (typeof v === 'number') return v;
  let s = String(v ?? '').trim().replace(/[\s  ']/g, '').replace(/^[$€£₴₹]|[$€£₴₹]$/g, '').replace(/%$/, '');
  if (!s) return NaN;
  let mult = 1;
  const k = /^([-+]?[\d.,]+)([kmKM])$/.exec(s);
  if (k) { s = k[1]; mult = /k/i.test(k[2]) ? 1e3 : 1e6; }
  const lastDot = s.lastIndexOf('.'), lastComma = s.lastIndexOf(',');
  if (lastDot > -1 && lastComma > -1) {
    if (lastComma > lastDot) s = s.replace(/\./g, '').replace(',', '.');
    else s = s.replace(/,/g, '');
  } else if (lastComma > -1) {
    s = /^[-+]?\d{1,3}(,\d{3})+$/.test(s) ? s.replace(/,/g, '') : s.replace(',', '.');
  } else if ((s.match(/\./g) || []).length > 1) {
    s = s.replace(/\./g, '');
  }
  if (!/^[-+]?(\d+\.?\d*|\.\d+)$/.test(s)) return NaN;
  const n = Number(s) * mult;
  // past ~a trillion a double stops holding cents, and the answer would look exact when it is not: treat as not a usable number
  return Math.abs(n) > 1e13 ? NaN : n;
}
/** the decimal string form of a typed number, for exact engine math ("0,25" -> "0.25") */
export function decStr(v) {
  const n = parseNum(v);
  if (!Number.isFinite(n)) return null;
  const s = String(v).trim().replace(/[\s ']/g, '');
  const clean = s.includes(',') && !s.includes('.') && !/^\d{1,3}(,\d{3})+$/.test(s) ? s.replace(',', '.') : s.replace(/,/g, '');
  return /^[-+]?(\d+\.?\d*|\.\d+)$/.test(clean) ? clean.replace(/^\+/, '') : String(n);
}

const pad = (n) => String(n).padStart(2, '0');
export const isoDate = (d) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
/** "2025-01-10", "2025-01-10T12:00Z", "10.01.2025", "10/01/2025" (day first), "2025/01/10" -> "2025-01-10" | null */
export function parseDate(s) {
  s = String(s || '').trim().replace(/^"|"$/g, '');
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(s);
  if (m) return valid(+m[1], +m[2], +m[3]);
  m = /^(\d{1,2})[./-](\d{1,2})[./-](\d{4})/.exec(s);
  if (m) {
    let d = +m[1], mo = +m[2];
    if (mo > 12 && d <= 12) [d, mo] = [mo, d]; // 01/31/2025 written month first
    return valid(+m[3], mo, d);
  }
  return null;
}
function valid(y, m, d) {
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCMonth() === m - 1 ? isoDate(dt) : null;
}
export const days = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / DAY);
export function addMonths(iso, n) {
  const d = new Date(iso + 'T00:00:00Z');
  const day = d.getUTCDate();
  d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + n);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, last));
  return isoDate(d);
}
export const monthName = (iso) => new Date(iso + 'T00:00:00Z').toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
export const dayName = (iso) => new Date(iso + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

/* ------------------------------------------------------------------ CSV */
/** Split text into rows of cells. Detects the delimiter (tab, semicolon, comma), keeps quoted cells whole. */
export function parseCSV(text) {
  const lines = String(text || '').replace(/^﻿/, '').split(/\r?\n/).filter((l) => l.trim());
  if (!lines.length) return { rows: [], delim: ',' };
  const sample = lines.slice(0, 8).join('\n');
  const count = (c) => (sample.match(new RegExp(c === '\t' ? '\t' : '\\' + c, 'g')) || []).length;
  const delim = count('\t') >= lines.slice(0, 8).length ? '\t' : count(';') >= lines.slice(0, 8).length ? ';' : ',';
  const rows = [];
  let row = [], cell = '', q = false;
  const text2 = lines.join('\n') + '\n';
  for (let i = 0; i < text2.length; i++) {
    const c = text2[i];
    if (q) {
      if (c === '"' && text2[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === delim) { row.push(cell.trim()); cell = ''; }
    else if (c === '\n') { row.push(cell.trim()); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  return { rows, delim };
}

/* ================================================================== 1. crypto tax */
const SIDE = { buy: 'BUY', b: 'BUY', bought: 'BUY', long: 'BUY', sell: 'SELL', s: 'SELL', sold: 'SELL', short: 'SELL' };
const QUOTES = ['USDT', 'USDC', 'BUSD', 'FDUSD', 'DAI', 'USD', 'EUR', 'GBP', 'UAH', 'INR', 'BGN', 'BTC', 'ETH'];
function baseOfPair(sym) {
  const s = String(sym || '').toUpperCase().replace(/[^A-Z0-9/\-_]/g, '');
  const parts = s.split(/[/\-_]/).filter(Boolean);
  if (parts.length === 2) return { asset: parts[0], quote: parts[1] };
  for (const qc of QUOTES) if (s.length > qc.length + 1 && s.endsWith(qc)) return { asset: s.slice(0, -qc.length), quote: qc };
  return { asset: s, quote: null };
}

/**
 * Trades typed or pasted, one per line: "2025-01-10 buy 0.5 BTC 42000 fee 12" (date, side, quantity, asset, price,
 * optional fee in the price currency), or an exchange CSV with a header row (Date, Side/Type, Pair/Asset, Quantity,
 * Price, Fee). Returns { trades: [{date, side, asset, qty, price, fee, line}], errors: [{line, text, why}], quote }.
 */
export function parseTrades(text) {
  const { rows } = parseCSV(text);
  const out = [], errors = [];
  let quote = null;
  if (!rows.length) return { trades: out, errors, quote };
  const head = rows[0].map((h) => h.toLowerCase());
  const col = (re) => head.findIndex((h) => re.test(h));
  const isHeader = head.some((h) => /date|time/.test(h)) && head.some((h) => /side|type|direction|buy/.test(h)) && head.some((h) => /price/.test(h));
  if (isHeader) {
    const c = { date: col(/date|time/), side: col(/side|type|direction/), asset: col(/pair|symbol|asset|market|coin|instrument/), qty: col(/qty|quantity|amount|size|filled|executed|volume/), price: col(/price/), fee: col(/fee|commission/) };
    rows.slice(1).forEach((r, i) => {
      const lineNo = i + 2;
      const date = parseDate(r[c.date]);
      const side = SIDE[String(r[c.side] || '').toLowerCase().trim()];
      const pair = baseOfPair(r[c.asset]);
      const qty = decStr(r[c.qty]), price = decStr(r[c.price]);
      const fee = c.fee > -1 ? decStr(String(r[c.fee] || '0').replace(/[A-Za-z]+/g, '')) : null;
      if (!date || !side || !pair.asset || !qty || !price) { errors.push({ line: lineNo, text: r.join(', '), why: !date ? 'no date' : !side ? 'not buy or sell' : 'missing quantity or price' }); return; }
      if (pair.quote && !quote) quote = pair.quote;
      out.push({ date, side, asset: pair.asset, qty: abs(qty), price: abs(price), fee: fee && Number(fee) ? abs(fee) : null, line: lineNo });
    });
    return { trades: out, errors, quote };
  }
  String(text).split(/\r?\n/).forEach((raw, i) => {
    const line = raw.replace(/#.*$/, '').trim();
    if (!line) return;
    const toks = line.split(/[\s,;\t|@]+/).filter(Boolean);
    let date = null, side = null, asset = null, fee = null;
    const nums = [];
    for (let k = 0; k < toks.length; k++) {
      const t = toks[k];
      const low = t.toLowerCase();
      if (!date && parseDate(t)) { date = parseDate(t); continue; }
      if (/^\d{1,2}:\d{2}(:\d{2})?$/.test(t)) continue;
      if (!side && SIDE[low]) { side = SIDE[low]; continue; }
      if (low === 'fee' || low === 'fees' || low === 'commission') { const f = decStr(toks[k + 1]); if (f != null) { fee = f; k++; } continue; }
      if (/^[a-z][a-z0-9]{1,11}([/-][a-z]{2,5})?$/i.test(t) && !asset) { const p = baseOfPair(t); asset = p.asset; if (p.quote && !quote) quote = p.quote; continue; }
      const n = decStr(t.replace(/^[$€£₴₹]/, ''));
      if (n != null) nums.push(n);
    }
    if (fee == null && nums.length >= 3) fee = nums[2];
    if (!date || !side || !asset || nums.length < 2) {
      errors.push({ line: i + 1, text: raw.trim(), why: !date ? 'no date (use 2025-01-31)' : !side ? 'say buy or sell' : !asset ? 'no coin name' : 'needs a quantity and a price' });
      return;
    }
    out.push({ date, side, asset, qty: abs(nums[0]), price: abs(nums[1]), fee: fee && Number(fee) ? abs(fee) : null, line: i + 1 });
  });
  return { trades: out, errors, quote };
}
const abs = (d) => String(d).replace(/^-/, '');

/** turn parsed trades into the book's trade events (FORMAT.md `trade` lines) */
export function tradeEvents(trades, priceCur) {
  return trades.map((t, i) => ({
    type: 'trade', line: t.line || i + 1, date: t.date, time: null, side: t.side, asset: t.asset.toUpperCase(),
    qty: t.qty, price: { value: t.price, currency: priceCur }, fee: t.fee ? { value: t.fee, currency: priceCur } : null,
    acc: 'tools', class: 'crypto', id: 't' + i,
  }));
}

/** the tax year a date falls in, for a year that starts on MM-DD */
export function taxYearOf(date, yearStart = '01-01') {
  const y = +date.slice(0, 4);
  return date.slice(5) >= yearStart ? y : y - 1;
}
export function taxYearLabel(year, yearStart = '01-01') {
  return yearStart === '01-01' ? String(year) : `${year}-${String((year + 1) % 100).padStart(2, '0')}`;
}

/**
 * Estimate crypto tax. rules: engine CountryRules; fx: { table?, manual? } for createRates.
 * Returns the engine TaxReport plus { byAsset: [{asset, gain}], unmatched: [asset], sales }.
 */
export function cryptoTax({ trades, priceCur, rules, year, fx = {} }) {
  const events = tradeEvents(trades, priceCur);
  const rates = createRates(fx.table || null, fx.manual || []);
  const state = { trades: events, pnls: [], rates };
  const report = taxEstimate(state, rules.code, year, { rules });
  const per = report.period;
  const { realized } = fifo(events);
  const inYear = realized.filter((e) => per && e.sellDate >= per.from && e.sellDate <= per.to);
  const byAsset = new Map();
  for (const e of inYear) if (e.gain) byAsset.set(e.asset, (byAsset.get(e.asset) || 0) + e.gain.minor);
  return {
    ...report,
    byAsset: [...byAsset.entries()].map(([asset, gain]) => ({ asset, gain, currency: priceCur })).sort((a, b) => Math.abs(b.gain) - Math.abs(a.gain)),
    unmatched: [...new Set(inYear.filter((e) => e.unmatched).map((e) => e.asset))],
    sales: new Set(inYear.map((e) => e.sellId)).size,
  };
}

/* ================================================================== 2. find subscriptions */
/** guess which columns hold the date, the amount and the description */
export function guessColumns(rows) {
  const head = rows[0] || [];
  const body = rows.slice(1, 40);
  const width = Math.max(...rows.slice(0, 40).map((r) => r.length));
  const score = (i, test) => body.filter((r) => test(r[i])).length / Math.max(1, body.length);
  const byName = (re) => head.findIndex((h) => re.test(String(h).toLowerCase()));
  let date = byName(/date|время|дата|booking|posted|completed|started/);
  let amount = byName(/amount|sum|сума|сумма|value|debit|paid out|money out/);
  let desc = byName(/desc|merchant|payee|name|details|narrative|reference|details|опис|описание|counterparty|memo/);
  const cols = [...Array(width).keys()];
  if (date < 0) date = cols.sort((a, b) => score(b, (v) => !!parseDate(v)) - score(a, (v) => !!parseDate(v)))[0];
  if (amount < 0) amount = cols.filter((i) => i !== date).sort((a, b) => score(b, (v) => Number.isFinite(parseNum(v))) - score(a, (v) => Number.isFinite(parseNum(v))))[0];
  if (desc < 0) desc = cols.filter((i) => i !== date && i !== amount).sort((a, b) => avgLen(b) - avgLen(a))[0];
  function avgLen(i) { return body.reduce((s, r) => s + (Number.isFinite(parseNum(r[i])) ? 0 : String(r[i] || '').length), 0); }
  const hasHeader = !parseDate(head[date]) && !Number.isFinite(parseNum(head[amount]));
  const amounts = body.map((r) => parseNum(r[amount])).filter(Number.isFinite);
  const neg = amounts.filter((a) => a < 0).length;
  return { date, amount, desc, hasHeader, spendSign: neg >= amounts.length * 0.3 ? -1 : 1 };
}

/** "CARD PAYMENT TO NETFLIX.COM 4029357733 ON 12 MAR" -> "netflix com" */
export function merchantKey(desc) {
  let s = String(desc || '').toLowerCase();
  s = s.replace(/\b(card payment to|card payment|payment to|pos purchase|pos|purchase|debit card|visa|mastercard|contactless|direct debit|dd|recurring|subscription|paypal \*|sq \*|tst\*)\b/g, ' ');
  s = s.replace(/\bon \d{1,2} [a-z]{3}\b/g, ' ').replace(/\d+/g, ' ').replace(/[^a-zа-яіїєґ ]+/gi, ' ').replace(/\s+/g, ' ').trim();
  return s.split(' ').slice(0, 3).join(' ');
}
const tidyName = (desc) => String(desc || '').replace(/\s{2,}/g, ' ').replace(/[*#]+/g, ' ').replace(/\b\d{5,}\b/g, '').trim().slice(0, 40);

const CADENCES = [
  { id: 'weekly', label: 'Weekly', min: 5, max: 9, perYear: 52 },
  { id: 'monthly', label: 'Monthly', min: 26, max: 35, perYear: 12 },
  { id: 'quarterly', label: 'Every 3 months', min: 84, max: 98, perYear: 4 },
  { id: 'yearly', label: 'Yearly', min: 350, max: 380, perYear: 1 },
];
const median = (a) => { const s = [...a].sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

/**
 * Find repeating charges. rows: cell arrays; map: { date, amount, desc, hasHeader, spendSign }.
 * Returns { subs: [{name, key, cadence, amount (minor), yearly (minor), count, last, next}], total (minor), scanned, from, to }.
 */
export function findSubscriptions(rows, map, cur = 'USD') {
  const body = map.hasHeader ? rows.slice(1) : rows;
  const tx = [];
  for (const r of body) {
    const date = parseDate(r[map.date]);
    const n = parseNum(r[map.amount]);
    if (!date || !Number.isFinite(n)) continue;
    const spend = n * map.spendSign;
    if (spend <= 0) continue;
    const key = merchantKey(r[map.desc]);
    if (!key) continue;
    tx.push({ date, minor: minorOf(spend, cur), key, desc: r[map.desc] });
  }
  tx.sort((a, b) => (a.date < b.date ? -1 : 1));
  const groups = new Map();
  for (const t of tx) { if (!groups.has(t.key)) groups.set(t.key, []); groups.get(t.key).push(t); }
  const subs = [];
  for (const [key, list] of groups) {
    if (list.length < 2) continue;
    // the most common amount band: charges within 12% of the median amount
    const med = median(list.map((t) => t.minor));
    const same = list.filter((t) => Math.abs(t.minor - med) <= Math.max(med * 0.12, 50));
    if (same.length < 2 || same.length < list.length * 0.6) continue;
    const gaps = same.slice(1).map((t, i) => days(same[i].date, t.date)).filter((g) => g > 0);
    if (!gaps.length) continue;
    const g = median(gaps);
    const cad = CADENCES.find((c) => g >= c.min && g <= c.max);
    if (!cad) continue;
    const regular = gaps.filter((x) => x >= cad.min * 0.8 && x <= cad.max * 1.2).length;
    if (regular < gaps.length * 0.7) continue;
    if (cad.id === 'weekly' && same.length < 3) continue;
    const amount = Math.round(median(same.map((t) => t.minor)));
    const last = same[same.length - 1].date;
    subs.push({
      key, name: tidyName(same[same.length - 1].desc), cadence: cad.label, cadenceId: cad.id, amount,
      yearly: amount * cad.perYear, count: same.length, last,
      next: cad.id === 'weekly' ? isoDate(new Date(Date.parse(last) + 7 * DAY)) : addMonths(last, cad.id === 'monthly' ? 1 : cad.id === 'quarterly' ? 3 : 12),
    });
  }
  subs.sort((a, b) => b.yearly - a.yearly);
  return { subs, total: subs.reduce((s, x) => s + x.yearly, 0), scanned: tx.length, from: tx[0]?.date || null, to: tx[tx.length - 1]?.date || null };
}

/** a believable 4-month statement for "Try a sample statement" (names are invented) */
export function sampleStatement(today = '2026-12-08') {
  const end = Date.parse(today);
  const rows = [['Date', 'Description', 'Amount']];
  const push = (iso, d, a) => rows.push([iso, d, a.toFixed(2)]);
  const monthly = [['Streamly', -15.49, 3], ['Tunebox Premium', -11.99, 9], ['CloudBox storage 200 GB', -2.99, 14], ['Ironworks Gym', -39.0, 1], ['Rent Maple Court', -1450.0, 1], ['Phone plan Volt Mobile', -25.0, 21], ['Lingo app', -12.99, 26]];
  for (let m = 0; m < 4; m++) {
    for (const [d, a, day] of monthly) {
      const dt = new Date(end); dt.setUTCDate(1); dt.setUTCMonth(dt.getUTCMonth() - m); dt.setUTCDate(day);
      if (dt.getTime() <= end) push(isoDate(dt), d, a);
    }
    const pay = new Date(end); pay.setUTCDate(25); pay.setUTCMonth(pay.getUTCMonth() - m - 1);
    push(isoDate(pay), 'Salary Northwind Ltd', 3850);
  }
  for (let w = 0; w < 16; w++) push(isoDate(new Date(end - (w * 7 + 2) * DAY)), 'Daily Ledger news', -4.0);
  const shops = [['Corner Grocer', 34.2], ['Bean There Coffee', 4.6], ['Metro top-up', 20], ['Pharmacy Plus', 12.85], ['Bookshop Leaf', 18.99], ['Taxi Swift', 14.3], ['Corner Grocer', 61.75], ['Noodle Bar', 22.4]];
  for (let k = 0; k < 40; k++) { const [d, a] = shops[k % shops.length]; push(isoDate(new Date(end - ((k * 3 + 1) % 118) * DAY)), d, -(a + (k % 5) * 1.37)); }
  const [h, ...rest] = rows;
  rest.sort((a, b) => (a[0] < b[0] ? 1 : -1));
  return [h, ...rest].map((r) => r.map((c) => (/,/.test(c) ? `"${c}"` : c)).join(',')).join('\n');
}

/* ================================================================== 3. if nothing changes */
/** monthly compounding; returns per-month balances for 'now' and 'more' (saving `extra` more each month) */
export function projectSavings({ income, spend, saved, returnPct, extra, months = 60 }) {
  const r = Number(returnPct || 0) / 100 / 12;
  const flow = Number(income || 0) - Number(spend || 0);
  const now = [Number(saved || 0)], more = [Number(saved || 0)];
  let runsOut = null;
  for (let m = 1; m <= months; m++) {
    const a = now[m - 1], b = more[m - 1];
    now.push(a * (1 + (a > 0 ? r : 0)) + flow);
    more.push(b * (1 + (b > 0 ? r : 0)) + flow + Number(extra || 0));
    if (runsOut == null && now[m] < 0) runsOut = m;
  }
  const at = (y) => ({ now: round2(now[y * 12]), more: round2(more[y * 12]) });
  return { now, more, y1: at(1), y3: at(3), y5: at(5), flow, runsOut, contributed: Number(saved || 0) + flow * months };
}

/* ================================================================== 4. fee shock */
export function feeShock({ amount, monthly = 0, feePct, years, returnPct }) {
  const n = Math.round(Number(years || 0) * 12);
  const gNo = (1 + Number(returnPct || 0) / 100) ** (1 / 12);
  const gFee = ((1 + Number(returnPct || 0) / 100) * (1 - Number(feePct || 0) / 100)) ** (1 / 12);
  let a = Number(amount || 0), b = Number(amount || 0);
  const path = [{ m: 0, no: a, fee: b }];
  for (let m = 1; m <= n; m++) {
    a = a * gNo + Number(monthly || 0);
    b = b * gFee + Number(monthly || 0);
    if (m % 12 === 0 || m === n) path.push({ m, no: a, fee: b });
  }
  const lost = a - b;
  return { without: round2(a), with: round2(b), lost: round2(lost), lostPct: a > 0 ? lost / a : 0, paidIn: round2(Number(amount || 0) + Number(monthly || 0) * n), path };
}

/* ================================================================== 6. salary after tax */
// Rates per country for a single person with no extras. Every table carries its source and year; `checked`
// says whether the numbers were confirmed against that official page on 2026-12-08.
export const SALARY = {
  US: {
    name: 'United States', currency: 'USD', year: '2026', checked: true,
    scope: 'Federal income tax and FICA for a single filer with the standard deduction. No state or city tax, no 401(k).',
    source: 'https://www.irs.gov/newsroom/irs-releases-tax-inflation-adjustments-for-tax-year-2026-including-amendments-from-the-one-big-beautiful-bill',
    source2: 'https://www.ssa.gov/oact/cola/cbb.html',
  },
  UK: {
    name: 'United Kingdom', currency: 'GBP', year: '2026-27', checked: false,
    scope: 'Income tax for England, Wales and Northern Ireland plus employee National Insurance (Class 1). No pension, no student loan, no Scottish rates.',
    source: 'https://www.gov.uk/income-tax-rates', source2: 'https://www.gov.uk/national-insurance-rates-letters',
  },
  DE: {
    name: 'Germany', currency: 'EUR', year: '2026', checked: false,
    scope: 'Tax class I, no children, no church tax, statutory health insurance with the average extra rate. Income tax by the § 32a tariff, solidarity surcharge, and the employee share of pension, unemployment, health and care insurance.',
    source: 'https://www.gesetze-im-internet.de/estg/__32a.html', source2: 'https://www.bundesgesundheitsministerium.de/beitraege',
  },
  UA: {
    name: 'Ukraine', currency: 'UAH', year: '2026', checked: false,
    scope: 'An employee: 18% personal income tax and 5% military levy, both held back from the salary. The employer pays the 22% social contribution (ЄСВ) on top, so it is not taken from you.',
    source: 'https://tax.gov.ua/',
  },
  IN: {
    name: 'India', currency: 'INR', year: '2026-27', checked: false,
    scope: 'New tax regime for a salaried resident: ₹75,000 standard deduction, the 87A rebate up to ₹12 lakh of taxable income, 4% cess, surcharge above ₹50 lakh. No PF, no professional tax, no old-regime deductions.',
    source: 'https://www.incometax.gov.in/iec/foportal/help/individual/return-applicable-1',
  },
  BG: {
    name: 'Bulgaria', currency: 'EUR', year: '2026', checked: false,
    scope: 'An employee born after 1959: 13.78% social and health contributions up to the maximum insurable income, then 10% flat income tax on the rest. The 2026 pension contribution change is not confirmed here.',
    source: 'https://nra.bg/wps/portal/nra/taxes/godishen-danak-varhu-dohdite',
  },
};
const bands = (x, list) => { // list: [[upTo, rate]], last upTo = Infinity
  let tax = 0, prev = 0;
  for (const [upTo, rate] of list) { if (x > prev) tax += (Math.min(x, upTo) - prev) * rate; prev = upTo; }
  return tax;
};

/** gross yearly salary -> { net, parts: [{label, amount}], effective } in the country's currency (major units) */
export function salaryAfterTax(cc, gross) {
  const g = Math.max(0, Number(gross) || 0);
  const parts = [];
  if (cc === 'US') {
    const taxable = Math.max(0, g - 16100);
    const fed = bands(taxable, [[12400, 0.10], [50400, 0.12], [105700, 0.22], [201775, 0.24], [256225, 0.32], [640600, 0.35], [Infinity, 0.37]]);
    parts.push({ label: 'Federal income tax', amount: fed, kind: 'tax' });
    parts.push({ label: 'Social Security (6.2%)', amount: Math.min(g, 184500) * 0.062, kind: 'social' });
    parts.push({ label: 'Medicare (1.45%, +0.9% over $200,000)', amount: g * 0.0145 + Math.max(0, g - 200000) * 0.009, kind: 'social' });
  } else if (cc === 'UK') {
    const pa = Math.max(0, 12570 - Math.max(0, g - 100000) / 2);
    const taxable = Math.max(0, g - pa);
    const basicTop = 37700;
    const it = Math.min(taxable, basicTop) * 0.2 + Math.max(0, Math.min(taxable, 125140 - pa) - basicTop) * 0.4 + Math.max(0, taxable - Math.max(basicTop, 125140 - pa)) * 0.45;
    parts.push({ label: 'Income tax', amount: it, kind: 'tax' });
    parts.push({ label: 'National Insurance', amount: Math.max(0, Math.min(g, 50270) - 12570) * 0.08 + Math.max(0, g - 50270) * 0.02, kind: 'social' });
  } else if (cc === 'DE') {
    const rv = Math.min(g, 101400), kv = Math.min(g, 69750);
    const pension = rv * 0.093, unemployment = rv * 0.013, health = kv * (0.073 + 0.0145), care = kv * 0.024;
    const vorsorge = pension + kv * (0.07 + 0.0145) + care; // the deductible part (no sick-pay share)
    const zve = Math.max(0, Math.floor(g - 1230 - 36 - vorsorge));
    let est;
    if (zve <= 12348) est = 0;
    else if (zve <= 17799) { const y = (zve - 12348) / 1e4; est = (914.51 * y + 1400) * y; }
    else if (zve <= 69878) { const z = (zve - 17799) / 1e4; est = (173.10 * z + 2397) * z + 1034.87; }
    else if (zve <= 277825) est = 0.42 * zve - 11135.63;
    else est = 0.45 * zve - 19470.38;
    est = Math.floor(est);
    const soli = est <= 20350 ? 0 : Math.min(est * 0.055, (est - 20350) * 0.119);
    parts.push({ label: 'Income tax', amount: est, kind: 'tax' });
    parts.push({ label: 'Solidarity surcharge', amount: soli, kind: 'tax' });
    parts.push({ label: 'Pension insurance (9.3%)', amount: pension, kind: 'social' });
    parts.push({ label: 'Health insurance (8.75%)', amount: health, kind: 'social' });
    parts.push({ label: 'Care insurance (2.4%)', amount: care, kind: 'social' });
    parts.push({ label: 'Unemployment insurance (1.3%)', amount: unemployment, kind: 'social' });
  } else if (cc === 'UA') {
    parts.push({ label: 'Income tax (18%)', amount: g * 0.18, kind: 'tax' });
    parts.push({ label: 'Military levy (5%)', amount: g * 0.05, kind: 'tax' });
  } else if (cc === 'IN') {
    const taxable = Math.max(0, g - 75000);
    let tax = bands(taxable, [[400000, 0], [800000, 0.05], [1200000, 0.10], [1600000, 0.15], [2000000, 0.20], [2400000, 0.25], [Infinity, 0.30]]);
    if (taxable <= 1200000) tax = 0;
    else tax = Math.min(tax, taxable - 1200000); // marginal relief just above ₹12 lakh
    const sur = taxable > 20000000 ? 0.25 : taxable > 10000000 ? 0.15 : taxable > 5000000 ? 0.10 : 0;
    parts.push({ label: 'Income tax', amount: tax, kind: 'tax' });
    if (sur) parts.push({ label: `Surcharge (${sur * 100}%)`, amount: tax * sur, kind: 'tax' });
    parts.push({ label: 'Health and education cess (4%)', amount: tax * (1 + sur) * 0.04, kind: 'tax' });
  } else if (cc === 'BG') {
    const social = Math.min(g, 2111.64 * 7 + 2300 * 5) * 0.1378;
    parts.push({ label: 'Social and health insurance (13.78%)', amount: social, kind: 'social' });
    parts.push({ label: 'Income tax (10%)', amount: (g - social) * 0.10, kind: 'tax' });
  } else return null;
  for (const p of parts) p.amount = round2(p.amount);
  const deductions = parts.reduce((s, p) => s + p.amount, 0);
  const net = round2(g - deductions);
  return { gross: g, net, monthly: round2(net / 12), parts, effective: g > 0 ? deductions / g : 0, currency: SALARY[cc].currency };
}

/* ================================================================== 7. emergency fund */
export function emergencyFund({ monthlyCosts, months, saved, monthlySaving, today = isoDate(new Date()) }) {
  const target = Number(monthlyCosts) * Number(months);
  const gap = Math.max(0, target - Number(saved || 0));
  const s = Number(monthlySaving || 0);
  const monthsToGo = gap === 0 ? 0 : s > 0 ? Math.ceil(gap / s - 1e-9) : null;
  return {
    target: round2(target), gap: round2(gap), pct: target > 0 ? Math.min(1, Number(saved || 0) / target) : 0,
    covered: Number(monthlyCosts) > 0 ? Number(saved || 0) / Number(monthlyCosts) : 0,
    monthsToGo, readyBy: monthsToGo == null ? null : addMonths(today.slice(0, 8) + '01', monthsToGo),
  };
}

/* ================================================================== 8. savings goal */
export function savingsGoal({ target, byMonth, saved, returnPct, today = isoDate(new Date()) }) {
  // months from this month to the goal month (YYYY-MM), at least 1
  const [ty, tm] = today.split('-').map(Number);
  const [gy, gm] = String(byMonth).split('-').map(Number);
  const n = (gy - ty) * 12 + (gm - tm);
  if (!(n >= 1)) return { error: 'Pick a month after this one.' };
  const T = Number(target), S = Number(saved || 0), i = Number(returnPct || 0) / 100 / 12;
  const grown = S * (1 + i) ** n;
  let pmt;
  if (grown >= T) pmt = 0;
  else pmt = i === 0 ? (T - S) / n : ((T - grown) * i) / ((1 + i) ** n - 1);
  const paid = S + pmt * n;
  return { perMonth: round2(pmt), months: n, pct: T > 0 ? Math.min(1, S / T) : 0, growth: round2(Math.max(0, T - paid)), done: grown >= T };
}

/* ================================================================== 9. debt payoff */
/**
 * debts: [{name, balance, apr, min}] in major units; extra: per month on top of the minimums.
 * Works in minor units month by month. Payments of a cleared debt roll to the next target.
 */
export function debtPlan(debts, extra, method, cur = 'USD') {
  const list = debts.map((d, i) => ({ i, name: d.name || `Debt ${i + 1}`, bal: minorOf(d.balance, cur), apr: Number(d.apr) || 0, min: minorOf(d.min, cur), paidOffMonth: null })).filter((d) => d.bal > 0);
  const budget = list.reduce((s, d) => s + d.min, 0) + minorOf(extra, cur);
  const order = [...list].sort(method === 'avalanche' ? (a, b) => b.apr - a.apr || a.bal - b.bal : (a, b) => a.bal - b.bal || b.apr - a.apr);
  const series = [list.reduce((s, d) => s + d.bal, 0)];
  let interest = 0, month = 0;
  while (list.some((d) => d.bal > 0) && month < 600) {
    month++;
    for (const d of list) if (d.bal > 0) { const it = Math.round((d.bal * d.apr) / 100 / 12); d.bal += it; interest += it; }
    let left = budget;
    for (const d of list) if (d.bal > 0) { const p = Math.min(d.min, d.bal, left); d.bal -= p; left -= p; }
    for (const d of order) { if (left <= 0) break; if (d.bal > 0) { const p = Math.min(d.bal, left); d.bal -= p; left -= p; } }
    for (const d of list) if (d.bal === 0 && d.paidOffMonth == null) d.paidOffMonth = month;
    series.push(list.reduce((s, d) => s + Math.max(0, d.bal), 0));
    if (month === 2 && series[2] >= series[0]) return { never: true, budget, interest, months: null, series, order: order.map((d) => d.name) };
  }
  if (list.some((d) => d.bal > 0)) return { never: true, budget, interest, months: null, series, order: order.map((d) => d.name) };
  return { never: false, months: month, interest, budget, series, order: [...list].sort((a, b) => a.paidOffMonth - b.paidOffMonth).map((d) => ({ name: d.name, month: d.paidOffMonth })) };
}

/* ================================================================== 10. currency converter */
/** rates: { base:'EUR', rates:{USD:1.08,...} } -> amount in `to` */
export function convertAmount(amount, from, to, table) {
  const r = (c) => (c === table.base ? 1 : table.rates[c]);
  if (r(from) == null || r(to) == null) return null;
  const rate = r(to) / r(from);
  return { value: Number(amount) * rate, rate };
}
