/* content/real-music.js - loads the real music: the aural excerpts and the scores.
 *
 * The data files are too large to load at startup, so they come in the background, all
 * together: whichever questions a session draws, its music is there or none is. Views
 * that build questions wait for load() to settle (ui/after-excerpts.js). A failed load
 * settles too, with nothing in it.
 *
 * Default export: the module's API object.
 *   load() -> a Promise that settles once, loaded or not
 *   settled(), failed()
 *   data() -> { plain, analysed, scores }: the exports of the data files, each empty
 *        before the load and after a failed one
 */

const NOTHING = { plain: { VERSION: "", EXCERPTS: [] }, analysed: { VERSION: "", EXCERPTS: [] }, scores: { SCORES: [] } };

let state = "pending";
let loaded = NOTHING;
let loading = null;

function load() {
  if (!loading) {
    loading = Promise.all([import("./aural/excerpts-data.js"), import("./aural/excerpts-analysed.js"), import("./data/scores.js")]).then(
      ([plain, analysed, scores]) => {
        loaded = { plain: plain.default, analysed: analysed.default, scores: scores.default };
        state = "ready";
      },
      () => { state = "failed"; },
    );
  }
  return loading;
}

const settled = () => state !== "pending";
const failed = () => state === "failed";
const data = () => loaded;

const api = { load, settled, failed, data };

export default api;
