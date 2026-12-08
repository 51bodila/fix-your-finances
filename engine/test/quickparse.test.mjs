import test from 'node:test';
import assert from 'node:assert/strict';
import { quickParse } from '../quickparse.js';

// Tuesday 2026-12-08 18:20 local
const now = new Date(2026, 11, 8, 18, 20);
const categories = [
  { id: 'food', name: 'Food', type: 'expense' },
  { id: 'cafe', name: 'Cafe & coffee', type: 'expense' },
  { id: 'transport', name: 'Transport', type: 'expense' },
  { id: 'rent', name: 'Rent', type: 'expense' },
  { id: 'groceries', name: 'Groceries', type: 'expense' },
  { id: 'car', name: 'Car', type: 'expense' },
  { id: 'health', name: 'Health', type: 'expense' },
  { id: 'sport', name: 'Sport', type: 'expense' },
  { id: 'subs', name: 'Subscriptions', type: 'expense' },
  { id: 'phone', name: 'Phone', type: 'expense' },
  { id: 'gifts', name: 'Gifts', type: 'expense' },
  { id: 'clothes', name: 'Clothes', type: 'expense' },
  { id: 'bars', name: 'Bars', type: 'expense' },
  { id: 'internet', name: 'Internet', type: 'expense' },
  { id: 'utilities', name: 'Utilities', type: 'expense' },
  { id: 'restaurants', name: 'Restaurants', type: 'expense' },
  { id: 'pets', name: 'Pets', type: 'expense' },
  { id: 'salary', name: 'Salary', type: 'income' },
  { id: 'freelance', name: 'Freelance', type: 'income' },
  { id: 'refunds', name: 'Refunds', type: 'income' },
];
const accounts = [
  { id: 'mono', name: 'monobank black', type: 'card', currency: 'UAH' },
  { id: 'cash', name: 'Cash', type: 'cash', currency: 'UAH' },
  { id: 'revolut', name: 'Revolut', type: 'card', currency: 'EUR' },
];
const rules = [
  { match: 'coffee', category: 'cafe' },
  { match: 'coffee beans', category: 'groceries' },
  { match: 'netflix', category: 'subs' },
  { match: 'dog', category: 'pets' },
  { match: 'dog', category: 'food' }, // later rule wins on ties
  { match: 'gas station', category: 'car', acc: 'cash' },
];
const ctx = { now, currency: 'USD', rules, categories, accounts, defaultAcc: '' };

function q(text, c = ctx) {
  return quickParse(text, c);
}

