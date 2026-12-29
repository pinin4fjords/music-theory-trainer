// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* ui/views/data.js - progress storage, backup and sync controls.
 *
 * Keeps data-management decisions separate from the daily practice flow. The
 * page presents browser storage first, then optional file and GitHub mirrors,
 * followed by manual export, restore and reset actions, the answer log, and
 * which build of the app is running.
 *
 * Default export: the module's API object.
 */
import persist from "../../core/persist.js";
import versions from "../../core/versions.js";

const TOKEN_URL = "https://github.com/settings/tokens/new?scopes=gist&description=Motif+music+theory+trainer";
const REPORT_URL = "https://github.com/pinin4fjords/music-theory-trainer/blob/main/scripts/answer-log.mjs";
const REVOKE_URL = "https://github.com/settings/tokens";

function ago(ms, now) {
  const mins = Math.max(0, Math.round((now - ms) / 60000));
  if (mins < 1) return "just now";
  if (mins < 60) return mins + (mins === 1 ? " minute ago" : " minutes ago");
  const hours = Math.round(mins / 60);
  if (hours < 48) return hours + (hours === 1 ? " hour ago" : " hours ago");
  return Math.round(hours / 24) + " days ago";
}

function buildName({ id, date }) {
  if (!id) return "Development copy";
  return `Build ${id}, ${new Date(date).toLocaleString("en-GB", { dateStyle: "long", timeStyle: "short" })}`;
}

function gistStatusLine(gistStatus, now) {
  if (gistStatus.error) return "Last sync failed: " + gistStatus.error;
  return gistStatus.lastSuccess ? "Last synced " + ago(gistStatus.lastSuccess, now) + "." : "Not synced yet.";
}

// Asks on the page, not in a browser dialog: a browser can dismiss a dialog
// nobody has seen, which reads as an answer. `answer` is given whether to use
// the other copy, and may return a promise.
function copyChoice(C, { source, theirs, ours, replaceVerb, answer }) {
  const box = C.el(`
      <div class="copy-choice" role="group" aria-label="Which progress do you want to keep?">
        <h3 class="card-title" tabindex="-1">Which progress do you want to keep?</h3>
        <p class="data-note">${C.escapeHtml(source)} and this device both hold progress. Nothing changes until you choose.</p>
        <ul class="data-note">
          <li><b>${C.escapeHtml(source)}:</b> ${C.escapeHtml(describeCopy(theirs))}.</li>
          <li><b>This device:</b> ${C.escapeHtml(describeCopy(ours))}.</li>
        </ul>
        <div class="data-action-row"></div>
      </div>`);
  const choose = (useOther) => {
    buttons.forEach((b) => { b.disabled = true; });
    answer(useOther);
  };
  const buttons = [
    C.button(`Use ${source}'s progress on this device`, () => choose(true)),
    C.button(`Keep this device's and ${replaceVerb}`, () => choose(false)),
  ];
  box.querySelector(".data-action-row").append(...buttons);
  return box;
}

function describeCopy(s) {
  const n = (s && s.totalAnswered) | 0;
  const answered = n + (n === 1 ? " question answered" : " questions answered");
  if (!s || !Number.isFinite(s.savedAt)) return answered;
  return answered + ", last saved " + new Date(s.savedAt).toLocaleString();
}

// Safari and other WebKit browsers clear a site's storage after 7 days
// without a visit unless it was added to the Home Screen.
function isInstalled(win) {
  try {
    if (win.navigator && win.navigator.standalone) return true;
    return !!(win.matchMedia && win.matchMedia("(display-mode: standalone)").matches);
  } catch { return false; }
}

