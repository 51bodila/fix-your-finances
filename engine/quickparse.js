// quickparse.js: turn one typed phrase ("coffee 4", "вчера такси 120 грн") into an op event.
// Self-contained (no imports): browser and Node. No float math on money.

// ---------- currencies ----------
const SYMS = { '$': 'USD', '€': 'EUR', '£': 'GBP', '₴': 'UAH', '₽': 'RUB', '¥': 'JPY', '₩': 'KRW', '₹': 'INR', '₿': 'BTC' };
const SYM_CLASS = '[$€£₴₽¥₩₹₿]';
const WORDS = [
  ['USD', 'usd|us\\$|dollars?|bucks?|долл\\p{L}*|доллар\\p{L}*|долар\\p{L}*|бакс\\p{L}*'],
  ['EUR', 'eur|euros?|евр\\p{L}*|євро'],
  ['GBP', 'gbp|pounds?|quid|фунт\\p{L}*'],
  ['UAH', 'uah|грн|гривн\\p{L}*|гривен|гривень|hryvnias?'],
  ['RUB', 'rub|rubles?|руб\\p{L}*'],
  ['PLN', 'pln|zł|zloty|злот\\p{L}*'],
  ['JPY', 'jpy|yen|иен\\p{L}*|єн\\p{L}*'],
  ['KRW', 'krw'],
  ['INR', 'inr|rupees?|рупи\\p{L}*'],
  ['CHF', 'chf'], ['CAD', 'cad'], ['AUD', 'aud'], ['CNY', 'cny'], ['CZK', 'czk'],
  ['SEK', 'sek'], ['NOK', 'nok'], ['DKK', 'dkk'], ['HUF', 'huf'], ['RON', 'ron'],
  ['BGN', 'bgn'], ['BRL', 'brl'], ['MXN', 'mxn'], ['AED', 'aed'], ['THB', 'thb'],
  ['TRY', 'lira|лир\\p{L}*|tl'], ['GEL', 'gel|lari|лари'], ['KZT', 'kzt|tenge|тенге|тг'], ['RSD', 'rsd|dinars?|динар\\p{L}*'], ['MDL', 'mdl|лей|леи'], ['BYN', 'byn'], ['AMD', 'amd|драм\\p{L}*'], ['AZN', 'azn|манат\\p{L}*'], ['UZS', 'uzs|сум'], ['KGS', 'kgs|сом'], ['ILS', 'ils|shekels?|шекел\\p{L}*'], ['HKD', 'hkd'], ['SGD', 'sgd'], ['NZD', 'nzd'], ['ZAR', 'zar|rand'], ['IDR', 'idr|rupiah'], ['MYR', 'myr|ringgit'], ['VND', 'vnd|dong'], ['EGP', 'egp'], ['ARS', 'ars'], ['CLP', 'clp'], ['ISK', 'isk'], ['SAR', 'sar|riyals?'], ['QAR', 'qar'], ['KWD', 'kwd'], ['TWD', 'twd'], ['PKR', 'pkr'], ['NGN', 'ngn|naira'], ['KES', 'kes'], ['TON', 'toncoin'], ['TRX', 'trx|tron'], ['DAI', 'dai'], ['AVAX', 'avax'], ['DOT', 'polkadot'], ['LINK', 'chainlink'],
  ['BTC', 'btc|bitcoins?'], ['ETH', 'eth'], ['SOL', 'sol'], ['USDT', 'usdt|tether'],
  ['USDC', 'usdc'], ['BNB', 'bnb'], ['XRP', 'xrp'], ['ADA', 'ada'], ['DOGE', 'doge'], ['LTC', 'ltc'],
];
const CRYPTO = new Set(['BTC', 'ETH', 'SOL', 'USDT', 'USDC', 'BNB', 'XRP', 'ADA', 'DOGE', 'LTC', 'TON', 'TRX', 'DAI', 'AVAX', 'DOT', 'MATIC', 'LINK']);
const SUFFIX_WORD = WORDS.map(([c, s]) => [c, new RegExp('^\\s?(?:' + s + ')(?![\\p{L}\\d])', 'iu')]);
const PREFIX_WORD = WORDS.map(([c, s]) => [c, new RegExp('(?<![\\p{L}\\d])(?:' + s + ')\\s?$', 'iu')]);
const SUFFIX_SYM = new RegExp('^\\s?(' + SYM_CLASS + ')', 'u');
const PREFIX_SYM = new RegExp('(' + SYM_CLASS + ')\\s*$', 'u');
const SIGN_PREFIX = /(?<![\p{L}\d])([+\-−–])\s?$/u;

