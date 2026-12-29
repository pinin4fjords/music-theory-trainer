// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* staff-check.js - grades an answer built in the staff editor.
 *
 * check(spec, model) takes a build task's `check` spec and the editor's
 * getModel() and returns { correct, marks, message, hint, hintMarks }: `marks.columns[i]`,
 * `marks.notes[i]`, `marks.wholes[i]`, `marks.boundaries[i]` and `marks.signs[i]` say
 * what is wrong at that event, note (counted through every chord), chord or group
 * as a whole, gap or key-signature sign, for the editor's setMarks(). `hint` and
 * `hintMarks` are their answer-free counterparts, for a learner trying again.
 *
 * Rhythm checks ("barlines", "bar-total", "gap", "whole-bar-rest", "beams",
 * "tuplets") live in rhythm-model.js. The pitch checks here:
 *   "notes"      { target }        each event's note, in order, exactly
 *   "chord"      { target, anyOrder } one chord: the target's notes from the
 *                                   bottom up, in any octave, or with `anyOrder`
 *                                   whichever is at the bottom
 *   "enharmonic" { given }         one note at the same pitch as `given`,
 *                                   spelt with another letter
 *   "signature"  { target, label, pattern } a key signature's signs, in order, each on
 *                                   its standard line or space
 *   "chromatic"  { tonic, descending } a chromatic scale over an octave in
 *                                   any spelling that keeps the rules: every
 *                                   step a semitone, one or two notes on each
 *                                   line and space in turn, and the same
 *                                   spelling at each end
 *   "parts"      chords in four parts, marked by part-check.js
 *   "harmony"    chords chosen for a melody, marked by harmony-check.js
 *   "melody"     a melody composed from an opening, read by melody-check.js
 *   "lines"      one or more lines written over a given harmony, read by score-check.js
 *
 * whyWrong(pairs, right) says what is wrong with some of the learner's notes, given
 * as [note, the note wanted there or null, its index], naming only notes they wrote.
 * One spelled like any of `right`, the notes that are not wrong, is told apart by place.
 *
 * A task without a `check` spec is graded by comparing its notes with a target. In both of
 * these, opts.ignoreOctave accepts any octave, and opts.ordered wants the notes in order:
 *   grade(notes, target, opts) -> boolean
 *   slotValidity(notes, target, opts) -> ("ok"|"error")[], one for each of `notes`
 *
 * Default export: the module's API object.
 */
import M from "./music.js";
import RM from "./rhythm-model.js";
import partCheck from "./part-check.js";
import harmonyCheck from "./harmony-check.js";
import melodyCheck from "./melody-check.js";
import scoreCheck from "./score-check.js";

const SIGN = M.ACCIDENTAL_WORD;
const ORDINAL = ["first", "second", "third", "fourth", "fifth", "sixth", "seventh"];
const name = M.spelledNoteName;

function marksOf() { return { columns: {}, notes: {}, wholes: {}, boundaries: {}, signs: {} }; }

const { result } = RM;

// A one-note answer is marked on its only column.
function singleMark(message, hint) {
  const marks = marksOf();
  if (message) marks.columns[0] = message;
  return result(marks, message, { hint });
}

function wrongNotes(count) { return `${count} note${count === 1 ? " is" : "s are"} not right yet.`; }

/** @type {[(n: any, want: any) => boolean, string, string][]} */
const SLIPS = [
  [(n, want) => !want || n.letter !== want.letter, "is not the letter you need", "are not the letters you need"],
  [(n, want) => n.accidental !== want.accidental, "has the right letter, so check its sharp or flat", "have the right letters, so check their sharps or flats"],
  [() => true, "is the right note in the wrong octave", "are the right notes in the wrong octave"],
];
const MAX_NAMED = 3;

const place = (i) => (i === 0 ? "1st" : i === 7 ? "8th" : M.ordinal(i + 1));

function whyWrong(pairs, right = []) {
  const groups = SLIPS.map(() => []);
  const known = right.map((n) => M.spelledName(n));
  pairs.forEach(([n, want, i]) => {
    const written = `<b>${M.spelledName(n)}</b>`;
    groups[SLIPS.findIndex(([is]) => is(n, want))].push(known.includes(M.spelledName(n)) ? `the ${place(i)} note, ${written},` : written);
  });
  return groups.map((names, i) => {
    const each = [...new Set(names)];
    if (!each.length) return "";
    const who = each.length > MAX_NAMED ? `${names.length} notes` : M.andList(each);
    return `${M.capitalise(who)} ${SLIPS[i][each.length > 1 ? 2 : 1]}.`;
  }).filter(Boolean).join(" ");
}