function summary(ctx, storageOK) {
  const status = ctx.persistStatus || {};
  const gistConnected = !!(ctx.gist && ctx.gist.isConnected());
  if (ctx.store && ctx.store.readOnly) {
    return {
      title: "Changes aren't being saved",
      detail: ctx.storage.NEWER_VERSION_MESSAGE,
      tone: "warning",
    };
  }
  if (gistConnected) {
    const gistStatus = ctx.gist.getStatus();
    if (gistStatus.error) {
      return {
        title: "GitHub sync is failing",
        detail: gistStatus.error + (gistStatus.authError
          ? " Connect again with a new token to resume syncing."
          : " Progress is still saved in this browser; sync retries when you return or reconnect."),
        tone: "warning",
      };
    }
    if (ctx.copyToChoose()) {
      return {
        title: "GitHub sync is waiting for you",
        detail: "GitHub and this device both hold progress. Choose which to keep in Your data. Until then, nothing syncs.",
        tone: "warning",
      };
    }
    return {
      title: "GitHub sync is on",
      detail: "Progress is saved in this browser and syncs automatically to a secret GitHub Gist. " + gistStatusLine(gistStatus, ctx.now()),
      tone: "synced",
    };
  }
  if (status.fileLinked && !status.needsPermission) {
    return {
      title: "File auto-save is on",
      detail: "Progress is saved in this browser and to " + (status.fileName || "the linked file") + ".",
      tone: "linked",
    };
  }
  if (storageOK) {
    return {
      title: "Saved in this browser",
      detail: (status.persisted
        ? "The browser has granted durable storage for this progress."
        : isInstalled(globalThis) ? "A linked file or GitHub sync can add a second copy."
          : "Safari and iPad browsers may clear it after 7 days without a visit. To keep it safe, " + (status.fileSupported ? "link a save file, " : "") + "add Motif to the Home Screen, turn on GitHub sync or make a backup file."),
      tone: "local",
    };
  }
  return {
    title: "Browser storage is unavailable",
    detail: "Link a save file or make a manual backup before practising.",
    tone: "warning",
  };
}

