// Home: what this is, the prompt, how the data travels, privacy, install, questions, honest limits.
// mountHome(el, ctx) renders into the shell's view and returns a cleanup function.
// Motion: the 3D objects arrive on a small spring, the lines of "How it works" draw themselves when the
// section scrolls in, and two notes ("coffee 4", then the entry Claude makes of it) travel the path.
// Only transform, opacity and stroke-dashoffset move. Reduced motion = everything static and drawn.
import { ICONS, esc, segmented, reducedMotion } from './shell.js';

const PROMPT = 'Be my accountant. Read https://ai-bookkeeping.fullist.dev/start.md and follow it step by step.';
const REPO = 'https://github.com/51bodila/fix-your-finances';
const X_URL = 'https://x.com/51bodila';
const PORTRAIT = '/app/assets/bodila.webp';
const CSS_HREF = '/app/ui/home.css';

const IC = {
  copy: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8.5" y="8.5" width="11.5" height="11.5" rx="2.6"/><path d="M15.5 8.5V6.3A2.3 2.3 0 0 0 13.2 4H6.3A2.3 2.3 0 0 0 4 6.3v6.9a2.3 2.3 0 0 0 2.3 2.3h2.2"/></svg>',
  check: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>',
  share: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 14.5v-11M8.2 7.2 12 3.5l3.8 3.7"/><path d="M8.5 10H7.2A2.2 2.2 0 0 0 5 12.2v6.1a2.2 2.2 0 0 0 2.2 2.2h9.6a2.2 2.2 0 0 0 2.2-2.2v-6.1a2.2 2.2 0 0 0-2.2-2.2h-1.3"/></svg>',
  add: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="4"/><path d="M12 8.5v7M8.5 12h7"/></svg>',
  dots: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="5.5" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="12" cy="18.5" r="1.4"/></svg>',
  install: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v10M7.5 9.5 12 14l4.5-4.5"/><path d="M5 18.5h14"/></svg>',
  plus: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5.5v13M5.5 12h13"/></svg>',
};

/* ------------------------------------------------------------------ helpers */
function loadCss() {
  let link = document.querySelector(`link[href="${CSS_HREF}"]`);
  if (link?.sheet) return Promise.resolve();
  if (!link) {
    link = Object.assign(document.createElement('link'), { rel: 'stylesheet', href: CSS_HREF });
    document.head.append(link);
  }
  return new Promise((r) => { link.addEventListener('load', r, { once: true }); link.addEventListener('error', r, { once: true }); setTimeout(r, 1500); });
}

const pad2 = (n) => String(n).padStart(2, '0');

// A small spring (damping ratio 0.72, about 4% overshoot) as a CSS linear() easing, so WAAPI can run it
// off the main thread. Browsers without linear() get the strong ease-out from the tokens.
const SPRING = (() => {
  const z = 0.72, w = 4.6 / z, wd = w * Math.sqrt(1 - z * z), n = 40, pts = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    pts.push(i === n ? 1 : +(1 - Math.exp(-z * w * t) * (Math.cos(wd * t) + (z * w / wd) * Math.sin(wd * t))).toFixed(4));
  }
  const s = `linear(${pts.join(', ')})`;
  return typeof CSS !== 'undefined' && CSS.supports?.('animation-timing-function', s) ? s : 'cubic-bezier(0.23, 1, 0.32, 1)';
})();
const EASE_IN_OUT = 'cubic-bezier(0.77, 0, 0.175, 1)';
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

function seeded(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Old browsers and some in-app webviews: the hidden-textarea way.
    const ta = Object.assign(document.createElement('textarea'), { value: text, readOnly: true });
    ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0;pointer-events:none;font-size:16px';
    document.body.append(ta);
    ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch {}
    ta.remove();
    return ok;
  }
}

function money4(currency) {
  try { return '−' + new Intl.NumberFormat('en', { style: 'currency', currency, currencyDisplay: 'narrowSymbol' }).format(4); }
  catch { return '−4.00'; }
}

/* ------------------------------------------------------------------ markup */
function avatarHtml(photo, name, size) {
  return photo
    ? `<img src="${esc(photo)}" alt="" width="${size}" height="${size}" decoding="async">`
    : `<span class="home-initial" aria-hidden="true">${esc((name || 'You').charAt(0).toUpperCase())}</span>`;
}

