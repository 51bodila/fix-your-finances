// Writes the 11 static pages of /tools/ (the catalog + one page per calculator) from one template, so every
// page has the same header, the same answer card and its own crawlable title, description, h1 and text.
//   node site/tools/_shared/pages.mjs
// Each calculator's behaviour lives in site/tools/<slug>/tool.js.
import fs from 'node:fs';
import path from 'node:path';
import { TOOLS, CATS, RELATED, ICON, objSrc } from './tools.js';

const ROOT = path.resolve(import.meta.dirname, '..');
const e = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const T = Object.fromEntries(TOOLS.map((t) => [t.slug, t]));
const catOf = (slug) => CATS.find((c) => c.id === T[slug].cat);

/* ------------------------------------------------------------------ small field builders */
const num = (k, label, value, o = {}) => `
  <div class="field${o.wide ? ' tl-wide' : ''}">
    <label class="field__label" for="f-${k}">${label}</label>
    <span class="tl-affix"${o.pre || o.post ? ` style="${o.pre ? `--pre:${o.preW || 14}px;` : ''}${o.post ? `--post:${o.postW || 22}px` : ''}"` : ''}>
      ${o.pre ? `<span class="tl-pre" ${o.pre === 'cur' ? 'data-sym' : ''}>${o.pre === 'cur' ? '$' : o.pre}</span>` : ''}
      <input class="input" id="f-${k}" data-k="${k}" type="text" inputmode="decimal" autocomplete="off" enterkeyhint="done" value="${e(value)}"${o.ph ? ` placeholder="${e(o.ph)}"` : ''}>
      ${o.post ? `<span class="tl-post">${o.post}</span>` : ''}
    </span>
    ${o.hint ? `<p class="tl-hint">${o.hint}</p>` : ''}
  </div>`;
const seg = (k, label, options, value) => `
  <div class="field tl-wide">
    <span class="field__label" id="l-${k}">${label}</span>
    <div class="tl-seg-wrap"><div class="seg" role="radiogroup" aria-labelledby="l-${k}" data-seg="${k}">
      <span class="seg__thumb" aria-hidden="true"></span>
      ${options.map(([v, t]) => `<button type="button" class="seg__btn" role="radio" data-v="${v}" aria-checked="${v === value}">${t}</button>`).join('')}
    </div></div>
    <input type="hidden" data-k="${k}" value="${value}">
  </div>`;
const cur = () => `<label class="sr-only" for="f-cur">Currency</label><select class="input tl-cur" id="f-cur" data-currency></select>`;
const stat = (k, label) => `<div class="tl-stat"><b data-s="${k}">&nbsp;</b><span>${label}</span></div>`;

