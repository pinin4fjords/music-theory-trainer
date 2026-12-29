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
import explainers from "./registry.js";

function build(host, env) {
  const { C, M, A, followPiano, TREBLE_RANGE, byPitch, playBtn, controls, lessonCard, SE } = env;
  host.appendChild(lessonCard(`
        <p><b>A triad is three notes stacked in 3rds.</b> Take a root, add the note a 3rd above, then the note a 3rd above that (a 5th above the root). The <i>quality</i> - major, minor, diminished, augmented - depends only on the size of those two 3rds. Build one below and hear the colour change as you move the notes.</p>`));
  const card = C.el(`<div class="card"></div>`);
  card.appendChild(C.el(`<h2 class="card-title">Stack the thirds</h2>`));
  card.appendChild(C.el(`<p class="muted text-small">Three noteheads are stacked in one column. Use ← → to pick one, ↑ ↓ to move it by a line or space, and the ♯ ♮ ♭ buttons (or the S, N and F keys) to change its accidental. Try turning a major triad minor by lowering the middle note a semitone.</p>`));
  const caption = C.el(`<div class="iv-display muted" aria-live="polite"></div>`);
  const editor = SE.create({
    clef: "treble",
    columns: [M.chordTriad(M.spelled("C", 0, 4), "major")],
    editableCols: [0],
    range: TREBLE_RANGE,
    spell: M.spellTogether,
    label: "Three stacked noteheads to build a triad",
    onChange: describeTriad,
  });
  function describeTriad() {
    const notes = byPitch(editor.getNotes());
    const names = notes.map((n) => M.spelledName(n)).join(" - ");
    const triad = M.triadOf(notes);
    if (!triad) {
      caption.innerHTML = `<b>${names}</b> - not a recognisable triad yet. Stack the three notes evenly in 3rds.`;
    } else {
      caption.innerHTML = `<b>${names}</b> - ${M.aOrAn(triad.quality)} <b>${triad.quality}</b> triad (root ${M.spelledName(triad.root)}), in ${M.CHORD_POSITIONS[triad.inversion].words}.`;
    }
  }
  card.appendChild(editor.el);
  const row = controls();
  row.appendChild(playBtn("Play chord", () => A.chord(editor.getNotes())));
  row.appendChild(playBtn("Arpeggiate", () => A.sequence(byPitch(editor.getNotes()), 0.28, 0.34)));
  card.appendChild(row);
  followPiano(card, "Play three notes together on your piano to see the triad they make.", (_struck, held) => editor.play(held),
    { hint: "Tap a key to place the selected note.", play: (midi) => editor.toggle(midi) });
  card.appendChild(caption);
  describeTriad();
  host.appendChild(card);

  host.appendChild(lessonCard(`
        <p><b>The four qualities.</b> A <b>major</b> triad is a major 3rd then a minor 3rd; a <b>minor</b> triad flips them (minor then major); a <b>diminished</b> triad stacks two minor 3rds (both notes pulled in); an <b>augmented</b> triad stacks two major 3rds (both pushed out). Everything harmony does is built from these four shapes.</p>`));
}

explainers.register("build-triads", build);

export default { build };
