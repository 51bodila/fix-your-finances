import test from 'node:test';
import assert from 'node:assert/strict';
import { setImmediate as flush } from 'node:timers/promises';
import { GOOGLE, isGoogleConfigured } from '../../app/config.js';
import { backoffDelay, buildAuthUrl, createMockDrive, needsPrefix, parseRedirectHash } from '../../app/lib/gdrive.js';

const scope = 'https://www.googleapis.com/auth/drive.file';
const origin = 'http://localhost:8788';
const doc = { id: 'my-book', name: 'My Finances' };
const grant = { access_token: 'offline-token', expires_in: 3600, scope, token_type: 'Bearer' };
const tap = { status: 'needs-tap' };
const lost = { status: 'lost-access' };
const ok = { status: 'ok' };
const paragraph = (...runs) => ({ paragraph: { elements: runs.map(content => ({ textRun: { content } })) } });
const tail = (revisionId, text) => ({ revisionId, body: { content: [paragraph(text)] } });
const updated = requiredRevisionId => ({ writeControl: { requiredRevisionId } });

function install(t, name, value) {
  const before = Object.getOwnPropertyDescriptor(globalThis, name);
  Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });
  t.after(() => {
    if (before) Object.defineProperty(globalThis, name, before);
    else delete globalThis[name];
  });
}

function storage() {
  const entries = new Map();
  return {
    getItem: key => entries.get(key) ?? null,
    setItem: (key, value) => entries.set(key, value),
    removeItem: key => entries.delete(key),
  };
}

async function browser(t) {
  const before = { ...GOOGLE };
  Object.assign(GOOGLE, { clientId: 'client', apiKey: 'key', appId: '12345' });
  t.after(() => Object.assign(GOOGLE, before));
  const env = {
    scripts: [], prompts: [], revoked: [], picker: {}, calls: [], replies: [],
    grant, selection: { action: 'picked', docs: [doc] },
  };
  const oauth2 = {
    initTokenClient(config) {
      assert.equal(config.scope, scope);
      assert.equal(config.include_granted_scopes, false);
      assert.equal(config.client_id, GOOGLE.clientId);
      return { requestAccessToken({ prompt }) {
        env.prompts.push(prompt);
        if (env.grant) config.callback(env.grant);
        else config.error_callback({ type: 'popup_failed_to_open' });
      } };
    },
    revoke(token, callback) { env.revoked.push(token); callback({ successful: true }); },
  };
  const picker = {
    Action: { CANCEL: 'cancel', PICKED: 'picked' }, ViewId: { DOCUMENTS: 'documents' },
    DocsView: class {
      constructor(type) { this.type = type; }
      setQuery(query) { this.query = query; return this; }
    },
    PickerBuilder: class {
      addView(view) { env.picker.view = { ...view }; return this; }
      setAppId(id) { env.picker.appId = id; return this; }
      setOAuthToken(token) { env.picker.token = token; return this; }
      setDeveloperKey(key) { env.picker.key = key; return this; }
      setOrigin(value) { env.picker.origin = value; return this; }
      setCallback(callback) { this.callback = callback; return this; }
      build() { return { setVisible: () => this.callback(env.selection), dispose() {} }; }
    },
  };
  install(t, 'google', {});
  install(t, 'gapi', undefined);
  install(t, 'navigator', { standalone: false });
  install(t, 'sessionStorage', storage());
  install(t, 'localStorage', storage());
  install(t, 'location', { origin, hash: '#/home', assign: url => { env.redirect = new URL(url); } });
  install(t, 'history', { state: {}, replaceState: (state, title, hash) => { location.hash = hash; } });
  const page = Object.assign(new EventTarget(), {
    hidden: false, createElement: () => ({}), head: { append(script) {
      env.scripts.push(script.src);
      if (script.src === 'https://accounts.google.com/gsi/client') google.accounts = { oauth2 };
      else if (script.src === 'https://apis.google.com/js/api.js') {
        globalThis.gapi = { load(name, { callback }) {
          assert.equal(name, 'picker');
          google.picker = picker;
          callback();
        } };
      } else assert.fail('Unexpected script');
      script.onload();
    } },
  });
  install(t, 'document', page);
  install(t, 'fetch', async (url, options) => {
    assert.equal(options.headers.Authorization, 'Bearer offline-token');
    env.calls.push({ url: new URL(url), body: options.body && JSON.parse(options.body), method: options.method });
    assert.ok(env.replies.length, 'Unexpected HTTP call');
    const reply = env.replies.shift();
    if (typeof reply === 'number') return new Response(null, { status: reply });
    return typeof reply === 'string' ? new Response(reply) : Response.json(reply);
  });
  env.drive = await import('../../app/lib/gdrive.js?case=' + encodeURIComponent(t.name));
  return env;
}

