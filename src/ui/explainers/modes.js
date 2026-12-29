// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* ui/explainers/modes.js - The modes: all seven built from C, with how to hear each.
 *
 * Registers the "modes" page builder: build(host, env) appends the page to
 * `host`; env carries the shared components, music/notation/audio APIs and
 * page-building helpers (see ui/views/explainer.js).
 *
 * The registry is ui/explainers/registry.js; ui/views/explainer.js imports
 * this file so the registration runs.
 */
import explainers from "./registry.js";

function build(host, env) {
  const { C, M, N, A, lessonCard, more } = env;
  host.appendChild(lessonCard(`<p>Each mode starts on a different white note. Play one, then listen for the note that sets it apart from major or minor.</p>`));
  const modes = [
    { root: "C", type: "ionian", name: "Ionian", char: "the major scale - bright, resolved" },
    { root: "D", type: "dorian", name: "Dorian", char: "minor with a raised 6th - cool, jazzy" },
    { root: "E", type: "phrygian", name: "Phrygian", char: "minor with a flat 2nd - dark, Spanish" },
    { root: "F", type: "lydian", name: "Lydian", char: "major with a sharp 4th - dreamy, floating" },
    { root: "G", type: "mixolydian", name: "Mixolydian", char: "major with a flat 7th - bluesy, folk" },
    { root: "A", type: "aeolian", name: "Aeolian", char: "the natural minor scale" },
    { root: "B", type: "locrian", name: "Locrian", char: "diminished - unstable, rarely a home key" },
  ];
  const card = C.el(`<div class="card"></div>`);
  const out = C.el(`<div class="staff-wrap" id="mode-staff">${N.staffHTML({ clef: "treble", notes: M.scale("C", "ionian") })}</div>`);
  const caption = C.el(`<p class="muted text-small" id="mode-caption" aria-live="polite">C Ionian - the major scale - bright, resolved</p>`);
  const list = C.el(`<div class="explainer-controls"></div>`);
  modes.forEach((m) => {
    const b = document.createElement("button");
    b.className = "audio-btn";
    b.type = "button";
    b.textContent = `${m.root} ${m.name}`;
    b.addEventListener("click", () => {
      [...list.children].forEach((c) => c.classList.remove("sel"));
      b.classList.add("sel");
      out.innerHTML = N.staffHTML({ clef: "treble", notes: M.scale(m.root, m.type) });
      caption.innerHTML = `<b>${m.root} ${m.name}</b> - ${m.char}`;
      A.sequence(M.scale(m.root, m.type));
    });
    list.appendChild(b);
  });
  card.appendChild(list);
  card.appendChild(out);
  card.appendChild(caption);
  host.appendChild(card);

  // --- Modes comparison grid (all from C for easy comparison) ---
  const gridCard = C.el(`<div class="card"></div>`);
  gridCard.appendChild(C.el(`<h2 class="card-title">All seven modes from C</h2>`));
  gridCard.appendChild(C.el(`<p class="muted text-small">A mode is a pattern, so it can start on any note. Ionian (C major) is the reference. <span class="sg-char">characteristic</span> marks the one note that defines each mode's sound. <span class="sg-alt">altered</span> shows other differences from C major.</p>`));
  // Each mode's notes from C, and which degree is the characteristic note
  const modeGrid = [
    { name: "Ionian",     notes: ["C","D","E","F","G","A","B"],     altered: [],      char: null },
    { name: "Dorian",     notes: ["C","D","E♭","F","G","A","B♭"],   altered: [2, 6],  char: 5 },
    { name: "Phrygian",   notes: ["C","D♭","E♭","F","G","A♭","B♭"], altered: [1,2,5,6], char: 1 },
    { name: "Lydian",     notes: ["C","D","E","F♯","G","A","B"],    altered: [3],     char: 3 },
    { name: "Mixolydian", notes: ["C","D","E","F","G","A","B♭"],    altered: [6],     char: 6 },
    { name: "Aeolian",    notes: ["C","D","E♭","F","G","A♭","B♭"],  altered: [2,5,6], char: 2 },
    { name: "Locrian",    notes: ["C","D♭","E♭","F","G♭","A♭","B♭"], altered: [1,2,4,5,6], char: 4 },
  ];
  const HEADS = ["1","2","3","4","5","6","7"];
  let tHTML = `<div class="ref-table-wrap"><table class="scale-grid">
        <thead><tr><th>Mode</th>${HEADS.map((h) => `<th>${h}</th>`).join("")}</tr></thead>
        <tbody>`;
  modeGrid.forEach(({ name, notes, altered, char }) => {
    tHTML += `<tr><td>${name}</td>`;
    notes.forEach((note, i) => {
      const isChar = i === char;
      const isAltered = altered.includes(i) && !isChar;
      const cls = isChar ? "sg-char" : isAltered ? "sg-alt" : "";
      tHTML += `<td><span class="${cls}">${note}</span></td>`;
    });
    tHTML += `</tr>`;
  });
  tHTML += `</tbody></table></div>`;
  gridCard.appendChild(C.el(tHTML));
  host.appendChild(gridCard);
  host.appendChild(more(`
        <p><b>Same notes, different home.</b> The buttons at the top use only the white notes. What moves is the note that feels like home, and with it the pattern of tones and semitones. Major (Ionian) and natural minor (Aeolian) are two of the seven.</p>
        <p><b>The note to listen for.</b> Compare a mode with the major or minor scale it is closest to. Lydian is major with a sharp 4th, and Mixolydian is major with a flat 7th. Dorian is minor with a raised 6th, and Phrygian is minor with a flat 2nd.</p>`));
}

explainers.register("modes", build);

export default { build };
