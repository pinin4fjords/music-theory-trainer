// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* ui/playground/chords-in-key.js - "Chords in a key": pick or play a chord and see
 * what the key calls it, change the ending of a phrase, then tell the endings
 * apart by ear.
 *
 * Default export: the module's API object.
 */
import M from "../../music.js";
import rngApi from "../../core/rng.js";
import staffSound from "../../staff-sound.js";
import chordsInKey from "../../content/chords-in-key.js";
import fourParts from "../../content/four-parts.js";
import helpers from "../../content/helpers.js";
import playableStaff from "../playable-staff.js";
import keyboardWidget from "../keyboard.js";
import pianoCapture from "../quiz/piano-capture.js";

const { andList, placeFrom, aOrAn } = helpers;
const { figureFor, figureText } = chordsInKey;
const { chordOf, setChords, onTwoStaves } = fourParts;

const KEYS = [
  ...["C", "G", "D", "A", "E", "B", "F", "Bb", "Eb", "Ab", "Db"].map((key) => ({ key, mode: "major" })),
  ...["A", "E", "B", "F#", "C#", "D", "G", "C", "F"].map((key) => ({ key, mode: "minor" })),
];
const POSITIONS = ["Root position", "First inversion", "Second inversion", "Third inversion"];
const ATTEMPTS = 200;
const FLOOR = M.spelled("C", 0, 4);
const LOWEST = M.spelledToMidi(FLOOR);

// Every phrase opens the same way, so only its last two chords tell the endings apart.
const OPENING = [1, 4];
const ENDINGS = [
  { name: "perfect", last: [5, 1], label: "Finish", says: "The dominant goes home to the tonic. It sounds finished." },
  { name: "plagal", last: [4, 1], label: "Finish gently", says: "The subdominant goes to the tonic. It sounds finished, but softer, with no leading note to pull it home." },
  { name: "imperfect", last: [4, 5], label: "Pause", says: "The phrase stops on the dominant. It sounds as if more must follow." },
  { name: "interrupted", last: [5, 6], label: "Surprise", says: "The dominant leads you to expect the tonic, but the submediant comes instead." },
];

// The key and chord chosen, and the place reached by ear, kept while the app is open.
const at = { home: KEYS[0], chord: 0, inversion: 0, ending: ENDINGS[0], seed: null, round: 0, solved: false };

const pcs = (midis) => [...new Set(midis.map(M.pcOf))].sort((a, b) => a - b).join();
const keyText = ({ key, mode }) => `${M.prettyAccidentals(key)} ${mode}`;

/** The chords to pick from: the key's usual triads, then ii7 and V7. `notes` is in root position. */
function chordsOf({ key, mode }) {
  const triads = chordsInKey.triadsIn(key, mode).filter((t) => t.usual)
    .map(({ degree, roman, notes }) => ({ degree, roman, notes, quality: `${M.triadQuality(notes)} triad` }));
  const sevenths = [
    { degree: 2, roman: mode === "minor" ? "iiø7" : "ii7", quality: "supertonic 7th" },
    { degree: 5, roman: "V7", quality: "dominant 7th" },
  ].map((c) => ({ ...c, notes: M.seventh(key, mode, c.degree) }));
  return [...triads, ...sevenths];
}

/** Which chord of the key some keys make, in any order: { chord, inversion }, or null. */
function chordPlayed(home, midis) {
  if (!midis.length) return null;
  const chord = chordsOf(home).findIndex(({ notes }) => pcs(notes.map((n) => M.spelledToMidi(n))) === pcs(midis));
  if (chord < 0) return null;
  const bass = M.pcOf(Math.min(...midis));
  return { chord, inversion: chordsOf(home)[chord].notes.findIndex((n) => M.pcOf(M.spelledToMidi(n)) === bass) };
}

/** A chord's notes from the bass up, on the treble staff. */
const voiced = ({ notes }, inversion) => placeFrom(M.invert(notes, inversion), FLOOR);

/** What the key calls a chord. */
function chordText(home, { degree, roman, quality, notes }, inversion) {
  const sounding = voiced({ notes }, inversion);
  const subtonic = degree === 7 && roman === "VII";
  const figures = figureText(figureFor(sounding, inversion, M.keySignature(home.key, home.mode)));
  const [root, bass] = [notes[0], sounding[0]].map((n) => M.spelledName(n));
  return `<b>${roman}${M.POSITION_LETTER[inversion]}</b> in ${keyText(home)}: ${andList(sounding.map((n) => M.spelledName(n)))}. `
    + `${M.capitalise(aOrAn(quality))} ${quality} on ${root}, the ${subtonic ? "subtonic" : M.degreeName(degree)}. `
    + `${POSITIONS[inversion]}, with ${inversion ? `the ${chordsInKey.CHORD_MEMBER[inversion]}, ${bass},` : bass} in the bass. `
    + (figures ? `Figured bass: ${figures}.` : "Figured bass: 5/3, usually left out.");
}