// [phrase, expected fields]; checked fields: amount, currency, cat, date, acc, desc, needsCategory, matched, time
const CASES = [
  // --- CONTRACT examples
  ['coffee 4', { amount: -400, currency: 'USD', cat: 'cafe', date: '2026-12-08', time: '18:20', matched: 'rule', desc: 'coffee' }],
  ['4 coffee', { amount: -400, cat: 'cafe', desc: 'coffee' }],
  ['taxi 120 uah', { amount: -12000, currency: 'UAH', cat: 'transport', matched: 'category', desc: 'taxi' }],
  ['4$ coffee', { amount: -400, currency: 'USD', cat: 'cafe' }],
  ['$4.50 coffee', { amount: -450, currency: 'USD', cat: 'cafe' }],
  ['€4 lunch', { amount: -400, currency: 'EUR', cat: 'restaurants', desc: 'lunch' }],
  ['+1200 client', { amount: 120000, currency: 'USD', cat: 'freelance', desc: 'client' }],
  ['yesterday taxi 8', { amount: -800, date: '2026-12-07', time: null, cat: 'transport', desc: 'taxi' }],
  ['lunch 12 yesterday', { amount: -1200, date: '2026-12-07', cat: 'restaurants', desc: 'lunch' }],
  ['4,50 coffee', { amount: -450, cat: 'cafe' }],
  ['1 200 rent', { amount: -120000, cat: 'rent', desc: 'rent' }],
  ['1k rent', { amount: -100000, cat: 'rent' }],
  ['coffee 4 cash', { amount: -400, acc: 'cash', cat: 'cafe', desc: 'coffee' }],
  ['кофе 4', { amount: -400, cat: 'cafe', desc: 'кофе' }],
  ['вчера такси 120 грн', { amount: -12000, currency: 'UAH', date: '2026-12-07', cat: 'transport', desc: 'такси' }],
  ['+1200 клиент', { amount: 120000, cat: 'freelance' }],
  ['обід 150', { amount: -15000, cat: 'restaurants', desc: 'обід' }],
  ['продукты 1к', { amount: -100000, cat: 'groceries', desc: 'продукты' }],
  ['4 eur', { amount: -400, currency: 'EUR' }],
  ['10 usd', { amount: -1000, currency: 'USD' }],
  ['120 uah', { amount: -12000, currency: 'UAH' }],
  ['coffee 4 евро', { amount: -400, currency: 'EUR' }],
  ['coffee 4 долл', { amount: -400, currency: 'USD', cat: 'cafe' }],
  // --- amount forms
  ['coffee 4.5', { amount: -450, cat: 'cafe' }],
  ['coffee 4.50', { amount: -450 }],
  ['coffee 4,5', { amount: -450 }],
  ['rent 1,200', { amount: -120000, cat: 'rent' }],
  ['rent 1.200,50', { amount: -120050, cat: 'rent' }],
  ['rent 1 200,50', { amount: -120050 }],
  ['rent 1,200.50', { amount: -120050 }],
  ['rent 1.200', { amount: -120000 }],
  ['rent 12 500', { amount: -1250000 }],
  ['rent 1.2k', { amount: -120000 }],
  ['rent 1,5к', { amount: -150000 }],
  ['rent 2к', { amount: -200000 }],
  ['rent 1K', { amount: -100000 }],
  ['rent 0.5k', { amount: -50000 }],
  ['coffee 0.99', { amount: -99 }],
  ['coffee 0,99', { amount: -99 }],
  ['coffee 100', { amount: -10000 }],
  ['coffee 3.999', { amount: -399900, desc: 'coffee' }],
  ['coffee 3.14159', { amount: -314 }],
  ['coffee $4', { amount: -400, currency: 'USD' }],
  ['coffee 4$', { amount: -400, currency: 'USD' }],
  ['coffee €4', { amount: -400, currency: 'EUR' }],
  ['coffee 4€', { amount: -400, currency: 'EUR' }],
  ['coffee £4', { amount: -400, currency: 'GBP' }],
  ['coffee 4£', { amount: -400, currency: 'GBP' }],
  ['coffee ₴120', { amount: -12000, currency: 'UAH' }],
  ['coffee 120₴', { amount: -12000, currency: 'UAH' }],
  ['coffee 120грн', { amount: -12000, currency: 'UAH' }],
  ['coffee 120 грн.', { amount: -12000, currency: 'UAH' }],
  ['coffee 4 euro', { amount: -400, currency: 'EUR' }],
  ['coffee 4 euros', { amount: -400, currency: 'EUR' }],
  ['coffee 4 євро', { amount: -400, currency: 'EUR' }],
  ['coffee 4 фунта', { amount: -400, currency: 'GBP' }],
  ['coffee 4 фунт', { amount: -400, currency: 'GBP' }],
  ['coffee 4 pounds', { amount: -400, currency: 'GBP' }],
  ['coffee 4 gbp', { amount: -400, currency: 'GBP' }],
  ['coffee 4 бакса', { amount: -400, currency: 'USD' }],
  ['coffee 4 баксов', { amount: -400, currency: 'USD' }],
  ['coffee 4 dollars', { amount: -400, currency: 'USD' }],
  ['coffee 4 долларов', { amount: -400, currency: 'USD' }],
  ['coffee 4 доларів', { amount: -400, currency: 'USD' }],
  ['coffee 4 гривні', { amount: -400, currency: 'UAH' }],
  ['coffee eur 4', { amount: -400, currency: 'EUR' }],
  ['coffee usd 4', { amount: -400, currency: 'USD' }],
  ['coffee 4 EUR', { amount: -400, currency: 'EUR' }],
  ['COFFEE 4 UAH', { amount: -400, currency: 'UAH', cat: 'cafe' }],
  ['coffee 4 pln', { amount: -400, currency: 'PLN' }],
  ['coffee 400 jpy', { amount: -400, currency: 'JPY' }],
  ['ramen ¥900', { amount: -900, currency: 'JPY' }],
  ['soju 5000 krw', { amount: -5000, currency: 'KRW' }],
  ['coffee 400 yen', { amount: -400, currency: 'JPY' }],
  ['buy 0.001 btc', { amount: -100000, currency: 'BTC' }],
  ['fee 12.5 usdt', { amount: -1250000000, currency: 'USDT' }],
  ['fee 1.5 eth', { amount: -150000000, currency: 'ETH' }],
  ['transfer 100 usdc', { amount: -10000000000, currency: 'USDC' }],
  ['coffee 4 cad', { amount: -400, currency: 'CAD' }],
  ['coffee 4 chf', { amount: -400, currency: 'CHF' }],
  ['coffee 4 rub', { amount: -400, currency: 'RUB' }],
  ['кофе 200 руб', { amount: -20000, currency: 'RUB' }],
  ['кофе 200₽', { amount: -20000, currency: 'RUB' }],
  ['кава 4 дол', { amount: -400 }],
  // --- sign and income words
  ['+1200 client payment', { amount: 120000, cat: 'freelance' }],
  ['+50 gift', { amount: 5000, cat: '', needsCategory: true }],
  ['+$100 refund', { amount: 10000, currency: 'USD', cat: 'refunds' }],
  ['coffee -4', { amount: -400 }],
  ['-4 coffee', { amount: -400 }],
  ['salary 3000', { amount: 300000, cat: 'salary', desc: 'salary' }],
  ['got paid 500', { amount: 50000, desc: 'got paid' }],
  ['received 20 from mom', { amount: 2000 }],
  ['invoice paid 800', { amount: 80000, cat: 'freelance' }],
  ['refund 15 shoes', { amount: 1500, cat: 'refunds' }],
  ['зарплата 30000 грн', { amount: 3000000, currency: 'UAH', cat: 'salary' }],
  ['зп 25000 грн', { amount: 2500000, currency: 'UAH', cat: 'salary' }],
  ['получил 500', { amount: 50000 }],
  ['отримав 500 євро', { amount: 50000, currency: 'EUR' }],
  ['клієнт 300', { amount: 30000, cat: 'freelance' }],
  ['клиент 300 usd', { amount: 30000, currency: 'USD', cat: 'freelance' }],
  ['возврат 20', { amount: 2000, cat: 'refunds' }],
  ['-200 salary advance', { amount: -20000 }],
  ['+200', { amount: 20000, desc: 'income' }],
  ['200', { amount: -20000, desc: 'expense' }],
  // --- dates
  ['coffee 4 today', { amount: -400, date: '2026-12-08', time: '18:20' }],
  ['сегодня кофе 4', { amount: -400, date: '2026-12-08' }],
  ['сьогодні кава 4', { amount: -400, date: '2026-12-08', cat: 'cafe' }],
  ['coffee 4 yesterday', { amount: -400, date: '2026-12-07', time: null }],
  ['вчера кофе 4', { date: '2026-12-07', cat: 'cafe', desc: 'кофе' }],
  ['вчора кава 4', { date: '2026-12-07', cat: 'cafe' }],
  ['позавчера такси 5', { date: '2026-12-06', cat: 'transport' }],
  ['позавчора таксі 5', { date: '2026-12-06', cat: 'transport' }],
  ['day before yesterday taxi 5', { date: '2026-12-06' }],
  ['coffee 4 3 days ago', { amount: -400, date: '2026-12-05' }],
  ['coffee 4 1 day ago', { date: '2026-12-07' }],
  ['coffee 4 2 дня назад', { amount: -400, date: '2026-12-06' }],
  ['кофе 4 5 дней назад', { amount: -400, date: '2026-12-03' }],
  ['кава 4 2 дні тому', { amount: -400, date: '2026-12-06' }],
  ['кава 4 10 днів тому', { amount: -400, date: '2026-11-28' }],
  ['coffee 4 1 week ago', { date: '2026-12-01' }],
  ['coffee 4 monday', { date: '2026-12-07' }],
  ['coffee 4 on friday', { date: '2026-12-04' }],
  ['coffee 4 tuesday', { date: '2026-12-08', time: '18:20' }],
  ['coffee 4 last tuesday', { date: '2026-12-01' }],
  ['coffee 4 wednesday', { date: '2026-12-02' }],
  ['coffee 4 sunday', { date: '2026-12-06' }],
  ['coffee 4 saturday', { date: '2026-12-05' }],
  ['coffee 4 thursday', { date: '2026-12-03' }],
  ['кофе 4 в пятницу', { date: '2026-12-04', desc: 'кофе' }],
  ['кофе 4 в понедельник', { date: '2026-12-07' }],
  ['кава 4 у п\'ятницю', { date: '2026-12-04' }],
  ['кава 4 в неділю', { date: '2026-12-06' }],
  ['кофе 4 в субботу', { date: '2026-12-05' }],
  ['кофе 4 в среду', { date: '2026-12-02' }],
  ['кава 4 у четвер', { date: '2026-12-03' }],
  ['кава 4 вівторок', { date: '2026-12-08' }],
  ['12.11 coffee 4', { amount: -400, date: '2026-11-12', time: null }],
  ['coffee 4 12/11', { amount: -400, date: '2026-11-12' }],
  ['coffee 4 12.11', { amount: -400, date: '2026-11-12' }],
  ['coffee 4 2026-11-12', { amount: -400, date: '2026-11-12' }],
  ['2026-11-12 coffee 4.50', { amount: -450, date: '2026-11-12' }],
  ['coffee 4 12.11.2025', { amount: -400, date: '2025-11-12' }],
  ['coffee 4 25/12', { date: '2025-12-25' }],
  ['coffee 4 08.12', { date: '2026-12-08', time: '18:20' }],
  ['coffee 4 1/1', { date: '2026-01-01' }],
  // --- accounts
  ['coffee 4 mono', { acc: 'mono' }],
  ['coffee 4 monobank', { acc: 'mono' }],
  ['coffee 4 card', { acc: 'mono', desc: 'coffee' }],
  ['кофе 4 карта', { acc: 'mono', desc: 'кофе' }],
  ['кава 4 картка', { acc: 'mono' }],
  ['кофе 4 наличка', { acc: 'cash', desc: 'кофе' }],
  ['кофе 4 наличные', { acc: 'cash' }],
  ['кава 4 готівка', { acc: 'cash' }],
  ['кава 4 кеш', { acc: 'cash' }],
  ['coffee 4 revolut', { acc: 'revolut' }],
  ['coffee 4 in cash', { acc: 'cash', desc: 'coffee' }],
  ['coffee 4', { acc: '' }],
  // --- categories / concepts
  ['gas station 40', { amount: -4000, cat: 'car', acc: 'cash', matched: 'rule' }],
  ['coffee beans 10', { amount: -1000, cat: 'groceries', matched: 'rule' }],
  ['dog 20', { amount: -2000, cat: 'food', matched: 'rule' }],
  ['netflix 15', { amount: -1500, cat: 'subs', matched: 'rule' }],
  ['latte 5', { cat: 'cafe', matched: 'category' }],
  ['uber 15', { cat: 'transport', matched: 'category' }],
  ['bolt 7', { cat: 'transport' }],
  ['такси 90', { cat: 'transport' }],
  ['таксі 90', { cat: 'transport' }],
  ['groceries 45', { cat: 'groceries' }],
  ['supermarket 45', { cat: 'groceries' }],
  ['продукти 300', { cat: 'groceries' }],
  ['dinner 30', { cat: 'restaurants' }],
  ['вечеря 500', { cat: 'restaurants' }],
  ['ресторан 900 грн', { cat: 'restaurants', currency: 'UAH' }],
  ['обед 200', { cat: 'restaurants' }],
  ['квартира 8000', { cat: 'rent' }],
  ['аренда 12000', { cat: 'rent' }],
  ['оренда 12000', { cat: 'rent' }],
  ['бензин 800', { cat: 'car' }],
  ['fuel 50', { cat: 'car' }],
  ['заправка 1000', { cat: 'car' }],
  ['pharmacy 12', { cat: 'health' }],
  ['аптека 250', { cat: 'health' }],
  ['gym 30', { cat: 'sport' }],
  ['спорт 500', { cat: 'sport' }],
  ['зал 400', { cat: 'sport' }],
  ['spotify 10', { cat: 'subs' }],
  ['подписка 5', { cat: 'subs' }],
  ['phone 20', { cat: 'phone' }],
  ['мобильный 150', { cat: 'phone' }],
  ['связь 150', { cat: 'phone' }],
  ['метро 8', { cat: 'transport' }],
  ['автобус 2', { cat: 'transport' }],
  ['проезд 15', { cat: 'transport' }],
  ['gift 25', { cat: 'gifts' }],
  ['подарок 500', { cat: 'gifts' }],
  ['одежда 1500', { cat: 'clothes' }],
  ['clothes 60', { cat: 'clothes' }],
  ['beer 5', { cat: 'bars' }],
  ['пиво 90', { cat: 'bars' }],
  ['bar 40', { cat: 'bars' }],
  ['internet 15', { cat: 'internet' }],
  ['коммуналка 3000', { cat: 'utilities' }],
  ['utilities 120', { cat: 'utilities' }],
  ['freelance 400', { amount: 40000, cat: 'freelance' }],
  ['sushi 25 friday', { cat: 'restaurants', date: '2026-12-04' }],
  ['xyzzy 10', { cat: '', needsCategory: true, matched: 'none', desc: 'xyzzy' }],
  ['dentist 100', { cat: 'health' }],
  ['Food 12', { cat: 'food', matched: 'category' }],
  ['Rent 700', { cat: 'rent' }],
  // --- misc
  ['  coffee   4  ', { amount: -400, desc: 'coffee' }],
  ['coffee for mom 4', { amount: -400, desc: 'coffee for mom' }],
  ['4', { amount: -400, desc: 'expense', needsCategory: true }],
  ['lunch with anna 18 eur yesterday cash', { amount: -1800, currency: 'EUR', date: '2026-12-07', acc: 'cash', desc: 'lunch with anna', cat: 'restaurants' }],
  ['coffee 4 at 5pm', { amount: -400 }],
  ['coffee 17:30 4', { amount: -400 }],
];

