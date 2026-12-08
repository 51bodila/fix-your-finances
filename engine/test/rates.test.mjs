// app/lib/rates.js: what the dashboard downloads. Bug 2026-12-09: the demo book (which carries its own `rate` lines)
// still asked for dated rate files, and a missing jsDelivr version logged a 404 on every screen.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parse } from '../parse.js';
import { replay } from '../replay.js';
import { ratesNeeded, loadRates } from '../../app/lib/rates.js';
import fs from 'node:fs';

test('rates: the demo book needs no downloads (its rate lines cover every foreign line)', () => {
  const st = replay(parse(fs.readFileSync(new URL('../../demo/alex.txt', import.meta.url), 'utf8')));
  const need = ratesNeeded(st);
  assert.deepEqual(need.dates, []);
});

test('rates: a book without rate lines asks for the days of its foreign spends', () => {
  const st = replay(parse('profile | currency=USD\nop | 2026-09-10 | -4.00 EUR | coffee | id=a00001\nop | 2026-09-11 | -5.00 USD | lunch | id=a00002\n'));
  const need = ratesNeeded(st);
  assert.deepEqual(need.dates, ['2026-09-10']);
  assert.ok(need.currencies.includes('EUR'));
});

test('rates: the Pages mirror is tried first, a missing day just has no rate', async () => {
  const asked = [];
  const fetch = async (url) => { asked.push(url); return url.includes('pages.dev') ? { ok: true, json: async () => ({ usd: { eur: 0.9 } }) } : { ok: false }; };
  const t = await loadRates({ dates: ['2026-08-19'], currencies: ['USD', 'EUR'], fetch });
  assert.ok(asked[0].includes('2026-08-19.currency-api.pages.dev'));
  assert.equal(t.days['2026-08-19'].EUR, '0.9');
  assert.equal(asked.length, 1);
});
