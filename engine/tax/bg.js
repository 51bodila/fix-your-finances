// Bulgaria, tax year 2026 (calendar year). Checked 2026-12-08. Estimate, not tax advice.
// Bulgaria joined the euro area on 1 January 2026 (fixed rate 1.95583 BGN = 1 EUR).
const CHECKED = '2026-12-08';

export default {
  code: 'BG',
  name: 'Bulgaria',
  currency: 'EUR',
  checked: CHECKED,
  yearStart: '01-01',
  classes: {
    crypto: {
      shortRate: 0.10,
      longRate: 0.10,
      longAfterDays: null,          // no holding-period rule
      allowance: 0,
      allowanceType: 'exempt',
      lossOffset: 'class',          // losses of the same year offset gains (NRA page)
      surcharge: 0,
      levy: 0,
      verified: true,
      source: 'https://nra.bg/wps/portal/nra/taxes/godishen-danak-varhu-dohdite/virtualni-valuti',
      note: 'Profit from selling or swapping crypto is taxed at 10% on the annual net gain (gains minus losses of the same year), declared in Annex 5 of the annual return. The NRA page also reduces the net gain by 10% as expenses (about 9% effective); this app does not apply that reduction, so it is a little cautious. No advance tax.',
    },
    stock: {
      shortRate: 0.10,
      longRate: 0.10,
      longAfterDays: null,
      allowance: 0,
      allowanceType: 'exempt',
      lossOffset: 'class',
      surcharge: 0,
      levy: 0,
      verified: false,
      source: 'https://nra.bg/wps/portal/nra/taxes/godishen-danak-varhu-dohdite',
      note: 'Shares sold on a regulated market in Bulgaria, the EU or the EEA are tax free; shares on markets outside the EU/EEA (for example NYSE, Nasdaq) are taxed at 10%. This app cannot tell the venue, so it estimates 10% on everything: if your trades were on an EU/EEA regulated market, your real tax is 0. Venue rules not verified on an official NRA page.',
    },
  },
  incomeRate: { rate: 0.10, verified: true, note: 'flat 10% on the total annual taxable base' },
  selfEmployed: {
    suggestReserve: 0.25,
    verified: false,
    note: 'Free professions: 25% of income counts as expenses, then 10% tax on the rest after contributions. The larger cost is social and health insurance contributions (the NRA example uses 27.8% of the insured base). Setting aside about 25% of income is a rule of thumb.',
    source: 'https://nra.bg/wps/portal/nra/taxes/godishen-danak-varhu-dohdite/svobodni-profesii',
  },
  filing: {
    form: 'Annual tax return (Art. 50 ZDDFL), Annex 5 for crypto sales',
    deadline: '30 April 2027 (5% discount, up to 255.65 EUR, if filed online and paid by 31 March 2027)',
    url: 'https://nra.bg/wps/portal/nra/taxes/godishen-danak-varhu-dohdite',
  },
};