for (const [phrase, exp] of CASES) {
  test(JSON.stringify(phrase), () => {
    const r = q(phrase);
    assert.ok(r, 'expected a result');
    assert.equal(r.event.type, 'op');
    assert.equal(r.event.src, 'app');
    assert.equal(r.event.id, '');
    assert.ok(Number.isInteger(r.event.amount));
    assert.match(r.event.date, /^\d{4}-\d{2}-\d{2}$/);
    assert.ok(r.confidence >= 0 && r.confidence <= 1);
    const flat = { ...r.event, needsCategory: r.needsCategory, matched: r.matched };
    for (const [k, v] of Object.entries(exp)) assert.deepEqual(flat[k], v, `${k} of ${JSON.stringify(phrase)}`);
  });
}

test('case count', () => assert.ok(CASES.length >= 120, 'only ' + CASES.length));

test('null when there is no amount', () => {
  for (const s of ['', '   ', 'coffee', 'кофе', 'hello world', 'yesterday', '$', '+', 'coffee zero', '0', 'coffee 0']) {
    assert.equal(q(s), null, JSON.stringify(s));
  }
});

test('no categories in ctx -> needsCategory', () => {
  const r = quickParse('coffee 4', { now, currency: 'EUR' });
  assert.equal(r.event.cat, '');
  assert.equal(r.event.currency, 'EUR');
  assert.equal(r.needsCategory, true);
  assert.equal(r.matched, 'none');
});

