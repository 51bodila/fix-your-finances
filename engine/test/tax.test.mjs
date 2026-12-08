import test from 'node:test';
import assert from 'node:assert/strict';
import { fifo, decimalsOf } from '../fifo.js';
import { taxEstimate, taxRules } from '../tax.js';

let n = 0;
const tr = (side, date, asset, qty, price, cur = 'USD', fee = null, extra = {}) => ({
  type: 'trade', id: 't' + ++n, date, time: null, side, asset, qty: String(qty),
  price: { value: String(price), currency: cur }, fee, acc: 'x', class: 'crypto', ...extra,
});
const fee = (value, currency) => ({ value: String(value), currency });

// ---- FIFO ----
test('fifo: partial lots, oldest first', () => {
  const { realized, open } = fifo([
    tr('BUY', '2026-01-01', 'BTC', 1, 100), tr('BUY', '2026-01-02', 'BTC', 1, 200), tr('SELL', '2026-01-03', 'BTC', 1.5, 300),
  ]);
  assert.equal(realized.length, 2);
  assert.deepEqual(realized[0].proceeds, { minor: 30000, currency: 'USD' });
  assert.deepEqual(realized[0].cost, { minor: 10000, currency: 'USD' });
  assert.equal(realized[0].gain.minor, 20000);
  assert.equal(realized[0].qty, '1');
  assert.equal(realized[1].qty, '0.5');
  assert.equal(realized[1].proceeds.minor, 15000);
  assert.equal(realized[1].cost.minor, 10000);
  assert.equal(open.length, 1);
  assert.equal(open[0].qty, '0.5');
  assert.equal(open[0].cost.minor, 10000);
});
test('fifo: fee in quote currency raises cost and lowers proceeds', () => {
  const { realized } = fifo([tr('BUY', '2026-01-01', 'ETH', 1, 100, 'USD', fee(1, 'USD')), tr('SELL', '2026-01-05', 'ETH', 1, 110, 'USD', fee(2, 'USD'))]);
  assert.equal(realized[0].cost.minor, 10100);
  assert.equal(realized[0].proceeds.minor, 10800);
  assert.equal(realized[0].gain.minor, 700);
});
test('fifo: buy fee in the asset itself reduces lot qty, not cost', () => {
  const { realized, open } = fifo([tr('BUY', '2026-01-01', 'BTC', 1, 100, 'USDT', fee(0.01, 'BTC')), tr('SELL', '2026-01-02', 'BTC', 0.5, 100, 'USDT')]);
  assert.equal(realized[0].qty, '0.5');
  assert.equal(open[0].qty, '0.49');
  assert.equal(realized[0].cost.minor, Math.round(100 * 1e8 * 0.5 / 0.99));
});
test('fifo: fee in a third currency kept as feeOther, prorated', () => {
  const { realized, open } = fifo([tr('BUY', '2026-01-01', 'BTC', 2, 100, 'USDT', fee(4, 'BNB')), tr('SELL', '2026-01-02', 'BTC', 1, 150, 'USDT')]);
  assert.deepEqual(realized[0].feeOther, { minor: 2 * 1e8, currency: 'BNB' });
  assert.deepEqual(open[0].feeOther, { minor: 2 * 1e8, currency: 'BNB' });
  assert.equal(realized[0].cost.minor, 100 * 1e8);
});
test('fifo: sell fee in third currency recorded on the realized entry', () => {
  const { realized } = fifo([tr('BUY', '2026-01-01', 'BTC', 1, 100, 'USDT'), tr('SELL', '2026-01-02', 'BTC', 1, 150, 'USDT', fee(0.1, 'BNB'))]);
  assert.deepEqual(realized[0].feeOther, { minor: 1e7, currency: 'BNB' });
});
test('fifo: sell fee in the asset is valued at the sale price', () => {
  const { realized } = fifo([tr('BUY', '2026-01-01', 'ETH', 2, 100), tr('SELL', '2026-01-02', 'ETH', 1, 200, 'USD', fee(0.1, 'ETH'))]);
  assert.equal(realized[0].proceeds.minor, 18000);
});
test('fifo: oversell gives zero cost and unmatched', () => {
  const { realized, open } = fifo([tr('BUY', '2026-01-01', 'BTC', 1, 50), tr('SELL', '2026-01-02', 'BTC', 2, 60)]);
  assert.equal(realized.length, 2);
  assert.equal(realized[1].unmatched, true);
  assert.equal(realized[1].qty, '1');
  assert.equal(realized[1].cost.minor, 0);
  assert.equal(realized[1].gain.minor, 6000);
  assert.equal(realized[1].buyId, null);
  assert.equal(realized[0].unmatched, undefined);
  assert.equal(open.length, 0);
});
test('fifo: sells with no buys at all', () => {
  const { realized } = fifo([tr('SELL', '2026-01-02', 'XRP', 10, 1)]);
  assert.equal(realized[0].unmatched, true);
  assert.equal(realized[0].gain.minor, 1000);
});
test('fifo: input order does not matter, date+time does', () => {
  const sell = tr('SELL', '2026-02-01', 'BTC', 1, 200);
  const buy = tr('BUY', '2026-01-01', 'BTC', 1, 100);
  const { realized } = fifo([sell, buy]);
  assert.equal(realized[0].unmatched, undefined);
  assert.equal(realized[0].gain.minor, 10000);
});
test('fifo: same day uses time, then input order', () => {
  const { realized } = fifo([
    tr('SELL', '2026-01-01', 'BTC', 1, 200, 'USD', null, { time: '15:00' }),
    tr('BUY', '2026-01-01', 'BTC', 1, 100, 'USD', null, { time: '10:00' }),
  ]);
  assert.equal(realized[0].gain.minor, 10000);
});
test('fifo: assets are separate, accounts pooled', () => {
  const { realized, open } = fifo([
    tr('BUY', '2026-01-01', 'BTC', 1, 100, 'USD', null, { acc: 'a' }), tr('BUY', '2026-01-01', 'ETH', 1, 10),
    tr('SELL', '2026-01-02', 'BTC', 1, 150, 'USD', null, { acc: 'b' }),
  ]);
  assert.equal(realized.length, 1);
  assert.equal(realized[0].asset, 'BTC');
  assert.equal(realized[0].unmatched, undefined);
  assert.equal(open[0].asset, 'ETH');
});
test('fifo: holdingDays and dates', () => {
  const { realized } = fifo([tr('BUY', '2025-01-01', 'BTC', 1, 1), tr('SELL', '2026-01-01', 'BTC', 1, 2)]);
  assert.equal(realized[0].holdingDays, 365);
  assert.equal(realized[0].buyDate, '2025-01-01');
  assert.equal(realized[0].sellDate, '2026-01-01');
});
test('fifo: rounds half-even to minor units', () => {
  // cost 1.005 for 3 units; selling 1 -> 0.335 -> 33.5 -> 34 ; then 1 -> 0.335 left proportional
  const a = fifo([tr('BUY', '2026-01-01', 'X', 3, 0.335), tr('SELL', '2026-01-02', 'X', 1, 0.335)]);
  assert.equal(a.realized[0].cost.minor, 34);
  const b = fifo([tr('BUY', '2026-01-01', 'X', 1, 0.325), tr('SELL', '2026-01-02', 'X', 1, 0.325)]);
  assert.equal(b.realized[0].cost.minor, 32);
});
test('fifo: 8-decimal quantities and prices stay exact', () => {
  const { realized } = fifo([tr('BUY', '2026-01-01', 'BTC', '0.00000001', '90000.12345678', 'USDT'), tr('SELL', '2026-01-02', 'BTC', '0.00000001', '90000.12345678', 'USDT')]);
  assert.equal(realized[0].qty, '0.00000001');
  assert.equal(realized[0].gain.minor, 0);
  assert.equal(realized[0].proceeds.minor, 90000); // 0.00090000123 USDT -> 8 decimals
});
test('fifo: sum of partial costs equals the lot cost', () => {
  const { realized } = fifo([tr('BUY', '2026-01-01', 'X', 3, '33.333'), ...[1, 1, 1].map(() => tr('SELL', '2026-01-02', 'X', 1, 40))]);
  assert.equal(realized.reduce((a, r) => a + r.cost.minor, 0), 9999); // 3 x 33.333 rounded each (lot is 99.999)
});
test('fifo: mixed quote currencies give no gain, flagged', () => {
  const { realized } = fifo([tr('BUY', '2026-01-01', 'BTC', 1, 100, 'USDT'), tr('SELL', '2026-01-02', 'BTC', 1, 150, 'EUR')]);
  assert.equal(realized[0].gain, null);
  assert.equal(realized[0].mixedCurrency, true);
  assert.equal(realized[0].cost.currency, 'USDT');
  assert.equal(realized[0].proceeds.currency, 'EUR');
});
test('fifo: decimalsOf', () => {
  assert.equal(decimalsOf('USD'), 2); assert.equal(decimalsOf('JPY'), 0);
  assert.equal(decimalsOf('USDT'), 8); assert.equal(decimalsOf('BTC'), 8);
});
test('fifo: empty and non-trade input', () => {
  assert.deepEqual(fifo([]), { realized: [], open: [] });
  assert.deepEqual(fifo(undefined), { realized: [], open: [] });
});

