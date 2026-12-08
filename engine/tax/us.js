// United States, tax year 2026. Checked 2026-12-08 on irs.gov. Estimate, not tax advice.
const CHECKED = '2026-12-08';
const TC409 = 'https://www.irs.gov/taxtopics/tc409';

const gainsClass = (what) => ({
  shortRate: 'income',          // held one year or less: taxed as ordinary income
  longRate: 0.15,               // held more than one year: 0, 15 or 20 percent depending on income
  longAfterDays: 366,           // "more than one year": the engine counts days >= longAfterDays, so 366
  allowance: 0,
  allowanceType: 'exempt',
  lossOffset: 'all',
  surcharge: 0,
  levy: 0,
  verified: true,
  source: TC409,
  note: `${what} Short-term gains are ordinary income. Long-term (held more than one year) is 0%, 15% or 20% by income; we show 15%. 3.8% NIIT may apply on top above $200,000 (single) or $250,000 (joint). Net losses reduce income by up to $3,000 a year ($1,500 if married filing separately), the rest carries forward.`,
});

export default {
  code: 'US',
  name: 'United States',
  currency: 'USD',
  checked: CHECKED,
  yearStart: '01-01',
  classes: {
    crypto: gainsClass('Digital assets are property, so each sale or swap is a capital gain or loss.'),
    stock: gainsClass('Shares are capital assets.'),
    futures: {
      shortRate: 0.178,         // 60% x 15% + 40% x 22%
      longRate: 0.178,
      longAfterDays: null,
      allowance: 0,
      allowanceType: 'exempt',
      lossOffset: 'all',
      surcharge: 0,
      levy: 0,
      verified: false,
      source: 'https://www.irs.gov/publications/p550',
      note: 'Regulated futures are generally Section 1256 contracts: 60% long-term and 40% short-term whatever the holding time, marked to market at year end (Form 6781). Rate shown is a blend of 15% and 22%; not confirmed on an IRS page this session.',
    },
  },
  incomeRate: { rate: 0.22, verified: false, note: 'assumes the 22% bracket; your real bracket depends on total taxable income' },
  selfEmployed: {
    suggestReserve: 0.30,
    verified: false,
    note: 'Self-employment tax is 15.3% on 92.35% of net earnings (about 14.1%), plus income tax; setting aside roughly 30% of net profit is a rule of thumb.',
    source: 'https://www.irs.gov/taxtopics/tc554',
  },
  filing: {
    form: 'Form 8949 + Schedule D (Form 1040)',
    deadline: '15 April 2027 for tax year 2026 (quarterly estimated tax: 15 Apr, 15 Jun, 15 Sep, 15 Jan)',
    url: 'https://www.irs.gov/taxtopics/tc409',
  },
};
