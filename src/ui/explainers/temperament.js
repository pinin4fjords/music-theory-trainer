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
import explainers from "./registry.js";

function build(host, env) {
  const { C, M, A, playBtn, controls, lessonCard, more } = env;
  host.appendChild(lessonCard(`<p>A piano's major 3rds are a little wider than pure ones. Play both and listen for the wobble.</p>`));
  const f = M.noteToFreq("C4");
  const card = C.el(`<div class="card"></div>`);
  card.appendChild(C.el(`<h2 class="card-title">Hear a major 3rd, two ways</h2>`));
  const row1 = controls();
  row1.appendChild(playBtn("Just 3rd (5:4, pure)", () => A.freqChord([f, f * 5 / 4], 2.2)));
  row1.appendChild(playBtn("Equal-tempered 3rd", () => A.freqChord([f, f * Math.pow(2, 4 / 12)], 2.2)));
  card.appendChild(row1);
  card.appendChild(C.el(`<p class="muted text-small">C and E together. The pure 3rd is about 386 cents wide and the piano's is 400.</p>`));
  card.appendChild(C.el(`<p>Pure 3rds and pure 5ths can't all fit into one set of twelve notes. <b>Equal temperament</b> makes every semitone the same size, so every key has the same slight compromise.</p>`));
  host.appendChild(card);

  const card2 = C.el(`<div class="card"></div>`);
  card2.appendChild(C.el(`<h2 class="card-title">Why the circle won't close</h2>`));
  card2.appendChild(C.el(`<p class="muted text-small">Twelve pure 5ths (each 3:2) should land seven octaves up, but they overshoot by about a quarter of a semitone. That gap is the <b>Pythagorean comma</b>. Hear the octave, then where the 5ths arrive.</p>`));
  const base = M.noteToFreq("C2");
  const row2 = controls();
  row2.appendChild(playBtn("Seven octaves (2⁷)", () => A.freqSequence([base, base * 128], 0.6, 0.55)));
  row2.appendChild(playBtn("Twelve pure 5ths", () => A.freqSequence([base, base * Math.pow(3 / 2, 12)], 0.6, 0.55)));
  row2.appendChild(playBtn("Both together (the comma)", () => A.freqChord([base * 128, base * Math.pow(3 / 2, 12)], 2.4)));
  card2.appendChild(row2);
  card2.appendChild(C.el(commaSpiral()));
  card2.appendChild(C.el(`<p class="muted text-small" style="margin-top:6px">The gap is drawn at 20° so that you can see it. At this scale, where a 5th is 30°, the real comma would be about 1°.</p>`));
  host.appendChild(card2);
  host.appendChild(more(`
        <p><b>Pure intervals.</b> <b>Just intonation</b> tunes chosen intervals to simple ratios, such as 3:2 for a 5th and 5:4 for a major 3rd. That lines up partials and can reduce the wobble. Whether it sounds better also depends on the music and on what you are used to.</p>
        <p><b>Why not tune a piano pure?</b> It would be sweet in one key and sour in distant ones. In equal temperament the octave is divided into twelve equal ratios, so only the octave is pure, but every key sounds alike.</p>
        <p><b>A third kind of 3rd.</b> Four pure 5ths, brought down two octaves, give a major 3rd of about 408 cents, wider still than the piano's.</p>`));
}

function commaSpiral() {
  // Static SVG: 12 pitch classes as nodes around a near-circle.
  // The 12th P5 step overshoots C by the Pythagorean comma (exaggerated to 20° for visibility).
  const CX = 150, CY = 148, R = 112;
  // Note names in cycle-of-5ths order
  const KEYS = ["C", "G", "D", "A", "E", "B", "F♯", "D♭", "A♭", "E♭", "B♭", "F"];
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
  const [ax, ay] = at(R, GAP_DEG);
  nodesSVG += `<circle cx="${ax}" cy="${ay}" r="16" class="csp-arrival"/>`;
  nodesSVG += `<text x="${ax}" y="${r2(ay + 3.8)}" text-anchor="middle" class="csp-arrival-label">B♯</text>`;

  // The gap, bracketed just inside the ring, clear of both letters.
  const gapArc = `M ${at(R - 25, 0).join(" ")} A ${R - 25} ${R - 25} 0 0 1 ${at(R - 25, GAP_DEG).join(" ")}`;
  const [gx, gy] = at(R - 41, GAP_DEG / 2);

  return `<div style="display:flex;justify-content:center">
<svg viewBox="0 0 300 310" class="comma-spiral-svg" role="img"
  aria-label="Diagram showing 12 perfect fifth steps that overshoot one full octave circle, creating the Pythagorean comma gap.">
  <circle cx="${CX}" cy="${CY}" r="${R}" class="csp-ref"/>
  <circle cx="${CX}" cy="${CY}" r="28" class="csp-center"/>
  <text x="${CX}" y="${CY + 4}" text-anchor="middle" class="csp-center-label">cycle</text>
  ${nodesSVG}
  <path d="${gapArc}" class="csp-gap"/>
  <text x="${gx}" y="${gy}" text-anchor="middle" class="csp-gap-text">comma</text>
  <text x="${CX}" y="300" text-anchor="middle" class="csp-footnote">← walk 12 pure 5ths clockwise; B♯ overshoots C by the comma →</text>
</svg></div>`;
}

explainers.register("temperament", build);

export default { build };