test('configuration requires all three values; auth URL uses one scope and the exact root', t => {
  const before = { ...GOOGLE };
  t.after(() => Object.assign(GOOGLE, before));
  Object.assign(GOOGLE, { clientId: 'client', apiKey: 'key', appId: '' });
  assert.equal(isGoogleConfigured(), false);
  GOOGLE.appId = '12345';
  assert.equal(isGoogleConfigured(), true);
  const url = new URL(buildAuthUrl('test.client', origin, 'random+state'));
  assert.equal(url.origin + url.pathname, 'https://accounts.google.com/o/oauth2/v2/auth');
  assert.deepEqual(Object.fromEntries(url.searchParams), {
    client_id: 'test.client', redirect_uri: origin + '/', response_type: 'token',
    scope, state: 'random+state', include_granted_scopes: 'false',
  });
});

test('redirect parser rejects missing, mismatched and repeated state or invalid credentials', () => {
  const fragment = '#access_token=a%2Bb&state=nonce&expires_in=3600';
  assert.deepEqual(parseRedirectHash(fragment, 'nonce'), { status: 'ok', token: 'a+b', lifetime: 3600000 });
  for (const hash of ['', '#/home', '#/settings?error=1']) assert.equal(parseRedirectHash(hash, 'nonce'), null);
  for (const state of [null, '', 'wrong']) assert.deepEqual(parseRedirectHash(fragment, state), tap);
  for (const hash of [fragment + '&state=nonce', fragment + '&access_token=b', '#error=access_denied',
    '#access_token=b&expires_in=20', fragment + '&token_type=Basic', fragment + '&scope=email',
    fragment.replace('3600', 'NaN'), fragment.replace('3600', '0')]) {
    assert.deepEqual(parseRedirectHash(hash, 'nonce'), tap);
  }
});

test('prefix counts only content before the structural newline of the final paragraph', () => {
  assert.equal(needsPrefix(tail('r', '')), false);
  assert.equal(needsPrefix(tail('r', '\n')), false);
  assert.equal(needsPrefix({ content: [paragraph('ручной', ' текст\n')] }), true);
  assert.equal(needsPrefix({ content: [paragraph('first\n'), paragraph('\n')] }), false);
  assert.equal(needsPrefix(tail('r', '  \n')), true);
  assert.equal(needsPrefix({ content: [{ paragraph: { elements: [{ inlineObjectElement: {} }] } }] }), true);
  assert.throws(() => needsPrefix({}));
});

test('backoff is exponential and bounded', () => {
  assert.deepEqual([0, 1, 2, 3, 10].map(backoffDelay), [500, 1000, 2000, null, null]);
});

test('GIS and Picker load on demand, use the same project and handle cancel and disconnect', async t => {
  const env = await browser(t);
  const { drive } = env;
  assert.deepEqual(await drive.ensureToken(), tap);
  assert.deepEqual(env.scripts, []);
  assert.deepEqual(await drive.connect(), doc);
  assert.deepEqual(env.picker, {
    view: { type: 'documents', query: 'My Finances' }, appId: '12345', token: grant.access_token, key: 'key', origin,
  });
  assert.deepEqual(env.scripts, ['https://accounts.google.com/gsi/client', 'https://apis.google.com/js/api.js']);
  env.selection = { action: 'cancel' };
  assert.equal(await drive.connect(), null);
  assert.equal(drive.getSelectedDocId(), doc.id);
  assert.deepEqual(env.prompts, ['select_account']);
  await drive.disconnect();
  assert.equal(drive.getSelectedDocId(), null);
  assert.deepEqual(env.revoked, [grant.access_token]);
  assert.deepEqual(await drive.ensureToken(), tap);
});

