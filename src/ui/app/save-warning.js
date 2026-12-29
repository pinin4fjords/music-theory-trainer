// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* ui/app/save-warning.js - banner for problems that mean progress may not be kept.
 *
 * Shows one alert banner when saving fails, the save is from a newer app
 * version, a linked save file needs attention, or Gist sync is rejected, and
 * keeps it current as state and sync status change.
 *
 * Default export: a factory, `{ create(deps) }`.
 */
import storage from "../../core/storage.js";
import persist from "../../core/persist.js";
import C from "../components.js";

function create({ doc, store, gist, router, subscribeSync, notifySync }) {
  const FILE_WRITE = persist.FILE_WRITE;

  let fileWarning = null;
  function setFileWarning(kind) {
    if (fileWarning === kind) return;
    fileWarning = kind;
    notifySync();
  }
  const saveWarningEl = doc.body ? doc.createElement("div") : null;
  if (saveWarningEl) {
    saveWarningEl.className = "save-warning";
    saveWarningEl.setAttribute("role", "alert");
    saveWarningEl.hidden = true;
    doc.body.appendChild(saveWarningEl);
  }
  function saveWarningText() {
    if (store.readOnly) return storage.NEWER_VERSION_MESSAGE + " Changes made here won't be saved.";
    if (store.storageOK && !store.saveOK) return "Your latest progress couldn't be saved in this browser (storage may be full or blocked). Make a backup before you close the app.";
    if (fileWarning === FILE_WRITE.NEEDS_PERMISSION) return "Your linked save file needs permission again before it can be updated.";
    if (fileWarning === FILE_WRITE.NEWER) return "Your linked save file is from a newer version of Motif. Reload the app to go on saving to it.";
    if (fileWarning === FILE_WRITE.UNREADABLE) return "Your linked save file isn't progress Motif can read, so it isn't being updated. In Your data, stop auto-saving to it and choose another file.";
    if (fileWarning === FILE_WRITE.ERROR) return "Your linked save file couldn't be updated. If it was moved or deleted, stop auto-saving in Your data, then link it again.";
    if (gist && gist.isConnected() && gist.getStatus().authError) return "GitHub sync has stopped: the token was rejected. Connect again with a new token.";
    return "";
  }
  function renderSaveWarning() {
    if (!saveWarningEl) return;
    const text = saveWarningText();
    saveWarningEl.hidden = !text;
    if (!text || saveWarningEl.dataset.text === text) return;
    saveWarningEl.dataset.text = text;
    C.clear(saveWarningEl);
    const p = doc.createElement("span");
    p.textContent = text + " ";
    saveWarningEl.appendChild(p);
    if (!store.readOnly) saveWarningEl.appendChild(C.button("Your data", () => router.navigate("data"), { className: "ghost" }));
  }
  store.subscribe(renderSaveWarning);
  subscribeSync(renderSaveWarning);

  return { setFileWarning, getFileWarning: () => fileWarning, renderSaveWarning };
}

const api = { create };

export default api;
