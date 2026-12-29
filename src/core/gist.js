// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* core/gist.js - optional GitHub Gist progress sync.
 *
 * A classic Personal Access Token with the `gist` scope mirrors progress to a
 * secret Gist. The token and Gist identifier are stored in localStorage,
 * separate from the exported progress state. Any script running on this origin
 * can read localStorage, so the UI must explain that trust boundary before a
 * learner connects.
 *
 * Default export: the app's shared sync client, plus `create(opts)` for tests.
 */
import storage from "./storage.js";
import versions from "./versions.js";

const TOKEN_KEY = "mtt.gh.token";
const GIST_ID_KEY = "mtt.gh.gistId";
const SYNC_KEY = "mtt.gh.sync";
const MAX_GIST_PAGES = 30;
const GIST_DESC = "music-theory-trainer-progress";
const GIST_FILE = "progress.json";
const UNREADABLE_MESSAGE = "The file on GitHub isn't progress Motif can read, so syncing has stopped and the file is unchanged. To recover it, open the Gist's revisions on GitHub, copy the text of an earlier one and paste it over the file. To start again instead, delete the Gist, then disconnect and reconnect each device you use.";
const OLDER_MESSAGE = storage.OLDER_VERSION_MESSAGE + " Syncing has stopped and the file on GitHub is unchanged. To sync the progress on this device instead, copy the file's text somewhere safe if you want to keep it, delete the Gist, then disconnect and reconnect each device you use.";
const NO_ANSWER_MESSAGE = "Could not read synced progress from GitHub.";

function browserStore() {
  try { return globalThis.localStorage || null; } catch { return null; }
}

function read(store, key) {
  try { return store ? store.getItem(key) : null; } catch { return null; }
}

function write(store, key, value) {
  try {
    if (!store) return false;
    store.setItem(key, value);
    return true;
  } catch { return false; }
}

function remove(store, key) {
  try { if (store) store.removeItem(key); } catch { /* blocked storage */ }
}

