/* ui/printed-score.js - "See the score": the printed music of an excerpt that has been heard.
 *
 * Default export: the module's API object.
 *   install(doc)   -> draws the score under each folded placeholder
 *        (stimulus.credit) when it is first opened, wherever it is on the page
 *   specsOf(ex)    -> the excerpt's lines, one StaffSpec each (notation.js)
 */
import RM from "../rhythm-model.js";
import excerpts from "../content/aural/excerpts.js";
import reading from "../content/score-reading.js";
import printing from "../content/score-printing.js";

const TICK = RM.TICKS_PER_CROTCHET / excerpts.TPQ;
const LONGEST_WORDS = 40;
const MOST_AT_ONCE = 3; // more are the verses of a song
const HANDS = /^[mlr]\. ?[dsgh]\.$/i;

// An edition's words also hold rehearsal numbers, sung syllables, editors' notes and
// metronome marks broken by their note sign.
function wordsOf(text) {
  const words = text.replace(/[\uE000-\uF8FF]/g, "").replace(/\s+/g, " ").replace(/ ?\($/, "").trim();
  const isDirection = /\p{L}{3}/u.test(words) || HANDS.test(words);
  const isBroken = /^\*|[0-9]/.test(words) || (words.includes(")") && !words.includes("("));
  return isDirection && !isBroken && words.length <= LONGEST_WORDS ? words : null;
}

function textsOf(ex) {
  const texts = ex.marks.texts.map(([at, text]) => ({ at: at * TICK, text: wordsOf(text) })).filter((t) => t.text);
  const tempo = wordsOf(ex.tempo.marking);
  // An edition prints one direction over each stave that follows it.
  const once = texts.filter((t, i) => !texts.slice(0, i).some((u) => u.text === t.text && t.at - u.at < RM.metre(ex.metre).bar))
    .filter((t, _, all) => all.filter((u) => u.at === t.at).length <= MOST_AT_ONCE);
  return tempo && !texts.some((t) => t.at === 0) ? [{ at: 0, text: tempo }].concat(once) : once;
}

const specsOf = (ex) => printing.systems(reading.read(ex), { texts: textsOf(ex) });

function draw(details) {
  const ex = excerpts.byId(details.dataset.excerpt);
  details.insertAdjacentHTML("beforeend", ex
    ? printing.html(specsOf(ex), "Printed score") + (ex.stop ? `<p class="muted text-small">The music you heard stops before the end of the last bar.</p>` : "")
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
