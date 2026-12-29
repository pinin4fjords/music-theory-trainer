// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* syllabus/scope.js - what each grade's written theory may draw on.
 *
 * Code reads this through WRITTEN_SCOPE in core/curriculum-manifest.js, which writes it out in full.
 *
 * A list holds everything a stage allows, earlier stages' content included, and a fact a stage leaves out
 * is as at the stage before. Order is part of the data: generators draw from these lists by index with a
 * seeded rng, so reordering one changes the questions it gives.
 *
 * From stage 6 any major or minor key may be set, which adds the seven sharp and seven flat keys, and
 * harmony takes chords on any degree and the interrupted cadence. Every other fact beyond stage 5 is
 * assumed knowledge rather than new material, so stages 6-8 keep stage 5's.
 *
 *   intervals        by number and quality. Stages 1 and 2 name only the number, in `intervalNumbers`
 *   compoundIntervals  whether each interval is set an octave wider too
 *   chords           Roman numerals by degree, whatever the chord's quality in the key
 *   inversions       a, b and c
 *   pitches          the lines and spaces read in each clef. A sharp or flat does not change one
 *   cadenceKeys      the keys a cadence question may be set in
 *   transposingKeys  the instrument keys a transposition may be for
 */

/** @type {import("../core/curriculum-manifest.js").PitchRange[]} */
const PITCHES_G3 = [{ clef: "treble", from: "E3", to: "F6" }, { clef: "bass", from: "G1", to: "A4" }];

/** @type {import("../core/curriculum-manifest.js").NoteValue[]} */
const VALUES_G1 = ["semibreve", "minim", "crotchet", "quaver", "semiquaver", "dotted minim", "dotted crotchet", "dotted quaver"];
/** @type {import("../core/curriculum-manifest.js").NoteValue[]} */
const VALUES_G2 = [...VALUES_G1, "dotted semibreve"];
/** @type {import("../core/curriculum-manifest.js").NoteValue[]} */
const VALUES_G3 = [...VALUES_G2, "demisemiquaver", "dotted semiquaver"];
/** @type {import("../core/curriculum-manifest.js").NoteValue[]} */
const VALUES_G4 = [...VALUES_G3, "breve",
  "double-dotted semibreve", "double-dotted minim", "double-dotted crotchet", "double-dotted quaver"];
/** @type {import("../core/curriculum-manifest.js").StageScope["rests"]} */
const RESTS_G1 = ["semibreve rest", "minim rest", "crotchet rest", "quaver rest", "semiquaver rest"];
/** @type {import("../core/curriculum-manifest.js").StageScope["rests"]} */
const RESTS_G2 = [...RESTS_G1, "dotted crotchet rest", "dotted quaver rest"];
/** @type {import("../core/curriculum-manifest.js").StageScope["rests"]} */
const RESTS_G3 = [...RESTS_G2, "demisemiquaver rest", "dotted semiquaver rest"];
/** @type {import("../core/curriculum-manifest.js").StageScope["rests"]} */
const RESTS_G4 = [...RESTS_G3, "breve rest", "dotted minim rest",
  "double-dotted minim rest", "double-dotted crotchet rest", "double-dotted quaver rest"];

/** @type {import("../core/curriculum-manifest.js").IntervalName[]} */
const INTERVALS_G3 = ["major 2nd", "minor 3rd", "major 3rd", "perfect 4th", "perfect 5th",
  "minor 6th", "major 6th", "minor 7th", "major 7th", "perfect octave"];
/** @type {import("../core/curriculum-manifest.js").IntervalName[]} */
const INTERVALS_G4 = [...INTERVALS_G3, "minor 2nd", "augmented 2nd", "diminished 4th", "augmented 4th",
  "diminished 5th", "augmented 5th", "diminished 7th"];
/** @type {import("../core/curriculum-manifest.js").IntervalName[]} */
const SIMPLE_G5 = [...INTERVALS_G4, "diminished 3rd", "augmented 3rd", "diminished 6th", "augmented 6th",
  "augmented 7th", "diminished octave", "augmented octave"];
/** @type {import("../core/curriculum-manifest.js").KeyName[]} */
const G6_MAJORS = ["C", "G", "D", "A", "E", "B", "F#", "C#", "F", "Bb", "Eb", "Ab", "Db", "Gb", "Cb"];

