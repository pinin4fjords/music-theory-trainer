// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* ui/explainers/harmonic-series.js - The harmonic series: the first eight partials of A and a log-scale pitch ruler.
 *
 * Registers the "harmonic-series" page builder: build(host, env) appends the page to
 * `host`; env carries the shared components, music/notation/audio APIs and
 * page-building helpers (see ui/views/explainer.js).
 *
 * The registry is ui/explainers/registry.js; ui/views/explainer.js imports
 * this file so the registration runs.
 */
import shorthand from "../../content/example-shorthand.js";
import notation from "../../notation.js";
import staffSound from "../../staff-sound.js";
import playableStaff from "../playable-staff.js";
import explainers from "./registry.js";

const FUNDAMENTAL = 110;
const PARTIALS = [
  { note: "A2", role: "the lowest" }, { note: "A3", role: "an octave above 1" }, { note: "E4", role: "a 5th above 2" }, { note: "A4", role: "a 4th above 3" },
  { note: "C#5", role: "a major 3rd above 4" }, { note: "E5", role: "a minor 3rd above 5" }, { note: "G5", role: "flatter than a piano's G" }, { note: "A5", role: "an octave above 4" },
];
const STEP_SEC = 0.5;

function build(host, env) {
  const { C, M, A, playBtn, controls, lessonCard, more } = env;
  host.appendChild(lessonCard(`<p>One string sounds many notes at once, called <b>partials</b> or harmonics. Play them in order and hear the steps get smaller.</p>`));
  const card = C.el(`<div class="card"><h2 class="card-title">Eight notes inside a low A</h2></div>`);
  const hz = (n) => FUNDAMENTAL * n;
  const spec = shorthand.acrossStaves(shorthand.above(shorthand.line(PARTIALS.map((p) => p.note).join(" ")), PARTIALS.map((_, i) => i + 1)));
  card.appendChild(C.el(`<div class="staff-wrap">${notation.staffHTML(spec)}</div>`));
  const starts = staffSound.startsOf(spec);
  const all = PARTIALS.map((_, i) => i);
  // Each note lights on the stave and on the ruler below.
  const light = (partials, beatSec, start) => playableStaff.play(A, host, {
    marks: ".staff-sounding, .prs-dot", beatSec: beatSec || 1,
    starts: [...starts, ...all].map((at) => (partials.includes(at) ? (beatSec ? at : 0) : null)),
  }, start);
  const row = controls();
  row.append(
    playBtn("Play all eight in turn", () => light(all, STEP_SEC, () => A.freqSequence(all.map((i) => hz(i + 1)), STEP_SEC, STEP_SEC, "sine"))),
    playBtn("Hear 4, 5 and 6 together", () => light([3, 4, 5], 0, () => A.freqChord([hz(4), hz(5), hz(6)], 2, { type: "sine" }))),
  );
  card.appendChild(row);
  card.appendChild(C.el(`<p>Partials 4, 5 and 6 are A, C♯ and E: a major triad, already there inside one note. Partial 7 is a G, but a little flatter than the piano's.</p>`));
  const list = C.el(`<div class="partial-list"></div>`);
  PARTIALS.forEach(({ note, role }, i) => {
    const b = C.el(`<button class="partial-chip" type="button"><b>${i + 1}</b> ${M.prettyAccidentals(note.slice(0, -1))} <span class="muted">${role}</span></button>`);
    b.addEventListener("click", () => light([i], 0, () => A.freqSequence([hz(i + 1)], 0, 0.9, "sine")));
    list.appendChild(b);
  });
  card.appendChild(list);
  host.appendChild(card);

  // --- Pitch ruler: show shrinking gaps visually on a log-scale axis ---
  const rulerCard = C.el(`<div class="card"></div>`);
  rulerCard.appendChild(C.el(`<h2 class="card-title">The gaps shrink</h2>`));
  rulerCard.appendChild(C.el(`<p class="muted text-small">Each partial adds the same 110 Hz, but the ear hears ratios, not differences. So the intervals shrink as you climb.</p>`));
  rulerCard.appendChild(C.el(partialRuler()));
  host.appendChild(rulerCard);

  host.appendChild(more(`
        <p><b>×3 is not a 5th.</b> Partial 3 is three times the <i>lowest</i> note, an octave and a 5th above it. A perfect 5th is the ratio <b>3:2</b> between two notes, so here it is the step from partial 2 to partial 3. The same 3:2 makes <b>two-thirds of a string</b> sound a 5th higher: see <i>How a string makes a note</i>.</p>
        <p><b>Why A keeps coming back.</b> Doubling a frequency always gives an octave, so partials 1, 2, 4 and 8 are all A.</p>
        <p><b>Real instruments.</b> A real string is a little stiff, which shifts its partials slightly, and their loudness changes as the note dies away. Other instruments can have partials that are harmonic, nearly harmonic or not harmonic at all.</p>
        <p><b>Why the triad sounds settled.</b> Notes in the ratio 4:5:6 line up often, which can make them sound smoother. What you are used to hearing, and the music around the chord, matter as well.</p>`));
}

