import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { foldLine, makeMonthlyReminder } from '../../app/lib/ics.js';
import { downloadBackup, readBackupFile } from '../../app/lib/backup.js';
import { forClaude } from '../../app/lib/claude-export.js';
import { getInstallState, INSTALL_COPY } from '../../app/lib/install.js';
import { createStore } from '../../app/lib/store.js';

test('calendar repeats in local time, rolls into next year, and alarms at the start', () => {
  const now = new Date(2026, 11, 1, 9);
  const calendar = makeMonthlyReminder({}, now);
  assert.ok(calendar.endsWith('END:VCALENDAR\r\n'));
  assert.doesNotMatch(calendar.replaceAll('\r\n', ''), /[\r\n]/);
  for (const line of ['BEGIN:VCALENDAR', 'VERSION:2.0', 'BEGIN:VEVENT', 'DTSTART:20270101T090000',
    'RRULE:FREQ=MONTHLY;BYMONTHDAY=1', 'SUMMARY:Close my month',
    'DESCRIPTION:Open Claude and type: close my month', 'BEGIN:VALARM', 'TRIGGER:PT0S', 'END:VALARM']) {
    assert.ok(calendar.split('\r\n').includes(line), line);
  }
  assert.match(calendar, /DTSTAMP:\d{8}T\d{6}Z\r\n/);
  assert.match(calendar, /UID:.+\r\n/);
  assert.match(makeMonthlyReminder({}, new Date(2026, 11, 1, 8)), /DTSTART:20261201T090000/);
  assert.match(makeMonthlyReminder({ day: 31 }, new Date(2026, 3, 10)), /DTSTART:20260531T090000/);
  assert.throws(() => makeMonthlyReminder({ day: 32 }), RangeError);
});

test('calendar folding counts UTF-8 bytes including each continuation space', () => {
  const line = 'DESCRIPTION:' + 'a'.repeat(62) + '💸ї'.repeat(80);
  const physical = foldLine(line).split('\r\n');
  assert.ok(physical.length > 2);
  assert.ok(physical.every(part => Buffer.byteLength(part) <= 75));
  assert.ok(physical.slice(1).every(part => part.startsWith(' ')));
  assert.equal(physical.join('\r\n').replaceAll('\r\n ', ''), line);
  assert.equal(foldLine('a'.repeat(75)), 'a'.repeat(75));
});

test('backup preserves the original book and requires a recognizable event', async () => {
  const text = '# My Finances\r\nfuture | x=y\r\nprofile | currency=UAH\r\n';
  assert.equal(await readBackupFile(new Blob([text])), text);
  for (const bad of ['', '# FORMAT v1', 'not an op | hello', 'unknown | id=abc', 'op | nonsense']) {
    await assert.rejects(readBackupFile(new Blob([bad])), /FORMAT v1/);
  }
});