function view({ photo, name, currency }) {
  const now = new Date();
  const line = `op | ${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())} ${pad2(now.getHours())}:${pad2(now.getMinutes())} | -4.00 ${currency} | coffee | cat=cafe`;
  return `
  <div class="home">
    <header class="home-top">
      <a class="home-top__logo" href="#/" aria-label="Fix your finances, Dashboard"><img src="/app/assets/icon-192.png" alt="" width="40" height="40"></a>
      <a class="home-top__me" href="#/settings" aria-label="Your photo and settings">${avatarHtml(photo, name, 40)}</a>
    </header>

    <header class="home-head">
      <h1 class="home-head__title">Claude becomes your accountant.</h1>
      <div class="home-head__side">
        <p class="home-head__lead">Type <b>“coffee 4”</b> in Claude or right here. It lands in your own Google Doc and on this dashboard in seconds.</p>
        <a class="btn btn--sm home-head__try" href="#/">Open the dashboard</a>
      </div>
    </header>

    <div class="home-grid">
      <section class="card home-prompt" aria-labelledby="hp-t">
        <header class="home-prompt__head">
          <h2 class="home-h2" id="hp-t">Paste this into Claude</h2>
          <div class="seg home-prompt__seg" role="tablist" aria-label="Where you use Claude" data-prompt-seg>
            <span class="seg__thumb" aria-hidden="true"></span>
            <button type="button" class="seg__btn" role="tab" id="hp-tab-app" aria-selected="true" aria-controls="hp-panel" data-value="app">Claude app</button>
            <button type="button" class="seg__btn" role="tab" id="hp-tab-code" aria-selected="false" aria-controls="hp-panel" data-value="code">Claude Code</button>
          </div>
        </header>
        <div class="home-prompt__panel" id="hp-panel" role="tabpanel" aria-labelledby="hp-tab-app" data-prompt-panel>
          <p class="home-prompt__text" data-prompt-text>${esc(PROMPT)}</p>
          <p class="home-prompt__code" data-prompt-code hidden>Claude Code can also keep a local folder and show this dashboard.</p>
        </div>
        <div class="home-prompt__actions">
          <button type="button" class="btn btn--primary home-copy" data-copy>
            <span class="home-copy__ic" aria-hidden="true">${IC.copy}</span><span class="home-copy__label" data-copy-label>Copy prompt</span>
          </button>
          <button type="button" class="btn btn--ghost home-copy-full" data-copy-full>Copy full prompt</button>
        </div>
        <p class="home-prompt__after">Send it. Claude asks a few questions, then creates one Google Doc called My Finances. If your Claude can’t open links, use <b>Copy full prompt</b>.</p>
      </section>

      <section class="card card--blue home-blue" aria-labelledby="hb-t">
        <h2 class="home-blue__title" id="hb-t">Your book is one Google Doc</h2>
        <div class="home-blue__stage">
          <img class="home-blue__obj" src="/app/assets/obj-book-320.webp" srcset="/app/assets/obj-book-320.webp 320w, /app/assets/obj-book.webp 640w" sizes="(min-width: 900px) 320px, 70vw" alt="" width="320" height="320" data-enter="spring">
          <p class="home-blue__bubble glass--clear" data-enter="rise"><span class="sr-only">You type: </span>coffee 4</p>
        </div>
        <div class="home-blue__strip" data-enter="rise">
          <p class="home-blue__label"><span class="home-blue__tick" aria-hidden="true">${IC.check}</span>New line in your Google Doc</p>
          <p class="home-blue__line">${esc(line)}</p>
        </div>
      </section>

      <section class="card home-flow" aria-labelledby="hf-t">
        <header class="home-flow__head">
          <h2 class="home-h2" id="hf-t">How it works</h2>
          <p class="home-flow__aside">Your data takes this path. We’re not on it.</p>
        </header>
        <div class="flow-map" data-map>
          <svg class="flow-map__svg" aria-hidden="true" focusable="false" data-svg></svg>
          <ul class="flow-map__nodes" role="list">
            <li class="node" data-node>
              <span class="node__pic node__pic--me" data-pic><span class="node__face">${avatarHtml(photo, name, 120)}</span></span>
              <span class="node__text"><span class="node__name">You</span><span class="node__does">type “coffee 4”</span></span>
            </li>
            <li class="node" data-node>
              <span class="node__pic" data-pic><img src="/app/assets/obj-chat-320.webp" srcset="/app/assets/obj-chat-320.webp 320w, /app/assets/obj-chat.webp 640w" sizes="160px" alt="" width="160" height="160"></span>
              <span class="node__text"><span class="node__name">Your Claude</span><span class="node__does">reads it as Coffee, ${esc(money4(currency).slice(1))}</span></span>
            </li>
            <li class="node" data-node>
              <span class="node__pic" data-pic><img src="/app/assets/obj-drive-320.webp" srcset="/app/assets/obj-drive-320.webp 320w, /app/assets/obj-drive.webp 640w" sizes="160px" alt="" width="160" height="160"></span>
              <span class="node__text"><span class="node__name">Your Google Doc</span><span class="node__does">keeps the line</span></span>
            </li>
            <li class="node" data-node>
              <span class="node__pic node__pic--app" data-pic><img src="/app/assets/icon-192.png" alt="" width="120" height="120"></span>
              <span class="node__text"><span class="node__name">This dashboard</span><span class="node__does">shows it in seconds</span></span>
            </li>
          </ul>
          <span class="flow-note" data-note="a" aria-hidden="true">coffee 4</span>
          <span class="flow-note" data-note="b" aria-hidden="true"><span class="flow-note__dot"></span>Coffee ${esc(money4(currency))}</span>
        </div>
        <ol class="home-steps">
          <li data-enter="rise"><h3 class="home-steps__t">Paste the prompt.</h3><p>Claude asks about your money, then makes your book in your Google Drive.</p></li>
          <li data-enter="rise"><h3 class="home-steps__t">Install the dashboard.</h3><p>Add it to your Home Screen, then connect Google Drive.</p></li>
          <li data-enter="rise"><h3 class="home-steps__t">Just type “coffee 4”.</h3><p>In Claude or right here. The numbers change in seconds.</p></li>
        </ol>
      </section>

      <section class="card home-privacy" aria-labelledby="hpv-t">
        <img class="home-privacy__pic" src="/app/assets/obj-shield-320.webp" srcset="/app/assets/obj-shield-320.webp 320w, /app/assets/obj-shield.webp 640w" sizes="200px" alt="" width="200" height="200" data-enter="spring">
        <div class="home-privacy__body">
          <h2 class="home-h2" id="hpv-t">We store nothing.</h2>
          <p class="home-lead">No accounts and no analytics in the app. Your book lives in your Google Drive and on your device, and the thinking happens in your own Claude.</p>
          <ul class="home-facts" role="list">
            <li><b>No sign-up.</b> There is no account with us to make, lose or leak.</li>
            <li><b>No server of ours.</b> This site is plain files. Your numbers never pass through us.</li>
            <li><b>One Doc only.</b> The dashboard can open just the Google Doc you pick, nothing else in your Drive.</li>
          </ul>
          <div class="home-privacy__code">
            <a class="btn btn--dark" href="${REPO}" target="_blank" rel="noopener">Read the code on GitHub <span class="home-ext" aria-hidden="true">${ICONS.arrow}</span></a>
            <p>Open source, MIT licence. Check every line, or run your own copy.</p>
          </div>
        </div>
      </section>

      <section class="card home-install" aria-labelledby="hi-t">
        <h2 class="home-h2" id="hi-t">Install the dashboard</h2>
        <p class="home-lead" data-install-lead>An icon on your Home Screen that opens full screen, offline too.</p>
        <div class="seg home-install__seg" role="tablist" aria-label="Your device" data-install-seg>
          <span class="seg__thumb" aria-hidden="true"></span>
          <button type="button" class="seg__btn" role="tab" id="hi-tab-iphone" aria-selected="false" aria-controls="hi-panel" data-value="iphone">iPhone</button>
          <button type="button" class="seg__btn" role="tab" id="hi-tab-android" aria-selected="false" aria-controls="hi-panel" data-value="android">Android</button>
          <button type="button" class="seg__btn" role="tab" id="hi-tab-computer" aria-selected="false" aria-controls="hi-panel" data-value="computer">Computer</button>
        </div>
        <div class="home-install__panel" id="hi-panel" role="tabpanel" data-install-panel></div>
      </section>

      <section class="card home-faq" aria-labelledby="hq-t">
        <h2 class="home-h2" id="hq-t">Questions</h2>
        <div class="faq" data-faq>${FAQ.map((f, i) => `
          <div class="faq__item">
            <h3 class="faq__q"><button type="button" class="faq__btn" id="faq-b${i}" aria-expanded="false" aria-controls="faq-a${i}">${esc(f.q)}<span class="faq__ic" aria-hidden="true">${IC.plus}</span></button></h3>
            <div class="faq__a" id="faq-a${i}" role="region" aria-labelledby="faq-b${i}" hidden><p>${f.a}</p></div>
          </div>`).join('')}
        </div>
      </section>

      <section class="card home-limits" aria-labelledby="hl-t">
        <h2 class="home-h2" id="hl-t">What it can’t do</h2>
        <ul class="home-limits__list" role="list">
          <li><b>Only monobank syncs by itself.</b> For any other bank, send Claude a statement once a month.</li>
          <li><b>Apple Pay can’t write into the icon on iPhone.</b> Card spends arrive through a synced bank.</li>
          <li><b>Taxes are an estimate</b> by your country’s rules, not tax advice.</li>
          <li><b>Not financial advice.</b> No tips, no promises about returns.</li>
          <li><b>Cash is typed by hand.</b> It takes about 3 seconds.</li>
        </ul>
        <a class="btn btn--sm home-limits__rules" href="/rules.md" target="_blank" rel="noopener">Read the rules Claude follows</a>
      </section>

      <footer class="card home-made">
        <span class="home-made__mark" aria-hidden="true"><img src="/app/assets/bodila-96.webp" alt="" width="52" height="52"></span>
        <p class="home-made__text">I built this to keep track of my own money. <a href="${X_URL}" target="_blank" rel="noopener">@51bodila</a></p>
        <div class="home-made__links">
          <a class="btn" href="/tools/">Free money calculators</a>
          <a class="btn btn--dark" href="${X_URL}" target="_blank" rel="noopener">Follow on X</a>
          <a class="btn home-made__gh" href="${REPO}" target="_blank" rel="noopener">${ICONS.github}<span>GitHub repo</span></a>
        </div>
      </footer>
    </div>
  </div>`;
}

