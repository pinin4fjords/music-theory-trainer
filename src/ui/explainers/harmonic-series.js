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
import explainers from "./registry.js";

function build(host, env) {
  const { C, M, A, playBtn, controls, lessonCard, more } = env;
  host.appendChild(lessonCard(`<p>A string sounds many notes at once, called <b>partials</b>. In an ideal string they are 1, 2, 3, 4... times the lowest frequency. Play them in order and hear the steps get smaller.</p>`));
  const f = M.noteToFreq("A2"); // 110 Hz, so the numbers match the text exactly
  const partials = [
    { n: 1, note: "A", role: "the fundamental" },
    { n: 2, note: "A", role: "octave above #1" },
    { n: 3, note: "E", role: "5th above #2" },
    { n: 4, note: "A", role: "4th above #3 - this is A440" },
    { n: 5, note: "C♯", role: "major 3rd above #4" },
    { n: 6, note: "E", role: "minor 3rd above #5" },
    { n: 7, note: "G", role: "flatter than a normal G" },
    { n: 8, note: "A", role: "octave above #4" },
  ];
  const card = C.el(`<div class="card"></div>`);
  card.appendChild(C.el(`<h2 class="card-title">The first eight partials of A (110 Hz)</h2>`));
  const list = C.el(`<div class="partial-list"></div>`);
  partials.forEach((p) => {
    const hz = Math.round(f * p.n);
    const b = document.createElement("button");
    b.className = "partial-chip";
    b.type = "button";
    b.innerHTML = `<b>×${p.n}</b> ${p.note} <span class="muted">${hz} Hz · ${p.role}</span>`;
    b.addEventListener("click", () => A.freqSequence([f * p.n], 0, 0.9));
    list.appendChild(b);
  });
  card.appendChild(list);
  const row = controls();
  row.appendChild(playBtn("Play all eight in turn", () => A.freqSequence(partials.map((p) => f * p.n), 0.5, 0.48)));
  row.appendChild(playBtn("Hear the major triad (4:5:6)", () => A.freqChord([4 * f, 5 * f, 6 * f], 2)));
  card.appendChild(row);
  card.appendChild(C.el(`<p class="muted text-small">Partials 4, 5 and 6 (A, C♯ and E) make a major triad.</p>`));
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
  const partials = [
    { n: 1, note: "A", hz: 110 },
    { n: 2, note: "A", hz: 220 },
    { n: 3, note: "E", hz: 330 },
    { n: 4, note: "A", hz: 440 },
    { n: 5, note: "C♯", hz: 550 },
    { n: 6, note: "E", hz: 660 },
    { n: 7, note: "G", hz: 770 },
    { n: 8, note: "A", hz: 880 },
  ];
  const GAP_LABELS = ["octave", "P5", "P4", "M3", "m3", "~m3", "M2"];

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
  aria-label="Pitch ruler showing 8 partials on a logarithmic scale. Gaps decrease from octave at bottom to major 2nd at top.">
  <line x1="${X_AXIS}" y1="${TOP}" x2="${X_AXIS}" y2="${BOT}" class="prs-axis"/>
  ${rows}
  ${brackets}
</svg></div>`;
}

explainers.register("harmonic-series", build);

export default { build };
