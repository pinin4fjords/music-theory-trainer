/* ui/app/sync.js - GitHub Gist sync and cross-tab progress adoption.
 *
 * Owns the sync state (in-flight pull/push, listeners) and the triggers that
 * run it: debounced pushes after state changes, visibility and online events,
 * and `storage` events from other tabs of the app. Returns the functions the
 * rest of the app needs.
 *
 * Default export: a factory, `{ create(deps) }`.
 */
import storage from "../../core/storage.js";
import versions from "../../core/versions.js";

// All progress is read and sent each time, so a run of answers waits to go together.
// Leaving the page sends them at once.
const PUSH_DELAY = 30000;

function create({ doc, win, store, gist, router }) {
  // Gist sync always pulls before it pushes, so a stale tab can't overwrite
  // progress from another device, and it pushes only a change the Gist
  // doesn't already hold. It waits for the boot reconcile, so a fresh or
  // evicted browser never pushes its empty state over a real backup.
  let reconciled = false;
  let syncing = null;
  let syncAgain = false;
  // The Gist's copy, when it and this device both hold progress and the
  // learner has yet to choose. Neither is replaced until they do.
  let otherCopy = null;
  // Their answer, which holds only for the two copies they were shown.
  let answer = null;
  const syncListeners = [];
  function subscribeSync(fn) {
    syncListeners.push(fn);
    return () => {
      const i = syncListeners.indexOf(fn);
      if (i >= 0) syncListeners.splice(i, 1);
    };
  }
  function notifySync() {
    syncListeners.slice().forEach((fn) => { try { fn(); } catch { /* listener errors stay local */ } });
  }

  function syncGist() {
    if (!gist || !gist.isConnected() || !reconciled || store.readOnly) return Promise.resolve(false);
    if (syncing) { syncAgain = true; return syncing; }
    syncing = (async () => {
      try {
        const remote = await gist.pull();
        if (remote && storage.isFromNewerVersion(remote)) {
          throw new Error(storage.NEWER_VERSION_MESSAGE);
        }
        if (isUndecided()) {
          const local = store.get();
          const [theirs, ours] = [remote, local].map(versions.stamp);
          if (storage.holdsProgress(remote) && storage.holdsProgress(local) && theirs !== ours && !versions.related(remote, local)) {
            if (!answer || answer.remote !== theirs || answer.local !== ours) {
              otherCopy = { copy: remote, gistId: gist.getStatus().gistId };
              return false;
            }
            if (answer.useOther) { store.restore(storage.migrate(remote)); afterAdopt(); } else store.keepOver(remote);
          }
          gist.settle();
        }
        if (remote && store.hydrate(remote)) afterAdopt();
        if (gist.needsPush(store.get())) await gist.push(store.get());
        return true;
      } finally {
        syncing = null;
        answer = null;
        notifySync();
        if (syncAgain) { syncAgain = false; syncQuietly(); }
      }
    })();
    return syncing;
  }
  const syncQuietly = () => { if (!copyToChoose()) syncGist().catch(() => {}); };

  function isUndecided() { return !!gist && gist.isUndecided(); }
  // Another tab may have settled it or connected another account, so the saved
  // record has the last word.
  function copyToChoose() {
    return isUndecided() && otherCopy && otherCopy.gistId === gist.getStatus().gistId ? otherCopy.copy : null;
  }

  // Reads the Gist again before acting, so a copy that has changed since it was
  // shown is offered afresh. Resolves to whether the answer was carried out.
  function chooseCopy(useOther) {
    const other = copyToChoose();
    if (!other) return Promise.resolve(false);
    answer = { useOther, remote: versions.stamp(other), local: versions.stamp(store.get()) };
    return syncGist();
  }

  if (gist) {
    let pushTimer = null;
    store.subscribe(() => {
      if (!gist.isConnected() || !gist.needsPush(store.get())) return;
      clearTimeout(pushTimer);
      pushTimer = setTimeout(() => { if (gist.needsPush(store.get())) syncQuietly(); }, PUSH_DELAY);
    });
    // Leaving: flush a pending change now, as the page may be frozen next.
    // Returning: pick up whatever other devices synced meanwhile.
    doc.addEventListener("visibilitychange", () => {
      clearTimeout(pushTimer);
      if (doc.visibilityState === "hidden" && !(gist.isConnected() && gist.needsPush(store.get()))) return;
      syncQuietly();
    });
    if (win.addEventListener) win.addEventListener("online", syncQuietly);
  }

  // Another tab of this app (e.g. the home-screen app and a Safari tab)
  // wrote progress: adopt it so this tab's next save doesn't overwrite it.
  if (win.addEventListener) {
    win.addEventListener("storage", (e) => {
      if (![storage.KEY, storage.OLD_KEY].includes(e.key) || !e.newValue) return;
      let incoming = null;
      try { incoming = JSON.parse(e.newValue); } catch { return; }
      if (store.hydrate(incoming, { alreadyStored: e.key === storage.KEY })) afterAdopt();
    });
  }

  // Progress adopted from elsewhere updates what's on screen without
  // rebuilding a live quiz, which would lose the learner's place, and without
  // closing a dialog or menu they have open.
  function afterAdopt() {
    const current = router.getCurrent();
    if (current === "home" || current === "progress") router.refresh({ quiet: true });
  }

  const markReconciled = () => { reconciled = true; };

  return { subscribeSync, notifySync, syncGist, syncQuietly, copyToChoose, chooseCopy, afterAdopt, markReconciled };
}

const api = { create };

export default api;