const FAQ = [
  { q: 'Is it free?', a: 'Yes. The dashboard and the calculators are free. You only need your own Claude subscription.' },
  { q: 'What about taxes?', a: 'Claude estimates them by your country’s rules and shows how much to put aside each month. It’s an estimate, not tax advice.' },
  { q: 'Which banks sync by themselves?', a: 'monobank, for now. For any other bank, send Claude a statement once a month and it adds every line.' },
  { q: 'What if I delete the app?', a: 'Your book stays in your Google Drive. Install the dashboard again and connect the same Doc.' },
  { q: 'What if I stop using Claude?', a: 'Your book is plain text in your own Google Doc. It’s yours: read it, copy it, or open it with any other AI.' },
];

/* ------------------------------------------------------------------ install */
function installPanel(tab, st, copy) {
  const isIOS = st.platform.startsWith('ios');
  const btn = (label) => `<button type="button" class="btn btn--primary home-install__btn" data-install>${IC.install}<span>${esc(label)}</span></button>`;
  if (tab === 'iphone') {
    const first = st.platform === 'ios-other' ? `<p class="home-install__warn">${esc(copy['ios-other'])}</p>` : '';
    return `${first}
      <ol class="home-how" role="list">
        <li><span class="home-how__ic" aria-hidden="true">${IC.share}</span><span>Open this page in Safari and tap <b>Share</b>.</span></li>
        <li><span class="home-how__ic" aria-hidden="true">${IC.add}</span><span>Tap <b>Add to Home Screen</b>.</span></li>
      </ol>
      <p class="home-install__note"><b>${esc(copy.installFirst)}</b> iPhone keeps the icon’s storage apart from Safari, so connect Drive inside the icon.</p>`;
  }
  if (tab === 'android') {
    const live = st.platform === 'android' && st.canPrompt;
    return `${live ? `<div class="home-install__go">${btn(copy.android)}</div>` : ''}
      <ol class="home-how" role="list">
        <li><span class="home-how__ic" aria-hidden="true">${IC.dots}</span><span>${live ? 'Or open' : 'Open this page in Chrome, then open'} the browser menu.</span></li>
        <li><span class="home-how__ic" aria-hidden="true">${IC.add}</span><span>Tap <b>Install app</b> or <b>Add to Home screen</b>.</span></li>
      </ol>`;
  }
  const live = st.platform === 'desktop-chromium' && st.canPrompt;
  return `${live ? `<div class="home-install__go">${btn(copy['desktop-chromium'])}</div>` : ''}
    <ol class="home-how" role="list">
      <li><span class="home-how__ic" aria-hidden="true">${IC.install}</span><span>${live ? 'Or, in' : 'In'} Chrome or Edge: click the install icon at the right end of the address bar.</span></li>
      <li><span class="home-how__ic" aria-hidden="true">${IC.add}</span><span>In Safari on a Mac: <b>File</b>, then <b>Add to Dock</b>.</span></li>
    </ol>
    ${isIOS ? '' : '<p class="home-install__note">On your phone, open this same page and install it there too. One book, both screens.</p>'}`;
}

