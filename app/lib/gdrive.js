import { GOOGLE, isGoogleConfigured } from '../config.js';

const scope = 'https://www.googleapis.com/auth/drive.file';
const stateKey = 'fyf.drive.oauth.state';
const pickKey = 'fyf.drive.oauth.pick';
const docKey = 'fyf.drive.docId';
const needsTap = () => ({ status: 'needs-tap' });
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

export function buildAuthUrl(clientId, origin, state) {
  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  url.search = new URLSearchParams({
    client_id: clientId, redirect_uri: new URL(origin).origin + '/',
    response_type: 'token', scope, state, include_granted_scopes: 'false',
  });
  return url.href;
}

function validToken(data) {
  const seconds = Number(data.expires_in);
  if (!data.access_token || !Number.isFinite(seconds) || seconds <= 0) return null;
  if (data.token_type && data.token_type.toLowerCase() !== 'bearer') return null;
  if (data.scope && !data.scope.split(/\s+/).includes(scope)) return null;
  return { token: data.access_token, lifetime: seconds * 1000 };
}

// null denotes a router hash. An OAuth response, even an invalid one, must be scrubbed.
export function parseRedirectHash(hash, expectedState) {
  const fragment = hash.replace(/^#/, '');
  if (fragment.startsWith('/')) return null;
  const params = new URLSearchParams(fragment);
  if (!params.has('access_token') && !params.has('error')) return null;
  if (!expectedState || params.getAll('state').length !== 1 ||
      params.get('state') !== expectedState || params.has('error') ||
      params.getAll('access_token').length !== 1) return needsTap();
  const token = validToken(Object.fromEntries(params));
  return token ? { status: 'ok', ...token } : needsTap();
}

export function needsPrefix(doc) {
  const content = doc.body?.content ?? doc.content;
  if (!Array.isArray(content)) throw new Error('Missing document body');
  if (!content.length) return false;
  const elements = content.at(-1).paragraph?.elements;
  if (!elements || elements.some(element => !element.textRun)) return true;
  // Docs supplies one structural newline even for an empty final paragraph.
  return elements.map(element => element.textRun.content).join('').replace(/\n$/, '').length > 0;
}

// A null delay ends the retry sequence.
export function backoffDelay(retry) {
  return [500, 1000, 2000][retry] ?? null;
}

function newSession() {
  return {
    token: '', expires: 0, pendingAuth: null, reads: new Map(), writes: new Map(),
    cache: new Map(), revisions: new Map(), stops: new Set(),
  };
}
let session = newSession();
const scripts = new Map();
let pickerLibrary;

function loadScript(src) {
  if (!scripts.has(src)) {
    const loading = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.async = true;
      script.src = src;
      script.onload = resolve;
      script.onerror = () => {
        script.remove();
        reject(new Error('Could not load Google library'));
      };
      document.head.append(script);
    });
    scripts.set(src, loading.catch(error => { scripts.delete(src); throw error; }));
  }
  return scripts.get(src);
}

async function loadIdentity() {
  if (!globalThis.google?.accounts?.oauth2) await loadScript('https://accounts.google.com/gsi/client');
  return google.accounts.oauth2;
}

async function loadPicker() {
  if (!globalThis.google?.picker) {
    if (!globalThis.gapi?.load) await loadScript('https://apis.google.com/js/api.js');
    pickerLibrary ??= new Promise((resolve, reject) => {
      const fail = () => reject(new Error('Could not load Google Picker'));
      gapi.load('picker', { callback: resolve, onerror: fail, timeout: 15000, ontimeout: fail });
    }).catch(error => { pickerLibrary = null; throw error; });
    await pickerLibrary;
  }
  return google.picker;
}

function rememberToken(active, grant) {
  if (active !== session || !grant) return needsTap();
  active.token = grant.token;
  active.expires = Date.now() + grant.lifetime;
  return { status: 'ok', token: active.token };
}

async function requestGrant(active, interactive) {
  const oauth = await loadIdentity();
  if (active !== session) return needsTap();
  const grant = await new Promise((resolve, reject) => {
    const timer = interactive ? null : setTimeout(() => resolve(null), 15000);
    const finish = value => { clearTimeout(timer); resolve(value); };
    try {
      const client = oauth.initTokenClient({
        client_id: GOOGLE.clientId, scope, include_granted_scopes: false,
        callback: data => finish(data.error ? null : validToken(data)),
        error_callback: () => finish(null),
      });
      client.requestAccessToken({ prompt: interactive && !active.token ? 'select_account' : '' });
    } catch (error) { clearTimeout(timer); reject(error); }
  });
  if (!grant) active.expires = 0; // Subsequent polls wait for one explicit Sync tap.
  return rememberToken(active, grant);
}

