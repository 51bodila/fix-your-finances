import test from 'node:test';
import assert from 'node:assert/strict';
import { clientInfo, statement, linkAccounts, toLines, sync, toBookAmount, ISO_NUMERIC } from '../../app/lib/monobank.js';
import { mccConcept } from '../../app/lib/mcc.js';
import { parse } from '../parse.js';
import { replay } from '../replay.js';

const DAY = 86400;
const WINDOW = 31 * DAY;
const START = Date.parse('2026-10-12T23:30:00Z') / 1000;
const TOKEN = 'fake-token-never-send';
const pan = '444444******1234';
const iban = 'UA123456789012345678901234567';
const card = { id: 'opaque-card', type: 'black', currencyCode: 980, balance: 12345, maskedPan: [pan], iban };
const item = (id, fields = {}) => ({ id, time: START, description: 'Corner shop', amount: -12345,
  operationAmount: -300, currencyCode: 978, mcc: 5411, balance: 12345, hold: false, ...fields });
const options = { accountId: 'mono-uah', currency: 'UAH' };
const reply = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), { status, headers });

function fixture(serve, start = START) {
  const calls = [];
  const disk = new Map();
  const storage = { get: async key => disk.get(key), set: async (key, value) => disk.set(key, value) };
  let time = start;
  const fetch = async (url, opts) => {
    const request = new URL(url);
    assert.equal(request.origin, 'https://api.monobank.ua');
    assert.equal(opts.method, 'GET');
    assert.equal(opts.headers['X-Token'], TOKEN);
    const [, , endpoint, account, from, to] = request.pathname.split('/');
    const call = { endpoint, account: decodeURIComponent(account ?? ''), from: Number(from), to: Number(to), time };
    calls.push(call);
    return serve(call);
  };
  const api = { fetch, storage, now: () => time };
  async function run(bookState = replay([])) {
    for (let attempt = 0; attempt < 30; attempt++) {
      const result = await sync({ ...api, token: TOKEN, bookState });
      if (!result.wait) return result;
      assert.deepEqual(result.lines, []);
      time += result.wait;
    }
    assert.fail('Sync did not finish in 30 rate-limit intervals');
  }
  return { api, calls, disk, run, advance: seconds => { time += seconds; } };
}

function checkPrivate(value) {
  const text = JSON.stringify(value);
  for (const secret of [pan, iban, TOKEN, 'maskedPan', '"iban"']) assert.ok(!text.includes(secret), 'private data leaked');
}

function events(lines) {
  const result = parse(lines.join('\n') + '\n');
  assert.deepEqual(result.filter(e => e.type === 'unknown'), []);
  return result;
}

test('one persisted rate limit covers concurrent calls, both endpoints and independent tokens', async () => {
  const f = fixture(call => reply(call.endpoint === 'client-info' ? { accounts: [card] } : []));
  const results = await Promise.all([clientInfo(TOKEN, f.api), clientInfo(TOKEN, f.api)]);
  assert.equal(f.calls.length, 1);
  checkPrivate(results);
  assert.deepEqual(results.find(r => r.wait), { wait: 60 });
  f.advance(59.1);
  assert.deepEqual(await statement(TOKEN, 'a/b', START, START, f.api), { wait: 1 });
  f.advance(0.9);
  assert.deepEqual(await statement(TOKEN, 'a/b', START, START, f.api), []);
  assert.equal(f.calls[1].account, 'a/b');
  const token2 = { ...f.api, fetch: async (_url, req) => {
    assert.equal(req.headers['X-Token'], 'another-fake');
    return reply({ accounts: [] });
  } };
  assert.deepEqual(await clientInfo('another-fake', token2), { accounts: [] });
  checkPrivate([...f.disk]);
});

test('429 persists Retry-After and reserves the normal interval when the header is absent', async () => {
  for (const [headers, expected] of [[{ 'Retry-After': '95' }, 95],
    [{ 'Retry-After': new Date((START + 120) * 1000).toUTCString() }, 120], [{}, 60]]) {
    const f = fixture(() => reply({}, 429, headers));
    assert.deepEqual(await clientInfo(TOKEN, f.api), { wait: expected });
    f.advance(expected - 1);
    assert.deepEqual(await statement(TOKEN, 'a', START, START, f.api), { wait: 1 });
    assert.equal(f.calls.length, 1);
  }
});

