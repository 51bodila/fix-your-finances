// Ukraine, calendar tax year. Checked 2026-12-08. Estimate, not tax advice.
// Official pages (tax.gov.ua, zakon.rada.gov.ua, incometax) refused direct fetches this session; figures come from
// ДПС page text returned by search and the Verkhovna Rada bill card (itd.rada.gov.ua). See tax/ua.md "Not verified".
const CHECKED = '2026-12-08';
const INVEST = 'https://kyivobl.tax.gov.ua/media-ark/news-ark/999257.html';
const BILL = 'https://itd.rada.gov.ua/billinfo/Bills/Card/56271';

export default {
  code: 'UA',
  name: 'Ukraine',
  currency: 'UAH',
  checked: CHECKED,
  yearStart: '01-01',
  classes: {
    crypto: {
      shortRate: 0.18,
      longRate: 0.18,
      longAfterDays: null,
      allowance: 0,
      allowanceType: 'exempt',
      lossOffset: 'class',
      surcharge: 0,
      levy: 0.05,
      verified: false,
      source: BILL,
      note: 'Law 10225-d (adopted 25 Nov 2026, not yet signed or published on 8 Dec 2026) starts 1 July 2027: 18% income tax + 5% military levy on the yearly profit, losses carry forward. Before that, the tax service taxes the amount received, not the profit, and the Tax Code has no crypto rules, so this estimate is shaky. A profit up to one minimum monthly wage is exempt but this is not applied here.',
    },
    stock: {
      shortRate: 0.18,
      longRate: 0.18,
      longAfterDays: null,
      allowance: 0,
      allowanceType: 'exempt',
      lossOffset: 'class',
      surcharge: 0,
      levy: 0.05,
      verified: false, // seen only in search-result text of tax.gov.ua, page not opened
      source: INVEST,
      note: 'Investment profit is taxed at 18% income tax + 5% military levy on the yearly result (profits minus investment losses). Trades through a foreign broker are declared by you. A negative result can be carried forward to reduce later investment profit.',
    },
  },
  incomeRate: { rate: 0.18, verified: false, note: '18% income tax + 5% military levy on ordinary income in the annual declaration; the app applies the 18% part and the levy only on classes.' },
  selfEmployed: {
    suggestReserve: 0.10,
    verified: false,
    note: 'FOP group 3 pays 5% of revenue (3% if VAT payer) + 1% military levy of revenue + ЄСВ 1,902.34 UAH a month in 2026 (about 22,828 a year). Setting aside about 10% of revenue plus the ЄСВ is a rule of thumb.',
    source: 'https://rv.tax.gov.ua/media-ark/news-ark/968078.html',
  },
  filing: {
    form: 'Annual declaration of property status and income (декларація про майновий стан і доходи); FOP group 3: quarterly single-tax declaration',
    deadline: '1 May of the next year (declaration for 2026 due 1 May 2027); tax paid by 1 August',
    url: 'https://tax.gov.ua/',
  },
  byYear: {
    2027: { classes: { crypto: { shortRate: 0.05, longRate: 0.05, verified: false, note: 'Transitional regime (law 10225-d, not yet signed): assets bought before 1 July 2027 and sold for cash from 1 July 2027 to 31 Dec 2028 may be taxed at 5% income tax + 5% military levy of the sale amount (10% of proceeds, not of profit). Before 1 July 2027 the old rules apply. Shown as 5% + 5% of profit, a rough guide.' } } },
    2028: { classes: { crypto: { shortRate: 0.05, longRate: 0.05, verified: false, note: 'Transitional regime (law 10225-d, not yet signed): old assets sold for cash until 31 Dec 2028 may pay 5% income tax + 5% military levy of the sale amount (10% of proceeds). Shown as 5% + 5% of profit, a rough guide.' } } },
  },
};
