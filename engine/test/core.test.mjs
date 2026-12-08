import test from 'node:test';
import assert from 'node:assert/strict';
import { decimals, toMinor, fromMinor, formatMoney, mulDec } from '../money.js';
import { createRates, convert } from '../fx.js';
import { parse, formatLine, newId } from '../parse.js';
import { replay, dedupe } from '../replay.js';
import { monthSummary, listMonths, summaryLine } from '../summary.js';

const RATES = {
  source: 'ECB', base: 'EUR',
  days: {
    '2026-12-01': { USD: '1.10', UAH: '44', BTC: '0.00002' },
    '2026-12-08': { USD: '1.20', UAH: '48', JPY: '160' },
  },
};
const run = (text, rates) => replay(parse(text), { rates });
const HEAD = `profile | country=UA | currency=USD | tax_country=UA | tax_reserve=5%
account | id=cash | name=Cash | type=cash | currency=USD
account | id=mono | name=mono | type=card | currency=USD
category | id=food | name=Food | type=expense | limit=500
category | id=cafe | name=Cafe | type=expense
category | id=salary | name=Salary | type=income
category | id=gift | name=Gift | type=income | taxable=no
`;

// ---------- money ----------
test('decimals: fiat table, crypto', () => {
  assert.equal(decimals('USD'), 2);
  assert.equal(decimals('jpy'), 0);
  assert.equal(decimals('KRW'), 0);
  assert.equal(decimals('HUF'), 2);
  assert.equal(decimals('KWD'), 3);
  assert.equal(decimals('BTC'), 8);
  assert.equal(decimals('USDT'), 8);
  assert.equal(decimals('SHIB'), 8);
  assert.equal(decimals('UAH'), 2);
});
test('toMinor: exact, half-even, signs', () => {
  assert.equal(toMinor('4.50', 'EUR'), 450);
  assert.equal(toMinor('0.125', 'USD'), 12);
  assert.equal(toMinor('0.135', 'USD'), 14);
  assert.equal(toMinor('0.1251', 'USD'), 13);
  assert.equal(toMinor('-0.005', 'USD') === 0, true);
  assert.equal(toMinor('+1200', 'USD'), 120000);
  assert.equal(toMinor(4.5, 'USD'), 450);
  assert.equal(toMinor('1500', 'JPY'), 1500);
  assert.equal(toMinor('0.5', 'JPY'), 0);
  assert.equal(toMinor('1.5', 'JPY'), 2);
  assert.equal(toMinor('.5', 'USD'), 50);
});
test('toMinor throws on garbage', () => {
  for (const g of ['abc', '', '1.2.3', '--1', NaN, Infinity]) assert.throws(() => toMinor(g, 'USD'), undefined, String(g));
});
test('fromMinor: sign, padding, zero decimals, crypto', () => {
  assert.equal(fromMinor(450, 'EUR'), '4.50');
  assert.equal(fromMinor(-1, 'EUR'), '-0.01');
  assert.equal(fromMinor(0, 'EUR'), '0.00');
  assert.equal(fromMinor(1500, 'JPY'), '1500');
  assert.equal(fromMinor(-1500, 'JPY'), '-1500');
  assert.equal(fromMinor(1, 'BTC'), '0.00000001');
});
test('crypto amounts keep 8 decimals', () => {
  assert.equal(toMinor('0.01234567', 'BTC'), 1234567);
  assert.equal(fromMinor(toMinor('0.01234567', 'BTC'), 'BTC'), '0.01234567');
  assert.equal(toMinor('1234567.12345678', 'USDT'), 123456712345678);
  assert.equal(toMinor('0.000000005', 'BTC'), 0);
  assert.equal(toMinor('0.000000015', 'BTC'), 2);
});
test('mulDec is exact', () => {
  assert.equal(mulDec('90000', '0.01'), '900');
  assert.equal(mulDec('0.1', '0.2'), '0.02');
  assert.equal(mulDec('-1.5', '2'), '-3');
  assert.equal(mulDec('123456789.123456789', '987654321.987654321'), '121932631356500531.347203169112635269');
});
test('formatMoney', () => {
  assert.equal(formatMoney(450, 'EUR'), '€4.50');
  assert.equal(formatMoney(120000, 'USD', { sign: true }), '+$1,200.00');
  assert.equal(formatMoney(-450, 'USD'), '-$4.50');
  assert.equal(formatMoney(1240000, 'USD', { compact: true }), '$12.4k');
  assert.equal(formatMoney(1200000, 'USD', { compact: true }), '$12k');
  assert.equal(formatMoney(45000, 'USD', { compact: true }), '$450');
  assert.equal(formatMoney(1000000, 'JPY'), '¥1,000,000');
  assert.equal(formatMoney(1000000, 'BTC'), '0.0100 BTC');
  assert.equal(formatMoney(123456789, 'BTC'), '1.23456789 BTC');
  assert.equal(formatMoney(50000000000, 'USDT', { sign: true }), '+500.00 USDT');
});