test('ISO currency mapping and exact signed minor-unit amounts', () => {
  assert.deepEqual([980, 840, 978].map(code => ISO_NUMERIC[code]), ['UAH', 'USD', 'EUR']);
  assert.equal(toBookAmount(-12345, 'UAH'), '-123.45 UAH');
  assert.equal(toBookAmount(-1, 'USD'), '-0.01 USD');
  assert.equal(toBookAmount(0, 'EUR'), '0.00 EUR');
  assert.equal(toBookAmount(123, 'JPY'), '123 JPY');
  assert.equal(toBookAmount(1, 'KWD'), '0.001 KWD');
  assert.equal(toBookAmount(Number.MAX_SAFE_INTEGER, 'UAH'), '90071992547409.91 UAH');
});

test('links same-currency cards one-to-one, preserving existing accounts and private fields', () => {
  const accounts = [card, { ...card, id: 'w', type: 'white' }, { ...card, id: 'usd', currencyCode: 840 }];
  const state = replay(parse('account | id=my-card | bank=monobank | currency=UAH | type=card'));
  const result = linkAccounts({ accounts }, state);
  assert.deepEqual(result.map, { 'opaque-card': 'my-card', w: 'mono-white-uah', usd: 'mono-usd' });
  checkPrivate(result);
  assert.equal(events(result.lines).length, 2);
  assert.ok(result.lines.includes('account | id=mono-usd | name=monobank USD card | type=card | currency=USD | bank=monobank'));
  const linked = replay([...parse('account | id=my-card | bank=monobank | currency=UAH | type=card'), ...events(result.lines)]);
  assert.deepEqual(linkAccounts({ accounts: accounts.reverse() }, linked), { lines: [], map: result.map });
});

test('rules use longest matching phrase, account scope, and latest tie before MCC', () => {
  const rules = [{ match: 'shop', category: 'short' }, { match: 'CORNER SHOP', category: 'old' },
    { match: 'corner shop', category: 'chosen' }, { match: 'Corner Shop', category: 'wrong', acc: 'cash' }];
  const categories = { food: { id: 'food', name: 'Food', type: 'expense' } };
  const [op] = events(toLines([item('x', { description: '  Corner\n  shop | aisle  1 ' })], { ...options, categories, rules }));
  assert.equal(op.cat, 'chosen');
  assert.equal(op.desc, 'Corner shop / aisle 1');
  assert.equal(op.amount, -12345);
  assert.equal(op.currency, 'UAH');
  assert.equal(op.src, 'bank');
  assert.equal(op.date + ' ' + op.time, '2026-10-13 02:30');
});

test('MCC matches a personal category by partial name or ID, with originalMcc fallback', () => {
  const categories = { x: { id: 'x', name: 'Weekly GROCERIES' }, mobile: { id: 'mobile', name: 'Phone' } };
  const ops = events(toLines([item('a'), item('b', { mcc: 0, originalMcc: 4814 }), item('c', { mcc: 0 })],
    { ...options, categories }));
  assert.deepEqual(ops.map(op => op.cat), ['x', 'mobile', undefined]);
  assert.equal(mccConcept(5814).key, 'cafe');
  assert.equal(mccConcept(3250).key, 'travel');
  assert.equal(mccConcept(9999), null);
});

test('bank_id dedupe retains a lone hold and selects later settlement across overlap', () => {
  const settled = item('same', { time: START + 1, amount: -100 });
  const hold = item('same', { hold: true });
  for (const pair of [[settled, hold], [hold, settled]]) {
    const ops = events(toLines([...pair, settled, item('other', { hold: true }), item('seen')],
      { ...options, knownBankIds: new Set(['seen']) }));
    assert.deepEqual(ops.map(op => [op.bank_id, op.amount]), [['same', -100], ['other', -12345]]);
  }
});

