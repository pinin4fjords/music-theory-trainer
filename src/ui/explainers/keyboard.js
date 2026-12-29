// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* ui/explainers/keyboard.js - Intervals: counting letters between two keys, then building the interval on the staff.
 *
 * Registers the "keyboard" page builder: build(host, env) appends the page to
 * `host`; env carries the shared components, music/notation/audio APIs and
 * page-building helpers (see ui/views/explainer.js).
 *
 * The registry is ui/explainers/registry.js; ui/views/explainer.js imports
 * this file so the registration runs.
 */
import music from "../../music.js";
import keyboardWidget from "../keyboard.js";
import pianoCapture from "../quiz/piano-capture.js";
import playableStaff from "../playable-staff.js";
import explainers from "./registry.js";

const MIDDLE_C = 60;
const FARTHEST = 24;

function build(host, env) {
  const { C, M, N, A, followPiano, TREBLE_RANGE, byPitch, playBtn, controls, lessonCard, SE, navigate, offersPlay } = env;
  A.preload();
  host.appendChild(lessonCard(`<p>Name an interval by counting letters, with the lower note as 1. C to G is a <b>5th</b>: C, D, E, F, G. Tap two keys to count between them.</p>`));

  const midiLabel = music.midiToName;

  const card = C.el(`<div class="card"></div>`);
  card.appendChild(C.el(`<h2 class="card-title">Pick two notes</h2>`));

  let fromMidi = null, toMidi = null;
  const keys = card.appendChild(C.el(`<div></div>`));
  let keyboard, reach;
  showKeys([60, 84]);

  // A connected piano has more keys than fit on the screen.
  function showKeys(midis) {
    if (reach && midis.every((midi) => midi >= reach.from && midi <= reach.to)) return;
    reach = pianoCapture.keyboardRange(midis);
    keyboard = keyboardWidget.create({ ...reach, label: "Keyboard for exploring intervals", sound: true, onPress: pickMidi });
    keys.replaceChildren(keyboard.el);
    if (fromMidi !== null) keyboard.centreOn(Math.min(...midis), Math.max(...midis));
  }

  const display = C.el(`<div class="iv-display muted" aria-live="polite">Tap a key to choose a starting note.</div>`);
  card.appendChild(display);

  const count = card.appendChild(C.el(`<div></div>`));
  const btns = C.el(`<div class="explainer-controls"></div>`);
  card.appendChild(btns);

  function pickMidi(midi) {
    if (fromMidi === null || toMidi !== null) {
      fromMidi = midi; toMidi = null;
    } else if (midi !== fromMidi) {
      toMidi = midi;
    }
    refresh();
  }

  function refresh() {
    const tooFar = toMidi !== null && Math.abs(toMidi - fromMidi) > FARTHEST;
    if (tooFar) toMidi = null;
    if (fromMidi !== null) showKeys(toMidi === null ? [fromMidi] : [fromMidi, toMidi]);
    keyboard.highlight([fromMidi, toMidi]);
    keyboard.span(fromMidi, toMidi);

    keyboard.mark([]);
    C.clear(count);
    C.clear(btns);
    if (fromMidi === null) {
      display.innerHTML = `<span>Tap a key to choose a starting note.</span>`;
      return;
    }
    const fromLabel = midiLabel(fromMidi);
    if (toMidi === null) {
      display.innerHTML = tooFar ? "Those are more than two octaves apart. Choose a nearer note." : "Now tap a second note, above or below.";
      btns.appendChild(playBtn(fromLabel, () => A.note(fromMidi, 1.0)));
      const clearBtn = C.button("Clear", () => { fromMidi = null; toMidi = null; refresh(); }, { className: "btn ghost" });
      btns.appendChild(clearBtn);
      return;
    }
    const loMidi = Math.min(fromMidi, toMidi), hiMidi = Math.max(fromMidi, toMidi);
    const [low, high] = M.spellTogether([loMidi, hiMidi]);
    const letters = M.numbered(M.lettersUpTo(low, high));
    keyboard.mark(letters.map((n) => [M.spelledToMidi(n), n.text]));
    display.innerHTML = `<b>${M.interval(low, high).name}</b>, ${M.spelledNoteName(low)} to ${M.spelledNoteName(high)}. That is ${letters.length} letters and ${M.semitoneCount(hiMidi - loMidi)}.`;
    const staff = count.appendChild(playableStaff.node({ C, audio: A }, N.staffHTML({ clef: loMidi + hiMidi < 2 * MIDDLE_C ? "bass" : "treble", notes: letters }), {
      label: "Count up", follow: playableStaff.evenly(letters),
    }));
    btns.appendChild(playBtn("Together", () => playableStaff.play(A, staff, playableStaff.ends(letters.length, playableStaff.together([low, high])))));
    btns.appendChild(playBtn("In turn", () => playableStaff.play(A, staff, playableStaff.ends(letters.length, playableStaff.evenly([low, high], 0.7)))));
    const clearBtn = C.button("Clear", () => { fromMidi = null; toMidi = null; refresh(); }, { className: "btn ghost" });
    btns.appendChild(clearBtn);
  }

  host.appendChild(card);
  followPiano(card, "Or play two notes on your piano, together or one after the other.", function (struck) {
    if (buildCard.contains(document.activeElement)) return;
    if (struck.length === 1) pickMidi(struck[0]);
    else {
      fromMidi = Math.min(...struck);
      toMidi = Math.max(...struck);
      refresh();
    }
  });

  // Build the interval on a staff (the notation counterpart of the keyboard).
  const buildCard = C.el(`<div class="card"></div>`);
  buildCard.appendChild(C.el(`<h2 class="card-title">Now build it on the staff</h2>`));
  buildCard.appendChild(C.el(`<p class="muted text-small">C to E is 3 letters, so a 3rd, and 4 semitones make it <b>major</b>. Flatten the E: it is still a 3rd, but 3 semitones make it <b>minor</b>. Letters give the number, and semitones the exact size.</p>`));
  const ivCaption = C.el(`<div class="iv-display muted" aria-live="polite"></div>`);
  const ivEditor = SE.create({
    foldHelp: true,
    clef: "treble",
    columns: [[M.spelled("C", 0, 4)], [M.spelled("E", 0, 4)]],
    editableCols: [0, 1],
    range: TREBLE_RANGE,
    spell: M.spellTogether,
    label: "Two notes to build an interval on a treble staff",
    onChange: describeInterval,
  });
  function describeInterval() {
    const [lo, hi] = byPitch(ivEditor.getNotes());
    const iv = M.interval(lo, hi);
    const count = iv.quality ? ` (${M.semitoneCount(iv.semitones)})` : "";
    ivCaption.innerHTML = `<b>${M.spelledName(lo)}</b> up to <b>${M.spelledName(hi)}</b>: <b>${iv.name}</b>${count}.`;
  }
  buildCard.appendChild(ivEditor.el);
  const ivRow = controls();
  ivRow.appendChild(playBtn("Play together", () => playableStaff.play(A, ivEditor.el, { ...playableStaff.together(ivEditor.getNotes()), starts: [0, 0] })));
  ivRow.appendChild(playBtn("Play in turn", () => playableStaff.play(A, ivEditor.el, playableStaff.evenly(ivEditor.getNotes()))));
  buildCard.appendChild(ivRow);
  buildCard.appendChild(ivCaption);
  followPiano(buildCard, "Select a note on this staff first, and what you play goes here instead.", function (struck) {
    if (buildCard.contains(document.activeElement)) ivEditor.play(struck);
  }, { hint: "Tap a key to place the selected note on the staff.", play: (midi) => ivEditor.play([midi]) });
  describeInterval();
  host.appendChild(buildCard);

  if (offersPlay) {
    const game = host.appendChild(C.el(`<div class="card"><h2 class="card-title">Now find some yourself</h2><p class="muted">The Playground names an interval, and you find it on the keys.</p></div>`));
    game.appendChild(C.button("Play Find the interval", () => navigate("play", "find-interval")));
  }
}

explainers.register("keyboard", build);

export default { build };