function checkNotes(model, spec) {
  const marks = marksOf();
  const notes = model.events.map((e) => e.notes[0]);
  notes.forEach((n, i) => {
    const want = spec.target[i];
    if (!want || !M.sameSpelling(n, want)) marks.columns[i] = want ? `should be ${name(want)}` : "not needed";
  });
  const wrong = Object.keys(marks.columns).map(Number);
  return result(marks, wrongNotes(wrong.length), { hint: whyWrong(wrong.map((i) => [notes[i], spec.target[i], i]), notes.filter((_, i) => !(i in marks.columns))) });
}

function checkChord(model, spec) {
  const want = spec.target.map(M.spelledName);
  const written = model.events[0].notes;
  const have = M.byPitch(written).map(M.spelledName);
  const needs = `The chord needs ${want.join(", ")}.`;
  const marks = marksOf();
  const whole = (message, hint) => { marks.wholes[0] = message; return result(marks, message, { hint }); };

  // Each stray stands in for one missing note of its letter; a second is one too many.
  const missing = spec.target.filter((t) => !have.includes(M.spelledName(t)));
  const pairs = [];
  const extra = [];
  written.forEach((n, i) => {
    if (want.includes(M.spelledName(n))) return;
    const at = missing.findIndex((t) => t.letter === n.letter);
    const [meant] = at < 0 ? [] : missing.splice(at, 1);
    const spare = !meant && spec.target.some((t) => t.letter === n.letter);
    if (spare) extra.push(n.letter); else pairs.push([n, meant]);
    marks.notes[i] = meant ? `should be ${M.spelledName(meant)}` : spare ? `one ${n.letter} too many` : "not in this chord";
  });
  const strayed = pairs.length + extra.length > 0;
  if (have.length !== want.length) return whole(needs, `The chord needs ${want.length} notes${strayed || have.length < want.length ? "" : ", each written once"}.`);
  if (strayed) return result(marks, needs, { hint: [whyWrong(pairs), ...[...new Set(extra)].map((letter) => `There is one <b>${letter}</b> too many.`)].filter(Boolean).join(" ") });
  if ([...have].sort().join() !== [...want].sort().join()) return whole(needs, "One note is there twice.");
  if (!spec.anyOrder && have.join() !== want.join()) {
    return whole(`The notes are right, but ${want[0]} belongs at the bottom, then ${want.slice(1).join(", then ")} above it.`,
      "The notes are right, but they are stacked in the wrong order.");
  }
  return result(marks, "");
}

function checkEnharmonic(model, spec) {
  const n = model.events[0].notes[0];
  const given = spec.given;
  let message = "";
  if (M.spelledToMidi(n) !== M.spelledToMidi(given)) message = `${name(n)} is not the same pitch as ${name(given)}.`;
  else if (n.letter === given.letter) message = "That is the same spelling: use another letter name.";
  return singleMark(message, message);
}

function checkSignature(model, spec) {
  const marks = marksOf();
  const have = model.signature || [];
  const want = spec.target;
  have.forEach((n, i) => {
    const w = want[i];
    if (!w) { marks.signs[i] = "not part of this key signature"; return; }
    if (n.accidental !== w.accidental) marks.signs[i] = `should be a ${SIGN[w.accidental]}`;
    else if (n.letter !== w.letter) marks.signs[i] = `the ${ORDINAL[i]} ${SIGN[w.accidental]} is ${M.spelledName(w)}`;
    else if (n.octave !== w.octave) marks.signs[i] = `${M.spelledName(w)} goes an octave ${n.octave > w.octave ? "lower" : "higher"} in this clef`;
  });
  const missing = want.length - have.length;
  const list = want.map((w) => M.spelledName(w)).join(", ");
  const answer = want.length ? `${spec.label} has ${want.length} ${SIGN[want[0].accidental]}${want.length === 1 ? "" : "s"}: ${list}.` : `${spec.label} has no sharps or flats.`;
  if (missing > 0) marks.signs[have.length] = `${missing} sign${missing === 1 ? " is" : "s are"} missing`;
  const hint = missing > 0 ? "There are too few signs." : missing < 0 ? "There are too many signs."
    : have.some((n, i) => n.accidental !== want[i].accidental) ? "Check whether this key takes sharps or flats."
      : ["The number of signs is right. Check their order, and the line or space each one sits on.", spec.pattern].filter(Boolean).join(" ");
  return result(marks, answer, { hint, missing: { signs: [have.length] } });
}