function render(main, ctx) {
  const C = ctx.C;
  const store = ctx.store;
  const view = C.el(`
      <div class="view data-view">
        <header class="page-heading">
          <h1 tabindex="-1">Your data</h1>
        </header>

        <section class="data-status-card" aria-labelledby="data-status-title">
          <span class="data-status-pulse" aria-hidden="true"></span>
          <div>
            <h2 id="data-status-title"></h2>
            <p id="data-status-detail"></p>
          </div>
        </section>

        <div class="data-method-grid">
          <section class="card data-method" aria-labelledby="file-save-title">
            <div class="data-method-head">
              <h2 class="card-title" id="file-save-title">Linked save file</h2>
              <span class="data-badge">No account</span>
            </div>
            <p>Saves every change to a file you choose. In a synced folder, it carries progress between devices.</p>
            <div id="file-link-area" class="data-method-action"></div>
          </section>

          <section class="card data-method data-method-github" aria-labelledby="github-sync-title">
            <div class="data-method-head">
              <h2 class="card-title" id="github-sync-title">GitHub sync</h2>
              <span class="data-badge">Advanced</span>
            </div>
            <p>Syncs every change to one secret Gist in your GitHub account.</p>
            <div id="github-sync-area" class="data-method-action"></div>
          </section>
        </div>

        <section class="card manual-data-card" aria-labelledby="manual-data-title">
          <h2 class="card-title" id="manual-data-title">Backup and reset</h2>
          <div class="manual-data-actions">
            <button class="btn ghost" id="backup" type="button">Back up to a file</button>
            <button class="btn ghost" id="restore" type="button">Restore from a file</button>
            <button class="btn ghost danger" id="reset" type="button">Reset progress</button>
          </div>
        </section>

        <section class="card answer-log-card" aria-labelledby="answer-log-title">
          <h2 class="card-title" id="answer-log-title">Answer log</h2>
          <p>A record of your last 3,000 practice and level check answers, for checking whether reviews come at the right time. Practice works the same without it.</p>
          <label class="pg-toggle"><input type="checkbox" id="log-answers" aria-describedby="answer-log-note"> Keep an answer log</label>
          <p class="data-note" id="answer-log-note">It is saved wherever you keep your progress, including GitHub if you sync. Turning it off deletes it, but not from backups you have made or GitHub's history of synced copies.</p>
        </section>

        <section class="card app-version-card" aria-labelledby="app-version-title">
          <div>
            <h2 class="card-title" id="app-version-title">App version</h2>
            <p class="data-note" id="app-build"></p>
            <p class="data-note" id="app-update" role="status"></p>
          </div>
          <button class="btn ghost" id="refresh-app" type="button">Refresh the app</button>
        </section>
        <input type="file" id="restore-file" accept="application/json" hidden>
      </div>`);
  main.appendChild(view);

  // Work started here can finish after the learner has moved on. From then on
  // it must not ask, announce, navigate or replace progress.
  let left = false;
  function say(message, assertive) {
    if (!left) C.announce(message, assertive);
  }

  function renderSummary() {
    const current = summary(ctx, store.storageOK);
    const panel = view.querySelector(".data-status-card");
    panel.dataset.tone = current.tone;
    view.querySelector("#data-status-title").textContent = current.title;
    view.querySelector("#data-status-detail").textContent = current.detail;
  }

  function showChoice(area, choice) {
    const box = copyChoice(C, choice);
    area.appendChild(box);
    // Focus moves to the question unless it is on a control elsewhere.
    if (document.activeElement && document.activeElement.matches("a, button, input, select, textarea")) say(box.querySelector("h3").textContent);
    else C.focus(box.querySelector("h3"));
  }

  function renderFileSave() {
    const status = ctx.persistStatus || {};
    const area = view.querySelector("#file-link-area");
    C.clear(area);

    if (store.readOnly) {
      area.appendChild(C.el(`<p class="data-note">${ctx.storage.NEWER_VERSION_MESSAGE}</p>`));
      return;
    }
    if (!status.fileSupported) {
      area.appendChild(C.el(`<p class="data-note">This browser can't do this. You can still back up to a file below.</p>`));
      return;
    }
    if (status.fileLinked && !status.needsPermission) {
      area.appendChild(C.el(`<p class="ok-line">✓ Auto-saving to <b>${C.escapeHtml(status.fileName || "your linked file")}</b> on every change.</p>`));
      area.appendChild(C.button("Stop auto-saving", async () => {
        await ctx.persist.unlinkFile();
        ctx.noteFileResult({ file: persist.FILE_WRITE.UNLINKED });
        await refreshPersistence();
        say("File auto-save stopped.");
      }, { className: "ghost" }));
      return;
    }
    if (status.fileLinked && status.needsPermission) {
      area.appendChild(C.el(`<p class="data-note">The browser needs permission to use the linked file again.</p>`));
      area.appendChild(C.button("Reconnect save file", async () => {
        try {
          const r = await ctx.persist.reconnectFile();
          if (r.needsPermission) throw new Error("Permission refused");
          // Another device may have saved to the file meanwhile.
          store.hydrate(r.state);
          const isSaved = ctx.noteFileResult(await ctx.persist.mirror(store.get()));
          await refreshPersistence();
          if (isSaved) say("Save file reconnected.");
          else say("Couldn't save to the linked file.", true);
        } catch {
          say("Couldn't reconnect the save file.", true);
        }
      }));
      return;
    }

    const row = area.appendChild(C.el(`<div class="button-row"></div>`));
    row.appendChild(C.button("Create a save file", () => linkFile(false)));
    if (status.fileOpenSupported) {
      row.appendChild(C.button("Use another device's save file", () => linkFile(true), { className: "ghost" }));
    }
  }

  async function linkFile(existing) {
    try {
      const r = await ctx.persist.linkFile(store.get(), { existing });
      if (r.existing) {
        if (left) return;
        const area = view.querySelector("#file-link-area");
        C.clear(area);
        showChoice(area, {
          source: "The file",
          theirs: r.existing,
          ours: store.get(),
          replaceVerb: "overwrite the file",
          answer: async (useOther) => {
            if (useOther) adopt(r.existing);
            else store.keepOver(r.existing);
            await fileLinked(await r.keep(store.get()));
          },
        });
        return;
      }
      await fileLinked(r);
    } catch (error) {
      if (error && error.name === "AbortError") return;
      say("Couldn't link a save file." + (error && error.message ? " " + error.message : ""), true);
    }
  }

  async function fileLinked(result) {
    const isSaved = ctx.noteFileResult(result);
    await refreshPersistence();
    if (isSaved) say("Save file linked. Progress now auto-saves to it.");
    else if (!result || result.file === persist.FILE_WRITE.UNLINKED) say("Couldn't link a save file.", true);
    else say("The file is linked, but progress couldn't be saved to it.", true);
  }

  function adopt(copy) {
    store.restore(ctx.storage.migrate(copy));
  }

  async function refreshPersistence() {
    await ctx.refreshPersistStatus();
    renderSummary();
    renderFileSave();
  }

  function disconnectGist() {
    ctx.gist.disconnect();
    renderSummary();
    renderGithubSync();
  }

  // What the GitHub panel has to show; it is redrawn only when this changes, so
  // a sync in the background doesn't clear a half-typed token.
  function githubState() {
    const gist = ctx.gist;
    if (!gist || !gist.isConnected()) return "off";
    const other = ctx.copyToChoose();
    if (other) return "choose:" + [other, store.get()].map(versions.stamp).join();
    return gist.getStatus().authError ? "rejected" : "on";
  }

  let shownState = null;
  function renderGithubSyncIfChanged() {
    if (githubState() !== shownState) renderGithubSync();
  }

  function onSync() {
    renderSummary();
    renderGithubSyncIfChanged();
    renderSyncingLine();
  }

  function renderSyncingLine() {
    const line = view.querySelector("#github-syncing");
    if (line) line.hidden = !!ctx.gist.getStatus().error;
  }

  async function chooseGithubCopy(useOther) {
    try {
      if (await ctx.chooseCopy(useOther)) say("Your choice is saved. GitHub sync is on.");
    } catch (error) {
      say("Sync failed: " + error.message, true);
    } finally {
      renderSummary();
      renderGithubSync();
    }
  }

  function renderGithubSync() {
    shownState = githubState();
    const area = view.querySelector("#github-sync-area");
    C.clear(area);
    const gist = ctx.gist;
    if (!gist) {
      area.appendChild(C.el(`<p class="data-note">GitHub sync is unavailable in this browser.</p>`));
      return;
    }

    if (shownState !== "off") {
      const other = ctx.copyToChoose();
      if (other) {
        showChoice(area, {
          source: "GitHub",
          theirs: other,
          ours: store.get(),
          replaceVerb: "replace the copy on GitHub",
          answer: chooseGithubCopy,
        });
      }
      const connected = C.el(`
          <div class="github-connected">
            ${shownState !== "on" ? "" : `<p class="ok-line" id="github-syncing">✓ Syncing automatically to a secret Gist.</p>`}
            <div class="data-action-row"></div>
            <p class="data-note">The GitHub token is stored on this device so sync keeps working after you return. Any script running on this site's origin can read that token.</p>
            <p class="token-revoke">To remove access completely, <a href="${REVOKE_URL}" target="_blank" rel="noopener">delete the Motif token in GitHub <span aria-hidden="true">↗</span></a>, then disconnect it here.</p>
          </div>`);
      const actions = connected.querySelector(".data-action-row");
      const syncBtn = C.button("Sync now", async () => {
        C.setBusy(syncBtn, "Syncing…");
        try {
          if (await ctx.syncGist()) say("Synced with GitHub.");
        } catch (error) {
          say("Sync failed: " + error.message, true);
        } finally {
          C.setReady(syncBtn, "Sync now");
        }
      }, { className: "ghost" });
      if (!other) actions.appendChild(syncBtn);
      if (shownState === "rejected") {
        actions.appendChild(C.button("Connect with a new token", () => {
          disconnectGist();
          area.querySelector("details").open = true;
          C.focus(area.querySelector("summary"));
        }));
      }
      actions.appendChild(C.button("Disconnect this device", () => {
        disconnectGist();
        C.announce("Disconnected from GitHub and removed the saved credential and Gist link from this device.");
      }, { className: "ghost" }));
      area.appendChild(connected);
      renderSyncingLine();
      return;
    }

    const setup = C.el(`
        <details class="github-setup"><summary class="btn ghost">Set up GitHub sync</summary><div class="github-auth-box">
          <div class="token-disclosure" role="note">
            <p><b>Before connecting</b></p>
            <ul>
              <li>The token can read and write every Gist in your account, not only Motif's.</li>
              <li>It is kept in this browser's local storage, so that sync works when you return. Any script running on this site's origin can read it, so connect only on a device and site version you trust.</li>
              <li>It is not included in backup files.</li>
              <li>The Gist is secret, not private: it isn't listed, but anyone with its link can open it.</li>
            </ul>
          </div>
          <ol class="pat-steps">
            <li><a href="${TOKEN_URL}" target="_blank" rel="noopener" class="pat-link">Create a token with the Gist scope <span aria-hidden="true">↗</span></a>.</li>
            <li>Copy the token GitHub shows you and paste it below.</li>
          </ol>
          <div class="pat-input-row">
            <label class="sr-only" for="pat-input">GitHub token</label>
            <input type="password" id="pat-input" class="pat-input" placeholder="ghp_…" autocomplete="off" spellcheck="false">
            <button type="button" class="btn" id="pat-connect" disabled>Connect</button>
          </div>
          <p class="pat-error" id="pat-error" role="alert" hidden></p>
        </div></details>`);
    const input = setup.querySelector("#pat-input");
    const connectBtn = setup.querySelector("#pat-connect");
    const errorEl = setup.querySelector("#pat-error");

    function setError(message) {
      errorEl.textContent = message;
      errorEl.hidden = !message;
    }

    function setConnecting(yes) {
      if (yes) C.setBusy(connectBtn, "Connecting…");
      else C.setReady(connectBtn, "Connect");
      input.disabled = yes;
    }

    input.addEventListener("input", () => {
      connectBtn.disabled = input.value.trim().length < 10;
      setError("");
    });

    async function connect() {
      const token = input.value.trim();
      if (!token) return;
      setConnecting(true);
      setError("");
      try {
        const info = await gist.connect(token);
        try { await ctx.syncGist(); } catch { /* shown in the sync status */ }
        onSync();
        say("Connected to GitHub" + (info.username ? " as " + info.username : "") + ".");
      } catch (error) {
        setConnecting(false);
        setError(error.message);
      }
    }

    connectBtn.addEventListener("click", connect);
    input.addEventListener("keydown", (event) => { if (event.key === "Enter") connect(); });
    input.addEventListener("paste", () => {
      setTimeout(() => { if (input.value.trim().length >= 10) connect(); }, 0);
    });
    area.appendChild(setup);
  }

  const logHelp = view.querySelector(".answer-log-card").appendChild(C.help("What does the log keep?", [
    "For each answer: when it was, the skill and what was asked, your score and how long you took, whether you had help or marked it yourself, your grade in that subject, and where the skill stood in the review schedule.",
  ]));
  logHelp.appendChild(C.el(`<p>To read it, make a backup and run <a href="${REPORT_URL}" target="_blank" rel="noopener">this script <span aria-hidden="true">↗</span></a> on it.</p>`));
  const logAnswers = view.querySelector("#log-answers");
  const renderLogAnswers = () => { logAnswers.checked = store.settings().logAnswers; };
  logAnswers.addEventListener("change", () => {
    store.setLogAnswers(logAnswers.checked);
    say(logAnswers.checked ? "Answer log on." : "Answer log off, and the log deleted.");
  });

  const { update } = ctx;
  view.querySelector("#app-build").textContent = buildName(update.running) + ".";
  const refreshBtn = view.querySelector("#refresh-app");
  refreshBtn.addEventListener("click", () => {
    C.setBusy(refreshBtn, "Refreshing…");
    update.refresh();
  });

  async function checkForUpdate() {
    if (!update.running.id || document.hidden) return;
    const line = view.querySelector("#app-update");
    try {
      const latest = await update.latest();
      line.textContent = latest.id === update.running.id ? "This is the latest version."
        : "A newer version is ready. Refresh to get it.";
    } catch {
      line.textContent = "Couldn't check for a newer version.";
    }
  }

  view.querySelector("#backup").addEventListener("click", exportProgress);
  const fileInput = view.querySelector("#restore-file");
  view.querySelector("#restore").addEventListener("click", () => fileInput.click());
  fileInput.addEventListener("change", () => importProgress(fileInput.files[0]));
  view.querySelector("#reset").addEventListener("click", () => {
    const ok = C.ask("Reset all progress? This clears your streak, history and spaced-repetition state. Your grades and preferences are kept. This can't be undone.", true);
    if (!ok) return;
    store.reset();
    C.announce("Progress reset.");
  });

  function exportProgress() {
    try {
      const blob = new Blob([store.exportJSON()], { type: "application/json" });
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download = "music-theory-progress.json";
      link.click();
      URL.revokeObjectURL(link.href);
      C.announce("Progress backed up to a file.");
    } catch {
      C.announce("Couldn't create a backup file.", true);
    }
  }

  function importProgress(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (left) return;
      const result = ctx.storage.importJSON(reader.result);
      if (!result.ok) {
        C.announce(result.error, true);
        alert(result.error);
        return;
      }
      adopt(result.state);
      ctx.router.navigate("data", undefined, { force: true });
      C.announce("Progress restored.");
    };
    reader.onerror = () => { if (!left) alert("That file couldn't be read."); };
    reader.readAsText(file);
  }

  renderSummary();
  renderFileSave();
  renderGithubSync();
  renderLogAnswers();
  checkForUpdate();
  document.addEventListener("visibilitychange", checkForUpdate);

  const unsubscribes = [ctx.subscribeSync(onSync), store.subscribe(renderGithubSyncIfChanged), store.subscribe(renderLogAnswers),
    () => document.removeEventListener("visibilitychange", checkForUpdate)];
  if (ctx.gist && ctx.gist.isUndecided()) ctx.syncGist().catch(() => { /* shown in the sync status */ });
  return () => { left = true; unsubscribes.forEach((fn) => fn()); };
}

const api = { render, summary };

export default api;