// ---- tax ----
const TO_USD = { USD: 1, EUR: 1.1, GBP: 1.25, USDT: 1, UAH: 0.025 };
const convert = (minor, from, to, date) => {
  const rate = (c) => (date >= '2026-02-01' && c === 'EUR' ? 1.2 : TO_USD[c]);
  if (rate(from) == null || rate(to) == null) return null;
  const v = (minor / 10 ** decimalsOf(from)) * rate(from) / rate(to);
  return { minor: Math.round(v * 10 ** decimalsOf(to)), rate: '1', rateDate: date, source: 'test' };
};
const base = (cls = {}, extra = {}) => ({
  code: 'XX', currency: 'USD', yearStart: '01-01',
  classes: { crypto: { shortRate: 0.3, longRate: 0.15, longAfterDays: 365, allowance: 0, allowanceType: 'exempt', lossOffset: 'class', surcharge: 0, levy: 0, verified: true, source: 'https://x', note: 'n', ...cls } },
  filing: { form: 'F1', deadline: 'soon', url: 'https://f' }, ...extra,
});
// one winning round trip with gain G (USD) bought/sold on given dates
const rt = (buy, sell, gain, asset = 'BTC', cur = 'USD') =>
  [tr('BUY', buy, asset, 1, 1000, cur), tr('SELL', sell, asset, 1, 1000 + gain, cur)];