/* ------------------------------------------------------------------ how it works: the drawn path */
function cubicAt(p, t) {
  const u = 1 - t;
  return {
    x: u * u * u * p[0].x + 3 * u * u * t * p[1].x + 3 * u * t * t * p[2].x + t * t * t * p[3].x,
    y: u * u * u * p[0].y + 3 * u * u * t * p[1].y + 3 * u * t * t * p[2].y + t * t * t * p[3].y,
  };
}
const f1 = (n) => Math.round(n * 10) / 10;

// A cubic from a to b, sampled and nudged sideways by a gentle wave (zero at both ends), then smoothed
// back into a path: it reads as drawn by a steady hand, not by a ruler.
function wobbly(ctrl, seed) {
  const rnd = seeded(seed);
  const amp = 1.3 + rnd() * 0.9, freq = 1.3 + rnd() * 1.1, ph = rnd() * Math.PI * 2, N = 32;
  const pts = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const a = cubicAt(ctrl, Math.max(0, t - 0.01)), b = cubicAt(ctrl, Math.min(1, t + 0.01)), p = cubicAt(ctrl, t);
    const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1;
    const off = amp * Math.sin(2 * Math.PI * freq * t + ph) * Math.sin(Math.PI * t);
    pts.push({ x: p.x - (dy / len) * off, y: p.y + (dx / len) * off });
  }
  let d = `M${f1(pts[0].x)} ${f1(pts[0].y)}`;
  for (let i = 0; i < N; i++) {
    const p0 = pts[i - 1] || pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] || p2;
    d += ` C${f1(p1.x + (p2.x - p0.x) / 6)} ${f1(p1.y + (p2.y - p0.y) / 6)} ${f1(p2.x - (p3.x - p1.x) / 6)} ${f1(p2.y - (p3.y - p1.y) / 6)} ${f1(p2.x)} ${f1(p2.y)}`;
  }
  const e = pts[N], q = pts[N - 3];
  const ux = e.x - q.x, uy = e.y - q.y, ul = Math.hypot(ux, uy) || 1;
  const wing = (s) => {
    const c = Math.cos(s * 0.5), si = Math.sin(s * 0.5), vx = -ux / ul, vy = -uy / ul;
    return { x: e.x + 10 * (vx * c - vy * si), y: e.y + 10 * (vx * si + vy * c) };
  };
  const w1 = wing(1), w2 = wing(-1);
  const arrow = `M${f1(w1.x)} ${f1(w1.y)} L${f1(e.x)} ${f1(e.y)} L${f1(w2.x)} ${f1(w2.y)}`;
  return { d, arrow, pts };
}