function decimalsOf(cur) {
  if (cur === 'JPY' || cur === 'KRW') return 0;
  if (CRYPTO.has(cur)) return 8;
  return 2;
}

// ---------- numbers ----------
const NUM_RE = new RegExp(
  '(?<![\\p{L}\\d.,:])(' +
    '\\d{1,3}(?:[ \\u00a0]\\d{3})+(?:[.,]\\d{1,2})?' +
    '|\\d{1,3}(?:,\\d{3})+(?:\\.\\d+)?' +
    '|\\d{1,3}(?:\\.\\d{3})+(?:,\\d+)?' +
    '|\\d+(?:[.,]\\d+)?' +
  ')(?!\\d)(?![.,]\\d)(?!:\\d)([kк](?![\\p{L}\\d]))?',
  'giu'
);

// "1.200,50" -> { int:'1200', frac:'50' }
function splitNumber(raw) {
  const s = raw.replace(/[  ]/g, '');
  const lastDot = s.lastIndexOf('.');
  const lastCom = s.lastIndexOf(',');
  let dec = null;
  if (lastDot >= 0 && lastCom >= 0) dec = lastDot > lastCom ? '.' : ',';
  else {
    const sep = lastDot >= 0 ? '.' : lastCom >= 0 ? ',' : null;
    if (sep) {
      const parts = s.split(sep);
      if (parts.length > 2) dec = null;
      else if (parts[1].length === 3 && parts[0].length >= 1 && parts[0].length <= 3 && !parts[0].startsWith('0')) dec = null;
      else dec = sep;
    }
  }
  if (!dec) return { int: s.replace(/[.,]/g, ''), frac: '' };
  const i = s.lastIndexOf(dec);
  return { int: s.slice(0, i).replace(/[.,]/g, ''), frac: s.slice(i + 1) };
}

function toMinorExact(int, frac, dec) {
  let digits = (int || '0') + (frac + '0'.repeat(dec)).slice(0, dec);
  let n = BigInt(digits || '0');
  if (frac.length > dec && frac[dec] >= '5') n += 1n;
  const v = Number(n);
  return Number.isSafeInteger(v) ? v : null;
}

// ---------- dates ----------
const pad = (n) => String(n).padStart(2, '0');
const ymd = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const L = '(?<![\\p{L}\\d])';
const R = '(?![\\p{L}\\d])';
const APOS = "['’ʼ`]?";

const WEEKDAYS = [
  [0, 'sunday|воскресен\\p{L}*|неділ[яіюї]'],
  [1, 'monday|mon|понедельник\\p{L}*|понеділ\\p{L}*'],
  [2, 'tuesday|tues?|вторник\\p{L}*|вівтор\\p{L}*'],
  [3, 'wednesday|wed|сред[аыуе]|серед[аиуі]'],
  [4, 'thursday|thu|thur|thurs|четверг\\p{L}*|четвер\\p{L}*'],
  [5, 'friday|fri|п' + APOS + 'ятниц\\p{L}*'],
  [6, 'saturday|суббот\\p{L}*|субот\\p{L}*'],
].map(([d, s]) => [d, new RegExp(L + '(?:(last|on|в|во|у)\\s+)?(?:' + s + ')' + R, 'iu')]);

