// Money: integers in minor units only. BigInt for anything that multiplies or converts. Half-even rounding.
const ZERO = new Set('JPY KRW VND CLP ISK UGX PYG RWF XAF XOF XPF DJF GNF KMF VUV BIF'.split(' '));
const THREE = new Set('BHD KWD OMR JOD TND IQD LYD'.split(' '));
const CRYPTO = new Set(('BTC ETH SOL USDT USDC DAI BNB XRP ADA DOGE TON TRX LTC DOT AVAX MATIC POL LINK ARB OP ATOM NEAR XLM BCH ETC FDUSD').split(' '));
const STABLE = new Set('USDT USDC DAI FDUSD'.split(' '));

const up = (c) => String(c == null ? '' : c).trim().toUpperCase();

export function isCrypto(currency) {
  const c = up(currency);
  return CRYPTO.has(c) || c.length >= 4;
}

/** Minor-unit digits: ISO table for fiat (JPY 0, BHD 3, default 2), 8 for crypto. */
export function decimals(currency) {
  const c = up(currency);
  if (ZERO.has(c)) return 0;
  if (THREE.has(c)) return 3;
  if (CRYPTO.has(c) || c.length >= 4) return 8;
  return 2;
}

const P10 = [1n];
export function pow10(n) {
  while (P10.length <= n) P10.push(P10[P10.length - 1] * 10n);
  return P10[n];
}

/** BigInt n / d rounded half-even (d > 0 or < 0). */
export function divHalfEven(n, d) {
  if (d < 0n) { n = -n; d = -d; }
  const neg = n < 0n;
  if (neg) n = -n;
  let q = n / d;
  const twice = (n % d) * 2n;
  if (twice > d || (twice === d && (q & 1n) === 1n)) q += 1n;
  return neg ? -q : q;
}

// "-12.345" -> { neg, int:'12', frac:'345' }
function splitDec(value) {
  let s;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new Error('bad amount: ' + value);
    s = String(value);
    if (/e/i.test(s)) s = value.toFixed(20).replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '');
  } else if (typeof value === 'bigint') {
    s = value.toString();
  } else s = String(value == null ? '' : value);
  s = s.trim();
  const m = /^([+-])?(\d*)(?:\.(\d*))?$/.exec(s);
  if (!m || (!m[2] && !m[3])) throw new Error('bad amount: ' + JSON.stringify(value));
  return { neg: m[1] === '-', int: m[2] || '0', frac: m[3] || '' };
}

/** "4.50","EUR" -> 450. Half-even past the scale. Throws on garbage. */
export function toMinor(value, currency) {
  const d = decimals(currency);
  const { neg, int, frac } = splitDec(value);
  const keep = (frac + '0'.repeat(d)).slice(0, d);
  const rest = frac.slice(d);
  let digits = int + keep;
  let up1 = false;
  if (rest) {
    const c = rest.charCodeAt(0) - 48;
    if (c > 5) up1 = true;
    else if (c === 5) {
      if (/[1-9]/.test(rest.slice(1))) up1 = true;
      else up1 = (digits.charCodeAt(digits.length - 1) - 48) % 2 === 1;
    }
  }
  let n;
  if (digits.length <= 15) { n = Number(digits); if (up1) n += 1; }
  else { let b = BigInt(digits); if (up1) b += 1n; n = Number(b); }
  return neg ? -n || 0 : n;
}

/** 450,"EUR" -> "4.50"; -1 -> "-0.01". */
export function fromMinor(minor, currency) {
  const d = decimals(currency);
  let n = typeof minor === 'bigint' ? minor : BigInt(Math.round(Number(minor) || 0));
  const neg = n < 0n;
  if (neg) n = -n;
  let s = n.toString();
  if (d > 0) {
    s = s.padStart(d + 1, '0');
    s = s.slice(0, s.length - d) + '.' + s.slice(s.length - d);
  }
  return (neg ? '-' : '') + s;
}

/** Exact decimal multiply of two decimal strings. Result is a trimmed decimal string. */
export function mulDec(aDec, bDec) {
  const a = splitDec(aDec), b = splitDec(bDec);
  const scale = a.frac.length + b.frac.length;
  let n = BigInt(a.int + a.frac) * BigInt(b.int + b.frac);
  let s = n.toString();
  if (scale) {
    s = s.padStart(scale + 1, '0');
    let f = s.slice(s.length - scale).replace(/0+$/, '');
    s = s.slice(0, s.length - scale) + (f ? '.' + f : '');
  }
  return (a.neg !== b.neg && n !== 0n ? '-' : '') + s;
}

function group(intStr) { return intStr.replace(/\B(?=(\d{3})+(?!\d))/g, ','); }

function compactNum(abs) {
  const units = [[1e9, 'B'], [1e6, 'M'], [1e3, 'k']];
  for (const [v, u] of units) {
    if (abs >= v) {
      let x = Math.round((abs / v) * 10) / 10;
      if (x >= 1000 && u !== 'B') continue; // 999.95k -> 1M
      return String(x).replace(/\.0$/, '') + u;
    }
  }
  return null;
}

/** formatMoney(minor, cur, { sign, compact, locale }) -> "€4.50", "+$1,200.00", "$12.4k", "0.0100 BTC". */
export function formatMoney(minor, currency, opts = {}) {
  const { sign = false, compact = false, locale = 'en-US' } = opts;
  const cur = up(currency);
  const n = Number(minor) || 0;
  const neg = n < 0;
  const plus = sign && n > 0;
  const pre = neg ? '-' : plus ? '+' : '';
  const dec = decimals(cur);
  const absMinor = neg ? -n : n;
  const major = absMinor / 10 ** dec;
  if (isCrypto(cur)) {
    const full = fromMinor(absMinor, cur);
    let [i, f = ''] = full.split('.');
    let body;
    if (compact && major >= 1000) body = compactNum(major);
    else {
      const min = STABLE.has(cur) ? 2 : 4;
      f = f.replace(/0+$/, '');
      if (f.length < min) f = f.padEnd(min, '0');
      body = group(i) + '.' + f;
    }
    return `${pre}${body} ${cur}`;
  }
  let nf;
  const mk = (o) => new Intl.NumberFormat(locale, { style: 'currency', currency: cur, currencyDisplay: 'narrowSymbol', ...o });
  try {
    if (compact && major >= 1000) {
      const c = compactNum(major);
      nf = mk({ minimumFractionDigits: 0, maximumFractionDigits: 0 });
      let done = false;
      let out = '';
      for (const p of nf.formatToParts(0)) {
        if (['integer', 'group', 'decimal', 'fraction'].includes(p.type)) { if (!done) { out += c; done = true; } }
        else out += p.value;
      }
      return pre + out;
    }
    nf = mk(compact ? { minimumFractionDigits: 0, maximumFractionDigits: dec } : { minimumFractionDigits: dec, maximumFractionDigits: dec });
    return pre + nf.format(absMinor === 0 ? 0 : Number(fromMinor(absMinor, cur)));
  } catch (e) {
    return `${pre}${group(fromMinor(absMinor, cur).split('.')[0])}${dec ? '.' + fromMinor(absMinor, cur).split('.')[1] : ''} ${cur}`;
  }
}
