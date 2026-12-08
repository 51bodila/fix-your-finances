import { answerCard, wireSegs, onInput, esc, store, currencySelect, reduced } from '/tools/_shared/tools.js';
import { parseCSV, guessColumns, findSubscriptions, sampleStatement, formatMoney, decimals, dayName, isoDate } from '/tools/_shared/calc.js';

const $ = (s) => document.querySelector(s);
const form = $('[data-inputs]');
const ui = answerCard();
wireSegs(form);

const sel = { date: $('#f-cd'), amount: $('#f-ca'), desc: $('#f-cx') };
const sign = form.querySelector('[data-k=sign]');
const fileNote = $('[data-file]');
const CUT = 'fyf:tools:subs-cut';
let cur = currencySelect($('[data-currency]'), (c) => { cur = c; calc(); });
let rows = [], map = null, sample = true, result = null;
const cut = new Set(store.read(CUT, []));
const money = (minor, o) => formatMoney(minor, cur, o);

function load(text, name, isSample) {
  rows = parseCSV(text).rows;
  sample = isSample;
  if (rows.length < 2) { fileNote.textContent = `${name} has no rows we could read. Export the statement as CSV from your bank’s website.`; return; }
  map = guessColumns(rows);
  const head = map.hasHeader ? rows[0] : rows[0].map((_, i) => `Column ${i + 1}`);
  for (const [k, s] of Object.entries(sel)) {
    s.innerHTML = head.map((h, i) => `<option value="${i}">${esc(h || `Column ${i + 1}`)}</option>`).join('');
    s.value = String(map[k]);
  }
  sign.value = String(map.spendSign);
  form.querySelector('[data-seg]')._place?.();
  fileNote.textContent = isSample ? 'Showing a made-up sample statement. Drop yours to replace it.' : `${name}: ${rows.length - (map.hasHeader ? 1 : 0)} lines read on this device.`;
  calc();
}

function calc() {
  if (!map) return;
  map = { ...map, date: +sel.date.value, amount: +sel.amount.value, desc: +sel.desc.value, spendSign: +sign.value };
  result = findSubscriptions(rows, map, cur);
  const { subs, total } = result;
  const dec = 10 ** decimals(cur);
  const saving = subs.filter((s) => cut.has(s.key)).reduce((a, s) => a + s.yearly, 0);
  if (!subs.length) {
    ui.bigText(money(0));
    ui.mean(result.scanned ? `No repeating charges in ${result.scanned} payments. Check the columns on the left, or use a statement covering at least three months.` : 'No payments found. Check that the amount and date columns are right.');
    ['month', 'count', 'save'].forEach((k) => ui.stat(k, '—'));
    $('[data-list]').innerHTML = '';
    return;
  }
  ui.big(total / dec, (v) => money(Math.round(v * dec)));
  ui.mean(`<b>a year</b> on ${subs.length} repeating charge${subs.length === 1 ? '' : 's'}, found in ${result.scanned} payments from ${esc(dayName(result.from))} to ${esc(dayName(result.to))}.`);
  ui.stat('month', money(Math.round(total / 12)));
  ui.stat('count', String(subs.length));
  ui.stat('save', saving ? `${money(saving)} a year` : 'None yet');
  const max = Math.max(...subs.map((s) => s.yearly));
  const list = $('[data-list]');
  const first = !list.childElementCount;
  list.innerHTML = `<ul class="tl-subs" role="list">${subs.map((s) => `
    <li class="tl-sub${cut.has(s.key) ? ' is-cut' : ''}">
      <label>
        <input type="checkbox" data-cut="${esc(s.key)}" ${cut.has(s.key) ? 'checked' : ''} aria-label="I would cancel ${esc(s.name)}">
        <span class="tl-sub__name">${esc(s.name)}<span class="tl-sub__meta">${esc(s.cadence)}, ${money(s.amount)} each, next about ${esc(dayName(s.next))}</span></span>
        <span class="tl-sub__yr">${money(s.yearly)}<small>a year</small></span>
      </label>
      <span class="tl-sub__bar" aria-hidden="true"><i style="transform:scaleX(${(s.yearly / max).toFixed(4)})"></i></span>
    </li>`).join('')}</ul>
    <p class="tl-note" style="margin-top:14px">${saving ? `Cancel the ticked ones and keep <b>${money(saving)}</b> a year, ${money(Math.round(saving / 12))} a month.` : 'Tick a charge to see what cancelling it saves.'}</p>`;
  if (first && !reduced()) list.querySelectorAll('.tl-sub__bar i').forEach((b, i) => b.animate([{ transform: 'scaleX(0)' }, { transform: b.style.transform }], { duration: 700, delay: 50 * i, easing: 'cubic-bezier(0.23, 1, 0.32, 1)', fill: 'backwards' }));
}

$('[data-list]').addEventListener('change', (e) => {
  const c = e.target.closest('[data-cut]'); if (!c) return;
  c.checked ? cut.add(c.dataset.cut) : cut.delete(c.dataset.cut);
  store.write(CUT, [...cut]);
  calc();
});

ui.copy(() => {
  if (!result || !result.subs.length) return 'No repeating charges found.';
  return `My repeating charges: ${formatMoney(result.total, cur)} a year.\n` + result.subs.map((s) => `${s.name}: ${formatMoney(s.amount, cur)} ${s.cadence.toLowerCase()}, ${formatMoney(s.yearly, cur)} a year`).join('\n') + '\nFound with https://ai-bookkeeping.fullist.dev/tools/find-subscriptions/';
});

// file in: the button, a drop anywhere on the box, or the sample
const file = $('#f-file'), drop = $('[data-drop]');
const read = (f) => { if (!f) return; const r = new FileReader(); r.onload = () => load(String(r.result || ''), f.name, false); r.onerror = () => (fileNote.textContent = 'This file could not be read. Try exporting it again as CSV.'); r.readAsText(f); };
file.addEventListener('change', () => read(file.files[0]));
['dragenter', 'dragover'].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.add('is-over'); }));
['dragleave', 'drop'].forEach((t) => drop.addEventListener(t, () => drop.classList.remove('is-over')));
drop.addEventListener('drop', (e) => { e.preventDefault(); read(e.dataTransfer.files[0]); });
$('[data-sample]').addEventListener('click', () => load(sampleStatement(isoDate(new Date())), 'Sample', true));
onInput($('[data-map]'), calc);

load(sampleStatement(isoDate(new Date())), 'Sample', true);
