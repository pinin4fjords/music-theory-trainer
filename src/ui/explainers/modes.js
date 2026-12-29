// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* ui/explainers/modes.js - The modes: each beside the major or minor scale nearest to it.
 *
 * Registers the "modes" page builder: build(host, env) appends the page to
 * `host`; env carries the shared components, music/notation/audio APIs and
 * page-building helpers (see ui/views/explainer.js).
 *
 * The registry is ui/explainers/registry.js; ui/views/explainer.js imports
 * this file so the registration runs.
 */
import playableStaff from "../playable-staff.js";
import explainers from "./registry.js";

// `marks` are the notes, by place in the scale, that set a mode apart from the `near` scale.
const MODES = [
  { root: "C", type: "ionian", name: "Ionian", says: "This is the major scale." },
  { root: "D", type: "dorian", name: "Dorian", near: "naturalMinor", marks: [[5, "raised 6th"]], says: "Minor, but with the 6th a semitone higher." },
  { root: "E", type: "phrygian", name: "Phrygian", near: "naturalMinor", marks: [[1, "flat 2nd"]], says: "Minor with a flat 2nd, a semitone above home." },
  { root: "F", type: "lydian", name: "Lydian", near: "major", marks: [[3, "sharp 4th"]], says: "Major with a sharp 4th, a semitone below the 5th." },
  { root: "G", type: "mixolydian", name: "Mixolydian", near: "major", marks: [[6, "flat 7th"]], says: "Major with a flat 7th, so no leading note." },
  { root: "A", type: "aeolian", name: "Aeolian", says: "This is the natural minor scale." },
  { root: "B", type: "locrian", name: "Locrian", near: "naturalMinor", marks: [[1, "flat 2nd"], [4, "flat 5th"]], says: "Minor with a flat 2nd and a flat 5th. It is rarely a home key." },
];
const NEAR_NAMES = { major: "major", naturalMinor: "natural minor" };

function build(host, env) {
  const { C, M, N, A, lessonCard, more } = env;
  host.appendChild(lessonCard(`<p>Play the white notes from D to D and you have a mode, <b>Dorian</b>. Hear each mode, then the major or minor scale nearest to it. The marked note is the difference.</p>`));
  const card = host.appendChild(C.el(`<div class="card"></div>`));
  let chosen = MODES[1];
  let fromC = false;
  const pick = C.choiceRow(MODES.map((m) => `${m.root} ${m.name}`), "Mode", (i) => { chosen = MODES[i]; show(); card.querySelector(".audio-btn").click(); });
  const from = C.el(`<label class="pg-toggle"><input type="checkbox"> start every mode on C</label>`);
  from.querySelector("input").addEventListener("change", (e) => { fromC = e.target.checked; show(); });
  const says = C.el(`<p class="iv-display" aria-live="polite"></p>`);
  const staves = C.el(`<div class="mode-staves"></div>`);
  card.append(pick.el, from, says, staves);

  function scaleOn(tonic, type, name, marks) {
    const notes = M.scale(tonic, type);
    staves.append(C.el(`<h2 class="card-title">${name}</h2>`),
      playableStaff.node({ C, audio: A }, N.staffHTML({ clef: "treble", notes, brackets: marks }), { name: `Hear it: ${name}`, follow: playableStaff.evenly(notes) }));
  }
  function show() {
    pick.press(MODES.indexOf(chosen));
    [...pick.el.querySelectorAll("button")].forEach((b, i) => { b.textContent = `${fromC ? "C" : MODES[i].root} ${MODES[i].name}`; });
    const { type, name, near, marks = [] } = chosen;
    const tonic = fromC ? "C" : chosen.root;
    says.textContent = chosen.says;
    A.cancel();
    C.clear(staves);
    scaleOn(tonic, type, `${tonic} ${name}`, marks.map(([at, label]) => [at, at, label]));
    if (near) scaleOn(tonic, near, `${tonic} ${NEAR_NAMES[near]}`, marks.map(([at]) => [at, at, ""]));
  }
  show();

  host.appendChild(more(`
        <p><b>Same notes, different home.</b> The white-note modes all share the notes of C major. What moves is the note that feels like home, and with it the pattern of tones and semitones.</p>
        <p><b>Any starting note.</b> A mode is a pattern, so it can start anywhere. Starting them all on C keeps home still, so you hear only the notes that change.</p>`));
}

explainers.register("modes", build);

export default { build, MODES };
