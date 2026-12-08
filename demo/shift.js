// Moves a demo book in time so it always looks current.
// shiftBook(text, today) shifts every date by whole days so the book's last op lands exactly on
// today; month values (budget, summary, goal by=) move by the month difference between the shifted
// and the original last op date. Events dated after today are dropped (with any fix/del of them).
// Every other byte stays as it was. Pure: no imports, browser and Node.

const DATE = /^(\d{4})-(\d{2})-(\d{2})(.*)$/;      // YYYY-MM-DD with an optional tail (" 18:20", "T18:30")
const MONTH = /^(\d{4})-(\d{2})$/;
const DATED_KEYS = new Set(['created', 'date', 'by', 'at']);
const SEP = ' | ';
const DAY = 86400000;

function pad(n, w = 2) {
  return String(n).padStart(w, '0');
}

function dayNum(y, m, d) {
  return Math.round(Date.UTC(y, m - 1, d) / DAY);
}

function fromDayNum(n) {
  const t = new Date(n * DAY);
  return `${pad(t.getUTCFullYear(), 4)}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

// Shifts a date-like value (days for a full date, months for YYYY-MM); anything else comes back unchanged.
function shiftValue(v, days, months) {
  let m = DATE.exec(v);
  if (m) return fromDayNum(dayNum(+m[1], +m[2], +m[3]) + days) + m[4];
  m = MONTH.exec(v);
  if (m) {
    const t = +m[1] * 12 + (+m[2] - 1) + months;
    return `${pad(Math.floor(t / 12), 4)}-${pad((t % 12 + 12) % 12 + 1)}`;
  }
  return v;
}

function todayString(today) {
  if (typeof today === 'string' && /^\d{4}-\d{2}-\d{2}/.test(today)) return today.slice(0, 10);
  const d = today instanceof Date ? today : new Date(today);
  return `${pad(d.getFullYear(), 4)}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

// The event date of a line (positional field 1 when it is a full date), or null.
function eventDate(fields) {
  const f = fields[1];
  if (f === undefined) return null;
  const m = /^(\d{4}-\d{2}-\d{2})(?: \d{2}:\d{2})?$/.exec(f.trim());
  return m ? m[1] : null;
}

function idOf(fields) {
  for (let i = 1; i < fields.length; i++) {
    const f = fields[i].trim();
    if (f.startsWith('id=')) return f.slice(3);
  }
  return null;
}

/**
 * @param {string} text  the book
 * @param {Date|string} [today]  a Date (its local calendar day is used) or 'YYYY-MM-DD'
 * @returns {string} the shifted book
 */
export function shiftBook(text, today = new Date()) {
  if (typeof text !== 'string' || text === '') return text;
  const todayStr = todayString(today);

  // Keep the line breaks exactly as they were: [line, eol, line, eol, ..., line].
  const parts = text.split(/(\r\n|\n)/);

  // The anchor is the date of the last op (fall back to any dated event if there are no ops).
  let lastOp = null, lastAny = null;
  for (let i = 0; i < parts.length; i += 2) {
    const line = parts[i];
    if (!line || line.trimStart().startsWith('#')) continue;
    const fields = line.split(SEP);
    const d = eventDate(fields);
    if (!d) continue;
    if (lastAny === null || d > lastAny) lastAny = d;
    if (fields[0].trim() === 'op' && (lastOp === null || d > lastOp)) lastOp = d;
  }
  const anchor = lastOp || lastAny;
  if (anchor === null) return text;
  const [ay, am, ad] = anchor.split('-').map(Number);
  const [ty, tm, td] = todayStr.split('-').map(Number);
  const days = dayNum(ty, tm, td) - dayNum(ay, am, ad);
  const months = (ty * 12 + tm) - (ay * 12 + am);

  const dropped = new Set();
  const keep = new Array(parts.length).fill(true);
  for (let i = 0; i < parts.length; i += 2) {
    const line = parts[i];
    if (!line || line.trimStart().startsWith('#') || !line.includes(SEP)) continue;
    const fields = line.split(SEP);
    let changed = false;

    if (days !== 0 || months !== 0) {
      const p1 = fields[1].trim();
      if (DATE.test(p1) || MONTH.test(p1)) {
        const nv = shiftValue(p1, days, months);
        if (nv !== p1) {
          const lead = fields[1].slice(0, fields[1].indexOf(p1));
          fields[1] = lead + nv + fields[1].slice(lead.length + p1.length);
          changed = true;
        }
      }
      for (let k = 2; k < fields.length; k++) {
        const eq = fields[k].indexOf('=');
        if (eq < 1) continue;
        if (!DATED_KEYS.has(fields[k].slice(0, eq).trim())) continue;
        const val = fields[k].slice(eq + 1);
        const v = val.trim();
        const nv = shiftValue(v, days, months);
        if (nv !== v) {
          const lead = val.slice(0, val.indexOf(v));
          fields[k] = fields[k].slice(0, eq + 1) + lead + nv + val.slice(lead.length + v.length);
          changed = true;
        }
      }
    }

    const d = eventDate(fields);
    if (d && d > todayStr) {
      keep[i] = false;
      const id = idOf(fields);
      if (id) dropped.add(id);
      continue;
    }
    if (changed) parts[i] = fields.join(SEP);
  }

  // A fix or del of a dropped event goes with it.
  if (dropped.size) {
    for (let i = 0; i < parts.length; i += 2) {
      if (!keep[i] || !parts[i]) continue;
      const fields = parts[i].split(SEP);
      const type = fields[0].trim();
      if ((type === 'fix' || type === 'del') && dropped.has(idOf(fields))) keep[i] = false;
    }
  }

  let out = '';
  for (let i = 0; i < parts.length; i += 2) {
    if (!keep[i]) continue;          // a dropped line takes its own line break with it
    out += parts[i];
    if (i + 1 < parts.length) out += parts[i + 1];
  }
  return out;
}

export default shiftBook;
