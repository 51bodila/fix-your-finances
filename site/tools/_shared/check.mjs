// Known-input checks for every calculator on /tools/.
//   node site/tools/_shared/check.mjs              math only (Node)
//   node site/tools/_shared/check.mjs --browser    also opens each page (Playwright, dev server on :8788) and reads the live answer
// Each line prints PASS or FAIL with the expected and the actual value.
import * as C from './calc.js';
import us from '../../../engine/tax/us.js';
import uk from '../../../engine/tax/uk.js';

const results = [];
const check = (tool, what, expected, actual) => {
  const ok = typeof expected === 'number' ? Math.abs(expected - actual) < 0.006 : expected === actual;
  results.push(ok);
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${tool.padEnd(20)} ${what}: expected ${expected}, got ${actual}`);
};

// 1. crypto-tax: US, 2026. BTC sold 0.25 of 0.40 bought (short term, 353 days), ETH sold at a loss.
// BTC gain = (0.25 × 104000 − 10.40) − 0.25/0.40 × (0.40 × 96500 + 9.65) = 25,989.60 − 24,131.03 = 1,858.57
// ETH loss = (2 × 2210 − 2.21) − (2 × 2510 + 2.51) = −604.72; net 1,253.85 short term × 22% = 275.85
{
  const { trades } = C.parseTrades('2025-02-03 buy 0.40 BTC 96500 fee 9.65\n2025-06-18 buy 2 ETH 2510 fee 2.51\n2026-01-22 sell 0.25 BTC 104000 fee 10.40\n2026-03-09 sell 2 ETH 2210 fee 2.21');
  const r = C.cryptoTax({ trades, priceCur: 'USD', rules: us, year: 2026 });
  check('crypto-tax', 'US 2026 tax', '$275.85', C.formatMoney(r.total, r.currency));
  // UK 2025-26 with a manual 0.80 USD->GBP rate: gain 1,253.85 × 0.8 = 1,003.08, under the £3,000 allowance -> £0
  const r2 = C.cryptoTax({ trades, priceCur: 'USD', rules: uk, year: 2025, fx: { manual: trades.map((t) => ({ date: t.date, base: 'USD', quote: 'GBP', rate: '0.8' })) } });
  check('crypto-tax', 'UK 2025-26 tax under allowance', '£0.00', C.formatMoney(r2.total, r2.currency));
  const csv = C.parseTrades('Date,Pair,Side,Price,Executed,Fee\n2025-01-05 10:00:00,BTCUSDT,BUY,95000,0.1,9.5\n2025-09-05 10:00:00,BTCUSDT,SELL,110000,0.1,11');
  check('crypto-tax', 'exchange CSV read', '2 trades, USDT', `${csv.trades.length} trades, ${csv.quote}`);
}
// 2. find-subscriptions: the sample statement holds 8 repeating payees (7 monthly incl. rent, 1 weekly)
{
  const { rows } = C.parseCSV(C.sampleStatement('2026-12-08'));
  const s = C.findSubscriptions(rows, C.guessColumns(rows), 'USD');
  check('find-subscriptions', 'charges found', 8, s.subs.length);
  check('find-subscriptions', 'Streamly yearly', '$185.88', C.formatMoney(s.subs.find((x) => x.name === 'Streamly').yearly, 'USD'));
  check('find-subscriptions', 'news is weekly', 'Weekly', s.subs.find((x) => /Ledger/.test(x.name)).cadence);
}
// 3. if-nothing-changes: 0% return, +600 a month from 5,000 -> 41,000 after 5 years; +200 more -> 53,000
{
  const p = C.projectSavings({ income: 4200, spend: 3600, saved: 5000, returnPct: 0, extra: 200 });
  check('if-nothing-changes', '5 years as now', 41000, p.y5.now);
  check('if-nothing-changes', '5 years saving more', 53000, p.y5.more);
}
// 4. fee-shock: 10,000 for 10 years at 7%, 1% fee, nothing added. 10000 × 1.07^10 = 19,671.51; with fee 10000 × (1.07 × 0.99)^10 = 17,790.56
{
  const r = C.feeShock({ amount: 10000, monthly: 0, feePct: 1, years: 10, returnPct: 7 });
  check('fee-shock', 'end value without fee', 19671.51, r.without);
  check('fee-shock', 'lost to the fee', 1880.95, r.lost);
}
// 6. salary-after-tax: UK £45,000 -> tax 6,486 + NI 2,594.40 -> £35,919.60; US $75,000 -> $61,592.50
{
  check('salary-after-tax', 'UK 45,000 take-home', 35919.6, C.salaryAfterTax('UK', 45000).net);
  check('salary-after-tax', 'US 75,000 take-home', 61592.5, C.salaryAfterTax('US', 75000).net);
  check('salary-after-tax', 'UA 600,000 take-home', 462000, C.salaryAfterTax('UA', 600000).net);
}
// 7. emergency-fund: 2,000 × 6 = 12,000; 4,000 saved, 500 a month -> 16 months, April 2028 from Dec 2026
{
  const r = C.emergencyFund({ monthlyCosts: 2000, months: 6, saved: 4000, monthlySaving: 500, today: '2026-12-08' });
  check('emergency-fund', 'target', 12000, r.target);
  check('emergency-fund', 'months to go', 16, r.monthsToGo);
  check('emergency-fund', 'ready by', '2028-04-01', r.readyBy);
}
// 8. savings-goal: 12,000 by Dec 2028 from Dec 2026 (24 months), 2,000 saved, 0% -> 416.67 a month
{
  check('savings-goal', 'per month at 0%', 416.67, C.savingsGoal({ target: 12000, byMonth: '2028-12', saved: 2000, returnPct: 0, today: '2026-12-08' }).perMonth);
  check('savings-goal', 'per month at 4%', 394.25, C.savingsGoal({ target: 12000, byMonth: '2028-12', saved: 2000, returnPct: 4, today: '2026-12-08' }).perMonth);
}
// 9. debt-payoff: one 1,200 debt at 0% with 100 minimum -> 12 months, no interest; avalanche beats snowball on interest
{
  const one = C.debtPlan([{ name: 'A', balance: 1200, apr: 0, min: 100 }], 0, 'avalanche');
  check('debt-payoff', 'simple months', 12, one.months);
  const debts = [{ name: 'Credit card', balance: 4200, apr: 24.9, min: 120 }, { name: 'Store card', balance: 850, apr: 18.9, min: 35 }, { name: 'Car loan', balance: 9800, apr: 7.5, min: 260 }];
  const a = C.debtPlan(debts, 200, 'avalanche'), s = C.debtPlan(debts, 200, 'snowball');
  check('debt-payoff', 'avalanche interest <= snowball', true, a.interest <= s.interest);
  check('debt-payoff', 'avalanche pays the card first', 'Credit card', a.order[0].name);
  check('debt-payoff', 'snowball pays the store card first', 'Store card', s.order[0].name);
}
// 10. currency-converter: EUR base table, 100 USD -> GBP at USD 1.0846, GBP 0.8349 -> 76.98
{
  const r = C.convertAmount(100, 'USD', 'GBP', { base: 'EUR', rates: { USD: 1.0846, GBP: 0.8349 } });
  check('currency-converter', '100 USD in GBP', 76.98, Math.round(r.value * 100) / 100);
}

// ---------------------------------------------------------------- live pages
if (process.argv.includes('--browser')) {
  const { createRequire } = await import('node:module');
  const req = createRequire(process.env.PLAYWRIGHT_DIR || import.meta.url); // set PLAYWRIGHT_DIR to a node_modules/ that has playwright
  const { chromium } = req('playwright');
  const base = process.env.TOOLS_URL || 'http://localhost:8788';
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
  const pageAnswer = async (slug, set) => {
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    await page.goto(`${base}/tools/${slug}/`, { waitUntil: 'networkidle' });
    if (set) await set(page);
    await page.waitForTimeout(400);
    const text = (await page.textContent('[data-big]')).replace(/\s+/g, '');
    await page.close();
    return { text, errors };
  };
  const fill = (k, v) => async (p) => { await p.fill(`[data-k=${k}]`, v); await p.dispatchEvent(`[data-k=${k}]`, 'input'); };
  const expectPage = async (slug, expected, set) => {
    const { text, errors } = await pageAnswer(slug, set);
    const ok = text === expected && !errors.length;
    results.push(ok);
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${slug.padEnd(20)} page shows ${expected}: got ${text}${errors.length ? ' | console: ' + errors.join('; ') : ''}`);
  };
  await ctx.addInitScript(() => { try { localStorage.clear(); localStorage.setItem('fyf:tools:currency', '"USD"'); } catch {} });
  await expectPage('crypto-tax', '$275.85');
  {
    const { text, errors } = await pageAnswer('find-subscriptions');
    const ok = /^\$[\d,]+\.\d\d$/.test(text) && !errors.length; results.push(ok);
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${'find-subscriptions'.padEnd(20)} page shows a yearly total for the sample: got ${text}${errors.length ? ' | ' + errors.join('; ') : ''}`);
  }
  await expectPage('if-nothing-changes', '$41,000.00', fill('ret', '0'));
  await expectPage('fee-shock', '$1,880.95', async (p) => { await fill('monthly', '0')(p); await fill('fee', '1')(p); await fill('years', '10')(p); });
  await expectPage('salary-after-tax', '$5,132.71');
  await expectPage('emergency-fund', '$12,000.00');
  await expectPage('savings-goal', '$416.67', async (p) => { await fill('ret', '0')(p); const y = new Date().getFullYear() + 2; await p.selectOption('#f-byy', String(y)); await p.selectOption('#f-bym', String(new Date().getMonth() + 1).padStart(2, '0')); });
  await expectPage('debt-payoff', '28months');
  {
    const { text, errors } = await pageAnswer('currency-converter');
    const ok = /^[^\d]*[\d,]+\.\d+$/.test(text) && !errors.length; results.push(ok);
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${'currency-converter'.padEnd(20)} page converts with live ECB rates: got ${text}${errors.length ? ' | ' + errors.join('; ') : ''}`);
  }
  await browser.close();
}

const failed = results.filter((x) => !x).length;
console.log(`\n${results.length - failed} PASS, ${failed} FAIL`);
process.exit(failed ? 1 : 0);