/* ------------------------------------------------------------------ the nine calculators */
const PAGES = {
  'crypto-tax': {
    title: 'Crypto tax calculator by country: US, UK, Germany, Ukraine, India, Bulgaria',
    desc: 'Paste your crypto trades or drop an exchange CSV and get a FIFO tax estimate for the US, UK, Germany, Ukraine, India or Bulgaria. Free, worked out in your browser, nothing uploaded.',
    h1: 'Estimate your crypto tax',
    lede: 'Paste your buys and sells, pick your country, and see gains, losses and the tax on them. Matched first in, first out.',
    inTitle: 'Your trades',
    inputs: `
      ${seg('country', 'Country', [['US', 'US'], ['UK', 'UK'], ['DE', 'DE'], ['UA', 'UA'], ['IN', 'IN'], ['BG', 'BG']], 'US')}
      <div class="tl-fields tl-fields--2">
        <div class="field"><label class="field__label" for="f-year">Tax year</label><select class="input" id="f-year" data-k="year"></select></div>
        <div class="field"><label class="field__label" for="f-pcur">Prices are in</label><select class="input" id="f-pcur" data-k="pcur">${['USD', 'USDT', 'USDC', 'EUR', 'GBP', 'UAH', 'INR'].map((c) => `<option>${c}</option>`).join('')}</select></div>
      </div>
      <div class="field">
        <label class="field__label" for="f-trades">Trades, one per line</label>
        <textarea class="input" id="f-trades" data-k="trades" rows="6" wrap="off" spellcheck="false" autocomplete="off" aria-describedby="h-trades">2025-02-03 buy 0.40 BTC 96500 fee 9.65
2025-06-18 buy 2 ETH 2510 fee 2.51
2026-01-22 sell 0.25 BTC 104000 fee 10.40
2026-03-09 sell 2 ETH 2210 fee 2.21</textarea>
        <p class="tl-hint" id="h-trades">Date, buy or sell, quantity, coin, price, then the fee. These four lines are an example: replace them with yours, or paste a CSV from your exchange.</p>
      </div>
      <div class="tl-row-actions">
        <label class="btn btn--sm" for="f-file">${ICON.file}<span>Open a CSV file</span></label>
        <input class="sr-only" id="f-file" type="file" accept=".csv,.txt,text/csv,text/plain">
        <p class="tl-note" data-parse aria-live="polite"></p>
      </div>
      <div class="field" data-fx hidden>
        <label class="field__label" for="f-rate" data-fx-label>Exchange rate</label>
        <span class="tl-affix" style="--post:56px"><input class="input" id="f-rate" data-k="rate" type="text" inputmode="decimal" autocomplete="off"><span class="tl-post" data-fx-unit></span></span>
        <p class="tl-hint" data-fx-note aria-live="polite"></p>
      </div>`,
    answer: { stats: [['gains', 'Gains'], ['losses', 'Losses'], ['taxable', 'Taxable']], est: 'Estimate, not tax advice.' },
    cards: `
      <section class="tl-card" data-reveal aria-labelledby="c-detail"><div class="tl-card__head"><h3 class="tl-h3" id="c-detail">How the tax is built</h3><span class="t-meta" data-period></span></div>
        <dl class="tl-rows" data-rows></dl>
        <p class="tl-note" data-rule style="margin-top:12px"></p>
        <p class="tl-note" data-filing style="margin-top:8px"></p></section>
      <section class="tl-card" data-reveal aria-labelledby="c-assets"><div class="tl-card__head"><h3 class="tl-h3" id="c-assets">Result by coin</h3><span class="t-meta">after fees</span></div><div data-assets></div></section>`,
    how: `
      <p>Every sell is matched with the oldest buys of the same coin still open: <b>first in, first out</b>. The gain is what you got for the coins after the fee, minus what those coins cost you including the buy fee.</p>
      <ul>
        <li><b>Holding time</b> decides the rate where the country has a long-term rule (US after one year, Germany tax free after one year).</li>
        <li><b>Allowances</b> come off next: the UK’s £3,000, Germany’s €1,000 limit (if your private-sale gains reach it, all of them are taxed).</li>
        <li><b>Prices in another currency</b> are converted with the European Central Bank rate of each trade’s date, loaded from frankfurter.dev. Only the currency names and the date range are sent; your trades stay here. For the hryvnia, which the ECB does not publish, type the rate yourself.</li>
        <li>The rules for each country come from the same files the free dashboard uses. A green badge means the numbers were checked on the official page named in the source link; grey means they were not confirmed.</li>
      </ul>
      <p>This is an estimate, not tax advice. Your real tax depends on your other income, your filing status and rules this page does not cover (staking, airdrops, the UK’s 30-day rule).</p>`,
  },
  'find-subscriptions': {
    title: 'Find subscriptions in your bank statement: free, private CSV checker',
    desc: 'Drop a bank statement CSV and see every repeating charge: monthly, weekly and yearly subscriptions with what each costs you a year. Worked out in your browser, the file never leaves your device.',
    h1: 'Find your subscriptions',
    lede: 'Drop a bank statement and see every charge that repeats, what each costs a year, and what you would save by cancelling.',
    inTitle: 'Your statement',
    inputs: `
      <label class="tl-drop" for="f-file" data-drop>
        ${ICON.file}
        <b>Drop a CSV bank statement here</b>
        <span>or tap to choose a file. It is read on this device only.</span>
      </label>
      <input class="sr-only" id="f-file" type="file" accept=".csv,.txt,text/csv,text/plain">
      <div class="tl-row-actions"><button type="button" class="btn btn--sm" data-sample>Use the sample statement</button><p class="tl-note" data-file aria-live="polite"></p></div>
      <div class="tl-fields tl-fields--2" data-map>
        <div class="field"><label class="field__label" for="f-cd">Date column</label><select class="input" id="f-cd" data-col="date"></select></div>
        <div class="field"><label class="field__label" for="f-ca">Amount column</label><select class="input" id="f-ca" data-col="amount"></select></div>
        <div class="field tl-wide"><label class="field__label" for="f-cx">Description column</label><select class="input" id="f-cx" data-col="desc"></select></div>
        ${seg('sign', 'Money you spend shows as', [['-1', 'Negative'], ['1', 'Positive']], '-1')}
      </div>`,
    answer: { stats: [['month', 'A month'], ['count', 'Repeating charges'], ['save', 'Ticked to cancel']], est: 'Found by matching the same payee, a similar amount and a steady gap between charges.' },
    cards: `
      <section class="tl-card" data-reveal aria-labelledby="c-list"><div class="tl-card__head"><h3 class="tl-h3" id="c-list">Repeating charges</h3><span class="t-meta">Tick the ones you would cancel</span></div><div data-list></div></section>`,
    how: `
      <p>The file is read by your browser with the FileReader API. Nothing is uploaded: you can switch off the internet and it still works.</p>
      <ul>
        <li>Each money-out line is reduced to its <b>payee</b>: numbers, card words and reference codes are removed, so “CARD PAYMENT TO STREAMLY 4029” and “STREAMLY” match.</li>
        <li>A payee counts as a subscription when it was charged at least twice with <b>similar amounts</b> (within 12%) and a <b>steady gap</b>: about a week, a month, three months or a year. Weekly needs three charges.</li>
        <li>The yearly cost is the usual amount times 52, 12, 4 or 1. Rent and loans repeat too: untick nothing, just read them as fixed costs.</li>
      </ul>
      <p>A statement covering three months or more finds monthly charges best. Yearly ones show up only in a statement longer than a year.</p>`,
  },
  'if-nothing-changes': {
    title: 'If nothing changes: your savings in 1, 3 and 5 years',
    desc: 'Type what comes in, what goes out and what you have saved. See where your money will be in 1, 3 and 5 years, and how much a little more saving each month changes it.',
    h1: 'Your savings in 5 years',
    lede: 'If nothing changes, this is where your money goes. Then see what saving a little more each month does.',
    inTitle: 'Your month',
    inputs: `
      <div class="tl-fields tl-fields--2">
        ${num('income', 'Money in a month', '4200', { pre: 'cur', hint: 'After tax.' })}
        ${num('spend', 'Money out a month', '3600', { pre: 'cur', hint: 'Everything you spend.' })}
        ${num('saved', 'Saved today', '5000', { pre: 'cur' })}
        ${num('ret', 'Yearly return on savings', '4', { post: '%' })}
        ${num('extra', 'What if you saved this much more each month?', '200', { pre: 'cur', wide: true })}
      </div>`,
    answer: { stats: [['y1', 'In 1 year'], ['y3', 'In 3 years'], ['gain', 'Extra from saving more']], est: 'A projection, not a promise: returns move, and so do prices.' },
    cards: `
      <section class="tl-card" data-reveal aria-labelledby="c-chart"><div class="tl-card__head"><h3 class="tl-h3" id="c-chart">Your savings, month by month</h3></div>
        <div class="tl-chart" id="chart-nc" data-chart></div>
        <ul class="tl-legend" role="list"><li><i class="tl-key tl-key--muted"></i>If nothing changes</li><li><i class="tl-key"></i><span data-more-label>Saving more</span></li></ul></section>`,
    how: `
      <p>Each month the savings grow by one twelfth of the yearly return, then what is left over (money in minus money out) is added. The second line does the same with the extra amount added every month.</p>
      <ul><li>Returns are only added while the balance is above zero; a negative balance is money you are short, and no interest is charged on it here.</li><li>Prices and pay stay as they are today, which is exactly the point: this is the “if nothing changes” line.</li></ul>`,
  },
  'fee-shock': {
    title: 'Fee shock calculator: what a yearly fund fee costs you',
    desc: 'See how much a 1% or 2% yearly fee takes from your investments over 10, 20 or 30 years, in money and as a share of what you would have had. Free, private, in your browser.',
    h1: 'See what a fund fee costs you',
    lede: 'A fee of one or two percent a year looks small. Over years it compounds. Here is the amount it takes.',
    inTitle: 'Your investment',
    inputs: `
      <div class="tl-fields tl-fields--2">
        ${num('amount', 'Invested today', '10000', { pre: 'cur' })}
        ${num('monthly', 'Added each month', '300', { pre: 'cur' })}
        ${num('fee', 'Yearly fee', '1.5', { post: '%', hint: 'The fund’s ongoing charge plus any adviser or platform fee.' })}
        ${num('ret', 'Yearly return before fees', '7', { post: '%' })}
        ${num('years', 'Years', '20', { post: 'yrs', postW: 30, wide: true })}
      </div>`,
    answer: { stats: [['without', 'With no fee'], ['with', 'With the fee'], ['paid', 'You put in']], est: 'An illustration with a steady return; real markets go up and down.' },
    cards: `
      <section class="tl-card" data-reveal aria-labelledby="c-bars"><div class="tl-card__head"><h3 class="tl-h3" id="c-bars">What you end with</h3><span class="t-meta" data-years></span></div><div data-bars></div></section>`,
    how: `
      <p>Every month the money grows by the yearly return turned into a monthly rate, and the fee is taken the same way. With the fee, the yearly growth is (1 + return) × (1 − fee). The amount you add each month goes in at the end of the month.</p>
      <ul><li>The fee is charged on the whole balance every year, including on the growth the fee itself stopped: that is why the gap widens with time.</li><li>“Lost to fees” is the difference between the two end balances, so it includes the growth the fee money would have earned.</li></ul>`,
  },
  'salary-after-tax': {
    title: 'Salary after tax: take-home pay in the US, UK, Germany, Ukraine, India, Bulgaria',
    desc: 'Type your gross salary and see your take-home pay a month and a year, with income tax and social contributions, for six countries. Rates and sources shown. Free estimate.',
    h1: 'Your salary after tax',
    lede: 'Gross pay in, take-home out, for six countries. Every rate used is listed with its source.',
    inTitle: 'Your pay',
    inputs: `
      ${seg('country', 'Country', [['US', 'US'], ['UK', 'UK'], ['DE', 'DE'], ['UA', 'UA'], ['IN', 'IN'], ['BG', 'BG']], 'US')}
      <div class="tl-fields tl-fields--2">
        ${num('gross', 'Gross salary', '75000', { pre: 'cur', wide: true })}
        ${seg('per', 'That amount is', [['year', 'A year'], ['month', 'A month']], 'year')}
      </div>`,
    answer: { stats: [['year', 'Take-home a year'], ['tax', 'Income tax'], ['social', 'Contributions']], est: 'Estimate for a single person with no extras. Not tax advice.' },
    cards: `
      <section class="tl-card" data-reveal aria-labelledby="c-split"><div class="tl-card__head"><h3 class="tl-h3" id="c-split">Where your pay goes</h3><span class="t-meta" data-year></span></div>
        <div data-split></div>
        <dl class="tl-rows" data-rows style="margin-top:14px"></dl>
        <p class="tl-note" data-scope style="margin-top:12px"></p>
        <p class="tl-note tl-src" data-source style="margin-top:8px"></p></section>`,
    how: `
      <p>Income tax is worked out band by band on your taxable income: the part in each band pays that band’s rate. Social contributions are a share of your pay, most of them only up to a yearly cap.</p>
      <ul>
        <li><b>US 2026:</b> $16,100 standard deduction, federal bands from 10% to 37%, Social Security 6.2% up to $184,500, Medicare 1.45% plus 0.9% above $200,000. No state tax.</li>
        <li><b>UK 2026-27:</b> £12,570 personal allowance (less £1 for every £2 over £100,000), 20%, 40% and 45% bands, National Insurance 8% up to £50,270 and 2% above.</li>
        <li><b>Germany 2026:</b> the § 32a tariff with a €12,348 basic allowance, solidarity surcharge only on high tax, and the employee share of pension (9.3%), health (8.75%), care (2.4%, no children) and unemployment (1.3%) insurance up to their caps.</li>
        <li><b>Ukraine 2026:</b> 18% income tax and 5% military levy, both held back from the salary.</li>
        <li><b>India 2026-27:</b> new regime, ₹75,000 standard deduction, slabs from 5% to 30%, no tax up to ₹12 lakh of taxable income thanks to the 87A rebate, 4% cess.</li>
        <li><b>Bulgaria 2026:</b> 13.78% employee contributions up to the insurable cap, then a flat 10% income tax.</li>
      </ul>
      <p>Only the US numbers were checked on the official pages this time; the others follow the sources linked under the result and are marked as not confirmed.</p>`,
  },
  'emergency-fund': {
    title: 'Emergency fund calculator: how much you need and when you will have it',
    desc: 'Type your must-pay monthly costs and how many months of cover you want. See your emergency fund target, what is left to save and the month you will reach it. Free and private.',
    h1: 'Plan your emergency fund',
    lede: 'Enough to cover the bills if the income stops. See the target, the gap and the month you get there.',
    inTitle: 'Your costs',
    inputs: `
      <div class="tl-fields tl-fields--2">
        ${num('costs', 'Must-pay costs a month', '2000', { pre: 'cur', wide: true, hint: 'Rent, bills, food, loan minimums, insurance. Not the nice-to-haves.' })}
        ${seg('months', 'Months of cover', [['3', '3'], ['6', '6'], ['9', '9'], ['12', '12']], '6')}
        ${num('saved', 'Saved so far', '4000', { pre: 'cur' })}
        ${num('monthly', 'You can save a month', '500', { pre: 'cur' })}
      </div>`,
    answer: { stats: [['saved', 'Saved now'], ['gap', 'Still to save'], ['months', 'Months to go']], est: 'Keep it where you can reach it within days, not invested in shares.' },
    cards: `
      <section class="tl-card" data-reveal aria-labelledby="c-meter"><div class="tl-card__head"><h3 class="tl-h3" id="c-meter">Months covered</h3><span class="t-meta" data-covered></span></div><div data-meter></div></section>`,
    how: `
      <p>Target = must-pay costs a month × months of cover. Still to save = target − saved so far. Months to go = still to save ÷ what you can save a month, rounded up.</p>
      <ul><li>Three months suits a steady job with a second income at home; six is the usual advice; nine to twelve fits freelancers and single-income homes.</li><li>No interest is added: an emergency fund sits in an easy-access account, and what it earns there is a bonus.</li></ul>`,
  },
  'savings-goal': {
    title: 'Savings goal calculator: how much to save each month',
    desc: 'Set a goal amount and a date. See how much to put away each month, with what you already have and the interest it earns. A progress jar shows how far along you are. Free and private.',
    h1: 'Save for a goal on time',
    lede: 'Pick the amount and the month. Get the monthly figure that gets you there, interest included.',
    inTitle: 'Your goal',
    inputs: `
      <div class="tl-fields tl-fields--2">
        ${num('target', 'Goal amount', '12000', { pre: 'cur', wide: true })}
        <div class="field"><label class="field__label" for="f-bym">Reach it by</label><select class="input" id="f-bym" data-k="bym"></select></div>
        <div class="field"><label class="field__label" for="f-byy"><span class="sr-only">Year</span>&nbsp;</label><select class="input" id="f-byy" data-k="byy"></select></div>
        ${num('saved', 'Saved so far', '2000', { pre: 'cur' })}
        ${num('ret', 'Yearly interest', '4', { post: '%' })}
      </div>`,
    answer: { stats: [['months', 'Months left'], ['pct', 'Already there'], ['growth', 'Interest adds']], est: 'Interest is added monthly at the rate you typed.' },
    cards: `
      <section class="tl-card" data-reveal aria-labelledby="c-jar"><div class="tl-card__head"><h3 class="tl-h3" id="c-jar">Your jar today</h3></div><div class="tl-jarwrap" data-jar></div></section>`,
    how: `
      <p>What you have grows each month by one twelfth of the yearly interest. The monthly amount is the payment that fills the rest by the goal month: payment = (goal − what you have grown to) × r ÷ ((1 + r)<sup>n</sup> − 1), where r is the monthly rate and n the number of months.</p>
      <ul><li>With 0% interest it is simply (goal − saved) ÷ months.</li><li>Months are counted from this month to the goal month.</li></ul>`,
  },
  'debt-payoff': {
    title: 'Debt payoff calculator: avalanche vs snowball',
    desc: 'List your debts with balance, interest rate and minimum payment, add what you can pay on top. See when you will be debt-free and how much interest the avalanche and snowball orders cost.',
    h1: 'Pay off your debts faster',
    lede: 'List what you owe and what you can pay on top. See which order clears it sooner and for less interest.',
    inTitle: 'Your debts',
    inputs: `
      <div class="tl-debts" data-debts></div>
      <button type="button" class="btn btn--sm" data-add>${ICON.plus}<span>Add a debt</span></button>
      <div class="tl-fields tl-fields--2">
        ${num('extra', 'Extra a month on top of the minimums', '200', { pre: 'cur', wide: true })}
      </div>`,
    answer: { stats: [['ava', 'Avalanche interest'], ['snow', 'Snowball interest'], ['diff', 'Avalanche saves']], est: 'Minimum payments are kept fixed; card minimums usually shrink as the balance falls.' },
    cards: `
      <section class="tl-card" data-reveal aria-labelledby="c-bal"><div class="tl-card__head"><h3 class="tl-h3" id="c-bal">Total owed over time</h3></div>
        <div class="tl-chart" id="chart-debt" data-chart></div>
        <ul class="tl-legend" role="list"><li><i class="tl-key"></i>Avalanche</li><li><i class="tl-key tl-key--warm"></i>Snowball</li></ul></section>
      <section class="tl-card" data-reveal aria-labelledby="c-order"><div class="tl-card__head"><h3 class="tl-h3" id="c-order">Order of payoff</h3></div><div data-order></div></section>`,
    how: `
      <p>Every month each debt grows by its yearly rate ÷ 12, then every minimum is paid. Everything left of your monthly budget (all minimums + the extra) goes to one target debt. When a debt is cleared, its minimum keeps going to the next one.</p>
      <ul><li><b>Avalanche</b> targets the highest interest rate first. It costs the least interest.</li><li><b>Snowball</b> targets the smallest balance first. You clear whole debts sooner, which keeps many people going.</li><li>Money is counted in whole cents each month, so the totals add up exactly.</li></ul>`,
  },
  'currency-converter': {
    title: 'Currency converter with today’s ECB rates, works offline',
    desc: 'Convert between 31 currencies at the European Central Bank reference rate of the day. Rates are saved on your device for offline use, and you can copy a rate line for your money book.',
    h1: 'Convert money at today’s rate',
    lede: 'European Central Bank reference rates, updated each working day and kept on this device for when you are offline.',
    inTitle: 'What to convert',
    inputs: `
      ${num('amount', 'Amount', '100', { wide: true })}
      <div class="tl-fx">
        <div class="field"><label class="field__label" for="f-from">From</label><select class="input" id="f-from" data-k="from"></select></div>
        <button type="button" class="icon-btn tl-swap" data-swap aria-label="Swap the currencies">${ICON.swap}</button>
        <div class="field"><label class="field__label" for="f-to">To</label><select class="input" id="f-to" data-k="to"></select></div>
      </div>
      <p class="tl-note" data-status aria-live="polite"></p>`,
    answer: { stats: [['inv', 'The other way round'], ['date', 'Rate of'], ['src', 'Rates']], est: 'Reference rates, not what a bank or card charges you.' },
    cards: `
      <section class="tl-card" data-reveal aria-labelledby="c-table"><div class="tl-card__head"><h3 class="tl-h3" id="c-table">Quick amounts</h3><button type="button" class="btn btn--sm" data-line>${ICON.copy}<span>Copy as a book line</span></button></div><div data-table></div></section>`,
    how: `
      <p>Rates come from <a href="https://frankfurter.dev" rel="noopener">frankfurter.dev</a>, a free service that republishes the European Central Bank’s reference rates, set around 16:00 Central European Time on working days. They are saved on this device once a day, so the converter works offline with the last rates it saw.</p>
      <ul><li>Every rate is against the euro; a pair like USD to GBP is worked out through it.</li><li>The book line is the <code>rate</code> line of the money book format, so your dashboard and Claude use the same rate.</li><li>Banks and card networks add a margin of 0.5% to 3% on top of these rates.</li></ul>`,
  },
};