/**
 * A phrase of four chords as a grand staff: { spec, numerals }. Phrases of one `variant`
 * in a key open with the same notes, whichever ending they have.
 * @param {any} home
 * @param {any} ending
 * @param {string|number} [variant]
 */
function phrase(home, ending, variant = 0) {
  const chordsFor = (degrees) => degrees.map((degree) => chordOf(home.key, home.mode, degree));
  // Not every setting of the opening can go on to every ending.
  for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
    const rng = rngApi.create(`${variant}:${attempt}`);
    const opening = setChords(rng, chordsFor(OPENING));
    try {
      const sets = ENDINGS.map(({ last }) => setChords(rng, chordsFor([...OPENING, ...last]), { opening }));
      return {
        spec: onTwoStaves(home, sets[ENDINGS.indexOf(ending)], ["h", "h", "h", "h"], { barlines: [1], endBar: "final" }),
        numerals: chordsFor([...OPENING, ...ending.last]).map((c) => c.roman),
      };
    } catch { /* try another opening */ }
  }
  throw new Error(`No opening for ${keyText(home)}`);
}

/** A phrase's staves with its chords named under them, and its cadence over the last two. */
function named({ staves, ...system }, numerals, { name }) {
  const [upper, lower] = staves;
  return { ...system, staves: [{ ...upper, brackets: [[2, 3, `${name} cadence`]] }, { ...lower, figures: numerals.map((roman) => [roman]) }] };
}

const endingAt = (seed, round) => rngApi.create(`${seed}:${round}`).pick(ENDINGS);