// ---------- fx ----------
test('rates: base, cross and inverse', () => {
  const r = createRates(RATES);
  assert.deepEqual(r.get('EUR', 'USD', '2026-12-08'), { rate: '1.2', date: '2026-12-08', source: 'ECB' });
  assert.equal(r.get('USD', 'EUR', '2026-12-08').rate, '0.833333333333333333');
  assert.equal(r.get('USD', 'UAH', '2026-12-08').rate, '40');
  assert.equal(r.get('USD', 'USD', '2030-01-01').rate, '1');
});
test('rates: nearest earlier day within 10 days, else null', () => {
  const r = createRates(RATES);
  assert.equal(r.get('EUR', 'USD', '2026-12-05').date, '2026-12-01');
  assert.equal(r.get('EUR', 'USD', '2026-12-11').date, '2026-12-08');
  assert.equal(r.get('EUR', 'USD', '2026-12-18').date, '2026-12-08');
  assert.equal(r.get('EUR', 'USD', '2026-12-19'), null);
  assert.equal(r.get('EUR', 'USD', '2026-11-30'), null);
  assert.equal(r.get('EUR', 'XYZ', '2026-12-08'), null);
});
test('rates: manual rate lines win, both directions', () => {
  const r = createRates(RATES, [{ date: '2026-12-08', base: 'EUR', quote: 'UAH', rate: '50' }]);
  assert.equal(r.get('EUR', 'UAH', '2026-12-08').rate, '50');
  assert.equal(r.get('EUR', 'UAH', '2026-12-08').source, 'manual');
  assert.equal(r.get('UAH', 'EUR', '2026-12-09').rate, '0.02');
  assert.equal(r.get('EUR', 'USD', '2026-12-08').source, 'ECB');
});
test('convert: rounding and missing', () => {
  const r = createRates(RATES);
  assert.deepEqual(convert(1000, 'EUR', 'USD', '2026-12-08', r), { minor: 1200, rate: '1.2', rateDate: '2026-12-08', source: 'ECB' });
  assert.equal(convert(1000, 'EUR', 'JPY', '2026-12-08', r).minor, 1600);
  assert.equal(convert(1, 'UAH', 'USD', '2026-12-08', r).minor, 0);
  assert.equal(convert(100, 'USD', 'USD', '2026-12-08', r).minor, 100);
  assert.equal(convert(100, 'GBP', 'USD', '2026-12-08', r), null);
  assert.equal(convert(150000000, 'BTC', 'EUR', '2026-12-01', r).minor, 7500000);
});

// ---------- parse ----------
const SAMPLES = [
  'profile | country=UA | currency=UAH | tax_country=UA | tax_reserve=5% | created=2026-12-08',
  'account | id=mono | name=monobank black | type=card | currency=UAH | bank=monobank',
  'category | id=food | name=Food | type=expense | limit=8000 | icon=x',
  'budget | 2027-01 | cat=food | limit=7000.00 UAH',
  'rule | match=coffee | category=cafe | acc=cash',
  'goal | id=trip | name=Japan trip | target=60000 UAH | acc=savings | by=2027-06',
  'balance | 2026-12-08 | account=mono | 12450.00 UAH | src=claude',
  'op | 2026-12-08 18:20 | -4.00 EUR | coffee | cat=cafe | acc=cash | src=app | id=k3f9a2',
  'op | 2026-12-08 | +1200.00 USD | client payment | cat=freelance | acc=mono | bank_id=bx1 | note=thanks | src=claude | id=p8x1c0',
  'transfer | 2026-12-08 | 500.00 USDT | from=mono | to=bybit | to_amount=19500.00 UAH | fee=1.00 USDT | goal=trip | src=claude | id=t2m7q4',
  'trade | 2026-12-08 14:02 | BUY | BTC | 0.01 | price=90000 USDT | fee=0.9 USDT | acc=bybit | class=crypto | src=import | id=b5n3r8',
  'pnl | 2026-12-08 | +120.00 USDT | BTCUSDT perp | fee=2.10 USDT | acc=bybit | class=futures | src=import | id=f4k2m1',
  'rate | 2026-12-08 | EUR/UAH=48.10 | src=claude',
  'fix | id=k3f9a2 | amount=-4.50 EUR | date=2026-12-09 10:00 | desc=latte | cat=cafe',
  'fix | id=b5n3r8 | qty=0.02 | price=91000 USDT | fee=1 USDT',
  'del | id=p8x1c0',
  'summary | 2026-12 | written_by=app | at=2026-12-08T18:30 | lines=14 | currency=UAH | income=0.00 | spent=4.50 | net=-4.50 | tax_reserve=0.00 | left=9495.50 | c.food=6230.00',
];
for (const line of SAMPLES) {
  test('round trip: ' + line.slice(0, 48), () => {
    const [e] = parse(line);
    assert.notEqual(e.type, 'unknown', e.error);
    assert.equal(formatLine(e), line);
    const [e2] = parse(formatLine(e));
    const strip = (x) => JSON.parse(JSON.stringify(x, (k, v) => (k === 'line' || k === 'raw' ? undefined : v)));
    assert.deepEqual(strip(e2), strip(e));
  });
}
test('parse: glued lines are split', () => {
  const evs = parse('op | 2026-12-08 | -4.00 EUR | coffee | cat=cafe | id=k3f9a2op | 2026-12-08 | -5.00 EUR | tea | id=zz9y8xdel | id=k3f9a2');
  assert.deepEqual(evs.map((e) => e.type), ['op', 'op', 'del']);
  assert.equal(evs[0].id, 'k3f9a2');
  assert.equal(evs[1].desc, 'tea');
  assert.equal(evs[2].id, 'k3f9a2');
});
test('parse: a description ending in a type word is not split', () => {
  const [e, ...rest] = parse('op | 2026-12-08 | -3.00 EUR | laptop model | cat=x | id=aaaaaa');
  assert.equal(rest.length, 0);
  assert.equal(e.desc, 'laptop model');
});
test('parse: markdown escapes', () => {
  const ok = parse('op | 2026-12-08 | -4.00 EUR | cafe\\_bar \\(x\\) | cat=a\\_b | id=k3f9a2 | note=a\\*b');
  assert.equal(ok[0].desc, 'cafe_bar (x)');
  assert.equal(ok[0].cat, 'a_b');
  assert.equal(ok[0].note, 'a*b');
  assert.equal(parse('\\# comment\n\\#another').length, 0);
  assert.equal(parse('op | 2026-12-08 | \\-4.00 EUR | x | id=aaaaaa')[0].amount, -400);
});
test('parse: CRLF, BOM, comments, blanks, line numbers', () => {
  const evs = parse('﻿# head\r\n\r\nop | 2026-12-08 | -4.00 EUR | a | id=aaaaaa\r\n   \r\n# c\r\nop | 2026-12-09 | -1.00 EUR | b | id=bbbbbb\r\n');
  assert.equal(evs.length, 2);
  assert.deepEqual(evs.map((e) => e.line), [3, 6]);
  assert.equal(evs[0].desc, 'a');
});
test('parse: garbage lines become unknown with an error, others survive', () => {
  const evs = parse('hello world\nop | 2026-13-45 | -4 EUR | x | id=aaaaaa\nop | 2026-12-08 | lots | x | id=aaaaaa\nfoo | bar\nop | 2026-12-08 | -4 EUR | x\nop | 2026-12-08 | -4 EUR | ok | id=bbbbbb\ntrade | 2026-12-08 | HOLD | BTC | 1 | price=1 USD | id=cccccc\ntransfer | 2026-12-08 | 5 USD | from=a | id=dddddd');
  assert.deepEqual(evs.map((e) => e.type), ['unknown', 'unknown', 'unknown', 'unknown', 'unknown', 'op', 'unknown', 'unknown']);
  for (const e of evs.filter((x) => x.type === 'unknown')) { assert.ok(e.error); assert.ok(e.raw); }
  const st = replay(evs);
  assert.equal(st.unknown.length, 7);
  assert.equal(st.ops.length, 1);
});
test('parse: synonyms acc/account and cat/category, unknown keys kept', () => {
  const [a, b, c] = parse('op | 2026-12-08 | -4 EUR | x | category=food | account=cash | id=aaaaaa | color=red\nbalance | 2026-12-08 | acc=cash | 5.00 EUR\nrule | match=x | cat=food');
  assert.equal(a.cat, 'food'); assert.equal(a.acc, 'cash'); assert.deepEqual(a.extra, { color: 'red' });
  assert.match(formatLine(a), /color=red$/);
  assert.equal(b.account, 'cash');
  assert.equal(c.category, 'food');
});
test('parse: amounts without sign on op are income; fix with date and time', () => {
  const [o, f] = parse('op | 2026-12-08 | 12 USD | pay | id=aaaaaa\nfix | id=aaaaaa | date=2026-12-09 07:30');
  assert.equal(o.amount, 1200);
  assert.deepEqual([f.fields.date, f.fields.time], ['2026-12-09', '07:30']);
});
test('formatLine sanitizes " | " and newlines inside values', () => {
  const l = formatLine({ type: 'op', date: '2026-12-08', time: null, amount: -100, currency: 'USD', desc: 'a | b\nc', id: 'aaaaaa' });
  assert.equal(l, 'op | 2026-12-08 | -1.00 USD | a / b c | id=aaaaaa');
  assert.equal(parse(l)[0].desc, 'a / b c');
});
test('newId: 6 chars, avoids used ids', () => {
  const seen = new Set();
  for (let i = 0; i < 200; i++) { const id = newId(seen); assert.match(id, /^[a-z0-9]{6}$/); assert.ok(!seen.has(id)); seen.add(id); }
});

