// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* ui/explainers/build-triads.js - Building triads: stacking 3rds on a staff and the four triad qualities.
 *
 * Registers the "build-triads" page builder: build(host, env) appends the page to
 * `host`; env carries the shared components, music/notation/audio APIs and
 * page-building helpers (see ui/views/explainer.js).
 *
 * The registry is ui/explainers/registry.js; ui/views/explainer.js imports
 * this file so the registration runs.
 */
import lessonExample from "../lesson-example.js";
import playableStaff from "../playable-staff.js";
import explainers from "./registry.js";

const THIRDS = {
  major: "a major 3rd, then a minor 3rd",
  minor: "a minor 3rd, then a major 3rd",
  diminished: "two minor 3rds",
  augmented: "two major 3rds",
};

function build(host, env) {
  const { C, M, A, followPiano, TREBLE_RANGE, byPitch, playBtn, controls, lessonCard, SE } = env;
  host.appendChild(lessonCard(`<p>A <b>triad</b> is three notes stacked in 3rds. Change a note and hear the chord change.</p>`));
  const card = C.el(`<div class="card"></div>`);
  card.appendChild(C.el(`<h2 class="card-title">Stack the thirds</h2>`));
  card.appendChild(C.el(`<p class="muted text-small">Try turning a major triad minor by lowering the middle note a semitone.</p>`));
  const caption = C.el(`<div class="iv-display muted" aria-live="polite"></div>`);
  const editor = SE.create({
    foldHelp: true,
    clef: "treble",
    columns: [M.chordTriad(M.spelled("C", 0, 4), "major")],
    editableCols: [0],
    range: TREBLE_RANGE,
    spell: M.spellTogether,
    label: "Three stacked noteheads to build a triad",
    onChange: () => { describeTriad(); if (!fromPiano) playChord(); },
  });
  // A piano, on screen or connected, sounds its own notes.
  let fromPiano = false;
  const placed = (place) => { fromPiano = true; place(); fromPiano = false; };
  const playChord = () => playableStaff.play(A, editor.el, playableStaff.together(editor.getNotes()));
  function describeTriad() {
    const notes = byPitch(editor.getNotes());
    const names = notes.map((n) => M.spelledName(n)).join(" - ");
    const triad = M.triadOf(notes);
    if (!triad) {
      caption.innerHTML = `<b>${names}</b> - not a recognisable triad yet. Stack the three notes evenly in 3rds.`;
    } else {
      caption.innerHTML = `<b>${names}</b> - ${M.aOrAn(triad.quality)} <b>${triad.quality}</b> triad on ${M.spelledName(triad.root)}, in ${M.CHORD_POSITIONS[triad.inversion].words}. From its root it is ${THIRDS[triad.quality]}.`;
    }
  }
  card.appendChild(editor.el);
  const row = controls();
  row.appendChild(playBtn("Play chord", playChord));
  row.appendChild(playBtn("Arpeggiate", () => playableStaff.play(A, editor.el, { ...playableStaff.evenly(byPitch(editor.getNotes()), 0.3), heads: true })));
  card.appendChild(row);
  followPiano(card, "Play three notes together on your piano to see the triad they make.", (_struck, held) => placed(() => editor.play(held)),
    { hint: "Tap a key to place the selected note.", play: (midi) => placed(() => editor.toggle(midi)) });
  card.appendChild(caption);
  describeTriad();
  host.appendChild(card);

  const kinds = host.appendChild(C.el(`<div class="card"><h2 class="card-title">The four kinds of triad</h2></div>`));
  kinds.appendChild(lessonExample.list({ C, audio: A }, Object.keys(THIRDS).map((quality) => {
    const chord = M.chordTriad(M.spelled("C", 0, 4), quality);
    return { caption: `<b>${M.capitalise(quality)}</b>: ${THIRDS[quality]}`, spec: { clef: "treble", notes: [chord] }, ...playableStaff.together(chord) };
  })));
}

explainers.register("build-triads", build);

export default { build };
