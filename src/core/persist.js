/* core/persist.js - durable, backup-free persistence.
 *
 * localStorage (in core/storage.js) gives an instant synchronous load, but it can
 * be evicted by the browser and never leaves the device. This layer makes saved
 * progress sturdier and portable WITHOUT a backend:
 *
 *   1. navigator.storage.persist() - asks the browser not to evict our data.
 *   2. An IndexedDB mirror - larger, sturdier site storage than localStorage.
 *   3. An optional LINKED FILE (File System Access API): the learner picks a file
 *      once and every change auto-saves to it. Point it at a synced folder
 *      (Drive/Dropbox) and progress follows them across devices - no manual
 *      backups. The file handle is itself persisted in IndexedDB so the link
 *      survives reloads.
 *
 * On load, the app takes in what the IndexedDB and file copies hold that localStorage
 * lacks (see state.hydrate), so a wiped localStorage recovers from either. The file is read again
 * before each write, as another device may have saved to it. Everything degrades gracefully where an API is missing (e.g. Node,
 * Safari for the file API), falling back to the existing local store + manual
 * backup/restore.
 *
 * Backends are injectable so the reconciliation logic is unit-testable without a
 * real browser.
 *
 * Default export: the module's API object.
 */
import storage from "./storage.js";
import versions from "./versions.js";

// IndexedDB keys: the saved progress, and a copy found there that is too old to use.
const STATE_KEY = "progress";
const ASIDE_KEY = "progress.old";

// Results of writing the linked file.
const FILE_WRITE = { OK: "ok", UNLINKED: "unlinked", NEEDS_PERMISSION: "needsPermission", NEWER: "newerVersion", UNREADABLE: "unreadable", ERROR: "error" };

// --- Default real backends (browser) ------------------------------------

function makeIdbBackend() {
  const DB = "mtt";
  const STORE = "kv";
  const idb = () => globalThis.indexedDB;
  let connection = null;
  const forget = () => { connection = null; };
  function open() {
    if (connection) return connection;
    connection = new Promise((resolve, reject) => {
      if (!idb()) return reject(new Error("no indexedDB"));
      const req = idb().open(DB, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => {
        const db = req.result;
        // Another tab upgrading the database waits until this connection closes.
        db.onversionchange = () => { db.close(); forget(); };
        db.onclose = forget;
        resolve(db);
      };
      req.onerror = () => reject(req.error);
    });
    connection.catch(forget);
    return connection;
  }
  function tx(mode, fn, retried) {
    return open().then((db) => new Promise((resolve, reject) => {
      let t;
      try {
        t = db.transaction(STORE, mode);
      } catch (error) {
        // WebKit can drop a backgrounded page's connection without firing close.
        forget();
        if (retried) return reject(error);
        return resolve(tx(mode, fn, true));
      }
      const store = t.objectStore(STORE);
      const r = fn(store);
      t.oncomplete = () => resolve(r && r.result);
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error);
    }));
  }
  return {
    available: () => !!idb(),
    get: (key) => tx("readonly", (s) => s.get(key)).catch(() => null),
    set: (key, val) => tx("readwrite", (s) => s.put(val, key)).then(() => true).catch(() => false),
    del: (key) => tx("readwrite", (s) => s.delete(key)).then(() => true).catch(() => false),
  };
}

function makeFileBackend(idbBackend) {
  const supported = () => typeof globalThis.showSaveFilePicker === "function";
  const openSupported = () => typeof globalThis.showOpenFilePicker === "function";
  const HANDLE_KEY = "fileHandle";

  async function perm(handle, request) {
    if (!handle || !handle.queryPermission) return "granted";
    const opts = { mode: "readwrite" };
    let state = await handle.queryPermission(opts);
    if (state !== "granted" && request && handle.requestPermission) {
      state = await handle.requestPermission(opts);
    }
    return state;
  }
  async function readHandle(handle) {
    const file = await handle.getFile();
    return storage.parseCopy(await file.text());
  }
  async function writeHandle(handle, text) {
    const w = await handle.createWritable();
    await w.write(text);
    await w.close();
  }

  const TYPES = [{ description: "Progress", accept: { "application/json": [".json"] } }];

  return {
    supported,
    openSupported,
    async getHandle() {
      return idbBackend.available() ? idbBackend.get(HANDLE_KEY) : null;
    },
    // Pick a file (an existing one with `existing`, else a new one). Saves
    // go to it only once the caller has called `keep`, having decided what to
    // do with any progress the file already holds.
    async link(existing) {
      let handle;
      if (existing) {
        [handle] = await globalThis.showOpenFilePicker({ types: TYPES });
        if ((await perm(handle, true)) !== "granted") throw new Error("Permission to save to that file was refused.");
      } else {
        handle = await globalThis.showSaveFilePicker({ suggestedName: "music-theory-progress.json", types: TYPES });
      }
      return { name: handle.name, content: await readHandle(handle), keep: () => idbBackend.set(HANDLE_KEY, handle) };
    },
    async unlink() {
      await idbBackend.del(HANDLE_KEY);
    },
    // Read the linked file if we already have permission (no prompt).
    async read(requestPermission) {
      const handle = await this.getHandle();
      if (!handle) return { state: null, linked: false };
      const state = await perm(handle, requestPermission);
      if (state !== "granted") return { state: null, linked: true, name: handle.name, needsPermission: true };
      try {
        return { state: await readHandle(handle), linked: true, name: handle.name };
      } catch {
        return { state: null, linked: true, name: handle.name, failed: true };
      }
    },
    async write(text) {
      const handle = await this.getHandle();
      if (!handle) return FILE_WRITE.UNLINKED;
      const state = await perm(handle, false);
      if (state !== "granted") return FILE_WRITE.NEEDS_PERMISSION;
      try { await writeHandle(handle, text); return FILE_WRITE.OK; } catch { return FILE_WRITE.ERROR; }
    },
  };
}

