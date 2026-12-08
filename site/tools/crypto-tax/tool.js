import { answerCard, wireSegs, persist, onInput, esc, store, barList } from '/tools/_shared/tools.js';
import { parseTrades, cryptoTax, taxYearOf, taxYearLabel, formatMoney, decimals, parseNum, decStr } from '/tools/_shared/calc.js';

const $ = (s) => document.querySelector(s);
const form = $('[data-inputs]');
const ui = answerCard();
const saved = store.read('fyf:tools:in:crypto-tax', {});
const io = persist('crypto-tax', form);
wireSegs(form);

// country rules: the registry's list, each country's file loaded on its own so one missing file never blocks the rest
let codes = ['US', 'UK', 'DE', 'UA', 'IN', 'BG'];
try { codes = (await import('/engine/tax/index.js')).countries || codes; } catch {}
const RULES = {};
await Promise.all(codes.map(async (c) => { try { RULES[c] = (await import(`/engine/tax/${c.toLowerCase()}.js`)).default; } catch {} }));

const ECB = new Set('AUD BRL CAD CHF CNY CZK DKK EUR GBP HKD HUF IDR ILS INR ISK JPY KRW MXN MYR NOK NZD PHP PLN RON SEK SGD THB TRY USD ZAR'.split(' '));
const STABLE = new Set(['USDT', 'USDC']);
const fxCache = new Map();

const f = {
  country: form.querySelector('[data-k=country]'), year: $('#f-year'), pcur: $('#f-pcur'), trades: $('#f-trades'),
  rate: $('#f-rate'), file: $('#f-file'),
};
const fxBox = $('[data-fx]'), fxNote = $('[data-fx-note]'), parseNote = $('[data-parse]');
const money = (minor, cur, o) => formatMoney(minor, cur, o);
const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return u; } };
const pct = (r) => (r == null ? 'none' : `${+(r * 100).toFixed(3)}%`);
const badge = (v) => v ? '<span class="badge badge--ok" title="Checked on the official page in the source link">Checked</span>' : '<span class="badge badge--muted" title="Not confirmed on an official page">Not confirmed</span>';
let last = null;

function yearsFor(trades, rules) {
  const ys = [...new Set(trades.filter((t) => t.side === 'SELL').map((t) => taxYearOf(t.date, rules.yearStart)))].sort((a, b) => b - a);
  return ys.length ? ys : [taxYearOf(new Date().toISOString().slice(0, 10), rules.yearStart)];
}

/** daily ECB rates for base -> quote across the trades' dates (cached per range for the visit and the day) */
async function loadTable(base, quote, from, to) {
  const key = `${base}:${quote}:${from}:${to}`;
  if (fxCache.has(key)) return fxCache.get(key);
  const lsKey = 'fyf:fx:ts:' + key;
  const hit = store.read(lsKey, null);
  if (hit) { fxCache.set(key, hit); return hit; }
  const p = (async () => {
    const qs = `${from}..${to}?base=${base}&symbols=${quote}`;
    let res;
    try { res = await fetch('https://api.frankfurter.dev/v1/' + qs); if (!res.ok) throw 0; }
    catch { res = await fetch('https://api.frankfurter.app/' + qs); }
    const j = await res.json();
    const days = {};
    for (const [d, r] of Object.entries(j.rates || {})) if (r[quote] != null) days[d] = { [quote]: String(r[quote]) };
    const table = { source: 'ECB via frankfurter.dev', base, days };
    if (Object.keys(days).length) store.write(lsKey, table);
    return table;
  })();
  fxCache.set(key, p);
  try { const t = await p; fxCache.set(key, t); return t; } catch (e) { fxCache.delete(key); throw e; }
}

