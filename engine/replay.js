// Events -> State. Reads everything first, then applies fix/del in book order, then dedupes.
import { toMinor } from './money.js';
import { createRates } from './fx.js';

const YES = /^(yes|y|true|1|on)$/i;
const NO = /^(no|n|false|0|off)$/i;

function dayNum(d) {
  return Math.round(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) / 86400000);
}
const isManual = (o) => o.src === 'app' || o.src === 'claude';

/** dedupe(events) -> { events, duplicates:[{ kept, dropped }] }. Only `op` events take part; everything else passes through. */
export function dedupe(events) {
  const dropped = new Set();
  const replace = new Map();
  const duplicates = [];

  // 1) the same bank_id twice is one op
  const byBankId = new Map();
  for (const e of events) {
    if (e.type !== 'op' || !e.bank_id) continue;
    const first = byBankId.get(e.bank_id);
    if (!first) byBankId.set(e.bank_id, e);
    else { dropped.add(e); duplicates.push({ kept: first, dropped: e }); }
  }

  // 2) a bank op and a manual op for the same money are one op
  const bankIdx = new Map(); // "amount|currency" -> bank ops
  for (const e of events) {
    if (e.type !== 'op' || e.src !== 'bank' || dropped.has(e)) continue;
    const k = e.amount + '|' + e.currency;
    (bankIdx.get(k) || bankIdx.set(k, []).get(k)).push(e);
  }
  if (bankIdx.size) {
    const taken = new Set();
    for (const m of events) {
      if (m.type !== 'op' || !isManual(m) || dropped.has(m)) continue;
      const cands = bankIdx.get(m.amount + '|' + m.currency);
      if (!cands) continue;
      const md = dayNum(m.date);
      let best = null, bestGap = 99;
      for (const b of cands) {
        if (taken.has(b)) continue;
        if (m.acc && b.acc && m.acc !== b.acc) continue;
        const gap = Math.abs(dayNum(b.date) - md);
        if (gap <= 1 && gap < bestGap) { best = b; bestGap = gap; }
      }
      if (!best) continue;
      taken.add(best);
      const cur = replace.get(best) || best;
      const merged = { ...cur };
      if (!merged.cat && m.cat) merged.cat = m.cat;
      if (!merged.desc && m.desc) merged.desc = m.desc;
      replace.set(best, merged);
      dropped.add(m);
      duplicates.push({ kept: merged, dropped: m });
    }
  }
  const out = [];
  for (const e of events) {
    if (dropped.has(e)) continue;
    out.push(replace.get(e) || e);
  }
  return { events: out, duplicates };
}

function parsePct(v) {
  if (v == null || v === '') return 0;
  const s = String(v).trim();
  const n = parseFloat(s.replace('%', ''));
  if (!Number.isFinite(n)) return 0;
  if (s.endsWith('%')) return n / 100;
  return n > 1 ? n / 100 : n;
}

// "60000 UAH" or "60000" -> { minor, currency }
function moneyField(v, fallbackCur) {
  const m = /^\s*([+-]?(?:\d+(?:\.\d+)?|\.\d+))\s*([A-Za-z][A-Za-z0-9]{1,9})?\s*$/.exec(String(v));
  if (!m) return null;
  const currency = (m[2] || fallbackCur).toUpperCase();
  return { minor: toMinor(m[1], currency), currency };
}

// stable sort by date + time (day-only lines count as 00:00); the key is built once per item
function sortWhen(list) {
  const keyed = list.map((x, i) => ({ k: x.date + ' ' + (x.time || '00:00'), i, x }));
  keyed.sort((a, b) => (a.k < b.k ? -1 : a.k > b.k ? 1 : a.i - b.i));
  return keyed.map((o) => o.x);
}

function applyFix(item, fields) {
  for (const k in fields) {
    const v = fields[k];
    switch (k) {
      case 'amount':
        item.currency = v.currency;
        item.amount = item.type === 'transfer' ? Math.abs(v.minor) : v.minor;
        break;
      case 'to_amount': if (item.type === 'transfer') { item.toAmount = Math.abs(v.minor); item.toCurrency = v.currency; } break;
      case 'date': item.date = v; break;
      case 'time': item.time = v; break;
      case 'desc': item.desc = v; break;
      case 'cat': item.cat = v; break;
      case 'acc': item.acc = v; break;
      case 'note': item.note = v; break;
      case 'bank_id': item.bank_id = v; break;
      case 'class': item.class = v; break;
      case 'goal': item.goal = v; break;
      case 'qty': if (item.type === 'trade') item.qty = v; break;
      case 'side': if (item.type === 'trade') item.side = v; break;
      case 'price': if (item.type === 'trade') item.price = v; break;
      case 'from': case 'to': if (item.type === 'transfer') item[k] = v; break;
      case 'fee':
        if (item.type === 'trade') item.fee = v;
        else if (item.type === 'transfer' || item.type === 'pnl') { item.fee = toMinor(v.value, v.currency); item.feeCurrency = v.currency; }
        break;
    }
  }
  // a date given without a time keeps the time; a date change on a day-only line stays day-only
}