async function authorize(interactive, pickAfterRedirect) {
  const active = session;
  if (active.expires > Date.now() + 60000) return { status: 'ok', token: active.token };
  if (active.pendingAuth) return active.pendingAuth;
  if (!interactive && !active.expires) return needsTap();
  if (!isGoogleConfigured()) {
    if (interactive) throw new Error('Configure Google Drive in app/config.js');
    return needsTap();
  }
  if (globalThis.navigator?.standalone === true) {
    if (!interactive) return needsTap();
    const state = crypto.randomUUID();
    sessionStorage.setItem(stateKey, state);
    sessionStorage.setItem(pickKey, String(pickAfterRedirect));
    location.assign(buildAuthUrl(GOOGLE.clientId, location.origin, state));
    return { status: 'redirecting' };
  }
  active.pendingAuth = requestGrant(active, interactive)
    .catch(error => {
      active.expires = 0;
      if (interactive) throw error;
      return needsTap();
    }).finally(() => { active.pendingAuth = null; });
  return active.pendingAuth;
}

export function ensureToken({ interactive = false } = {}) {
  return authorize(interactive, false);
}

function storeDoc(id) {
  try {
    if (id) localStorage.setItem(docKey, id);
    else localStorage.removeItem(docKey);
  } catch { /* The selected document still works in memory when storage is disabled. */ }
}

export function getSelectedDocId() {
  try { return localStorage.getItem(docKey); } catch { return null; }
}

async function pickDocument(active) {
  const api = await loadPicker();
  if (active !== session) return null;
  return new Promise(resolve => {
    const view = new api.DocsView(api.ViewId.DOCUMENTS).setQuery('My Finances');
    const picker = new api.PickerBuilder().addView(view)
      .setAppId(GOOGLE.appId).setOAuthToken(active.token).setDeveloperKey(GOOGLE.apiKey)
      .setOrigin(location.origin).setCallback(data => {
        if (data.action === api.Action.CANCEL) close(null);
        if (data.action === api.Action.PICKED) {
          const doc = data.docs[0];
          if (active === session) storeDoc(doc.id);
          close(active === session ? { id: doc.id, name: doc.name } : null);
        }
      }).build();
    const cancel = () => close(null);
    function close(result) {
      active.stops.delete(cancel);
      picker.dispose();
      resolve(result);
    }
    active.stops.add(cancel);
    picker.setVisible(true);
  });
}

export async function connect() {
  const active = session;
  const auth = await authorize(true, true);
  return auth.status === 'ok' ? pickDocument(active) : null;
}

// Call before the hash router starts. Hash cleanup is synchronous. Await the result
// for the selected { id, name } after Connect, or the auth status after Sync.
export function consumeRedirect() {
  if (!parseRedirectHash(location.hash, null)) return null;
  let grant, pick;
  try {
    grant = parseRedirectHash(location.hash, sessionStorage.getItem(stateKey));
    pick = sessionStorage.getItem(pickKey) === 'true';
    sessionStorage.removeItem(stateKey);
    sessionStorage.removeItem(pickKey);
  } catch { return needsTap(); }
  finally { history.replaceState(history.state, '', '#/settings'); }
  if (grant.status !== 'ok') return needsTap();
  const auth = rememberToken(session, grant);
  return pick ? pickDocument(session) : auth;
}

async function request(active, url, options = {}) {
  const auth = await ensureToken();
  if (auth.status !== 'ok') return auth;
  let ambiguousWrite = false;
  for (let retry = 0; ; retry++) {
    if (active !== session || active.token !== auth.token) return needsTap();
    const response = await fetch(url, {
      ...options, cache: 'no-store', headers: {
        ...options.headers, Authorization: 'Bearer ' + auth.token,
      },
    });
    if (active !== session) return needsTap();
    if (response.ok) return response;
    if (response.status === 401) {
      if (active.token === auth.token) active.expires = 0;
      return needsTap();
    }
    if ([403, 404].includes(response.status)) return { status: 'lost-access' };
    const transient = response.status === 429 || response.status >= 500;
    const delay = backoffDelay(retry);
    if (!transient || delay === null) {
      const error = new Error('Google request failed (HTTP ' + response.status + ')');
      error.httpStatus = response.status;
      error.ambiguousWrite = ambiguousWrite;
      throw error;
    }
    if (options.method === 'POST' && response.status >= 500) ambiguousWrite = true;
    await wait(delay);
  }
}

async function read(active, docId) {
  const url = 'https://www.googleapis.com/drive/v3/files/' + encodeURIComponent(docId);
  const meta = await request(active, url + '?fields=modifiedTime,version');
  if (!meta.ok) return meta;
  const { modifiedTime, version } = await meta.json();
  if (active !== session) return needsTap();
  const previous = active.cache.get(docId);
  if (previous && previous.version === version && previous.modifiedTime === modifiedTime) {
    return { text: previous.text, changed: false, modifiedTime };
  }
  const file = await request(active, url + '/export?mimeType=text%2Fplain');
  if (!file.ok) return file;
  const text = await file.text();
  if (active !== session) return needsTap();
  active.cache.set(docId, { text, modifiedTime, version });
  return { text, changed: true, modifiedTime };
}

export function readText(docId) {
  const active = session;
  if (!active.reads.has(docId)) {
    active.reads.set(docId, read(active, docId).finally(() => active.reads.delete(docId)));
  }
  return active.reads.get(docId);
}

