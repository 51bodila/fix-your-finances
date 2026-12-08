import { mccConcept } from './mcc.js';

export const ISO_NUMERIC = Object.freeze({
  8: 'ALL', 12: 'DZD', 32: 'ARS', 36: 'AUD', 48: 'BHD', 50: 'BDT', 51: 'AMD',
  76: 'BRL', 124: 'CAD', 144: 'LKR', 152: 'CLP', 156: 'CNY',
  170: 'COP', 191: 'HRK', 203: 'CZK', 208: 'DKK', 344: 'HKD', 348: 'HUF',
  352: 'ISK', 356: 'INR', 360: 'IDR', 376: 'ILS', 392: 'JPY', 398: 'KZT',
  400: 'JOD', 404: 'KES', 410: 'KRW', 414: 'KWD', 417: 'KGS', 434: 'LYD',
  458: 'MYR', 484: 'MXN', 498: 'MDL', 504: 'MAD', 512: 'OMR', 554: 'NZD',
  578: 'NOK', 586: 'PKR', 604: 'PEN', 608: 'PHP', 634: 'QAR', 682: 'SAR',
  702: 'SGD', 704: 'VND', 710: 'ZAR', 752: 'SEK', 756: 'CHF', 764: 'THB',
  784: 'AED', 788: 'TND', 795: 'TMT', 800: 'UGX', 818: 'EGP', 826: 'GBP',
  840: 'USD', 860: 'UZS', 901: 'TWD', 933: 'BYN', 941: 'RSD', 943: 'MZN',
  944: 'AZN', 946: 'RON', 949: 'TRY', 950: 'XAF', 951: 'XCD', 952: 'XOF',
  953: 'XPF', 967: 'ZMW', 972: 'TJS', 975: 'BGN', 977: 'BAM', 978: 'EUR',
  980: 'UAH', 981: 'GEL', 985: 'PLN',
});

const WINDOW = 31 * 86400;
const DEFAULT_TZ = 'Europe/Kyiv';
const cardTypes = new Set(['black', 'white', 'platinum', 'iron', 'fop', 'yellow', 'eAid']);
const locks = new Map();
const scales = new Map();

// Positive operations add their '+' at the call site. Transfers and balances do not.
export function toBookAmount(minor, iso) {
  if (!Number.isSafeInteger(minor)) throw new TypeError('Expected integer minor units');
  if (!scales.has(iso)) {
    const format = new Intl.NumberFormat('en', { style: 'currency', currency: iso });
    scales.set(iso, format.resolvedOptions().maximumFractionDigits);
  }
  const scale = scales.get(iso);
  const digits = String(Math.abs(minor)).padStart(scale + 1, '0');
  const decimal = scale ? digits.slice(0, -scale) + '.' + digits.slice(-scale) : digits;
  return (minor < 0 ? '-' : '') + decimal + ' ' + iso;
}

function clock(now) {
  const value = typeof now === 'function' ? now() : now;
  if (value == null) return Date.now();
  if (value instanceof Date) return value.getTime();
  return value < 1e11 ? value * 1000 : value; // Unix seconds or epoch milliseconds
}

async function tokenKey(token) {
  if (typeof token !== 'string' || !token.trim()) throw new TypeError('Missing monobank token');
  const hash = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  return 'monobank:' + Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, '0')).join('');
}

async function locked(key, action) {
  if (globalThis.navigator?.locks) return navigator.locks.request(key, action);
  const previous = locks.get(key) ?? Promise.resolve();
  const current = previous.catch(() => {}).then(action);
  locks.set(key, current);
  try { return await current; }
  finally { if (locks.get(key) === current) locks.delete(key); }
}

async function request(token, path, { fetch = globalThis.fetch, storage, now }) {
  const key = await tokenKey(token) + ':rate';
  return locked(key, async () => {
    const start = clock(now);
    const remaining = Number(await storage.get(key)) - start;
    if (remaining > 0) return { wait: Math.ceil(remaining / 1000) };
    await storage.set(key, start + 60000);
    const response = await fetch('https://api.monobank.ua/personal/' + path, {
      method: 'GET', headers: { 'X-Token': token }, cache: 'no-store', redirect: 'error',
    });
    if (response.status === 429) {
      const after = response.headers?.get?.('Retry-After');
      const received = clock(now);
      const delay = /^\d+$/.test(after) ? Number(after) : (Date.parse(after) - received) / 1000;
      const wait = Math.max(60, Math.ceil(delay) || 0);
      await storage.set(key, received + wait * 1000);
      return { wait };
    }
    if (!response.ok) throw new Error('monobank HTTP ' + response.status);
    return response.json();
  });
}