const RE_DAYS_AGO = new RegExp(L + '(\\d{1,3})\\s*(days?|день|дн\\p{L}*)\\s*(?:ago|назад|тому)' + R, 'iu');
const RE_WEEKS_AGO = new RegExp(L + '(\\d{1,2})\\s*(weeks?|недел\\p{L}*|тижн\\p{L}*)\\s*(?:ago|назад|тому)' + R, 'iu');
const RE_BEFORE_YEST = new RegExp(L + '(?:day before yesterday|позавчера|позавчора)' + R, 'iu');
const RE_YEST = new RegExp(L + '(?:yesterday|вчера|вчора)' + R, 'iu');
const RE_TODAY = new RegExp(L + '(?:today|сегодня|сьогодні|сьогодня)' + R, 'iu');
const RE_ISO = /(?<![\d.\/-])(\d{4})-(\d{1,2})-(\d{1,2})(?![\d])/u;
const RE_FULL = /(?<![\d.\/,-])(\d{1,2})[./](\d{1,2})[./](\d{4}|\d{2})(?![\d])/u;
const RE_SLASH = /(?<![\d.\/,-])(\d{1,2})\/(\d{1,2})(?![\d\/])/u;
const RE_DOT = /(?<![\d.\/,-])(\d{1,2})\.(\d{1,2})(?![\d.]\d?)(?!\d)/u;

function validYMD(y, m, d) {
  if (m < 1 || m > 12 || d < 1 || d > 31 || y < 1970 || y > 2200) return false;
  const t = new Date(y, m - 1, d);
  return t.getFullYear() === y && t.getMonth() === m - 1 && t.getDate() === d;
}

function shiftDays(now, n) {
  return ymd(new Date(now.getFullYear(), now.getMonth(), now.getDate() - n));
}

// day/month without a year: the most recent such date that is not in the future
function resolveDM(now, d, m) {
  let y = now.getFullYear();
  if (!validYMD(y, m, d)) {
    // 29.02 in a non-leap year: try the previous years
    for (let k = 1; k <= 4; k++) if (validYMD(y - k, m, d)) return pad4(y - k) + '-' + pad(m) + '-' + pad(d);
    return null;
  }
  const cand = new Date(y, m - 1, d);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (cand > today) y -= 1;
  if (!validYMD(y, m, d)) return null;
  return pad4(y) + '-' + pad(m) + '-' + pad(d);
}
const pad4 = (n) => String(n).padStart(4, '0');

function maskRange(s, a, b) {
  return s.slice(0, a) + ' '.repeat(b - a) + s.slice(b);
}

function hasAmount(s) {
  NUM_RE.lastIndex = 0;
  return findCandidates(s).length > 0;
}

// Returns { work, date } (date null when none found). `work` has the date words blanked out.
function extractDate(work, now) {
  let m;
  const take = (m, date) => ({ work: maskRange(work, m.index, m.index + m[0].length), date });

  if ((m = RE_ISO.exec(work))) {
    const y = +m[1], mo = +m[2], d = +m[3];
    if (validYMD(y, mo, d)) return take(m, pad4(y) + '-' + pad(mo) + '-' + pad(d));
  }
  if ((m = RE_FULL.exec(work))) {
    let y = +m[3];
    if (m[3].length === 2) y += 2000;
    const d = +m[1], mo = +m[2];
    if (validYMD(y, mo, d)) return take(m, pad4(y) + '-' + pad(mo) + '-' + pad(d));
  }
  if ((m = RE_DAYS_AGO.exec(work))) return take(m, shiftDays(now, +m[1]));
  if ((m = RE_WEEKS_AGO.exec(work))) return take(m, shiftDays(now, 7 * +m[1]));
  if ((m = RE_BEFORE_YEST.exec(work))) return take(m, shiftDays(now, 2));
  if ((m = RE_YEST.exec(work))) return take(m, shiftDays(now, 1));
  if ((m = RE_TODAY.exec(work))) return take(m, shiftDays(now, 0));
  for (const [dow, re] of WEEKDAYS) {
    if ((m = re.exec(work))) {
      let diff = (now.getDay() - dow + 7) % 7;
      if (m[1] && m[1].toLowerCase() === 'last' && diff === 0) diff = 7;
      return take(m, shiftDays(now, diff));
    }
  }
  if ((m = RE_SLASH.exec(work))) {
    const date = resolveDM(now, +m[1], +m[2]);
    if (date) return take(m, date);
  }
  if ((m = RE_DOT.exec(work))) {
    const date = resolveDM(now, +m[1], +m[2]);
    if (date) {
      const masked = maskRange(work, m.index, m.index + m[0].length);
      // "12.11" is a date only when another amount is present ("coffee 4.5" stays an amount)
      if (hasAmount(masked)) return { work: masked, date };
    }
  }
  return { work, date: null };
}