async function write(active, docId, lines) {
  if (active !== session) return needsTap();
  if (!lines.length) return { status: 'ok' };
  const url = 'https://docs.googleapis.com/v1/documents/' + encodeURIComponent(docId);
  for (let attempt = 0; ; attempt++) {
    let revision = active.revisions.get(docId);
    let prefix = '';
    if (!revision) {
      const doc = await request(active, url + '?fields=revisionId,body(content(paragraph(elements(textRun(content)))))');
      if (!doc.ok) return doc;
      const body = await doc.json();
      revision = body.revisionId;
      if (!revision) throw new Error('Missing Google Docs revision');
      if (needsPrefix(body)) prefix = '\n';
    }
    try {
      const response = await request(active, url + ':batchUpdate', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          writeControl: { requiredRevisionId: revision },
          requests: [{ insertText: { endOfSegmentLocation: {}, text: prefix + lines.join('\n') + '\n' } }],
        }),
      });
      if (!response.ok) return response;
      active.revisions.set(docId, (await response.json()).writeControl?.requiredRevisionId);
      return { status: 'ok' };
    } catch (error) {
      active.revisions.delete(docId);
      // Another writer may have changed the tail. Only rebase a definitively rejected write.
      if (error.httpStatus !== 400 || error.ambiguousWrite || attempt > 0) throw error;
    }
  }
}

export function append(docId, lines) {
  const active = session;
  const previous = active.writes.get(docId) ?? Promise.resolve();
  const next = previous.catch(() => {}).then(() => write(active, docId, lines));
  active.writes.set(docId, next);
  return next.finally(() => {
    if (active.writes.get(docId) === next) active.writes.delete(docId);
  });
}

function poll(readBook, stops, docId, onText, interval, onStatus) {
  const page = globalThis.document;
  let timer, stopped = false, running = false, delivered, lastStatus;
  async function tick() {
    if (stopped || running || page?.hidden) return;
    running = true;
    try {
      const result = await readBook(docId);
      if (stopped || page?.hidden) return;
      const status = result.status ?? 'ok';
      if (lastStatus !== status) onStatus?.(status);
      lastStatus = status;
      if (typeof result.text === 'string' && result.text !== delivered) {
        onText(result.text);
        delivered = result.text;
      }
    } catch { /* Offline reads are retried on the next visible tick. */ }
    finally {
      running = false;
      if (!stopped && !page?.hidden) timer = setTimeout(tick, interval);
    }
  }
  function visibility() {
    clearTimeout(timer);
    if (!page.hidden) void tick();
  }
  function stop() {
    stopped = true;
    clearTimeout(timer);
    page?.removeEventListener('visibilitychange', visibility);
    stops.delete(stop);
  }
  stops.add(stop);
  page?.addEventListener('visibilitychange', visibility);
  void tick();
  return stop;
}

// onStatus receives 'ok', 'needs-tap' or 'lost-access' when the status changes.
export function startPolling(docId, onText, interval = 30000, onStatus) {
  return poll(readText, session.stops, docId, onText, interval, onStatus);
}

export async function disconnect() {
  const old = session;
  session = newSession();
  old.stops.forEach(stop => stop());
  storeDoc(null);
  try {
    sessionStorage.removeItem(stateKey);
    sessionStorage.removeItem(pickKey);
  } catch { /* Storage may be disabled. */ }
  if (old.token) {
    const oauth = await loadIdentity();
    await new Promise((resolve, reject) => oauth.revoke(old.token, result => {
      if (result?.error || result?.successful === false) reject(new Error('Google token revocation failed'));
      else resolve();
    }));
  }
}

export function createMockDrive(initialText = '') {
  const doc = { id: 'mock', name: 'My Finances' };
  const stops = new Set();
  let text = initialText, version = 0, seen = -1, connected = false;
  let modifiedTime = new Date().toISOString();
  function access(docId) {
    if (!connected) return needsTap();
    return docId === doc.id ? null : { status: 'lost-access' };
  }
  async function readText(docId) {
    const error = access(docId);
    if (error) return error;
    const changed = version !== seen;
    seen = version;
    return { text, changed, modifiedTime };
  }
  return {
    async connect() { connected = true; return { ...doc }; },
    getSelectedDocId: () => connected ? doc.id : null,
    consumeRedirect: () => null,
    async ensureToken({ interactive = false } = {}) {
      if (interactive) connected = true;
      return connected ? { status: 'ok', token: 'mock' } : needsTap();
    },
    readText,
    async append(docId, lines) {
      const error = access(docId);
      if (error) return error;
      if (lines.length) {
        if (text && !text.endsWith('\n')) text += '\n';
        text += lines.join('\n') + '\n';
        version++;
        modifiedTime = new Date().toISOString();
      }
      return { status: 'ok' };
    },
    startPolling(docId, onText, interval = 30000, onStatus) {
      return poll(readText, stops, docId, onText, interval, onStatus);
    },
    async disconnect() { stops.forEach(stop => stop()); connected = false; seen = -1; },
  };
}