/* ------------------------------------------------------------------ the shared frame */
const head = ({ title, desc, path: p }) => `<!doctype html>
<html lang="en" data-theme="light">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <title>${e(title)}</title>
  <meta name="description" content="${e(desc)}">
  <link rel="canonical" href="https://ai-bookkeeping.fullist.dev${p}">
  <meta name="color-scheme" content="light dark">
  <meta name="theme-color" content="#dce3ed">
  <link rel="icon" type="image/png" sizes="32x32" href="/app/assets/favicon-32.png">
  <link rel="apple-touch-icon" href="/app/assets/apple-touch-icon.png">
  <link rel="preload" href="/app/ui/fonts/fraunces-soft-400.woff2" as="font" type="font/woff2" crossorigin>
  <link rel="preload" href="/app/ui/fonts/fraunces-soft-300.woff2" as="font" type="font/woff2" crossorigin>
  <link rel="stylesheet" href="/app/ui/tokens.css">
  <link rel="stylesheet" href="/app/ui/shell.css">
  <link rel="stylesheet" href="/tools/_shared/tools.css">
  <script>
    document.documentElement.classList.add('js');
    try { var t = JSON.parse(localStorage.getItem('fyf:theme') || '"light"'); if (t === 'auto') t = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'; document.documentElement.dataset.theme = t; } catch (e) {}
  </script>
</head>`;