// ---------- amount candidates ----------
function findCandidates(work) {
  const out = [];
  NUM_RE.lastIndex = 0;
  let m;
  while ((m = NUM_RE.exec(work))) {
    if (m[0].length === 0) { NUM_RE.lastIndex++; continue; }
    const start = m.index;
    const numEnd = start + m[0].length;
    const rest = work.slice(numEnd);
    const prefix = work.slice(0, start);

    // prefix: currency, then sign
    let cur = null;
    let spanStart = start;
    let pm = PREFIX_SYM.exec(prefix);
    if (pm) { cur = SYMS[pm[1]]; spanStart = pm.index; }
    else {
      for (const [c, re] of PREFIX_WORD) {
        pm = re.exec(prefix);
        if (pm) { cur = c; spanStart = pm.index; break; }
      }
    }
    let sign = null;
    const sm = SIGN_PREFIX.exec(work.slice(0, spanStart));
    if (sm) { sign = sm[1] === '+' ? '+' : '-'; spanStart = sm.index; }

    // suffix: currency
    let spanEnd = numEnd;
    let sufCur = null;
    let xm = SUFFIX_SYM.exec(rest);
    if (xm) { sufCur = SYMS[xm[1]]; spanEnd = numEnd + xm[0].length; }
    else {
      for (const [c, re] of SUFFIX_WORD) {
        xm = re.exec(rest);
        if (xm) { sufCur = c; spanEnd = numEnd + xm[0].length; break; }
      }
    }
    if (!sufCur && /^\p{L}/u.test(rest)) continue; // "4pm", "2nd": not an amount
    if (cur && sufCur) spanEnd = numEnd; // keep the prefix currency, leave the suffix word alone

    out.push({
      numStr: m[1], k: !!m[2], cur: cur || sufCur, sign,
      spanStart, spanEnd,
    });
  }
  return out;
}

// ---------- words, accounts, categories ----------
const INCOME_RE = new RegExp(
  L + '(?:salary|paycheck|payroll|got paid|paid me|received|client|clients|invoice|refund|freelance|payout|income|dividends?|' +
    'зарплат\\p{L}*|зп|получил\\p{L}*|отримав\\p{L}*|отримала|получила|клиент\\p{L}*|клієнт\\p{L}*|возврат\\p{L}*|повернення|' +
    'доход\\p{L}*|дохід|аванс|премия|премія|дивиденд\\p{L}*)' + R, 'iu');

const CASH_WORDS = new Set(['cash', 'наличка', 'наличные', 'наличными', 'наличкой', 'налом', 'готівка', 'готівкою', 'кеш', 'кэш']);
const CARD_WORDS = new Set(['card', 'карта', 'картка', 'картой', 'карткою', 'картою', 'карту', 'картку']);
const EDGE_STOP = new Set(['in', 'on', 'at', 'by', 'with', 'from', 'for', 'to', 'of', 'via', 'в', 'во', 'на', 'з', 'із', 'с', 'со', 'по', 'через', 'за', 'у', 'від', 'от', 'за']);

