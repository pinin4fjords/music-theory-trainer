// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* ui/printed-score.js - "See the score": the printed music of an excerpt that has been heard.
 *
 * Default export: the module's API object.
 *   install(doc)   -> draws the score under each folded placeholder
 *        (stimulus.creditWithScore) when it is first opened, wherever it is on the page
 *   specsOf(ex)    -> the excerpt's lines, one StaffSpec each (notation.js)
 *   melodySpecs(ex) -> the lines of its melody alone, or null where they would be long or
 *        mislead: see canPrintMelody
 *   melodyHtml(specs) -> those lines, or any others, as staves of one size that shrink to fit the page
 */
import notation from "../notation.js";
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

const MELODY_COLUMNS = 12; // more would be too small to read on a phone
const MELODY_LINES = 4;
const SINGER = /^(voice|stimme|singstimme|gesang|chant|canto|soprano|alto|contralto|baritone|solo|1er dessus)\b/i;

const overlaps = (a, b) => a.at < b.at + b.beats && b.at < a.at + a.beats;
const isMost = (count, all) => count > all / 2;

// Whether the melody alone is a fair picture of what is heard. It is not if the music is two
// tunes or stops before the printed bars do, or if the melody mostly rests or starts with a held note
// whose start is not heard. The melody is taken to be the top stave, which is doubtful for an
// instrument, though not a singer, if it is mostly below another part or hardly moves.
function canPrintMelody(ex, part, score) {
  if (ex.stop || ex.facts.texture === "twoLines") return false;
  if (part.line.some((e) => e.carried)) return false;
  const melody = excerpts.melody(ex);
  const others = excerpts.events(ex).filter((e) => e.voice !== "melody");
  const barBeats = score.barTicks / RM.TICKS_PER_CROTCHET;
  const sounding = Array.from({ length: score.bars }, (_, bar) => ({ at: bar * barBeats, beats: barBeats }))
    .filter((bar) => melody.some((e) => overlaps(e, bar)));
  if (!isMost(sounding.length, score.bars)) return false;
  if (SINGER.test(part.instrument.name || "")) return true;
  const under = melody.filter((e) => others.some((o) => overlaps(e, o) && o.notes[0] > e.notes[0]));
  return !isMost(under.length, melody.length) && !isAccompaniment(melody, part, score);
}

// Whether a line hardly moves while another part has far more of a tune.
function isAccompaniment(line, part, score) {
  const pitches = score.parts.map(() => new Set());
  reading.heard(score).forEach((n) => pitches[n.part].add(n.midi));
  const own = pitches[score.parts.indexOf(part)].size;
  const repeats = line.filter((e, i) => i && e.notes[0] === line[i - 1].notes[0]).length;
  return (own <= 3 || repeats > 0.6 * (line.length - 1)) && pitches.some((p) => p.size >= 2 * own);
}

function melodySpecs(ex) {
  const score = reading.read(ex);
  const part = score.parts[excerpts.voicesOf(ex).indexOf("melody")];
  if (!part || !canPrintMelody(ex, part, score)) return null;
  const alone = { ...score, parts: [part] };
  if (Math.max(...printing.placesPerBar(alone)) > MELODY_COLUMNS) return null;
  const lines = printing.systems(alone, { texts: textsOf(ex), columns: MELODY_COLUMNS });
  return lines.length > MELODY_LINES ? null : lines.map(({ staves: [{ name: _name, endBar: _endBar, ...stave }] }) => stave);
}

const melodyHtml = (specs) => `<div class="full-score melody-lines">${specs.map(notation.staffHTML).join("")}</div>`;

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

const api = { install, specsOf, melodySpecs, melodyHtml };

export default api;
