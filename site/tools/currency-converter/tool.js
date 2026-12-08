import { answerCard, persist, onInput, store, esc, copyText, toast, preferredCurrency } from '/tools/_shared/tools.js';
import { parseNum, convertAmount, dayName, isoDate } from '/tools/_shared/calc.js';

const $ = (s) => document.querySelector(s);
const form = $('[data-inputs]');
const ui = answerCard();
const KEY = 'fyf:fx:latest';
const NAMES = { AUD: 'Australian dollar', BRL: 'Brazilian real', CAD: 'Canadian dollar', CHF: 'Swiss franc', CNY: 'Chinese yuan', CZK: 'Czech koruna', DKK: 'Danish krone', EUR: 'Euro', GBP: 'British pound', HKD: 'Hong Kong dollar', HUF: 'Hungarian forint', IDR: 'Indonesian rupiah', ILS: 'Israeli shekel', INR: 'Indian rupee', ISK: 'Icelandic króna', JPY: 'Japanese yen', KRW: 'South Korean won', MXN: 'Mexican peso', MYR: 'Malaysian ringgit', NOK: 'Norwegian krone', NZD: 'New Zealand dollar', PHP: 'Philippine peso', PLN: 'Polish złoty', RON: 'Romanian leu', SEK: 'Swedish krona', SGD: 'Singapore dollar', THB: 'Thai baht', TRY: 'Turkish lira', USD: 'US dollar', ZAR: 'South African rand' };
const from = $('#f-from'), to = $('#f-to'), status = $('[data-status]');
let table = store.read(KEY, null), live = false, last = null;

const fmt = (v, c) => { try { return new Intl.NumberFormat('en-US', { style: 'currency', currency: c, currencyDisplay: 'narrowSymbol', maximumFractionDigits: v !== 0 && Math.abs(v) < 1 ? 4 : 2 }).format(v); } catch { return `${v.toFixed(2)} ${c}`; } };
const rateText = (r) => r >= 100 ? r.toFixed(2) : r >= 1 ? r.toFixed(4) : r.toPrecision(4);

function fillSelects() {
  const codes = ['EUR', ...Object.keys(table.rates)].filter((c, i, a) => a.indexOf(c) === i).sort();
  const opts = codes.map((c) => `<option value="${c}">${c}, ${esc(NAMES[c] || c)}</option>`).join('');
  const f = from.value || store.read('fyf:tools:in:currency-converter', {}).from, t = to.value || store.read('fyf:tools:in:currency-converter', {}).to;
  from.innerHTML = opts; to.innerHTML = opts;
  const mine = preferredCurrency();
  from.value = codes.includes(f) ? f : mine === 'USD' ? 'EUR' : 'USD';
  to.value = codes.includes(t) ? t : codes.includes(mine) && mine !== from.value ? mine : 'EUR';
}

async function load() {
  const today = isoDate(new Date());
  if (table && table.fetched === today) { live = true; return; } // one download a day is enough: the ECB publishes once a working day
  status.textContent = 'Getting today’s rates…';
  try {
    let res;
    try { res = await fetch('https://api.frankfurter.dev/v1/latest?base=EUR'); if (!res.ok) throw 0; }
    catch { res = await fetch('https://api.frankfurter.app/latest?from=EUR'); }
    const j = await res.json();
    if (!j || !j.rates) throw new Error('no rates');
    table = { base: 'EUR', date: j.date, rates: j.rates, fetched: today };
    store.write(KEY, table);
    live = true;
  } catch {
    live = false;
  }
}

function calc() {
  if (!table) return;
  const amt = parseNum(form.querySelector('[data-k=amount]').value);
  const a = Number.isFinite(amt) ? amt : 0;
  const r = convertAmount(a, from.value, to.value, table);
  if (!r) return;
  const back = convertAmount(1, to.value, from.value, table);
  last = { a, r, f: from.value, t: to.value };
  ui.big(r.value, (v) => fmt(v, to.value));
  ui.mean(`<b>for ${esc(fmt(a, from.value))}</b> at the European Central Bank rate of ${esc(dayName(table.date))}: 1 ${from.value} = ${rateText(r.rate)} ${to.value}.`);
  ui.stat('inv', `${rateText(back.rate)} ${from.value}`);
  const invLabel = document.querySelector('[data-s=inv] + span'); if (invLabel) invLabel.textContent = `For 1 ${to.value}`;
  ui.stat('date', dayName(table.date));
  ui.stat('src', live ? 'Up to date' : 'Saved, offline');
  status.textContent = live ? `Rates from frankfurter.dev (European Central Bank), saved on this device on ${dayName(table.fetched)}.` : `You are offline. Using the rates saved on ${dayName(table.fetched)}, published ${dayName(table.date)}.`;
  status.classList.toggle('tl-note--warn', !live);
  const amounts = [1, 10, 100, 1000, 10000];
  $('[data-table]').innerHTML = `<table class="tl-table"><thead><tr><th scope="col">${from.value}</th><th scope="col" class="r">${to.value}</th></tr></thead><tbody>${amounts.map((x) => `<tr><td>${esc(fmt(x, from.value))}</td><td class="r">${esc(fmt(x * r.rate, to.value))}</td></tr>`).join('')}</tbody></table>`;
}

$('[data-swap]').addEventListener('click', () => {
  [from.value, to.value] = [to.value, from.value];
  from.dispatchEvent(new Event('change', { bubbles: true }));
});
$('[data-line]').addEventListener('click', async () => {
  if (!last) return;
  const line = `rate | ${table.date} | ${last.f}/${last.t}=${rateText(last.r.rate)} | src=ecb`;
  const ok = await copyText(line);
  toast(ok ? `Copied: ${line}` : 'Your browser blocked the clipboard.', ok ? 'ok' : 'error');
});
ui.copy(() => last ? `${fmt(last.a, last.f)} = ${fmt(last.r.value, last.t)} (1 ${last.f} = ${rateText(last.r.rate)} ${last.t}, ECB rate of ${table.date}). https://ai-bookkeeping.fullist.dev/tools/currency-converter/` : '');

await load();
if (!table) {
  ui.bigText('—');
  ui.mean('No exchange rates yet: this device has never loaded them and it is offline now. Connect once and they are kept for offline use.');
  status.textContent = 'Could not reach frankfurter.dev.';
} else {
  fillSelects();
  persist('currency-converter', form);
  onInput(form, calc);
  calc();
}
