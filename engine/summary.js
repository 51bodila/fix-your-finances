// Month summary: every total of the dashboard, computed from State. Money in minor units of the profile currency.
import { convert } from './fx.js';
import { fromMinor, toMinor, mulDec } from './money.js';
import { formatLine } from './parse.js';
import { fifo } from './fifo.js';

const pad = (n) => String(n).padStart(2, '0');
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const daysIn = (month) => new Date(Date.UTC(+month.slice(0, 4), +month.slice(5, 7), 0)).getUTCDate();
function prevMonth(month) {
  let y = +month.slice(0, 4), m = +month.slice(5, 7) - 1;
  if (m < 1) { y--; m = 12; }
  return `${y}-${pad(m)}`;
}
const round1 = (x) => Math.round(x * 10) / 10;

const cache = new WeakMap();
function indexOf(state) {
  let ix = cache.get(state);
  if (ix) return ix;
  const byMonth = new Map();
  for (const op of state.ops) {
    const m = op.date.slice(0, 7);
    let a = byMonth.get(m);
    if (!a) byMonth.set(m, (a = []));
    a.push(op);
  }
  const byAcc = (list, ...keys) => {
    const map = new Map();
    for (const x of list) for (const k of keys) {
      const id = x[k];
      if (!id) continue;
      let a = map.get(id);
      if (!a) map.set(id, (a = []));
      if (a[a.length - 1] !== x) a.push(x);
    }
    return map;
  };
  ix = {
    byMonth,
    opsByAcc: byAcc(state.ops, 'acc'),
    trByAcc: byAcc(state.transfers, 'from', 'to'),
    pnlByAcc: byAcc(state.pnls, 'acc'),
    tradesByAcc: byAcc(state.trades || [], 'acc'),
    balByAcc: byAcc(state.balances, 'account'),
    fifo: null,
  };
  cache.set(state, ix);
  return ix;
}

function makeCtx(state) {
  return { state, cur: state.profile.currency, rates: state.rates, missing: new Set(), rs: null };
}
function toCur(ctx, minor, from, to, date) {
  if (from === to) return minor;
  const r = convert(minor, from, to, date, ctx.rates);
  if (!r) { ctx.missing.add(`${from}/${to} ${date}`); return null; }
  if (!ctx.rs || r.rateDate > ctx.rs.date) ctx.rs = { source: r.source, date: r.rateDate };
  return r.minor;
}

function totals(ctx, month) {
  let income = 0, spent = 0;
  for (const op of indexOf(ctx.state).byMonth.get(month) || []) {
    const v = toCur(ctx, op.amount, op.currency, ctx.cur, op.date);
    if (v === null) continue;
    if (v < 0) spent -= v; else income += v;
  }
  return { income, spent, net: income - spent };
}

function accountBalance(ctx, acc, cutoff) {
  const ix = indexOf(ctx.state);
  let anchor = null;
  for (const b of ix.balByAcc.get(acc.id) || []) if (b.date <= cutoff && (!anchor || b.date >= anchor.date)) anchor = b;
  let bal = 0;
  if (anchor) { const v = toCur(ctx, anchor.amount, anchor.currency, acc.currency, anchor.date); if (v !== null) bal = v; }
  const from = anchor ? anchor.date : '';
  const add = (minor, cur, date) => { const v = toCur(ctx, minor, cur, acc.currency, date); return v === null ? 0 : v; };
  for (const op of ix.opsByAcc.get(acc.id) || []) {
    if (op.date <= from || op.date > cutoff) continue;
    bal += add(op.amount, op.currency, op.date);
  }
  for (const t of ix.trByAcc.get(acc.id) || []) {
    if (t.date <= from || t.date > cutoff) continue;
    if (t.from === acc.id) {
      bal -= add(t.amount, t.currency, t.date);
      if (t.fee) bal -= add(t.fee, t.feeCurrency || t.currency, t.date);
    }
    if (t.to === acc.id) {
      bal += t.toAmount != null ? add(t.toAmount, t.toCurrency || t.currency, t.date) : add(t.amount, t.currency, t.date);
    }
  }
  // spot trades move the cash leg: BUY pays qty*price (+ fee), SELL receives qty*price (- fee). A fee paid in the asset itself doesn't touch cash.
  for (const t of ix.tradesByAcc.get(acc.id) || []) {
    if (t.date <= from || t.date > cutoff || !t.price) continue;
    let gross;
    try { gross = toMinor(mulDec(String(t.qty), String(t.price.value)), t.price.currency); } catch { continue; }
    const cash = add(gross, t.price.currency, t.date);
    bal += t.side === 'SELL' ? cash : -cash;
    if (t.fee && t.fee.currency !== t.asset) {
      try { bal -= add(toMinor(String(t.fee.value), t.fee.currency), t.fee.currency, t.date); } catch { /* bad fee value: skip */ }
    }
  }
  for (const p of ix.pnlByAcc.get(acc.id) || []) {
    if (p.date <= from || p.date > cutoff) continue;
    bal += add(p.amount, p.currency, p.date);
    if (p.fee) bal -= add(p.fee, p.feeCurrency || p.currency, p.date);
  }
  return { balance: bal, asOf: anchor ? anchor.date : null };
}

