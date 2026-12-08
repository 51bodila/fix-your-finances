// Registry of country tax rules. One file per country in this folder.
import us from './us.js';
import uk from './uk.js';
import de from './de.js';
import ua from './ua.js';
import ind from './in.js';
import bg from './bg.js';

const RULES = { US: us, UK: uk, DE: de, UA: ua, IN: ind, BG: bg };

/** taxRules('de') -> CountryRules | null. 'GB' is an alias of 'UK'. */
export function taxRules(code) {
  let c = String(code || '').trim().toUpperCase();
  if (c === 'GB') c = 'UK';
  return RULES[c] || null;
}

export const countries = Object.keys(RULES);
export default taxRules;
