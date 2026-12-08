// Writes the demo books (demo/alex.txt, demo/student.txt, demo/trader.txt) and checks them.
// Deterministic: a seeded PRNG, so the same code always writes the same bytes.
// Run: node demo/generate.mjs            (write + check)
//      node demo/generate.mjs --check    (check only)
import { writeFileSync, readFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');
const HEADER = '# My Finances (written by Claude and the app, format: fix-your-finances FORMAT v1)';

// ---------- small tools ----------

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const pad = (n, w = 2) => String(n).padStart(w, '0');
const ymd = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;
const parts = (date) => date.split('-').map(Number);
const daysIn = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const weekday = (date) => { const [y, m, d] = parts(date); return new Date(Date.UTC(y, m - 1, d)).getUTCDay(); }; // 0 = Sunday
function addDays(date, n) {
  const [y, m, d] = parts(date);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return ymd(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
}
function dayRange(from, to) { const out = []; for (let d = from; d <= to; d = addDays(d, 1)) out.push(d); return out; }
const monthOf = (date) => date.slice(0, 7);
const lastDay = (month) => { const [y, m] = month.split('-').map(Number); return ymd(y, m, daysIn(y, m)); };

/** cents -> "1234.50" (sign only for negatives) */
function money(c) {
  const neg = c < 0; const a = Math.abs(c);
  return `${neg ? '-' : ''}${Math.floor(a / 100)}.${pad(a % 100)}`;
}
const signed = (c) => (c >= 0 ? '+' : '') + money(c);

/** integer half-even of n / d (n, d integers, d > 0) */
function divHalfEven(n, d) {
  const neg = n < 0; const a = Math.abs(n);
  let q = Math.floor(a / d); const r = a - q * d;
  if (r * 2 > d || (r * 2 === d && q % 2 === 1)) q++;
  return neg ? -q : q;
}
/** cents of one currency * decimal rate string -> cents of the other */
function convertCents(cents, rate) {
  const [i, f = ''] = rate.split('.');
  const scale = 10 ** f.length;
  return divHalfEven(cents * Number(i + f), scale);
}
/** decimal qty string * price in cents -> cents (qty has at most 6 decimals) */
function costCents(qty, priceCents) {
  const [i, f = ''] = qty.split('.');
  const scale = 10 ** f.length;
  return divHalfEven(Number(i + f) * priceCents, scale);
}

class Book {
  constructor(seed) {
    this.r = mulberry32(seed);
    this.used = new Set();
    this.head = [];
    this.ev = [];
    this.seq = 0;
    this.acc = {};       // id -> currency
    this.open = {};      // id -> opening balance in cents (the day before the book starts)
  }
  rand() { return this.r(); }
  int(a, b) { return a + Math.floor(this.r() * (b - a + 1)); }
  pick(arr) { return arr[Math.floor(this.r() * arr.length)]; }
  chance(p) { return this.r() < p; }
  between(a, b) { return a + this.r() * (b - a); }
  time(from, to) {
    const [h1, m1] = from.split(':').map(Number); const [h2, m2] = to.split(':').map(Number);
    const t = this.int(h1 * 60 + m1, h2 * 60 + m2);
    return `${pad(Math.floor(t / 60))}:${pad(t % 60)}`;
  }
  id() {
    const abc = 'abcdefghijklmnopqrstuvwxyz0123456789';
    for (;;) {
      let s = '';
      for (let i = 0; i < 6; i++) s += abc[Math.floor(this.r() * abc.length)];
      if (!this.used.has(s) && /[a-z]/.test(s)) { this.used.add(s); return s; }
    }
  }
  line(s) { this.head.push(s); }
  account(id, name, type, currency, extra = '') {
    this.acc[id] = currency;
    this.line(`account | id=${id} | name=${name} | type=${type} | currency=${currency}${extra}`);
  }
  push(e) { e.seq = this.seq++; this.ev.push(e); return e; }
  // amount: signed cents in `cur`
  op(date, time, amount, cur, desc, o = {}) {
    return this.push({ kind: 'op', date, time, sortTime: o.sortTime, amount, cur, desc, cat: o.cat, acc: o.acc, src: o.src || 'app', id: o.id || this.id(), bank_id: o.bank_id, note: o.note, dupOf: o.dupOf });
  }
  transfer(date, amount, cur, from, to, o = {}) {
    return this.push({ kind: 'transfer', date, time: o.time || null, sortTime: o.sortTime, amount, cur, from, to, toAmount: o.toAmount, toCur: o.toCur, fee: o.fee, goal: o.goal, src: o.src || 'claude', id: this.id() });
  }
  trade(date, time, side, asset, qty, priceCents, quote, o = {}) {
    const cost = costCents(qty, priceCents);
    const fee = o.fee !== undefined ? o.fee : divHalfEven(cost, 1000); // 0.1 %
    return this.push({ kind: 'trade', date, time, side, asset, qty, price: priceCents, quote, fee, feeCur: o.feeCur || quote, acc: o.acc, cls: o.cls, src: o.src || 'import', id: this.id(), cost });
  }
  pnl(date, time, amount, cur, desc, fee, o = {}) {
    return this.push({ kind: 'pnl', date, time, amount, cur, desc, fee, acc: o.acc, cls: o.cls || 'futures', src: o.src || 'import', id: this.id() });
  }
  rate(date, pair, value, o = {}) { return this.push({ kind: 'rate', date, time: null, sortTime: o.sortTime || '00:00', pair, value, src: o.src || 'claude' }); }
  balance(date, account, cents, o = {}) { return this.push({ kind: 'balance', date, time: null, sortTime: '23:59', account, amount: cents, cur: this.acc[account], src: o.src || 'bank' }); }
  fix(date, sortTime, targetId, fields, src = 'app') { return this.push({ kind: 'fix', date, time: null, sortTime, targetId, fields, src }); }
  del(date, sortTime, targetId, src = 'app') { return this.push({ kind: 'del', date, time: null, sortTime, targetId, src }); }

  sorted() {
    const key = (e) => `${e.date} ${e.time || e.sortTime || '12:00'}`;
    return [...this.ev].sort((a, b) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : a.seq - b.seq));
  }

  // the rate table from rate lines: pair -> [[date, value]] (sorted)
  rateTable() {
    const t = {};
    for (const e of this.ev) if (e.kind === 'rate') (t[e.pair] ||= []).push([e.date, e.value]);
    for (const k in t) t[k].sort((a, b) => (a[0] < b[0] ? -1 : 1));
    return t;
  }
  rateOn(table, pair, date) {
    const list = table[pair]; if (!list) return null;
    let v = null; for (const [d, r] of list) { if (d <= date) v = r; else break; }
    return v;
  }

  // final view of an op after fix/del/dedupe: null if it does not count
  live(e) {
    if (e.kind !== 'op') return e;
    if (e.deleted || e.dupOf) return null;
    return e;
  }

  /** Walk the events in order; returns end-of-day balances per account, in account currency cents. */
  simulate({ stopBefore, onDay } = {}) {
    const rates = this.rateTable();
    const bal = {};
    for (const a in this.acc) bal[a] = this.open[a] || 0;
    const toAcc = (cents, cur, acc, date) => {
      const ac = this.acc[acc];
      if (cur === ac) return cents;
      const r = this.rateOn(rates, `${cur}/${ac}`, date);
      if (r) return convertCents(cents, r);
      const r2 = this.rateOn(rates, `${ac}/${cur}`, date);
      if (r2) return divHalfEven(cents * 10 ** 8, Number(convertCents(10 ** 8, r2)));
      throw new Error(`no rate ${cur}/${ac} on ${date}`);
    };
    const list = this.sorted();
    let negative = null;
    let curDay = null;
    for (const e of list) {
      if (stopBefore && `${e.date} ${e.time || e.sortTime || '12:00'}` >= stopBefore) break;
      if (curDay !== e.date) {
        if (curDay && onDay) for (let d = curDay; d < e.date; d = addDays(d, 1)) onDay(d, bal); // quiet days too
        curDay = e.date;
      }
      if (e.kind === 'op') {
        if (!this.live(e) || !e.acc) continue;
        bal[e.acc] += toAcc(e.amountFinal ?? e.amount, e.cur, e.acc, e.date);
        if (bal[e.acc] < 0 && !negative) negative = { e, acc: e.acc, bal: bal[e.acc] };
      } else if (e.kind === 'transfer') {
        bal[e.from] -= toAcc(e.amount, e.cur, e.from, e.date);
        if (e.fee && e.fee.from) bal[e.from] -= e.fee.cents;
        bal[e.to] += e.toAmount !== undefined ? e.toAmount : toAcc(e.amount, e.cur, e.to, e.date);
        if (bal[e.from] < 0 && !negative) negative = { e, acc: e.from, bal: bal[e.from] };
      } else if (e.kind === 'trade') {
        const q = e.cost;
        bal[e.acc] += e.side === 'BUY' ? -q : q;
        if (e.feeCur === this.acc[e.acc]) bal[e.acc] -= e.fee;
        if (bal[e.acc] < 0 && !negative) negative = { e, acc: e.acc, bal: bal[e.acc] };
      } else if (e.kind === 'pnl') {
        bal[e.acc] += e.amount - (e.fee || 0);
      }
    }
    if (curDay && onDay) onDay(curDay, bal);
    return { bal, negative };
  }

  // positions per asset per account, to make sure nothing is sold that is not held
  holdingsCheck() {
    const h = {};
    for (const e of this.sorted()) {
      if (e.kind !== 'trade') continue;
      const k = `${e.acc}:${e.asset}`;
      const [i, f = ''] = e.qty.split('.');
      const q = Number(i + f.padEnd(8, '0'));
      h[k] = (h[k] || 0) + (e.side === 'BUY' ? q : -q);
      if (h[k] < 0) throw new Error(`sold more ${e.asset} than held on ${e.date}`);
    }
    return h;
  }

  render() {
    const out = [HEADER, ...this.head];
    for (const e of this.sorted()) out.push(renderEvent(e));
    return out.join('\n') + '\n';
  }
}

function renderEvent(e) {
  const dt = e.time ? `${e.date} ${e.time}` : e.date;
  const kv = (k, v) => (v === undefined || v === null || v === '' ? null : `${k}=${v}`);
  const join = (arr) => arr.filter((x) => x !== null && x !== undefined).join(' | ');
  switch (e.kind) {
    case 'op':
      return join(['op', dt, `${signed(e.amount)} ${e.cur}`, e.desc, kv('cat', e.cat), kv('acc', e.acc), kv('src', e.src), kv('bank_id', e.bank_id), kv('note', e.note), kv('id', e.id)]);
    case 'transfer':
      return join(['transfer', dt, `${money(e.amount)} ${e.cur}`, kv('from', e.from), kv('to', e.to),
        e.toAmount !== undefined ? `to_amount=${money(e.toAmount)} ${e.toCur}` : null,
        e.fee ? `fee=${money(e.fee.cents)} ${e.fee.cur}` : null, kv('goal', e.goal), kv('src', e.src), kv('id', e.id)]);
    case 'trade':
      return join(['trade', dt, e.side, e.asset, e.qty, `price=${money(e.price)} ${e.quote}`, `fee=${money(e.fee)} ${e.feeCur}`, kv('acc', e.acc), kv('class', e.cls), kv('src', e.src), kv('id', e.id)]);
    case 'pnl':
      return join(['pnl', dt, `${signed(e.amount)} ${e.cur}`, e.desc, e.fee ? `fee=${money(e.fee)} ${e.cur}` : null, kv('acc', e.acc), kv('class', e.cls), kv('src', e.src), kv('id', e.id)]);
    case 'rate':
      return join(['rate', dt, `${e.pair}=${e.value}`, kv('src', e.src)]);
    case 'balance':
      return join(['balance', dt, `account=${e.account}`, `${money(e.amount)} ${e.cur}`, kv('src', e.src)]);
    case 'fix':
      return join(['fix', `id=${e.targetId}`, ...Object.entries(e.fields).map(([k, v]) => `${k}=${v}`), kv('src', e.src)]);
    case 'del':
      return join(['del', `id=${e.targetId}`, kv('src', e.src)]);
    default:
      throw new Error('unknown kind ' + e.kind);
  }
}

// =====================================================================
// ALEX: freelance product designer, US, USD. The demo on the site.
// =====================================================================

function alex() {
  const B = new Book(20260601);
  const START = '2026-06-01', END = '2026-12-08';
  B.line('profile | country=US | currency=USD | tax_country=US | tax_reserve=25% | name=Bodila | created=2026-06-01');
  B.account('checking', 'Checking', 'bank', 'USD');
  B.account('savings', 'Savings', 'savings', 'USD');
  B.account('card', 'Debit card', 'card', 'USD');
  B.account('cash', 'Cash', 'cash', 'USD');
  B.account('exchange', 'Crypto exchange', 'exchange', 'USDT');
  const CATS = [
    ['rent', 'Rent', 'expense', 1850, '🏠'],
    ['groceries', 'Groceries', 'expense', 520, '🛒'],
    ['eatout', 'Eating out', 'expense', 260, '🍜'],
    ['coffee', 'Coffee', 'expense', 70, '☕'],
    ['transport', 'Transport', 'expense', 140, '🚕'],
    ['subs', 'Subscriptions', 'expense', 60, '📺'],
    ['health', 'Health', 'expense', 90, '💊'],
    ['fun', 'Fun', 'expense', 150, '🎬'],
    ['shopping', 'Shopping', 'expense', 180, '👟'],
    ['travel', 'Travel', 'expense', null, '🌍'],
    ['gifts', 'Gifts', 'expense', null, '🎁'],
    ['client', 'Client work', 'income', null, '💼'],
    ['interest', 'Interest', 'income', null, '🏦'],
    ['refunds', 'Refunds', 'income', null, '🔁', 'no'],
  ];
  for (const [id, name, type, limit, icon, taxable] of CATS) {
    B.line(`category | id=${id} | name=${name} | type=${type}${limit ? ` | limit=${limit}` : ''}${taxable ? ` | taxable=${taxable}` : ''} | icon=${icon}`);
  }
  const RULES = [['coffee', 'coffee'], ['latte', 'coffee'], ['flat white', 'coffee'], ['cold brew', 'coffee'], ['groceries', 'groceries'],
    ['farmers market', 'groceries'], ['supermarket', 'groceries'], ['lunch', 'eatout'], ['dinner', 'eatout'], ['brunch', 'eatout'], ['takeout', 'eatout'],
    ['subway', 'transport'], ['taxi', 'transport'], ['bus', 'transport'], ['rent', 'rent'], ['gym', 'health'], ['pharmacy', 'health'],
    ['cinema', 'fun'], ['gift', 'gifts'], ['flowers', 'gifts'], ['refund', 'refunds'], ['invoice', 'client'], ['interest', 'interest']];
  for (const [m, c] of RULES) B.line(`rule | match=${m} | category=${c}`);
  B.line('goal | id=emergency | name=Emergency fund | target=10000 USD | acc=savings');
  B.line('goal | id=trip | name=Japan trip | target=4000 USD | by=2027-05');

  B.open = { checking: 480000, savings: 335000, card: 64000, cash: 8500, exchange: 0 };
  const months = ['2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12'];
  const TRIP = dayRange('2026-09-11', '2026-09-20'); // away (no local spends)
  const isAway = (d) => TRIP.includes(d);
  const OVER = { '2026-06': ['eatout'], '2026-07': ['shopping', 'coffee'], '2026-08': ['groceries', 'subs'], '2026-09': ['fun'],
    '2026-10': ['eatout', 'health'], '2026-11': ['shopping', 'groceries'], '2026-12': [] };
  const LIMIT = { groceries: 52000, eatout: 26000, coffee: 7000, transport: 14000, health: 9000, fun: 15000, shopping: 18000 };

  // --- drawers: (date) -> { cents, desc, time, acc?, src? } ---
  const wdLabel = (d) => weekday(d);
  const draw = {
    coffee(d) {
      const w = wdLabel(d);
      if (B.chance(0.12)) return { cents: B.pick([890, 925, 960]), desc: 'coffee and croissant', time: B.time('08:10', '10:30') };
      const desc = B.pick(['coffee', 'coffee', 'latte', 'oat latte', 'flat white', 'cold brew', 'cappuccino']);
      const cents = B.pick([375, 425, 450, 495, 525, 550, 575, 625]);
      const time = w === 0 || w === 6 ? B.time('09:30', '12:00') : B.chance(0.7) ? B.time('07:45', '10:40') : B.time('14:00', '16:30');
      return { cents, desc, time, acc: B.chance(0.12) ? 'cash' : 'card' };
    },
    groceries(d) {
      const w = wdLabel(d);
      if (w === 6 && B.chance(0.45)) return { cents: B.int(1800, 3600), desc: 'farmers market', time: B.time('09:00', '11:30'), acc: 'cash' };
      if (w === 0 || w === 6) return { cents: B.int(5400, 11800), desc: B.pick(['weekly groceries', 'groceries', 'supermarket', 'groceries']), time: B.time('10:00', '13:30') };
      return { cents: B.int(650, 3400), desc: B.pick(['groceries', 'milk and bread', 'fruit', 'veggies', 'bakery', 'snacks', 'eggs and coffee beans']), time: B.time('17:30', '20:30') };
    },
    eatout(d) {
      const w = wdLabel(d);
      if (w === 0 && B.chance(0.7)) return { cents: B.int(2200, 3800), desc: B.pick(['brunch', 'brunch', 'bagels']), time: B.time('10:30', '12:40') };
      if (w === 5 || w === 6) return { cents: B.int(2600, 5800), desc: B.pick(['dinner', 'pizza', 'sushi', 'thai takeout', 'burger and beer', 'dinner with friends', 'ramen']), time: B.time('19:00', '21:40') };
      return { cents: B.int(1100, 1950), desc: B.pick(['lunch', 'lunch', 'poke bowl', 'tacos', 'sandwich', 'salad', 'ramen', 'falafel wrap']), time: B.time('12:10', '13:50') };
    },
    transport(d) {
      const w = wdLabel(d);
      if ((w === 5 || w === 6) && B.chance(0.35)) return { cents: B.int(1250, 2900), desc: B.pick(['taxi home', 'taxi', 'ride home']), time: B.time('22:10', '23:50') };
      if (B.chance(0.12)) return { cents: 449, desc: 'bike share', time: B.time('10:00', '18:00') };
      if (B.chance(0.1)) return { cents: B.int(1300, 2200), desc: 'taxi', time: B.time('08:00', '20:00') };
      return B.chance(0.5) ? { cents: 580, desc: 'subway x2', time: B.time('08:20', '10:30') } : { cents: 290, desc: B.pick(['subway', 'subway', 'bus']), time: B.time('08:00', '19:30') };
    },
    health(d) {
      return B.chance(0.6)
        ? { cents: B.int(650, 2600), desc: B.pick(['pharmacy', 'pharmacy', 'allergy pills', 'vitamins', 'sunscreen']), time: B.time('11:00', '19:00') }
        : { cents: B.int(1499, 2899), desc: B.pick(['vitamins', 'yoga class', 'massage gun pads']), time: B.time('11:00', '19:00') };
    },
    fun(d) {
      const w = wdLabel(d);
      const opts = [['cinema', 1450, 1850], ['concert tickets', 4500, 8500], ['museum', 2500, 2500], ['bowling', 3200, 3200], ['climbing day pass', 2800, 2800],
        ['video game', 2999, 5999], ['comedy show', 3000, 3000], ['board game', 3499, 3499], ['mini golf', 1800, 1800]];
      const [desc, a, b] = B.pick(opts);
      return { cents: B.int(a, b), desc, time: w === 0 || w === 6 ? B.time('13:00', '21:00') : B.time('18:30', '21:30') };
    },
    shopping(d) {
      const opts = [['t-shirt', 1800, 3200], ['jeans', 5900, 7900], ['home stuff', 1500, 4800], ['books', 1700, 3600], ['plant', 1800, 4200], ['running socks', 1400, 1900],
        ['kitchen stuff', 1200, 3900], ['phone case', 1999, 2999], ['hoodie', 4800, 6500], ['desk lamp', 3900, 5900], ['notebooks and pens', 1200, 2400]];
      const [desc, a, b] = B.pick(opts);
      return { cents: B.int(a, b), desc, time: B.time('11:00', '19:30') };
    },
  };
  const WD = { // relative chance by weekday, Sun..Sat
    coffee: [0.45, 1, 1, 1, 1, 0.9, 0.55], groceries: [1, 0.6, 0.6, 0.7, 0.6, 0.6, 1.2], eatout: [1, 0.8, 0.8, 0.9, 0.9, 1.3, 1.3],
    transport: [0.5, 1, 1, 1, 1, 1.2, 0.8], health: [0.3, 1, 1, 1, 1, 1, 0.6], fun: [1, 0.3, 0.3, 0.5, 0.6, 1.2, 1.4], shopping: [1, 0.5, 0.5, 0.6, 0.6, 0.8, 1.3],
  };
  const MAX_PER_DAY = { coffee: 1, groceries: 1, eatout: 1, transport: 2, health: 1, fun: 1, shopping: 1 };

  const specials = []; // remember ops for dupes/fixes

  for (const month of months) {
    const [y, m] = month.split('-').map(Number);
    const first = `${month}-01`;
    const last = month === '2026-12' ? '2026-12-07' : lastDay(month); // Dec 8 is written by hand
    const days = dayRange(first, last).filter((d) => !isAway(d));
    const fullDays = daysIn(y, m);
    const share = month === '2026-12' ? 8 / 31 : 1;

    // rent on the 1st
    B.op(first, null, -185000, 'USD', `Rent for ${['June', 'July', 'August', 'September', 'October', 'November', 'December'][m - 6]}`, { cat: 'rent', acc: 'checking', src: 'claude', sortTime: '09:00' });

    // subscriptions on fixed days
    const SUBS = [[3, 1099, 'music subscription'], [9, 1549, 'video streaming'], [14, 299, 'cloud storage'], [20, 1500, 'design tool subscription'], [25, 499, 'news app']];
    for (const [day, cents, desc] of SUBS) {
      const d = ymd(y, m, day);
      if (d > last) continue;
      B.op(d, null, -cents, 'USD', desc, { cat: 'subs', acc: 'card', src: 'import', sortTime: '06:00' });
    }
    if (month === '2026-08') B.op('2026-08-22', '15:12', -1200, 'USD', 'font license', { cat: 'subs', acc: 'card' });
    if (month === '2026-10') B.op('2026-10-11', '21:03', -499, 'USD', 'photo app', { cat: 'subs', acc: 'card' });

    // gym on the 5th
    let healthUsed = 0;
    if (ymd(y, m, 5) <= last) { B.op(ymd(y, m, 5), null, -3900, 'USD', 'gym membership', { cat: 'health', acc: 'card', src: 'import', sortTime: '06:00' }); healthUsed = 3900; }
    if (month === '2026-10') { B.op('2026-10-14', '10:40', -4500, 'USD', 'dentist copay', { cat: 'health', acc: 'card', src: 'claude' }); healthUsed += 4500; }

    // daily life by category
    for (const cat of ['coffee', 'groceries', 'eatout', 'transport', 'health', 'fun', 'shopping']) {
      const over = OVER[month].includes(cat);
      let factor = over ? B.between(1.06, 1.24) : B.between(0.8, 0.97);
      if (month === '2026-09' && ['coffee', 'groceries', 'eatout', 'transport'].includes(cat)) factor *= 0.7;
      const fixed = { health: healthUsed, shopping: month === '2026-07' ? 9400 : 0, fun: month === '2026-10' ? 6200 : 0 }[cat] || 0;
      let target = Math.round(LIMIT[cat] * factor * share) - fixed;
      if (cat === 'health' && month === '2026-12') target = 0;
      const perDay = {};
      let sum = 0, guard = 0;
      while (sum < target && guard++ < 400) {
        // pick a day weighted by weekday
        const weights = days.map((d) => ((perDay[d] || 0) >= MAX_PER_DAY[cat] ? 0 : WD[cat][weekday(d)]));
        const tot = weights.reduce((a, b) => a + b, 0);
        if (!tot) break;
        let x = B.rand() * tot, k = 0;
        while (x > weights[k]) { x -= weights[k]; k++; }
        const d = days[Math.min(k, days.length - 1)];
        let item = draw[cat](d);
        for (let t = 0; t < 6 && sum + item.cents > target * 1.03; t++) item = draw[cat](d);
        if (sum + item.cents > target * 1.03 && sum > target * 0.8) break;
        perDay[d] = (perDay[d] || 0) + 1;
        sum += item.cents;
        const e = B.op(d, item.time, -item.cents, 'USD', item.desc, { cat, acc: item.acc || 'card', src: B.chance(0.82) ? 'app' : 'claude' });
        specials.push(e);
      }
    }

    // gifts
    if (month === '2026-06') B.op('2026-06-13', '16:20', -4800, 'USD', 'birthday gift', { cat: 'gifts', acc: 'card' });
    if (month === '2026-07') B.op('2026-07-19', '12:05', -3200, 'USD', 'flowers', { cat: 'gifts', acc: 'cash' });
    if (month === '2026-08') B.op('2026-08-29', null, -15000, 'USD', 'wedding gift', { cat: 'gifts', acc: 'checking', src: 'claude', sortTime: '11:00' });
    if (month === '2026-10') B.op('2026-10-03', '17:45', -5600, 'USD', 'birthday gift', { cat: 'gifts', acc: 'card' });
    if (month === '2026-11') B.op('2026-11-26', '15:30', -2850, 'USD', 'flowers and wine for the host', { cat: 'gifts', acc: 'card' });
    if (month === '2026-12') {
      B.op('2026-12-06', '14:40', -6450, 'USD', 'holiday gifts', { cat: 'gifts', acc: 'card' });
      B.op('2026-12-07', '13:15', -3800, 'USD', 'gift for mom', { cat: 'gifts', acc: 'card' });
    }

    // client payments: 3-6 a month, uneven, 6.5k-9k total (December: two so far)
    const projects = ['onboarding redesign', 'mobile app UI kit', 'landing page', 'design system audit', 'dashboard redesign', 'user research sprint',
      'checkout flow', 'pitch deck', 'icon set', 'monthly retainer', 'settings screens', 'pricing page', 'app store screenshots', 'usability test'];
    if (month !== '2026-12') {
      const total = B.int(650, 900) * 1000;
      const k = B.int(3, 6);
      const w = Array.from({ length: k }, () => B.between(0.4, 1.6));
      const ws = w.reduce((a, b) => a + b, 0);
      let left = total;
      const pays = w.map((x, i) => {
        if (i === k - 1) return left;
        const c = Math.max(30000, Math.round((total * x) / ws / 2500) * 2500);
        left -= c; return c;
      });
      const payDays = [];
      while (payDays.length < k) {
        const d = ymd(y, m, B.int(2, fullDays));
        if (!payDays.includes(d) && weekday(d) !== 0 && weekday(d) !== 6 && !isAway(d)) payDays.push(d);
      }
      payDays.sort();
      payDays.forEach((d, i) => {
        const inv = `${String(y).slice(2)}${pad(m)}${pad(i + 1)}`;
        const viaCard = B.chance(0.4); // paid through a card processor: arrives minus 2.9 % + 0.30
        const net = viaCard ? pays[i] - divHalfEven(pays[i] * 29, 1000) - 30 : pays[i];
        const e = B.op(d, B.time('10:00', '17:30'), net, 'USD', `Invoice ${inv}: ${B.pick(projects)}`, { cat: 'client', acc: 'checking', src: 'claude', note: viaCard ? 'net of card processing fee' : undefined });
        specials.push(e);
      });
    } else {
      B.op('2026-12-02', '11:20', 240000, 'USD', 'Invoice 261201: monthly retainer', { cat: 'client', acc: 'checking', src: 'claude' });
    }
  }

  // --- the trip: September, Lisbon, EUR on the debit card ---
  const EURUSD = { '2026-09-12': '1.1712', '2026-09-14': '1.1698', '2026-09-15': '1.1731', '2026-09-16': '1.1755', '2026-09-17': '1.1742', '2026-09-18': '1.1769', '2026-09-19': '1.1760' };
  for (const [d, v] of Object.entries(EURUSD)) B.rate(d, 'EUR/USD', v);
  B.rate('2026-09-13', 'EUR/USD', '1.1712');
  B.rate('2026-09-20', 'EUR/USD', '1.1760');
  B.op('2026-07-14', '22:10', -74230, 'USD', 'flights to Lisbon', { cat: 'travel', acc: 'card', src: 'claude' });
  B.op('2026-08-03', '20:45', -68400, 'USD', 'apartment in Lisbon, 8 nights', { cat: 'travel', acc: 'card', src: 'claude' });
  B.op('2026-09-11', '17:40', -3800, 'USD', 'taxi to the airport', { cat: 'travel', acc: 'card' });
  const TRIP_OPS = [
    ['2026-09-12', '10:15', 185, 'metro from the airport'], ['2026-09-12', '13:30', 2340, 'groceries for the apartment'], ['2026-09-12', '20:30', 4160, 'dinner'],
    ['2026-09-13', '09:10', 320, 'pastel de nata and coffee'], ['2026-09-13', '10:05', 310, 'tram ticket'], ['2026-09-13', '13:40', 1680, 'lunch'], ['2026-09-13', '15:20', 1500, 'castle tickets'], ['2026-09-13', '20:50', 3850, 'dinner'],
    ['2026-09-14', '08:50', 160, 'coffee'], ['2026-09-14', '09:30', 460, 'train to Sintra'], ['2026-09-14', '11:00', 2000, 'palace tickets'], ['2026-09-14', '14:10', 1940, 'lunch'], ['2026-09-14', '21:00', 5200, 'dinner'],
    ['2026-09-15', '09:20', 410, 'coffee and toast'], ['2026-09-15', '11:30', 1200, 'museum'], ['2026-09-15', '14:00', 1450, 'lunch'], ['2026-09-15', '18:10', 1180, 'groceries'], ['2026-09-15', '21:30', 3500, 'fado show'],
    ['2026-09-16', '10:00', 450, 'train to the beach'], ['2026-09-16', '14:20', 2760, 'lunch by the beach'], ['2026-09-16', '17:00', 400, 'ice cream'], ['2026-09-16', '20:40', 4420, 'dinner'],
    ['2026-09-17', '08:40', 140, 'coffee'], ['2026-09-17', '10:00', 4500, 'surf lesson'], ['2026-09-17', '14:30', 1390, 'lunch'], ['2026-09-17', '20:20', 3680, 'dinner'],
    ['2026-09-18', '09:00', 130, 'pastel de nata'], ['2026-09-18', '12:30', 3450, 'souvenirs'], ['2026-09-18', '14:15', 1820, 'lunch'], ['2026-09-18', '17:30', 2800, 'wine tasting'], ['2026-09-18', '21:10', 4900, 'dinner'],
    ['2026-09-19', '08:30', 150, 'coffee'], ['2026-09-19', '09:15', 1200, 'day trip bus'], ['2026-09-19', '13:50', 1560, 'lunch'], ['2026-09-19', '20:45', 6340, 'farewell dinner'],
    ['2026-09-20', '08:20', 280, 'coffee'], ['2026-09-20', '09:30', 185, 'metro to the airport'], ['2026-09-20', '11:10', 960, 'airport snack'],
  ];
  for (const [d, t, c, desc] of TRIP_OPS) B.op(d, t, -c, 'EUR', desc, { cat: 'travel', acc: 'card' });
  B.op('2026-09-20', '22:30', -4150, 'USD', 'taxi home from the airport', { cat: 'travel', acc: 'card' });
  B.op('2026-10-24', '08:15', -9600, 'USD', 'train tickets, weekend upstate', { cat: 'travel', acc: 'card', src: 'claude' });
  B.op('2026-10-24', '15:00', -23800, 'USD', 'cabin for the weekend', { cat: 'travel', acc: 'card', src: 'claude' });

  // --- refunds (and what they refund) ---
  B.op('2026-07-10', '18:05', -9400, 'USD', 'sneakers', { cat: 'shopping', acc: 'card' });
  B.op('2026-07-22', '11:30', 9400, 'USD', 'refund: returned sneakers', { cat: 'refunds', acc: 'card' });
  B.op('2026-10-08', '20:10', -6200, 'USD', 'concert tickets', { cat: 'fun', acc: 'card' });
  B.op('2026-10-29', '09:45', 6200, 'USD', 'refund: concert canceled', { cat: 'refunds', acc: 'card', src: 'claude' });

  // --- today, 8 December ---
  B.op('2026-12-08', '08:52', -525, 'USD', 'coffee', { cat: 'coffee', acc: 'card' });
  B.op('2026-12-08', '13:20', -1740, 'USD', 'lunch', { cat: 'eatout', acc: 'card' });
  B.op('2026-12-08', '16:05', 145000, 'USD', 'Invoice 261202: pricing page', { cat: 'client', acc: 'checking', src: 'claude' });
  B.op('2026-12-08', '18:40', -4685, 'USD', 'groceries', { cat: 'groceries', acc: 'card' });
  B.op('2026-12-08', '20:10', -1650, 'USD', 'cinema', { cat: 'fun', acc: 'card' });

  // --- savings: emergency fund and the Japan trip ---
  const EMERG = { '2026-06-05': 50000, '2026-07-06': 45000, '2026-08-05': 40000, '2026-09-07': 25000, '2026-10-05': 60000, '2026-11-05': 50000, '2026-12-07': 40000 };
  for (const [d, c] of Object.entries(EMERG)) B.transfer(d, c, 'USD', 'checking', 'savings', { sortTime: '12:30' });
  const TRIPSAVE = { '2026-06-22': 30000, '2026-07-20': 30000, '2026-08-20': 25000, '2026-09-22': 20000, '2026-10-20': 40000, '2026-11-20': 35000 };
  for (const [d, c] of Object.entries(TRIPSAVE)) B.transfer(d, c, 'USD', 'checking', 'savings', { goal: 'trip', sortTime: '12:40' });

  // --- crypto: USD -> USDT, then spot trades ---
  const DEPOSITS = { '2026-06-10': 150000, '2026-07-08': 90000, '2026-08-17': 40000, '2026-10-20': 20000 };
  for (const [d, c] of Object.entries(DEPOSITS)) B.transfer(d, c, 'USD', 'checking', 'exchange', { toAmount: c, toCur: 'USDT', sortTime: '19:00' });
  // [date, time, side, asset, qty, price cents]
  const TRADES = [
    ['2026-06-11', '10:14', 'BUY', 'BTC', '0.0100', 10425000], ['2026-06-24', '19:02', 'BUY', 'ETH', '0.1500', 248640],
    ['2026-07-09', '21:15', 'BUY', 'BTC', '0.0040', 11182000], ['2026-07-28', '08:47', 'BUY', 'ETH', '0.1200', 381250],
    ['2026-08-18', '22:30', 'BUY', 'BTC', '0.0030', 11740000], ['2026-09-05', '11:05', 'SELL', 'ETH', '0.1000', 438520],
    ['2026-10-02', '20:40', 'BUY', 'ETH', '0.0800', 412000], ['2026-10-21', '09:30', 'BUY', 'BTC', '0.0035', 10895000],
    ['2026-11-17', '14:12', 'SELL', 'BTC', '0.0040', 10138000], ['2026-12-04', '21:48', 'BUY', 'BTC', '0.0025', 9124000],
  ];
  // market prices (USD) for the rate lines: trade days, month ends, today
  const PRICE = {
    BTC: { '2026-06-11': 10425000, '2026-06-24': 10388000, '2026-06-30': 10790000, '2026-07-09': 11182000, '2026-07-28': 11512000, '2026-07-31': 11530000,
      '2026-08-18': 11740000, '2026-08-31': 11260000, '2026-09-05': 11105000, '2026-09-30': 11420000, '2026-10-02': 11688000, '2026-10-21': 10895000,
      '2026-10-31': 10980000, '2026-11-17': 10138000, '2026-11-30': 9240000, '2026-12-04': 9124000, '2026-12-08': 9183000 },
    ETH: { '2026-06-11': 252010, '2026-06-24': 248640, '2026-06-30': 251000, '2026-07-09': 301540, '2026-07-28': 381250, '2026-07-31': 388000,
      '2026-08-18': 429870, '2026-08-31': 441000, '2026-09-05': 438520, '2026-09-30': 418000, '2026-10-02': 412000, '2026-10-21': 389520,
      '2026-10-31': 386000, '2026-11-17': 331040, '2026-11-30': 302000, '2026-12-04': 306880, '2026-12-08': 313500 },
  };
  // The engine uses a manual rate for at most 10 days, so rates go in every Monday, on trade days and month ends,
  // and on through the end of December: shiftBook() drops the ones after "today", whatever day that is.
  const rateDays = new Set(Object.keys(PRICE.BTC));
  for (let d = START; d <= '2026-12-28'; d = addDays(d, 7)) rateDays.add(d);
  for (const d of [...rateDays].sort()) {
    const st = d === END ? '21:00' : '00:02';
    B.rate(d, 'USDT/USD', '1.00', { sortTime: st });
    for (const asset of ['BTC', 'ETH']) B.rate(d, `${asset}/USD`, money(priceOn(PRICE[asset], d, B)), { sortTime: st });
  }
  for (const [d, t, side, asset, qty, p] of TRADES) B.trade(d, t, side, asset, qty, p, 'USDT', { acc: 'exchange' });

  // --- interest on savings, last day of each month (bank) ---
  for (const month of months.slice(0, -1)) {
    const d = lastDay(month);
    const { bal } = B.simulate({ stopBefore: `${d} 23:00` });
    const cents = divHalfEven(bal.savings * 4, 1200); // 4.00 % a year
    B.op(d, null, cents, 'USD', 'INTEREST PAYMENT', { cat: 'interest', acc: 'savings', src: 'bank', bank_id: `int${d.replace(/-/g, '')}`, sortTime: '23:00' });
  }

  // --- bank duplicates of manual entries (same amount, a day later) ---
  const pickOp = (month, cat, minCents = 0) => specials.find((e) => e.date.startsWith(month) && e.cat === cat && Math.abs(e.amount) >= minCents && !e.dupOf && e.date < lastDay(month));
  const DUPES = [['2026-06', 'groceries', 'POS DEBIT GROCERY STORE', 5000], ['2026-07', 'client', 'ACH CREDIT CLIENT PAYMENT', 0],
    ['2026-10', 'eatout', 'POS DEBIT RESTAURANT', 2500], ['2026-11', 'shopping', 'POS DEBIT ONLINE STORE', 3000]];
  for (const [month, cat, desc, min] of DUPES) {
    const src = pickOp(month, cat, min);
    if (!src) throw new Error(`no op to duplicate in ${month} ${cat}`);
    const dup = B.op(addDays(src.date, 1), null, src.amount, 'USD', desc, { acc: src.acc, src: 'bank', bank_id: `pos${B.int(10000000, 99999999)}`, sortTime: '07:00' });
    src.dupOf = undefined; dup.dupOf = src.id; // the bank line stays in the engine; we count one of the two
  }

  // --- fixes and a delete ---
  const typo = specials.find((e) => e.date.startsWith('2026-08') && e.cat === 'groceries' && Math.abs(e.amount) > 5000 && e.date <= '2026-08-25');
  typo.amountFinal = typo.amount; typo.amount = typo.amount * 10;           // typed 642.00 instead of 64.20
  B.fix(addDays(typo.date, 1), '09:30', typo.id, { amount: `${signed(typo.amountFinal)} USD` });
  const gift = B.op('2026-10-16', '19:25', -12900, 'USD', 'headphones', { cat: 'shopping', acc: 'card' });
  B.fix('2026-10-18', '10:00', gift.id, { cat: 'gifts', desc: 'headphones (gift)' }, 'claude');
  const coffee = specials.find((e) => e.date.startsWith('2026-11') && e.cat === 'coffee' && e.date >= '2026-11-10' && e.time);
  const twin = B.op(coffee.date, addMinutes(coffee.time, 1), coffee.amount, 'USD', coffee.desc, { cat: 'coffee', acc: coffee.acc });
  twin.deleted = true;
  B.del(coffee.date, addMinutes(coffee.time, 6), twin.id);
  // --- top up the debit card from checking on the 1st and the 15th, ATM cash when it runs low ---
  const topDays = [];
  for (const month of months) for (const day of [1, 15]) { const d = `${month}-${pad(day)}`; if (d <= END) topDays.push(d); }
  const cardOutflow = (from, to) => {
    const t = B.rateTable(); let s = 0;
    for (const e of B.ev) if (e.kind === 'op' && e.acc === 'card' && B.live(e) && e.date >= from && e.date <= to) {
      const a = e.amountFinal ?? e.amount;
      s += e.cur === 'USD' ? a : convertCents(a, B.rateOn(t, `${e.cur}/USD`, e.date));
    }
    return -s;
  };
  for (const d of topDays) {
    const { bal } = B.simulate({ stopBefore: `${d} 07:30` });
    const need = cardOutflow(d, addDays(d, 14)) + 15000 - bal.card;
    if (need > 0) B.transfer(d, Math.ceil(need / 5000) * 5000, 'USD', 'checking', 'card', { sortTime: '07:30', src: 'app' });
  }
  for (let guard = 0; guard < 40; guard++) {
    let hit = null;
    B.simulate({ onDay: (day, bal) => { if (!hit && bal.cash < 0) hit = day; } });
    if (!hit) break;
    B.transfer(hit, B.pick([10000, 20000]), 'USD', 'checking', 'cash', { sortTime: '08:00', src: 'app' });
  }

  // --- balance lines: day one for every money account, then each month end for the bank ones ---
  const wanted = [];
  for (const a of ['checking', 'savings', 'card', 'cash']) wanted.push({ date: START, account: a });
  for (const month of months.slice(0, -1)) for (const a of ['checking', 'savings', 'card']) wanted.push({ date: lastDay(month), account: a });
  wanted.push({ date: '2026-09-30', account: 'cash' });
  const snap = {};
  const want = new Set(wanted.map((w) => w.date));
  B.simulate({ onDay: (day, bal) => { if (want.has(day)) snap[day] = { ...bal }; } });
  for (const w of wanted) B.balance(w.date, w.account, snap[w.date][w.account], { src: w.date === START ? 'claude' : 'bank' });

  // sanity: nothing goes below zero, nothing is sold that is not held
  let neg = null;
  B.simulate({ onDay: (day, bal) => { for (const k in bal) if (bal[k] < 0 && !neg) neg = `${k} ${day} ${bal[k]}`; } });
  if (neg) throw new Error('alex: negative balance ' + neg);
  B.holdingsCheck();
  return B;
}

/** price in cents on a day: the anchor itself, else between the anchors around it with a little noise */
function priceOn(anchors, d, B) {
  if (anchors[d]) return anchors[d];
  const ks = Object.keys(anchors).sort();
  if (d > ks.at(-1)) return anchors[ks.at(-1)];
  let i = ks.findIndex((k) => k > d);
  if (i <= 0) return anchors[ks[0]];
  const a = ks[i - 1], b = ks[i];
  const dn = (x) => Date.UTC(+x.slice(0, 4), +x.slice(5, 7) - 1, +x.slice(8, 10));
  const t = (dn(d) - dn(a)) / (dn(b) - dn(a));
  const v = anchors[a] + (anchors[b] - anchors[a]) * t;
  return Math.round(v * B.between(0.985, 1.015));
}

function addMinutes(t, n) { const [h, m] = t.split(':').map(Number); const x = h * 60 + m + n; return `${pad(Math.floor(x / 60) % 24)}:${pad(x % 60)}`; }

// =====================================================================
// shared helpers for the other two books
// =====================================================================

/** Spread spends of one category over `days` until `target` cents: weekday weights, at most maxPerDay a day. */
function fill(B, { days, target, draw, wd = [1, 1, 1, 1, 1, 1, 1], maxPerDay = 1, make }) {
  const perDay = {};
  let sum = 0, guard = 0;
  while (sum < target && guard++ < 500) {
    const weights = days.map((d) => ((perDay[d] || 0) >= maxPerDay ? 0 : wd[weekday(d)]));
    const tot = weights.reduce((a, b) => a + b, 0);
    if (!tot) break;
    let x = B.rand() * tot, k = 0;
    while (x > weights[k]) { x -= weights[k]; k++; }
    const d = days[Math.min(k, days.length - 1)];
    let item = draw(d);
    for (let t = 0; t < 6 && sum + item.cents > target * 1.03; t++) item = draw(d);
    if (sum + item.cents > target * 1.03 && sum > target * 0.8) break;
    perDay[d] = (perDay[d] || 0) + 1;
    sum += item.cents;
    make(d, item);
  }
  return sum;
}

/** Daily prices (cents) from `from` to `to`: a seeded random walk that starts at p0 and is at p1 on `pinDay`. */
function pricePath(B, from, to, p0, p1, vol, pinDay) {
  const days = dayRange(from, to);
  const gauss = () => { const u = Math.max(B.rand(), 1e-9), v = B.rand(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
  const logs = [Math.log(p0)];
  for (let i = 1; i < days.length; i++) logs.push(logs[i - 1] + vol * gauss());
  const pin = days.indexOf(pinDay);
  const gap = Math.log(p1) - logs[pin];
  const out = {};
  days.forEach((d, i) => { out[d] = Math.round(Math.exp(logs[i] + gap * Math.min(1, i / pin))); });
  return out;
}

function bankId(B) {
  const abc = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-';
  let s = ''; for (let i = 0; i < 16; i++) s += abc[B.int(0, abc.length - 1)];
  return s;
}

function balanceLines(B, wanted, srcOf) {
  const snap = {};
  const want = new Set(wanted.map((w) => w.date));
  B.simulate({ onDay: (day, bal) => { if (want.has(day)) snap[day] = { ...bal }; } });
  for (const w of wanted) {
    if (!snap[w.date]) throw new Error(`no events on ${w.date}`);
    B.balance(w.date, w.account, snap[w.date][w.account], { src: srcOf(w) });
  }
}

function finalChecks(B, name) {
  let neg = null;
  B.simulate({ onDay: (day, bal) => { for (const k in bal) if (bal[k] < 0 && !neg) neg = `${k} ${day} ${bal[k]}`; } });
  if (neg) throw new Error(`${name}: negative balance ${neg}`);
  B.holdingsCheck();
}

function writeCats(B, cats) {
  for (const [id, name, type, limit, icon, taxable] of cats) {
    B.line(`category | id=${id} | name=${name} | type=${type}${limit ? ` | limit=${limit}` : ''}${taxable ? ` | taxable=${taxable}` : ''} | icon=${icon}`);
  }
}

// =====================================================================
// STUDENT: Ukrainian student, UAH, monobank card, part-time barista, 4 months
// =====================================================================

function student() {
  const B = new Book(20260810);
  const START = '2026-08-10', END = '2026-12-08';
  B.line('profile | country=UA | currency=UAH | tax_country=UA | tax_reserve=0% | name=Marta | tz=Europe/Kyiv | lang=uk | created=2026-08-10');
  B.account('mono', 'monobank black', 'card', 'UAH', ' | bank=monobank');
  B.account('cash', 'Cash', 'cash', 'UAH');
  B.account('jar', 'Laptop jar', 'savings', 'UAH', ' | bank=monobank');
  B.open = { mono: 345020, cash: 62000, jar: 250000 };
  writeCats(B, [['food', 'Groceries', 'expense', 3200, '🛒'], ['cafe', 'Cafe & coffee', 'expense', 1400, '☕'], ['transport', 'Transport', 'expense', 450, '🚇'],
    ['dorm', 'Dorm', 'expense', 1350, '🏠'], ['phone', 'Phone & internet', 'expense', 250, '📱'], ['subs', 'Subscriptions', 'expense', 230, '🎧'],
    ['study', 'Study', 'expense', 600, '📚'], ['fun', 'Fun', 'expense', 1200, '🎉'], ['clothes', 'Clothes', 'expense', 900, '👕'], ['health', 'Health', 'expense', 350, '💊'],
    ['job', 'Barista job', 'income', null, '💼'], ['parents', 'From parents', 'income', null, '🏡', 'no'], ['scholarship', 'Scholarship', 'income', null, '🎓', 'no']]);
  for (const [m, c] of [['кава', 'cafe'], ['coffee', 'cafe'], ['латте', 'cafe'], ['шаурма', 'cafe'], ['таксі', 'transport'], ['метро', 'transport'], ['продукти', 'food'],
    ['супермаркет', 'food'], ['аптека', 'health'], ['чайові', 'job'], ['tips', 'job'], ['зарплата', 'job'], ['стипендія', 'scholarship'], ['гуртожиток', 'dorm']]) B.line(`rule | match=${m} | category=${c}`);
  B.line('goal | id=laptop | name=New laptop | target=40000 UAH | acc=jar | by=2027-03');

  const bank = (d, time, cents, desc, cat) => B.op(d, time, cents, 'UAH', desc, { cat, acc: 'mono', src: 'bank', bank_id: bankId(B) });
  const manual = (d, time, cents, desc, cat, acc = 'cash') => B.op(d, time, cents, 'UAH', desc, { cat, acc, src: 'app' });
  const months = ['2026-08', '2026-09', '2026-10', '2026-11', '2026-12'];
  const keep = [];
  for (const month of months) {
    const [y, m] = month.split('-').map(Number);
    const first = month === '2026-08' ? START : `${month}-01`;
    const last = month === '2026-12' ? '2026-12-07' : lastDay(month);
    const days = dayRange(first, last);
    const share = (month === '2026-12' ? 8 : days.length) / daysIn(y, m);
    const at = (day) => ymd(y, m, day);
    const inside = (d) => d >= first && d <= last;
    if (month === '2026-08') { bank(START, '10:40', 300000, 'Переказ від батьків', 'parents'); bank(START, '11:15', -23000, 'Проїзний студентський', 'transport'); }
    if (inside(at(1))) { bank(at(1), B.time('10:00', '12:00'), 500000, 'Переказ від батьків', 'parents'); bank(at(1), B.time('12:30', '14:00'), -23000, 'Проїзний студентський', 'transport'); }
    if (inside(at(3))) bank(at(3), B.time('09:00', '11:00'), -25000, 'Поповнення мобільного', 'phone');
    if (inside(at(9))) bank(at(9), '06:12', -9900, 'Музичний сервіс', 'subs');
    if (inside(at(17))) bank(at(17), '06:40', -12900, 'Стрімінг', 'subs');
    if (inside(at(10))) bank(at(10), B.time('14:00', '17:00'), -135000, 'Гуртожиток, оплата за місяць', 'dorm');
    for (const day of [5, 20]) {
      const d = at(day);
      if (!inside(d) || d < '2026-08-20') continue;
      const pay = d === '2026-08-20' ? 268000 : B.int(4800, 5600) * 100;
      bank(d, B.time('10:00', '13:00'), pay, 'Зарплата', 'job');
      B.transfer(d, B.pick([150000, 200000, 250000]), 'UAH', 'mono', 'jar', { time: B.time('18:00', '21:00'), src: 'bank' });
    }
    if (inside(at(25))) bank(at(25), B.time('10:00', '12:00'), 200000, 'Стипендія', 'scholarship');
    for (const d of days) if (weekday(d) === 0 && d >= '2026-08-16') manual(d, B.time('20:30', '22:00'), B.int(30, 75) * 1000, B.pick(['чайові', 'tips']), 'job');
    const T = (lim, lo, hi) => Math.round(lim * 100 * B.between(lo, hi) * share);
    const put = (cat) => (d, it) => keep.push(it.cash ? manual(d, it.time, -it.cents, it.desc, cat) : bank(d, it.time, -it.cents, it.desc, cat));
    fill(B, { days, target: T(3200, 0.85, 1.12), wd: [1.2, 0.7, 0.7, 0.8, 0.7, 0.8, 1.3], make: put('food'),
      draw: (d) => (weekday(d) === 6 && B.chance(0.4) ? { cents: B.int(90, 260) * 100, desc: 'продукти на ринку', time: B.time('10:00', '12:30'), cash: true }
        : B.chance(0.6) ? { cents: B.int(18000, 65000), desc: 'Супермаркет', time: B.time('17:30', '21:00') } : { cents: B.int(6000, 24000), desc: 'Продуктовий', time: B.time('08:00', '21:30') }) });
    fill(B, { days, target: T(1400, 0.8, 1.15), wd: [1, 1, 1, 1, 1, 1.3, 1.2], make: put('cafe'),
      draw: () => B.pick([
        () => ({ cents: B.pick([5500, 6500, 7500, 8500, 9500]), desc: "Кав'ярня", time: B.time('08:00', '11:00') }),
        () => ({ cents: B.pick([5500, 6500, 7500]), desc: "Кав'ярня", time: B.time('14:00', '17:00') }),
        () => ({ cents: B.int(130, 170) * 100, desc: 'шаурма', time: B.time('13:00', '15:00'), cash: true }),
        () => ({ cents: B.int(180, 320) * 100, desc: 'Піцерія', time: B.time('18:00', '21:30') }),
        () => ({ cents: B.int(210, 290) * 100, desc: 'Бургерна', time: B.time('13:00', '20:00') }),
      ])() });
    fill(B, { days, target: T(450, 0.1, 0.45), wd: [0.5, 0.3, 0.3, 0.3, 0.5, 1.5, 1.5], make: put('transport'), draw: () => ({ cents: B.int(11000, 24000), desc: 'Таксі', time: B.time('21:30', '23:50') }) });
    const sep = month === '2026-09';
    fill(B, { days, target: T(600, sep ? 1.1 : 0.4, sep ? 1.3 : 0.9), wd: [0.2, 1, 1, 1, 1, 0.8, 0.4], make: put('study'),
      draw: () => B.pick([() => ({ cents: B.int(4, 8) * 1000, desc: 'ксерокопії', time: B.time('09:00', '15:00'), cash: true }),
        () => ({ cents: B.int(250, 480) * 100, desc: 'Книгарня', time: B.time('12:00', '19:00') }), () => ({ cents: B.int(90, 210) * 100, desc: 'Канцтовари', time: B.time('12:00', '19:00') })])() });
    fill(B, { days, target: T(1200, 0.7, 1.2), wd: [1, 0.3, 0.3, 0.5, 0.8, 1.5, 1.5], make: put('fun'),
      draw: () => { const [desc, a, b] = B.pick([['Кінотеатр', 180, 260], ['Концерт', 450, 700], ['Боулінг', 300, 300], ['Квест-кімната', 350, 350], ['Бар', 250, 450]]); return { cents: B.int(a, b) * 100, desc, time: B.time('18:00', '22:30') }; } });
    fill(B, { days, target: T(900, 0.3, 1.25), make: put('clothes'),
      draw: () => (B.chance(0.5) ? { cents: B.int(450, 1200) * 100, desc: 'Магазин одягу', time: B.time('12:00', '19:00') } : { cents: B.int(150, 400) * 100, desc: 'Секонд-хенд', time: B.time('12:00', '19:00') }) });
    fill(B, { days, target: T(350, 0.2, 1.0), make: put('health'), draw: () => ({ cents: B.int(80, 320) * 100, desc: 'Аптека', time: B.time('10:00', '20:00') }) });
  }
  for (const d of ['2026-09-14', '2026-10-12', '2026-11-16']) B.transfer(d, 100000, 'UAH', 'cash', 'mono', { time: B.time('11:00', '13:00'), src: 'app' });
  // the same coffee typed in the app and then synced from the bank
  const cafes = keep.filter((e) => e.desc === "Кав'ярня" && e.src === 'bank' && e.date < '2026-12-01');
  for (const e of [cafes[2], cafes[Math.floor(cafes.length / 2)], cafes[cafes.length - 2]]) {
    const typed = B.op(e.date, addMinutes(e.time, -2), e.amount, 'UAH', B.pick(['кава', 'латте', 'coffee']), { cat: 'cafe', acc: 'mono', src: 'app' });
    typed.dupOf = e.id;
  }
  // bank lines without a category, sorted out the next day
  const p2p = B.op('2026-10-04', '23:10', -35000, 'UAH', 'Переказ на картку', { acc: 'mono', src: 'bank', bank_id: bankId(B) });
  B.fix('2026-10-05', '10:20', p2p.id, { cat: 'fun', note: 'pizza split' }, 'claude');
  const course = B.op('2026-11-06', '19:45', -29900, 'UAH', 'LIQPAY ONLINE', { acc: 'mono', src: 'bank', bank_id: bankId(B) });
  B.fix('2026-11-07', '09:05', course.id, { cat: 'study', desc: 'English course, monthly' }, 'claude');
  // the same shawarma written twice
  const sh = keep.find((e) => e.desc === 'шаурма' && e.date >= '2026-11-01');
  const twin = B.op(sh.date, addMinutes(sh.time, 1), sh.amount, 'UAH', sh.desc, { cat: 'cafe', acc: 'cash', src: 'app' });
  twin.deleted = true;
  B.del(sh.date, addMinutes(sh.time, 4), twin.id);
  // today
  bank(END, '08:35', -7500, "Кав'ярня", 'cafe');
  manual(END, '14:10', -15000, 'шаурма', 'cafe');
  bank(END, '19:20', -31480, 'Супермаркет', 'food');

  const wanted = [{ date: START, account: 'mono' }, { date: START, account: 'cash' }, { date: START, account: 'jar' }];
  for (const mo of months.slice(0, -1)) for (const a of ['mono', 'jar']) wanted.push({ date: lastDay(mo), account: a });
  balanceLines(B, wanted, (w) => (w.date === START ? 'claude' : 'bank'));
  finalChecks(B, 'student');
  return B;
}

// =====================================================================
// TRADER: UK analyst on a salary who trades crypto, stocks and futures, GBP, 6 months
// =====================================================================

function trader() {
  const B = new Book(20260602);
  const START = '2026-06-01', END = '2026-12-08', RATES_TO = '2026-12-28';
  B.line('profile | country=GB | currency=GBP | tax_country=GB | tax_reserve=0% | name=Sam | tz=Europe/London | created=2026-06-01');
  B.account('current', 'Current account', 'bank', 'GBP');
  B.account('savings', 'Easy access savings', 'savings', 'GBP');
  B.account('exchange', 'Crypto exchange', 'exchange', 'USDT');
  B.account('broker', 'Stock broker', 'broker', 'USD');
  B.open = { current: 680000, savings: 650000, exchange: 0, broker: 0 };
  writeCats(B, [['rent', 'Rent', 'expense', 1450, '🏠'], ['bills', 'Bills', 'expense', 200, '💡'], ['groceries', 'Groceries', 'expense', 300, '🛒'],
    ['eatout', 'Eating out', 'expense', 220, '🍝'], ['coffee', 'Coffee', 'expense', 45, '☕'], ['transport', 'Transport', 'expense', 170, '🚇'],
    ['subs', 'Subscriptions', 'expense', 40, '📺'], ['health', 'Health & gym', 'expense', 70, '💪'], ['fun', 'Fun', 'expense', 140, '🎟'],
    ['shopping', 'Shopping', 'expense', 150, '🧥'], ['travel', 'Travel', 'expense', null, '🧳'],
    ['salary', 'Salary', 'income', null, '💷'], ['interest', 'Interest', 'income', null, '🏦'], ['dividends', 'Dividends', 'income', null, '📈']]);
  for (const [m, c] of [['coffee', 'coffee'], ['flat white', 'coffee'], ['lunch', 'eatout'], ['dinner', 'eatout'], ['meal deal', 'eatout'], ['pub', 'fun'], ['tube', 'transport'],
    ['groceries', 'groceries'], ['rent', 'rent'], ['council tax', 'bills'], ['energy', 'bills'], ['gym', 'health'], ['salary', 'salary'], ['dividend', 'dividends']]) B.line(`rule | match=${m} | category=${c}`);
  B.line('goal | id=deposit | name=Flat deposit | target=25000 GBP | acc=savings | by=2028-06');

  // market: daily prices from a seeded walk, pinned to plausible levels on 8 Dec (cents)
  const P = {
    BTC: pricePath(B, START, RATES_TO, 10400000, 9183000, 0.025, END), ETH: pricePath(B, START, RATES_TO, 250000, 313500, 0.032, END),
    SOL: pricePath(B, START, RATES_TO, 15200, 13650, 0.04, END), AAPL: pricePath(B, START, RATES_TO, 20150, 23480, 0.014, END),
    NVDA: pricePath(B, START, RATES_TO, 14120, 17690, 0.024, END), MSFT: pricePath(B, START, RATES_TO, 46300, 49520, 0.012, END),
    VOO: pricePath(B, START, RATES_TO, 54400, 58630, 0.008, END),
  };
  const USDGBP = pricePath(B, START, RATES_TO, 7450, 7590, 0.003, END); // GBP per USD x 10000
  const toGbp = (cents, d) => divHalfEven(cents * USDGBP[d], 10000);

  // everyday life
  const months = ['2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12'];
  const TRIP = dayRange('2026-10-16', '2026-10-18');
  const op = (d, t, cents, desc, cat, o = {}) => B.op(d, t, cents, o.cur || 'GBP', desc, { cat, acc: o.acc || 'current', src: o.src || 'app', sortTime: o.sortTime });
  for (const month of months) {
    const [y, m] = month.split('-').map(Number);
    const first = `${month}-01`, last = month === '2026-12' ? '2026-12-07' : lastDay(month);
    const days = dayRange(first, last).filter((d) => !TRIP.includes(d));
    const share = month === '2026-12' ? 8 / 31 : 1;
    const at = (day) => ymd(y, m, day);
    op(first, null, -145000, 'Rent', 'rent', { src: 'bank', sortTime: '07:00' });
    op(first, null, -12800, 'Council tax', 'bills', { src: 'bank', sortTime: '07:05' });
    op(first, null, -4900, 'Gym membership', 'health', { src: 'bank', sortTime: '07:10' });
    for (const [day, c, desc, cat] of [[4, 1199, 'Music subscription', 'subs'], [11, 1099, 'Video streaming', 'subs'], [12, 5240, 'Energy bill', 'bills'],
      [19, 999, 'News subscription', 'subs'], [20, 1800, 'Phone plan', 'bills'], [23, 299, 'Cloud storage', 'subs']]) if (at(day) <= last) op(at(day), null, -c, desc, cat, { src: 'bank', sortTime: '06:00' });
    if (month !== '2026-12') {
      let d = at(28); while (weekday(d) === 0 || weekday(d) === 6) d = addDays(d, -1);
      const bonus = month === '2026-11';
      op(d, null, bonus ? 568000 : 418000, bonus ? 'Salary + bonus' : 'Salary', 'salary', { src: 'bank', sortTime: '06:30' });
      op(lastDay(month), null, B.int(2100, 2900), 'Interest', 'interest', { acc: 'savings', src: 'bank', sortTime: '23:00' });
      B.transfer(addDays(d, 1), bonus ? 150000 : B.pick([40000, 50000, 60000]), 'GBP', 'current', 'savings', { sortTime: '09:00', src: 'app' });
    }
    for (const d of days) if (weekday(d) === 1 && d > first) op(d, null, -B.int(3100, 4300), 'Tube and bus, last week', 'transport', { src: 'bank', sortTime: '06:10' });
    const T = (lim, lo, hi) => Math.round(lim * 100 * B.between(lo, hi) * share);
    const mk = (cat) => (d, it) => op(d, it.time, -it.cents, it.desc, cat);
    fill(B, { days, target: T(45, 0.8, 1.15), wd: [0.2, 1, 1, 1, 1, 1, 0.3], make: mk('coffee'), draw: () => ({ cents: B.pick([340, 360, 375, 390]), desc: B.pick(['coffee', 'flat white', 'coffee']), time: B.time('07:40', '09:30') }) });
    fill(B, { days, target: T(220, 0.8, 1.2), wd: [0.8, 1, 1, 1, 1, 1.4, 1.2], make: mk('eatout'),
      draw: (d) => ([5, 6].includes(weekday(d)) ? { cents: B.int(2400, 4800), desc: B.pick(['dinner', 'curry', 'dinner with the team', 'pizza']), time: B.time('19:00', '21:30') }
        : { cents: B.int(650, 1150), desc: B.pick(['lunch', 'lunch', 'meal deal', 'noodles']), time: B.time('12:15', '13:40') }) });
    fill(B, { days, target: T(300, 0.85, 1.15), wd: [1.4, 0.7, 0.7, 0.7, 0.7, 0.6, 1.2], make: mk('groceries'),
      draw: (d) => ([0, 6].includes(weekday(d)) ? { cents: B.int(4200, 7200), desc: 'groceries', time: B.time('10:30', '13:00') } : { cents: B.int(500, 1800), desc: B.pick(['groceries', 'milk and fruit', 'snacks']), time: B.time('18:00', '20:30') }) });
    fill(B, { days, target: T(140, 0.6, 1.2), wd: [1, 0.3, 0.3, 0.6, 1, 1.4, 1.2], make: mk('fun'),
      draw: () => { const [desc, a, b] = B.pick([['pub', 1800, 3500], ['cinema', 1350, 1650], ['gig tickets', 3500, 5500], ['five-a-side football', 700, 700], ['comedy night', 1500, 2200]]); return { cents: B.int(a, b), desc, time: B.time('18:30', '22:00') }; } });
    fill(B, { days, target: T(150, 0.4, 1.2), make: mk('shopping'),
      draw: () => { const [desc, a, b] = B.pick([['shirt', 2500, 4500], ['trainers', 6500, 9500], ['books', 1200, 2800], ['kitchen stuff', 900, 2400], ['headphones', 4900, 7900]]); return { cents: B.int(a, b), desc, time: B.time('11:00', '19:00') }; } });
    fill(B, { days, target: T(70, 0.05, 0.4), make: mk('health'), draw: () => ({ cents: B.int(450, 1600), desc: 'pharmacy', time: B.time('12:00', '19:00') }) });
  }
  // Amsterdam weekend: EUR on the debit card
  for (const d of ['2026-10-16', '2026-10-17', '2026-10-18']) B.rate(d, 'EUR/GBP', d === '2026-10-16' ? '0.8642' : d === '2026-10-17' ? '0.8648' : '0.8651');
  op('2026-09-21', '21:15', -18400, 'train to Amsterdam and back', 'travel', { src: 'claude' });
  op('2026-09-28', '20:30', -26400, 'hotel in Amsterdam, 2 nights', 'travel', { src: 'claude' });
  for (const [d, t, c, desc] of [['2026-10-16', '19:30', 1240, 'tram'], ['2026-10-16', '21:00', 5600, 'dinner'], ['2026-10-17', '09:30', 1450, 'breakfast'],
    ['2026-10-17', '11:00', 2500, 'museum'], ['2026-10-17', '13:30', 1980, 'lunch'], ['2026-10-17', '15:00', 1400, 'bike rental'], ['2026-10-17', '20:30', 7200, 'dinner'],
    ['2026-10-18', '10:00', 1150, 'coffee and pastry'], ['2026-10-18', '12:30', 3300, 'souvenirs'], ['2026-10-18', '14:00', 1690, 'lunch']]) op(d, t, -c, desc, 'travel', { cur: 'EUR' });
  // today
  op(END, '08:05', -375, 'flat white', 'coffee'); op(END, '12:50', -895, 'meal deal', 'eatout'); op(END, '19:40', -2260, 'groceries', 'groceries');

  // money into the exchange (USDT) and the broker (USD), then trading day by day
  const cash = { exchange: 0, broker: 0 };
  const fund = (d, gbp, acc) => {
    const usd = divHalfEven(gbp * 10000 * 995, USDGBP[d] * 1000); // 0.5 % spread
    B.transfer(d, gbp, 'GBP', 'current', acc, { toAmount: usd, toCur: acc === 'exchange' ? 'USDT' : 'USD', sortTime: '08:30', src: 'claude' });
    cash[acc] += usd;
  };
  const FUND = { '2026-06-02': [['exchange', 120000], ['broker', 150000]], '2026-07-01': [['exchange', 60000], ['broker', 50000]], '2026-08-03': [['exchange', 50000]],
    '2026-08-31': [['broker', 80000]], '2026-10-01': [['exchange', 60000], ['broker', 40000]], '2026-11-30': [['exchange', 80000], ['broker', 50000]] };
  const DEC = { BTC: 5, ETH: 4, SOL: 2, AAPL: 2, NVDA: 2, MSFT: 2, VOO: 2 };
  const units = {}; // held, in 10^-DEC units
  const q = (u, a) => (u / 10 ** DEC[a]).toFixed(DEC[a]);
  const buy = (d, t, a, px, quote, acc, spend, o) => {
    const u = Math.floor((spend / px) * 10 ** DEC[a]);
    if (u <= 0) return;
    const e = B.trade(d, t, 'BUY', a, q(u, a), px, quote, { acc, ...o });
    if (e.cost + e.fee > cash[acc]) { B.ev.pop(); return; }
    units[a] = (units[a] || 0) + u; cash[acc] -= e.cost + e.fee;
  };
  const sell = (d, t, a, px, quote, acc, share, o) => {
    const u = Math.floor((units[a] || 0) * share);
    if (u <= 0) return;
    const e = B.trade(d, t, 'SELL', a, q(u, a), px, quote, { acc, ...o });
    units[a] -= u; cash[acc] += e.cost - e.fee;
  };
  const DIVS = { '2026-06-30': ['VOO', 174], '2026-08-14': ['AAPL', 26], '2026-09-11': ['MSFT', 91], '2026-09-30': ['VOO', 174], '2026-11-13': ['AAPL', 26] }; // cents a share
  for (const d of dayRange(START, END)) {
    for (const [acc, gbp] of FUND[d] || []) fund(d, gbp, acc);
    if (DIVS[d]) {
      const [a, per] = DIVS[d];
      const c = Math.round(((units[a] || 0) / 10 ** DEC[a]) * per);
      if (c > 0) { B.op(d, null, c, 'USD', `Dividend ${a}`, { cat: 'dividends', acc: 'broker', src: 'import', sortTime: '09:00' }); cash.broker += c; }
    }
    const n = (B.chance(0.2) ? 1 : 0) + (B.chance(0.03) ? 1 : 0);
    for (let k = 0; k < n; k++) {
      const a = B.pick(['BTC', 'BTC', 'ETH', 'ETH', 'SOL']);
      const px = Math.round(P[a][d] * B.between(0.997, 1.003));
      const t = B.time('07:00', '23:30');
      if ((units[a] || 0) > 0 && B.chance(0.42)) sell(d, t, a, px, 'USDT', 'exchange', B.between(0.25, 0.7), { cls: 'crypto' });
      else { const spend = Math.min(cash.exchange * B.between(0.08, 0.3), 90000); if (spend >= 5000) buy(d, t, a, px, 'USDT', 'exchange', spend, { cls: 'crypto' }); }
    }
    if (B.chance(0.16) && cash.exchange > 30000) {
      const win = B.chance(0.55);
      const amt = (win ? 1 : -1) * B.int(1800, win ? 24000 : Math.min(16000, Math.floor(cash.exchange / 4)));
      const fee = B.int(120, 640);
      B.pnl(d, B.time('08:00', '23:00'), amt, 'USDT', B.pick(['BTCUSDT perp', 'BTCUSDT perp', 'ETHUSDT perp', 'SOLUSDT perp']), fee, { acc: 'exchange', cls: 'futures' });
      cash.exchange += amt - fee;
    }
    const wd = weekday(d);
    if (wd >= 1 && wd <= 5 && B.chance(0.12)) {
      const a = B.pick(['AAPL', 'NVDA', 'NVDA', 'MSFT', 'VOO', 'VOO']);
      const px = Math.round(P[a][d] * B.between(0.996, 1.004));
      const t = B.time('14:30', '20:55');
      const o = { cls: a === 'VOO' ? 'fund' : 'stock', fee: 100 };
      if ((units[a] || 0) > 0 && B.chance(0.35)) sell(d, t, a, px, 'USD', 'broker', B.between(0.3, 1), o);
      else { const spend = Math.min(cash.broker * B.between(0.15, 0.45), 150000); if (spend >= 20000) buy(d, t, a, px, 'USD', 'broker', spend, o); }
    }
  }

  // rate lines: USD and USDT every Monday through December (the engine trusts a manual rate for 10 days),
  // asset prices in GBP at each month end and today, EUR on the trip days (above)
  const monthEnds = new Set([...months.slice(0, -1).map(lastDay), END]);
  const rateDays = new Set(monthEnds);
  for (let d = START; d <= RATES_TO; d = addDays(d, 7)) rateDays.add(d);
  for (const d of [...rateDays].sort()) {
    const st = d === END ? '21:00' : '00:02';
    B.rate(d, 'USD/GBP', `0.${pad(USDGBP[d], 4)}`, { sortTime: st });
    B.rate(d, 'USDT/GBP', `0.${pad(USDGBP[d] + 2, 4)}`, { sortTime: st });
    if (monthEnds.has(d)) for (const a of Object.keys(P)) B.rate(d, `${a}/GBP`, money(toGbp(P[a][d], d)), { sortTime: st });
  }

  const wanted = [{ date: START, account: 'current' }, { date: START, account: 'savings' }];
  for (const mo of months.slice(0, -1)) for (const a of ['current', 'savings']) wanted.push({ date: lastDay(mo), account: a });
  balanceLines(B, wanted, (w) => (w.date === START ? 'claude' : 'bank'));
  finalChecks(B, 'trader');
  return B;
}

// =====================================================================
// main
// =====================================================================

const BOOKS = { alex, student, trader };
const args = process.argv.slice(2);
const only = args.filter((a) => !a.startsWith('--'));
if (!args.includes('--check')) {
  for (const [name, fn] of Object.entries(BOOKS)) {
    if (only.length && !only.includes(name)) continue;
    const book = fn();
    writeFileSync(join(HERE, `${name}.txt`), book.render());
  }
}

// =====================================================================
// check: own line grammar (FORMAT v1) + the engine when it is there
// =====================================================================

const TYPES = ['profile', 'account', 'category', 'budget', 'rule', 'goal', 'balance', 'op', 'transfer', 'trade', 'pnl', 'rate', 'fix', 'del', 'summary'];
const RX = {
  date: /^\d{4}-\d{2}-\d{2}( \d{2}:\d{2})?$/,
  month: /^\d{4}-\d{2}$/,
  signedAmt: /^[+-]\d+(\.\d+)? [A-Z0-9]{2,10}$/,
  amt: /^-?\d+(\.\d+)? [A-Z0-9]{2,10}$/,
  id: /^[a-z0-9]{6}$/,
  key: /^[a-z][a-z0-9_.]*$/,
  qty: /^\d+(\.\d+)?$/,
  pair: /^[A-Z0-9]{2,10}\/[A-Z0-9]{2,10}=\d+(\.\d+)?$/,
};
const POSITIONAL = { op: 3, transfer: 2, trade: 4, pnl: 3, rate: 2, balance: 1, budget: 1, summary: 1 };

function realDate(s) {
  const [y, m, d] = s.slice(0, 10).split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d));
  if (t.getUTCMonth() !== m - 1 || t.getUTCDate() !== d) return false;
  if (s.length > 10) { const [h, mi] = s.slice(11).split(':').map(Number); if (h > 23 || mi > 59) return false; }
  return true;
}

/** Validates a book; returns { errors, stats } */
function validate(text) {
  const errors = [];
  const ids = new Set(), cats = {}, accs = {}, refs = [];
  let lines = 0, ops = 0, trades = 0, last = '';
  const months = new Set();
  const err = (n, msg) => errors.push(`line ${n}: ${msg}`);
  const rows = text.split('\n');
  if (rows[rows.length - 1] !== '') err(rows.length, 'no newline at the end');
  rows.forEach((raw, i) => {
    const n = i + 1;
    if (!raw.trim() || raw.startsWith('#')) return;
    if (raw !== raw.trim()) err(n, 'spaces around the line');
    lines++;
    const f = raw.split(' | ');
    const type = f[0];
    if (!TYPES.includes(type)) return err(n, `unknown type ${type}`);
    const np = POSITIONAL[type] || 0;
    const pos = f.slice(1, 1 + np), kv = {};
    for (const x of f.slice(1 + np)) {
      if (type === 'balance' && RX.amt.test(x)) continue; // balance keeps its amount after account=
      const eq = x.indexOf('=');
      if (eq < 1) { err(n, `not key=value: "${x}"`); continue; }
      const k = x.slice(0, eq), v = x.slice(eq + 1);
      if (!RX.key.test(k)) err(n, `bad key ${k}`);
      if (k in kv) err(n, `key twice: ${k}`);
      if (v === '') err(n, `empty key ${k}`);
      kv[k] = v;
    }
    const dated = ['op', 'transfer', 'trade', 'pnl', 'rate', 'balance'].includes(type);
    if (dated) {
      if (!RX.date.test(pos[0]) || !realDate(pos[0])) err(n, `bad date ${pos[0]}`);
      if (pos[0] < last.slice(0, 10)) err(n, `out of order: ${pos[0]} after ${last}`);
      last = pos[0] > last ? pos[0] : last;
    }
    if (['op', 'transfer', 'trade', 'pnl'].includes(type)) {
      if (!kv.id || !RX.id.test(kv.id)) err(n, 'missing or bad id');
      else if (ids.has(kv.id)) err(n, `id reused ${kv.id}`); else ids.add(kv.id);
    }
    switch (type) {
      case 'profile': for (const k of ['country', 'currency']) if (!kv[k] && n < 4) err(n, `profile without ${k}`); break;
      case 'account': if (!kv.id || !kv.type || !kv.currency) err(n, 'account needs id, type, currency'); accs[kv.id] = kv.currency; break;
      case 'category':
        if (!kv.id || !['expense', 'income'].includes(kv.type)) err(n, 'category needs id and type');
        if (kv.limit && !/^\d+(\.\d+)?$/.test(kv.limit)) err(n, 'bad limit'); cats[kv.id] = kv.type; break;
      case 'rule': if (!kv.match || !(kv.category || kv.cat)) err(n, 'rule needs match and category'); else refs.push([n, 'cat', kv.category || kv.cat]); break;
      case 'goal': if (!kv.id || !kv.target || !RX.amt.test(kv.target)) err(n, 'goal needs id and target'); if (kv.by && !RX.month.test(kv.by)) err(n, 'bad by'); if (kv.acc) refs.push([n, 'acc', kv.acc]); break;
      case 'budget': if (!RX.month.test(pos[0])) err(n, 'bad month'); break;
      case 'balance': if (!RX.amt.test(f[3] || '') || !(f[2] || '').startsWith('account=')) err(n, 'balance shape'); refs.push([n, 'acc', kv.account]); break;
      case 'op':
        ops++; months.add(pos[0].slice(0, 7));
        if (!RX.signedAmt.test(pos[1])) err(n, `bad amount ${pos[1]}`);
        if (!pos[2]) err(n, 'no description');
        if (kv.cat) refs.push([n, 'cat', kv.cat]);
        if (kv.acc) refs.push([n, 'acc', kv.acc]);
        if (!['app', 'claude', 'bank', 'import'].includes(kv.src)) err(n, `bad src ${kv.src}`);
        if (kv.cat && cats[kv.cat] === 'income' && pos[1].startsWith('-')) err(n, 'spend in an income category');
        if (kv.cat && cats[kv.cat] === 'expense' && pos[1].startsWith('+')) err(n, 'income in an expense category');
        break;
      case 'transfer':
        if (!RX.amt.test(pos[1]) || pos[1].startsWith('-')) err(n, `bad amount ${pos[1]}`);
        refs.push([n, 'acc', kv.from], [n, 'acc', kv.to]);
        if (kv.to_amount && !RX.amt.test(kv.to_amount)) err(n, 'bad to_amount');
        if (kv.goal) refs.push([n, 'goal', kv.goal]);
        break;
      case 'trade':
        trades++;
        if (!['BUY', 'SELL'].includes(pos[1])) err(n, 'bad side');
        if (!/^[A-Z0-9.]{1,12}$/.test(pos[2] || '')) err(n, 'bad asset');
        if (!RX.qty.test(pos[3] || '')) err(n, 'bad qty');
        if (!kv.price || !RX.amt.test(kv.price)) err(n, 'bad price');
        if (kv.fee && !RX.amt.test(kv.fee)) err(n, 'bad fee');
        refs.push([n, 'acc', kv.acc]);
        break;
      case 'pnl': if (!RX.signedAmt.test(pos[1])) err(n, 'bad pnl amount'); refs.push([n, 'acc', kv.acc]); break;
      case 'rate': if (!RX.pair.test(pos[1] || '')) err(n, `bad rate ${pos[1]}`); break;
      case 'fix': case 'del': if (!kv.id) err(n, `${type} without id`); else refs.push([n, 'id', kv.id]); break;
    }
  });
  const goals = new Set([...text.matchAll(/^goal \| id=([a-z0-9_]+)/gm)].map((m) => m[1]));
  for (const [n, kind, v] of refs) {
    if (kind === 'cat' && !(v in cats)) err(n, `unknown category ${v}`);
    if (kind === 'acc' && !(v in accs)) err(n, `unknown account ${v}`);
    if (kind === 'id' && !ids.has(v)) err(n, `fix/del of unknown id ${v}`);
    if (kind === 'goal' && !goals.has(v)) err(n, `unknown goal ${v}`);
  }
  return { errors, stats: { lines, ops, trades, months: [...months].sort() } };
}

/** Per-month income/spent in the main currency, integer cents, after fix/del/dedupe (own math). */
function monthTotals(text, main) {
  const rows = text.split('\n').filter((l) => l && !l.startsWith('#'));
  const rates = {};
  for (const l of rows) if (l.startsWith('rate | ')) { const [, d, p] = l.split(' | '); const [pair, v] = p.split('='); (rates[pair] ||= []).push([d, v]); }
  const rateOn = (pair, d) => { let v = null; for (const [x, r] of rates[pair] || []) if (x <= d) v = r; return v; };
  const ops = [];
  const fixes = {}, dels = new Set();
  for (const l of rows) {
    const f = l.split(' | ');
    const kv = Object.fromEntries(f.filter((x) => /^[a-z_]+=/.test(x)).map((x) => [x.slice(0, x.indexOf('=')), x.slice(x.indexOf('=') + 1)]));
    if (f[0] === 'op') ops.push({ date: f[1].slice(0, 10), amt: f[2], ...kv });
    if (f[0] === 'fix') Object.assign((fixes[kv.id] ||= {}), kv);
    if (f[0] === 'del') dels.add(kv.id);
  }
  const live = [];
  for (const o of ops) {
    if (dels.has(o.id)) continue;
    if (fixes[o.id]?.amount) o.amt = fixes[o.id].amount;
    if (fixes[o.id]?.cat) o.cat = fixes[o.id].cat;
    const [v, cur] = o.amt.split(' ');
    const [i, fr = ''] = v.replace(/^[+-]/, '').split('.');
    o.cents = (v.startsWith('-') ? -1 : 1) * Number(i + fr.padEnd(2, '0').slice(0, 2));
    o.cur = cur;
    live.push(o);
  }
  // dedupe: a bank op swallows a manual op with the same amount, currency, account, dates <= 1 day apart
  const dayNum = (d) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) / 864e5;
  const gone = new Set();
  for (const b of live.filter((o) => o.src === 'bank')) {
    const m = live.find((o) => !gone.has(o) && (o.src === 'app' || o.src === 'claude') && o.cents === b.cents && o.cur === b.cur
      && (!o.acc || o.acc === b.acc) && Math.abs(dayNum(o.date) - dayNum(b.date)) <= 1);
    if (m) { gone.add(m); if (!b.cat) b.cat = m.cat; }
  }
  const out = {};
  for (const o of live) {
    if (gone.has(o)) continue;
    let c = o.cents;
    if (o.cur !== main) { const r = rateOn(`${o.cur}/${main}`, o.date); if (!r) throw new Error(`no rate ${o.cur}/${main} ${o.date}`); c = convertCents(c, r); }
    const m = (out[o.date.slice(0, 7)] ||= { income: 0, spent: 0, byCat: {} });
    if (c > 0) m.income += c; else { m.spent -= c; m.byCat[o.cat] = (m.byCat[o.cat] || 0) - c; }
  }
  return out;
}