// Every way to place a chromatic scale's 13 notes on the 8 lines and spaces of
// an octave, one or two to each in turn, as steps from the first note's place.
const CHROMATIC_PLACINGS = (function placings(place, left) {
  if (place > 7) return left === 0 ? [[]] : [];
  return [1, 2].flatMap((n) => (n > left ? [] : placings(place + 1, left - n).map((rest) => [...Array(n).fill(place), ...rest])));
})(0, 13);

// Which notes to respell for the fewest changes that make the scale right,
// needing no double sharp or flat. A note at the wrong pitch counts as unplaced.
function misplaced(notes, pitches, dir) {
  const start = M.diatonic(notes[0]);
  let best = null;
  CHROMATIC_PLACINGS.forEach((steps) => {
    const places = steps.map((step) => start + dir * step);
    const moved = places.flatMap((place, i) => (M.spelledToMidi(notes[i]) === pitches[i] && M.diatonic(notes[i]) !== place ? [i] : []));
    const writable = moved.every((i) => Math.abs(pitches[i] - M.spelledToMidi(M.fromDiatonic(places[i]))) <= 1);
    if (writable && (!best || moved.length < best.length)) best = moved;
  });
  return best || [];
}

function checkChromatic(model, spec) {
  const marks = marksOf();
  const notes = model.events.map((e) => e.notes[0]);
  const dir = spec.descending ? -1 : 1;
  const midis = notes.map(M.spelledToMidi);
  const pitches = notes.map((_, i) => M.spelledToMidi(spec.tonic) + dir * i);
  // After a missed semitone the later notes are all a step out, so only the
  // note that breaks the run of semitones is marked.
  midis.forEach((midi, i) => {
    if (i > 0 && midi !== pitches[i] && midi - midis[i - 1] !== dir) marks.columns[i] = `should be a semitone ${dir > 0 ? "above" : "below"} the note before`;
  });
  const last = notes.length - 1;
  const end = Object.assign({}, spec.tonic, { octave: spec.tonic.octave + dir });
  misplaced(notes, pitches, dir).forEach((i) => {
    marks.columns[i] = i === last ? `should be spelled ${name(end)}, like the first note` : "right pitch, wrong line or space: spell it with another letter";
  });
  const many = Object.keys(marks.columns).length > 1;
  const message = `Look again at the marked note${many ? "s" : ""}. Every step must be a semitone, every line and space in turn needs one or two notes, and the scale must end on the same spelling it starts on.`;
  return result(marks, message, { hint: message });
}

const CHECKS = { chromatic: checkChromatic, notes: checkNotes, chord: checkChord, enharmonic: checkEnharmonic, signature: checkSignature, parts: (model, spec) => partCheck.check(spec, model),
  harmony: (model, spec) => harmonyCheck.check(spec, model), melody: (model, spec) => melodyCheck.check(spec, model), lines: (model, spec) => scoreCheck.check(spec, model) };

function check(spec, model) {
  if (CHECKS[spec.check]) return CHECKS[spec.check](model, spec);
  return RM.check(spec, model);
}

// --- Notes against a target ------------------------------------------------

const keyFor = (opts) => (n) => (opts && opts.ignoreOctave ? M.spelledName(n) : M.spelledNoteName(n));

// True when the built notes match the target. Order-insensitive by default (a
// triad is a set of pitches); pass opts.ordered for melodic answers where the
// sequence matters.
function grade(notes, target, opts) {
  if (!Array.isArray(notes) || notes.length !== target.length) return false;
  const key = keyFor(opts);
  if (opts && opts.ordered) return notes.every((n, i) => key(n) === key(target[i]));
  const a = notes.map(key).sort();
  const b = target.map(key).sort();
  return a.every((k, i) => k === b[i]);
}

// Per-note "ok"/"error" aligned to `notes`, for live feedback. With
// opts.ordered a note is ok when it matches the target at its position;
// otherwise when its key appears in the (multiset of) target keys, consuming
// each target slot once so duplicates aren't over-credited.
function slotValidity(notes, target, opts) {
  const key = keyFor(opts);
  if (opts && opts.ordered) return notes.map((n, i) => (target[i] && key(n) === key(target[i]) ? "ok" : "error"));
  const remaining = target.map(key);
  return notes.map((n) => {
    const k = key(n);
    const at = remaining.indexOf(k);
    if (at === -1) return "error";
    remaining.splice(at, 1);
    return "ok";
  });
}

const api = { check, whyWrong, grade, slotValidity };

export default api;