export async function clientInfo(token, options) {
  const info = await request(token, 'client-info', options);
  if (info.wait) return info;
  return { accounts: info.accounts.map(({ id, type, currencyCode, balance }) => ({
    id, type: cardTypes.has(type) ? type : 'card', currencyCode, balance,
  })) };
}

function description(text) {
  return String(text ?? '').replace(/\s+/gu, ' ').replace(/\|/g, '/')
    .replace(/\b[A-Z]{2}\d{2}(?:[ -]?[A-Z0-9]){10,30}\b/g, '[account]')
    .replace(/\b(?:\d[ -]?){4,8}(?:[*xX•][ -]?){2,12}\d{2,4}\b/g, '[card]')
    .replace(/\b(?:\d[ -]?){12,18}\d\b/g, '[card]').trim() || 'Bank transaction';
}

export async function statement(token, accountId, from, to, options) {
  if (![from, to].every(Number.isSafeInteger) || from < 0 || from > to || to - from > WINDOW + 3600) {
    throw new RangeError('Invalid monobank statement interval');
  }
  const items = await request(token, 'statement/' + encodeURIComponent(accountId) + '/' + from + '/' + to, options);
  if (items.wait) return items;
  return items.map(({ id, time, description: desc, mcc, originalMcc, amount, operationAmount, currencyCode, balance, hold }) =>
    ({ id, time, description: description(desc), mcc, originalMcc, amount, operationAmount, currencyCode, balance, hold }));
}

function currencyOf(account) {
  const code = ISO_NUMERIC[Number(account.currencyCode)];
  if (!code) throw new RangeError('Unsupported monobank currency code ' + Number(account.currencyCode));
  return code;
}

function bookId(account) {
  const type = cardTypes.has(account.type) && account.type !== 'black' ? account.type.toLowerCase() + '-' : '';
  return 'mono-' + type + currencyOf(account).toLowerCase();
}

export function linkAccounts(info, bookState, previous = {}) {
  const book = bookState.accounts ?? {};
  const accounts = info.accounts.slice().sort((a, b) => bookId(a).localeCompare(bookId(b)) || a.id.localeCompare(b.id));
  const available = Object.values(book).filter(a => a.bank?.toLowerCase() === 'monobank' && !a.closed);
  const assigned = new Map();
  const active = new Set(accounts.map(account => account.id));
  const used = new Set(Object.entries(previous).filter(([id]) => !active.has(id)).map(([, id]) => id));
  function assign(account, id) {
    assigned.set(account.id, id);
    used.add(id);
  }
  // Reserve established and exact links before matching arbitrary same-currency cards.
  for (const account of accounts) {
    const id = Object.hasOwn(previous, account.id) && previous[account.id];
    if (id && (!book[id] || available.some(a => a.id === id && a.currency === currencyOf(account)))) assign(account, id);
  }
  for (const account of accounts) {
    const id = bookId(account);
    if (!assigned.has(account.id) && !used.has(id) && available.some(a => a.id === id && a.currency === currencyOf(account))) {
      assign(account, id);
    }
  }
  const lines = [];
  for (const account of accounts) {
    const currency = currencyOf(account);
    if (!assigned.has(account.id)) {
      const match = available.find(a => !used.has(a.id) && a.currency === currency);
      const base = bookId(account);
      let id = base;
      for (let n = 2; used.has(id) || Object.hasOwn(book, id); n++) id = base + '-' + n;
      assign(account, match?.id ?? id);
    }
    const id = assigned.get(account.id);
    if (!book[id]) lines.push(['account', 'id=' + id, 'name=monobank ' + currency + ' card',
      'type=card', 'currency=' + currency, 'bank=monobank'].join(' | '));
  }
  return { lines, map: Object.fromEntries(assigned) };
}

