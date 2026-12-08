// FIFO lot matching with exact decimal math (BigInt). Self-contained.
// fifo(trades) -> { realized, open }

const S = 18n; // internal scale of quantities and prices: 10^18
const ONE = 10n ** S;
const ZERO_DEC = new Set(['JPY', 'KRW', 'VND', 'CLP', 'ISK', 'UGX', 'XAF', 'XOF', 'PYG', 'RWF', 'KMF', 'DJF', 'GNF', 'VUV']);
const THREE_DEC = new Set(['BHD', 'KWD', 'OMR', 'JOD', 'TND', 'IQD', 'LYD']);
const FIAT = new Set(('USD EUR GBP UAH INR BGN CHF CAD AUD NZD PLN CZK SEK NOK DKK HUF RON TRY RUB CNY HKD SGD ' +
  'MXN BRL ZAR ILS AED SAR QAR THB MYR IDR PHP TWD ARS COP PEN UYU KZT GEL BYN MDL RSD HRK AMD AZN EGP NGN KES ' +
  'PKR BDT LKR MAD DZD').split(' '));

/** Decimals of a currency: fiat by ISO table (JPY 0, default 2), crypto incl. stablecoins 8. */
export function decimalsOf(cur) {
  const c = String(cur || '').toUpperCase();
  if (ZERO_DEC.has(c)) return 0;
  if (THREE_DEC.has(c)) return 3;
  if (FIAT.has(c)) return 2;
  return 8;
}

/** Parse a decimal string/number into a BigInt scaled by 10^18 (extra digits truncated). */
export function parseDec(v) {
  let s = String(v ?? '0').trim().replace(/,/g, '');
  if (/e/i.test(s)) s = Number(s).toFixed(18);
  let neg = false;
  if (s[0] === '-') { neg = true; s = s.slice(1); } else if (s[0] === '+') s = s.slice(1);
  if (!/^\d*\.?\d*$/.test(s) || s === '' || s === '.') throw new Error('bad decimal: ' + v);
  const [i, f = ''] = s.split('.');
  const n = BigInt(i || '0') * ONE + BigInt((f + '0'.repeat(18)).slice(0, 18));
  return neg ? -n : n;
}

/** BigInt scaled 10^18 -> trimmed decimal string. */
export function fmtDec(n) {
  const neg = n < 0n;
  if (neg) n = -n;
  const i = n / ONE;
  const f = (n % ONE).toString().padStart(18, '0').replace(/0+$/, '');
  return (neg ? '-' : '') + i.toString() + (f ? '.' + f : '');
}

function divHalfEven(n, d) {
  if (d < 0n) { n = -n; d = -d; }
  const neg = n < 0n;
  if (neg) n = -n;
  let q = n / d;
  const r = n % d;
  const twice = r * 2n;
  if (twice > d || (twice === d && (q & 1n) === 1n)) q += 1n;
  return neg ? -q : q;
}

// value scaled 10^36 -> minor units of currency (half-even)
function toMinor36(v, cur) {
  return Number(divHalfEven(v, 10n ** (36n - BigInt(decimalsOf(cur)))));
}
// value scaled 10^18 (major units) -> minor units
function toMinor18(v, cur) {
  return Number(divHalfEven(v, 10n ** (18n - BigInt(decimalsOf(cur)))));
}

function dayNum(d) {
  const [y, m, dd] = String(d).slice(0, 10).split('-').map(Number);
  return Math.round(Date.UTC(y, m - 1, dd) / 86400000);
}

function keyOf(t, i) {
  return [String(t.date || ''), t.time || '00:00', String(i).padStart(9, '0')].join(' ');
}

function defaultClass(t) {
  return t.class || 'crypto';
}

