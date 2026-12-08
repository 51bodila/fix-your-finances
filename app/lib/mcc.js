// MCC definitions: Stripe Issuing, https://docs.stripe.com/issuing/categories
const groups = [
  ['groceries', 'Groceries', '5411 5422 5441 5451 5462 5499 5921', 'food,supermarket,grocery'],
  ['cafe', 'Cafe & restaurants', '5811-5814', 'café,restaurant,dining,coffee,eating out'],
  ['transport', 'Transport', '4011 4111 4112 4131 4784 4789 7523', 'transit,parking,bus,train'],
  ['taxi', 'Taxi', '4121', 'rideshare,cab,transport'],
  ['fuel', 'Fuel', '5172 5541 5542 5983', 'petrol,gasoline,gas'],
  ['health', 'Pharmacy & health', '4119 5122 5912 5975 5976 8011 8021 8031 8041-8043 8049 8050 8062 8071 8099', 'medical,pharmacy,healthcare'],
  ['clothes', 'Clothes', '5137 5139 5611 5621 5631 5641 5651 5655 5661 5681 5691 5697-5699', 'clothing,apparel,fashion,shoes'],
  ['entertainment', 'Entertainment', '5816 7832 7841 7911 7922 7929 7932 7933 7941 7991-7999', 'cinema,movies,leisure,games'],
  ['travel', 'Travel', '3000-3299 3351-3500 3501-3999 4411 4457 4511 4582 4722 5962 7011 7012 7032 7033 7512', 'hotel,airline,flight,holiday'],
  ['utilities', 'Utilities', '4900', 'electricity,water,bills'],
  ['mobile', 'Mobile & internet', '4812 4813 4814 4816', 'telecom,phone,broadband,internet'],
  ['subscriptions', 'Subscriptions', '4899 5968', 'subscription,streaming'],
  ['cash', 'Cash withdrawal', '6010 6011', 'atm,withdrawal'],
  ['transfers', 'Transfers', '4829 6012 6051 6536-6538 6540', 'transfer,remittance'],
  ['home', 'Home & garden', '5200 5211 5231 5251 5261 5712-5714 5718 5719 5722 5950', 'household,furniture,hardware'],
  ['shopping', 'Shopping', '5300 5310 5311 5331 5399 5942-5948 5992-5994 5999', 'retail,gifts'],
  ['electronics', 'Electronics', '5045 5732-5735', 'computer,software'],
  ['auto', 'Car maintenance', '5531-5533 7531 7534 7535 7538 7542 7549', 'auto,repairs'],
  ['education', 'Education', '8211 8220 8241 8244 8249 8299', 'school,tuition'],
  ['fitness', 'Sports & fitness', '5940 5941 7997', 'sport,gym'],
  ['pets', 'Pets', '0742 5995', 'pet,veterinary'],
  ['insurance', 'Insurance', '6300 6399', 'premium'],
  ['charity', 'Charity', '8398 8661', 'donation'],
  ['personal', 'Personal care', '7230 7297 7298', 'beauty,hair'],
];

const byCode = new Map();
for (const [key, label, ranges, aliases] of groups) {
  const concept = Object.freeze({ key, label, aliases: Object.freeze(aliases.split(',')) });
  for (const range of ranges.split(' ')) {
    const [first, last = first] = range.split('-').map(Number);
    for (let code = first; code <= last; code++) byCode.set(code, concept);
  }
}

export function mccConcept(code) {
  return byCode.get(Number(code)) ?? null;
}
