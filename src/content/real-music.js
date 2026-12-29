// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* content/real-music.js - loads the real music: the aural excerpts, the scores and the written extracts.
 *
 * The data files are too large to load at startup, so they come in the background. Views
 * that build questions wait for load() to settle (ui/after-excerpts.js). Each collection
 * loads whole or not at all, and a failed one settles too, with nothing in it.
 *
 * Default export: the module's API object.
 *   load() -> a Promise that settles once, loaded or not
 *   settled()
 *   failed(collection) -> whether "excerpts", "scores" or "extracts" could not be loaded; either, if not said
 *   data() -> { plain, analysed, scores, extracts }: the exports of the data files. It throws before
 *        the load settles, as a reader that didn't wait would find no music
 */

const loaded = { plain: { EXCERPTS: [] }, analysed: { EXCERPTS: [] }, scores: { SCORES: [] }, extracts: { VERSION: "none", EXTRACTS: [] } };
const missing = new Set();
let isSettled = false;
let loading = null;

const collect = (collection, files, keep) => Promise.all(files).then(keep, () => { missing.add(collection); });

function load() {
  if (!loading) {
    loading = Promise.all([
      collect("excerpts", [import("./aural/excerpts-data.js"), import("./aural/excerpts-analysed.js")], ([plain, analysed]) => {
        loaded.plain = plain.default;
        loaded.analysed = analysed.default;
      }),
      collect("scores", [import("./data/scores.js")], ([scores]) => { loaded.scores = scores.default; }),
      collect("extracts", [import("./data/extracts.js")], ([extracts]) => { loaded.extracts = extracts.default; }),
    ]).then(() => { isSettled = true; });
  }
  return loading;
}

const settled = () => isSettled;
const failed = (collection) => (collection ? missing.has(collection) : missing.size > 0);
function data() {
  if (!isSettled) throw new Error("Real music was asked for before it had loaded");
  return loaded;
}

const api = { load, settled, failed, data };

export default api;
