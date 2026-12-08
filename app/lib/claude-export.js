import { fromMinor, isCrypto } from '../../engine/money.js';

function money(minor, currency) {
  if (!Number.isSafeInteger(minor) || !/^[A-Z][A-Z0-9]{1,9}$/.test(currency)) return 'Unavailable';
  const digits = isCrypto(currency) ? 8 : ['JPY', 'KRW'].includes(currency) ? 0 : 2;
  const formatter = new Intl.NumberFormat('en-US', {
    minimumFractionDigits: digits, maximumFractionDigits: digits,
  });
  return `${formatter.format(fromMinor(minor, currency))} ${currency}`;
}

const percentage = new Intl.NumberFormat('en-US', { style: 'percent', maximumFractionDigits: 1 });
const percent = value => Number.isFinite(value) ? percentage.format(value) : 'Unavailable';

export function forClaude(summary, { month = summary.month } = {}) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month) || month !== summary.month) {
    throw new RangeError('Choose the summary for the requested month');
  }
  const privateValues = [
    ...(summary.accounts || []).flatMap(account => [account.name, account.id]),
    ...(summary.recent || []).map(op => op.note),
  ].filter(value => typeof value === 'string' && value.trim()).map(value => value.trim().toLowerCase());
  function label(name, fallback) {
    if (typeof name !== 'string' || !name.trim() || /[\r\n\u0000-\u001f]|(?:\d[ -]?){12,19}/u.test(name) ||
        privateValues.some(value => name.toLowerCase().includes(value))) return fallback;
    return name.trim();
  }

  const amount = minor => money(minor, summary.currency);
  const lines = [
    `Month: ${month}`, `Income: ${amount(summary.income)}`, `Spent: ${amount(summary.spent)}`,
    `Net: ${amount(summary.net)}`, `Left: ${amount(summary.left)}`,
    `Savings rate: ${percent(summary.savingsRate)}`, `Tax set-aside: ${amount(summary.taxReserve)}`,
  ];
  const expenses = (summary.byCategory || []).filter(c => c.type !== 'income').slice(0, 5);
  if (expenses.length) {
    lines.push('', 'Top spending categories');
    for (const category of expenses) {
      const limit = category.limit == null ? 'no limit' : `limit ${amount(category.limit)}`;
      lines.push(`${label(category.name, 'Category')}: ${amount(category.amount)} (${limit})`);
    }
  }
  if (summary.goals?.length) {
    lines.push('', 'Goals');
    for (const goal of summary.goals) {
      lines.push(`${label(goal.name, 'Goal')}: ${money(goal.saved, goal.currency)} of ${money(goal.target, goal.currency)} (${percent(goal.pct)})`);
    }
  }
  if (summary.trading) lines.push('', `Trading result after fees: ${amount(summary.trading.net)}`);
  lines.push('', `These are my totals from my fix-your-finances app for ${month}. Follow https://ai-bookkeeping.fullist.dev/rules.md and help me close the month.`);
  return lines.join('\n');
}
