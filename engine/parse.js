// The book text <-> events. See FORMAT.md ("How the engine reads the book").
import { toMinor, fromMinor as fm, isCrypto } from './money.js';
// crypto amounts are written with at least 2 decimals (500.00 USDT), not 8
function fromMinor(minor, cur) {
  const s = fm(minor, cur);
  return isCrypto(cur) ? s.replace(/(\.\d\d\d*?)0+$/, '$1') : s;
}

const KV = /^([a-z_][a-z0-9_.]*)=([\s\S]*)$/;
const DATE = /^(\d{4})-(\d\d)-(\d\d)(?: (\d\d):(\d\d))?$/;
const MONTH = /^(\d{4})-(0[1-9]|1[0-2])$/;
const AMT = /^([+-])?\s*(\d+(?:\.\d+)?|\.\d+)\s*([A-Za-z][A-Za-z0-9]{1,9})$/;
const DECVAL = /^(\d+(?:\.\d+)?|\.\d+)\s*([A-Za-z][A-Za-z0-9]{1,9})$/;
const GLUE = /(?:op|transfer|trade|pnl|balance|rate|profile|account|category|rule|goal|fix|del|budget|summary) \| /g;
const SHAPE = { op: 'd', transfer: 'd', trade: 'd', pnl: 'd', balance: 'd', rate: 'd', profile: 'k', account: 'k', category: 'k', rule: 'k', goal: 'k', fix: 'k', del: 'k', budget: 'm', summary: 'm' };
const SHAPE_RE = { d: /^\d{4}-\d\d-\d\d/, k: /^[a-z_][a-z0-9_.]*=/, m: /^\d{4}-\d\d/ };
const TYPES = new Set(['profile', 'account', 'category', 'budget', 'rule', 'goal', 'balance', 'op', 'transfer', 'trade', 'pnl', 'rate', 'fix', 'del', 'summary']);
const FIELD_TYPES = new Set(['profile', 'account', 'category', 'goal', 'summary']);

const bad = (msg) => { const e = new Error(msg); e.bookError = true; return e; };

function checkDate(d) {
  const m = DATE.exec(d);
  if (!m) throw bad(`bad date "${d}" (want YYYY-MM-DD or YYYY-MM-DD HH:MM)`);
  const y = +m[1], mo = +m[2], da = +m[3];
  const dim = mo === 2 ? ((y % 4 === 0 && y % 100 !== 0) || y % 400 === 0 ? 29 : 28) : mo === 4 || mo === 6 || mo === 9 || mo === 11 ? 30 : 31;
  if (mo < 1 || mo > 12 || da < 1 || da > dim) throw bad(`impossible date "${d.slice(0, 10)}"`);
  if (m[4] !== undefined && (+m[4] > 23 || +m[5] > 59)) throw bad(`bad time in "${d}"`);
  return { date: d.slice(0, 10), time: m[4] !== undefined ? `${m[4]}:${m[5]}` : null };
}

function amount(s, what = 'amount') {
  const m = AMT.exec(String(s == null ? '' : s).trim());
  if (!m) throw bad(`bad ${what} "${s}" (want e.g. -4.00 EUR)`);
  const currency = m[3].toUpperCase();
  return { minor: toMinor((m[1] === '-' ? '-' : '') + m[2], currency), currency };
}

function decCur(s, what) {
  const m = DECVAL.exec(String(s == null ? '' : s).trim());
  if (!m) throw bad(`bad ${what} "${s}" (want e.g. 90000 USDT)`);
  return { value: m[1], currency: m[2].toUpperCase() };
}

const clean = (v) => String(v).replace(/\r?\n|\r/g, ' ').replace(/ \| /g, ' / ');