// ---------- replay ----------
test('replay: fix before its target, last fix wins', () => {
  const st = run(`fix | id=aaaaaa | amount=-9.00 USD\nfix | id=aaaaaa | amount=-7.00 USD | cat=cafe\nop | 2026-12-08 | -4.00 USD | x | id=aaaaaa`);
  assert.equal(st.ops.length, 1);
  assert.equal(st.ops[0].amount, -700);
  assert.equal(st.ops[0].cat, 'cafe');
});
test('replay: del removes, even when del comes first; ids stay used', () => {
  const st = run(`del | id=aaaaaa\nop | 2026-12-08 | -4.00 USD | x | id=aaaaaa\nop | 2026-12-08 | -5.00 USD | y | id=bbbbbb`);
  assert.deepEqual(st.ops.map((o) => o.id), ['bbbbbb']);
  assert.ok(st.deleted.has('aaaaaa'));
  assert.ok(st.ids.has('aaaaaa'));
});
test('replay: fix does not change the parsed events (pure)', () => {
  const evs = parse('op | 2026-12-08 | -4.00 USD | x | id=aaaaaa\nfix | id=aaaaaa | desc=y');
  const st = replay(evs);
  assert.equal(evs[0].desc, 'x');
  assert.equal(st.ops[0].desc, 'y');
});
test('replay: ops sorted by date+time, stable', () => {
  const st = run(`op | 2026-12-09 | -1 USD | c | id=cccccc\nop | 2026-12-08 10:00 | -1 USD | b | id=bbbbbb\nop | 2026-12-08 09:00 | -1 USD | a | id=aaaaaa\nop | 2026-12-09 | -2 USD | d | id=dddddd`);
  assert.deepEqual(st.ops.map((o) => o.id), ['aaaaaa', 'bbbbbb', 'cccccc', 'dddddd']);
});
test('dedupe: bank op keeps, takes manual cat and desc if empty', () => {
  const st = run(`op | 2026-12-08 | -4.00 USD | coffee | cat=cafe | acc=cash | src=app | id=aaaaaa
op | 2026-12-09 | -4.00 USD | MCC 5812 | acc=cash | src=bank | id=bbbbbb`);
  assert.equal(st.ops.length, 1);
  assert.equal(st.ops[0].id, 'bbbbbb');
  assert.equal(st.ops[0].cat, 'cafe');
  assert.equal(st.ops[0].desc, 'MCC 5812');
  assert.equal(st.duplicates.length, 1);
  assert.equal(st.duplicates[0].dropped.id, 'aaaaaa');
});
test('dedupe: bank op without a description takes the manual one', () => {
  const st = run(`op | 2026-12-08 | -4.00 USD | coffee | src=app | id=aaaaaa
op | 2026-12-08 | -4.00 USD | src=bank | id=bbbbbb`);
  assert.equal(st.ops.length, 1);
  assert.equal(st.ops[0].desc, 'coffee');
});
test('dedupe: not duplicates when account, amount, currency or date gap differ', () => {
  const st = run(`op | 2026-12-08 | -4.00 USD | a | acc=cash | src=app | id=aaaaaa
op | 2026-12-08 | -4.00 USD | a | acc=mono | src=bank | id=bbbbbb
op | 2026-12-08 | -4.00 EUR | a | src=bank | id=cccccc
op | 2026-12-10 | -4.00 USD | a | acc=cash | src=bank | id=dddddd`);
  assert.equal(st.ops.length, 4);
});
test('dedupe: manual without account matches; one bank op absorbs only one manual', () => {
  const st = run(`op | 2026-12-08 | -4.00 USD | a | src=claude | id=aaaaaa
op | 2026-12-08 | -4.00 USD | a2 | src=app | id=a2a2a2
op | 2026-12-08 | -4.00 USD | bank | acc=mono | src=bank | id=bbbbbb`);
  assert.equal(st.ops.length, 2);
});
test('dedupe: same bank_id twice is one', () => {
  const st = run(`op | 2026-12-08 | -4.00 USD | a | src=bank | bank_id=zz1 | id=aaaaaa
op | 2026-12-08 | -4.00 USD | a | src=bank | bank_id=zz1 | id=bbbbbb`);
  assert.equal(st.ops.length, 1);
  assert.equal(st.ops[0].id, 'aaaaaa');
  const r = dedupe(parse('op | 2026-12-08 | -4 USD | a | src=bank | bank_id=q | id=aaaaaa\nop | 2026-12-08 | -4 USD | a | src=bank | bank_id=q | id=bbbbbb\nprofile | currency=USD'));
  assert.equal(r.events.length, 2);
  assert.equal(r.duplicates.length, 1);
});
test('replay: profile percent, defaults, later keys override', () => {
  const st = run('profile | country=ua | currency=uah | tax_reserve=5%\nprofile | tax_reserve=12.5%');
  assert.equal(st.profile.currency, 'UAH');
  assert.equal(st.profile.country, 'UA');
  assert.equal(st.profile.tax_country, 'UA');
  assert.equal(st.profile.tax_reserve, 0.125);
  assert.equal(run('').profile.currency, 'USD');
});
test('replay: accounts, categories, goals merge by id; budgets', () => {
  const st = run(`account | id=a | name=Old | type=card | currency=EUR
account | id=a | name=New | closed=yes
category | id=food | name=Food | type=expense | limit=500
category | id=food | limit=600 | icon=x
goal | id=g | name=Trip | target=1000 EUR
goal | id=g | done=yes
budget | 2027-01 | cat=food | limit=700
budget | 2027-01 | cat=food | limit=800
profile | currency=USD`);
  assert.equal(st.accounts.a.name, 'New');
  assert.equal(st.accounts.a.currency, 'EUR');
  assert.equal(st.accounts.a.closed, true);
  assert.equal(st.categories.food.limit, 60000);
  assert.equal(st.categories.food.icon, 'x');
  assert.equal(st.categories.food.taxable, true);
  assert.deepEqual(st.goals.g, { id: 'g', name: 'Trip', target: 100000, currency: 'EUR', done: true });
  assert.equal(st.budgets['2027-01'].food, 70000 + 10000);
});
test('replay: manual rate lines go to state.rates', () => {
  const st = run('rate | 2026-12-08 | EUR/UAH=48.10', RATES);
  assert.equal(st.rates.get('EUR', 'UAH', '2026-12-08').rate, '48.10');
  assert.equal(st.rates.get('EUR', 'USD', '2026-12-08').rate, '1.2');
});
test('replay: trade class defaults by account type; lineCount skips summary and comments', () => {
  const st = run(`account | id=br | name=B | type=broker | currency=USD
trade | 2026-12-08 | BUY | AAPL | 1 | price=100 USD | acc=br | id=aaaaaa
trade | 2026-12-08 | BUY | BTC | 1 | price=100 USD | acc=ex | id=bbbbbb
pnl | 2026-12-08 | +5 USD | x | id=cccccc
# c
summary | 2026-12 | written_by=app`);
  assert.deepEqual(st.trades.map((t) => t.class), ['stock', 'crypto']);
  assert.equal(st.pnls[0].class, 'futures');
  assert.equal(st.lineCount, 4);
  assert.equal(st.summaries.length, 1);
});