/**
 * Create a persistence manager.
 * @param {{ serialize?: Function, idb?, file?, persistFn?, onFound?: (copy: object) => void }} opts `onFound` gets a copy in the linked file that holds what is being saved lacks
 */
function create(opts) {
  opts = opts || {};
  const serialize = opts.serialize || ((s) => JSON.stringify(s));
  const idb = opts.idb || makeIdbBackend();
  const file = opts.file || makeFileBackend(idb);
  const requestPersistent = opts.persistFn || (async () => {
    try {
      if (globalThis.navigator && globalThis.navigator.storage && globalThis.navigator.storage.persist) {
        return await globalThis.navigator.storage.persist();
      }
    } catch { /* ignore */ }
    return false;
  });

  // Ask the browser to keep our data; report current capabilities.
  async function init() {
    const persisted = await requestPersistent();
    let fileLinked = false, fileName = null, needsPermission = false;
    try {
      if (file.supported()) {
        const r = await file.read(false);
        fileLinked = !!r.linked;
        fileName = r.name || null;
        needsPermission = !!r.needsPermission;
      }
    } catch { /* ignore */ }
    return {
      persisted, idb: idb.available(), fileSupported: file.supported(),
      fileOpenSupported: !!(file.openSupported && file.openSupported()),
      fileLinked, fileName, needsPermission,
    };
  }

  // Read before anything can be written, as a browser that lost its localStorage starts blank.
  // One too old to use is put aside, or left where it is if that fails.
  let mayReplaceKept = idb.available();
  const kept = (async () => {
    let copy = null;
    try { copy = idb.available() ? await idb.get(STATE_KEY) : null; } catch { /* ignore */ }
    if (storage.isFromOlderVersion(copy)) {
      mayReplaceKept = false;
      try { mayReplaceKept = await idb.set(ASIDE_KEY, copy); } catch { /* ignore */ }
    }
    return copy;
  })();

  /** The usable copies, of the one in IndexedDB as the app opened and the one in the linked file. */
  async function readCopies() {
    const copies = [await kept];
    try { if (file.supported()) copies.push((await file.read(false)).state); } catch { /* ignore */ }
    return copies.filter((copy) => !storage.validateImport(copy));
  }

  // Write-through to the sturdy sinks (called on every save), one at a time so that an earlier
  // write can't finish last. A save made while one is waiting to start goes with it. Never
  // throws; resolves to the linked file's FILE_WRITE result.
  let writing = kept.then(() => {});
  let waiting = null;
  function mirror(state) {
    if (waiting) {
      waiting.state = state;
      return waiting.result;
    }
    const job = { state, result: null };
    waiting = job;
    job.result = writing.then(async () => {
      waiting = null;
      const text = serialize(job.state);
      const snapshot = JSON.parse(text);
      try { if (mayReplaceKept) await idb.set(STATE_KEY, snapshot); } catch { /* ignore */ }
      try { return { file: file.supported() ? await writeFile(snapshot, text) : FILE_WRITE.UNLINKED }; } catch { return { file: FILE_WRITE.ERROR }; }
    });
    writing = job.result.then(() => {});
    return job.result;
  }

  // A file holding what `state` lacks is not overwritten. `opts.onFound` gets that copy, and once
  // the app has taken it in, the save that follows writes both.
  async function writeFile(state, text) {
    const { state: held, failed, needsPermission } = await file.read(false);
    if (needsPermission) return FILE_WRITE.NEEDS_PERMISSION;
    if (failed) return FILE_WRITE.ERROR;
    if (storage.isFromNewerVersion(held)) return FILE_WRITE.NEWER;
    if (storage.isUnreadable(held)) return FILE_WRITE.UNREADABLE;
    if (!storage.validateImport(held) && ["ahead", "diverged"].includes(storage.compare(held, state))) {
      if (opts.onFound) opts.onFound(held);
      return FILE_WRITE.OK;
    }
    return file.write(text);
  }

  // Link a save file. When the chosen file already holds unrelated progress with
  // history, it is returned as `existing` and is not linked until the caller
  // has asked which copy to keep and calls `keep` with it; otherwise the file is linked
  // and `state` is written to it at once. The result of that write is `file`, as from mirror().
  async function linkFile(state, opts) {
    const r = await file.link(!!(opts && opts.existing));
    const content = r.content;
    const keep = async (chosen) => { await r.keep(); return mirror(chosen); };
    if (storage.isFromNewerVersion(content)) {
      throw new Error(storage.NEWER_VERSION_MESSAGE);
    }
    if (storage.isFromOlderVersion(content)) {
      throw new Error(storage.OLDER_VERSION_MESSAGE + " Choose another, or a new name.");
    }
    if (storage.isUnreadable(content)) {
      throw new Error("That file holds something other than Motif progress. Choose another, or a new name.");
    }
    if (content && storage.holdsProgress(content) && !versions.related(content, state)) {
      return { name: r.name, existing: content, keep };
    }
    return { name: r.name, ...await keep(state) };
  }

  async function unlinkFile() { await file.unlink(); }

  // Re-grant permission to the linked file (must be called from a user gesture).
  async function reconnectFile() {
    return file.read(true);
  }

  return { init, readCopies, mirror, linkFile, unlinkFile, reconnectFile };
}

const api = { create, makeIdbBackend, makeFileBackend, FILE_WRITE };

export default api;