/** @type {Record<import("../core/curriculum-manifest.js").Stage, import("../core/curriculum-manifest.js").StageScope>} */
const SCOPE = {
  1: {
    majorKeys: ["C", "G", "D", "F"],
    minorKeys: [],
    minorScaleForms: [],
    metreTypes: [],
    timeSignatures: ["2/4", "3/4", "4/4"],
    clefs: ["treble", "bass"],
    pitches: [{ clef: "treble", from: "C4", to: "G5" }, { clef: "bass", from: "F2", to: "D4" }],
    noteValues: VALUES_G1,
    rests: RESTS_G1,
    tuplets: [],
    doubleAccidentals: [],
    intervalNumbers: ["2nd", "3rd", "4th", "5th", "6th", "7th", "octave"],
    intervals: [],
    chords: ["I"],
    inversions: ["a"],
    cadences: [],
    cadenceKeys: [],
    transposingKeys: [],
  },
  2: {
    majorKeys: ["C", "G", "D", "A", "F", "Bb", "Eb"],
    minorKeys: ["A", "E", "D"],
    minorScaleForms: ["harmonicMinor"],
    timeSignatures: ["2/4", "3/4", "4/4", "2/2", "3/2", "4/2", "3/8"],
    // To two ledger lines either side.
    pitches: [{ clef: "treble", from: "G3", to: "D6" }, { clef: "bass", from: "B1", to: "F4" }],
    noteValues: VALUES_G2,
    rests: RESTS_G2,
    tuplets: ["triplet"],
  },
  3: {
    // To four sharps or flats.
    majorKeys: ["C", "G", "D", "A", "E", "F", "Bb", "Eb", "Ab"],
    minorKeys: ["A", "E", "B", "F#", "C#", "D", "G", "C", "F"],
    minorScaleForms: ["harmonicMinor", "melodicMinor"],
    metreTypes: ["simple duple", "simple triple", "simple quadruple", "compound duple", "compound triple", "compound quadruple"],
    timeSignatures: ["2/4", "3/4", "4/4", "2/2", "3/2", "4/2", "3/8", "6/8", "9/8", "12/8"],
    // To three ledger lines either side.
    pitches: PITCHES_G3,
    noteValues: VALUES_G3,
    rests: RESTS_G3,
    intervals: INTERVALS_G3,
  },
  4: {
    // To five sharps or flats.
    majorKeys: ["C", "G", "D", "A", "E", "B", "F", "Bb", "Eb", "Ab", "Db"],
    minorKeys: ["A", "E", "B", "F#", "C#", "G#", "D", "G", "C", "F", "Bb"],
    timeSignatures: ["2/4", "3/4", "4/4", "2/2", "3/2", "4/2", "3/8", "6/8", "9/8", "12/8",
      "6/4", "9/4", "4/8", "6/16", "9/16", "12/16"],
    clefs: ["treble", "alto", "bass"],
    pitches: [...PITCHES_G3, { clef: "alto", from: "C3", to: "E5" }],
    noteValues: VALUES_G4,
    rests: RESTS_G4,
    tuplets: ["triplet", "duplet"],
    doubleAccidentals: ["double sharp", "double flat"],
    intervals: INTERVALS_G4,
    chords: ["I", "IV", "V"],
  },
  5: {
    // To six sharps or flats.
    majorKeys: ["C", "G", "D", "A", "E", "B", "F#", "F", "Bb", "Eb", "Ab", "Db", "Gb"],
    minorKeys: ["A", "E", "B", "F#", "C#", "G#", "D#", "D", "G", "C", "F", "Bb", "Eb"],
    timeSignatures: ["2/4", "3/4", "4/4", "2/2", "3/2", "4/2", "3/8", "6/8", "9/8", "12/8",
      "6/4", "9/4", "4/8", "6/16", "9/16", "12/16", "5/4", "7/8", "5/8", "7/4"],
    clefs: ["treble", "alto", "tenor", "bass"],
    pitches: [...PITCHES_G3, { clef: "alto", from: "C3", to: "G5" }, { clef: "tenor", from: "A2", to: "E5" }],
    tuplets: ["triplet", "duplet", "quintuplet", "sextuplet"],
    intervals: SIMPLE_G5,
    compoundIntervals: true,
    chords: ["I", "II", "IV", "V"],
    inversions: ["a", "b", "c"],
    cadences: ["perfect", "plagal", "imperfect"],
    cadenceKeys: ["C", "G", "D", "F"],
    transposingKeys: ["Bb", "A", "F"],
  },
  6: {
    majorKeys: G6_MAJORS,
    minorKeys: ["A", "E", "B", "F#", "C#", "G#", "D#", "A#", "D", "G", "C", "F", "Bb", "Eb", "Ab"],
    chords: ["I", "II", "III", "IV", "V", "VI", "VII"],
    cadences: ["perfect", "plagal", "imperfect", "interrupted"],
    cadenceKeys: G6_MAJORS,
  },
  7: {},
  8: {},
};

// The note values each stage adds for a tuplet. The specification names none for quintuplets and sextuplets.
/** @type {Partial<Record<import("../core/curriculum-manifest.js").Stage, import("../core/curriculum-manifest.js").TupletValues>>} */
const TUPLET_VALUES = {
  2: { triplet: ["semiquaver", "quaver", "crotchet", "minim"] },
  3: { triplet: ["demisemiquaver"] },
  4: { duplet: ["semiquaver", "quaver", "crotchet"] },
};

// The 7th chords each stage sets, by degree, with the inversions each comes in.
/** @type {Partial<Record<import("../core/curriculum-manifest.js").Stage, import("../core/curriculum-manifest.js").SeventhChords>>} */
const SEVENTHS = {
  6: { II: ["a", "b"], V: ["a", "b", "c", "d"] },
  7: {
    I: ["a", "b", "c", "d"], II: ["a", "b", "c", "d"], III: ["a", "b", "c", "d"], IV: ["a", "b", "c", "d"],
    V: ["a", "b", "c", "d"], VI: ["a", "b", "c", "d"], VII: ["a", "b", "c", "d"],
  },
};

const scope = { SCOPE, TUPLET_VALUES, SEVENTHS };

export default scope;
