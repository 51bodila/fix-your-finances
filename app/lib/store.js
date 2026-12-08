// Resolve only after commit, including for a read/modify/write of the queue.
function indexedBackend(db) {
  function run(mode, operation) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction('data', mode);
      let value;
      tx.oncomplete = () => resolve(value);
      tx.onabort = () => reject(tx.error || new Error('Storage transaction aborted'));
      operation(tx.objectStore('data'), result => { value = result; });
    });
  }
  return {
    get: key => run('readonly', (store, done) => {
      const read = store.get(key);
      read.onsuccess = () => done(read.result ?? null);
    }),
    set: (key, value) => run('readwrite', store => store.put(value, key)),
    remove: key => run('readwrite', store => store.delete(key)),
    reset: () => run('readwrite', store => store.clear()),
    changeQueue: change => run('readwrite', store => {
      const read = store.get('outbox');
      read.onsuccess = () => store.put(change(read.result || []), 'outbox');
    }),
  };
}

function openDatabase(factory) {
  return new Promise((resolve, reject) => {
    const request = factory.open('fyf', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('data');
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(indexedBackend(request.result));
  });
}

const PREFIX = 'fyf:';
function localBackend(storage) {
  if (!storage) throw new Error('Device storage is unavailable');
  function get(key) {
    const item = JSON.parse(storage.getItem(PREFIX + key));
    if (!item) return null;
    if ('blob' in item) {
      const bytes = Uint8Array.from(atob(item.blob), c => c.charCodeAt(0));
      return new Blob([bytes], { type: item.type });
    }
    return item.value;
  }
  function put(key, item) {
    storage.setItem(PREFIX + key, JSON.stringify(item));
  }
  return {
    get,
    async set(key, value) {
      if (value instanceof Blob) {
        const bytes = new Uint8Array(await value.arrayBuffer());
        let binary = '';
        for (let i = 0; i < bytes.length; i += 8192) {
          binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
        }
        put(key, { blob: btoa(binary), type: value.type });
      } else {
        put(key, { value });
      }
    },
    remove: key => storage.removeItem(PREFIX + key),
    reset() {
      for (let i = storage.length - 1; i >= 0; i--) {
        const key = storage.key(i);
        if (key.startsWith(PREFIX)) storage.removeItem(key);
      }
    },
    changeQueue: change => put('outbox', { value: change(get('outbox') || []) }),
  };
}

// Web Locks coordinate a tab with an installed window. The promise chain also
// serializes operations in runtimes without Web Locks.
const locks = new Map();
function exclusive(nav, name, operation) {
  if (nav?.locks) return nav.locks.request(name, operation);
  const result = (locks.get(name) || Promise.resolve()).then(operation);
  locks.set(name, result.catch(() => {}));
  return result;
}

export function createStore(env = globalThis) {
  let connection;
  async function connect() {
    try {
      if (env.indexedDB) return await openDatabase(env.indexedDB);
    } catch (error) {
      if (!['SecurityError', 'InvalidStateError', 'UnknownError', 'NotAllowedError'].includes(error.name)) throw error;
    }
    return localBackend(env.localStorage);
  }
  function backend() {
    return connection ??= connect().catch(error => {
      connection = undefined;
      throw error;
    });
  }
  const get = async key => (await backend()).get(key);
  const set = async (key, value) => (await backend()).set(key, value);
  const remove = async key => (await backend()).remove(key);
  const queueLock = operation => exclusive(env.navigator, 'fyf-outbox-write', operation);
  const flushLock = operation => exclusive(env.navigator, 'fyf-outbox-flush', operation);
  const changeQueue = change => queueLock(async () => (await backend()).changeQueue(change));
  const dropFirst = count => changeQueue(lines => lines.slice(count));

  const settings = {
    get: key => get('setting:' + key),
    set: (key, value) => set('setting:' + key, value),
    remove: key => remove('setting:' + key),
  };
  const bookCache = {
    get: () => get('book'),
    set: ({ text, modifiedTime }) => set('book', { text, modifiedTime }),
  };
  const outbox = {
    async add(lines) {
      const batch = typeof lines === 'string' ? [lines] : Array.from(lines);
      if (!batch.every(line => typeof line === 'string')) throw new TypeError('Expected book lines');
      if (batch.length) await changeQueue(previous => previous.concat(batch));
    },
    list: async () => await get('outbox') || [],
    async clear(count) {
      if (!Number.isSafeInteger(count) || count < 0) throw new RangeError('Expected a line count');
      await flushLock(() => dropFirst(count));
    },
    flush: writer => flushLock(async () => {
      let sent = 0;
      while (env.navigator?.onLine !== false) {
        const lines = await outbox.list();
        const count = lines.length;
        if (!count) break;
        await writer(lines);
        await dropFirst(count);
        sent += count;
      }
      return sent;
    }),
  };
  function onOnline(listener) {
    env.addEventListener('online', listener);
    return () => env.removeEventListener('online', listener);
  }
  return {
    settings, bookCache, outbox, onOnline,
    requestPersistence: async () => env.navigator?.storage?.persist?.() ?? false,
    wipeAll: () => flushLock(() => queueLock(async () => (await backend()).reset())),
  };
}

export const { settings, bookCache, outbox, onOnline, requestPersistence, wipeAll } = createStore();