test('ATM withdrawals transfer to open cash of the same currency, with a bank ID', () => {
  const atm = item('atm', { mcc: 6011 });
  const usd = { id: 'dollars', type: 'cash', currency: 'USD' };
  const accounts = { usd, cash: { id: 'cash', type: 'cash', currency: 'UAH' } };
  const [transfer, deposit] = events(toLines([atm, item('deposit', { mcc: 6011, amount: 234 })], { ...options, accounts }));
  assert.deepEqual([transfer.type, transfer.amount, transfer.from, transfer.to, transfer.extra.bank_id],
    ['transfer', 12345, 'mono-uah', 'cash', 'atm']);
  assert.match(deposit.raw, /\+2\.34 UAH/);
  assert.equal(events(toLines([atm], { ...options, accounts: { usd } }))[0].type, 'op');
});

test('generated event IDs avoid the IDs already in the book and in the current batch', t => {
  let byte = 0;
  t.mock.method(globalThis.crypto, 'getRandomValues', array => array.fill(byte++));
  const ops = events(toLines([item('one'), item('two')], { ...options, ids: new Set(['aaaaaa', 'bbbbbb']) }));
  assert.deepEqual(ops.map(op => op.id), ['cccccc', 'dddddd']);
});

test('a 500-item page resumes at the earliest second, retaining every distinct boundary item', async () => {
  const until = START;
  const full = Array.from({ length: 500 }, (_, n) => item('p' + n, { time: until - n, hold: n === 499 }));
  const boundary = until - 499;
  const f = fixture(({ endpoint, to }) => {
    if (endpoint === 'client-info') return reply({ name: 'Private Person', accounts: [card] });
    return reply(to === until ? full : [item('p499', { time: boundary, amount: -8 }),
      item('extra', { time: boundary, description: pan + ' ' + iban })]);
  });
  const result = await f.run();
  const ops = events(result.lines).filter(e => e.type === 'op');
  assert.equal(ops.length, 501);
  assert.equal(ops.find(e => e.bank_id === 'p499').amount, -8);
  assert.equal(new Set(ops.map(e => e.id)).size, 501);
  assert.deepEqual(f.calls.slice(1).map(c => [c.from, c.to]), [[until - WINDOW, until], [until - WINDOW, boundary]]);
  assert.equal(result.nextSince[card.id], until);
  checkPrivate(result);
  checkPrivate([...f.disk]);
});

test('per-account cursors cover a long gap in <=31-day windows and start new cards independently', async () => {
  const second = { ...card, currencyCode: 840, id: 'second' };
  let accounts = [card];
  const f = fixture(call => reply(call.endpoint === 'client-info' ? { accounts } : []));
  const first = await f.run();
  const state = replay(events(first.lines));
  accounts = [second, card];
  f.advance(70 * DAY);
  const before = f.calls.length;
  const secondRun = await f.run(state);
  const calls = f.calls.slice(before);
  const until = calls[0].time;
  const old = calls.filter(c => c.account === card.id);
  assert.equal(old.length, 3);
  assert.equal(old[0].from, START);
  assert.equal(old.at(-1).to, until);
  old.forEach((c, i) => {
    assert.ok(c.to - c.from <= WINDOW);
    if (i) assert.equal(c.from, old[i - 1].to + 1);
  });
  const added = calls.find(c => c.account === second.id);
  assert.deepEqual([added.from, added.to], [until - WINDOW, until]);
  assert.deepEqual(secondRun.nextSince, { [card.id]: until, second: until });
});

test('network failures do not advance a page or leak upstream response details', async () => {
  let fails = true;
  const f = fixture(({ endpoint }) => {
    if (endpoint === 'client-info') return reply({ accounts: [card] });
    return fails ? reply({ error: iban }, 503) : reply([item('retry')]);
  });
  await assert.rejects(() => f.run(), { message: 'monobank HTTP 503' });
  fails = false;
  const result = await f.run();
  assert.equal(f.calls.filter(c => c.endpoint === 'client-info').length, 1);
  assert.equal(events(result.lines).filter(e => e.bank_id === 'retry').length, 1);
  assert.equal(f.calls[1].from, f.calls[2].from);
});

test('a saturated single second fails explicitly without skipping transactions', async () => {
  const page = Array.from({ length: 500 }, (_, i) => item(String(i)));
  const f = fixture(({ endpoint }) => reply(endpoint === 'client-info' ? { accounts: [card] } : page));
  await assert.rejects(() => f.run(), /500 monobank items in the same second/);
  assert.equal(f.calls.length, 3);
});