test('categories and accounts as objects keyed by id', () => {
  const cats = Object.fromEntries(categories.map((c) => [c.id, c]));
  const accs = Object.fromEntries(accounts.map((a) => [a.id, a]));
  const r = quickParse('coffee 4 cash', { now, currency: 'USD', categories: cats, accounts: accs });
  assert.equal(r.event.cat, 'cafe');
  assert.equal(r.event.acc, 'cash');
});

test('defaultAcc used when no hint', () => {
  const r = q('coffee 4', { ...ctx, defaultAcc: 'mono' });
  assert.equal(r.event.acc, 'mono');
  const r2 = q('coffee 4 cash', { ...ctx, defaultAcc: 'mono' });
  assert.equal(r2.event.acc, 'cash');
});

test('rule longer match wins, later rule wins ties, rule beats dictionary', () => {
  assert.equal(q('coffee beans 9').event.cat, 'groceries');
  assert.equal(q('dog 9').event.cat, 'food');
  const r = quickParse('taxi 9', { now, categories, rules: [{ match: 'taxi', category: 'food' }] });
  assert.equal(r.event.cat, 'food');
  assert.equal(r.matched, 'rule');
  assert.ok(r.confidence > 0.9);
});

test('rule is case-insensitive', () => {
  assert.equal(q('NETFLIX 15').event.cat, 'subs');
});

