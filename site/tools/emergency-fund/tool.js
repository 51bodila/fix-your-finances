import { answerCard, persist, onInput, wireSegs, currencySelect, currencySign, fieldError, reduced } from '/tools/_shared/tools.js';
import { parseNum, emergencyFund, formatMoney, minorOf, monthName, isoDate } from '/tools/_shared/calc.js';

const $ = (s) => document.querySelector(s);
const form = $('[data-inputs]');
const ui = answerCard();
persist('emergency-fund', form);
wireSegs(form);
let cur = currencySelect($('[data-currency]'), (c) => { cur = c; currencySign(c); calc(); });
currencySign(cur);
const m = (x) => formatMoney(minorOf(x, cur), cur);
const v = (k) => { const el = form.querySelector(`[data-k=${k}]`); const n = parseNum(el.value); fieldError(el, el.value.trim() && !Number.isFinite(n) ? 'Type a number.' : ''); return Number.isFinite(n) ? n : 0; };
let last = null;

function calc() {
  const inp = { monthlyCosts: v('costs'), months: v('months'), saved: v('saved'), monthlySaving: v('monthly'), today: isoDate(new Date()) };
  const r = emergencyFund(inp);
  last = { r, inp };
  ui.big(r.target, m);
  const when = r.monthsToGo === 0 ? 'You already have it. Keep it somewhere you can reach in a day or two.'
    : r.monthsToGo == null ? `Add what you can save each month to see when you reach it.`
    : `At ${m(inp.monthlySaving)} a month you get there in <b>${monthName(r.readyBy)}</b>.`;
  ui.mean(`<b>covers ${inp.months} months</b> of must-pay costs. You have ${r.covered.toFixed(1).replace(/\.0$/, '')} month${r.covered === 1 ? '' : 's'} now. ${when}`);
  ui.stat('saved', m(inp.saved));
  ui.stat('gap', m(r.gap));
  ui.stat('months', r.monthsToGo == null ? '—' : String(r.monthsToGo));
  $('[data-covered]').textContent = `${r.covered.toFixed(1)} of ${inp.months}`;
  const host = $('[data-meter]');
  const first = !host.childElementCount;
  host.innerHTML = `<div class="tl-meter" role="img" aria-label="${Math.round(r.pct * 100)}% of the target saved">
      <span class="tl-meter__fill" style="transform:scaleX(${r.pct.toFixed(4)})"></span>
      <span class="tl-meter__ticks" aria-hidden="true">${'<span></span>'.repeat(Math.max(1, Math.min(24, inp.months)))}</span>
    </div>
    <div class="tl-meter__legend"><span>${m(0)}</span><span>${Math.round(r.pct * 100)}% saved</span><span>${m(r.target)}</span></div>`;
  if (first && !reduced()) host.querySelector('.tl-meter__fill').animate([{ transform: 'scaleX(0)' }, { transform: `scaleX(${r.pct.toFixed(4)})` }], { duration: 800, easing: 'cubic-bezier(0.23, 1, 0.32, 1)', fill: 'backwards' });
}

ui.copy(() => `Emergency fund: ${m(last.r.target)} for ${last.inp.months} months of costs. Saved ${m(last.inp.saved)}, ${m(last.r.gap)} to go${last.r.readyBy ? `, ready by ${monthName(last.r.readyBy)}` : ''}. https://ai-bookkeeping.fullist.dev/tools/emergency-fund/`);
onInput(form, calc);
calc();