function geometry(map) {
  const box = map.getBoundingClientRect();
  const pics = [...map.querySelectorAll('[data-pic]')].map((p) => {
    const r = p.getBoundingClientRect();
    return { x: r.left - box.left, y: r.top - box.top, w: r.width, h: r.height, cx: r.left - box.left + r.width / 2, cy: r.top - box.top + r.height / 2 };
  });
  const row = map.dataset.mode === 'row';
  const gap = 8;
  const segs = [];
  for (let i = 0; i < pics.length - 1; i++) {
    const A = pics[i], B = pics[i + 1];
    let ctrl;
    if (row) {
      // out of the right side, a low arc, into the left side
      const a = { x: A.x + A.w + gap, y: A.cy }, b = { x: B.x - gap, y: B.cy };
      const k = (b.x - a.x) * 0.38, lift = Math.min(34, (b.x - a.x) * 0.2);
      ctrl = [a, { x: a.x + k, y: a.y - lift }, { x: b.x - k, y: b.y - lift }, b];
    } else {
      // zigzag down the card: out of the bottom, into the top of the next picture
      const a = { x: A.cx, y: A.y + A.h + gap }, b = { x: B.cx, y: B.y - gap };
      const k = Math.max(28, (b.y - a.y) * 0.9);
      ctrl = [a, { x: a.x, y: a.y + k }, { x: b.x, y: b.y - k }, b];
    }
    segs.push(wobbly(ctrl, 7 + i * 13));
  }
  return { w: box.width, h: box.height, segs };
}

// The two notes ride the path in one loop: "coffee 4" from you to Claude, then the entry Claude made
// of it (Coffee, -4) into the Doc and on to this dashboard, where the icon gives a small nod.
const LOOP = 8200;
// Keeps a note of half-width `half` inside a map `W` wide, so it never pokes out of the card.
const noteAt = (p, half, W) => `translate(${f1(Math.min(W - half - 2, Math.max(half + 2, p.x)))}px, ${f1(p.y)}px) translate(-50%, -50%)`;
function noteFrames(segs, W, halfA, halfB) {
  const T = LOOP;
  const at = (ms) => Math.min(1, Math.max(0, ms / T));
  let half = halfA;
  const pos = (p, o) => ({ transform: noteAt(p, half, W), opacity: o });
  const travel = (frames, pts, t0, t1, o = 1) => {
    const M = 24;
    for (let j = 0; j <= M; j++) {
      const s = easeInOut(j / M) * (pts.length - 1);
      const i = Math.floor(s), f = s - i, p = pts[i], q = pts[Math.min(pts.length - 1, i + 1)];
      frames.push({ offset: at(t0 + ((t1 - t0) * j) / M), ...pos({ x: p.x + (q.x - p.x) * f, y: p.y + (q.y - p.y) * f }, o) });
    }
  };
  const [s0, s1, s2] = segs.map((s) => s.pts);
  const first = (pts) => pts[0], last = (pts) => pts[pts.length - 1];
  const A = [{ offset: 0, ...pos(first(s0), 0) }, { offset: at(300), ...pos(first(s0), 1) }];
  travel(A, s0, 600, 2100);
  A.push({ offset: at(2350), ...pos(last(s0), 0) }, { offset: 1, ...pos(last(s0), 0) });
  half = halfB;
  const B = [{ offset: 0, ...pos(first(s1), 0) }, { offset: at(2300), ...pos(first(s1), 0) }, { offset: at(2600), ...pos(first(s1), 1) }];
  travel(B, s1, 2700, 4200);
  B.push({ offset: at(4350), ...pos(last(s1), 0) }, { offset: at(4450), ...pos(first(s2), 0) }, { offset: at(4650), ...pos(first(s2), 1) });
  travel(B, s2, 4700, 6200);
  B.push({ offset: at(6400), ...pos(last(s2), 0) }, { offset: 1, ...pos(last(s2), 0) });
  const nod = [
    { offset: 0, transform: 'scale(1)' }, { offset: at(6200), transform: 'scale(1)', easing: 'cubic-bezier(0.23, 1, 0.32, 1)' },
    { offset: at(6400), transform: 'scale(1.07)', easing: 'cubic-bezier(0.23, 1, 0.32, 1)' }, { offset: at(6900), transform: 'scale(1)' }, { offset: 1, transform: 'scale(1)' },
  ];
  return { A, B, nod };
}

