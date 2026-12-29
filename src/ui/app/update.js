// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* ui/app/update.js - which build is running, whether the site has another, and moving to it.
 *
 * An app opened from the Home Screen has no reload button, and iOS can keep it
 * in memory for days, so the app has to offer one.
 *
 * Default export: a factory, `{ create(deps) }`.
 */
import build from "../../core/build.js";

// Files left over when a slow connection runs out of time are fetched by the page as it loads.
const UPDATE_WAIT_MS = 20000;

function settled(worker) {
  return new Promise((resolve) => {
    const check = () => { if (["activated", "redundant"].includes(worker.state)) resolve(undefined); };
    worker.addEventListener("statechange", check);
    check();
  });
}

function create({ win, running = build }) {
  /** The build on the site. It is outside the service worker's files, so it never comes from the offline copy. */
  async function latest() {
    const response = await win.fetch("version.json", { cache: "no-store" });
    if (!response.ok) throw new Error("No version.json: " + response.status);
    return response.json();
  }

  // Each build has its own sw.js, which fetches every file as it installs.
  async function updateOfflineCopy() {
    const workers = win.navigator.serviceWorker;
    const registration = workers && await workers.getRegistration();
    if (!registration) return;
    await registration.update();
    const worker = registration.installing || registration.waiting;
    if (worker) await settled(worker);
  }

  /** Fetches the site's build, then reloads the page. Offline, it only reloads. */
  async function refresh() {
    let timer;
    const timeUp = new Promise((resolve) => { timer = setTimeout(resolve, UPDATE_WAIT_MS); });
    await Promise.race([updateOfflineCopy().catch(() => {}), timeUp]);
    clearTimeout(timer);
    win.location.reload();
  }

  return { running, latest, refresh };
}

const api = { create };

export default api;