test('standalone redirect clears credentials before routing and resumes only the original action', async t => {
  const env = await browser(t);
  navigator.standalone = true;
  assert.equal(env.drive.consumeRedirect(), null);
  assert.deepEqual(await env.drive.ensureToken(), tap);
  assert.equal(env.redirect, undefined);
  await env.drive.connect();
  const state = env.redirect.searchParams.get('state');
  assert.ok(state);
  const hash = '#' + new URLSearchParams({ ...grant, state });
  location.hash = hash;
  const picked = env.drive.consumeRedirect();
  assert.equal(location.hash, '#/settings');
  assert.deepEqual(await picked, doc);
  assert.deepEqual(env.prompts, []);
  location.hash = hash;
  assert.deepEqual(env.drive.consumeRedirect(), tap);
  assert.equal(location.hash, '#/settings');
  await env.drive.disconnect();
  await env.drive.ensureToken({ interactive: true });
  const next = env.redirect.searchParams.get('state');
  assert.notEqual(next, state);
  location.hash = '#' + new URLSearchParams({ ...grant, state: next });
  assert.deepEqual(env.drive.consumeRedirect(), { status: 'ok', token: grant.access_token });
  assert.equal(env.drive.getSelectedDocId(), null);
});

test('silent renewal coalesces calls and a failed renewal waits for a tap', async t => {
  const env = await browser(t);
  let now = Date.now();
  t.mock.method(Date, 'now', () => now);
  await env.drive.ensureToken({ interactive: true });
  now += 3550000;
  await Promise.all([env.drive.ensureToken(), env.drive.ensureToken()]);
  assert.deepEqual(env.prompts, ['select_account', '']);
  now += 3600000;
  env.grant = null;
  assert.deepEqual(await env.drive.ensureToken(), tap);
  assert.deepEqual(await env.drive.ensureToken(), tap);
  assert.equal(env.prompts.length, 3);
  env.grant = grant;
  assert.equal((await env.drive.ensureToken({ interactive: true })).status, 'ok');
  assert.equal(env.prompts.length, 4);
});

test('a redirect with inaccessible session storage is scrubbed and cannot sign in', async t => {
  const { drive } = await browser(t);
  sessionStorage.getItem = () => { throw new Error('Storage disabled'); };
  location.hash = '#' + new URLSearchParams({ ...grant, state: 'unused' });
  assert.deepEqual(drive.consumeRedirect(), tap);
  assert.equal(location.hash, '#/settings');
  assert.deepEqual(await drive.ensureToken(), tap);
});

test('reads compare metadata per document and keep the last successful export', async t => {
  const { drive, calls, replies } = await browser(t);
  await drive.ensureToken({ interactive: true });
  const meta = { modifiedTime: 'time', version: '1' };
  const newer = { ...meta, version: '2' };
  replies.push(meta, 'hello\n', meta, newer, 403, newer, 'world\n', meta, 'other');
  const first = { text: 'hello\n', changed: true, modifiedTime: 'time' };
  assert.deepEqual(await drive.readText('a/b'), first);
  assert.deepEqual(await drive.readText('a/b'), { ...first, changed: false });
  assert.deepEqual(await drive.readText('a/b'), lost);
  assert.deepEqual(await drive.readText('a/b'), { ...first, text: 'world\n' });
  assert.equal((await drive.readText('second')).text, 'other');
  assert.equal(calls[0].url.pathname, '/drive/v3/files/a%2Fb');
  assert.equal(calls[0].url.searchParams.get('fields'), 'modifiedTime,version');
  assert.equal(calls[1].url.pathname, '/drive/v3/files/a%2Fb/export');
  assert.equal(calls[1].url.searchParams.get('mimeType'), 'text/plain');
  assert.equal(replies.length, 0);
});