function mountFlow(root, motion) {
  const map = root.querySelector('[data-map]');
  const svg = root.querySelector('[data-svg]');
  const nodes = [...map.querySelectorAll('[data-node]')];
  const noteA = map.querySelector('[data-note="a"]'), noteB = map.querySelector('[data-note="b"]');
  const appPic = nodes[3]?.querySelector('img');
  const NS = 'http://www.w3.org/2000/svg';
  let drawn = !motion, loop = [], timers = [], seen = false, raf = 0, lastKey = '';

  if (motion) nodes.forEach((n) => (n.dataset.pending = ''));

  const build = () => {
    const mode = map.clientWidth >= 720 ? 'row' : 'zig';
    map.dataset.mode = mode;
    const g = geometry(map);
    const key = `${mode}:${Math.round(g.w)}x${Math.round(g.h)}`;
    if (key === lastKey) return null;
    lastKey = key;
    svg.setAttribute('viewBox', `0 0 ${f1(g.w)} ${f1(g.h)}`);
    svg.setAttribute('width', f1(g.w));
    svg.setAttribute('height', f1(g.h));
    svg.replaceChildren();
    const paths = g.segs.map((s) => {
      const line = document.createElementNS(NS, 'path');
      line.setAttribute('d', s.d);
      line.setAttribute('class', 'flow-map__line');
      const head = document.createElementNS(NS, 'path');
      head.setAttribute('d', s.arrow);
      head.setAttribute('class', 'flow-map__head');
      svg.append(line, head);
      const L = Math.ceil(line.getTotalLength()) + 2, H = Math.ceil(head.getTotalLength()) + 2;
      for (const [el, len] of [[line, L], [head, H]]) {
        el.style.strokeDasharray = `${len} ${len}`;
        el.style.strokeDashoffset = drawn ? '0' : String(len);
      }
      return { line, head, L, H };
    });
    return { g, paths };
  };

  let geo = build();

  const placeStatic = () => {
    // Reduced motion: both notes rest on the path, one on the first line, one on the last.
    const s0 = geo.g.segs[0].pts, s2 = geo.g.segs[geo.g.segs.length - 1].pts;
    const mid = (pts) => pts[Math.floor(pts.length / 2)];
    for (const [el, p] of [[noteA, mid(s0)], [noteB, mid(s2)]]) {
      el.style.transform = noteAt(p, el.offsetWidth / 2, geo.g.w);
      el.style.opacity = '1';
    }
  };

  const startLoop = () => {
    loop.forEach((a) => a.cancel());
    const { A, B, nod } = noteFrames(geo.g.segs, geo.g.w, noteA.offsetWidth / 2, noteB.offsetWidth / 2);
    loop = [
      noteA.animate(A, { duration: LOOP, iterations: Infinity }),
      noteB.animate(B, { duration: LOOP, iterations: Infinity }),
    ];
    if (appPic) loop.push(appPic.animate(nod, { duration: LOOP, iterations: Infinity }));
    if (!visible) loop.forEach((a) => a.pause());
  };

  const draw = () => {
    if (seen) return;
    seen = true;
    if (!motion) return;
    const step = 520;
    nodes.forEach((n, i) => {
      timers.push(setTimeout(() => {
        delete n.dataset.pending;
        n.animate([{ opacity: 0, transform: 'translateY(16px) scale(0.92)' }, { opacity: 1, transform: 'none' }], { duration: 760, easing: SPRING });
      }, i * step));
    });
    geo.paths.forEach((p, i) => {
      const t0 = i * step + 260;
      p.line.animate([{ strokeDashoffset: p.L }, { strokeDashoffset: 0 }], { duration: 560, delay: t0, easing: EASE_IN_OUT, fill: 'both' });
      p.head.animate([{ strokeDashoffset: p.H }, { strokeDashoffset: 0 }], { duration: 180, delay: t0 + 540, easing: 'cubic-bezier(0.23, 1, 0.32, 1)', fill: 'both' });
    });
    timers.push(setTimeout(() => { drawn = true; startLoop(); }, nodes.length * step + 500));
  };

  let visible = false;
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) {
      visible = e.isIntersecting;
      if (visible && e.intersectionRatio >= 0.3) draw();
      loop.forEach((a) => (visible ? a.play() : a.pause()));
    }
  }, { threshold: [0, 0.3] });
  io.observe(map);

  if (!motion) placeStatic();

  const ro = new ResizeObserver(() => {
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => {
      const next = build();
      if (!next) return;
      geo = next;
      if (!motion) placeStatic();
      else if (drawn) startLoop();
    });
  });
  ro.observe(map);

  return () => {
    io.disconnect();
    ro.disconnect();
    cancelAnimationFrame(raf);
    timers.forEach(clearTimeout);
    loop.forEach((a) => a.cancel());
  };
}

