/* ui/printed-score.js - "See the score": the printed music of an excerpt that has been heard.
 *
 * Default export: the module's API object.
 *   install(doc)   -> draws the score under each folded placeholder
 *        (stimulus.creditWithScore) when it is first opened, wherever it is on the page
 *   specsOf(ex)    -> the excerpt's lines, one StaffSpec each (notation.js)
 */
import RM from "../rhythm-model.js";
import excerpts from "../content/aural/excerpts.js";
import reading from "../content/score-reading.js";
import printing from "../content/score-printing.js";

const TICK = RM.TICKS_PER_CROTCHET / excerpts.TPQ;

function textsOf(ex) {
  const texts = ex.marks.texts.map(([at, text]) => ({ at: at * TICK, text }));
  return ex.tempo.marking && !texts.some((t) => t.at === 0) ? [{ at: 0, text: ex.tempo.marking }].concat(texts) : texts;
}

const specsOf = (ex) => printing.systems(reading.read(ex), { texts: textsOf(ex) });

// What a player would know from the bars before, and what differs from the sound.
function notesOn(ex) {
  const opens = ex.staves.some(({ music }) => /^[^ ]*\{/.test(music));
  return [
    ex.marks.before && !opens ? `The last dynamic before these bars is <i>${ex.marks.before}</i>.` : "",
    ex.stop ? "The music you heard stops before the end of the last bar." : "",
  ].filter(Boolean).map((note) => `<p class="muted text-small">${note}</p>`).join("");
}

function draw(details) {
  const ex = excerpts.byId(details.dataset.excerpt);
  details.insertAdjacentHTML("beforeend", ex
    ? printing.html(specsOf(ex), "Printed score") + notesOn(ex)
    : `<p class="muted">This score could not be loaded.</p>`);
}

function install(doc) {
  // A toggle event does not bubble.
  doc.addEventListener("toggle", (event) => {
    const details = /** @type {HTMLDetailsElement} */ (event.target);
    if (!details.matches || !details.matches(".printed-score:not([data-drawn])") || !details.open) return;
    details.dataset.drawn = "";
    excerpts.load().then(() => draw(details));
  }, true);
}

const api = { install, specsOf };

export default api;
