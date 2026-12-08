import { answerCard, persist, onInput, currencySelect, currencySign, fieldError, reduced, esc } from '/tools/_shared/tools.js';
import { parseNum, savingsGoal, formatMoney, minorOf, isoDate } from '/tools/_shared/calc.js';

const $ = (s) => document.querySelector(s);
const form = $('[data-inputs]');
const ui = answerCard();
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const now = new Date();
const bym = $('#f-bym'), byy = $('#f-byy');
bym.innerHTML = MONTHS.map((n, i) => `<option value="${String(i + 1).padStart(2, '0')}">${n}</option>`).join('');
byy.innerHTML = Array.from({ length: 31 }, (_, i) => now.getFullYear() + i).map((y) => `<option>${y}</option>`).join('');
bym.value = String(now.getMonth() + 1).padStart(2, '0'); byy.value = String(now.getFullYear() + 2); // two years out by default
persist('savings-goal', form);
let cur = currencySelect($('[data-currency]'), (c) => { cur = c; currencySign(c); calc(); });
currencySign(cur);
const m = (x) => formatMoney(minorOf(x, cur), cur);
const v = (k) => { const el = form.querySelector(`[data-k=${k}]`); const n = parseNum(el.value); fieldError(el, el.value.trim() && !Number.isFinite(n) ? 'Type a number.' : ''); return Number.isFinite(n) ? n : 0; };
let last = null, drawn = false;

function jar(pct, animate) {
  const top = 32, bottom = 114, rows = Math.round((Math.max(0, Math.min(1, pct)) * (bottom - top)) / 6.5);
  let seed = 7; const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296);
  const coins = [];
  for (let r = 0; r < rows; r++) {
    const y = bottom - 3 - r * 6.5;
    for (const x of r % 2 ? [39, 59] : [30, 50, 70]) coins.push(`<ellipse cx="${(x + (rnd() - 0.5) * 3).toFixed(1)}" cy="${(y + (rnd() - 0.5) * 1.2).toFixed(1)}" rx="9" ry="3.1" style="--row:${r}"/>`);
  }
  const body = 'M16 44 Q16 26 32 26 H68 Q84 26 84 44 V106 Q84 120 70 120 H30 Q16 120 16 106 Z';
  return `<svg class="tl-jar${animate && !reduced() ? ' is-dropping' : ''}" viewBox="0 0 100 124" aria-hidden="true">
    <defs><clipPath id="tl-jar-clip"><path d="M20 46 Q20 30 34 30 H66 Q80 30 80 46 V104 Q80 116 68 116 H32 Q20 116 20 104 Z"/></clipPath></defs>
    <rect class="tl-jar__lid" x="26" y="6" width="48" height="13" rx="5"/><rect class="tl-jar__neck" x="30" y="18" width="40" height="9" rx="2"/>
    <path class="tl-jar__glass" d="${body}"/><g clip-path="url(#tl-jar-clip)" class="tl-jar__coins">${coins.join('')}</g>
    <path class="tl-jar__rim" d="${body}"/><rect class="tl-jar__shine" x="22" y="40" width="5" height="54" rx="2.5"/></svg>`;
}

function calc() {
  const inp = { target: v('target'), byMonth: `${byy.value}-${bym.value}`, saved: v('saved'), returnPct: v('ret'), today: isoDate(new Date()) };
  const r = savingsGoal(inp);
  const goal = `${MONTHS[+bym.value - 1]} ${byy.value}`;
  if (r.error) { last = null; ui.bigText('—'); ui.mean(esc(r.error)); ['months', 'pct', 'growth'].forEach((k) => ui.stat(k, '—')); return; }
  last = { r, inp, goal };
  ui.big(r.perMonth, m);
  ui.mean(r.done ? `<b>a month</b>: what you have already grows to ${m(inp.target)} by ${goal}. Nothing more to add.` : `<b>a month</b> for ${r.months} months gets you to <b>${m(inp.target)}</b> by ${goal}.`);
  ui.stat('months', String(r.months));
  ui.stat('pct', `${Math.round(r.pct * 100)}%`);
  ui.stat('growth', m(r.growth));
  $('[data-jar]').innerHTML = `${jar(r.pct, !drawn)}<div class="tl-jar__txt"><b>${m(inp.saved)}</b><span>of ${m(inp.target)}, ${Math.round(r.pct * 100)}% there</span><p>Put ${m(r.perMonth)} in on the same day each month and the jar is full in ${goal}.</p></div>`;
  drawn = true;
}

ui.copy(() => last ? `Savings goal: ${m(last.inp.target)} by ${last.goal}. Put away ${m(last.r.perMonth)} a month for ${last.r.months} months (have ${m(last.inp.saved)} now). https://ai-bookkeeping.fullist.dev/tools/savings-goal/` : 'Savings goal: pick a month after this one.');
onInput(form, calc);
calc();
