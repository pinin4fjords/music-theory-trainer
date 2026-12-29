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

  const forms = [
    { type: "naturalMinor", title: "Natural minor", note: "The 7th (G) is a whole tone below A, so it doesn't lead home." },
    { type: "harmonicMinor", title: "Harmonic minor", note: "The raised 7th (G♯) leads to A - but F to G♯ is an augmented 2nd, the exotic-sounding gap." },
    { type: "melodicMinorAsc", title: "Melodic minor (ascending)", note: "Raising the 6th too (F♯) removes the gap; descending, it reverts to natural minor." },
  ];
  forms.forEach((form) => {
    const card = C.el(`<div class="card"></div>`);
    card.appendChild(C.el(`<h2 class="card-title">${form.title}</h2>`));
    card.appendChild(C.el(`<p class="muted text-small">${form.note}</p>`));
    const notes = M.scale("A", form.type);
    card.appendChild(playableStaff.node({ C, audio: A }, N.staffHTML({ clef: "treble", notes }), {
      name: `Hear it: ${form.title}`, play: () => A.sequence(notes),
    }));
    host.appendChild(card);
  });

  // --- Comparison grid ---
  const gridCard = C.el(`<div class="card"></div>`);
  gridCard.appendChild(C.el(`<h2 class="card-title">All three forms at a glance (A minor)</h2>`));
  // Rows: [label, deg1..deg7, note about alteration]
  const gridRows = [
    { label: "Natural",   notes: ["A", "B", "C", "D", "E", "F", "G"],  raised: [] },
    { label: "Harmonic",  notes: ["A", "B", "C", "D", "E", "F", "G♯"], raised: [6], aug2: [5, 6] },
    { label: "Melodic ↑", notes: ["A", "B", "C", "D", "E", "F♯", "G♯"], raised: [5, 6] },
  ];
  const DEGREE_HEADS = ["1", "2", "♭3", "4", "5", "6", "7"];
  let tableHTML = `<div class="ref-table-wrap"><table class="scale-grid">
        <thead><tr><td></td>${DEGREE_HEADS.map((d) => `<th>${d}</th>`).join("")}</tr></thead>
        <tbody>`;
  gridRows.forEach(({ label, notes, raised = [], aug2 = [] }) => {
    tableHTML += `<tr><td>${label}</td>`;
    notes.forEach((note, i) => {
      const isRaised = raised.includes(i);
      const isAug2 = aug2.includes(i);
      const cls = isAug2 ? "sg-aug2" : isRaised ? "sg-alt" : "";
      tableHTML += `<td><span class="${cls}">${note}</span></td>`;
    });
    tableHTML += `</tr>`;
  });
  tableHTML += `</tbody></table></div>`;
  gridCard.appendChild(C.el(tableHTML));
  gridCard.appendChild(C.el(`<p class="muted text-small" style="margin:8px 0 0"><span class="sg-alt">raised</span> &nbsp;<span class="sg-aug2">augmented 2nd</span></p>`));
  host.appendChild(gridCard);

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
    range: TREBLE_RANGE,
    label: "The A natural minor scale, with the seventh note editable",
    onChange: describeMinor,
  });
  function describeMinor() {
    const seventh = diyEditor.getNotes()[6];
    if (M.sameSpelling(seventh, gSharp)) {
      diyCaption.innerHTML = `<b>${M.spelledName(seventh)}</b> is now a semitone below A - the <b>leading note</b> of A harmonic minor. But look at the gap to F: an <b>augmented 2nd</b>.`;
    } else if (!M.sameSpelling(seventh, gNatural)) {
      diyCaption.innerHTML = `The last note is now <b>${M.spelledName(seventh)}</b>. The 7th note of A minor is a kind of G: put it back on the space above the top line, and make it natural or sharp.`;
    } else {
      diyCaption.innerHTML = `The 7th is <b>${M.spelledName(seventh)}</b>, a whole tone below A - no pull home yet. Sharpen it with ♯ (or the S key).`;
    }
  }
  diyCard.appendChild(diyEditor.el);
  const diyRow = controls();
  diyRow.appendChild(playBtn("Hear it", () => A.sequence(diyEditor.getNotes())));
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