async function check() {
  const engine = {};
  for (const mod of ['parse', 'replay', 'summary']) {
    const p = join(ROOT, 'engine', `${mod}.js`);
    if (existsSync(p)) { try { engine[mod] = await import(pathToFileURL(p).href); } catch (e) { console.log(`engine/${mod}.js did not load: ${e.message}`); } }
  }
  let failed = false;
  for (const name of Object.keys(BOOKS)) {
    const path = join(HERE, `${name}.txt`);
    if (!existsSync(path)) { console.log(`${name}.txt: missing`); failed = true; continue; }
    const text = readFileSync(path, 'utf8');
    const { errors, stats } = validate(text);
    const main = /currency=([A-Z]+)/.exec(text)[1];
    console.log(`${name}.txt: ${stats.lines} lines, ${stats.ops} ops, ${stats.trades} trades, months ${stats.months[0]}..${stats.months.at(-1)} (${stats.months.length}), grammar errors ${errors.length}`);
    for (const e of errors.slice(0, 10)) console.log('  ' + e);
    if (errors.length) failed = true;
    if (engine.parse) {
      const ev = engine.parse.parse(text);
      const unknown = ev.filter((e) => e.type === 'unknown');
      console.log(`  engine parse: ${ev.length} events, ${unknown.length} unknown`);
      for (const u of unknown.slice(0, 5)) console.log(`    line ${u.line}: ${u.error}`);
      if (unknown.length) failed = true;
      if (engine.replay) {
        const st = engine.replay.replay(ev, {});
        console.log(`  engine replay: ${st.ops.length} ops, ${st.trades.length} trades, ${st.duplicates.length} duplicates, ${st.deleted.size} deleted, ${st.unknown.length} unknown`);
        if (engine.summary) {
          const missing = new Set();
          for (const mo of engine.summary.listMonths(st)) {
            const s = engine.summary.monthSummary(st, mo, { today: '2026-12-08' });
            for (const x of s.missingRates) missing.add(x);
            if (name === 'alex') console.log(`    engine ${mo}: income ${money(s.income)} spent ${money(s.spent)} plan ${s.plan === null ? '-' : money(s.plan)}`);
          }
          console.log(`  engine missing rates: ${missing.size}${missing.size ? ' (' + [...missing].slice(0, 4).join(', ') + ')' : ''}`);
          if (missing.size) failed = true;
        }
      }
    }
    if (name === 'alex') {
      const t = monthTotals(text, main);
      const lim = Object.fromEntries([...text.matchAll(/^category \| id=(\w+) .*?limit=(\d+)/gm)].map((m) => [m[1], +m[2] * 100]));
      for (const [mo, v] of Object.entries(t).sort()) {
        const over = Object.entries(v.byCat).filter(([c, x]) => lim[c] && x > lim[c]).map(([c, x]) => `${c} ${Math.round((x / lim[c]) * 100)}%`);
        const planSpent = Object.entries(v.byCat).filter(([c]) => lim[c]).reduce((a, [, x]) => a + x, 0);
        console.log(`  ${mo}: income ${money(v.income)} spent ${money(v.spent)} (in plan categories ${money(planSpent)} of 3320.00) over: ${over.join(', ') || 'none'}`);
      }
    }
  }

  // shiftBook: the last op must land on "today", with no unknown lines after the shift
  const { shiftBook } = await import(pathToFileURL(join(HERE, 'shift.js')).href);
  for (const name of Object.keys(BOOKS)) {
    const path = join(HERE, `${name}.txt`);
    if (!existsSync(path)) continue;
    const text = readFileSync(path, 'utf8');
    for (const today of ['2026-12-08', '2026-12-20', '2027-01-01', '2027-03-31']) {
      const out = shiftBook(text, today);
      const opDates = [...out.matchAll(/^op \| (\d{4}-\d{2}-\d{2})/gm)].map((m) => m[1]);
      const lastOp = opDates.reduce((a, b) => (b > a ? b : a), '');
      const onToday = opDates.filter((d) => d === today).length;
      const months = [...new Set(opDates.map((d) => d.slice(0, 7)))].sort();
      const future = [...out.matchAll(/^\w+ \| (\d{4}-\d{2}-\d{2})/gm)].filter((m) => m[1] > today).length;
      let unknown = '-';
      if (engine.parse && engine.replay) {
        const ev = engine.parse.parse(out);
        unknown = ev.filter((e) => e.type === 'unknown').length + engine.replay.replay(ev, {}).unknown.length;
      }
      const ok = lastOp === today && onToday > 0 && future === 0 && (unknown === '-' || unknown === 0);
      if (!ok) failed = true;
      console.log(`shift ${name} ${today}: last op ${lastOp}, ops today ${onToday}, months ${months[0]}..${months.at(-1)} (${months.length}), unknown ${unknown}${ok ? '' : '  FAIL'}`);
    }
  }
  return failed;
}

if (await check()) process.exitCode = 1;
