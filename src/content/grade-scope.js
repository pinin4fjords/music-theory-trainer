// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* content/grade-scope.js - what a grade covers, from the syllabus manifest, and draws from it.
 *
 * Notes a grade reads in each clef, its keys, chords and other listed facts. Draws are
 * weighted toward what the grade adds (helpers.js pickAdded).
 */
import M from "../music.js";
import N from "../notation.js";
import curriculum from "../core/curriculum-manifest.js";
import helpers from "./helpers.js";

const { pick, pickAdded, orderAdded, byOctaves, centreOn, keyName } = helpers;
const SCOPE = curriculum.WRITTEN_SCOPE;

// The notes on the lines and spaces a grade reads in each clef, lowest first: `all`
// of them, and which of those it `added` and which are on `ledger` lines or past one.
const JUST_OFF_STAFF = 5;
const GRADE_NOTES = Object.fromEntries(Object.entries(SCOPE).map(([grade, { clefs, pitches, added }]) => [grade, Object.fromEntries(clefs.map((clef) => {
  const names = pitches.filter((p) => p.startsWith(`${clef} `));
  const all = names.map((p) => M.spelled(p.at(-2), 0, Number(p.at(-1))));
  return [clef, {
    all,
    added: all.filter((_, i) => added.pitches.includes(names[i])),
    ledger: all.filter((n) => Math.abs(M.diatonic(n) - N.middleLine(clef)) > JUST_OFF_STAFF),
  }];
}))]));
const gradeNotes = (grade, clef) => GRADE_NOTES[grade][clef];
/** Whether a grade reads every one of `notes` in `clef`. */
function canRead(grade, clef, notes) {
  const { all } = gradeNotes(grade, clef);
  const [low, high] = [all[0], all.at(-1)].map(M.diatonic);
  return notes.every((n) => M.diatonic(n) >= low && M.diatonic(n) <= high);
}
/** `notes` moved by octaves to sit as near the middle of the staff as the grade reads them, or undefined if it can't. */
function placeOnStaff(grade, clef, notes) {
  const centred = centreOn(notes, clef);
  return [0, -1, 1].map((octaves) => byOctaves(centred, octaves)).find((placed) => canRead(grade, clef, placed));
}
/** The same in one of the grade's clefs that can hold them: { clef, notes }. */
function placeInAClef(rng, grade, notes) {
  return pick(rng, SCOPE[grade].clefs.map((clef) => ({ clef, notes: placeOnStaff(grade, clef, notes) })).filter((placed) => placed.notes));
}
/** The notes a grade reads in both of two clefs, lowest first. */
const sharedNotes = (grade, one, two) => gradeNotes(grade, one).all.filter((n) => canRead(grade, two, [n]));

const keyLabel = ({ key, mode }) => `${keyName(key)} ${mode}`;

/** A degree of a key as a subject for meta.about. */
const degreeOf = (degree, label) => `degree ${degree} of ${label}`;

const MINOR_SCALES = ["natural minor", "harmonic minor", "melodic minor"];
/** What a scale written out in full gives away, for meta.shows, given its key's label. A minor key's forms share all but their 6th and 7th. */
function shownByScale(label) {
  const [tonic, mode] = label.split(" ");
  return [label, `${label} tonic triad`, ...(mode === "major" ? [mode] : MINOR_SCALES).map((form) => `${tonic} ${form} scale`)];
}

// Every key in either list is equally likely.
function pickKeyAndMode(rng, majors, minors = []) {
  const minor = minors.length > 0 && rng.bool(minors.length / (majors.length + minors.length));
  const key = pick(rng, minor ? minors : majors);
  const mode = minor ? "minor" : "major";
  return { key, mode, label: keyLabel({ key, mode }) };
}

function pickScopeKey(rng, grade, { majorOnly = false, minorOnly = false } = {}) {
  if (minorOnly) return pickKeyAndMode(rng, [], SCOPE[grade].minorKeys);
  return pickKeyAndMode(rng, SCOPE[grade].majorKeys, majorOnly ? [] : SCOPE[grade].minorKeys);
}

// A chord's numeral at Grades 4 and 5, where the exam prints capitals whatever the
// quality of the chord. From Grade 6, M.romanNumeral shows the quality as well.
const capitalNumeral = (degree) => M.ROMAN_NUMERALS[degree - 1];

// The chord degrees and inversions (0 root position, 1 first, 2 second) a
// grade sets, from its Roman numerals and a/b/c inversion letters.
function scopeChords(grade) {
  return {
    degrees: SCOPE[grade].chords.map(M.romanDegree),
    inversions: SCOPE[grade].inversions.map((letter) => M.CHORD_POSITIONS.findIndex((p) => p.letter === letter)),
  };
}

// One of a grade's `fact` list (its time signatures, say), weighted toward
// those the grade adds (see pickAdded). `keep` narrows the list to those a
// question can use.
function pickInScope(rng, grade, fact, keep = (_item) => true) {
  return pickAdded(rng, SCOPE[grade][fact].filter(keep), SCOPE[grade].added[fact].filter(keep));
}

// The rest of a grade's `fact`, for wrong choices, in the order orderAdded gives.
function othersInScope(rng, grade, fact, value) {
  return orderAdded(rng, SCOPE[grade][fact], SCOPE[grade].added[fact]).filter((x) => x !== value);
}

const keyEntries = ({ majorKeys, minorKeys }) => [
  ...majorKeys.map((key) => ({ key, mode: "major" })),
  ...minorKeys.map((key) => ({ key, mode: "minor" })),
];
const GRADE_KEYS = Object.fromEntries(Object.entries(SCOPE).map(([grade, scope]) => [grade, { all: keyEntries(scope), added: keyEntries(scope.added) }]));
/** A grade's keys as { key, mode }, majors first. */
const gradeKeys = (grade) => GRADE_KEYS[grade].all;

const sameKey = (a, b) => a.key === b.key && a.mode === b.mode;
const relativeKey = ({ key, mode }) => (mode === "major" ? { key: M.relativeMinorOf(key), mode: "minor" } : { key: M.relativeMajorOf(key), mode: "major" });
const parallelKey = ({ key, mode }) => ({ key, mode: mode === "major" ? "minor" : "major" });
// `keys`, all of the grade, in the order orderAdded gives.
function keysByScope(rng, grade, keys) {
  return orderAdded(rng, keys, keys.filter((k) => GRADE_KEYS[grade].added.some((a) => sameKey(a, k))));
}

// A key of the grade, weighted toward the keys the grade adds (see pickAdded).
// `keep` narrows both lists to the keys a question can use.
function pickGradeKey(rng, grade, keep = (_item) => true) {
  const { all, added } = GRADE_KEYS[grade];
  const { key, mode } = pickAdded(rng, all.filter(keep), added.filter(keep));
  return { key, mode, label: keyLabel({ key, mode }) };
}

const pickGradeMinor = (rng, grade) => pickGradeKey(rng, grade, ({ mode }) => mode === "minor").key;

const api = { gradeNotes, canRead, placeOnStaff, placeInAClef, sharedNotes, keyLabel, degreeOf, shownByScale, gradeKeys, sameKey, relativeKey, parallelKey,
  pickScopeKey, pickInScope, othersInScope, keysByScope, pickGradeKey, pickGradeMinor, capitalNumeral, scopeChords };

export default api;