function partialRuler() {
  // Vertical log-scale ruler showing 8 partials of A2 (110 Hz).
  // Log scale: pitch height is proportional to log2(freq).
  const partials = PARTIALS.map(({ note }, i) => ({ note: note.slice(0, -1).replace("#", "♯"), hz: FUNDAMENTAL * (i + 1) }));
  const GAP_LABELS = ["octave", "perfect 5th", "perfect 4th", "major 3rd", "minor 3rd", "under a minor 3rd", "over a tone"];

  // Map log2(hz) to y pixel. High pitch = small y (top of SVG).
  const logMin = Math.log2(110), logMax = Math.log2(880); // 3 octaves
  const TOP = 14, BOT = 286, HEIGHT = BOT - TOP;
  const toY = (hz) => TOP + (1 - (Math.log2(hz) - logMin) / (logMax - logMin)) * HEIGHT;
  const r2 = (n) => Math.round(n * 10) / 10;

  const X_AXIS = 52, X_TICK_END = 60, X_DOT = 60, X_NOTE = 44, X_BRACKET = 72, X_HZ = 170;

  let rows = "";
  partials.forEach(({ note, hz }, i) => {
    const y = r2(toY(hz));
    rows += `<line x1="${X_AXIS}" y1="${y}" x2="${X_TICK_END + 4}" y2="${y}" class="prs-tick"/>`;
    rows += `<circle cx="${X_DOT}" cy="${y}" r="5" class="prs-dot"/>`;
    rows += `<text x="${X_NOTE}" y="${y + 4}" text-anchor="end" class="prs-label">${note}</text>`;
    rows += `<text x="${X_HZ}" y="${y + 4}" class="prs-hz">×${i + 1}  ${hz} Hz</text>`;
  });

  // Bracket annotations between consecutive partials
  let brackets = "";
  for (let i = 0; i < 7; i++) {
    const y1 = r2(toY(partials[i].hz));
    const y2 = r2(toY(partials[i + 1].hz));
    const midY = r2((y1 + y2) / 2);
    brackets += `<line x1="${X_BRACKET}" y1="${y1}" x2="${X_BRACKET}" y2="${y2}" class="prs-bracket"/>`;
    brackets += `<line x1="${X_BRACKET}" y1="${y1}" x2="${X_BRACKET - 4}" y2="${y1}" class="prs-bracket"/>`;
    brackets += `<line x1="${X_BRACKET}" y1="${y2}" x2="${X_BRACKET - 4}" y2="${y2}" class="prs-bracket"/>`;
    brackets += `<text x="${X_BRACKET + 4}" y="${midY + 4}" class="prs-interval">${GAP_LABELS[i]}</text>`;
  }

  return `<div class="partial-ruler">
<svg viewBox="0 0 220 300" class="partial-ruler-svg" role="img"
  aria-label="Pitch ruler showing 8 partials on a logarithmic scale. The gaps shrink from an octave at the bottom to a little over a tone at the top.">
  <line x1="${X_AXIS}" y1="${TOP}" x2="${X_AXIS}" y2="${BOT}" class="prs-axis"/>
  ${rows}
  ${brackets}
</svg></div>`;
}

explainers.register("harmonic-series", build);

export default { build };