// concept: [regex source, candidate category ids / names in priority order]
const CONCEPTS = [
  ['coffee|latte|espresso|cappuccino|americano|flat white|кофе\\p{L}*|кав[аиуі]\\p{L}*|кави|латте|капучино|эспрессо|еспресо|кафе|cafe|café|starbucks|кофейн\\p{L}*',
    ['coffee', 'cafe', 'coffee shop', 'кофе', 'кава', 'кафе', 'restaurants', 'eating out', 'dining', 'food', 'еда', 'їжа']],
  ['taxi|такси|таксі|uber|bolt|lyft|ride',
    ['taxi', 'rides', 'transport', 'transit', 'такси', 'таксі', 'транспорт', 'car']],
  ['groceries|grocery|supermarket|market|продукт\\p{L}*|супермаркет\\p{L}*|silpo|сільпо|atb|атб|lidl|aldi|tesco|walmart|магазин',
    ['groceries', 'grocery', 'supermarket', 'products', 'food', 'продукты', 'продукти', 'еда', 'їжа']],
  ['lunch|dinner|breakfast|brunch|restaurant|pizza|burger|sushi|takeaway|delivery|обед\\p{L}*|обід\\p{L}*|ужин\\p{L}*|вечер[яи]\\p{L}*|вечеря|сніданок|завтрак\\p{L}*|ресторан\\p{L}*|піц[аиу]|пицц\\p{L}*|суши|доставк\\p{L}*|mcdonalds?|kfc|перекус',
    ['restaurants', 'restaurant', 'eating out', 'dining', 'lunch', 'cafe', 'food', 'ресторан', 'обед', 'обід', 'еда', 'їжа']],
  ['rent|аренд\\p{L}*|оренд\\p{L}*|квартир\\p{L}*|жиль[её]|housing|mortgage|ипотек\\p{L}*|іпотек\\p{L}*',
    ['rent', 'housing', 'home', 'аренда', 'оренда', 'жилье', 'жиле', 'квартира', 'bills']],
  ['fuel|petrol|diesel|бензин\\p{L}*|заправк\\p{L}*|азс|солярк\\p{L}*|пальне|паливо|дизел\\p{L}*',
    ['fuel', 'gas', 'car', 'auto', 'transport', 'бензин', 'авто', 'машина', 'транспорт']],
  ['pharmacy|аптек\\p{L}*|medicine|лекарств\\p{L}*|ліки|doctor|врач\\p{L}*|лікар\\p{L}*|dentist|стоматолог\\p{L}*|vitamins?|витамин\\p{L}*',
    ['pharmacy', 'health', 'medical', 'medicine', 'аптека', 'здоровье', "здоров'я", 'здоровя']],
  ['gym|fitness|sport|спорт\\p{L}*|зал|зал[уа]|тренажерн\\p{L}*|фитнес\\p{L}*|фітнес\\p{L}*|yoga|йога|pool|бассейн\\p{L}*|басейн\\p{L}*',
    ['gym', 'sport', 'sports', 'fitness', 'health', 'спорт', 'зал']],
  ['subscriptions?|подписк\\p{L}*|підписк\\p{L}*|netflix|spotify|youtube premium|icloud|chatgpt|openai|disney|hbo|apple music|patreon|prime video',
    ['subscriptions', 'subscription', 'entertainment', 'digital', 'подписки', 'підписки']],
  ['phone|mobile|телефон\\p{L}*|мобильн\\p{L}*|мобільн\\p{L}*|связь|связи|зв[\'’ʼ`]?язок|sim|kyivstar|київстар|lifecell|vodafone|топап',
    ['phone', 'mobile', 'communication', 'telecom', 'связь', 'телефон', 'зв\'язок', 'звязок', 'bills']],
  ['transport|metro|subway|метро|автобус\\p{L}*|bus|tram|трамвай\\p{L}*|проезд\\p{L}*|проїзд\\p{L}*|train|поезд\\p{L}*|потяг\\p{L}*|parking|паркінг\\p{L}*|парковк\\p{L}*',
    ['transport', 'transit', 'commute', 'транспорт', 'проезд', 'проїзд', 'taxi']],
  ['gifts?|presents?|подар\\p{L}*|цветы|квіти|flowers',
    ['gifts', 'gift', 'подарки', 'подарунки', 'shopping']],
  ['clothes|clothing|одежд\\p{L}*|одяг\\p{L}*|shoes|обувь|взуття|zara|h&m|кроссовк\\p{L}*|кросівк\\p{L}*|jacket|куртк\\p{L}*|shirt|футболк\\p{L}*',
    ['clothes', 'clothing', 'shopping', 'одежда', 'одяг']],
  ['beer|bar|pub|wine|вино|пиво|пив[оа]|бар|паб|alcohol|алкогол\\p{L}*|cocktails?|коктейл\\p{L}*|whisk(?:e)?y|виски|віскі',
    ['bar', 'bars', 'alcohol', 'drinks', 'nightlife', 'entertainment', 'бар', 'алкоголь', 'развлечения', 'розваги']],
  ['internet|интернет\\p{L}*|інтернет\\p{L}*|wi-?fi|broadband',
    ['internet', 'utilities', 'bills', 'communication', 'коммуналка']],
  ['utilities|utility|коммунал\\p{L}*|комунал\\p{L}*|коммунальн\\p{L}*|electricity|электричеств\\p{L}*|електрик\\p{L}*|світло|свет|water|вода|воду|heating|отоплени\\p{L}*|опаленн\\p{L}*|квартплат\\p{L}*|bills?',
    ['utilities', 'bills', 'коммуналка', 'комуналка', 'housing', 'home']],
  ['salary|paycheck|payroll|зарплат\\p{L}*|зп|wage|аванс|премия|премія|bonus|бонус',
    ['salary', 'income', 'job', 'зарплата', 'work']],
  ['freelance|client|clients|клиент\\p{L}*|клієнт\\p{L}*|invoice|contract|upwork|fiverr|консульт\\p{L}*|gig',
    ['freelance', 'client', 'clients', 'business', 'income', 'фриланс', 'work']],
  ['refund|возврат\\p{L}*|повернення|cashback|кэшбэк|кешбек',
    ['refund', 'refunds', 'returns', 'income', 'other income', 'other']],
  ['cinema|кино|кіно|movie|games?|игры|ігри|steam|concert|концерт\\p{L}*|театр\\p{L}*|theat(?:re|er)',
    ['entertainment', 'fun', 'leisure', 'развлечения', 'розваги']],
  ['flights?|авиа\\p{L}*|hotel|отел[ьяю]\\p{L}*|готел\\p{L}*|hostel|airbnb|booking|trip|поездк\\p{L}*|подорож\\p{L}*|vacation|отпуск\\p{L}*',
    ['travel', 'trip', 'trips', 'vacation', 'путешествия', 'подорожі']],
  ['course|курс\\p{L}*|books?|книг\\p{L}*|school|учеб\\p{L}*|навчан\\p{L}*|udemy|tuition',
    ['education', 'books', 'learning', 'обучение', 'навчання']],
  ['haircut|barber|стрижк\\p{L}*|салон\\p{L}*|beauty|manicure|маникюр\\p{L}*|манікюр\\p{L}*',
    ['beauty', 'personal care', 'haircut', 'care']],
  ['pets?|dog|cat|vet|корм\\p{L}*|ветеринар\\p{L}*|кіт|кот|собак\\p{L}*',
    ['pets', 'pet', 'животные']],
  ['donations?|donate|донат\\p{L}*|charity|благотвор\\p{L}*',
    ['donations', 'charity', 'donation', 'gifts', 'донаты']],
  ['tax|taxes|налог\\p{L}*|податок|податки',
    ['tax', 'taxes', 'налоги', 'податки']],
  ['fees?|комисси\\p{L}*|комісі\\p{L}*',
    ['fees', 'bank fees', 'bank', 'комиссии']],
  ['shopping|amazon|aliexpress|ikea|покупк\\p{L}*|rozetka|ebay|маркетплейс\\p{L}*',
    ['shopping', 'purchases', 'покупки']],
  ['insurance|страховк\\p{L}*|страхуван\\p{L}*',
    ['insurance', 'страховка']],
  ['repair|ремонт\\p{L}*|service|сервис',
    ['car', 'repairs', 'home', 'auto']],
].map(([src, cands]) => [new RegExp(L + '(?:' + src + ')' + R, 'iu'), cands]);