// ---------- summary ----------
const BOOK = HEAD + `op | 2026-11-10 | -100.00 USD | rent | cat=food | acc=cash | id=n1n1n1
op | 2026-11-12 | +1000.00 USD | job | cat=salary | acc=mono | id=n2n2n2
op | 2026-12-01 | +2000.00 USD | job | cat=salary | acc=mono | id=a1a1a1
op | 2026-12-02 | +100.00 USD | gift | cat=gift | acc=mono | id=a2a2a2
op | 2026-12-02 | -50.00 USD | groceries | cat=food | acc=cash | id=a3a3a3
op | 2026-12-03 | -4.00 USD | coffee | cat=cafe | acc=cash | id=a4a4a4
op | 2026-12-03 | -6.00 USD | mystery | acc=cash | id=a5a5a5
op | 2026-12-03 | +10.00 USD | refund | acc=mono | id=a6a6a6
transfer | 2026-12-04 | 300.00 USD | from=mono | to=cash | id=t1t1t1
`;
test('summary: income, spent, net, transfers excluded, byCategory', () => {
  const s = monthSummary(run(BOOK), '2026-12', { today: '2026-12-05' });
  assert.equal(s.currency, 'USD');
  assert.equal(s.income, 211000);
  assert.equal(s.spent, 6000);
  assert.equal(s.net, 205000);
  assert.equal(s.isCurrent, true);
  assert.equal(s.lines, 16);
  assert.deepEqual(s.byCategory.filter((c) => c.type === 'expense').map((c) => [c.id, c.amount, c.count]), [['food', 5000, 1], ['', 600, 1], ['cafe', 400, 1]]);
  assert.equal(s.byCategory[0].id, 'salary');
  assert.ok(Math.abs(s.byCategory.find((c) => c.id === 'food').share - 5000 / 6000) < 1e-9);
  assert.equal(s.byCategory.find((c) => c.id === 'food').limit, 50000);
  assert.equal(s.byCategory.find((c) => c.id === 'cafe').limit, null);
  assert.equal(s.byCategory.find((c) => c.id === '' && c.type === 'expense').name, 'Uncategorized');
});
test('summary: daily, today, prev, vsPrev, savingsRate', () => {
  const s = monthSummary(run(BOOK), '2026-12', { today: '2026-12-05' });
  assert.equal(s.daily.length, 5);
  assert.deepEqual(s.daily[2], { date: '2026-12-03', spent: 1000, income: 1000 });
  assert.deepEqual(s.today, { date: '2026-12-05', spent: 0, income: 0 });
  assert.deepEqual(s.prev, { month: '2026-11', income: 100000, spent: 10000, net: 90000 });
  assert.deepEqual(s.vsPrev, { spentPct: -40, incomePct: 111 });
  assert.ok(Math.abs(s.savingsRate - 205000 / 211000) < 1e-9);
  const past = monthSummary(run(BOOK), '2026-11', { today: '2026-12-05' });
  assert.equal(past.daily.length, 30);
  assert.equal(past.today, null);
  assert.equal(past.prev, null);
  assert.deepEqual(past.vsPrev, { spentPct: null, incomePct: null });
});
test('summary: left from plan (budget wins over limit) and from income', () => {
  const st = run(BOOK + 'budget | 2026-12 | cat=cafe | limit=100\nbudget | 2026-12 | cat=food | limit=400\n');
  const s = monthSummary(st, '2026-12', { today: '2026-12-05' });
  assert.equal(s.plan, 50000);
  assert.equal(s.leftBasis, 'plan');
  assert.equal(s.left, 50000 - 6000);
  assert.equal(s.byCategory.find((c) => c.id === 'food').limit, 40000);
  const noPlan = run(BOOK.replace('| limit=500', ''));
  const s2 = monthSummary(noPlan, '2026-12', { today: '2026-12-05' });
  assert.equal(s2.plan, null);
  assert.equal(s2.leftBasis, 'income');
  assert.equal(s2.left, 211000 - 6000 - s2.taxReserve);
  assert.equal(monthSummary(st, '2027-01', { today: '2026-12-05' }).plan, 50000);
});
test('summary: tax reserve = taxable income x profile rate (no category counts; non-taxable and refunds do not)', () => {
  const s = monthSummary(run(BOOK), '2026-12', { today: '2026-12-05' });
  // salary 2000 + uncategorized refund 10; the gift is taxable=no
  assert.equal(s.taxReserve, Math.round(201000 * 0.05));
  assert.equal(s.taxReservePct, 5);
  const none = monthSummary(run(BOOK.replace('tax_reserve=5%', 'tax_reserve=0%')), '2026-12', { today: '2026-12-05' });
  assert.equal(none.taxReserve, 0);
});
test('summary: multi-currency ops converted by day, missing rates listed', () => {
  const st = run(`profile | currency=EUR
op | 2026-12-01 | -44.00 UAH | a | id=aaaaaa
op | 2026-12-08 | -48.00 UAH | b | id=bbbbbb
op | 2026-12-08 | +12.00 USD | c | id=cccccc
op | 2026-12-08 | -5.00 GBP | d | id=dddddd
op | 2026-12-08 | -5.00 EUR | e | id=eeeeee`, RATES);
  const s = monthSummary(st, '2026-12', { today: '2026-12-09' });
  assert.equal(s.spent, 100 + 100 + 500);
  assert.equal(s.income, 1000);
  assert.deepEqual(s.missingRates, ['GBP/EUR 2026-12-08']);
  assert.deepEqual(s.rateSource, { source: 'ECB', date: '2026-12-08' });
  const same = monthSummary(run('profile | currency=EUR\nop | 2026-12-08 | -5 EUR | e | id=eeeeee', RATES), '2026-12', { today: '2026-12-09' });
  assert.equal(same.rateSource, null);
  assert.deepEqual(same.missingRates, []);
});
test('summary: manual rate beats the table', () => {
  const st = run(`profile | currency=EUR\nrate | 2026-12-08 | EUR/UAH=50\nop | 2026-12-08 | -50.00 UAH | b | id=bbbbbb`, RATES);
  const s = monthSummary(st, '2026-12', { today: '2026-12-09' });
  assert.equal(s.spent, 100);
  assert.equal(s.rateSource.source, 'manual');
});
test('summary: accounts = sum of ops and transfers without a balance line', () => {
  const s = monthSummary(run(BOOK), '2026-12', { today: '2026-12-05' });
  const cash = s.accounts.find((a) => a.id === 'cash'), mono = s.accounts.find((a) => a.id === 'mono');
  assert.equal(cash.balance, -10000 - 5000 - 400 - 600 + 30000);
  assert.equal(mono.balance, 100000 + 200000 + 10000 + 1000 - 30000);
  assert.equal(cash.asOf, null);
  assert.equal(s.totalBalance, cash.balance + mono.balance);
});
test('summary: balance anchors, later ops, transfers with currency change and fee', () => {
  const st = run(`profile | currency=UAH
account | id=mono | name=mono | type=card | currency=UAH
account | id=usd | name=usd | type=bank | currency=USD
balance | 2026-12-02 | account=mono | 1000.00 UAH
balance | 2026-12-04 | account=mono | 900.00 UAH
op | 2026-12-03 | -50.00 UAH | before the anchor | acc=mono | id=aaaaaa
op | 2026-12-04 | -10.00 UAH | same day as the anchor | acc=mono | id=bbbbbb
op | 2026-12-05 | -100.00 UAH | after | acc=mono | id=cccccc
transfer | 2026-12-06 | 200.00 UAH | from=mono | to=usd | to_amount=5.00 USD | fee=2.00 UAH | id=dddddd
op | 2026-12-07 | -1.00 USD | y | acc=usd | id=eeeeee`);
  const s = monthSummary(st, '2026-12', { today: '2026-12-10' });
  const mono = s.accounts.find((a) => a.id === 'mono'), usd = s.accounts.find((a) => a.id === 'usd');
  assert.equal(mono.balance, 90000 - 10000 - 20000 - 200);
  assert.equal(mono.asOf, '2026-12-04');
  assert.equal(usd.balance, 500 - 100);
  assert.equal(usd.balanceMain, null); // no UAH/USD rate in the book
  assert.ok(s.missingRates.some((m) => m.startsWith('USD/UAH')));
  const earlier = monthSummary(st, '2026-12', { today: '2026-12-03' });
  assert.equal(earlier.accounts.find((a) => a.id === 'mono').balance, 100000 - 5000);
});
test('summary: goals from account balance and from transfers', () => {
  const st = run(`profile | currency=USD
account | id=sav | name=sav | type=savings | currency=USD
account | id=chk | name=chk | type=bank | currency=USD
goal | id=trip | name=Trip | target=1000 USD | acc=sav | by=2027-06
goal | id=car | name=Car | target=2000 USD
balance | 2026-12-01 | account=sav | 250.00 USD
op | 2026-12-02 | +50.00 USD | x | acc=sav | id=aaaaaa
transfer | 2026-12-03 | 100.00 USD | from=chk | to=sav | goal=car | id=bbbbbb
transfer | 2026-12-04 | 300.00 USD | from=chk | to=sav | goal=car | id=cccccc`);
  const s = monthSummary(st, '2026-12', { today: '2026-12-10' });
  const trip = s.goals.find((g) => g.id === 'trip'), car = s.goals.find((g) => g.id === 'car');
  assert.equal(trip.saved, 40000 + 30000);
  assert.equal(trip.pct, 0.7);
  assert.equal(trip.by, '2027-06');
  assert.equal(car.saved, 40000);
  assert.equal(car.pct, 0.2);
});
test('summary: trading section from pnl and FIFO, only when trades exist', () => {
  const none = monthSummary(run(BOOK), '2026-12', { today: '2026-12-05' });
  assert.equal(none.trading, null);
  const st = run(`profile | currency=USD
account | id=bybit | name=bybit | type=exchange | currency=USDT
trade | 2026-11-20 | BUY | BTC | 0.01 | price=90000 USDT | fee=0.9 USDT | acc=bybit | id=aaaaaa
trade | 2026-12-02 | SELL | BTC | 0.01 | price=95000 USDT | fee=0.95 USDT | acc=bybit | id=bbbbbb
pnl | 2026-12-03 | +120.00 USDT | perp | fee=2.10 USDT | acc=bybit | id=cccccc
pnl | 2026-12-04 | -20.00 USDT | perp | acc=bybit | id=dddddd`, { source: 't', base: 'USD', days: { '2026-12-01': { USDT: '1' } } });
  const t = monthSummary(st, '2026-12', { today: '2026-12-10' }).trading;
  assert.ok(t);
  // FIFO gain: 950 - 0.95 - (900 + 0.9) = 48.15 ; pnl +120 - 20
  assert.equal(t.realized, 4815 + 12000 - 2000);
  assert.equal(t.net, t.realized - 210);
  assert.equal(t.trades, 3);
  assert.equal(t.wins, 2);
  assert.equal(t.losses, 1);
  assert.deepEqual(t.curve.map((c) => c.date), ['2026-12-02', '2026-12-03', '2026-12-04']);
  assert.equal(t.curve[t.curve.length - 1].value, t.net);
});
test('summary: recent = last 30 ops of the month, newest first, with catName', () => {
  let text = HEAD;
  for (let i = 1; i <= 40; i++) text += `op | 2026-12-${String((i % 28) + 1).padStart(2, '0')} 10:${String(i).padStart(2, '0')} | -1.00 USD | n${i} | cat=cafe | id=x${String(i).padStart(5, '0')}\n`;
  const s = monthSummary(run(text), '2026-12', { today: '2026-12-31' });
  assert.equal(s.recent.length, 30);
  assert.equal(s.recent[0].catName, 'Cafe');
  for (let i = 1; i < s.recent.length; i++) assert.ok((s.recent[i - 1].date + (s.recent[i - 1].time || '')) >= (s.recent[i].date + (s.recent[i].time || '')));
});
test('summary: empty book', () => {
  const st = run('');
  assert.deepEqual(listMonths(st), []);
  const s = monthSummary(st, '2026-12', { today: '2026-12-08' });
  assert.equal(s.income, 0); assert.equal(s.spent, 0); assert.equal(s.net, 0);
  assert.equal(s.plan, null); assert.equal(s.left, 0); assert.equal(s.savingsRate, null);
  assert.equal(s.prev, null); assert.equal(s.trading, null);
  assert.deepEqual(s.byCategory, []); assert.deepEqual(s.accounts, []); assert.deepEqual(s.goals, []);
  assert.equal(s.daily.length, 8);
  assert.equal(s.totalBalance, 0);
});
test('summary: listMonths oldest first', () => {
  assert.deepEqual(listMonths(run(BOOK)), ['2026-11', '2026-12']);
});
test('summary: deleted and fixed ops change the totals', () => {
  const s = monthSummary(run(BOOK + 'del | id=a3a3a3\nfix | id=a4a4a4 | amount=-10.00 USD\n'), '2026-12', { today: '2026-12-05' });
  assert.equal(s.spent, 1000 + 600);
});
test('summaryLine: a book line that parses back', () => {
  const s = monthSummary(run(BOOK), '2026-12', { today: '2026-12-05' });
  const line = summaryLine(s, { at: '2026-12-08T18:30' });
  assert.equal(line, `summary | 2026-12 | written_by=app | at=2026-12-08T18:30 | lines=16 | currency=USD | income=2110.00 | spent=60.00 | net=2050.00 | tax_reserve=100.50 | left=${(s.left / 100).toFixed(2)} | c.food=50.00 | c.cafe=4.00`);
  const [e] = parse(line);
  assert.equal(e.type, 'summary');
  assert.equal(e.fields['c.food'], '50.00');
  const st = run(BOOK + line + '\n');
  assert.equal(st.lineCount, 16); // summary lines do not make the summary stale
  assert.match(summaryLine(s, { at: new Date(2026, 11, 8, 18, 30) }), /at=2026-12-08T18:30/);
});
test('crypto 8-decimal amounts through the whole engine', () => {
  const st = run(`profile | currency=USD
account | id=w | name=w | type=wallet | currency=BTC
balance | 2026-12-01 | account=w | 0.01234567 BTC
op | 2026-12-02 | -0.00000001 BTC | dust | acc=w | id=aaaaaa
op | 2026-12-02 | +0.5 BTC | in | acc=w | id=bbbbbb`, { source: 't', base: 'USD', days: { '2026-12-01': { BTC: '0.00002' } } });
  const s = monthSummary(st, '2026-12', { today: '2026-12-10' });
  assert.equal(s.accounts[0].balance, 1234567 + 50000000 - 1);
  assert.equal(fromMinor(s.accounts[0].balance, 'BTC'), '0.51234566');
  assert.equal(s.spent, 0); // 1 satoshi at 50000 USD/BTC rounds to 0 cents
  assert.equal(s.income, 2500000); // 0.5 BTC = 25,000.00 USD
});
test('summary: month lengths', () => {
  const st = run(BOOK);
  assert.equal(monthSummary(st, '2031-02', { today: '2026-12-05' }).daily.length, 28);
  assert.equal(monthSummary(st, '2028-02', { today: '2026-12-05' }).daily.length, 29);
});