/* ------------------------------------------------------------------ entrances for the other objects */
function mountEntrances(root, motion) {
  const els = [...root.querySelectorAll('[data-enter]')];
  if (!motion) return () => {};
  els.forEach((el) => (el.dataset.pending = ''));
  const run = (el, delay) => {
    delete el.dataset.pending;
    const spring = el.dataset.enter === 'spring';
    el.animate(
      spring
        ? [{ opacity: 0, transform: 'translateY(18px) scale(0.92)' }, { opacity: 1, transform: 'none' }]
        : [{ opacity: 0, transform: 'translateY(10px) scale(0.97)' }, { opacity: 1, transform: 'none' }],
      { duration: spring ? 820 : 520, delay, easing: spring ? SPRING : 'cubic-bezier(0.23, 1, 0.32, 1)', fill: 'backwards' },
    );
  };
  const io = new IntersectionObserver((entries) => {
    const hits = entries.filter((e) => e.isIntersecting).map((e) => e.target);
    hits.forEach((el) => {
      io.unobserve(el);
      // inside one card: the object first, then what sits on it
      const card = el.closest('.card');
      const order = [...card.querySelectorAll('[data-enter]')].indexOf(el);
      run(el, 80 + order * 140);
    });
  }, { threshold: 0.25 });
  els.forEach((el) => io.observe(el));
  return () => io.disconnect();
}