const bar = (current) => `
    <header class="tl-bar">
      <a class="tl-brand" href="/" aria-label="Fix your finances: open the dashboard"><img src="/app/assets/icon-192.png" alt="" width="32" height="32"><span>Fix your finances</span></a>
      <nav class="tl-nav" aria-label="Main"><a href="/tools/"${current === 'catalog' ? ' aria-current="page"' : ''}>Free tools</a><a href="/">Dashboard</a></nav>
      <div class="tl-bar__end">
        <button class="tl-find" type="button" data-search aria-label="Search the tools" aria-keyshortcuts="Control+K Meta+K /">${ICON.search}<span class="tl-find__text">Search tools</span><kbd class="tl-kbd" data-kbd>Ctrl K</kbd></button>
        <a class="btn btn--primary btn--sm tl-dash" href="/">Open the dashboard</a>
      </div>
    </header>`;

const foot = `
    <footer class="tl-foot">
      <p>Everything here is worked out in your browser. Nothing you type or drop is sent anywhere.</p>
      <p>Made by <a href="https://x.com/51bodila" rel="noopener">@51bodila</a>. Open source on <a href="https://github.com/51bodila/fix-your-finances" rel="noopener">GitHub</a>.</p>
    </footer>`;

const track = `
      <div class="tl-track" data-reveal>
        <p>Your money changes every day. The dashboard keeps these numbers live from your own Google Doc, with no sign-up.</p>
        <a class="tl-quiet" href="/">Track this every day: the free dashboard ${ICON.arrow}</a>
      </div>`;