function unescapeMd(s) { return s.replace(/\\([!-/:-@[-`{-~])/g, '$1'); }

/** Split a line on glued events (`...id=k3f9a2op | 2026-...`). A cut needs a key=value token right before the type word and the right shape after it. */
function splitGlued(s) {
  GLUE.lastIndex = 1;
  let out = null, last = 0, m;
  while ((m = GLUE.exec(s))) {
    const i = m.index;
    const prev = s.charCodeAt(i - 1);
    if (prev === 32 || prev === 124) continue; // a normal separator, not glued
    const st = s.lastIndexOf(' ', i - 1) + 1;
    const tok = s.slice(st, i);
    if (tok.indexOf('=') === -1 || tok.endsWith('=')) continue; // `cat=goal | ...` is a value, not a glued `goal` line
    const word = m[0].slice(0, m[0].length - 3);
    if (!SHAPE_RE[SHAPE[word]].test(s.slice(i + m[0].length, i + m[0].length + 24))) continue;
    (out || (out = [])).push(s.slice(last, i));
    last = i;
  }
  if (!out) return [s];
  out.push(s.slice(last));
  return out.map((x) => x.trim()).filter(Boolean);
}

const KNOWN = {
  op: ['cat', 'category', 'acc', 'account', 'src', 'id', 'bank_id', 'note'],
  transfer: ['from', 'to', 'to_amount', 'fee', 'goal', 'src', 'id'],
  trade: ['price', 'fee', 'acc', 'account', 'class', 'src', 'id'],
  pnl: ['fee', 'acc', 'account', 'class', 'src', 'id'],
  rate: ['src', 'id'],
  balance: ['account', 'acc', 'src', 'id'],
  budget: ['cat', 'category', 'limit', 'src'],
  rule: ['match', 'category', 'cat', 'acc', 'account', 'src'],
};

// Assistants sometimes invent their own spending lines ("transaction | date=... | amount=-25 | note=..."):
// read them as ops instead of losing the money. Writers still write `op` lines (FORMAT.md).
const LOOSE_OP = new Set(['transaction', 'tx', 'txn', 'expense', 'income', 'spend', 'spending', 'spent', 'payment', 'purchase', 'earned', 'entry', 'record']);
const OUT_WORDS = new Set(['expense', 'spend', 'spending', 'spent', 'payment', 'purchase']);
const IN_WORDS = new Set(['income', 'earned']);
const NUM = /^([+-])?\s*(\d[\d\s]*(?:[.,]\d+)?)$/;
function looseId(seg, line) {
  let h = 2166136261;
  const str = line + '|' + seg;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
  return ('x' + h.toString(36) + '00000').slice(0, 6);
}
function looseOp(type, rest, line, raw, ctx) {
  const kv = {}, pos = [];
  for (const r of rest) { const m = /^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*([\s\S]*)$/.exec(r); if (m) kv[m[1].toLowerCase()] = m[2].trim(); else if (r) pos.push(r); }
  let dateStr = kv.date || kv.day || pos.find((x) => DATE.test(x));
  if (!dateStr) throw bad(`${type} needs a date`);
  if (kv.time && /^\d\d:\d\d$/.test(kv.time) && dateStr.length === 10) dateStr += ' ' + kv.time;
  const ev = { type: 'op', line, raw, loose: true, ...checkDate(dateStr) };
  let amtStr = kv.amount || kv.sum || kv.value || kv.total || pos.find((x) => x !== dateStr && (AMT.test(x) || NUM.test(x)));
  if (!amtStr) throw bad(`${type} needs an amount`);
  let a;
  if (AMT.test(amtStr)) a = amount(amtStr);
  else {
    const m = NUM.exec(amtStr);
    if (!m) throw bad(`bad amount "${amtStr}"`);
    const cur = String(kv.currency || kv.cur || ctx.currency || 'USD').toUpperCase();
    a = { minor: toMinor((m[1] === '-' ? '-' : '') + m[2].replace(/\s/g, '').replace(',', '.'), cur), currency: cur };
  }
  const kind = String(kv.type || kv.kind || '').toLowerCase();
  if ((OUT_WORDS.has(type) || OUT_WORDS.has(kind)) && a.minor > 0) a.minor = -a.minor;
  if ((IN_WORDS.has(type) || IN_WORDS.has(kind)) && a.minor < 0) a.minor = -a.minor;
  ev.amount = a.minor; ev.currency = a.currency;
  ev.desc = kv.desc || kv.description || kv.note || kv.memo || kv.merchant || kv.title || pos.filter((x) => x !== dateStr && x !== amtStr).join(' ') || '';
  const cat = kv.cat || kv.category; if (cat) ev.cat = cat;
  const acc = kv.acc || kv.account; if (acc) ev.acc = acc;
  ev.src = kv.src || 'import';
  ev.id = kv.id && /^[a-z0-9]{6}$/.test(kv.id) ? kv.id : looseId(raw, line);
  return ev;
}

function parseSeg(seg, line, ctx) {
  const parts = seg.split(' | ').map((x) => x.trim());
  const type = parts[0].toLowerCase();
  const unknown = (error) => ({ type: 'unknown', line, raw: seg, error });
  if (LOOSE_OP.has(type)) {
    try { return looseOp(type, parts.slice(1), line, seg, ctx); } catch (e) { if (e && e.bookError) return unknown(e.message); throw e; }
  }
  if (!TYPES.has(type)) return unknown(`unknown line type "${parts[0].slice(0, 30)}"`);
  try {
    const ev = build(type, parts.slice(1), line, seg, ctx);
    return ev;
  } catch (e) {
    if (e && e.bookError) return unknown(e.message);
    throw e;
  }
}

function splitParts(type, rest) {
  const pos = [];
  const kv = {};
  let i = 0;
  if (type === 'op') {
    // the first two are date and amount, the third is the description unless it is a known key
    while (i < rest.length && i < 2) pos.push(rest[i++]);
    if (i < rest.length) {
      const m = KV.exec(rest[i]);
      if (!m || !KNOWN.op.includes(m[1])) pos.push(rest[i++]);
    }
  }
  for (; i < rest.length; i++) {
    const m = KV.exec(rest[i]);
    if (m) kv[m[1]] = m[2].trim();
    else pos.push(rest[i]);
  }
  return { pos, kv };
}

function extras(kv, type) {
  const known = KNOWN[type];
  let ex = null;
  for (const k in kv) if (!known.includes(k)) { (ex || (ex = {}))[k] = kv[k]; }
  return ex;
}

function build(type, rest, line, raw, ctx) {
  const { pos, kv } = splitParts(type, rest);
  const ev = { type, line, raw };
  const put = (k, v) => { if (v !== undefined && v !== null && v !== '') ev[k] = v; };

  if (FIELD_TYPES.has(type)) {
    const fields = {};
    if (type === 'summary') {
      if (!pos[0] || !MONTH.test(pos[0])) throw bad('summary needs a month YYYY-MM');
      ev.month = pos[0];
    }
    for (const k in kv) {
      if (k === 'src') ev.src = kv[k];
      else if (kv[k] !== '') fields[k] = kv[k];
    }
    if (type === 'account' || type === 'category' || type === 'goal') {
      if (!fields.id) throw bad(`${type} needs id=`);
    }
    if (type === 'profile' && fields.currency) {
      fields.currency = fields.currency.toUpperCase();
      ctx.currency = fields.currency;
    }
    ev.fields = fields;
    return ev;
  }

  switch (type) {
    case 'op': {
      if (pos.length < 2) throw bad('op needs date, amount, description');
      Object.assign(ev, checkDate(pos[0]));
      const a = amount(pos[1]);
      ev.amount = a.minor; ev.currency = a.currency;
      ev.desc = pos[2] || '';
      put('cat', kv.cat || kv.category); put('acc', kv.acc || kv.account);
      put('bank_id', kv.bank_id); put('note', kv.note); put('src', kv.src); put('id', kv.id);
      const ex = extras(kv, 'op'); if (ex) ev.extra = ex;
      if (!ev.id) throw bad('op needs id=');
      return ev;
    }
    case 'transfer': {
      if (pos.length < 2) throw bad('transfer needs date and amount');
      Object.assign(ev, checkDate(pos[0]));
      const a = amount(pos[1]);
      ev.amount = Math.abs(a.minor); ev.currency = a.currency;
      if (!kv.from || !kv.to) throw bad('transfer needs from= and to=');
      ev.from = kv.from; ev.to = kv.to;
      if (kv.to_amount) { const t = amount(kv.to_amount, 'to_amount'); ev.toAmount = Math.abs(t.minor); ev.toCurrency = t.currency; }
      if (kv.fee) { const f = amount(kv.fee, 'fee'); ev.fee = Math.abs(f.minor); ev.feeCurrency = f.currency; }
      put('goal', kv.goal); put('src', kv.src); put('id', kv.id);
      const ex = extras(kv, 'transfer'); if (ex) ev.extra = ex;
      if (!ev.id) throw bad('transfer needs id=');
      return ev;
    }
    case 'trade': {
      if (pos.length < 4) throw bad('trade needs date, BUY|SELL, asset, quantity');
      Object.assign(ev, checkDate(pos[0]));
      const side = pos[1].toUpperCase();
      if (side !== 'BUY' && side !== 'SELL') throw bad(`bad side "${pos[1]}" (BUY or SELL)`);
      ev.side = side;
      ev.asset = pos[2].toUpperCase();
      if (!/^\+?(\d+(\.\d+)?|\.\d+)$/.test(pos[3])) throw bad(`bad quantity "${pos[3]}"`);
      ev.qty = pos[3].replace(/^\+/, '');
      if (!kv.price) throw bad('trade needs price=');
      ev.price = decCur(kv.price, 'price');
      ev.fee = kv.fee ? decCur(kv.fee, 'fee') : null;
      put('acc', kv.acc || kv.account); put('class', kv.class); put('src', kv.src); put('id', kv.id);
      const ex = extras(kv, 'trade'); if (ex) ev.extra = ex;
      if (!ev.id) throw bad('trade needs id=');
      return ev;
    }
    case 'pnl': {
      if (pos.length < 2) throw bad('pnl needs date and amount');
      Object.assign(ev, checkDate(pos[0]));
      const a = amount(pos[1]);
      ev.amount = a.minor; ev.currency = a.currency;
      ev.desc = pos[2] || '';
      if (kv.fee) { const f = amount(kv.fee, 'fee'); ev.fee = Math.abs(f.minor); ev.feeCurrency = f.currency; }
      put('acc', kv.acc || kv.account); put('class', kv.class); put('src', kv.src); put('id', kv.id);
      const ex = extras(kv, 'pnl'); if (ex) ev.extra = ex;
      if (!ev.id) throw bad('pnl needs id=');
      return ev;
    }
    case 'balance': {
      if (pos.length < 2) throw bad('balance needs date and amount');
      const d = checkDate(pos[0]);
      ev.date = d.date;
      const a = amount(pos[1]);
      ev.amount = a.minor; ev.currency = a.currency;
      const acc = kv.account || kv.acc;
      if (!acc) throw bad('balance needs account=');
      ev.account = acc;
      put('src', kv.src); put('id', kv.id);
      const ex = extras(kv, 'balance'); if (ex) ev.extra = ex;
      return ev;
    }
    case 'rate': {
      if (pos.length < 2) throw bad('rate needs date and PAIR=value');
      ev.date = checkDate(pos[0]).date;
      const m = /^([A-Za-z0-9]{2,10})\/([A-Za-z0-9]{2,10})=\+?(\d+(?:\.\d+)?|\.\d+)$/.exec(pos[1]);
      if (!m) throw bad(`bad rate "${pos[1]}" (want EUR/UAH=48.10)`);
      ev.base = m[1].toUpperCase(); ev.quote = m[2].toUpperCase(); ev.rate = m[3];
      put('src', kv.src); put('id', kv.id);
      const ex = extras(kv, 'rate'); if (ex) ev.extra = ex;
      return ev;
    }
    case 'budget': {
      if (!pos[0] || !MONTH.test(pos[0])) throw bad('budget needs a month YYYY-MM');
      ev.month = pos[0];
      const cat = kv.cat || kv.category;
      if (!cat) throw bad('budget needs cat=');
      ev.cat = cat;
      if (!kv.limit) throw bad('budget needs limit=');
      const m = /^(\d+(?:\.\d+)?|\.\d+)(?:\s*([A-Za-z][A-Za-z0-9]{1,9}))?$/.exec(kv.limit);
      if (!m) throw bad(`bad limit "${kv.limit}"`);
      ev.currency = (m[2] || ctx.currency).toUpperCase();
      ev.limit = toMinor(m[1], ev.currency);
      put('src', kv.src);
      const ex = extras(kv, 'budget'); if (ex) ev.extra = ex;
      return ev;
    }
    case 'rule': {
      const match = kv.match, category = kv.category || kv.cat;
      if (!match || !category) throw bad('rule needs match= and category=');
      ev.match = match; ev.category = category;
      put('acc', kv.acc || kv.account); put('src', kv.src);
      const ex = extras(kv, 'rule'); if (ex) ev.extra = ex;
      return ev;
    }
    case 'fix': {
      if (!kv.id) throw bad('fix needs id=');
      ev.id = kv.id;
      const fields = {};
      for (const k in kv) {
        const v = kv[k];
        if (k === 'id' || v === '') continue;
        if (k === 'src') ev.src = v;
        else if (k === 'amount' || k === 'to_amount') fields[k] = amount(v, k);
        else if (k === 'date') {
          const d = checkDate(v); fields.date = d.date; if (d.time) fields.time = d.time;
        } else if (k === 'price' || k === 'fee') fields[k] = decCur(v, k);
        else if (k === 'category') fields.cat = v;
        else if (k === 'account') fields.acc = v;
        else if (k === 'side') fields.side = v.toUpperCase();
        else fields[k] = v;
      }
      ev.fields = fields;
      return ev;
    }
    case 'del': {
      if (!kv.id) throw bad('del needs id=');
      ev.id = kv.id;
      put('src', kv.src);
      return ev;
    }
  }
  throw bad('unhandled type');
}

/** parse(text) -> Event[]: every non-blank, non-comment line becomes one event; bad lines become { type:'unknown', raw, error }. */
export function parse(text) {
  text = String(text == null ? '' : text);
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  const lines = text.split(/\r\n|\n|\r/);
  const events = [];
  const ctx = { currency: 'USD' };
  for (let i = 0; i < lines.length; i++) {
    let s = lines[i];
    if (s.indexOf('\\') !== -1) s = unescapeMd(s);
    if (s.indexOf(' ') !== -1) s = s.replace(/ /g, ' ');
    s = s.trim();
    if (!s || s.charCodeAt(0) === 35) continue;
    const segs = splitGlued(s);
    for (let j = 0; j < segs.length; j++) events.push(parseSeg(segs[j], i + 1, ctx));
  }
  return events;
}

// ---------- formatLine ----------

const when = (e) => (e.time ? `${e.date} ${e.time}` : e.date);
function amt(minor, currency, plus) {
  const s = fromMinor(Math.abs(minor), currency);
  const sign = minor < 0 ? '-' : plus ? '+' : '';
  return `${sign}${s} ${currency}`;
}
function kvs(pairs) {
  const out = [];
  for (const [k, v] of pairs) if (v !== undefined && v !== null && v !== '') out.push(`${k}=${clean(v)}`);
  return out;
}
function extra(e) { return e.extra ? Object.entries(e.extra).map(([k, v]) => `${k}=${clean(v)}`) : []; }
const dc = (o) => `${o.value} ${o.currency}`;

const FIX_ORDER = ['amount', 'date', 'desc', 'cat', 'acc', 'note', 'bank_id', 'qty', 'side', 'price', 'fee', 'from', 'to', 'to_amount', 'class', 'goal'];

/** formatLine(event) -> one book line WITHOUT the trailing newline. Exact inverse of parse. */
export function formatLine(e) {
  const j = (parts) => parts.join(' | ');
  switch (e.type) {
    case 'op':
      return j(['op', when(e), amt(e.amount, e.currency, true), clean(e.desc || ''), ...kvs([['cat', e.cat], ['acc', e.acc], ['bank_id', e.bank_id], ['note', e.note], ['src', e.src], ['id', e.id]]), ...extra(e)].filter((x, i) => i !== 3 || x !== ''));
    case 'transfer':
      return j(['transfer', when(e), `${fromMinor(Math.abs(e.amount), e.currency)} ${e.currency}`, ...kvs([
        ['from', e.from], ['to', e.to],
        ['to_amount', e.toAmount != null ? `${fromMinor(e.toAmount, e.toCurrency)} ${e.toCurrency}` : ''],
        ['fee', e.fee != null ? `${fromMinor(e.fee, e.feeCurrency || e.currency)} ${e.feeCurrency || e.currency}` : ''],
        ['goal', e.goal], ['src', e.src], ['id', e.id]]), ...extra(e)]);
    case 'trade':
      return j(['trade', when(e), e.side, e.asset, e.qty, ...kvs([
        ['price', e.price ? dc(e.price) : ''], ['fee', e.fee ? dc(e.fee) : ''], ['acc', e.acc], ['class', e.class], ['src', e.src], ['id', e.id]]), ...extra(e)]);
    case 'pnl':
      return j(['pnl', when(e), amt(e.amount, e.currency, true), clean(e.desc || ''), ...kvs([
        ['fee', e.fee != null ? `${fromMinor(e.fee, e.feeCurrency || e.currency)} ${e.feeCurrency || e.currency}` : ''],
        ['acc', e.acc], ['class', e.class], ['src', e.src], ['id', e.id]]), ...extra(e)].filter((x, i) => i !== 3 || x !== ''));
    case 'balance':
      return j(['balance', e.date, ...kvs([['account', e.account]]), amt(e.amount, e.currency, false), ...kvs([['src', e.src], ['id', e.id]]), ...extra(e)]);
    case 'rate':
      return j(['rate', e.date, `${e.base}/${e.quote}=${e.rate}`, ...kvs([['src', e.src], ['id', e.id]]), ...extra(e)]);
    case 'budget': {
      const cur = e.currency || 'USD';
      return j(['budget', e.month, ...kvs([['cat', e.cat], ['limit', `${fromMinor(e.limit, cur)} ${cur}`], ['src', e.src]]), ...extra(e)]);
    }
    case 'rule':
      return j(['rule', ...kvs([['match', e.match], ['category', e.category], ['acc', e.acc], ['src', e.src]]), ...extra(e)]);
    case 'del':
      return j(['del', ...kvs([['id', e.id], ['src', e.src]])]);
    case 'fix': {
      const f = e.fields || {};
      const out = [`id=${e.id}`];
      const done = new Set(['id']);
      const emit = (k) => {
        if (done.has(k)) return;
        done.add(k);
        const v = f[k];
        if (v === undefined || v === null || v === '') return;
        if (k === 'amount' || k === 'to_amount') out.push(`${k}=${amt(v.minor, v.currency, true)}`);
        else if (k === 'date') out.push(`date=${f.time ? f.date + ' ' + f.time : f.date}`);
        else if (k === 'price' || k === 'fee') out.push(`${k}=${dc(v)}`);
        else out.push(`${k}=${clean(v)}`);
      };
      for (const k of FIX_ORDER) emit(k);
      if (f.date) done.add('time');
      for (const k in f) emit(k);
      if (e.src) out.push(`src=${clean(e.src)}`);
      return j(['fix', ...out]);
    }
    case 'summary':
      return j(['summary', e.month, ...kvs(Object.entries(e.fields || {}))]);
    case 'profile': case 'account': case 'category': case 'goal':
      return j([e.type, ...kvs(Object.entries(e.fields || {})), ...kvs([['src', e.src]])]);
    case 'unknown':
      return e.raw || '';
  }
  throw new Error('formatLine: unknown event type ' + e.type);
}

/** newId(usedIds?) -> 6 chars [a-z0-9], not in usedIds. */
export function newId(usedIds) {
  const A = 'abcdefghijklmnopqrstuvwxyz0123456789';
  const c = typeof globalThis !== 'undefined' ? globalThis.crypto : undefined;
  for (let tries = 0; tries < 1000; tries++) {
    let id = '';
    if (c && c.getRandomValues) {
      const b = new Uint8Array(6);
      c.getRandomValues(b);
      for (let i = 0; i < 6; i++) id += A[b[i] % 36];
    } else for (let i = 0; i < 6; i++) id += A[Math.floor(Math.random() * 36)];
    if (!usedIds || !(usedIds.has ? usedIds.has(id) : usedIds.includes(id))) return id;
  }
  throw new Error('could not find a free id');
}

