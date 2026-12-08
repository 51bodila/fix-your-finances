// United Kingdom, tax year 2026-27 (6 April 2026 to 5 April 2027). Checked 2026-12-08 on gov.uk. Estimate, not tax advice.
const CHECKED = '2026-12-08';
const RATES = 'https://www.gov.uk/capital-gains-tax/rates';

const cgtClass = (what) => ({
  shortRate: 0.24,              // 18% inside the basic rate band, 24% above; we show the conservative rate
  longRate: 0.24,
  longAfterDays: null,          // no short/long split in the UK
  allowance: 3000,              // annual exempt amount, one for all assets together
  allowanceType: 'exempt',
  allowanceShared: true,        // the engine takes it from rules.sharedAllowance, once for all classes
  lossOffset: 'all',
  surcharge: 0,
  levy: 0,
  verified: true,
  source: RATES,
  note: `${what} CGT is 18% on gains inside your basic rate band and 24% above it (we show 24%). The £3,000 annual exempt amount is one allowance for all assets together. Losses offset gains of the same year, then carry forward if reported within 4 years.`,
});

export default {
  code: 'UK',
  name: 'United Kingdom',
  currency: 'GBP',
  checked: CHECKED,
  yearStart: '04-06',
  sharedAllowance: 3000,
  classes: {
    crypto: {
      ...cgtClass('Cryptoassets are chargeable assets.'),
      note: 'Cryptoassets are chargeable assets. CGT is 18% inside your basic rate band, 24% above (we show 24%); one £3,000 allowance for all assets together. HMRC uses same-day, 30-day and Section 104 pooling matching; this app uses plain FIFO, so the figure is an approximation.',
    },
    stock: cgtClass('Shares are chargeable assets (an ISA is tax-free and not counted here).'),
    fund: cgtClass('Funds and ETFs: gains on reporting funds are CGT like shares; offshore non-reporting funds are taxed as income (not modelled).'),
    futures: {
      ...cgtClass('Futures and CFDs are usually CGT; spread betting is generally tax-free (not counted here).'),
      verified: false,
      source: 'https://www.gov.uk/hmrc-internal-manuals/capital-gains-manual/cg56100',
    },
  },
  incomeRate: { rate: 0.40, verified: false, note: 'assumes the higher rate (40%); basic rate is 20%, over £125,140 it is 45%' },
  selfEmployed: {
    suggestReserve: 0.30,
    verified: false,
    note: 'Income tax is 20% above £12,570 and 40% above £50,270, plus Class 4 NI at 6% (2% above £50,270) on profits over £12,570. Setting aside about 30% of profit is a rule of thumb.',
    source: 'https://www.gov.uk/self-employed-national-insurance-rates',
  },
  filing: {
    form: 'SA108 (Capital Gains summary) with the Self Assessment return',
    deadline: '31 January 2028 online for 2026-27 (tax owed also due then)',
    url: 'https://www.gov.uk/capital-gains-tax/reporting-and-paying-capital-gains-tax',
  },
};
