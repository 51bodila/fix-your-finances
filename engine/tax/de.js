// Germany, tax year 2026 (calendar year). Checked 2026-12-08. Estimate, not tax advice.
const CHECKED = '2026-12-08';

export default {
  code: 'DE',
  name: 'Germany',
  currency: 'EUR',
  checked: CHECKED,
  yearStart: '01-01',
  classes: {
    crypto: {
      shortRate: 'income',          // sold within one year: taxed at your personal rate
      longRate: 0,                  // sold after MORE than one year: tax free
      longAfterDays: 366,           // the engine counts long-term from >= 366 days
      allowance: 1000,              // Freigrenze: if all private sales gains of the year reach 1,000, ALL of it is taxed
      allowanceType: 'threshold',
      lossOffset: 'class',          // losses only against private-sale gains (Anlage SO)
      surcharge: 0,
      levy: 0,
      verified: true,
      source: 'https://www.finanzamt.nrw.de/steuerinfos/privatpersonen/private-veraeusserungsgeschaefte/privates-veraeusserungsgeschaeft-0',
      note: 'Crypto sold after more than one year is tax free. Sold within a year, the gain is taxed at your personal rate, and only if all private-sale gains of the year reach 1,000 EUR (then all of it is taxed). Staking or lending rewards are other income, not counted here. The holding period is by unit, FIFO when units cannot be told apart.',
    },
    stock: {
      shortRate: 0.26375,           // 25% flat tax + 5.5% solidarity surcharge on that tax = 26.375%
      longRate: 0.26375,
      longAfterDays: null,          // no holding-period rule for shares
      allowance: 1000,              // Sparer-Pauschbetrag (2,000 for married couples filing jointly)
      allowanceType: 'exempt',
      lossOffset: 'class',          // share losses only against share gains
      surcharge: 0,
      levy: 0,
      verified: true,
      source: 'https://www.bzst.de/DE/Privatpersonen/Kapitalertraege/KirchensteuerAbgeltungssteuer/kirchensteuerabgeltungssteuer_node.html',
      note: 'Flat tax 25% plus 5.5% solidarity surcharge on the tax = 26.375%. If you pay church tax (8% or 9% of the tax), the total is a little higher: not included. The 1,000 EUR saver allowance is 2,000 for a married couple. Share losses offset only share gains. German banks and brokers usually withhold this for you; foreign brokers do not.',
    },
  },
  incomeRate: { rate: 0.30, verified: false, note: 'your personal rate depends on your total income (about 14% to 45%); 30% is a rough middle' },
  selfEmployed: {
    suggestReserve: 0.35,
    verified: false,
    note: 'Freelancers (Freiberufler) pay income tax at the personal rate plus health insurance and pension contributions. Setting aside about 35% of profit is a rule of thumb, not a calculation.',
    source: 'https://www.elster.de',
  },
  filing: {
    form: 'Anlage SO (crypto private sales), Anlage KAP (capital income, if not fully withheld) with the income tax return',
    deadline: '31 July 2027 for the 2026 return without a tax adviser',
    url: 'https://www.finanzamt.nrw.de/steuerinfos/weitere-themen/steuererklaerung/abgabepflichten-und-fristen',
  },
};
