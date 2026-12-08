// "Spending" chart card: Day / Week / Month, stacked by group, a proportion bar and a legend with totals.
// Built from the sleep-tracker card in the owner's screen recording, for money.
//   const card = createSpendCard(el, deps);   card.update({ s, st, today }, { animate });   card.destroy();
// Data: the month Summary (s) for totals, book.state().ops for the groups. All ops are converted to the
// main currency the same way the engine does, so the period total here equals s.spent.
// Marks follow the dataviz rules: bars up to 24px with 2px surface gaps and 4px rounded tops, solid hairline
// grid, one dark tooltip listing every group (value first), tooltips never the only way to a value (sr-only table).
import { segmented, reducedMotion, esc } from './shell.js';

const pad = (n) => String(n).padStart(2, '0');
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const asDate = (s) => new Date(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10) || 1);
const addDays = (s, n) => { const d = asDate(s); d.setDate(d.getDate() + n); return ymd(d); };
const daysIn = (m) => new Date(+m.slice(0, 4), +m.slice(5, 7), 0).getDate();
const shortDate = (s) => asDate(s).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
const longDate = (s) => asDate(s).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
const MINUS = '−';

export const GROUPS = [
  { id: 'bills', name: 'Bills', css: 'var(--g-bills)', re: /rent|home|hous|mortgage|utilit|electric|water|internet|phone|mobile|insur|subscri|stream|health|pharm|doctor|dent|medic|tax|loan|аренд|оренд|подпис|здоров/ },
  { id: 'food', name: 'Food', css: 'var(--g-food)', re: /food|grocer|eat|restaurant|lunch|dinner|breakfast|coffee|cafe|café|takeaway|snack|продукт|кофе|обед|обід/ },
  { id: 'move', name: 'Getting around', css: 'var(--g-move)', re: /transport|taxi|uber|subway|metro|bus|train|car\b|fuel|petrol|parking|bike|такси|транспорт/ },
  { id: 'fun', name: 'Fun & shopping', css: 'var(--g-fun)', re: /fun|entertain|cinema|movie|game|concert|shop|cloth|gift|travel|trip|hotel|vacation|hobby|sport|gym|flight|подар|развлеч|покуп/ },
  { id: 'other', name: 'Other', css: 'var(--g-other)', re: null },
];
export function groupOf(op, st) {
  const cat = op.cat && st.categories ? st.categories[op.cat] : null;
  const hay = `${op.cat || ''} ${cat ? cat.name : ''} ${cat ? '' : op.desc || ''}`.toLowerCase();
  for (const g of GROUPS) if (g.re && g.re.test(hay)) return g.id;
  return 'other';
}

function niceCeil(v) {
  if (v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * p >= v) return m * p;
  return 10 * p;
}
// Shares that add up to exactly 100 (largest remainder), so the legend never shows 99% or 101%.
function shares(values) {
  const total = values.reduce((a, b) => a + b, 0);
  if (!total) return values.map(() => 0);
  const raw = values.map((v) => (v / total) * 100);
  const out = raw.map(Math.floor);
  let left = 100 - out.reduce((a, b) => a + b, 0);
  raw.map((r, i) => [r - Math.floor(r), i]).sort((a, b) => b[0] - a[0]).forEach(([, i]) => { if (left-- > 0) out[i]++; });
  return out;
}

