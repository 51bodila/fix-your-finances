import { answerCard, persist, onInput, currencySelect, currencySign, lineChart, compact, esc, store, ICON } from '/tools/_shared/tools.js';
import { parseNum, debtPlan, formatMoney, minorOf, addMonths, monthName, isoDate } from '/tools/_shared/calc.js';

const $ = (s) => document.querySelector(s);
const form = $('[data-inputs]');
const ui = answerCard();
persist('debt-payoff', form);
const KEY = 'fyf:tools:debts';
const EXAMPLE = [
  { name: 'Credit card', balance: '4200', apr: '24.9', min: '120' },
  { name: 'Store card', balance: '850', apr: '18.9', min: '35' },
  { name: 'Car loan', balance: '9800', apr: '7.5', min: '260' },
];
let debts = store.read(KEY, null) || EXAMPLE;
let cur = currencySelect($('[data-currency]'), (c) => { cur = c; currencySign(c); calc(); });
const m = (minor) => formatMoney(minor, cur);
const box = $('[data-debts]');
let last = null;

function renderRows() {
  box.innerHTML = debts.map((d, i) => `
    <div class="tl-debt" data-i="${i}">
      <div class="field tl-wide"><label class="field__label" for="d-name-${i}">Name</label><input class="input" id="d-name-${i}" data-f="name" value="${esc(d.name)}" autocomplete="off" enterkeyhint="next"></div>
      <div class="field"><label class="field__label" for="d-bal-${i}">Balance</label><span class="tl-affix" style="--pre:14px"><span class="tl-pre" data-sym>$</span><input class="input" id="d-bal-${i}" data-f="balance" inputmode="decimal" autocomplete="off" value="${esc(d.balance)}"></span></div>
      <div class="field"><label class="field__label" for="d-apr-${i}">Interest</label><span class="tl-affix" style="--post:22px"><input class="input" id="d-apr-${i}" data-f="apr" inputmode="decimal" autocomplete="off" value="${esc(d.apr)}"><span class="tl-post">%</span></span></div>
      <div class="field"><label class="field__label" for="d-min-${i}">Minimum</label><span class="tl-affix" style="--pre:14px"><span class="tl-pre" data-sym>$</span><input class="input" id="d-min-${i}" data-f="min" inputmode="decimal" autocomplete="off" value="${esc(d.min)}"></span></div>
      ${debts.length > 1 ? `<button type="button" class="icon-btn tl-debt__rm" data-rm="${i}" aria-label="Remove ${esc(d.name || 'this debt')}">${ICON.close}</button>` : ''}
    </div>`).join('');
  currencySign(cur);
}

box.addEventListener('input', (e) => {
  const row = e.target.closest('[data-i]'); if (!row || !e.target.dataset.f) return;
  debts[+row.dataset.i][e.target.dataset.f] = e.target.value;
  store.write(KEY, debts);
});
box.addEventListener('click', (e) => {
  const b = e.target.closest('[data-rm]'); if (!b) return;
  debts.splice(+b.dataset.rm, 1); store.write(KEY, debts); renderRows(); calc();
});
$('[data-add]').addEventListener('click', () => {
  debts.push({ name: `Debt ${debts.length + 1}`, balance: '', apr: '', min: '' });
  store.write(KEY, debts); renderRows();
  box.querySelector(`#d-bal-${debts.length - 1}`).focus();
});

function calc() {
  const list = debts.map((d) => ({ name: d.name.trim() || 'Debt', balance: parseNum(d.balance) || 0, apr: parseNum(d.apr) || 0, min: parseNum(d.min) || 0 })).filter((d) => d.balance > 0);
  const extra = parseNum(form.querySelector('[data-k=extra]').value) || 0;
  if (!list.length) { last = null; ui.bigText('—'); ui.mean('Add a debt with its balance to see your plan.'); ['ava', 'snow', 'diff'].forEach((k) => ui.stat(k, '—')); return; }
  const a = debtPlan(list, extra, 'avalanche', cur), s = debtPlan(list, extra, 'snowball', cur);
  last = { a, s, extra };
  if (a.never) {
    ui.bigText('Never');
    ui.mean(`At ${m(a.budget)} a month the interest grows faster than you pay. Raise the minimums or the extra amount.`);
    ['ava', 'snow', 'diff'].forEach((k) => ui.stat(k, '—'));
    $('[data-order]').innerHTML = ''; return;
  }
  const today = isoDate(new Date());
  const best = a.interest <= s.interest ? a : s, name = best === a ? 'avalanche' : 'snowball';
  ui.big(best.months, (v) => `${Math.round(v)} months`);
  ui.mean(`<b>to zero</b> with the ${name} order, paying ${m(best.budget)} a month: debt-free in ${monthName(addMonths(today, best.months))}, after ${m(best.interest)} of interest.`);
  ui.stat('ava', m(a.interest));
  ui.stat('snow', m(s.interest));
  ui.stat('diff', a.interest === s.interest ? 'Same' : `${m(Math.abs(s.interest - a.interest))}${a.interest > s.interest ? ' more' : ''}`);
  const n = Math.max(a.series.length, s.series.length);
  const pad = (arr) => [...arr, ...Array(n - arr.length).fill(0)];
  lineChart($('#chart-debt'), [
    { name: 'Avalanche', values: pad(a.series).map((x) => x / 100), tone: 'accent' },
    { name: 'Snowball', values: pad(s.series).map((x) => x / 100), tone: 'warm' },
  ], Array.from({ length: n }, (_, i) => (i === 0 ? 'Today' : `Month ${i}`)), {
    fmt: (x) => formatMoney(minorOf(x, cur), cur), yFmt: compact, xTicks: [0, Math.round((n - 1) / 2), n - 1],
    label: `Total owed falls to zero in ${a.months} months with avalanche and ${s.months} with snowball.`,
  });
  const ol = (plan) => `<ol class="tl-order">${plan.order.map((d) => `<li><span>${esc(d.name)}</span><span class="t-meta">month ${d.month}</span></li>`).join('')}</ol>`;
  $('[data-order]').innerHTML = `<div class="tl-orders"><div><h4 class="tl-h4">Avalanche: highest rate first</h4>${ol(a)}<p class="tl-note">${a.months} months, ${m(a.interest)} interest</p></div><div><h4 class="tl-h4">Snowball: smallest balance first</h4>${ol(s)}<p class="tl-note">${s.months} months, ${m(s.interest)} interest</p></div></div>`;
}

ui.copy(() => last && !last.a.never ? `Debt payoff plan: avalanche ${last.a.months} months and ${m(last.a.interest)} interest; snowball ${last.s.months} months and ${m(last.s.interest)} interest. Order (avalanche): ${last.a.order.map((d) => d.name).join(', ')}. https://ai-bookkeeping.fullist.dev/tools/debt-payoff/` : 'Debt payoff plan: add your debts first.');
renderRows();
onInput(form, calc);
calc();