const est = (trades, rules, year = 2026, pnls = [], o = {}) => taxEstimate({ trades, pnls, rates: null }, 'XX', year, { rules, convert, ...o });
const cls = (r, k = 'crypto') => r.classes.find((c) => c.kind === k);

test('tax: US-like short vs long split', () => {
  const r = est([...rt('2026-01-01', '2026-02-01', 100), ...rt('2025-01-01', '2026-03-01', 100, 'ETH')], base());
  assert.equal(cls(r).gains, 20000);
  assert.equal(cls(r).tax, 3000 + 1500);
  assert.equal(r.total, 4500);
  assert.equal(r.currency, 'USD');
});
test('tax: long threshold is >= longAfterDays', () => {
  const r365 = est(rt('2025-03-01', '2026-03-01', 100), base());
  assert.equal(r365.total, 1500);
  const r364 = est(rt('2025-03-02', '2026-03-01', 100), base());
  assert.equal(r364.total, 3000);
});
test('tax: only the tax year counts (calendar)', () => {
  const r = est([...rt('2025-01-01', '2025-12-31', 500), ...rt('2026-01-01', '2026-01-02', 100, 'ETH')], base());
  assert.equal(r.period.from, '2026-01-01'); assert.equal(r.period.to, '2026-12-31');
  assert.equal(cls(r).gains, 10000);
});
test('tax: no long rule means everything is short', () => {
  const r = est(rt('2020-01-01', '2026-03-01', 100), base({ longAfterDays: null }));
  assert.equal(r.total, 3000);
});
test('tax: class loss offsets across short and long', () => {
  const r = est([...rt('2026-01-01', '2026-02-01', 100), ...rt('2020-01-01', '2026-03-01', -40, 'ETH')], base());
  assert.equal(cls(r).net, 6000);
  assert.equal(cls(r).taxable, 6000);
  assert.equal(cls(r).tax, 1800);
  assert.equal(cls(r).losses, 4000);
});
test('tax: net loss gives no tax', () => {
  const r = est(rt('2026-01-01', '2026-02-01', -100), base());
  assert.equal(r.total, 0); assert.equal(cls(r).taxable, 0); assert.equal(cls(r).net, -10000);
});
test('tax: UK-like April year and exempt allowance', () => {
  const rules = base({ shortRate: 0.18, longRate: 0.18, longAfterDays: null, allowance: 3000, allowanceType: 'exempt' }, { yearStart: '04-06' });
  const inside = est(rt('2026-04-06', '2027-04-05', 5000), rules, 2026);
  assert.equal(inside.period.from, '2026-04-06'); assert.equal(inside.period.to, '2027-04-05');
  assert.equal(cls(inside).allowanceUsed, 300000); assert.equal(cls(inside).taxable, 200000); assert.equal(cls(inside).tax, 36000);
  const after = est(rt('2026-04-06', '2027-04-06', 5000), rules, 2026);
  assert.equal(after.classes.length, 0);
  const next = est(rt('2026-04-06', '2027-04-06', 5000), rules, 2027);
  assert.equal(cls(next).tax, 36000);
  const before = est(rt('2026-01-01', '2026-04-05', 5000), rules, 2026);
  assert.equal(before.classes.length, 0);
});
test('tax: exempt allowance not exceeded by gains', () => {
  const r = est(rt('2026-01-01', '2026-02-01', 1000), base({ allowance: 3000 }));
  assert.equal(r.total, 0); assert.equal(cls(r).allowanceUsed, 100000);
});
test('tax: exempt allowance eats short bucket first, then long', () => {
  const r = est([...rt('2026-01-01', '2026-02-01', 200), ...rt('2020-01-01', '2026-03-01', 200, 'ETH')], base({ allowance: 300 }));
  assert.equal(cls(r).allowanceUsed, 30000);
  assert.equal(cls(r).taxable, 10000);
  assert.equal(cls(r).tax, 1500); // 100 left in the long bucket at 15%
});
test('tax: DE-like long holding exempt, Freigrenze threshold', () => {
  const de = base({ shortRate: 0.3, longRate: 0, allowance: 1000, allowanceType: 'threshold' });
  const at = est(rt('2026-01-01', '2026-02-01', 1000), de);
  assert.equal(at.total, 0); assert.equal(cls(at).allowanceUsed, 100000);
  const over = est(rt('2026-01-01', '2026-02-01', 1001), de);
  assert.equal(cls(over).taxable, 100100); assert.equal(over.total, 30030); assert.equal(cls(over).allowanceUsed, 0);
  const longOnly = est(rt('2020-01-01', '2026-02-01', 50000), de);
  assert.equal(longOnly.total, 0); assert.equal(cls(longOnly).exemptNet, 5000000);
  const mix = est([...rt('2020-01-01', '2026-02-01', 50000), ...rt('2026-01-01', '2026-02-01', 900, 'ETH')], de);
  assert.equal(mix.total, 0); // exempt long gains do not push the short gains over the Freigrenze
});
test('tax: India-like no loss offset, 4% surcharge', () => {
  const inr = base({ shortRate: 0.3, longRate: 0.3, longAfterDays: null, lossOffset: 'none', surcharge: 0.04 });
  const r = est([...rt('2026-01-01', '2026-02-01', 1000), ...rt('2026-01-01', '2026-02-01', -500, 'ETH')], inr);
  assert.equal(cls(r).taxable, 100000); assert.equal(cls(r).losses, 50000);
  assert.equal(cls(r).tax, 31200);
});
test('tax: UA-like levy is a share of the gain', () => {
  const ua = base({ shortRate: 0.18, longRate: 0.18, longAfterDays: null, levy: 0.05 });
  const r = est(rt('2026-01-01', '2026-02-01', 1000), ua);
  assert.equal(r.total, 18000 + 5000);
});
test('tax: byYear overrides are deep-merged', () => {
  const rules = base({}, { byYear: { 2027: { classes: { crypto: { shortRate: 0.1 } } } } });
  const y26 = est(rt('2026-01-01', '2026-02-01', 100), rules, 2026);
  const y27 = est(rt('2027-01-01', '2027-02-01', 100), rules, 2027);
  assert.equal(y26.total, 3000); assert.equal(y27.total, 1000);
  assert.equal(cls(y27).verified, true); assert.equal(cls(y27).source, 'https://x');
});
test('tax: income rate used when the class says income', () => {
  const rules = base({ shortRate: 'income', longRate: 'income' }, { incomeRate: { rate: 0.22, verified: true } });
  const r = est(rt('2026-01-01', '2026-02-01', 100), rules);
  assert.equal(r.total, 2200); assert.equal(r.verified, true);
  const unv = est(rt('2026-01-01', '2026-02-01', 100), { ...rules, incomeRate: { rate: 0.22, verified: false } });
  assert.equal(unv.verified, false);
});
test('tax: missing income rate is reported and gain excluded', () => {
  const rules = base({ shortRate: 'income' });
  const r = est(rt('2026-01-01', '2026-02-01', 100), rules);
  assert.ok(r.missingRates.includes('crypto:short rate'));
  assert.equal(r.total, 0); assert.equal(r.verified, false);
});
test('tax: zero rate class is exempt and reported', () => {
  const r = est(rt('2026-01-01', '2026-02-01', 100), base({ shortRate: 0, longRate: 0 }));
  assert.equal(r.total, 0); assert.equal(cls(r).exemptNet, 10000); assert.equal(cls(r).rate, 0);
});
test('tax: class without rules is missing, not taxed', () => {
  const stock = [tr('BUY', '2026-01-01', 'AAPL', 1, 100, 'USD', null, { class: 'stock' }), tr('SELL', '2026-02-01', 'AAPL', 1, 200, 'USD', null, { class: 'stock' })];
  const r = est(stock, base());
  assert.ok(r.missingRates.includes('class:stock'));
  assert.equal(r.total, 0); assert.equal(r.verified, false);
});
test('tax: unverified class makes report unverified; verified keeps true', () => {
  assert.equal(est(rt('2026-01-01', '2026-02-01', 100), base({ verified: false })).verified, false);
  assert.equal(est(rt('2026-01-01', '2026-02-01', 100), base()).verified, true);
});
test('tax: pnl futures counted with class from the line, fee subtracted', () => {
  const rules = base();
  rules.classes.futures = { shortRate: 0.3, longRate: 0.3, longAfterDays: null, allowance: 0, allowanceType: 'exempt', lossOffset: 'class', verified: false, source: 's', note: 'f' };
  const pnls = [
    { type: 'pnl', date: '2026-03-01', time: null, amount: 12000000000, currency: 'USDT', desc: 'BTCUSDT perp', fee: 210000000, feeCurrency: 'USDT', acc: 'b', class: 'futures' },
    { type: 'pnl', date: '2025-12-31', time: null, amount: 99900000000, currency: 'USDT', desc: 'old', acc: 'b', class: 'futures' },
  ];
  const r = est([], rules, 2026, pnls);
  assert.equal(cls(r, 'futures').gains, 11790); // 120 - 2.10 USDT -> USD cents
  assert.equal(cls(r, 'futures').tax, 3537);
  assert.equal(r.verified, false);
});
test('tax: loss pnl nets within its class', () => {
  const rules = base();
  rules.classes.futures = { shortRate: 0.3, longRate: 0.3, longAfterDays: null, lossOffset: 'class', verified: true };
  const p = (a) => ({ type: 'pnl', date: '2026-03-01', amount: a, currency: 'USD', acc: 'b', class: 'futures' });
  const r = est([], rules, 2026, [p(10000), p(-4000)]);
  assert.equal(cls(r, 'futures').net, 6000); assert.equal(cls(r, 'futures').tax, 1800);
});
test('tax: lossOffset all lets a loss in one class reduce gains in another', () => {
  const rules = base({ lossOffset: 'all' });
  rules.classes.stock = { ...rules.classes.crypto };
  const stock = [tr('BUY', '2026-01-01', 'AAPL', 1, 1000, 'USD', null, { class: 'stock' }), tr('SELL', '2026-02-01', 'AAPL', 1, 1500, 'USD', null, { class: 'stock' })];
  const r = est([...stock, ...rt('2026-01-01', '2026-02-01', -200)], rules);
  assert.equal(cls(r, 'stock').taxable, 30000); assert.equal(cls(r, 'stock').tax, 9000);
  assert.equal(cls(r, 'stock').lossFromOtherClasses, 20000);
  assert.equal(cls(r).tax, 0);
});
test('tax: lossOffset class does not cross classes', () => {
  const rules = base({ lossOffset: 'class' });
  rules.classes.stock = { ...rules.classes.crypto };
  const stock = [tr('BUY', '2026-01-01', 'AAPL', 1, 1000, 'USD', null, { class: 'stock' }), tr('SELL', '2026-02-01', 'AAPL', 1, 1500, 'USD', null, { class: 'stock' })];
  const r = est([...stock, ...rt('2026-01-01', '2026-02-01', -200)], rules);
  assert.equal(cls(r, 'stock').tax, 15000);
});
test('tax: multi-currency conversion at sell date for proceeds, buy date for cost', () => {
  const trades = [tr('BUY', '2026-01-10', 'BTC', 1, 100, 'EUR'), tr('SELL', '2026-02-10', 'BTC', 1, 200, 'EUR')];
  const r = est(trades, base());
  assert.equal(cls(r).gains, 13000); // 200*1.2 - 100*1.1 = 130 USD
  assert.equal(cls(r).tax, 3900);
});
test('tax: stablecoin quote without an fx rate falls back to 1 USD', () => {
  const noStable = (m, f, t, d) => (f === 'USDT' ? null : convert(m, f, t, d));
  const r = est(rt('2026-01-01', '2026-02-01', 100, 'BTC', 'USDT'), base(), 2026, [], { convert: noStable });
  assert.equal(cls(r).gains, 10000);
});
test('tax: missing exchange rate is listed and the gain excluded', () => {
  const trades = [tr('BUY', '2026-01-10', 'BTC', 1, 100, 'ZZZ'), tr('SELL', '2026-02-10', 'BTC', 1, 200, 'ZZZ')];
  const r = est(trades, base());
  assert.ok(r.missingRates.some((m) => m.startsWith('ZZZ/USD')));
  assert.equal(r.total, 0); assert.equal(r.excluded, 1);
});
test('tax: fee in a third currency is converted and deducted', () => {
  const trades = [tr('BUY', '2026-01-10', 'BTC', 1, 1000, 'USD', fee(10, 'EUR')), tr('SELL', '2026-01-20', 'BTC', 1, 1100, 'USD')];
  // buy fee is not in the quote currency here -> feeOther 10 EUR at 1.1 = 11 USD
  const r = est(trades, base());
  assert.equal(cls(r).gains, 8900); // 100 - 11
});
test('tax: report shape, filing, disclaimer, order of classes', () => {
  const r = est(rt('2026-01-01', '2026-02-01', 100), base());
  assert.equal(r.disclaimer, 'Estimate, not tax advice.');
  assert.deepEqual(r.filing, { form: 'F1', deadline: 'soon', url: 'https://f' });
  assert.equal(r.year, 2026);
  for (const k of ['kind', 'gains', 'losses', 'net', 'allowanceUsed', 'taxable', 'rate', 'tax', 'verified', 'source', 'note']) assert.ok(k in cls(r), k);
});
test('tax: unknown country without rules returns an unsupported report', () => {
  const r = taxEstimate({ trades: [], pnls: [] }, 'ZZ', 2026, {});
  assert.equal(r.unsupported, true); assert.equal(r.total, 0); assert.equal(r.verified, false);
});
test('tax: empty year', () => {
  const r = est([], base());
  assert.equal(r.total, 0); assert.deepEqual(r.classes, []);
});
test('tax: stock gain taxed by its class unaffected by crypto rules', () => {
  const rules = base();
  rules.classes.stock = { shortRate: 0.2, longRate: 0.1, longAfterDays: 365, allowance: 0, lossOffset: 'class', verified: true };
  const r = est([tr('BUY', '2024-01-01', 'AAPL', 1, 100, 'USD', null, { class: 'stock' }), tr('SELL', '2026-02-01', 'AAPL', 1, 200, 'USD', null, { class: 'stock' })], rules);
  assert.equal(r.total, 1000);
});
test('tax: oversold lot counts as short-term gain', () => {
  const r = est([tr('SELL', '2026-02-01', 'BTC', 1, 100)], base());
  assert.equal(r.total, 3000);
});
test('tax: registry (if present) is case-insensitive and GB = UK', () => {
  const us = taxRules('us');
  if (!us) return; // sibling files not written yet
  assert.equal(taxRules('US'), us);
  assert.equal(taxRules('gb'), taxRules('UK'));
  assert.equal(taxRules('nowhere'), null);
});

