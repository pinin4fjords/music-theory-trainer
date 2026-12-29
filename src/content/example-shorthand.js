// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* content/example-shorthand.js - a short way to write the notated examples in
 * lessons: notes as text, staves and scales built from them, and example(),
 * which times a stave's sound.
 *
 * Default export: the helpers.
 */
import M from "../music.js";
import N from "../notation.js";
import staffSound from "../staff-sound.js";
import helpers from "./helpers.js";
import buildTasks from "./build-tasks.js";

const { paceFor } = buildTasks;
const { centreOn } = helpers;

// "C4 F#4:h. C4+E4+G4 -:q Eb5:8~" - pitch, then ":" and a duration with its
// dots; "+" stacks a chord, "-" is a rest. A final "~" ties to the
// next column and "*" marks one with an asterisk.
function line(text) {
  return text.trim().split(/\s+/).map((token) => {
    const [, pitches, duration, dots, flag] = /^([^:~*]+)(?::(\w+)(\.*))?([~*])?$/.exec(token);
    const rhythm = Object.assign({}, duration && { duration }, dots && { dots: dots.length }, flag && { [flag === "~" ? "tieToNext" : "mark"]: true });
    if (pitches === "-") return Object.assign({ rest: true }, rhythm);
    const chord = pitches.split("+").map((p) => {
      const [, name, octave] = /^(.+?)(\d)$/.exec(p);
      return M.parseSpelled(name, Number(octave));
    });
    Object.assign(chord[0], rhythm);
    return chord.length > 1 ? chord : chord[0];
  });
}

// Prints `texts` above the columns, one each; a null leaves its column bare.
function above(notes, texts) {
  return notes.map((column, i) => {
    if (texts[i] == null) return column;
    const [head, ...others] = [].concat(column);
    const labelled = Object.assign({}, head, { text: String(texts[i]) });
    return others.length ? [labelled, ...others] : labelled;
  });
}

const letters = (notes) => notes.map((n) => M.spelledName(n));
const treble = (notes, extra) => Object.assign({ clef: "treble", notes }, extra);
const bass = (notes, extra) => Object.assign({ clef: "bass", notes }, extra);
const inKey = (key, mode, extra) => Object.assign({ keySignature: M.keySignature(key, mode) }, extra);

const grand = (upper, lower) => ({ brace: true, staves: [upper, lower] });
// Notes and chords on a piano's two staves, from middle C up on the upper one, or on one stave if they all fit.
const MIDDLE_C = 60;
const acrossStaves = (columns) => {
  const isUpper = (n) => M.spelledToMidi(n) >= MIDDLE_C;
  const heads = columns.flat();
  if (heads.every(isUpper)) return treble(columns);
  if (!heads.some(isUpper)) return bass(columns);
  const on = (wanted) => columns.map((column) => {
    const [first, ...others] = [].concat(column).filter((n) => isUpper(n) === wanted);
    const { duration } = [].concat(column)[0];
    const timed = { ...(first || { rest: true }), ...(duration && { duration }) };
    return others.length ? [timed, ...others] : timed;
  });
  return grand(treble(on(true)), bass(on(false)));
};
// A major key's signature on a stave for each of `clefs`.
const signature = (key, clefs) => ({ staves: clefs.map((clef) => ({ clef, notes: [], ...inKey(key, "major") })) });
const keyScale = (key, type, texts, clef) => {
  const notes = M.scale(key, type);
  return { clef, notes: above(clef === "treble" ? notes : centreOn(notes, clef), texts), ...inKey(key, type === "major" ? "major" : "minor") };
};

// Prints every note's letter above it, and describes the spec without the repeats.
function lettered(spec) {
  const withLetters = (stave) => Object.assign({}, stave, { notes: above(stave.notes, letters(stave.notes)) });
  const shown = spec.staves ? Object.assign({}, spec, { staves: spec.staves.map(withLetters) }) : withLetters(spec);
  return Object.assign(shown, { label: N.describe(spec) });
}
const named = (clef, notes, extra) => lettered(Object.assign({ clef, notes }, extra));

const DEGREES = [1, 2, 3, 4, 5, 6, 7, 8];

// A key's scale on both staves, so that its signature is seen in each clef. It
// sounds as one line.
function scaleInBothClefs(caption, key, type) {
  const [upper, lower] = ["treble", "bass"].map((clef) => keyScale(key, type, DEGREES, clef));
  return example(caption, grand(upper, lower), staffSound.soundOf(upper));
}

function example(caption, spec, sound = staffSound.soundOf(spec)) {
  if (!sound) return { caption, spec, sound };
  const total = Math.max(...sound.map((e) => e.at + e.beats));
  return { caption, spec, sound, beatSec: paceFor(total, Math.min(...sound.map((e) => e.beats))) };
}

const upOctaves = (note, by) => {
  if (typeof note === "number") return note + 12 * by;
  return Object.assign({}, note, note.letter && { octave: note.octave + by });
};

/**
 * `shown`, an example, written in `clef`: moved by whole octaves to where it sits
 * nearest the middle of the stave. Null for a grand stave, or a caption that is
 * about the clef or the lines and spaces it gives.
 */
function inClef(shown, clef) {
  const { caption, spec, sound } = shown;
  if (spec.staves || spec.voices || /clef|line|space|staff|stave/i.test(caption)) return null;
  const heads = (spec.notes || []).flat().filter((n) => n.letter && !n.rest);
  const furthest = (by) => Math.max(0, ...heads.map((n) => Math.abs(M.diatonic(upOctaves(n, by)) - N.middleLine(clef))));
  const by = [0, -1, 1, -2, 2].reduce((best, k) => (furthest(k) < furthest(best) ? k : best));
  const eachNote = (f) => (spec.notes || []).map((column) => (Array.isArray(column) ? column.map(f) : f(column)));
  const moved = Object.assign({}, spec, { clef, notes: eachNote((n) => upOctaves(n, by)) });
  // A label leaves out the letters printed over the notes.
  if (spec.label) moved.label = N.describe(Object.assign({}, moved, { notes: eachNote((n) => Object.assign(upOctaves(n, by), { text: undefined })) }));
  return Object.assign({}, shown, {
    spec: moved, sound: sound && sound.map((e) => Object.assign({}, e, { notes: e.notes.map((n) => upOctaves(n, by)) })),
  });
}

const api = { line, above, treble, bass, inKey, grand, acrossStaves, signature, keyScale, scaleInBothClefs, lettered, named, DEGREES, example, inClef };

export default api;
