// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* ui/quiz/answer-clock.js - times an answer.
 *
 * The clock runs only while the question can be worked on: not while a dialog
 * covers the page, nor while the app is in the background, nor while it is held. What it measures is
 * read as hesitation (core/srs.js), which time spent elsewhere is not.
 *
 * Default export: the module's API object.
 *   start(ctx) -> { elapsed, hold, stop }: elapsed() is the time so far in
 *        milliseconds, hold(held) pauses the clock or lets it go on, and
 *        stop() lets go of the page.
 */
function start(ctx) {
  let total = 0;
  let held = false;
  let since = null; // when the clock last started, or null while it is paused

  function sync() {
    const now = ctx.now();
    if (since != null) total += now - since;
    since = held || ctx.C.isCovered() || document.visibilityState === "hidden" ? null : now;
  }

  sync();
  const unwatch = ctx.C.onCoverChange(sync);
  document.addEventListener("visibilitychange", sync);

  return {
    elapsed: () => { sync(); return total; },
    hold: (on) => { held = on; sync(); },
    stop: () => {
      unwatch();
      document.removeEventListener("visibilitychange", sync);
    },
  };
}

const api = { start };

export default api;