test('time only for today', () => {
  assert.equal(q('coffee 4').event.time, '18:20');
  assert.equal(q('coffee 4 yesterday').event.time, null);
  const early = new Date(2026, 11, 8, 7, 5);
  assert.equal(q('coffee 4', { ...ctx, now: early }).event.time, '07:05');
});

test('date without year rolls back to last year when it would be in the future', () => {
  const jan = new Date(2027, 0, 5, 10, 0);
  assert.equal(q('coffee 4 25.12', { ...ctx, now: jan }).event.date, '2026-12-25');
  assert.equal(q('coffee 4 monday', { ...ctx, now: jan }).event.date, '2027-01-04');
});

test('income by word has lower confidence than by sign', () => {
  const a = q('+1200 client');
  const b = q('client 1200');
  assert.ok(b.confidence < a.confidence);
  assert.equal(b.event.amount, 120000);
});

test('amount is exact: no float drift', () => {
  assert.equal(q('x 0.07').event.amount, -7);
  assert.equal(q('x 1.15').event.amount, -115);
  assert.equal(q('x 19.99').event.amount, -1999);
  assert.equal(q('x 1234567.89').event.amount, -123456789);
  assert.equal(q('x 0.00000001 btc').event.amount, -1);
});

test('category type must match the sign', () => {
  // "salary" is an income category; an expense with that word and a minus sign must not map to it
  const r = q('-100 salary');
  assert.equal(r.event.amount, -10000);
  assert.notEqual(r.event.cat, 'salary');
});

