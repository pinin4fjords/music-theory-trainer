// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* ui/explainers/three-minors.js - The three forms of minor (natural, harmonic, melodic) side by side, with a raise-the-7th exercise.
 *
 * Registers the "three-minors" page builder: build(host, env) appends the page to
 * `host`; env carries the shared components, music/notation/audio APIs and
 * page-building helpers (see ui/views/explainer.js).
 *
 * The registry is ui/explainers/registry.js; ui/views/explainer.js imports
 * this file so the registration runs.
 */
import explainers from "./registry.js";
import playableStaff from "../playable-staff.js";

function build(host, env) {
  const { C, M, N, A, followPiano, TREBLE_RANGE, playBtn, controls, lessonCard, SE } = env;
  host.appendChild(lessonCard(`<p>In natural minor the 7th note is a whole tone below the key note, so it doesn't pull home as a leading note does. Hear what the other two forms change.</p>`));

  // Each stave is a scale with brackets over the steps to listen for.
  const forms = [
    { title: "Natural minor", note: "From G up to A is a whole tone, so G doesn't pull home.",
      staves: [{ type: "naturalMinor", brackets: [[6, 7, "tone"]] }] },
    { title: "Harmonic minor", note: "The 7th is raised to G♯, a semitone below A, so it leads home. That leaves a wide gap from F: an <b>augmented 2nd</b>.",
      staves: [{ type: "harmonicMinor", brackets: [[5, 6, "augmented 2nd"]] }] },
    { title: "Melodic minor", note: "Going up, F is raised too, which closes the gap. Going down, nothing needs to lead to A, so both notes are natural again.",
      staves: [{ type: "melodicMinor", brackets: [[5, 6, "raised"]] }, { type: "melodicMinor", down: true, brackets: [[1, 2, "natural"]] }] },
  ];
  forms.forEach(({ title, note, staves }) => {
    const drawn = staves.map(({ type, down, brackets }) => ({ clef: "treble", notes: M.scaleInDirection("A", type, down), brackets }));
    const card = C.el(`<div class="card"><h2 class="card-title">${title}</h2><p class="muted text-small">${note}</p></div>`);
    card.appendChild(playableStaff.node({ C, audio: A }, drawn.map(N.staffHTML).join(""), {
      name: `Hear it: ${title}`, follow: playableStaff.evenly(drawn.flatMap(({ notes }) => notes)),
    }));
    host.appendChild(card);
  });

  // Do it yourself: raise the 7th of A natural minor to reach harmonic minor.
  const diyCard = C.el(`<div class="card"></div>`);
  diyCard.appendChild(C.el(`<h2 class="card-title">Raise the 7th yourself</h2>`));
  diyCard.appendChild(C.el(`<p class="muted text-small">This is <b>A natural minor</b>. The 7th note, G, is selected.</p>`));
  const diyCaption = C.el(`<div class="iv-display muted" aria-live="polite"></div>`);
  const gSharp = M.scale("A", "harmonicMinor")[6];
  const gNatural = M.scale("A", "naturalMinor")[6];
  const diyEditor = SE.create({
    foldHelp: true,
    clef: "treble",
    columns: M.scale("A", "naturalMinor").map((n) => [n]),
    editableCols: [6],
    resizable: false,
    range: TREBLE_RANGE,
    label: "The A natural minor scale, with the seventh note editable",
    onChange: describeMinor,
  });
  function describeMinor() {
    const seventh = diyEditor.getNotes()[6];
    if (M.sameSpelling(seventh, gSharp)) {
      diyCaption.innerHTML = `<b>${M.spelledName(seventh)}</b> is now a semitone below A - the <b>leading note</b> of A harmonic minor. But look at the gap to F: an <b>augmented 2nd</b>.`;
    } else if (!M.sameSpelling(seventh, gNatural)) {
      diyCaption.innerHTML = `The 7th is now <b>${M.spelledName(seventh)}</b>. The 7th note of A minor is a kind of G: put it back on the space above the top line, and make it natural or sharp.`;
    } else {
      diyCaption.innerHTML = `The 7th is <b>${M.spelledName(seventh)}</b>, a whole tone below A - no pull home yet. Sharpen it with ♯ (or the S key).`;
    }
  }
  diyCard.appendChild(diyEditor.el);
  const diyRow = controls();
  diyRow.appendChild(playBtn("Hear it", () => playableStaff.play(A, diyEditor.el, playableStaff.evenly(diyEditor.getNotes()))));
  diyCard.appendChild(diyRow);
  // Within a few semitones of the written 7th, whichever octave it is played in.
  const nearSeventh = (midi) => M.spelledToMidi(gNatural) - 5 + M.pcOf(midi - M.spelledToMidi(gNatural) + 5);
  const playSeventh = (midi) => diyEditor.play([nearSeventh(midi)]);
  followPiano(diyCard, "Or play the 7th note on your piano.", (struck) => playSeventh(struck[struck.length - 1]),
    { hint: "Tap a key to change the 7th note of the scale.", play: playSeventh });
  diyCard.appendChild(diyCaption);
  describeMinor();
  host.appendChild(diyCard);
}

explainers.register("three-minors", build);

export default { build };
