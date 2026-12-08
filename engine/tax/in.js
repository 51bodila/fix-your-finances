// India, tax year 2026-27 (1 April 2026 to 31 March 2027), first year of the Income-tax Act, 2025. Checked 2026-12-08. Estimate, not tax advice.
// incometaxindia.gov.in refused direct fetches; PIB pages were read directly, income tax site text came through search results.
const CHECKED = '2026-12-08';

export default {
  code: 'IN',
  name: 'India',
  currency: 'INR',
  checked: CHECKED,
  yearStart: '04-01',
  classes: {
    crypto: {
      shortRate: 0.30,
      longRate: 0.30,
      longAfterDays: null,
      allowance: 0,
      allowanceType: 'exempt',
      lossOffset: 'none',
      surcharge: 0.04,
      levy: 0,
      verified: true,
      source: 'https://www.incometaxindia.gov.in/documents/20117/42998/Taxation-of-Virtual-Digital-Asset-VDA_2026-01-06_06-43-57_cfe04a_en.pdf/153706c8-7b5c-77d4-fc56-624c50ece1b0',
      note: 'Virtual digital asset (VDA) gains are taxed at a flat 30% with only the cost of buying deductible, plus 4% cess (surcharge may also apply). A loss cannot be set off against any other income or carried forward. A 1% TDS is deducted on each transfer (section 393 of the 2025 Act; old 194S). In the 2025 Act the 30% rule is cited as section 194 (old 115BBH).',
    },
    stock: {
      shortRate: 0.20,
      longRate: 0.125,
      longAfterDays: 366,
      allowance: 125000,
      allowanceType: 'exempt',
      lossOffset: 'class',
      surcharge: 0.04,
      levy: 0,
      verified: true,
      source: 'https://static.pib.gov.in/WriteReadData/specificdocs/documents/2026/jun/doc202665884001.pdf',
      note: 'Listed shares sold on an exchange with STT paid: short-term (held 12 months or less) 20%, long-term (more than 12 months) 12.5% on gains above 1.25 lakh a year, plus 4% cess. The allowance applies only to long-term gains; here it is applied to the whole class as an approximation. Losses are offset within the class here; the exact set-off and carry-forward rules were not checked. F&O is usually business income at slab rates, not this class.',
    },
  },
  incomeRate: { rate: 0.30, verified: false, note: 'assumes the top slab bracket; real slabs rise from 0% with income and differ by regime' },
  selfEmployed: {
    suggestReserve: 0.20,
    verified: false,
    note: 'A freelancer can use presumptive taxation (old 44ADA): 50% of receipts treated as profit and taxed at slab rates. Setting aside about 20% of receipts is a rule of thumb, not confirmed on an official page.',
    source: 'https://www.incometax.gov.in/iec/foportal/',
  },
  filing: {
    form: 'ITR-2 (gains, no business income) or ITR-3 (business income such as F&O), with Schedule VDA for crypto',
    deadline: '31 July 2027 for tax year 2026-27 (non-audit); advance tax 15 Jun, 15 Sep, 15 Dec, 15 Mar',
    url: 'https://www.incometax.gov.in/iec/foportal/help/all-topics/e-filing-services/income-tax-returns',
  },
};