/** monthSummary(state, 'YYYY-MM', { today }) -> Summary: month totals in the profile currency, as built below. */
export function monthSummary(state, month, opts = {}) {
  const ctx = makeCtx(state);
  const cur = ctx.cur;
  const ix = indexOf(state);
  const today = opts.today || ymd(new Date());
  month = month || today.slice(0, 7);
  const isCurrent = today.slice(0, 7) === month;
  const nDays = daysIn(month);
  const monthEnd = `${month}-${pad(nDays)}`;
  const cutoff = isCurrent ? today : monthEnd;
  const lastDay = isCurrent ? Math.min(nDays, +today.slice(8, 10)) : nDays;

  const cats = state.categories;
  const monthOps = ix.byMonth.get(month) || [];
  const dailyMap = new Map();
  const byCat = new Map();
  let income = 0, spent = 0, taxable = 0;
  for (const op of monthOps) {
    const v = toCur(ctx, op.amount, op.currency, cur, op.date);
    if (v === null) continue;
    let d = dailyMap.get(op.date);
    if (!d) dailyMap.set(op.date, (d = { spent: 0, income: 0 }));
    if (v < 0) { spent -= v; d.spent -= v; } else { income += v; d.income += v; }
    const id = op.cat || '';
    const c = id ? cats[id] : undefined;
    if (v > 0 && (!c || (c.type !== 'expense' && c.taxable))) taxable += v;
    const type = c ? c.type : v < 0 ? 'expense' : 'income';
    const key = type + '|' + id;
    let e = byCat.get(key);
    if (!e) byCat.set(key, (e = { id, name: c ? c.name : id || 'Uncategorized', type, ...(c && c.icon ? { icon: c.icon } : {}), amount: 0, count: 0 }));
    e.amount += type === 'expense' ? -v : v;
    e.count++;
  }
  const budget = state.budgets[month] || {};
  const byCategory = [];
  const tot = { expense: 0, income: 0 };
  for (const e of byCat.values()) if (e.amount > 0) { tot[e.type] += e.amount; byCategory.push(e); }
  for (const e of byCategory) {
    e.limit = e.type === 'expense' && e.id ? (budget[e.id] ?? (cats[e.id] ? cats[e.id].limit : null) ?? null) : null;
    e.share = tot[e.type] ? e.amount / tot[e.type] : 0;
  }
  byCategory.sort((a, b) => b.amount - a.amount || (a.name < b.name ? -1 : 1));

  // plan: sum of limits of expense categories (a budget line wins over the category limit)
  let plan = null;
  const planIds = new Set(Object.keys(budget));
  for (const id in cats) if (cats[id].type === 'expense') planIds.add(id);
  for (const id of planIds) {
    if (cats[id] && cats[id].type === 'income') continue;
    const lim = budget[id] ?? (cats[id] ? cats[id].limit : null);
    if (lim !== null && lim !== undefined) plan = (plan || 0) + lim;
  }

  const taxReservePct = state.profile.tax_reserve * 100;
  const taxReserve = Math.round(taxable * state.profile.tax_reserve);
  const net = income - spent;
  const leftBasis = plan !== null ? 'plan' : 'income';
  const left = plan !== null ? plan - spent : income - spent - taxReserve;

  const daily = [];
  for (let day = 1; day <= lastDay; day++) {
    const date = `${month}-${pad(day)}`;
    const d = dailyMap.get(date);
    daily.push({ date, spent: d ? d.spent : 0, income: d ? d.income : 0 });
  }
  const t = isCurrent ? dailyMap.get(today) : null;

  let prev = null, vsPrev = { spentPct: null, incomePct: null };
  const pm = prevMonth(month);
  if (ix.byMonth.has(pm)) {
    const p = totals(ctx, pm);
    prev = { month: pm, ...p };
    vsPrev = {
      spentPct: p.spent > 0 ? round1(((spent - p.spent) / p.spent) * 100) : null,
      incomePct: p.income > 0 ? round1(((income - p.income) / p.income) * 100) : null,
    };
  }

  // accounts and goals
  const accounts = [];
  const accBal = {};
  let totalBalance = 0;
  for (const id in state.accounts) {
    const a = state.accounts[id];
    const { balance, asOf } = accountBalance(ctx, a, cutoff);
    accBal[id] = balance;
    if (a.closed && balance === 0) continue;
    const main = toCur(ctx, balance, a.currency, cur, cutoff);
    if (main !== null) totalBalance += main;
    accounts.push({ id, name: a.name, type: a.type, currency: a.currency, balance, balanceMain: main, asOf });
  }
  const goals = [];
  for (const id in state.goals) {
    const g = state.goals[id];
    let saved = 0;
    if (g.acc && state.accounts[g.acc]) {
      const v = toCur(ctx, accBal[g.acc], state.accounts[g.acc].currency, g.currency, cutoff);
      if (v !== null) saved = v;
    } else {
      for (const tr of state.transfers) {
        if (tr.goal !== id || tr.date > cutoff) continue;
        const v = tr.toAmount != null && tr.toCurrency === g.currency ? tr.toAmount : toCur(ctx, tr.amount, tr.currency, g.currency, tr.date);
        if (v !== null) saved += v;
      }
    }
    const pct = g.target > 0 ? Math.max(0, Math.min(1, saved / g.target)) : 0;
    goals.push({ id, name: g.name, target: g.target, saved, currency: g.currency, ...(g.by ? { by: g.by } : {}), pct });
  }

  // trading
  let trading = null;
  if (state.trades.length || state.pnls.length) {
    let realized = 0, fees = 0, pnlFees = 0, wins = 0, losses = 0, count = 0;
    const perDay = new Map();
    const bump = (date, v) => perDay.set(date, (perDay.get(date) || 0) + v);
    const inMonth = (d) => d.slice(0, 7) === month;
    for (const p of state.pnls) {
      if (!inMonth(p.date)) continue;
      count++;
      const v = toCur(ctx, p.amount, p.currency, cur, p.date);
      if (v === null) continue;
      realized += v; if (v > 0) wins++; else if (v < 0) losses++;
      let f = 0;
      if (p.fee) { const x = toCur(ctx, p.fee, p.feeCurrency || p.currency, cur, p.date); if (x !== null) f = x; }
      pnlFees += f; fees += f;
      bump(p.date, v - f);
    }
    for (const tr of state.trades) {
      if (!inMonth(tr.date)) continue;
      count++;
      if (tr.fee && tr.fee.value && tr.fee.currency) {
        let m; try { m = toMinor(tr.fee.value, tr.fee.currency); } catch (e) { m = 0; }
        const x = toCur(ctx, m, tr.fee.currency, cur, tr.date);
        if (x !== null) fees += x;
      }
    }
    if (state.trades.length) {
      if (!ix.fifo) ix.fifo = fifo(state.trades);
      for (const r of ix.fifo.realized || []) {
        if (!r.sellDate || !inMonth(r.sellDate) || !r.gain) continue;
        const v = toCur(ctx, r.gain.minor, r.gain.currency, cur, r.sellDate);
        if (v === null) continue;
        realized += v; if (v > 0) wins++; else if (v < 0) losses++;
        bump(r.sellDate, v);
      }
    }
    let run = 0;
    const curve = [...perDay.keys()].sort().map((date) => { run += perDay.get(date); return { date, value: run }; });
    trading = { realized, fees, net: realized - pnlFees, trades: count, wins, losses, curve };
  }

  const recent = monthOps.slice(-30).reverse().map((op) => ({
    ...op,
    catName: op.cat ? (cats[op.cat] ? cats[op.cat].name : op.cat) : '',
    amountMain: toCur(ctx, op.amount, op.currency, cur, op.date),
  }));

  return {
    month, currency: cur, isCurrent, lines: state.lineCount,
    income, spent, net, plan, left, leftBasis,
    today: isCurrent ? { date: today, spent: t ? t.spent : 0, income: t ? t.income : 0 } : null,
    byCategory, daily, prev, vsPrev,
    savingsRate: income > 0 ? net / income : null,
    taxReserve, taxReservePct,
    goals, accounts, totalBalance, trading, recent,
    missingRates: [...ctx.missing], rateSource: ctx.rs,
  };
}

/** Months that have any op (or trade/pnl line), oldest first. */
export function listMonths(state) {
  const set = new Set();
  for (const op of state.ops) set.add(op.date.slice(0, 7));
  for (const t of state.trades) set.add(t.date.slice(0, 7));
  for (const p of state.pnls) set.add(p.date.slice(0, 7));
  return [...set].sort();
}

function localStamp(d) {
  return `${ymd(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** The `summary | ...` book line for a month. */
export function summaryLine(summary, { at } = {}) {
  const cur = summary.currency;
  const stamp = at instanceof Date ? localStamp(at) : at || localStamp(new Date());
  const m = (v) => fromMinor(v, cur);
  const fields = {
    written_by: 'app', at: stamp, lines: String(summary.lines), currency: cur,
    income: m(summary.income), spent: m(summary.spent), net: m(summary.net),
    tax_reserve: m(summary.taxReserve), left: m(summary.left),
  };
  for (const c of summary.byCategory) if (c.type === 'expense' && c.id) fields['c.' + c.id] = m(c.amount);
  return formatLine({ type: 'summary', month: summary.month, fields });
}