test('concurrent appends preserve order, guard retries and recheck a changed tail', async t => {
  const { drive, calls, replies } = await browser(t);
  await drive.ensureToken({ interactive: true });
  replies.push(tail('r1', 'ручная запись\n'), 429, updated('r2'), updated('r3'),
    400, tail('r4', 'another edit\n'), updated('r5'));
  await Promise.all([drive.append(doc.id, ['one', 'two']), drive.append(doc.id, ['three'])]);
  assert.deepEqual(await drive.append(doc.id, ['four']), ok);
  assert.match(calls[0].url.searchParams.get('fields'), /body\(content\(paragraph\(elements\(textRun\(content/);
  assert.equal(calls[1].url.href, 'https://docs.googleapis.com/v1/documents/my-book:batchUpdate');
  const posts = calls.filter(call => call.method === 'POST').map(call => call.body);
  assert.deepEqual(posts.map(body => body.writeControl.requiredRevisionId), ['r1', 'r1', 'r2', 'r3', 'r4']);
  const texts = ['\none\ntwo\n', '\none\ntwo\n', 'three\n', 'four\n', '\nfour\n'];
  posts.forEach((body, i) => assert.deepEqual(body.requests, [{ insertText: { endOfSegmentLocation: {}, text: texts[i] } }]));
});

test('an ambiguous write is retried against the same revision and never rebased', async t => {
  const { drive, calls, replies } = await browser(t);
  await drive.ensureToken({ interactive: true });
  replies.push(tail('r1', '\n'), 503, 400);
  await assert.rejects(drive.append(doc.id, ['expense']), { httpStatus: 400, ambiguousWrite: true });
  assert.equal(calls.length, 3);
  assert.deepEqual(calls[1].body, calls[2].body);
});

test('permission loss returns actionable statuses without launching popups', async t => {
  const { drive, prompts, replies } = await browser(t);
  await drive.ensureToken({ interactive: true });
  replies.push(404, tail('r1', '\n'), 403, tail('r1', '\n'), 401);
  assert.deepEqual(await drive.readText(doc.id), lost);
  assert.deepEqual(await drive.append(doc.id, ['expense']), lost);
  assert.deepEqual(await drive.append(doc.id, ['expense']), tap);
  assert.deepEqual(await drive.readText(doc.id), tap);
  assert.deepEqual(prompts, ['select_account']);
});

test('polling reports needs-tap once, then resumes delivery after user authorization', { timeout: 2000 }, async t => {
  const { drive, replies, prompts } = await browser(t);
  const statuses = [];
  const delivered = new Promise(resolve => {
    const stop = drive.startPolling(doc.id, resolve, 5, status => statuses.push(status));
    t.after(stop);
  });
  await flush();
  document.dispatchEvent(new Event('visibilitychange'));
  await flush();
  assert.deepEqual(statuses, ['needs-tap']);
  assert.deepEqual(prompts, []);
  replies.push({ modifiedTime: 'now', version: '1' }, 'refreshed');
  await drive.ensureToken({ interactive: true });
  assert.equal(await delivered, 'refreshed');
  assert.deepEqual(statuses, ['needs-tap', 'ok']);
});

test('mock reads, appends, polls only when visible, and stops on request or disconnect', async t => {
  const page = Object.assign(new EventTarget(), { hidden: true });
  install(t, 'document', page);
  const drive = createMockDrive('ручная запись');
  const { id } = await drive.connect();
  assert.equal((await drive.readText(id)).changed, true);
  assert.equal((await drive.readText(id)).changed, false);
  assert.deepEqual(await drive.readText('other'), lost);
  const seen = [];
  const stop = drive.startPolling(id, text => seen.push(text));
  await drive.append(id, ['one', 'two']);
  await flush();
  assert.deepEqual(seen, []);
  page.hidden = false;
  page.dispatchEvent(new Event('visibilitychange'));
  await flush();
  assert.deepEqual(seen, ['ручная запись\none\ntwo\n']);
  stop();
  await drive.append(id, ['three']);
  page.dispatchEvent(new Event('visibilitychange'));
  await flush();
  assert.equal(seen.length, 1);
  drive.startPolling(id, text => seen.push(text));
  await drive.disconnect();
  await flush();
  assert.equal(seen.length, 1);
  assert.deepEqual(await drive.readText(id), tap);
  await drive.connect();
  assert.equal((await drive.readText(id)).text, 'ручная запись\none\ntwo\nthree\n');
});