const toList = (x) => {
  if (Array.isArray(x)) return x.filter((v) => v && typeof v === 'object');
  if (x && typeof x === 'object') return Object.values(x).filter((v) => v && typeof v === 'object');
  return [];
};
const lc = (v) => String(v == null ? '' : v).toLowerCase();
const fold = (v) => lc(v).normalize('NFD').replace(/[̀-ͯ]/g, '');
const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const hasWord = (hay, needle) => new RegExp(L + escRe(needle) + '(?![\\p{L}\\d])', 'iu').test(hay);

function catOk(c, positive) {
  const t = lc(c.type);
  if (t === 'income') return positive;
  if (t === 'expense') return !positive;
  return true;
}

function mapCands(cands, cats, positive) {
  const usable = cats.filter((c) => typeof c.id === 'string' && catOk(c, positive));
  for (const cand of cands) {
    const f = fold(cand);
    for (const c of usable) if (fold(c.id) === f || fold(c.name) === f) return c;
    if (f.length < 3) continue;
    for (const c of usable) {
      if (new RegExp('(?:^|[^\\p{L}])' + escRe(f), 'iu').test(fold(c.name) + ' ' + fold(c.id))) return c;
    }
  }
  return null;
}

function directCategory(descLower, tokens, cats, positive) {
  let best = null, bestLen = 0;
  const d = fold(descLower);
  for (const c of cats) {
    if (typeof c.id !== 'string' || !catOk(c, positive)) continue;
    for (const key of [fold(c.id), fold(c.name)]) {
      if (key.length < 2 || key.length <= bestLen) continue;
      if (tokens.includes(key) || (key.includes(' ') || key.length >= 3 ? hasWord(d, key) : false)) {
        best = c; bestLen = key.length;
      }
    }
  }
  return best;
}