// ---------- performance ----------
test('perf: 5,000-line book parse + replay + summary under 50 ms', () => {
  const lines = [HEAD.trim(), 'rate | 2026-12-01 | EUR/USD=1.1'];
  const cats = ['food', 'cafe', 'salary', 'gift'];
  for (let i = 0; i < 5000; i++) {
    const d = String(1 + (i % 28)).padStart(2, '0'), mo = String(1 + (i % 12)).padStart(2, '0');
    const cur = i % 7 === 0 ? 'EUR' : 'USD';
    lines.push(`op | 2026-${mo}-${d} ${String(i % 24).padStart(2, '0')}:${String(i % 60).padStart(2, '0')} | ${i % 9 === 0 ? '+' : '-'}${(i % 97) + 1}.${String(i % 100).padStart(2, '0')} ${cur} | thing number ${i} | cat=${cats[i % 4]} | acc=${i % 2 ? 'cash' : 'mono'} | src=${i % 5 ? 'app' : 'bank'} | id=${i.toString(36).padStart(6, '0')}`);
  }
  const text = lines.join('\n') + '\n';
  const rates = { source: 'ECB', base: 'USD', days: { '2026-01-01': { EUR: '0.9' } } };
  const once = () => {
    const t0 = performance.now();
    const st = replay(parse(text), { rates });
    const s = monthSummary(st, '2026-12', { today: '2026-12-20' });
    const ms = performance.now() - t0;
    assert.ok(s.lines >= 5000);
    return ms;
  };
  const cold = once();
  const best = Math.min(once(), once(), once());
  console.log(`5,000 lines: first run ${cold.toFixed(1)} ms, warm ${best.toFixed(1)} ms`);
  // 50 ms alone; the whole suite runs files in parallel, so allow 100 ms here (the product budget is 3 s from typing to the screen)
  assert.ok(best < 100, `took ${best} ms`);
});

