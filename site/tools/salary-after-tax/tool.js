import { answerCard, persist, onInput, wireSegs, currencySign, splitBar, fieldError, esc } from '/tools/_shared/tools.js';
import { parseNum, salaryAfterTax, SALARY, formatMoney, minorOf } from '/tools/_shared/calc.js';

const $ = (s) => document.querySelector(s);
const form = $('[data-inputs]');
const ui = answerCard();
persist('salary-after-tax', form);
wireSegs(form);
const el = (k) => form.querySelector(`[data-k=${k}]`);
const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return u; } };
const TYPICAL = { US: 75000, UK: 45000, DE: 55000, UA: 600000, IN: 1800000, BG: 30000 };
let last = null, country = el('country').value;

function calc() {
  const cc = el('country').value, info = SALARY[cc], cur = info.currency;
  if (cc !== country) { // a new country: start from a typical salary there, in its own currency
    country = cc;
    el('gross').value = String(el('per').value === 'month' ? Math.round(TYPICAL[cc] / 12) : TYPICAL[cc]);
  }
  currencySign(cur);
  const m = (x) => formatMoney(minorOf(x, cur), cur);
  const raw = parseNum(el('gross').value);
  fieldError(el('gross'), el('gross').value.trim() && !Number.isFinite(raw) ? 'Type your salary as a number, like 55000.' : '');
  const gross = (Number.isFinite(raw) ? raw : 0) * (el('per').value === 'month' ? 12 : 1);
  const r = salaryAfterTax(cc, gross);
  last = { r, cc, m };
  const tax = r.parts.filter((p) => p.kind === 'tax').reduce((s, p) => s + p.amount, 0);
  const social = r.parts.filter((p) => p.kind === 'social').reduce((s, p) => s + p.amount, 0);
  ui.big(r.monthly, m);
  ui.mean(`<b>a month after tax</b> in ${['US', 'UK'].includes(cc) ? 'the ' : ''}${esc(info.name)}. You keep <b>${Math.round((1 - r.effective) * 100)}%</b> of ${m(gross)} a year.`);
  ui.stat('year', m(r.net));
  ui.stat('tax', m(tax));
  ui.stat('social', social ? m(social) : 'None');
  $('[data-year]').textContent = `Rates for ${info.year}`;
  splitBar($('[data-split]'), [
    { label: 'Take-home', value: r.net, tone: 'accent' },
    { label: 'Income tax', value: tax, tone: 'warm' },
    { label: 'Contributions', value: social, tone: 'ink' },
  ], m);
  $('[data-rows]').innerHTML = [['Gross a year', m(gross)], ...r.parts.map((p) => [p.label, '−' + m(p.amount)]), ['Take-home a year', m(r.net)]]
    .map(([k, val]) => `<div><dt>${esc(k)}</dt><dd>${esc(val)}</dd></div>`).join('');
  $('[data-scope]').textContent = info.scope;
  $('[data-source]').innerHTML = `${info.checked ? '<span class="badge badge--ok">Checked</span>' : '<span class="badge badge--muted">Not confirmed</span>'} Source: <a href="${esc(info.source)}" rel="noopener">${esc(host(info.source))}</a>${info.source2 ? `, <a href="${esc(info.source2)}" rel="noopener">${esc(host(info.source2))}</a>` : ''}. Tax year ${esc(info.year)}.`;
}

ui.copy(() => `Salary after tax in ${SALARY[last.cc].name}: ${last.m(last.r.monthly)} a month, ${last.m(last.r.net)} a year from ${last.m(last.r.gross)} gross (estimate, ${SALARY[last.cc].year} rates). https://ai-bookkeeping.fullist.dev/tools/salary-after-tax/`);
// switching between a year and a month converts the number so the salary itself stays the same
let per = el('per').value;
form.addEventListener('input', (e) => {
  if (e.target !== el('per') || el('per').value === per) return;
  const n = parseNum(el('gross').value);
  if (Number.isFinite(n)) el('gross').value = String(Math.round(el('per').value === 'month' ? n / 12 : n * 12));
  per = el('per').value;
}, true);
onInput(form, calc);
calc();