async function calc() {
  const rules = RULES[f.country.value];
  const parsed = parseTrades(f.trades.value);
  const { trades, errors } = parsed;
  parseNote.classList.toggle('tl-note--warn', errors.length > 0);
  parseNote.innerHTML = trades.length || errors.length
    ? `${trades.length} trade${trades.length === 1 ? '' : 's'} read.${errors.length ? ' ' + errors.slice(0, 3).map((x) => `Line ${x.line}: ${esc(x.why)}.`).join(' ') + (errors.length > 3 ? ` ${errors.length - 3} more lines skipped.` : '') : ''}`
    : 'Add a trade on each line to begin.';
  if (!rules) { ui.bigText('—'); ui.mean('The rules for this country did not load. Reload the page to try again.'); return; }

  // tax years with sales
  const years = yearsFor(trades, rules);
  const want = Number(f.year.value || saved.year) || years[0];
  f.year.innerHTML = years.map((y) => `<option value="${y}">${taxYearLabel(y, rules.yearStart)}</option>`).join('');
  f.year.value = years.includes(want) ? String(want) : String(years[0]);
  const year = Number(f.year.value);

  const taxCur = rules.currency, priceCur = f.pcur.value;
  const base = STABLE.has(priceCur) ? 'USD' : priceCur;
  const needFx = base !== taxCur;
  const fx = {};
  fxBox.hidden = !needFx;
  if (needFx && trades.length) {
    const dates = trades.map((t) => t.date).sort();
    const from = new Date(Date.parse(dates[0]) - 12 * 864e5).toISOString().slice(0, 10), to = dates[dates.length - 1];
    $('[data-fx-label]').textContent = `1 ${base} in ${taxCur}`;
    $('[data-fx-unit]').textContent = taxCur;
    const manual = parseNum(f.rate.value);
    if (ECB.has(base) && ECB.has(taxCur) && !(manual > 0)) {
      try {
        fxNote.textContent = 'Loading the daily European Central Bank rates for your dates…';
        fx.table = await loadTable(base, taxCur, from, to);
        f.rate.placeholder = 'ECB rate of each trade date';
        fxNote.textContent = `Each trade is converted at the ECB rate of its date (${Object.keys(fx.table.days).length} days loaded). Type one rate here to use it for every trade instead.`;
      } catch {
        fxNote.textContent = `Could not load exchange rates (offline?). Type how many ${taxCur} one ${base} was worth.`;
        f.rate.placeholder = 'For example 0.79';
      }
    } else if (manual > 0) {
      fx.manual = [...new Set(trades.map((t) => t.date))].map((d) => ({ date: d, base, quote: taxCur, rate: decStr(f.rate.value) }));
      fxNote.textContent = `Every trade uses 1 ${base} = ${f.rate.value} ${taxCur}. Clear the field to use the ECB rate of each date${ECB.has(base) && ECB.has(taxCur) ? '' : ' (not available for this pair)'}.`;
    } else {
      fxNote.textContent = `The ECB does not publish ${ECB.has(base) ? taxCur : base}. Type how many ${taxCur} one ${base} was worth around your trade dates.`;
      f.rate.placeholder = 'For example 41.5';
    }
  }

  const r = cryptoTax({ trades, priceCur, rules, year, fx });
  last = { r, rules, priceCur, year };
  const dec = 10 ** decimals(taxCur);
  const cls = r.classes.find((c) => c.kind === 'crypto') || r.classes[0];
  const period = `${taxYearLabel(year, rules.yearStart)}${rules.yearStart !== '01-01' ? `, ${r.period.from} to ${r.period.to}` : ''}`;
  $('[data-period]').textContent = `Tax year ${period}`;

  if (r.missingRates.length && !fx.table && !fx.manual) {
    ui.bigText('—');
    ui.mean(`Add the exchange rate on the left to turn your ${esc(base)} prices into ${esc(taxCur)}.`);
    ['gains', 'losses', 'taxable'].forEach((k) => ui.stat(k, '—'));
    $('[data-rows]').innerHTML = ''; $('[data-assets]').innerHTML = '';
    return;
  }
  if (!r.sales || !cls) {
    ui.big(0, (v) => money(Math.round(v * dec), taxCur));
    ui.mean(trades.length ? `No sales in tax year ${esc(taxYearLabel(year, rules.yearStart))}. Only a sell (or a swap) creates a gain or a loss.` : 'Paste your trades on the left. Only sells create a gain or a loss.');
    ['gains', 'losses', 'taxable'].forEach((k) => ui.stat(k, money(0, taxCur)));
    $('[data-rows]').innerHTML = ''; $('[data-assets]').innerHTML = '<p class="tl-note">Nothing sold in this tax year.</p>';
    $('[data-rule]').textContent = ''; $('[data-filing]').textContent = '';
    return;
  }

  ui.big(r.total / dec, (v) => money(Math.round(v * dec), taxCur));
  ui.mean(`<b>Estimated tax</b> in ${['US', 'UK'].includes(rules.code) ? 'the ' : ''}${esc(rules.name)} for ${esc(taxYearLabel(year, rules.yearStart))}, from ${r.sales} sale${r.sales === 1 ? '' : 's'}${r.unmatched.length ? `. You sold more ${esc(r.unmatched.join(', '))} than the list shows you bought; that part counts as bought for 0.` : '.'}`);
  ui.stat('gains', money(cls.gains, taxCur));
  ui.stat('losses', money(cls.losses, taxCur));
  ui.stat('taxable', money(cls.taxable, taxCur));

  const cfg = rules.classes.crypto || {};
  const rateText = cls.longRate != null && cfg.longAfterDays ? `${pct(cls.rate)} held under ${Math.round(cfg.longAfterDays / 30.4)} months, ${pct(cls.longRate)} after` : pct(cls.rate);
  $('[data-rows]').innerHTML = [
    ['Gains', money(cls.gains, taxCur), ''],
    ['Losses', money(-cls.losses, taxCur), ''],
    cfg.allowance ? ['Tax-free allowance used', money(cls.allowanceUsed, taxCur), badge(cls.verified)] : null,
    cls.exemptNet ? ['Tax-free (held long enough)', money(cls.exemptNet, taxCur), badge(cls.verified)] : null,
    ['Taxable', money(cls.taxable, taxCur), badge(cls.verified)],
    ['Rate', rateText + (cfg.levy ? ` + ${pct(cfg.levy)} levy` : '') + (cfg.surcharge ? ` + ${pct(cfg.surcharge)} cess` : ''), badge(cls.verified)],
    ['Tax', money(cls.tax, taxCur), badge(cls.verified)],
  ].filter(Boolean).map(([k, v, b]) => `<div><dt>${k}</dt><dd>${esc(v)}${b}</dd></div>`).join('');
  $('[data-rule]').innerHTML = `${esc(cls.note)}${cls.source ? ` Source: <a href="${esc(cls.source)}" rel="noopener">${esc(host(cls.source))}</a>.` : ''}`;
  $('[data-filing]').innerHTML = r.filing ? `File with ${esc(r.filing.form)}. Deadline: ${esc(r.filing.deadline)}.${r.filing.url ? ` <a href="${esc(r.filing.url)}" rel="noopener">${esc(host(r.filing.url))}</a>` : ''}` : '';

  barList($('[data-assets]'), r.byAsset.map((a) => ({
    label: a.asset, value: a.gain, tone: a.gain >= 0 ? 'accent' : 'warm',
    text: money(a.gain, a.currency, { sign: true }),
  })));
}