function pickAccount(tokens, accounts, defaultAcc) {
  // tokens: [{text, start, end}] lowercased words; returns { acc, token } for the first hint, else { acc: defaultAcc || '' }
  const accs = accounts.filter((a) => typeof a.id === 'string');
  const cashAcc = () =>
    accs.find((a) => lc(a.type) === 'cash') || accs.find((a) => /cash|налич|готів|готов|кеш/i.test(a.id + ' ' + (a.name || '')));
  const cardAcc = () => accs.find((a) => lc(a.type) === 'card');
  for (const t of tokens) {
    const w = t.text;
    const byId = accs.find((a) => lc(a.id) === w);
    if (byId) return { acc: byId.id, token: t };
    const byName = accs.find((a) => lc(a.name).split(/[\s,.;:()]+/).some((p) => p.length >= 3 && p === w));
    if (byName) return { acc: byName.id, token: t };
    if (CASH_WORDS.has(w)) { const a = cashAcc(); return { acc: a ? a.id : '', token: t, found: !!a }; }
    if (CARD_WORDS.has(w)) { const a = cardAcc(); return { acc: a ? a.id : '', token: t, found: !!a }; }
  }
  return null;
}

// ---------- main ----------
export function quickParse(text, ctx) {
  try {
    return parseInner(text, ctx || {});
  } catch (e) {
    return null;
  }
}

