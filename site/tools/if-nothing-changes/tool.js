import { answerCard, persist, onInput, currencySelect, currencySign, lineChart, fieldError, compact } from '/tools/_shared/tools.js';
import { parseNum, projectSavings, formatMoney, minorOf } from '/tools/_shared/calc.js';

const $ = (s) => document.querySelector(s);
const form = $('[data-inputs]');
const ui = answerCard();
persist('if-nothing-changes', form);
let cur = currencySelect($('[data-currency]'), (c) => { cur = c; currencySign(c); calc(); });
currencySign(cur);
const m = (x, o) => formatMoney(minorOf(x, cur), cur, o);
const v = (k) => { const el = form.querySelector(`[data-k=${k}]`); const n = parseNum(el.value); fieldError(el, el.value.trim() && !Number.isFinite(n) ? 'Type a number, like 1200.' : ''); return Number.isFinite(n) ? n : 0; };
let last = null;

function calc() {
  const inp = { income: v('income'), spend: v('spend'), saved: v('saved'), returnPct: v('ret'), extra: v('extra') };
  const p = projectSavings(inp);
  last = { p, inp };
  ui.big(p.y5.now, (x) => m(x));
  const more = p.y5.more - p.y5.now;
  if (p.runsOut) ui.mean(`<b>in 5 years</b> if nothing changes. You spend ${m(-p.flow)} more than comes in each month, so your savings run out in <b>${p.runsOut} month${p.runsOut === 1 ? '' : 's'}</b>.`);
  else ui.mean(`<b>in 5 years</b> if nothing changes. Saving ${m(inp.extra)} more a month makes it <b>${m(p.y5.more)}</b>.`);
  ui.stat('y1', m(p.y1.now));
  ui.stat('y3', m(p.y3.now));
  ui.stat('gain', (more >= 0 ? '+' : '') + m(more));
  $('[data-more-label]').textContent = `Saving ${m(inp.extra)} more a month`;
  const labels = Array.from({ length: 61 }, (_, i) => (i === 0 ? 'Today' : i % 12 === 0 ? `Year ${i / 12}` : `Month ${i}`));
  lineChart($('#chart-nc'), [
    { name: 'If nothing changes', values: p.now, tone: 'muted' },
    { name: 'Saving more', values: p.more, tone: 'accent' },
  ], labels, { fmt: (x) => m(x), yFmt: (x) => compact(x), xTicks: [0, 12, 36, 60], label: `Savings over 5 years: ${m(p.y5.now)} if nothing changes, ${m(p.y5.more)} saving more.` });
}

ui.copy(() => {
  const { p, inp } = last;
  return `If nothing changes, my savings in 1, 3 and 5 years: ${m(p.y1.now)}, ${m(p.y3.now)}, ${m(p.y5.now)}. Saving ${m(inp.extra)} more a month: ${m(p.y5.more)} in 5 years. https://ai-bookkeeping.fullist.dev/tools/if-nothing-changes/`;
});
onInput(form, calc);
calc();