ui.copy(() => {
  if (!last || !last.r.classes.length) return 'Crypto tax estimate: no sales yet.';
  const { r, rules, year } = last; const c = r.classes[0];
  return `Crypto tax estimate, ${rules.name}, tax year ${taxYearLabel(year, rules.yearStart)}: ${formatMoney(r.total, r.currency)} (gains ${formatMoney(c.gains, r.currency)}, losses ${formatMoney(c.losses, r.currency)}, taxable ${formatMoney(c.taxable, r.currency)}). Estimate, not tax advice. https://ai-bookkeeping.fullist.dev/tools/crypto-tax/`;
});

// a CSV file from the button or dropped on the box
function readFile(file) {
  if (!file) return;
  const fr = new FileReader();
  fr.onload = () => {
    f.trades.value = String(fr.result || '');
    const q = parseTrades(f.trades.value).quote;
    if (q && [...f.pcur.options].some((o) => o.value === q)) f.pcur.value = q;
    f.trades.dispatchEvent(new Event('input', { bubbles: true }));
  };
  fr.readAsText(file);
}
f.file.addEventListener('change', () => readFile(f.file.files[0]));
f.trades.addEventListener('dragover', (e) => { e.preventDefault(); f.trades.classList.add('is-over'); });
f.trades.addEventListener('dragleave', () => f.trades.classList.remove('is-over'));
f.trades.addEventListener('drop', (e) => { e.preventDefault(); f.trades.classList.remove('is-over'); readFile(e.dataTransfer.files[0]); });

let busy = Promise.resolve();
const run = () => { busy = busy.then(calc).catch((e) => console.error(e)); };
onInput(form, run);
run();
void io;