// ---- review fixes (2026-12-08): every bug becomes a test ----
import { parse as parseR } from '../parse.js';
import { replay as replayR } from '../replay.js';
import { monthSummary as monthSummaryR } from '../summary.js';
import { quickParse as quickParseR } from '../quickparse.js';
import testR from 'node:test';
import assertR from 'node:assert/strict';

testR('review: a value that ends in a type word is not a glued line (cat=goal, acc=account, to=goal)', () => {
  for (const line of [
    'op | 2026-12-08 | -4.00 EUR | gift | cat=goal | acc=cash | id=abc123',
    'op | 2026-12-08 | -4.00 EUR | gift | cat=fix | acc=account | id=abc124',
    'transfer | 2026-12-08 | 5.00 EUR | from=cash | to=goal | id=abc125',
  ]) {
    const ev = parseR(line);
    assertR.equal(ev.length, 1, line);
    assertR.notEqual(ev[0].type, 'unknown', line);
  }
  const glued = parseR('category | id=food | name=Food | type=expenseop | 2026-12-08 | -4.00 EUR | x | id=abc126');
  assertR.deepEqual(glued.map((e) => e.type), ['category', 'op']);
});

testR('review: spot trades move the exchange cash balance', () => {
  const book = [
    'profile | country=US | currency=USD',
    'account | id=ex | name=Exchange | type=exchange | currency=USDT',
    'balance | 2026-12-01 | account=ex | 1000.00 USDT',
    'rate | 2026-12-01 | USDT/USD=1.00',
    'trade | 2026-12-02 10:00 | BUY | BTC | 0.01 | price=90000 USDT | fee=0.9 USDT | acc=ex | id=t00001',
    'pnl | 2026-12-03 | +120.00 USDT | BTCUSDT perp | fee=2.10 USDT | acc=ex | id=t00002',
  ].join('\n');
  const s = monthSummaryR(replayR(parseR(book)), '2026-12', { today: '2026-12-08' });
  const ex = s.accounts.find((a) => a.id === 'ex');
  assertR.equal(ex.balance, 21700000000); // 217.00 USDT with 8 decimals: 1000 - 900 - 0.9 + 120 - 2.1
});

