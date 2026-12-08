// "Ask Claude" card on the dashboard: questions built from this person's own month. A tap copies a
// ready prompt (the question + where the book lives) to paste into Claude. The app never talks to
// Claude itself and sends nothing anywhere.
//   mountAskCard(el, { book, toast }) -> cleanup()
// No import from shell.js: that module boots the app on import, and concept pages reuse this card.
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

const ic = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const I = {
  where: ic('<rect x="3.5" y="5" width="17" height="15" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4"/>'),
  free: ic('<path d="M6 3.5h12v17l-3-2-3 2-3-2-3 2z"/><path d="M9 8.5h6M9 12h6"/>'),
  over: ic('<path d="M12 4 21 19.5H3z"/><path d="M12 10v4M12 17h.01"/>'),
  goal: ic('<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><path d="M12 12h.01"/>'),
  subs: ic('<path d="M4 12a8 8 0 0 1 13.7-5.6L20 8.5"/><path d="M20 4v4.5h-4.5"/><path d="M20 12a8 8 0 0 1-13.7 5.6L4 15.5"/><path d="M4 20v-4.5h4.5"/>'),
  tax: ic('<path d="M7 17 17 7"/><circle cx="7.5" cy="7.5" r="2.5"/><circle cx="16.5" cy="16.5" r="2.5"/>'),
  close: ic('<path d="M4.5 12.5 9.5 17.5 19.5 6.5"/>'),
  copied: ic('<path d="M5 12.5 10 17.5 19 7"/>'),
};

const pad = (n) => String(n).padStart(2, '0');
const monthName = (ym) => new Date(`${ym}-01T12:00:00`).toLocaleDateString('en-US', { month: 'long' });
const byName = (ym) => new Date(`${ym}-01T12:00:00`).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });

// The questions come from the book: its month, its over-limit category, its dated goal.
export function askQuestions(s, state = {}) {
  const m = monthName(s.month);
  const qs = [{ icon: 'where', q: `Where did my money go in ${m}?` }];
  qs.push({ icon: 'free', q: 'How much is really free after rent and bills?' });
  const over = (s.byCategory || [])
    .filter((c) => c.type !== 'income' && c.limit != null && c.amount > c.limit)
    .sort((a, b) => (b.amount - b.limit) - (a.amount - a.limit))[0];
  qs.push(over
    ? { icon: 'over', q: `Why is ${over.name} over its limit?` }
    : { icon: 'over', q: 'Which category should I watch this month?' });
  const goal = (s.goals || []).find((g) => g.by && g.pct < 1) || (s.goals || []).find((g) => g.pct < 1);
  qs.push(goal
    ? { icon: 'goal', q: goal.by ? `Am I on track for ${goal.name} by ${byName(goal.by)}?` : `How soon can I finish ${goal.name}?` }
    : { icon: 'goal', q: 'How fast could I save three months of costs?' });
  const cats = Object.values(state.categories || {});
  if (cats.some((c) => /subscri/i.test(c.name || c.id || ''))) qs.push({ icon: 'subs', q: 'Which subscriptions could I drop?' });
  qs.push({ icon: 'tax', q: 'How much should I set aside for taxes?' });
  qs.push({ icon: 'close', q: `Close ${m} and plan the next month.` });
  return qs.slice(0, 6);
}

export function askPrompt(question, today = new Date()) {
  const date = `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`;
  return `${question}\n\nUse my book, the Google Doc "My Finances" (fix-your-finances format), and follow https://ai-bookkeeping.fullist.dev/rules.md. Today is ${date}. Lead with the answer and its key number in one sentence, then a short table if it helps.`;
}

async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch {}
  try {
    const ta = Object.assign(document.createElement('textarea'), { value: text });
    ta.setAttribute('readonly', ''); ta.style.cssText = 'position:fixed;opacity:0;top:0';
    document.body.append(ta); ta.select();
    const ok = document.execCommand('copy'); ta.remove(); return ok;
  } catch { return false; }
}