function localClock(tz) {
  const format = new Intl.DateTimeFormat('en-GB', { timeZone: tz, year: 'numeric', month: '2-digit',
    day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  return seconds => {
    const p = Object.fromEntries(format.formatToParts(seconds * 1000).map(({ type, value }) => [type, value]));
    return p.year + '-' + p.month + '-' + p.day + ' ' + p.hour + ':' + p.minute;
  };
}

function nextId(used) {
  const alphabet = 'abcdefghijklmnopqrstuvwxyz0123456789';
  for (;;) {
    const bytes = new Uint8Array(6);
    if (globalThis.crypto?.getRandomValues) crypto.getRandomValues(bytes);
    else for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
    const id = Array.from(bytes, b => alphabet[b % alphabet.length]).join('');
    if (!used.has(id)) { used.add(id); return id; }
  }
}

function categoryFor(desc, item, accountId, categories, rules) {
  const lower = desc.toLowerCase();
  let longest = 0;
  let selected;
  for (const rule of rules) {
    const phrase = rule.match?.trim().toLowerCase();
    if (phrase && phrase.length >= longest && (!rule.acc || rule.acc === accountId) && lower.includes(phrase)) {
      selected = rule.category ?? rule.cat;
      longest = phrase.length;
    }
  }
  if (selected) return selected;
  const concept = mccConcept(item.mcc) ?? mccConcept(item.originalMcc);
  if (!concept) return;
  const terms = [concept.key, concept.label.toLowerCase(), ...concept.aliases];
  const type = item.amount > 0 ? 'income' : 'expense';
  const choices = Object.values(categories).filter(c => !c.type || c.type === type);
  for (const partial of [false, true]) {
    for (const term of terms) {
      const match = choices.find(c => [c.id, c.name].some(value => {
        const name = value?.trim().toLowerCase();
        return name && (partial ? name.includes(term) || (name.length >= 3 && term.includes(name)) : name === term);
      }));
      if (match) return match.id;
    }
  }
}

// Pass accounts (or cashAccountId) to resolve ATM withdrawals, and ids to avoid book ID collisions.
function transactions(items, { accountId, currency, categories = {}, rules = [], knownBankIds = [],
  tz = DEFAULT_TZ, accounts = {}, cashAccountId, ids = [] }) {
  const used = new Set(ids);
  const known = new Set(knownBankIds);
  const localTime = localClock(tz);
  const cash = cashAccountId ?? Object.values(accounts).find(a =>
    a.type === 'cash' && !a.closed && a.currency === currency)?.id;
  const unique = new Map();
  for (const item of items) {
    if (!item.id || known.has(item.id)) continue;
    if (!/^[\w-]+$/.test(item.id)) throw new Error('Invalid monobank transaction ID');
    const previous = unique.get(item.id);
    if (!previous || item.time > previous.time || (item.time === previous.time && previous.hold && !item.hold)) {
      unique.set(item.id, item);
    }
  }
  const lines = [];
  for (const item of unique.values()) {
    const time = localTime(item.time);
    const amount = toBookAmount(item.amount, currency);
    const id = nextId(used);
    const tail = ['bank_id=' + item.id, 'src=bank', 'id=' + id];
    let fields;
    if (cash && item.amount < 0 && (Number(item.mcc) === 6011 || Number(item.originalMcc) === 6011)) {
      fields = ['transfer', time, amount.slice(1), 'from=' + accountId, 'to=' + cash];
    } else {
      const desc = description(item.description);
      const cat = categoryFor(desc, item, accountId, categories, rules);
      fields = ['op', time, (item.amount > 0 ? '+' : '') + amount, desc];
      if (cat) fields.push('cat=' + cat);
      fields.push('acc=' + accountId);
    }
    lines.push({ id, bankId: item.id, line: [...fields, ...tail].join(' | ') });
  }
  return lines;
}

export function toLines(items, options) {
  return transactions(items, options).map(entry => entry.line);
}

function bankIds(state) {
  // FORMAT v1 preserves bank_id on transfers as an extension field.
  return new Set([...(state.ops ?? []), ...(state.transfers ?? [])]
    .map(event => event.bank_id ?? event.extra?.bank_id).filter(Boolean));
}

function initialFrom(saved, id, until) {
  return Object.hasOwn(saved.since, id) ? saved.since[id] : Math.max(0, until - WINDOW);
}

function finish(job, saved, state, tz) {
  const { lines, map } = linkAccounts(job.info, state, saved.map);
  const known = bankIds(state);
  const used = new Set(state.ids);
  const pending = [];
  // Retain a delivered transaction until the book acknowledges its ID. A closed
  // tab between returning a batch and appending it must not lose that batch.
  for (const entry of saved.pending ?? []) {
    if (!used.has(entry.id) && !known.has(entry.bankId)) {
      lines.push(entry.line);
      pending.push(entry);
      used.add(entry.id);
      known.add(entry.bankId);
    }
  }
  const date = localClock(tz)(job.until).slice(0, 10);
  for (const [index, account] of job.info.accounts.entries()) {
    const accountId = map[account.id];
    const currency = currencyOf(account);
    const ops = transactions(job.items[index], { ...state, accountId, currency, knownBankIds: known, ids: used, tz });
    for (const entry of ops) {
      pending.push(entry);
      known.add(entry.bankId);
      used.add(entry.id);
      lines.push(entry.line);
    }
    if (saved.balanceDays[accountId] !== date && !state.balances?.some(b => b.account === accountId && b.date === date)) {
      lines.push(['balance', date, 'account=' + accountId, toBookAmount(account.balance, currency), 'src=bank'].join(' | '));
    }
    saved.balanceDays[accountId] = date;
    saved.since[account.id] = job.until;
  }
  saved.pending = pending;
  saved.map = { ...saved.map, ...map };
  saved.job = null;
  return lines;
}

// nextSince is the last fully fetched Unix second, keyed by monobank account ID.
// On wait, call sync again after wait seconds, supplying the current book state.
// The job freezes its upper bound so a delayed retry cannot move a page boundary.
export async function sync({ token, bookState, storage, now, fetch, tz = bookState.profile?.tz ?? DEFAULT_TZ }) {
  const key = await tokenKey(token) + ':sync';
  return locked(key, async () => {
    const data = await storage.get(key);
    const saved = data ? JSON.parse(data) : { since: {}, map: {}, balanceDays: {} };
    const options = { fetch, storage, now };
    const waiting = wait => ({ lines: [], nextSince: { ...saved.since }, wait });
    if (!saved.job) {
      const until = Math.floor(clock(now) / 1000);
      const info = await clientInfo(token, options);
      if (info.wait) return waiting(info.wait);
      saved.job = { info, until, index: 0, items: info.accounts.map(() => []) };
      await storage.set(key, JSON.stringify(saved));
    }
    const job = saved.job;
    while (job.index < job.info.accounts.length) {
      const index = job.index;
      const account = job.info.accounts[index];
      const from = job.from ?? initialFrom(saved, account.id, job.until);
      if (from > job.until) throw new RangeError('Clock is behind the last monobank sync');
      const end = Math.min(from + WINDOW, job.until);
      const to = job.pageTo ?? end;
      const page = await statement(token, account.id, from, to, options);
      if (page.wait) return waiting(page.wait);
      if (page.length > 500 || page.some(item => !Number.isSafeInteger(item.time) || item.time < from || item.time > to)) {
        throw new Error('Invalid monobank statement page');
      }
      if (page.length === 500) {
        const earliest = Math.min(...page.map(item => item.time));
        if (earliest === job.pageTo) throw new Error('Cannot page past 500 monobank items in the same second');
        job.pageTo = earliest;
      } else {
        delete job.pageTo;
        if (end < job.until) job.from = end + 1;
        else { delete job.from; job.index++; }
      }
      // The inclusive page boundary can repeat an item or its authorization.
      // Keep versions until all pages are available for settlement selection.
      job.items[index].push(...page);
      await storage.set(key, JSON.stringify(saved));
    }
    const lines = finish(job, saved, bookState, tz);
    await storage.set(key, JSON.stringify(saved));
    return { lines, nextSince: { ...saved.since } };
  });
}