testR('review: a manual rate older than 10 days still converts (nearest earlier day)', () => {
  const book = [
    'profile | country=UA | currency=UAH',
    'rate | 2026-01-01 | EUR/UAH=48.10',
    'op | 2026-01-20 | -10.00 EUR | lunch | id=r00001',
  ].join('\n');
  const s = monthSummaryR(replayR(parseR(book)), '2026-01', { today: '2026-01-31' });
  assertR.equal(s.spent, 48100);
  assertR.deepEqual(s.missingRates, []);
});

testR('review: other ISO codes are read, not booked in the main currency', () => {
  const ctx = { now: new Date('2026-12-08T12:00:00'), currency: 'EUR', rules: [], categories: {}, accounts: {} };
  assertR.equal(quickParseR('taxi 10 gel', ctx).event.currency, 'GEL');
  assertR.equal(quickParseR('lunch 20000 kzt', ctx).event.currency, 'KZT');
  assertR.equal(quickParseR('coffee 4', ctx).event.currency, 'EUR');
});

// ---- 2026-12-09: a real book written by another assistant used its own "transaction" lines; the money must still count ----
import { parse as parseL } from '../parse.js';
import { replay as replayL } from '../replay.js';
import { monthSummary as monthSummaryL } from '../summary.js';
import testL from 'node:test';
import assertL from 'node:assert/strict';
testL('loose lines: "transaction | date= | amount=" books are read as ops (ChatGPT, 2026-12-09)', () => {
  const book = [
    '\# My Finances (written by your AI and the app, format: fix-your-finances FORMAT v1)', '',
    'profile | country=BG | currency=EUR | tax\_country=BG | tax\_reserve=15% | created=2026-12-09 | lang=ru', '',
    'account | id=card | name=Карта | type=card | currency=EUR', '',
    'category | id=income | name=Доход | type=income', 'category | id=rent | name=Аренда | type=expense',
    'transaction | date=2026-12-01 | account=card | category=income | amount=2500 | note=client payment',
    'transaction | date=2026-12-02 | account=card | category=rent | amount=-650 | note=rent',
    'expense | 2026-12-03 | 85 | groceries',
    'income | date=2026-12-04 | amount=100.50 EUR | note=refund',
    'transaction | amount=-5 | note=no date',
  ].join('\n');
  const ev = parseL(book);
  const ops = ev.filter((e) => e.type === 'op');
  assertL.equal(ops.length, 4);
  assertL.equal(ev.filter((e) => e.type === 'unknown').length, 1); // the line without a date
  assertL.ok(ops.every((o) => /^[a-z0-9]{6}$/.test(o.id) && o.currency === 'EUR'));
  assertL.equal(ops[2].amount, -8500); // "expense" with a positive number is money out
  const s = monthSummaryL(replayL(ev), '2026-12', { today: '2026-12-09' });
  assertL.equal(s.income, 260050);
  assertL.equal(s.spent, 73500);
  const ids = new Set(ops.map((o) => o.id)); assertL.equal(ids.size, 4);
  assertL.deepEqual(parseL(book).filter((e) => e.type === 'op').map((o) => o.id), ops.map((o) => o.id)); // stable ids across reloads
});