function create(opts) {
  opts = opts || {};
  const store = opts.storage === undefined ? browserStore() : opts.storage;
  const request = opts.fetch || ((url, init) => globalThis.fetch(url, init));
  const clock = opts.now || (() => Date.now());

  function getToken() { return read(store, TOKEN_KEY); }
  function getGistId() { return read(store, GIST_ID_KEY); }
  function isConnected() { return !!getToken(); }

  function readableError(data, status, token) {
    const raw = data && typeof data.message === "string" ? data.message : "HTTP " + status;
    return token ? raw.split(token).join("[redacted]") : raw;
  }

  async function ask(path, token, requestOpts) {
    if (!token) throw new Error("Not connected to GitHub.");
    const headers = {
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      Authorization: "Bearer " + token,
    };
    if (requestOpts && requestOpts.body) headers["Content-Type"] = "application/json";

    let res;
    try {
      // GitHub lets a browser reuse an answer for a minute, which could hide what another device just sent.
      res = await request("https://api.github.com" + path, Object.assign({}, requestOpts, { headers, cache: "no-store" }));
    } catch {
      throw new Error("Could not reach GitHub. Check your connection and try again.");
    }
    const data = res.status === 204 ? null : await res.json().catch(() => ({}));
    if (!res.ok) {
      const error = /** @type {Error & { auth?: boolean }} */ (new Error(readableError(data, res.status, token)));
      error.auth = res.status === 401;
      throw error;
    }
    return { data, scopes: res.headers?.get("X-OAuth-Scopes") || "" };
  }

  async function ghApiWithToken(path, token, requestOpts) {
    return (await ask(path, token, requestOpts)).data;
  }

  // An answer that arrives after the learner disconnects, or connects another
  // account, belongs to neither this device nor the new connection.
  async function whileConnected(fn) {
    const token = getToken();
    const result = await fn(token);
    if (getToken() !== token) throw new Error("The GitHub connection changed.");
    return result;
  }

  function ghApi(path, requestOpts) {
    return whileConnected((token) => ghApiWithToken(path, token, requestOpts));
  }

  // The account and Gist lookup must both succeed before a credential is
  // retained. Failed setup cannot leave a token behind in browser storage.
  async function connect(token) {
    token = String(token || "").trim();
    if (!token) throw new Error("Enter a GitHub token to connect.");

    let user, scopes;
    try {
      ({ data: user, scopes } = await ask("/user", token));
    } catch (error) {
      if (/Bad credentials|401|recognised/i.test(error.message)) {
        throw new Error("Token not recognised - check you copied it in full.");
      }
      throw error;
    }

    const excess = scopes.split(/[\s,]+/).filter((scope) => scope && scope !== "gist");
    if (excess.length) {
      throw new Error("This token can do more than Motif needs (" + excess.join(", ") + "), so it was not saved. Create one with only the gist scope.");
    }

    let existing = null;
    for (let page = 1; page <= MAX_GIST_PAGES && !existing; page++) {
      const gists = await ghApiWithToken("/gists?per_page=100&page=" + page, token);
      if (!Array.isArray(gists)) throw new Error(NO_ANSWER_MESSAGE);
      existing = gists.find((gist) => gist.description === GIST_DESC) || null;
      if (gists.length < 100) break;
    }
    const connection = { username: user && user.login, gistId: existing ? existing.id : null };
    // The same token sent twice: what the first settled stands.
    if (getToken() === token) return connection;
    disconnect();
    // `undecided` is written before the token, so no tab can sync over either
    // copy until the learner has had the chance to choose between them.
    const kept = (!existing || (write(store, SYNC_KEY, JSON.stringify({ undecided: true })) && write(store, GIST_ID_KEY, existing.id)))
      && write(store, TOKEN_KEY, token);
    if (!kept) {
      disconnect();
      throw new Error("This browser could not save the GitHub connection.");
    }
    return connection;
  }

  function disconnect() {
    remove(store, TOKEN_KEY);
    remove(store, GIST_ID_KEY);
    remove(store, SYNC_KEY);
  }

  // Bookkeeping for the Data page and for skipping redundant pushes:
  // lastSuccess (ms), held (the versions.stamp of the copy the Gist is known to hold),
  // the last error, if the most recent attempt failed, and `undecided` from
  // connecting to an existing Gist until it is settled which copy to keep.
  function syncRecord() {
    try {
      const r = JSON.parse(read(store, SYNC_KEY));
      return r && typeof r === "object" ? r : {};
    } catch { return {}; }
  }

  function updateSyncRecord(patch) {
    write(store, SYNC_KEY, JSON.stringify(Object.assign(syncRecord(), patch)));
  }

  async function tracked(fn, onSuccess) {
    const token = getToken();
    try {
      const result = await whileConnected(fn);
      updateSyncRecord(Object.assign({ lastSuccess: clock(), error: null, authError: false }, onSuccess(result)));
      return result;
    } catch (error) {
      if (getToken() === token) updateSyncRecord({ error: error.message, authError: !!error.auth });
      throw error;
    }
  }

  function isUndecided() { return isConnected() && syncRecord().undecided === true; }
  function settle() { updateSyncRecord({ undecided: false }); }

  function needsPush(state) {
    return !!state && versions.stamp(state) !== syncRecord().held;
  }

  function pull() {
    return tracked(fetchRemote, (remote) => ({
      held: remote ? versions.stamp(remote) : null,
    }));
  }

  // Null only when there is nothing there to lose. A copy that can't be read is an
  // error, as the push that follows a pull would replace it.
  async function fetchRemote() {
    const gistId = getGistId();
    if (!gistId) return null;
    const gist = await ghApi("/gists/" + encodeURIComponent(gistId));
    if (!gist || !gist.files) throw new Error(NO_ANSWER_MESSAGE);
    const file = gist.files[GIST_FILE];
    if (!file) return null;
    let text = file.content;
    if (file.truncated) {
      let res;
      try { res = await request(file.raw_url, { cache: "no-store" }); } catch { throw new Error("Could not download synced progress."); }
      if (!res.ok) throw new Error("Could not download synced progress.");
      text = await res.text();
    }
    if (typeof text !== "string" || (file.truncated && !text)) throw new Error(NO_ANSWER_MESSAGE);
    const remote = storage.parseCopy(text);
    if (storage.isFromNewerVersion(remote)) throw new Error(storage.NEWER_VERSION_MESSAGE);
    if (storage.isFromOlderVersion(remote)) throw new Error(OLDER_MESSAGE);
    if (storage.isUnreadable(remote)) throw new Error(UNREADABLE_MESSAGE);
    return remote;
  }

  function push(state) {
    // The learner can go on changing `state` during the upload.
    const held = versions.stamp(state);
    return tracked(() => upload(state), () => ({ held }));
  }

  async function upload(state) {
    const gistId = getGistId();
    const text = JSON.stringify(state);
    if (gistId) {
      await ghApi("/gists/" + encodeURIComponent(gistId), {
        method: "PATCH",
        body: JSON.stringify({ files: { [GIST_FILE]: { content: text } } }),
      });
      return;
    }

    const created = await ghApi("/gists", {
      method: "POST",
      body: JSON.stringify({
        description: GIST_DESC,
        public: false,
        files: { [GIST_FILE]: { content: text } },
      }),
    });
    if (created && created.id) write(store, GIST_ID_KEY, created.id);
  }

  function getStatus() {
    const record = syncRecord();
    return {
      connected: isConnected(),
      gistId: getGistId(),
      lastSuccess: Number.isFinite(record.lastSuccess) ? record.lastSuccess : null,
      error: typeof record.error === "string" ? record.error : null,
      authError: record.authError === true,
    };
  }

  return { isConnected, getStatus, connect, disconnect, pull, push, needsPush, isUndecided, settle };
}

const api = create();
Object.assign(api, { create, TOKEN_KEY, GIST_ID_KEY, GIST_DESC, GIST_FILE });

export default api;