function toolPage(slug) {
  const t = T[slug], p = PAGES[slug], c = catOf(slug);
  const rel = RELATED[slug].map((s, i) => T[s]);
  return `${head({ title: p.title, desc: p.desc, path: `/tools/${slug}/` })}
<body>
  <a class="skip" href="#main">Skip to the calculator</a>
  <div class="tl-shell"><div class="tl-frame">
${bar('tool')}
    <main id="main" tabindex="-1">
      <div class="tl-work">
        <div class="tl-left">
          <nav class="tl-crumbs" aria-label="Breadcrumb" data-enter><ol><li><a href="/tools/">Free tools</a></li><li><a href="/tools/#${c.id}">${e(c.name)}</a></li></ol></nav>
          <div class="tl-head">
            <h1 class="tl-h1" data-enter>${e(p.h1)}</h1>
            <p class="tl-lede" data-enter style="--i:1">${e(p.lede)}</p>
            <div class="tl-head__side" data-enter style="--i:2">
              <span class="tl-pill"><i aria-hidden="true"></i>Runs on this device</span>
              <button type="button" class="btn btn--sm tl-save" data-star="${slug}" aria-pressed="false">${ICON.star}<span>Save</span></button>
            </div>
          </div>
          <section class="card tl-in" aria-labelledby="in-title" data-enter style="--i:3" data-inputs>
            <div class="tl-in__head"><h2 class="tl-h2" id="in-title">${e(p.inTitle)}</h2>${(/data-sym/.test(p.inputs) && slug !== 'salary-after-tax') || slug === 'find-subscriptions' || slug === 'debt-payoff' ? cur() : ''}</div>
            <div class="tl-fields">${p.inputs}</div>
          </section>
        </div>
        <div class="tl-out">
          <section class="tl-answer" aria-labelledby="ans-title" data-enter style="--i:2">
            <img class="tl-answer__obj" src="${objSrc(t.obj)}" alt="" width="320" height="320" data-enter style="--i:3">
            <h2 class="sr-only" id="ans-title">The answer</h2>
            <div class="tl-answer__body">
              <p class="tl-big" data-big><span class="tl-minor">&nbsp;</span></p>
              <p class="tl-mean" data-mean aria-live="polite">Working it out…</p>
              <div class="tl-strip">${p.answer.stats.map(([k, l]) => stat(k, l)).join('')}</div>
            </div>
            <div class="tl-answer__foot"><p class="tl-est">${e(p.answer.est)}</p><button type="button" class="tl-copy" data-copy>${ICON.copy}<span>Copy result</span></button></div>
          </section>
${p.cards}
        </div>
      </div>
      <details class="tl-how" data-reveal>
        <summary><h2 class="tl-h2">How this is calculated</h2></summary>
        <div class="tl-how__body">${p.how}</div>
      </details>
      <section class="tl-more" aria-labelledby="more-title">
        <div class="tl-more__head"><h2 class="tl-h2" id="more-title">More free tools</h2><a href="/tools/">All 9 tools</a></div>
        <div class="tl-more__grid">${rel.map((r, i) => `
          <a class="tl-mini" href="/tools/${r.slug}/" data-reveal style="--i:${i}"><div><b>${e(r.name)}</b><span>${e(r.job)}</span></div><img src="${objSrc(r.obj)}" alt="" width="150" height="150"></a>`).join('')}
        </div>
      </section>
${track}
    </main>
${foot}
  </div></div>
  <script type="module">
    import { boot } from '/tools/_shared/tools.js';
    boot({ slug: '${slug}' });
    import('/tools/${slug}/tool.js').catch((err) => {
      console.error(err);
      const m = document.querySelector('[data-mean]');
      if (m) m.textContent = 'This calculator could not load. Reload the page; if it keeps failing, your browser may be too old for it.';
    });
  </script>
</body>
</html>
`;
}

