// Daily exchange rates for the book's dates, downloaded on the device and cached there.
// Source: the free open currency-api (fiat + crypto, daily, no key), mirrored on jsDelivr and Cloudflare Pages.
// ECB reference rates have no UAH and no crypto, so they can't cover our users.
// Output is the table createRates() takes: { source, base:'USD', days: { 'YYYY-MM-DD': { CUR: 'units per 1 USD' } } }.

const SOURCE = 'currency-api (fawazahmed0), daily';
// The Cloudflare Pages mirror has every day; jsDelivr misses some dated versions (a 404 shows up as a console error).
const urls = (date) => [
  `https://${date}.currency-api.pages.dev/v1/currencies/usd.min.json`,
  `https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@${date}/v1/currencies/usd.min.json`,
];

const toDec = (n) => {
  if (typeof n !== 'number' || !isFinite(n) || n <= 0) return null;
  const s = String(n);
  if (!/e/i.test(s)) return s;
  return n.toFixed(20).replace(/0+$/, '').replace(/\.$/, '');
};

async function fetchDay(date, fetchFn) {
  for (const url of urls(date)) {
    try {
      const r = await fetchFn(url, { cache: 'force-cache' });
      if (!r.ok) continue;
      const j = await r.json();
      if (j && j.usd) return j.usd;
    } catch { /* try the mirror */ }
  }
  return null;
}

/**
 * @param {object} o
 * @param {string[]} o.dates      days that need rates ('YYYY-MM-DD'); 'latest' is added for today
 * @param {string[]} o.currencies uppercase codes used in the book (incl. the profile currency)
 * @param {{get:(k:string)=>any, set:(k:string,v:any)=>any}} [o.cache]  device cache (store.js settings)
 * @param {typeof fetch} [o.fetch]
 * @param {string} [o.today]
 */
export async function loadRates({ dates = [], currencies = [], cache, fetch: fetchFn = globalThis.fetch, today } = {}) {
  const want = [...new Set(currencies.map((c) => String(c).toUpperCase()).filter((c) => c && c !== 'USD'))];
  const table = { source: SOURCE, base: 'USD', days: {} };
  if (!want.length) return table;
  const cached = (cache && (await cache.get('ratesCache'))) || {};
  const days = [...new Set(dates)].sort();
  if (today && !days.includes(today)) days.push(today);
  // fetch a day when it's not cached, when a newly used currency was never asked for, or (today) once a day
  const asked = (row) => (row.__asked || '').split(',');
  const todo = days.filter((d) => !cached[d] || want.some((c) => !asked(cached[d]).includes(c)) || (d === today && cached[d].__at !== today));
  let i = 0;
  const worker = async () => {
    while (i < todo.length) {
      const d = todo[i++];
      const usd = await fetchDay(d === today ? 'latest' : d, fetchFn);
      if (!usd) continue;
      const row = { __at: today || d };
      for (const [k, v] of Object.entries(usd)) {
        const dec = toDec(v);
        if (dec) row[k.toUpperCase()] = dec;
      }
      cached[d] = row;
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
  for (const d of days) {
    const row = cached[d];
    if (!row) continue;
    table.days[d] = {};
    for (const c of want) if (row[c]) table.days[d][c] = row[c];
  }
  if (cache) {
    // keep the cache small: rows only for currencies someone used, at most 800 days
    const keys = Object.keys(cached).sort().slice(-800);
    const slim = {};
    for (const k of keys) {
      slim[k] = { __at: cached[k].__at, __asked: [...new Set([...asked(cached[k]), ...want])].filter(Boolean).join(',') };
      for (const c of want) if (cached[k][c]) slim[k][c] = cached[k][c];
    }
    await cache.set('ratesCache', slim);
  }
  return table;
}

/** Days and currencies a book needs rates for: every date of a line whose currency differs from the main one. */
export function ratesNeeded(state) {
  const main = state.profile?.currency || 'USD';
  const dates = new Set();
  const currencies = new Set([main]);
  // a `rate` line in the book already covers that day (the demo books carry all of theirs): nothing to download
  const covered = (date, cur) => { try { const r = state.rates?.get?.(cur, main, date); return !!(r && r.source === 'manual'); } catch { return false; } };
  const add = (date, cur) => { if (cur && cur !== main && !covered(date, cur)) { dates.add(date); currencies.add(cur); } };
  for (const op of state.ops || []) add(op.date, op.currency);
  for (const t of state.transfers || []) { add(t.date, t.currency); if (t.toCurrency) add(t.date, t.toCurrency); }
  for (const t of state.trades || []) { add(t.date, t.price?.currency); add(t.date, t.asset); }
  for (const p of state.pnls || []) add(p.date, p.currency);
  const today = new Date().toISOString().slice(0, 10);
  for (const a of Object.values(state.accounts || {})) if (a.currency && a.currency !== main && !covered(today, a.currency)) currencies.add(a.currency);
  for (const g of Object.values(state.goals || {})) if (g.currency && g.currency !== main && !covered(today, g.currency)) currencies.add(g.currency);
  return { dates: [...dates].sort(), currencies: [...currencies] };
}