/* ------------------------------------------------------------------ mount */
export async function mountHome(el, ctx = {}) {
  await loadCss();
  const book = ctx.book;
  const prefs = ctx.prefs;
  let profile = {};
  try { profile = book?.state?.().profile || {}; } catch {}
  const name = (profile.name || prefs?.get?.('name') || '').trim();
  const photo = prefs?.get?.('photo') || (book?.isDemo ? PORTRAIT : null);
  const currency = /^[A-Z]{3}$/.test(profile.currency || '') ? profile.currency : 'USD';

  el.innerHTML = view({ photo, name, currency });
  const root = el.querySelector('.home');
  const motion = !reducedMotion();
  const cleanups = [];
  const toast = ctx.toast || (() => {});

  /* prompt card */
  const promptText = root.querySelector('[data-prompt-text]');
  const codeLine = root.querySelector('[data-prompt-code]');
  const panel = root.querySelector('[data-prompt-panel]');
  const seg = segmented(root.querySelector('[data-prompt-seg]'), (v) => {
    codeLine.hidden = v !== 'code';
    panel.setAttribute('aria-labelledby', v === 'code' ? 'hp-tab-code' : 'hp-tab-app');
    if (v === 'code' && motion) codeLine.animate([{ opacity: 0, transform: 'translateY(-4px)' }, { opacity: 1, transform: 'none' }], { duration: 200, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' });
  });
  cleanups.push(() => seg.destroy());

  const copyBtn = root.querySelector('[data-copy]');
  const copyLabel = root.querySelector('[data-copy-label]');
  const copyIc = root.querySelector('.home-copy__ic');
  let resetTimer = 0;
  const copied = () => {
    clearTimeout(resetTimer);
    copyBtn.dataset.done = '';
    copyLabel.textContent = 'Copied';
    copyIc.innerHTML = IC.check;
    resetTimer = setTimeout(() => {
      delete copyBtn.dataset.done;
      copyLabel.textContent = 'Copy prompt';
      copyIc.innerHTML = IC.copy;
    }, 2200);
  };
  const selectPrompt = () => {
    const r = document.createRange();
    r.selectNodeContents(promptText);
    const s = getSelection();
    s.removeAllRanges();
    s.addRange(r);
  };
  copyBtn.addEventListener('click', async () => {
    if (await copyText(PROMPT)) { copied(); toast('Copied. Paste it into Claude.', { tone: 'ok' }); }
    else { selectPrompt(); toast('Couldn’t copy here. The prompt is selected: copy it by hand.', { tone: 'error' }); }
  });
  cleanups.push(() => clearTimeout(resetTimer));

  // The full START.md, for a Claude without web access. Fetched ahead so the copy stays inside the tap.
  let full = null;
  const fetchFull = () => fetch('/start.md', { cache: 'no-cache' }).then((r) => (r.ok ? r.text() : Promise.reject(new Error('HTTP ' + r.status)))).then((t) => (full = t));
  let fullJob = fetchFull().catch(() => null);
  root.querySelector('[data-copy-full]').addEventListener('click', async () => {
    let text = full;
    if (!text) text = await (fullJob = fetchFull().catch(() => null));
    if (!text) { toast('Couldn’t load the full prompt. Check your connection and try again.', { tone: 'error' }); return; }
    if (await copyText(text)) toast('Copied. Paste it into Claude.', { tone: 'ok' });
    else toast('Couldn’t copy here. Try Copy prompt instead.', { tone: 'error' });
  });

  /* install card */
  const installSeg = root.querySelector('[data-install-seg]');
  const installPanelEl = root.querySelector('[data-install-panel]');
  const installLead = root.querySelector('[data-install-lead]');
  let inst = null;
  try { inst = await import('/app/lib/install.js'); } catch { inst = null; }
  const copy = inst?.INSTALL_COPY || {
    'ios-safari': 'Tap Share, then Add to Home Screen.', 'ios-other': 'Open this page in Safari to install.',
    installFirst: 'Install first, then connect Google Drive.', android: 'Install', 'desktop-chromium': 'Install', other: 'Install',
  };
  const state = () => {
    try { return inst ? inst.getInstallState() : { platform: 'other', installed: matchMedia('(display-mode: standalone)').matches, canPrompt: false }; }
    catch { return { platform: 'other', installed: false, canPrompt: false }; }
  };
  let st = state();
  const tabFor = (p) => (p.startsWith('ios') ? 'iphone' : p === 'android' ? 'android' : 'computer');
  let tab = tabFor(st.platform);
  installSeg.querySelectorAll('.seg__btn').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.value === tab)));
  const renderInstall = () => {
    st = state();
    installLead.innerHTML = st.installed
      ? '<span class="badge badge--ok">Installed</span> You’re in the installed dashboard. To add it to another device, pick it below.'
      : 'An icon on your Home Screen that opens full screen, offline too.';
    installPanelEl.innerHTML = installPanel(tab, st, copy);
    installPanelEl.setAttribute('aria-labelledby', 'hi-tab-' + tab);
  };
  renderInstall();
  const iseg = segmented(installSeg, (v) => {
    tab = v;
    renderInstall();
    if (motion) installPanelEl.animate([{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: 220, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' });
  });
  cleanups.push(() => iseg.destroy());
  installPanelEl.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-install]');
    if (!b || !inst) return;
    b.disabled = true;
    let outcome = null;
    try { outcome = await inst.promptInstall(); } catch { outcome = null; }
    if (outcome === 'accepted') toast('Installed. Open it from your Home Screen or app list.', { tone: 'ok' });
    renderInstall();
  });
  const onInstallChange = () => setTimeout(renderInstall, 0);
  window.addEventListener('beforeinstallprompt', onInstallChange);
  window.addEventListener('appinstalled', onInstallChange);
  cleanups.push(() => { window.removeEventListener('beforeinstallprompt', onInstallChange); window.removeEventListener('appinstalled', onInstallChange); });

  /* FAQ: buttons with aria-expanded; arrows, Home and End move between questions */
  const faq = root.querySelector('[data-faq]');
  const qs = [...faq.querySelectorAll('.faq__btn')];
  faq.addEventListener('click', (e) => {
    const b = e.target.closest('.faq__btn');
    if (!b) return;
    const open = b.getAttribute('aria-expanded') !== 'true';
    const a = root.querySelector('#' + b.getAttribute('aria-controls'));
    b.setAttribute('aria-expanded', String(open));
    a.hidden = !open;
    if (open && motion) a.firstElementChild.animate([{ opacity: 0, transform: 'translateY(-6px)' }, { opacity: 1, transform: 'none' }], { duration: 220, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' });
  });
  faq.addEventListener('keydown', (e) => {
    const i = qs.indexOf(document.activeElement);
    if (i < 0) return;
    const to = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: qs.length - 1 }[e.key];
    if (to == null) return;
    e.preventDefault();
    qs[(to + qs.length) % qs.length].focus();
  });

  /* motion */
  cleanups.push(mountEntrances(root, motion));
  cleanups.push(mountFlow(root, motion));

  return () => { cleanups.forEach((fn) => { try { fn?.(); } catch (err) { console.error(err); } }); };
}