test('backup download carries the local date, original bytes and text MIME type', async t => {
  const link = { remove() {}, click() { this.clicked = true; } };
  let downloaded;
  t.mock.method(URL, 'createObjectURL', blob => { downloaded = blob; return 'blob:backup'; });
  t.mock.method(globalThis, 'setTimeout', () => 0);
  const prior = Object.getOwnPropertyDescriptor(globalThis, 'document');
  t.after(() => prior ? Object.defineProperty(globalThis, 'document', prior) : delete globalThis.document);
  globalThis.document = { createElement: () => link, body: { append() {} } };
  const date = new Date();
  const ymd = [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map(part => String(part).padStart(2, '0')).join('-');
  downloadBackup('op | original\n');
  assert.equal(link.download, `My Finances backup ${ymd}.txt`);
  assert.ok(link.clicked);
  assert.equal(await downloaded.text(), 'op | original\n');
  assert.match(downloaded.type, /^text\/plain/);
});

const summary = {
  month: '2026-12', currency: 'USD', income: 120000, spent: 30000, net: 90000, left: 15000,
  taxReserve: 6000, savingsRate: 0.75,
  byCategory: [{ name: 'Rent', type: 'expense', amount: 30000, limit: 45000 }],
  goals: [{ name: 'Trip', currency: 'JPY', saved: 1500, target: 2000, pct: 0.75 }],
  trading: { net: -499 },
};

test('export gives totals, limits and progress without transmitting private fields or reused labels', () => {
  const privateData = ['Private Checking', 'zx9w8y', '4111 1111 1111 1111', 'special memo'];
  const [name, id, card, note] = privateData;
  const text = forClaude({
    ...summary, accounts: [{ name, id, card }], recent: [{ desc: card, acc: id, note }],
    goals: [...summary.goals, ...privateData.map(value => ({
      name: 'Save for ' + value, saved: 0, target: 100, currency: 'USD', pct: 0,
    }))],
  }, { month: summary.month });
  for (const secret of privateData) assert.equal(text.includes(secret), false);
  for (const part of ['Income: 1,200.00 USD', 'Spent: 300.00 USD', 'Net: 900.00 USD', 'Savings rate: 75%',
    'Tax set-aside: 60.00 USD', 'Rent: 300.00 USD (limit 450.00 USD)', 'Trip: 1,500 JPY of 2,000 JPY (75%)',
    'Trading result after fees: -4.99 USD']) assert.ok(text.includes(part), part);
  assert.ok(text.endsWith('These are my totals from my fix-your-finances app for 2026-12. Follow https://ai-bookkeeping.fullist.dev/rules.md and help me close the month.'));
});

test('export formats whole KRW and eight crypto decimals, and handles an empty month', () => {
  for (const [currency, expected] of [['KRW', '123 KRW'], ['USDT', '0.00000123 USDT'], ['BTC', '0.00000123 BTC']]) {
    const text = forClaude({ ...summary, currency, income: 123, trading: null, savingsRate: null });
    assert.ok(text.includes('Income: ' + expected));
    assert.match(text, /Savings rate: Unavailable/);
    assert.doesNotMatch(text, /Trading result/);
  }
});

const ios = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 ';
const safari = ios + 'Version/17.0 Mobile/15E148 Safari/604.1';
test('install state distinguishes iOS browsers, installed iPadOS, Android and desktop', () => {
  for (const [ua, nav, platform] of [
    [safari, {}, 'ios-safari'], [ios + 'CriOS/125 Mobile Safari/604.1', {}, 'ios-other'],
    [ios + 'FxiOS/125 Mobile Safari/605.1', {}, 'ios-other'], [ios + 'Mobile', {}, 'ios-other'],
    [safari, { standalone: true }, 'ios-standalone'],
    ['Mozilla/5.0 (Macintosh) Version/17.0 Safari/604.1', { maxTouchPoints: 5 }, 'ios-safari'],
    ['Mozilla/5.0 (Linux; Android 15) Chrome/133.0', {}, 'android'],
    ['Mozilla/5.0 (Windows NT 10.0) Chrome/133.0 Safari/537.36 Edg/133.0', {}, 'desktop-chromium'],
    ['Mozilla/5.0 (X11; Linux x86_64) Firefox/132.0', {}, 'other'],
  ]) {
    assert.deepEqual(getInstallState(ua, nav), { platform, installed: Boolean(nav.standalone), canPrompt: false });
  }
  assert.equal(INSTALL_COPY['ios-safari'], 'Tap Share, then Add to Home Screen.');
  assert.equal(INSTALL_COPY.installFirst, 'Install first, then connect Google Drive.');
});

test('install prompt is captured and can be used once', async t => {
  const events = new EventTarget();
  const prior = Object.getOwnPropertyDescriptor(globalThis, 'addEventListener');
  t.after(() => prior ? Object.defineProperty(globalThis, 'addEventListener', prior) : delete globalThis.addEventListener);
  globalThis.addEventListener = events.addEventListener.bind(events);
  const install = await import('../../app/lib/install.js?capture-test');
  const event = new Event('beforeinstallprompt', { cancelable: true });
  event.prompt = t.mock.fn();
  event.userChoice = Promise.resolve({ outcome: 'accepted' });
  events.dispatchEvent(event);
  assert.ok(event.defaultPrevented);
  assert.ok(install.getInstallState('Android').canPrompt);
  assert.equal(await install.promptInstall(), 'accepted');
  assert.equal(await install.promptInstall(), null);
  assert.equal(event.prompt.mock.callCount(), 1);
  events.dispatchEvent(new Event('appinstalled'));
  assert.ok(install.getInstallState('Android').installed);
});

class FakeStorage {
  data = new Map();
  get length() { return this.data.size; }
  key(index) { return [...this.data.keys()][index]; }
  getItem(key) { return this.data.get(key) ?? null; }
  setItem(key, value) { this.data.set(key, String(value)); }
  removeItem(key) { this.data.delete(key); }
}

test('root worker tolerates missing assets, serves offline launches and passes through external APIs', async () => {
  const origin = 'https://finance.example';
  const active = 'fyf-__VERSION__';
  const entries = new Map(), deleted = [], listeners = new Map();
  const path = key => new URL(key.url ?? key, origin).pathname;
  const cache = {
    async add(key) {
      if (path(key) === '/app/ui/home.js') throw new Error('missing');
      entries.set(path(key), path(key));
    },
    async put(key, value) { entries.set(path(key), value); },
  };
  let skips = 0, claimed = false, calls = 0, online = true;
  const self = {
    location: { origin }, addEventListener: (type, cb) => listeners.set(type, cb),
    clients: { claim() { claimed = true; } }, skipWaiting() { skips++; },
  };
  const script = await readFile(new URL('../../app/sw.js', import.meta.url), 'utf8');
  vm.runInNewContext(script.replace('/*__PRECACHE_EXTRA__*/', '"/app/ui/fonts/test.woff2"'), {
    self, URL, Response, Request: class extends Request {
      constructor(url, options) { super(new URL(url, origin), options); }
    },
    caches: {
      async open(name) { assert.equal(name, active); return cache; },
      async match(key, options) { assert.equal(options.cacheName, active); return entries.get(path(key)); },
      async keys() { return [active, 'fyf-old', 'another-app']; },
      async delete(key) { deleted.push(key); },
    },
    async fetch() {
      calls++;
      if (!online) throw new TypeError('offline');
      return { status: 200, ok: true, type: 'basic', clone: () => 'fresh shell' };
    },
  });
  function dispatch(type, data = {}) {
    let result;
    const accept = task => { result = task; };
    listeners.get(type)({ ...data, waitUntil: accept, respondWith: accept });
    return result;
  }
  const request = (url, mode = 'cors', method = 'GET') => dispatch('fetch', {
    request: { url: new URL(url, origin).href, mode, method, headers: new Headers() },
  });
  await dispatch('install');
  assert.ok(entries.has('/app/ui/fonts/test.woff2'));
  assert.ok(entries.has('/engine/tax/bg.js'));
  assert.ok(entries.has('/app/lib/store.js'));
  assert.equal(entries.has('/app/ui/home.js'), false);
  await dispatch('activate');
  assert.deepEqual(deleted, ['fyf-old']);
  assert.ok(claimed);
  // install takes over at once (code is network-first, so old and new files never mix)
  assert.equal(skips, 1);
  await dispatch('message', { data: 'other' });
  assert.equal(skips, 1);
  await dispatch('message', { data: 'skip-waiting' });
  assert.equal(skips, 2);
  // code is network-first when online (one consistent version), the cached copy only when offline
  assert.equal((await request('/app/lib/store.js')).status, 200);
  assert.equal(request('https://api.monobank.ua/statement.txt'), undefined);
  assert.equal(request('https://docs.googleapis.com/document', 'navigate'), undefined);
  assert.equal(request('/app/lib/store.js', 'cors', 'POST'), undefined);
  assert.equal(calls, 1);
  assert.equal((await request('/?source=pwa', 'navigate')).status, 200);
  online = false;
  assert.equal(await request('/?source=pwa#/settings', 'navigate'), 'fresh shell');
  assert.equal(await request('/engine/tax/bg.js'), '/engine/tax/bg.js');
  assert.equal(calls, 4);
});

test('offline writes survive reload, rejection and concurrent flushes in order', async () => {
  const env = { localStorage: new FakeStorage(), navigator: { onLine: false } };
  const first = createStore(env).outbox;
  await Promise.all([first.add(['a', 'b']), first.add('c')]);
  assert.equal(await first.flush(assert.fail), 0);
  const next = createStore(env).outbox;
  env.navigator.onLine = true;
  await assert.rejects(next.flush(async lines => {
    assert.deepEqual(lines, ['a', 'b', 'c']);
    await first.add('d');
    throw new Error('Drive unavailable');
  }), /Drive unavailable/);
  assert.deepEqual(await next.list(), ['a', 'b', 'c', 'd']);
  const batches = [];
  const writer = async lines => {
    batches.push([...lines]);
    if (batches.length === 1) await first.add('e');
  };
  const counts = await Promise.all([first.flush(writer), next.flush(writer)]);
  assert.deepEqual(counts, [5, 0]);
  assert.deepEqual(batches, [['a', 'b', 'c', 'd'], ['e']]);
  assert.deepEqual(await next.list(), []);
});

test('prefix clearing, settings, Blob, book, persistence, online subscription and scoped wipe', async () => {
  const env = Object.assign(new EventTarget(), {
    localStorage: new FakeStorage(), navigator: { storage: { persist: async () => true } },
  });
  env.localStorage.setItem('another-app', 'keep');
  const store = createStore(env);
  const cache = { text: 'book text', modifiedTime: '2026-12-01T10:00:00Z' };
  await store.bookCache.set(cache);
  await store.settings.set('theme', 'green');
  assert.equal(await store.settings.get('theme'), 'green');
  await store.settings.remove('theme');
  assert.equal(await store.settings.get('theme'), null);
  await store.settings.set('profilePhoto', new Blob([Uint8Array.of(0, 128, 255)], { type: 'image/png' }));
  const photo = await createStore(env).settings.get('profilePhoto');
  assert.equal(photo.type, 'image/png');
  assert.deepEqual(new Uint8Array(await photo.arrayBuffer()), Uint8Array.of(0, 128, 255));
  assert.deepEqual(await store.bookCache.get(), cache);
  await store.outbox.add(['x', 'y', 'z']);
  await store.outbox.clear(2);
  assert.deepEqual(await store.outbox.list(), ['z']);
  assert.ok(await store.requestPersistence());
  let calls = 0;
  const off = store.onOnline(() => calls++);
  env.dispatchEvent(new Event('online'));
  off();
  env.dispatchEvent(new Event('online'));
  assert.equal(calls, 1);
  await store.wipeAll();
  assert.deepEqual(await store.outbox.list(), []);
  assert.equal(await store.bookCache.get(), null);
  assert.equal(await store.settings.get('profilePhoto'), null);
  assert.equal(env.localStorage.getItem('another-app'), 'keep');
});
