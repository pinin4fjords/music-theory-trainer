// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* ui/explainers/four-clefs.js - The four clefs: why they exist, how the same note reads in each, and which instruments use them.
 *
 * Registers the "four-clefs" page builder: build(host, env) appends the page to
 * `host`; env carries the shared components, music/notation/audio APIs and
 * page-building helpers (see ui/views/explainer.js).
 *
 * The registry is ui/explainers/registry.js; ui/views/explainer.js imports
 * this file so the registration runs.
 */
import keyboardWidget from "../keyboard.js";
import explainers from "./registry.js";

const MIDDLE_C = 60;
const RANGE = { from: MIDDLE_C - 12, to: MIDDLE_C + 12 };
const CLEFS = [
  { clef: "treble", reads: "piano, right hand" },
  { clef: "bass", reads: "piano, left hand" },
  { clef: "alto", reads: "viola" },
  { clef: "tenor", reads: "high cello" },
];

function build(host, env) {
  const { C, M, N, A, followPiano, lessonCard, more } = env;
  A.preload();
  host.appendChild(lessonCard(`<p>A clef says which notes the lines stand for. Piano music uses two: treble, mostly for the right hand, and bass, mostly for the left. Tap a key to see where it is written in each clef.</p>`));

  const card = host.appendChild(C.el(`<div class="card"><h2 class="card-title">Same note, four clefs</h2></div>`));
  const keyboard = keyboardWidget.create({ ...RANGE, label: "Keyboard", sound: true, onPress: show });
  const name = C.el(`<p class="iv-display" aria-live="polite"></p>`);
  const staves = C.el(`<div class="four-clefs"></div>`);
  card.append(keyboard.el, name, staves);
  keyboard.mark([[MIDDLE_C, "C"]]);

  function show(midi) {
    const note = M.midiToSpelled(midi);
    keyboard.highlight([midi]);
    name.innerHTML = midi === MIDDLE_C ? "<b>Middle C</b>, marked on the keys" : `<b>${M.spelledName(note)}</b> ${midi < MIDDLE_C ? "below" : "above"} middle C`;
    staves.innerHTML = CLEFS.map(({ clef, reads }) => `<div class="clef-row"><div class="clef-row-label">${M.capitalise(clef)}<span>${reads}</span></div>
      <div class="staff-wrap">${N.staffHTML({ clef, notes: [note] })}</div></div>`).join("");
  }
  show(MIDDLE_C);
  requestAnimationFrame(() => { if (keyboard.el.isConnected) keyboard.centreOn(MIDDLE_C); });
  followPiano(card, "Or play a note within an octave of middle C on your piano.", (struck) => inReach(struck[struck.length - 1]), { hint: "Tap a key to see it in each clef.", play: inReach });
  function inReach(midi) { if (midi >= RANGE.from && midi <= RANGE.to) show(midi); }

  // Where the shapes came from: each clef is a stylised letter sitting on
  // the line of the note it names.
  const originCard = C.el(`<div class="card"></div>`);
  originCard.appendChild(C.el(`<h2 class="card-title">The shapes are stylised letters</h2>`));
  originCard.appendChild(C.el(`<p class="muted text-small">Medieval scribes fixed pitch by writing a plain letter on one staff line. Over centuries those letters hardened into today's clef symbols - and each one still names a note by sitting on its line. The note shown in each staff below is exactly the letter the clef came from.</p>`));
  const origins = [
    { letter: "G", clef: "treble", note: M.spelled("G", 0, 4), cap: "Treble clef: an ornate <b>G</b>, its curl circling the <b>G</b> line" },
    { letter: "F", clef: "bass", note: M.spelled("F", 0, 3), cap: "Bass clef: an <b>F</b>, its two dots straddling the <b>F</b> line" },
    { letter: "C", clef: "alto", note: M.spelled("C", 0, 4), cap: "C clef: a <b>C</b> centred on <b>middle C</b> (here the alto line)" },
  ];
  const originGrid = C.el(`<div class="clef-origins"></div>`);
  origins.forEach((o) => {
    const row = C.el(`<div class="clef-origin-row"></div>`);
    row.appendChild(C.el(`<div class="clef-origin-letter" aria-hidden="true">${o.letter}</div>`));
    row.appendChild(C.el(`<div class="clef-origin-arrow" aria-hidden="true">→</div>`));
    row.appendChild(C.el(`<div class="staff-wrap clef-origin-staff">${N.staffHTML({ clef: o.clef, notes: [o.note] })}</div>`));
    row.appendChild(C.el(`<div class="clef-origin-cap">${o.cap}</div>`));
    originGrid.appendChild(row);
  });
  originCard.appendChild(originGrid);
  host.appendChild(originCard);

  host.appendChild(more(`
        <p><b>Find middle C first.</b> A clef fixes one line of the staff to a known note. Middle C sits on a ledger line below the treble staff and above the bass staff, on the middle line in the alto clef, and on the 4th line in the tenor clef. From there, count up or down by letter.</p>
        <p><b>Who reads which clef?</b> Treble: violin, flute, right-hand piano, soprano and alto voices. Modern choral tenor also reads treble clef, sounding an octave lower. Bass: cello, bassoon, trombone, tuba, left-hand piano, bass voice. Alto: viola. Tenor: the upper range of cello, bassoon and trombone.</p>`));
}

explainers.register("four-clefs", build);

export default { build };