function ensureStyles() {
  const href = '/app/ui/ask.css';
  let link = document.querySelector(`link[href="${href}"]`);
  if (link?.sheet) return Promise.resolve();
  if (!link) { link = Object.assign(document.createElement('link'), { rel: 'stylesheet', href }); document.head.append(link); }
  return new Promise((r) => { link.addEventListener('load', r, { once: true }); link.addEventListener('error', r, { once: true }); setTimeout(r, 1500); });
}

export async function mountAskCard(el, { book, toast } = {}) {
  await ensureStyles();
  const card = document.createElement('article');
  card.className = 'card ask';
  card.setAttribute('aria-labelledby', 'ask-t');
  el.replaceChildren(card);
  let timers = [];

  function render() {
    const s = book.summary();
    const qs = askQuestions(s, book.state());
    card.innerHTML = `
      <header class="ask__head">
        <h2 class="card__title" id="ask-t">Ask Claude about ${esc(monthName(s.month))}</h2>
        <p class="ask__sub">Tap a question to copy it with what Claude needs, then paste it into Claude.</p>
      </header>
      <ul class="ask__tiles" role="list" data-tiles>
        ${qs.map((x, i) => `
          <li class="ask__item">
            <button type="button" class="ask__tile" data-i="${i}" aria-label="Copy for Claude: ${esc(x.q)}">
              <span class="ask__ic" data-ic>${I[x.icon] || I.where}</span>
              <span class="ask__q">${esc(x.q)}</span>
            </button>
          </li>`).join('')}
      </ul>
      <div class="ask__dots" aria-hidden="true">${qs.map((_, i) => `<i data-dot="${i}"${i === 0 ? ' data-on' : ''}></i>`).join('')}</div>`;
    card._qs = qs;
    watchDots();
  }

  // Dots follow the tile at the left edge of the strip (phone only; on desktop every tile shows).
  let raf = 0, list = null;
  const onScroll = () => {
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => {
      const first = list?.querySelector('.ask__item');
      if (!first) return;
      const step = first.getBoundingClientRect().width + parseFloat(getComputedStyle(list).columnGap || '0');
      const max = list.scrollWidth - list.clientWidth;
      const n = card._qs.length;
      const i = list.scrollLeft >= max - 2 ? n - 1 : Math.round(list.scrollLeft / step);
      card.querySelectorAll('[data-dot]').forEach((d) => d.toggleAttribute('data-on', Number(d.dataset.dot) === i));
    });
  };
  function watchDots() {
    list?.removeEventListener('scroll', onScroll);
    list = card.querySelector('[data-tiles]');
    list.addEventListener('scroll', onScroll, { passive: true });
  }

  card.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-i]');
    if (!b) return;
    const q = card._qs?.[Number(b.dataset.i)]?.q;
    if (!q) return;
    const ok = await copyText(askPrompt(q));
    toast?.(ok ? 'Copied. Paste it into Claude.' : 'Could not copy. Try again.', { tone: ok ? 'ok' : 'error' });
    if (!ok) return;
    const icEl = b.querySelector('[data-ic]');
    const was = icEl.innerHTML;
    b.dataset.copied = '';
    icEl.innerHTML = I.copied;
    if (!reducedMotion()) icEl.animate?.([{ transform: 'scale(0.6)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 220, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' });
    timers.push(setTimeout(() => { delete b.dataset.copied; icEl.innerHTML = was; }, 1600));
  });

  render();
  const off = book.on?.('change', () => { if (document.contains(card)) render(); });
  return () => { off?.(); list?.removeEventListener('scroll', onScroll); cancelAnimationFrame(raf); timers.forEach(clearTimeout); };
}

// Shared with the dashboard's "Paste the prompt" section (phone mockup tiles).
export { I as ASK_ICONS, copyText };