export function createSpendCard(el, deps) {
  const { money, moneyRoll, roll } = deps;
  const KEY = 'fyf:spend-view';
  let view = sessionStorage.getItem(KEY) || 'month';
  if (!['day', 'week', 'month'].includes(view)) view = 'month';
  let eng = null;
  import('/engine/index.js').then((m) => { eng = m; }).catch(() => {});
  let ctx = null;            // the latest { s, st, today }
  let cols = [];             // what each column / block says (for the tooltip and the table)
  let activeIdx = -1;
  let prevHeights = new Map();
  let morphTimer = 0;
  const offs = [];

  el.classList.add('sc');
  el.setAttribute('aria-labelledby', 'sc-t');
  el.innerHTML = `
    <header class="sc__head">
      <h2 class="sc__period" id="sc-t"><i class="sc__dot" aria-hidden="true"></i><span data-label>This month</span><b data-range></b></h2>
      <div class="seg sc__seg" role="tablist" aria-label="Spending period">
        <span class="seg__thumb" aria-hidden="true"></span>
        <button type="button" class="seg__btn" role="tab" data-value="day" aria-selected="${view === 'day'}">Day</button>
        <button type="button" class="seg__btn" role="tab" data-value="week" aria-selected="${view === 'week'}">Week</button>
        <button type="button" class="seg__btn" role="tab" data-value="month" aria-selected="${view === 'month'}">Month</button>
      </div>
    </header>
    <div class="sc__top">
      <div class="sc__fig">
        <p class="sc__cap" data-fcap>Spent</p>
        <p class="sc__bigrow"><span class="sc__big num" data-big></span><span class="sc__suffix" data-suffix></span></p>
      </div>
      <dl class="sc__stats">
        <div><dt data-sl="0"></dt><dd><span class="num" data-sv="0"></span><small class="sc__d" data-sd="0"></small></dd></div>
        <div><dt data-sl="1"></dt><dd><span class="num" data-sv="1"></span><small class="sc__d" data-sd="1"></small></dd></div>
        <div><dt data-sl="2"></dt><dd><span class="num" data-sv="2"></span><small class="sc__d" data-sd="2"></small></dd></div>
      </dl>
    </div>
    <div class="sc__body" role="tabpanel" aria-label="Spending chart">
      <div class="sc__plot" data-plot tabindex="0" role="group" aria-label="Spending chart. Use the left and right arrow keys to move between bars.">
        <div class="sc__grid" data-grid aria-hidden="true"></div>
        <div class="sc__layer" data-layer></div>
        <div class="sc__tip" data-tip role="status" hidden></div>
      </div>
      <div class="sc__x" data-x aria-hidden="true"></div>
    </div>
    <div class="sc__foot">
      <div class="sc__prop" data-prop role="img"></div>
      <ul class="sc__legend" data-legend></ul>
    </div>
    <div class="sr-only"><table data-table></table></div>`; /* the 1px box clips the table (a table ignores width:1px itself) */
  const $ = (q) => el.querySelector(q);
  const plot = $('[data-plot]'), layer = $('[data-layer]'), tip = $('[data-tip]');
  const big = moneyRoll($('[data-big]'));
  const sv = [0, 1, 2].map((i) => roll($(`[data-sv="${i}"]`)));

  const seg = segmented($('.sc__seg'), (v) => setView(v));
  offs.push(() => seg.destroy());

  /* ---------------------------------------------------------------- data */
  const convert = (op, main) => {
    if (op.currency === main) return -op.amount;
    if (!eng || !ctx.st.rates) return null;
    try { const r = eng.convert(op.amount, op.currency, main, op.date, ctx.st.rates); return r ? -r.minor : null; } catch { return null; }
  };
  function spendIn(from, to) {
    const { s, st } = ctx;
    const out = [];
    for (const op of st.ops || []) {
      if (op.amount >= 0 || op.date < from || op.date > to) continue;
      const v = convert(op, s.currency);
      if (v == null || v <= 0) continue;
      out.push({ date: op.date, time: op.time || null, desc: op.desc || 'Entry', amt: v, g: groupOf(op, st) });
    }
    return out;
  }
  function period() {
    const { s, today } = ctx;
    const end = s.isCurrent ? today : `${s.month}-${pad(daysIn(s.month))}`;
    const first = `${s.month}-01`;
    if (view === 'month') {
      const elapsed = +end.slice(8, 10);
      // early in a month the calendar month is mostly empty, so show the last 30 days (labelled as such) until day 15
      if (s.isCurrent && elapsed < 15) { const from = addDays(end, -29); return { from, to: end, days: 30, elapsed: 30, trailing: true, label: 'Last 30 days', range: `${shortDate(from)} – ${shortDate(end)}`, end }; }
      return { from: first, to: end, days: daysIn(s.month), elapsed, label: s.isCurrent ? 'This month' : asDate(first).toLocaleDateString('en-US', { month: 'long' }), range: `${shortDate(first)} – ${shortDate(end)}`, end };
    }
    if (view === 'week') return { from: addDays(end, -6), to: end, days: 7, elapsed: 7, label: 'Last 7 days', range: `${shortDate(addDays(end, -6))} – ${shortDate(end)}`, end };
    return { from: end, to: end, days: 1, elapsed: 1, label: s.isCurrent ? 'Today' : 'Last day', range: longDate(end), end };
  }

  /* ---------------------------------------------------------------- header, figure, stats */
  function paintHead(P, items) {
    const { s } = ctx, c = s.currency;
    const total = items.reduce((a, o) => a + o.amt, 0);
    $('[data-label]').textContent = P.label;
    $('[data-range]').textContent = P.range;
    $('[data-fcap]').textContent = view === 'month' ? (P.trailing ? 'Spent in the last 30 days' : `Spent in ${asDate(P.from).toLocaleDateString('en-US', { month: 'long' })}`) : view === 'week' ? 'Spent, last 7 days' : `Spent ${s.isCurrent ? 'today' : 'that day'}`;
    big.set(total, c, true);
    $('[data-suffix]').textContent = view === 'month' && !P.trailing && s.plan ? `of ${money(s.plan, c, { whole: true })} plan` : '';
    const days = Math.max(1, P.elapsed);
    const avg = Math.round(total / days);
    const stats = [];
    const delta = (now, then, goodDown = true) => (then > 0 ? { pct: Math.round(((now - then) / then) * 100), good: goodDown ? now <= then : now >= then } : null);
    if (view === 'month' && P.trailing) {
      const prior = spendIn(addDays(P.from, -30), addDays(P.from, -1)).reduce((a, o) => a + o.amt, 0);
      stats.push(['Daily average', money(avg, c, { whole: true }), null]);
      stats.push(['vs the 30 days before', prior ? '' : '—', prior ? delta(total, prior) : null]);
    } else if (view === 'month') {
      const prevAvg = s.prev && s.prev.spent > 0 ? s.prev.spent / daysIn(s.prev.month) : 0;
      stats.push(['Daily average', money(avg, c, { whole: true }), null]);
      stats.push([s.prev ? `vs ${asDate(s.prev.month + '-01').toLocaleDateString('en-US', { month: 'short' })} avg day` : 'vs last month', prevAvg ? '' : '—', prevAvg ? delta(avg, prevAvg) : null]);
    } else if (view === 'week') {
      const prior = spendIn(addDays(P.from, -7), addDays(P.from, -1)).reduce((a, o) => a + o.amt, 0);
      stats.push(['Daily average', money(avg, c, { whole: true }), null]);
      stats.push(['vs the 7 days before', prior ? '' : '—', prior ? delta(total, prior) : null]);
    } else {
      // a typical day = the median day with spending this month (rent day would skew an average)
      const days = (s.daily || []).map((d) => d.spent).filter((v) => v > 0).sort((a, b) => a - b);
      const typical = days.length ? days[Math.floor(days.length / 2)] : 0;
      stats.push(['Entries', String(items.length), null]);
      stats.push(['vs your typical day', typical ? '' : '—', typical ? delta(total, typical) : null]);
    }
    stats.push([s.isCurrent ? 'Left to spend' : 'Left at month end', money(s.left, c, { whole: true }), null, s.left < 0]);
    stats.forEach(([label, val, d, neg], i) => {
      $(`[data-sl="${i}"]`).textContent = label;
      sv[i].set(val, true);
      const dd = $(`[data-sd="${i}"]`);
      dd.textContent = d ? `${d.pct > 0 ? '+' : d.pct < 0 ? MINUS : ''}${Math.abs(d.pct)}%` : '';
      dd.className = `sc__d ${d ? (d.pct === 0 ? '' : d.good ? 'is-good' : 'is-bad') : ''}`;
      $(`[data-sv="${i}"]`).classList.toggle('is-neg', !!neg);
      if (d && !val) $(`[data-sv="${i}"]`).textContent = '';
    });
    // when the stat is only a delta, show the delta big
    [1].forEach((i) => {
      const dd = $(`[data-sd="${i}"]`);
      const only = !$(`[data-sv="${i}"]`).textContent.trim() || $(`[data-sv="${i}"]`).textContent === '';
      dd.classList.toggle('is-lead', only && !!dd.textContent);
    });
  }

  /* ---------------------------------------------------------------- footer: proportion bar + legend */
  function paintFoot(P, items, overDays) {
    const c = ctx.s.currency;
    const totals = GROUPS.map((g) => items.filter((o) => o.g === g.id).reduce((a, o) => a + o.amt, 0));
    const pct = shares(totals);
    const sum = totals.reduce((a, b) => a + b, 0);
    const prop = $('[data-prop]');
    prop.innerHTML = GROUPS.map((g, i) => (totals[i] ? `<i style="--c:${g.css};flex:${totals[i]} 1 0;--i:${i}" class="sc__ps"></i>` : '')).join('') || '<i class="sc__ps sc__ps--empty"></i>';
    prop.setAttribute('aria-label', sum ? `Share by group: ${GROUPS.map((g, i) => (totals[i] ? `${g.name} ${pct[i]}%` : '')).filter(Boolean).join(', ')}` : 'Nothing spent in this period');
    $('[data-legend]').innerHTML = GROUPS.map((g, i) => `
      <li class="${totals[i] ? '' : 'is-zero'}"><span class="sc__sw" style="--c:${g.css}" aria-hidden="true"></span><span class="sc__ln">${esc(g.name)}</span><span class="sc__vals"><b class="sc__lv num">${money(totals[i], c, { whole: true })}</b><span class="sc__lp num">${pct[i]}%</span></span></li>`).join('')
      + (overDays != null ? `<li class="sc__over"><span class="sc__sw sc__sw--cap" aria-hidden="true"></span><span class="sc__ln">Over the daily plan</span><span class="sc__vals"><b class="sc__lv num">${overDays}</b><span class="sc__lp">${overDays === 1 ? 'day' : 'days'}</span></span></li>` : '');
    return { totals, pct };
  }

  /* ---------------------------------------------------------------- the plot */
  function stackHTML(parts, total, top, key) {
    let segs = '';
    GROUPS.forEach((g) => { const a = parts[g.id] || 0; if (a) segs += `<i class="sc__seg-i" style="--c:${g.css};flex:${a} 1 0"></i>`; });
    const clipped = total > top;
    const hPct = Math.min(100, (total / top) * 100);
    return { hPct, clipped, html: `<span class="sc__stack" style="height:${hPct.toFixed(2)}%">${segs}</span>` };
  }

  function drawBars(P, items) {
    const { s } = ctx, c = s.currency;
    const dates = [];
    const n = view === 'month' ? P.days : 7;
    const start = view === 'month' ? P.from : P.from;
    for (let i = 0; i < n; i++) dates.push(addDays(start, i));
    const byDate = new Map();
    for (const o of items) { if (!byDate.has(o.date)) byDate.set(o.date, { total: 0, parts: {}, n: 0 }); const b = byDate.get(o.date); b.total += o.amt; b.parts[o.g] = (b.parts[o.g] || 0) + o.amt; b.n++; }
    const plan = s.plan ? s.plan / daysIn(s.month) : 0;
    const totals = dates.map((d) => (byDate.get(d) || { total: 0 }).total).filter((v) => v > 0).sort((a, b) => a - b);
    const p85 = totals.length ? totals[Math.min(totals.length - 1, Math.floor(totals.length * 0.85))] : 0;
    const maxV = Math.max(0, ...totals);
    const cap = Math.max(plan * 2.2, p85 * 1.7, 10 ** (c === 'JPY' ? 0 : 2) * 10);
    const top = niceCeil(Math.min(maxV, cap) || cap);
    const last = view === 'month' ? P.to : P.to;
    cols = dates.map((d) => {
      const b = byDate.get(d);
      return { date: d, future: d > last || (view === 'month' && d > P.to), total: b ? b.total : 0, parts: b ? b.parts : {}, n: b ? b.n : 0, over: !!(plan && b && b.total > plan) };
    });
    let overDays = 0;
    layer.className = `sc__layer sc__layer--${view}`;
    layer.innerHTML = cols.map((col, i) => {
      if (col.future) return `<span class="sc__col is-future" style="--i:${i}" data-ci="${i}"><i class="sc__fdot"></i></span>`;
      const st2 = stackHTML(col.parts, col.total, top, col.date);
      if (col.over) overDays++;
      const totalLabel = view === 'week' && col.total ? `<span class="sc__total num" style="bottom:calc(${st2.hPct.toFixed(2)}% + ${col.over ? 14 : 8}px)">${money(col.total, c, { whole: true })}</span>` : '';
      const offLabel = view === 'month' && st2.clipped ? `<span class="sc__off num">${money(col.total, c, { whole: true })}</span>` : '';
      return `<span class="sc__col ${col.total ? '' : 'is-empty'} ${st2.clipped ? 'is-off' : ''}" style="--i:${i}" data-ci="${i}">
        <span class="sc__bar sc__mark" data-key="${col.date}">${st2.html}</span>
        ${col.over ? `<i class="sc__cap-m sc__mark" style="bottom:calc(${st2.hPct.toFixed(2)}% + 4px)"></i>` : ''}${totalLabel}${offLabel}
      </span>`;
    }).join('');
    // y gridlines and ticks: solid hairlines, 0 / half / top
    $('[data-grid]').innerHTML = [top, top / 2, 0].map((v, i) => `<span class="sc__gl ${i === 2 ? 'is-base' : ''}"><span class="num">${i === 2 ? '' : money(v, c, { whole: true })}</span></span>`).join('');
    // x labels
    const xs = view === 'month' ? dates.map((d, i) => [i, shortDate(d)]).filter(([i]) => i % 7 === 0 || i === dates.length - 1 && false) : dates.map((d, i) => [i, `${asDate(d).toLocaleDateString('en-US', { weekday: 'short' })}`]);
    $('[data-x]').className = `sc__x sc__x--${view}`;
    $('[data-x]').innerHTML = xs.map(([i, t]) => `<span style="--x:${(((i + 0.5) / n) * 100).toFixed(2)}%" class="${dates[i] === P.to ? 'is-now' : ''}">${esc(t)}</span>`).join('');
    return { overDays: plan ? overDays : null, plan, top };
  }

  function drawDay(P, items) {
    const c = ctx.s.currency;
    const mins = (o) => { const t = (o.time || '12:00').split(':'); return (+t[0]) * 60 + (+t[1] || 0); };
    let lo = 6 * 60, hi = 24 * 60;
    items.forEach((o) => { lo = Math.min(lo, Math.floor(mins(o) / 60) * 60); });
    const maxAmt = Math.max(1, ...items.map((o) => o.amt));
    cols = items.map((o, i) => ({ ...o, idx: i, minutes: mins(o) }));
    layer.className = 'sc__layer sc__layer--day';
    const lanes = GROUPS.map((g, li) => `<span class="sc__lane" style="--li:${li}"><em>${esc(g.name)}</em></span>`).join('');
    const blocks = cols.map((o, i) => {
      const gi = GROUPS.findIndex((g) => g.id === o.g);
      const x = ((o.minutes - lo) / (hi - lo)) * 100;
      const w = 12 + (o.amt / maxAmt) * 52;
      return `<span class="sc__blk sc__mark" style="--c:${GROUPS[gi].css};--li:${gi};--w:${w.toFixed(0)}px;left:min(${x.toFixed(2)}%, calc(100% - var(--w) - 2px));--i:${i}" data-ci="${i}"></span>`;
    }).join('');
    layer.innerHTML = `${lanes}${blocks}${items.length ? '' : '<p class="sc__none">Nothing spent yet. Type “coffee 4” above.</p>'}`;
    const step = layer.getBoundingClientRect().width < 420 ? 360 : 180; // fewer hour labels on a narrow plot
    const ticks = []; for (let m = lo; m <= hi; m += step) ticks.push(m);
    $('[data-grid]').innerHTML = '';
    $('[data-x]').className = 'sc__x sc__x--day';
    $('[data-x]').innerHTML = ticks.map((m) => `<span style="--x:${(((m - lo) / (hi - lo)) * 100).toFixed(2)}%">${m === 1440 ? '24:00' : `${pad(Math.floor(m / 60))}:00`}</span>`).join('');
    void c;
    const dayPlan = ctx.s.plan ? ctx.s.plan / daysIn(ctx.s.month) : 0;
    return { overDays: dayPlan ? (items.reduce((a, o) => a + o.amt, 0) > dayPlan ? 1 : 0) : null };
  }

  /* ---------------------------------------------------------------- tooltip */
  function tipFor(i) {
    const c = ctx.s.currency;
    tip.replaceChildren();
    const add = (cls, text, parent = tip) => { const n = document.createElement('span'); n.className = cls; n.textContent = text; parent.append(n); return n; };
    if (view === 'day') {
      const o = cols[i]; if (!o) return false;
      const g = GROUPS.find((x) => x.id === o.g);
      add('sc__tip-d', `${o.time || 'No time'} · ${g.name}`);
      add('sc__tip-t num', money(o.amt, c));
      const row = document.createElement('span'); row.className = 'sc__tip-r';
      const key = document.createElement('i'); key.className = 'sc__tip-k'; key.style.setProperty('--c', g.css); row.append(key);
      add('sc__tip-n', o.desc, row);
      tip.append(row);
      return true;
    }
    const col = cols[i]; if (!col || col.future) return false;
    add('sc__tip-d', longDate(col.date));
    add('sc__tip-t num', col.total ? money(col.total, c) : 'Nothing spent');
    GROUPS.forEach((g) => {
      const a = col.parts[g.id]; if (!a) return;
      const row = document.createElement('span'); row.className = 'sc__tip-r';
      const key = document.createElement('i'); key.className = 'sc__tip-k'; key.style.setProperty('--c', g.css); row.append(key);
      add('sc__tip-n', g.name, row); add('sc__tip-v num', money(a, c), row);
      tip.append(row);
    });
    if (col.over) { const r = document.createElement('span'); r.className = 'sc__tip-r sc__tip-over'; const key = document.createElement('i'); key.className = 'sc__tip-k sc__tip-k--cap'; r.append(key); add('sc__tip-n', 'Over the daily plan', r); tip.append(r); }
    return true;
  }
  function showTip(i, node) {
    if (i < 0 || !node) return hideTip();
    if (!tipFor(i)) return hideTip();
    activeIdx = i;
    layer.querySelectorAll('.is-active').forEach((n) => n.classList.remove('is-active'));
    node.classList.add('is-active');
    tip.hidden = false;
    const pr = plot.getBoundingClientRect(), nr = node.getBoundingClientRect(), tr = tip.getBoundingClientRect();
    let x = nr.left - pr.left + nr.width / 2 - tr.width / 2;
    x = Math.max(0, Math.min(pr.width - tr.width, x));
    const barTop = view === 'day' ? nr.top - pr.top : (node.querySelector('.sc__stack')?.getBoundingClientRect().top ?? nr.top) - pr.top;
    let y = barTop - tr.height - 10;
    if (y < 0) y = Math.min(pr.height - tr.height, barTop + 14);
    tip.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
    tip.dataset.on = '1';
  }
  function hideTip() {
    activeIdx = -1;
    tip.hidden = true;
    delete tip.dataset.on;
    layer.querySelectorAll('.is-active').forEach((n) => n.classList.remove('is-active'));
  }
  const nodeAt = (i) => layer.querySelector(`[data-ci="${i}"]`);
  const idxOf = (t) => { const n = t.closest?.('[data-ci]'); return n ? { i: +n.dataset.ci, n } : null; };
  plot.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch' && e.buttons === 0) return;
    const hit = idxOf(document.elementFromPoint(e.clientX, e.clientY) || e.target);
    if (hit) showTip(hit.i, hit.n); else if (e.pointerType === 'mouse') hideTip();
  });
  plot.addEventListener('pointerdown', (e) => {
    const hit = idxOf(document.elementFromPoint(e.clientX, e.clientY) || e.target);
    if (!hit) { hideTip(); return; }
    if (e.pointerType === 'touch' && activeIdx === hit.i) { hideTip(); return; } // second tap closes
    showTip(hit.i, hit.n);
  });
  plot.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') hideTip(); });
  plot.addEventListener('keydown', (e) => {
    const n = cols.length; if (!n) return;
    const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : e.key === 'Home' ? -999 : e.key === 'End' ? 999 : 0;
    if (e.key === 'Escape') { hideTip(); return; }
    if (!d) return;
    e.preventDefault();
    let i = activeIdx < 0 ? (d > 0 ? 0 : n - 1) : Math.max(0, Math.min(n - 1, activeIdx + (Math.abs(d) === 999 ? Math.sign(d) * n : d)));
    if (view !== 'day') while (cols[i] && cols[i].future && i > 0) i--;
    showTip(i, nodeAt(i));
  });
  plot.addEventListener('blur', hideTip);
  const outside = (e) => { if (!plot.contains(e.target)) hideTip(); };
  document.addEventListener('pointerdown', outside);
  offs.push(() => document.removeEventListener('pointerdown', outside));

  /* ---------------------------------------------------------------- table twin (for screen readers) */
  function paintTable(P, items) {
    const c = ctx.s.currency;
    const t = $('[data-table]');
    if (view === 'day') {
      t.innerHTML = `<caption>Spending on ${esc(P.range)}</caption><thead><tr><th>Time</th><th>What</th><th>Group</th><th>Amount</th></tr></thead><tbody>${cols.map((o) => `<tr><td>${esc(o.time || '')}</td><td>${esc(o.desc)}</td><td>${esc(GROUPS.find((g) => g.id === o.g).name)}</td><td>${esc(money(o.amt, c))}</td></tr>`).join('')}</tbody>`;
      return;
    }
    t.innerHTML = `<caption>Spending by day and group, ${esc(P.range)}</caption><thead><tr><th>Day</th>${GROUPS.map((g) => `<th>${esc(g.name)}</th>`).join('')}<th>Total</th></tr></thead><tbody>${cols.filter((x) => !x.future).map((col) => `<tr><td>${esc(longDate(col.date))}</td>${GROUPS.map((g) => `<td>${esc(money(col.parts[g.id] || 0, c))}</td>`).join('')}<td>${esc(money(col.total, c))}</td></tr>`).join('')}</tbody>`;
  }

  /* ---------------------------------------------------------------- render + morph */
  function paintAll(animate) {
    const P = period();
    const items = spendIn(P.from, P.to);
    const r = view === 'day' ? drawDay(P, items) : drawBars(P, items);
    paintHead(P, items);
    paintFoot(P, items, r.overDays);
    paintTable(P, items);
    plot.dataset.view = view;
    plot.setAttribute('aria-label', `Spending chart, ${P.label.toLowerCase()} ${P.range}. Use the left and right arrow keys to move between ${view === 'day' ? 'entries' : 'bars'}.`);
    // grow in (staggered) when the view changed; on a live update only the columns that changed ease from their old height
    const marks = [...layer.querySelectorAll('.sc__mark')];
    if (animate && !reducedMotion()) {
      marks.forEach((m) => m.classList.add('is-pre'));
      $('.sc__foot').classList.add('is-pre');
      layer.getBoundingClientRect();
      requestAnimationFrame(() => requestAnimationFrame(() => { marks.forEach((m) => m.classList.remove('is-pre')); $('.sc__foot').classList.remove('is-pre'); }));
    } else if (view !== 'day') {
      layer.querySelectorAll('.sc__col').forEach((col) => {
        const stack = col.querySelector('.sc__stack'); if (!stack) return;
        const key = col.querySelector('.sc__bar')?.dataset.key;
        const h = stack.getBoundingClientRect().height, old = prevHeights.get(key);
        if (old != null && h > 0 && Math.abs(old - h) > 0.5 && !reducedMotion()) {
          stack.style.transition = 'none'; stack.style.transformOrigin = 'bottom'; stack.style.transform = `scaleY(${(old / h).toFixed(3)})`;
          stack.getBoundingClientRect();
          stack.style.transition = ''; stack.style.transform = '';
        }
      });
    }
    prevHeights = new Map([...layer.querySelectorAll('.sc__col')].map((col) => [col.querySelector('.sc__bar')?.dataset.key, col.querySelector('.sc__stack')?.getBoundingClientRect().height || 0]));
    hideTip();
  }
  function setView(v) {
    if (v === view) return;
    view = v;
    sessionStorage.setItem(KEY, v);
    hideTip();
    clearTimeout(morphTimer);
    if (reducedMotion()) { paintAll(false); return; }
    // out: the old marks fade down, staggered; then the new ones grow in, staggered
    plot.classList.add('is-out');
    morphTimer = setTimeout(() => { paintAll(true); plot.classList.remove('is-out'); }, 190);
  }

  return {
    update(data, { animate = false } = {}) {
      if (!data || !data.s) return;
      const monthChanged = ctx && ctx.s.month !== data.s.month;
      ctx = data;
      const first = !layer.childElementCount;
      paintAll(first || monthChanged ? true : animate);
    },
    destroy() { clearTimeout(morphTimer); offs.forEach((f) => { try { f(); } catch {} }); },
  };
}