export function replay(events, opts = {}) {
  const profileFields = {};
  const accRaw = new Map(), catRaw = new Map(), goalRaw = new Map();
  const rules = [], budgetEvents = [], balances = [], summaries = [], rateEvents = [], unknown = [];
  const items = new Map(); // id -> index in `all`
  const all = []; // op, transfer, trade, pnl in book order (parsed events are copied only when a fix touches them)
  const copied = new Set();
  const fixes = []; // fix and del events in book order
  const ids = new Set();
  let lineCount = 0;

  for (const e of events) {
    if (e.type !== 'summary') lineCount++;
    switch (e.type) {
      case 'profile': Object.assign(profileFields, e.fields); break;
      case 'account': { const p = accRaw.get(e.fields.id); accRaw.set(e.fields.id, p ? Object.assign(p, e.fields) : { ...e.fields }); break; }
      case 'category': { const p = catRaw.get(e.fields.id); catRaw.set(e.fields.id, p ? Object.assign(p, e.fields) : { ...e.fields }); break; }
      case 'goal': { const p = goalRaw.get(e.fields.id); goalRaw.set(e.fields.id, p ? Object.assign(p, e.fields) : { ...e.fields }); break; }
      case 'rule': rules.push({ match: e.match, category: e.category, ...(e.acc ? { acc: e.acc } : {}) }); break;
      case 'budget': budgetEvents.push(e); break;
      case 'balance': balances.push({ date: e.date, account: e.account, amount: e.amount, currency: e.currency }); break;
      case 'rate': rateEvents.push(e); break;
      case 'summary': summaries.push({ month: e.month, fields: e.fields }); break;
      case 'fix': case 'del': fixes.push(e); break;
      case 'unknown': unknown.push(e); break;
      case 'op': case 'transfer': case 'trade': case 'pnl': {
        if (e.id) { ids.add(e.id); if (!items.has(e.id)) items.set(e.id, all.length); }
        all.push(e);
        break;
      }
    }
  }

  // profile
  const country = profileFields.country ? String(profileFields.country).toUpperCase() : '';
  const profile = {
    ...profileFields,
    country,
    currency: String(profileFields.currency || 'USD').toUpperCase(),
    tax_country: String(profileFields.tax_country || country).toUpperCase(),
    tax_reserve: parsePct(profileFields.tax_reserve),
  };
  const mainCur = profile.currency;

  // fix and del, in book order, after everything is read
  const deleted = new Set();
  for (const f of fixes) {
    if (f.type === 'del') { deleted.add(f.id); continue; }
    const at = items.get(f.id);
    if (at === undefined) continue;
    if (!copied.has(at)) { all[at] = { ...all[at] }; copied.add(at); }
    applyFix(all[at], f.fields);
  }
  const opsIn = [], transfersIn = [], tradesIn = [], pnlsIn = [];
  for (const x of all) {
    if (x.id && deleted.has(x.id)) continue;
    (x.type === 'op' ? opsIn : x.type === 'transfer' ? transfersIn : x.type === 'trade' ? tradesIn : pnlsIn).push(x);
  }
  const dd = dedupe(opsIn);
  const ops = sortWhen(dd.events);
  const transfers = sortWhen(transfersIn);

  // accounts
  const accounts = {};
  for (const [id, f] of accRaw) {
    accounts[id] = {
      id, name: f.name || id, type: f.type || 'other', currency: String(f.currency || mainCur).toUpperCase(),
      ...(f.bank ? { bank: f.bank } : {}), closed: YES.test(f.closed || ''),
    };
  }
  // categories
  const categories = {};
  for (const [id, f] of catRaw) {
    let limit = null;
    if (f.limit) { const m = moneyField(f.limit, mainCur); if (m) limit = m.minor; }
    categories[id] = {
      id, name: f.name || id, type: f.type === 'income' ? 'income' : 'expense', limit,
      taxable: !NO.test(f.taxable || ''), ...(f.icon ? { icon: f.icon } : {}),
    };
  }
  // trades and pnl: resolve the asset class
  const clsFor = (t, dflt) => {
    if (t.class) return t.class;
    const a = accounts[t.acc];
    if (dflt === 'trade') return a && a.type === 'broker' ? 'stock' : 'crypto';
    return 'futures';
  };
  const trades = sortWhen(tradesIn.map((t) => ({ ...t, class: clsFor(t, 'trade') })));
  const pnls = sortWhen(pnlsIn.map((t) => ({ ...t, class: clsFor(t, 'pnl') })));
  // goals
  const goals = {};
  for (const [id, f] of goalRaw) {
    const t = f.target ? moneyField(f.target, mainCur) : null;
    goals[id] = {
      id, name: f.name || id, target: t ? t.minor : 0, currency: t ? t.currency : mainCur,
      ...(f.acc ? { acc: f.acc } : {}), ...(f.by ? { by: f.by } : {}), done: YES.test(f.done || ''),
    };
  }
  // budgets
  const budgets = {};
  for (const b of budgetEvents) (budgets[b.month] || (budgets[b.month] = {}))[b.cat] = b.limit;

  const rates = createRates(opts.rates || { source: 'none', base: 'USD', days: {} }, rateEvents);

  return {
    profile, accounts, categories, budgets, goals, rules,
    ops, transfers, trades, pnls, balances, summaries, rates,
    ids, deleted, duplicates: dd.duplicates, unknown, lineCount,
  };
}