function parseInner(text, ctx) {
  if (typeof text !== 'string') return null;
  const src = text.normalize('NFC').slice(0, 500);
  if (!src.trim()) return null;
  let now = ctx.now instanceof Date && !isNaN(ctx.now.getTime()) ? ctx.now : new Date();
  const defCur = typeof ctx.currency === 'string' && ctx.currency ? ctx.currency.toUpperCase() : 'USD';

  // 1. date
  const dt = extractDate(src, now);
  let work = dt.work;

  // 2. amount
  const cands = findCandidates(work);
  if (!cands.length) return null;
  const chosen = cands.find((c) => c.cur || c.sign) || cands[cands.length - 1];
  const cur = chosen.cur || defCur;
  let { int, frac } = splitNumber(chosen.numStr);
  if (chosen.k) {
    const f = (frac + '000').slice(0, 3);
    const rest = frac.slice(3);
    int = int + f;
    frac = rest;
  }
  const minor = toMinorExact(int, frac, decimalsOf(cur));
  if (minor === null || minor === 0) return null;
  work = maskRange(work, chosen.spanStart, chosen.spanEnd);

  // 3. sign
  const incomeWord = INCOME_RE.test(work);
  let positive;
  let incomeInferred = false;
  if (chosen.sign === '+') positive = true;
  else if (chosen.sign === '-') positive = false;
  else if (incomeWord) { positive = true; incomeInferred = true; }
  else positive = false;

  // 4. account hint
  const tokens = [];
  const wre = /[\p{L}\p{N}_]+(?:['’ʼ][\p{L}]+)?/gu;
  let wm;
  while ((wm = wre.exec(work))) tokens.push({ text: wm[0].toLowerCase(), start: wm.index, end: wm.index + wm[0].length });
  const accounts = toList(ctx.accounts);
  const hint = pickAccount(tokens, accounts, ctx.defaultAcc);
  let acc = (typeof ctx.defaultAcc === 'string' ? ctx.defaultAcc : '') || '';
  if (hint) {
    work = maskRange(work, hint.token.start, hint.token.end);
    if (hint.acc) acc = hint.acc;
  }

  // 5. description
  let desc = work.replace(/\s+/g, ' ').trim();
  const words = desc.split(' ').filter(Boolean);
  while (words.length && EDGE_STOP.has(lc(words[0]).replace(/[.,;:]+$/, ''))) words.shift();
  while (words.length && EDGE_STOP.has(lc(words[words.length - 1]).replace(/[.,;:]+$/, ''))) words.pop();
  desc = words.join(' ').replace(/^[\s,;:.\-–—+]+|[\s,;:\-–—+]+$/g, '').trim();
  const descLower = lc(desc);
  const dTokens = (descLower.match(/[\p{L}\p{N}_]+/gu) || []);

  // 6. category: rules, then dictionary
  const cats = toList(ctx.categories);
  let cat = '';
  let matched = 'none';
  let ruleAcc = '';

  let bestRule = null, bestLen = 0;
  const rules = Array.isArray(ctx.rules) ? ctx.rules : [];
  const descSpaced = descLower.replace(/\s+/g, ' ');
  for (const r of rules) {
    if (!r || typeof r !== 'object') continue;
    const m = lc(r.match).trim().replace(/\s+/g, ' ');
    const rc = r.category != null ? r.category : r.cat;
    if (!m || !rc) continue;
    if (descSpaced.includes(m) && m.length >= bestLen) { bestRule = r; bestLen = m.length; }
  }
  let categoryName = '';
  if (bestRule) {
    const rc = String(bestRule.category != null ? bestRule.category : bestRule.cat);
    const found = cats.find((c) => c && c.id === rc) || cats.find((c) => fold(c.name) === fold(rc));
    cat = found ? found.id : rc;
    categoryName = found ? found.name || found.id : rc;
    matched = 'rule';
    if (bestRule.acc && !(hint && hint.acc)) ruleAcc = String(bestRule.acc);
  }
  if (!cat && cats.length) {
    let c = directCategory(descLower, dTokens, cats, positive);
    if (!c) {
      for (const [re, cd] of CONCEPTS) {
        if (re.test(desc)) {
          c = mapCands(cd, cats, positive);
          if (c) break;
        }
      }
    }
    if (c) { cat = c.id; categoryName = c.name || c.id; matched = 'category'; }
  }
  if (ruleAcc) acc = ruleAcc;

  if (!desc) desc = categoryName || (positive ? 'income' : 'expense');

  // 7. date/time
  const date = dt.date || ymd(now);
  const isToday = date === ymd(now);
  const time = isToday ? pad(now.getHours()) + ':' + pad(now.getMinutes()) : null;

  // 8. confidence
  let confidence = matched === 'rule' ? 0.95 : matched === 'category' ? 0.8 : 0.5;
  if (cands.length > 1) confidence -= 0.15;
  if (incomeInferred) confidence -= 0.15;
  confidence = Math.max(0.1, Math.min(1, Math.round(confidence * 100) / 100));

  return {
    event: {
      type: 'op',
      date,
      time,
      amount: positive ? minor : -minor,
      currency: cur,
      desc,
      cat,
      acc,
      src: 'app',
      id: '',
    },
    confidence,
    needsCategory: !cat,
    matched,
  };
}

export default quickParse;
