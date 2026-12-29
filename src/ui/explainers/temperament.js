// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* ui/explainers/temperament.js - Temperament: the Pythagorean comma spiral and a just versus equal-tempered major 3rd to hear.
 *
 * Registers the "temperament" page builder: build(host, env) appends the page to
 * `host`; env carries the shared components, music/notation/audio APIs and
 * page-building helpers (see ui/views/explainer.js).
 *
 * The registry is ui/explainers/registry.js; ui/views/explainer.js imports
 * this file so the registration runs.
 */
import shorthand from "../../content/example-shorthand.js";
import notation from "../../notation.js";
import playableStaff from "../playable-staff.js";
import explainers from "./registry.js";

const STEP_SEC = 0.55;
// Up a pure 5th each time, or down a pure 4th to stay within an octave of the start.
const FIFTHS = Array.from({ length: 13 }, (_, n) => 1.5 ** n / 2 ** Math.floor(Math.log2(1.5 ** n)));
const COMMA = 1.5 ** 12 / 2 ** 7;
FIFTHS[12] = COMMA;

function build(host, env) {
  const { C, M, A, playBtn, controls, lessonCard, more } = env;
  host.appendChild(lessonCard(`<p>A piano's major 3rds are a little wider than pure ones. Play both and listen for the wobble.</p>`));
  const card = C.el(`<div class="card"><h2 class="card-title">Hear a major 3rd, two ways</h2></div>`);
  const third = shorthand.line("C3+E3:w");
  const stave = card.appendChild(C.el(`<div class="staff-wrap">${notation.staffHTML(shorthand.bass(third))}</div>`));
  const low = M.noteToFreq("C3");
  const playThird = (ratio) => playableStaff.play(A, stave, { starts: [0], beatSec: 1 }, () => A.freqChord([low, low * ratio], 3, { type: "string" }));
  const row1 = controls();
  row1.append(playBtn("Pure 3rd", () => playThird(5 / 4)), playBtn("The piano's 3rd", () => playThird(2 ** (4 / 12))));
  card.appendChild(row1);
  card.appendChild(C.el(`<p>The pure 3rd is still. The piano's wobbles about five times a second, because its E is higher by about a seventh of a semitone.</p>`));
  host.appendChild(card);

  const card2 = C.el(`<div class="card"><h2 class="card-title">Why the circle won't close</h2>
    <p>Tune twelve pure 5ths, one after another, from C. You should come back to C, but the last note, B♯, is too high by about a quarter of a semitone.</p></div>`);
  const circle = card2.appendChild(C.el(commaSpiral()));
  const middleC = M.noteToFreq("C4");
  const light = (nodes, stepSec) => {
    const all = [...circle.querySelectorAll(".csp-node")];
    all.forEach((node) => node.classList.remove("sounded"));
    nodes.forEach((n, i) => A.after(() => {
      all.forEach((node, at) => node.classList.toggle("sounded", at === n || (stepSec === 0 && nodes.includes(at))));
    }, i * stepSec * 1000));
  };
  const row2 = controls();
  row2.append(
    playBtn("Tune twelve 5ths", () => { A.freqSequence(FIFTHS.map((ratio) => middleC * ratio), STEP_SEC, STEP_SEC, "string"); light(FIFTHS.map((_, n) => n), STEP_SEC); }),
    playBtn("C, then B♯", () => { A.freqSequence([middleC, middleC * COMMA], 0.9, 0.9, "string"); light([0, 12], 0.9); }),
    playBtn("Both together", () => { A.freqChord([middleC, middleC * COMMA], 3, { type: "string" }); light([0, 12], 0); }),
  );
  card2.appendChild(row2);
  card2.appendChild(C.el(`<p class="muted text-small">The notes drop an octave when they climb too far. The gap, called the <b>Pythagorean comma</b>, is drawn much wider than it is.</p>`));
  card2.appendChild(C.el(`<p>A piano spreads that gap over all twelve 5ths, making each a tiny bit narrow. Every semitone is then the same size, and every key sounds alike. This is <b>equal temperament</b>.</p>`));
  host.appendChild(card2);
  host.appendChild(more(`
        <p><b>Pure intervals.</b> <b>Just intonation</b> tunes chosen intervals to simple ratios, such as 3:2 for a 5th and 5:4 for a major 3rd. That stops the wobble. Whether it sounds better also depends on the music and on what you are used to.</p>
        <p><b>Why not tune a piano pure?</b> It would be sweet in one key and sour in distant ones.</p>
        <p><b>A third kind of 3rd.</b> Go up four pure 5ths from C and you reach E. Brought down two octaves, it makes a major 3rd wider still than the piano's.</p>`));
}

function commaSpiral() {
  // Static SVG: 12 pitch classes as nodes around a near-circle.
  // The 12th P5 step overshoots C by the Pythagorean comma (exaggerated to 20° for visibility).
  const CX = 150, CY = 148, R = 112;
  // Note names in cycle-of-5ths order
  const KEYS = ["C", "G", "D", "A", "E", "B", "F♯", "C♯", "G♯", "D♯", "A♯", "E♯"];
  const r2 = (n) => Math.round(n * 100) / 100;
  /** The point `deg` clockwise from the top, as [x, y]. */
  const at = (radius, deg) => {
    const a = (deg - 90) * Math.PI / 180;
    return [r2(CX + radius * Math.cos(a)), r2(CY + radius * Math.sin(a))];
  };
  const GAP_DEG = 20; // the comma, exaggerated

  // Build node circles + labels
  let nodesSVG = "";
  KEYS.forEach((key, k) => {
    const [x, y] = at(R, k * 30);
    const isC = k === 0;
    nodesSVG += `<circle cx="${x}" cy="${y}" r="19" class="${isC ? "csp-node csp-c" : "csp-node"}"/>`;
    nodesSVG += `<text x="${x}" y="${r2(y + 4.5)}" text-anchor="middle" class="csp-label">${key}</text>`;
  });

  // Arrival node (B♯ = C, but sharper)
  const [ax, ay] = at(R + 34, GAP_DEG);
  nodesSVG += `<circle cx="${ax}" cy="${ay}" r="16" class="csp-node csp-arrival"/>`;
  nodesSVG += `<text x="${ax}" y="${r2(ay + 3.8)}" text-anchor="middle" class="csp-arrival-label">B♯</text>`;

  // The gap, bracketed just inside the ring, clear of both letters.
  const gapArc = `M ${at(R - 25, 0).join(" ")} A ${R - 25} ${R - 25} 0 0 1 ${at(R - 25, GAP_DEG).join(" ")}`;
  const [gx, gy] = at(R - 41, GAP_DEG / 2);

  return `<div style="display:flex;justify-content:center">
<svg viewBox="0 -8 300 298" class="comma-spiral-svg" role="img"
  aria-label="Twelve pure 5ths round a circle from C: C, G, D, A, E, B, F sharp, C sharp, G sharp, D sharp, A sharp, E sharp. The twelfth ends on B sharp, a little past C.">
  <circle cx="${CX}" cy="${CY}" r="${R}" class="csp-ref"/>
  ${nodesSVG}
  <path d="${gapArc}" class="csp-gap"/>
  <text x="${gx}" y="${gy}" text-anchor="middle" class="csp-gap-text">comma</text>
</svg></div>`;
}

explainers.register("temperament", build);

export default { build };