// review fix 2026-12-08: the UK £3,000 is one allowance for all classes, not one per class
import { taxEstimate as taxEstimateS } from '../tax.js';
import testS from 'node:test';
import assertS from 'node:assert/strict';
testS('tax: sharedAllowance is used once across classes', () => {
  const rules = {
    code: 'XX', currency: 'GBP', yearStart: '01-01', sharedAllowance: 3000,
    classes: {
      crypto: { shortRate: 0.2, longRate: 0.2, longAfterDays: null, allowance: 3000, allowanceType: 'exempt', allowanceShared: true, lossOffset: 'all', verified: true },
      stock: { shortRate: 0.2, longRate: 0.2, longAfterDays: null, allowance: 3000, allowanceType: 'exempt', allowanceShared: true, lossOffset: 'all', verified: true },
    },
  };
  const trades = [
    { id: 'a1', date: '2026-01-02', time: null, side: 'BUY', asset: 'BTC', qty: '1', price: { value: '1000', currency: 'GBP' }, fee: null, acc: 'x', class: 'crypto' },
    { id: 'a2', date: '2026-02-02', time: null, side: 'SELL', asset: 'BTC', qty: '1', price: { value: '3000', currency: 'GBP' }, fee: null, acc: 'x', class: 'crypto' },
    { id: 'b1', date: '2026-01-02', time: null, side: 'BUY', asset: 'VOD', qty: '1', price: { value: '1000', currency: 'GBP' }, fee: null, acc: 'y', class: 'stock' },
    { id: 'b2', date: '2026-02-02', time: null, side: 'SELL', asset: 'VOD', qty: '1', price: { value: '3000', currency: 'GBP' }, fee: null, acc: 'y', class: 'stock' },
  ];
  const state = { trades, pnls: [], profile: { currency: 'GBP' } };
  const r = taxEstimateS(state, 'XX', 2026, { rules, convert: (m) => ({ minor: m }) });
  // gains 2000 + 2000 = 4000, one allowance of 3000 -> 1000 taxable -> 200 tax
  assertS.equal(r.total, 20000);
});