function render(view, ctx) {
  const { C, audio, notation: N } = ctx;
  if (at.seed === null) at.seed = ctx.rng.create(ctx.seed).seed;
  const hear = (spec, host) => playableStaff.play(audio, host, { sound: staffSound.soundOf(spec), beatSec: 0.5, starts: staffSound.startsOf(spec) });
  const card = (title) => view.appendChild(C.el(`<div class="card"><h2 class="card-title">${title}</h2></div>`));
  const controls = (...nodes) => { const row = C.el(`<div class="explainer-controls"></div>`); row.append(...nodes); return row; };

  view.appendChild(C.el(`<p class="muted">Pick a chord, or play one. Then hear how the last two chords change the end of a phrase.</p>`));

  const naming = card("Name a chord");
  naming.appendChild(C.selectField("ck-key", "Key", KEYS.map((home, i) => [String(i), keyText(home)]), String(KEYS.indexOf(at.home)), (i) => {
    audio.cancel();
    at.home = KEYS[Number(i)];
    at.chord = at.inversion = 0;
    pickers();
    showChord();
    showEnding();
    ask();
  }));
  const chordHost = naming.appendChild(C.el("<div></div>"));
  const positionRow = C.choiceRow(POSITIONS, "Position", (i) => { if (i < size) { at.inversion = i; sound(); } });
  const positions = positionRow.el.querySelectorAll("button");
  naming.appendChild(positionRow.el);
  const chordStaff = naming.appendChild(C.el(`<div class="staff-wrap"></div>`));
  const chordSays = naming.appendChild(C.el(`<p class="iv-display" role="status"></p>`));
  const clear = C.button("Clear the keys", () => { if (down.length) { down = []; showKeys(); } }, { className: "ghost" });
  naming.appendChild(controls(C.playButton("Hear it", () => { if (down.length) soundChord(); }), clear));
  const keyboard = keyboardWidget.create({ label: "Keyboard", sound: true, onTap: toggle });
  naming.appendChild(keyboard.el);
  let down = [];
  let size = 0; // of the chord made, in notes
  let chordRow;

  const stopFollowing = pianoCapture.followPiano(ctx, C, {
    host: naming,
    text: "Or play a chord on your piano to name it.",
    play: (_struck, held) => { down = [...new Set(held)].sort((a, b) => a - b); showKeys(); },
    floating: { hint: "Tap keys to build a chord.", play: toggle },
  });

  function pickers() {
    chordRow = C.choiceRow(chordsOf(at.home).map(({ roman }) => roman), "Chord", (i) => {
      at.chord = i;
      at.inversion = 0;
      sound();
    });
    chordHost.replaceChildren(chordRow.el);
  }
  function sound() { showChord(); soundChord(); }
  function soundChord() { playableStaff.play(audio, chordStaff, playableStaff.together(written())); }

  // The chosen chord on the staff and keys.
  function showChord() {
    down = voiced(chordsOf(at.home)[at.chord], at.inversion).map((n) => M.spelledToMidi(n));
    showKeys();
    keyboard.centreOn(down[0], down[down.length - 1]);
  }

  function toggle(midi) {
    down = down.includes(midi) ? down.filter((m) => m !== midi) : [...down, midi].sort((a, b) => a - b);
    showKeys();
  }

  // The keys down as notes, spelled as the key's chord if they make one.
  function written() {
    const made = chordPlayed(at.home, down);
    if (!made) return M.spellTogether(down);
    const { notes } = chordsOf(at.home)[made.chord];
    return down.map((midi) => {
      const { letter, accidental } = notes.find((n) => M.pcOf(M.spelledToMidi(n)) === M.pcOf(midi));
      return M.spelled(letter, accidental, Math.floor((midi - accidental) / 12) - 1);
    });
  }

  function showKeys() {
    const made = chordPlayed(at.home, down);
    const chord = made && chordsOf(at.home)[made.chord];
    if (made) Object.assign(at, made);
    const sig = M.keySignature(at.home.key, at.home.mode);
    const notes = written();
    chordStaff.innerHTML = N.staffHTML({ clef: down.length && down[0] < LOWEST - 5 ? "bass" : "treble", keySignature: sig,
      notes: notes.length ? [notes] : [], ...(chord && { figures: [figureFor(voiced(chord, made.inversion), made.inversion, sig)] }) });
    keyboard.highlight(down);
    C.setUsable(clear, down.length > 0);
    chordRow.press(made ? made.chord : -1);
    size = made ? chord.notes.length : 0;
    positionRow.press(made ? made.inversion : -1);
    positions.forEach((b, i) => C.setUsable(b, i < size));
    chordSays.innerHTML = made ? chordText(at.home, chord, made.inversion)
      : !down.length ? "Tap some keys to build a chord."
        : `${andList(notes.map((n) => M.spelledName(n)))}: not one of the chords above. Add or take away a note.`;
  }

  const endings = card("Change the ending");
  endings.appendChild(C.el(`<p class="muted text-small">The first two chords stay the same.</p>`));
  const endingRow = C.choiceRow(ENDINGS.map((e) => e.label), "Ending", (i) => { at.ending = ENDINGS[i]; showEnding(); hearEnding(); });
  const hearEnding = () => hear(phrase(at.home, at.ending).spec, endingStaff);
  const endingStaff = C.el(`<div class="staff-wrap"></div>`);
  const endingSays = C.el(`<p class="iv-display" aria-live="polite"></p>`);
  endings.append(endingRow.el, endingStaff, endingSays, controls(C.playButton("Hear it", hearEnding)));

  const describe = ({ name, last, says }, numerals) =>
    `${M.capitalise(aOrAn(name))} <b>${name} cadence</b>: ${numerals.slice(-last.length).join(" - ")}. ${says}`;
  function showEnding() {
    const { spec, numerals } = phrase(at.home, at.ending);
    endingRow.press(ENDINGS.indexOf(at.ending));
    endingStaff.innerHTML = N.staffHTML(named(spec, numerals, at.ending));
    endingSays.innerHTML = describe(at.ending, numerals);
  }

  const byEar = card("Which ending was it?");
  const guessSays = C.el(`<p class="iv-display" role="status"></p>`);
  const guesses = C.choiceRow(ENDINGS.map((e) => e.name), "Your answer", guess);
  const guessStaff = C.el(`<div class="staff-wrap" hidden></div>`);
  const next = C.button("Next", () => { ask(); play(); C.focus(guesses.el.querySelector("button")); });
  const heard = () => phrase(at.home, endingAt(at.seed, at.round), `${at.seed}:${at.round}`);
  const play = () => hear(heard().spec, guessStaff);
  byEar.append(controls(C.playButton("Play the phrase", play)), guesses.el, guessSays, guessStaff, controls(next));

  function ask() {
    if (at.solved) at.round++;
    at.solved = false;
    guesses.press(-1);
    guessSays.textContent = "Play the phrase, then choose its cadence.";
    guessStaff.hidden = next.hidden = true;
  }
  function guess(i) {
    if (at.solved) return;
    const right = endingAt(at.seed, at.round);
    guesses.press(i);
    if (ENDINGS[i] !== right) {
      guessSays.innerHTML = `Not that one. ${M.capitalise(aOrAn(ENDINGS[i].name))} ${ENDINGS[i].name} cadence would ${WOULD[ENDINGS[i].name]}. Listen again.`;
      return;
    }
    at.solved = true;
    const { spec, numerals } = heard();
    guessSays.innerHTML = `Yes. ${describe(right, numerals)}`;
    guessStaff.innerHTML = N.staffHTML(named(spec, numerals, right));
    guessStaff.hidden = next.hidden = false;
  }

  pickers();
  chordRow.press(at.chord);
  showChord();
  showEnding();
  ask();
  return stopFollowing;
}

const WOULD = {
  perfect: "sound finished, with the bass leaping from the dominant to the tonic",
  plagal: "sound finished, but with no leading note rising to the tonic",
  imperfect: "sound unfinished",
  interrupted: "turn away from the tonic at the last moment",
};

const api = { KEYS, ENDINGS, chordsOf, chordPlayed, chordText, phrase, endingAt, render };

export default api;