test('fuzz: never throws, shape is stable', () => {
  let seed = 12345;
  const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  const pieces = ['coffee', 'кофе', '4', '1 200', '1,5к', '$', '€', '+', '-', '.', ',', '/', '12.11', '2026-02-31', 'yesterday', 'вчера',
    'cash', 'грн', 'usd', 'k', 'к', '\u0000', '😀', '999999999999999999999', '0.000000001', 'days ago', '3 days ago', 'monday', '   ', '\n', '(', ')', '[', '\\', '^', '*', 'ё', 'ǅ'];
  for (let i = 0; i < 3000; i++) {
    let s = '';
    const n = Math.floor(rnd() * 8);
    for (let j = 0; j < n; j++) s += pieces[Math.floor(rnd() * pieces.length)] + (rnd() < 0.7 ? ' ' : '');
    if (rnd() < 0.2) s = String.fromCharCode(...Array.from({ length: Math.floor(rnd() * 20) }, () => Math.floor(rnd() * 0xffff)));
    const r = q(s);
    if (r !== null) {
      assert.ok(Number.isSafeInteger(r.event.amount));
      assert.equal(typeof r.event.desc, 'string');
      assert.match(r.event.date, /^\d{4}-\d{2}-\d{2}$/);
    }
  }
  for (const bad of [undefined, null, 5, {}, [], NaN, () => 1]) {
    assert.equal(quickParse(bad, ctx), null);
  }
  assert.doesNotThrow(() => quickParse('coffee 4'));
  assert.doesNotThrow(() => quickParse('coffee 4', null));
  assert.doesNotThrow(() => quickParse('coffee 4', { now: 'x', categories: 5, accounts: [null, 1], rules: [null, {}, { match: 1 }] }));
  assert.doesNotThrow(() => quickParse('x'.repeat(100000) + ' 4', ctx));
});