function catalog() {
  const byCat = (id) => TOOLS.filter((t) => t.cat === id);
  return `${head({ title: 'Free money calculators: crypto tax, salary, debt, savings | Fix your finances', desc: 'Nine free calculators for taxes, spending, savings and debt: crypto tax by country, salary after tax, subscriptions finder, debt payoff and more. Worked out in your browser, nothing uploaded.', path: '/tools/' })}
<body>
  <a class="skip" href="#main">Skip to the tools</a>
  <div class="tl-shell"><div class="tl-frame">
${bar('catalog')}
    <main id="main" tabindex="-1">
      <section class="tl-hero" aria-labelledby="hero-title">
        <div>
          <h1 class="tl-hero__h1" id="hero-title" data-enter>Free money calculators</h1>
          <p class="tl-hero__lede" data-enter style="--i:1">Nine tools for taxes, spending, savings and debt. Everything is worked out in your browser: nothing you type or drop leaves this device.</p>
          <button type="button" class="tl-hero__find" data-search data-enter style="--i:2" aria-label="Search the tools">${ICON.search}<span>Search: tax, debt, rate…</span><kbd class="tl-kbd" data-kbd>Ctrl K</kbd></button>
        </div>
        <div class="tl-hero__art" aria-hidden="true">
          <img class="tl-o4" src="${objSrc('drive')}" alt="" width="320" height="320" style="--i:3">
          <img class="tl-o3" src="${objSrc('shield')}" alt="" width="320" height="320" style="--i:2">
          <img class="tl-o2" src="${objSrc('jar')}" alt="" width="320" height="320" style="--i:1">
          <img class="tl-o1" src="${objSrc('book', true)}" alt="" width="640" height="640" style="--i:0">
          <span class="tl-hero__tag"><i></i>No sign-up, no upload</span>
        </div>
      </section>
      <div class="tl-mine" data-mine hidden></div>
      <div class="tl-cats">
${CATS.map((c, ci) => `        <section class="tl-cat" id="${c.id}" aria-labelledby="cat-${c.id}">
          <div class="tl-cat__head" data-reveal><h2 class="tl-cat__h2" id="cat-${c.id}">${e(c.name)}</h2><p class="tl-cat__line">${e(c.line)}</p></div>
          <ul class="tl-cat__list" role="list">${byCat(c.id).map((t, i) => `
            <li class="tl-tool" data-reveal style="--i:${i + 1}">
              <span class="tl-chip" aria-hidden="true">${ICON[t.icon]}</span>
              <div class="tl-tool__main">
                <h3 class="tl-tool__name"><a href="/tools/${t.slug}/">${e(t.name)}</a></h3>
                <p class="tl-tool__job">${e(t.job)}</p>
                <span class="badge tl-tool__tag">${e(t.tag)}</span>
              </div>
              <button type="button" class="icon-btn tl-star" data-star="${t.slug}" aria-pressed="false" aria-label="Add ${e(t.name)} to favourites">${ICON.star}</button>
            </li>`).join('')}
          </ul>
        </section>`).join('\n')}
      </div>
${track}
    </main>
${foot}
  </div></div>
  <script type="module">
    import { boot, recent, favs, tool, ICON, esc } from '/tools/_shared/tools.js';
    boot();
    // Your tools: favourites first, then the last five you opened (this device only)
    const box = document.querySelector('[data-mine]');
    const render = () => {
      const f = favs(), r = recent().filter((s) => !f.includes(s));
      const row = (title, list) => list.length ? '<div class="tl-mine__row"><h2>' + title + '</h2>' + list.map((s) => { const t = tool(s); return '<a class="chip" href="/tools/' + s + '/">' + ICON[t.icon] + esc(t.name) + '</a>'; }).join('') + '</div>' : '';
      box.innerHTML = row('Favourites', f) + row('Recent', r);
      box.hidden = !box.innerHTML;
    };
    render();
    window.addEventListener('fyf:favs', render);
  </script>
</body>
</html>
`;
}

fs.writeFileSync(path.join(ROOT, 'index.html'), catalog());
for (const slug of Object.keys(PAGES)) {
  fs.mkdirSync(path.join(ROOT, slug), { recursive: true });
  fs.writeFileSync(path.join(ROOT, slug, 'index.html'), toolPage(slug));
}
console.log('wrote', 1 + Object.keys(PAGES).length, 'pages');
