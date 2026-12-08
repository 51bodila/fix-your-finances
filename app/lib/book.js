// The book in memory: the full text, the replayed state, and writes that show up at once.
// The UI talks only to this. Where the lines go (Google Docs, device storage, nowhere for the demo) is the `write` function.
import { parse, replay, formatLine, newId, monthSummary, listMonths, quickParse, fromMinor } from '/engine/index.js';

const pad = (n) => String(n).padStart(2, '0');
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export function createBook({ text = '', write = async () => {}, now = () => new Date(), rates, isDemo = false } = {}) {
  let body = text.endsWith('\n') || !text ? text : text + '\n';
  let events = parse(body);
  let state = replay(events, { rates });
  const listeners = new Set();
  const emit = () => listeners.forEach((fn) => { try { fn(api); } catch (e) { console.error(e); } });

  function rebuild() { events = parse(body); state = replay(events, { rates }); emit(); }

  async function appendLines(lines) {
    body += lines.map((l) => l + '\n').join('');
    rebuild(); // optimistic: numbers change before the write finishes
    try { await write(lines); } catch (e) { console.warn('write queued', e); }
  }

  const api = {
    get isDemo() { return isDemo; },
    state: () => state,
    text: () => body,
    months: () => listMonths(state),
    summary(month) {
      const today = ymd(now());
      return monthSummary(state, month || today.slice(0, 7), { today });
    },
    add(input) {
      const p = state.profile || {};
      const res = quickParse(String(input || ''), {
        now: now(), currency: p.currency || 'USD', rules: state.rules, categories: state.categories, accounts: state.accounts,
      });
      if (!res) return { error: 'Add an amount, like "coffee 4".' };
      const event = { ...res.event, src: 'app', id: newId(state.ids) };
      const line = formatLine(event);
      appendLines([line]);
      return { event, line, needsCategory: res.needsCategory };
    },
    addEvent(event) {
      const e = { ...event, id: event.id || newId(state.ids), src: event.src || 'app' };
      appendLines([formatLine(e)]);
      return e;
    },
    fix(id, fields) { appendLines([formatLine({ type: 'fix', id, fields })]); },
    del(id) { appendLines([formatLine({ type: 'del', id })]); },
    appendRaw(lines) { return appendLines(lines.filter(Boolean)); },
    chips(n = 6) {
      const since = ymd(new Date(now().getTime() - 60 * 864e5));
      const seen = new Map();
      for (const op of state.ops) {
        if (op.amount >= 0 || op.date < since || !op.desc) continue;
        const key = op.desc.toLowerCase().trim();
        const hit = seen.get(key) || { count: 0, op };
        hit.count++; hit.op = op; seen.set(key, hit);
      }
      return [...seen.values()].sort((a, b) => b.count - a.count).slice(0, n).map(({ op }) => {
        const amt = fromMinor(Math.abs(op.amount), op.currency).replace(/\.0+$/, '');
        const label = op.desc.charAt(0).toUpperCase() + op.desc.slice(1);
        return { label, text: `${op.desc} ${amt}${op.currency !== (state.profile?.currency || op.currency) ? ' ' + op.currency.toLowerCase() : ''}` };
      });
    },
    setText(full) { body = full.endsWith('\n') || !full ? full : full + '\n'; rebuild(); },
    setRates(r) { rates = r; rebuild(); },
    on(evt, fn) { if (evt !== 'change') return () => {}; listeners.add(fn); return () => listeners.delete(fn); },
  };
  return api;
}
