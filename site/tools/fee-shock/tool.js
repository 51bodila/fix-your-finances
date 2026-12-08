import { answerCard, persist, onInput, currencySelect, currencySign, barList, fieldError } from '/tools/_shared/tools.js';
import { parseNum, feeShock, formatMoney, minorOf } from '/tools/_shared/calc.js';

const $ = (s) => document.querySelector(s);
const form = $('[data-inputs]');
const ui = answerCard();
persist('fee-shock', form);
let cur = currencySelect($('[data-currency]'), (c) => { cur = c; currencySign(c); calc(); });
currencySign(cur);
const m = (x) => formatMoney(minorOf(x, cur), cur);
const v = (k, max) => {
  const el = form.querySelector(`[data-k=${k}]`); const n = parseNum(el.value);
  const bad = el.value.trim() && !Number.isFinite(n) ? 'Type a number.' : max != null && n > max ? `Keep it at ${max} or less.` : '';
  fieldError(el, bad);
  return Number.isFinite(n) && !bad ? n : 0;
};
let last = null;

function calc() {
  const inp = { amount: v('amount'), monthly: v('monthly'), feePct: v('fee', 100), returnPct: v('ret', 100), years: v('years', 80) };
  const r = feeShock(inp);
  last = { r, inp };
  ui.big(r.lost, m);
  ui.mean(`is what a <b>${inp.feePct}% yearly fee</b> takes over ${inp.years} years: <b>${Math.round(r.lostPct * 100)}%</b> of what you would have had.`);
  ui.stat('without', m(r.without));
  ui.stat('with', m(r.with));
  ui.stat('paid', m(r.paidIn));
  $('[data-years]').textContent = `after ${inp.years} years`;
  barList($('[data-bars]'), [
    { label: 'With no fee', value: r.without, tone: 'wash', text: m(r.without) },
    { label: `With the ${inp.feePct}% fee`, value: r.with, tone: 'accent', text: m(r.with) },
    { label: 'Taken by the fee', value: r.lost, tone: 'warm', text: m(r.lost) },
    { label: 'What you put in', value: r.paidIn, tone: 'muted', text: m(r.paidIn) },
  ]);
}

ui.copy(() => `A ${last.inp.feePct}% yearly fee over ${last.inp.years} years takes ${m(last.r.lost)} (${Math.round(last.r.lostPct * 100)}% of the end value): ${m(last.r.with)} instead of ${m(last.r.without)}. https://ai-bookkeeping.fullist.dev/tools/fee-shock/`);
onInput(form, calc);
calc();