export function fifo(trades) {
  const list = (trades || [])
    .map((t, i) => ({ t, i }))
    .filter(({ t }) => t && (t.side === 'BUY' || t.side === 'SELL'))
    .sort((a, b) => (keyOf(a.t, a.i) < keyOf(b.t, b.i) ? -1 : 1));

  const lotsByAsset = new Map();
  const realized = [];

  for (const { t } of list) {
    const asset = t.asset;
    const qty = parseDec(t.qty);
    if (qty <= 0n) continue;
    const price = parseDec(t.price ? t.price.value : '0');
    const qcur = t.price ? t.price.currency : 'USD';
    const gross = qty * price; // scale 36
    let feeQuote = 0n; // scale 36
    let feeAssetQty = 0n; // scale 18
    let feeOther = null; // { amt: scale 18, currency }
    if (t.fee && t.fee.value != null && String(t.fee.value) !== '' && parseDec(t.fee.value) !== 0n) {
      const f = parseDec(t.fee.value);
      const fc = t.fee.currency;
      if (fc === qcur) feeQuote = f * ONE;
      else if (fc === asset) feeAssetQty = f;
      else feeOther = { amt: f, currency: fc };
    }

    if (!lotsByAsset.has(asset)) lotsByAsset.set(asset, []);
    const lots = lotsByAsset.get(asset);

    if (t.side === 'BUY') {
      const lotQty = qty - feeAssetQty;
      if (lotQty <= 0n) continue;
      lots.push({
        id: t.id, date: t.date, time: t.time || null, asset, class: defaultClass(t), acc: t.acc,
        qty: lotQty, cost: gross + feeQuote, cur: qcur,
        feeOther: feeOther ? { amt: feeOther.amt, currency: feeOther.currency } : null,
      });
      continue;
    }

    // SELL
    let net = gross - feeQuote;
    if (feeAssetQty) net -= feeAssetQty * price; // fee paid in the asset, valued at the sale price
    let remaining = qty;
    let remNet = net;
    let remFeeOther = feeOther ? feeOther.amt : 0n;
    const cls = defaultClass(t);

    const push = (portion, lot) => {
      // share of the sale for this portion (last portion takes the remainder)
      const last = portion === remaining;
      const shareNet = last ? remNet : (remNet * portion) / remaining;
      const shareFeeO = last ? remFeeOther : (remFeeOther * portion) / remaining;
      remNet -= shareNet;
      remFeeOther -= shareFeeO;
      remaining -= portion;
      const e = {
        asset, class: lot ? lot.class : cls, sellId: t.id, buyId: lot ? lot.id : null,
        buyDate: lot ? lot.date : null, sellDate: t.date, qty: fmtDec(portion),
        proceeds: { minor: toMinor36(shareNet, qcur), currency: qcur },
        holdingDays: lot ? Math.max(0, dayNum(t.date) - dayNum(lot.date)) : 0,
      };
      const feesOther = [];
      if (feeOther && shareFeeO) feesOther.push({ minor: toMinor18(shareFeeO, feeOther.currency), currency: feeOther.currency });
      if (lot) {
        const costExact = lot.qty === portion ? lot.cost : (lot.cost * portion) / lot.qty;
        let lotFeeO = null;
        if (lot.feeOther) {
          lotFeeO = lot.qty === portion ? lot.feeOther.amt : (lot.feeOther.amt * portion) / lot.qty;
          lot.feeOther.amt -= lotFeeO;
          const cur = lot.feeOther.currency;
          const ex = feesOther.find((x) => x.currency === cur);
          const m = toMinor18(lotFeeO, cur);
          if (ex) ex.minor += m; else feesOther.push({ minor: m, currency: cur });
        }
        lot.cost -= costExact;
        lot.qty -= portion;
        e.cost = { minor: toMinor36(costExact, lot.cur), currency: lot.cur };
      } else {
        e.cost = { minor: 0, currency: qcur };
        e.unmatched = true;
      }
      if (e.cost.currency === qcur) e.gain = { minor: e.proceeds.minor - e.cost.minor, currency: qcur };
      else { e.gain = null; e.mixedCurrency = true; }
      if (feesOther.length) { e.feeOther = feesOther[0]; e.feesOther = feesOther; }
      realized.push(e);
    };

    while (remaining > 0n && lots.length) {
      const lot = lots[0];
      const portion = lot.qty <= remaining ? lot.qty : remaining;
      push(portion, lot);
      if (lot.qty === 0n) lots.shift();
    }
    if (remaining > 0n) push(remaining, null);
  }

  const open = [];
  for (const lots of lotsByAsset.values()) {
    for (const l of lots) {
      if (l.qty <= 0n) continue;
      const o = {
        asset: l.asset, class: l.class, buyId: l.id, buyDate: l.date, acc: l.acc,
        qty: fmtDec(l.qty), cost: { minor: toMinor36(l.cost, l.cur), currency: l.cur },
      };
      if (l.feeOther && l.feeOther.amt) o.feeOther = { minor: toMinor18(l.feeOther.amt, l.feeOther.currency), currency: l.feeOther.currency };
      open.push(o);
    }
  }
  open.sort((a, b) => (a.buyDate < b.buyDate ? -1 : a.buyDate > b.buyDate ? 1 : 0));
  return { realized, open };
}

export default fifo;
