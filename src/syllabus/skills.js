// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* syllabus/skills.js - how the skills (question families, by objective id) stand to the syllabus and each other.
 */

// Skills that go past what their grade asks for. They map to no objective, and answers to
// them never move the working grade or the level estimate.
/** @type {string[]} */
const ENRICHMENT_FAMILIES = [
  "notation.stem-direction.g1",
  "intervals.inversion",
  "harmony.cadence.interrupted",
  "harmony.dominant-seventh.construct",
];

// The skill that first teaches each thing WRITTEN_SCOPE adds: every value of a
// fact its stage adds, only the simple or the compound intervals, or the ones listed. Guided teaching (core/teach.js) asks
// only about what has been taught by then, so a value listed nowhere, such as a
// key of seven sharps, is left to practice.
const ALL_ADDED = "all";
const SIMPLE_ADDED = "simple";
const COMPOUND_ADDED = "compound";
/** @type {Record<string, import("../core/curriculum-manifest.js").FirstTaught>} */
const FIRST_TAUGHT = {
  // The opening chapter can be passed over, so the first step after it introduces these too.
  "notation.opening.stave": { clefs: ALL_ADDED, pitches: ALL_ADDED },
  "notation.note.construct": { clefs: ALL_ADDED, pitches: ALL_ADDED },
  "rhythm.note-values.g1": { noteValues: ALL_ADDED, rests: ALL_ADDED },
  "keys.signature.g1": { majorKeys: ALL_ADDED },
  "intervals.number.g1": { intervalNumbers: ALL_ADDED },
  "rhythm.time-signature.simple.g1": { timeSignatures: ALL_ADDED },
  "harmony.tonic-triad.construct.g1": { chords: ALL_ADDED, inversions: ALL_ADDED },

  "notation.ledger-lines.read.g2": { pitches: ALL_ADDED },
  "keys.signature.major.g2": { majorKeys: ALL_ADDED },
  "keys.signature.minor.g2": { minorKeys: ALL_ADDED },
  "keys.scale.construct.harmonic-minor.g2": { minorScaleForms: ALL_ADDED },
  "rhythm.time-signature.simple.g2": { timeSignatures: ALL_ADDED },
  "rhythm.tuplet.triplet": { tuplets: ALL_ADDED },
  "rhythm.note-values.g2": { noteValues: ALL_ADDED, rests: ALL_ADDED },

  "keys.scale.construct.minor.g3": { minorScaleForms: ALL_ADDED },
  "notation.ledger-lines.read.g3": { pitches: ALL_ADDED },
  "keys.signature.major.g3": { majorKeys: ALL_ADDED },
  "keys.signature.minor.g3": { minorKeys: ALL_ADDED },
  "rhythm.metre.simple-compound": { timeSignatures: ALL_ADDED, metreTypes: ALL_ADDED },
  "intervals.quality.construct.g3": { intervals: ALL_ADDED },
  "rhythm.note-values.demisemiquaver": { noteValues: ALL_ADDED, rests: ALL_ADDED },

  "intervals.quality.construct.g4": { intervals: ALL_ADDED },
  "keys.signature.g4": { majorKeys: ALL_ADDED, minorKeys: ALL_ADDED },
  "notation.clef.alto": { clefs: ALL_ADDED, pitches: ALL_ADDED },
  "notation.enharmonic.double-accidentals": { doubleAccidentals: ALL_ADDED },
  "rhythm.note-values.breve": { noteValues: ["breve"], rests: ["breve rest"] },
  "rhythm.note-values.double-dotted": {
    noteValues: ["double-dotted semibreve", "double-dotted minim", "double-dotted crotchet", "double-dotted quaver"],
    rests: ["dotted minim rest", "double-dotted minim rest", "double-dotted crotchet rest", "double-dotted quaver rest"],
  },
  "rhythm.tuplet.duplet": { tuplets: ALL_ADDED },
  "rhythm.metre.simple-compound.g4": { timeSignatures: ALL_ADDED },
  "harmony.primary-triads.function": { chords: ALL_ADDED },

  "keys.identify.g5": { majorKeys: ALL_ADDED, minorKeys: ALL_ADDED },
  "intervals.quality.g5": { intervals: SIMPLE_ADDED },
  "intervals.compound": { intervals: COMPOUND_ADDED },
  "harmony.chord.function-inversion": { chords: ALL_ADDED, inversions: ALL_ADDED },
  "harmony.cadence.identify": { cadences: ALL_ADDED, cadenceKeys: ALL_ADDED },
  "harmony.cadence.interrupted": { cadences: ["interrupted"], chords: ["VI"] },
  "notation.clefs.four": { clefs: ALL_ADDED, pitches: ALL_ADDED },
  "notation.transpose.instrument": { transposingKeys: ALL_ADDED },
  "rhythm.metre.irregular": { timeSignatures: ALL_ADDED },
  "rhythm.tuplet.irregular": { tuplets: ALL_ADDED },

  "harmony.chord.function-inversion.g6": { chords: ALL_ADDED },
  "harmony.cadence.identify.g6": { cadences: ALL_ADDED, cadenceKeys: ALL_ADDED },
};

// The skill, whatever its grade, whose rule an exam form (content/exam-forms.js)
// asks about, where the form comes up under a different skill.
/** @type {Record<string, string>} */
const FORM_SKILLS = {
  grouping: "rhythm.beaming",
  rests: "rhythm.bar-completion.construct",
  "relative-key": "keys.relative",
};

// Which of the things its grade adds a skill is about, where that is neither what it
// is the first to teach nor, for a skill also taught at a lower grade, all of them.
/** @type {Record<string, import("../core/curriculum-manifest.js").WrittenFact[]>} */
const ABOUT_ADDED = {
  "keys.relative.g2": ["minorKeys"],
  "keys.signature.construct.g3": ["majorKeys", "minorKeys"],
  "rhythm.note-values.construct.g3": ["noteValues", "rests"],
  // No lower grade respells a note, with a double accidental or without.
  "notation.enharmonic.double-accidentals": [],
  // Asks for chords by the names of their degrees, so any of them is new.
  "harmony.primary-triads.function": [],
  "harmony.primary-triads.construct": ["chords"],
  "intervals.construct.g5": ["intervals"],
  "harmony.chord.construct-inversion": ["chords", "inversions"],
  "notation.clefs.octave-rewrite": ["clefs"],
  // Read by ledger line, whatever else is new.
  "notation.ledger-lines.construct.g2": ["pitches"],
  "notation.ledger-lines.construct.g3": ["pitches"],
  // The dotted values, and the shorter ones a rewritten bar uses.
  "rhythm.note-values.g2": ["noteValues", "rests", "timeSignatures"],
};

// The lower-grade skills that a skill carries on from under another name: the same
// thing to do, with more to do it on. Skills whose ids differ only in a trailing
// ".g<grade>" are linked by that and not listed. A skill new at its grade has no
// entry, even where it needs others first (see prerequisiteIds).
/** @type {Record<string, string[]>} */
const CARRIES_ON = {
  "keys.signature.major.g2": ["keys.signature.g1"],
  "keys.signature.g4": ["keys.signature.major.g3", "keys.signature.minor.g3"],
  "keys.identify.g5": ["keys.signature.g4"],
  "keys.scale.construct.harmonic-minor.g2": ["keys.scale.construct.major.g1"],
  "keys.scale.construct.minor.g3": ["keys.scale.construct.harmonic-minor.g2"],
  "keys.scale-degree.names": ["keys.degree-number.g3"],

  "notation.ledger-lines.read.g2": ["notation.note.read"],
  "notation.ledger-lines.construct.g2": ["notation.note.construct"],
  "notation.note.construct.alto": ["notation.ledger-lines.construct.g3"],
  "notation.clefs.four": ["notation.ledger-lines.read.g3", "notation.clef.alto"],
  "notation.rewrite.octave.g3": ["notation.rewrite.same-pitch.g2"],
  "notation.rewrite.clef.g4": ["notation.rewrite.octave.g3"],
  "notation.clefs.octave-rewrite": ["notation.transpose.octave"],
  "notation.accidentals.cancel-double": ["notation.accidentals.read"],

  "rhythm.metre.simple-compound": ["rhythm.time-signature.simple.g2"],
  "rhythm.metre.irregular": ["rhythm.metre.simple-compound.g4"],
  "rhythm.note-values.demisemiquaver": ["rhythm.note-values.g2"],
  "rhythm.note-values.breve": ["rhythm.note-values.g2"],
  "rhythm.note-values.double-dotted": ["rhythm.note-values.g2"],
  "rhythm.tuplet.duplet": ["rhythm.tuplet.triplet"],
  "rhythm.tuplet.irregular": ["rhythm.tuplet.duplet"],
  "rhythm.tuplet.construct.duplet": ["rhythm.tuplet.construct.triplet"],
  "rhythm.tuplet.construct.irregular": ["rhythm.tuplet.construct.duplet"],
  "rhythm.upbeat.barlines.g3": ["rhythm.barlines.g2"],
  "rhythm.upbeat.complete.g3": ["rhythm.bar-completion.construct.g2"],

  "intervals.quality.identify.g3": ["intervals.number.g2"],
  "intervals.quality.construct.g3": ["intervals.number.construct.g2"],
  "intervals.quality.g5": ["intervals.quality.identify.g4"],
  "intervals.compound": ["intervals.quality.identify.g4"],
  "intervals.construct.g5": ["intervals.quality.construct.g4"],

  "harmony.primary-triads.function": ["harmony.tonic-triad.identify.g3"],
  "harmony.primary-triads.construct": ["harmony.tonic-triad.construct.g3"],
  "harmony.chord.function-inversion": ["harmony.primary-triads.function"],
  "harmony.chord.construct-inversion": ["harmony.primary-triads.construct"],
  "harmony.figured-bass.g7": ["harmony.figured-bass.in-key"],
  "harmony.secondary-sevenths": ["harmony.supertonic-seventh.identify"],

  "terminology.ornaments.sign": ["terminology.ornaments.sound"],
  "terminology.ornaments.realise": ["terminology.ornaments.sign"],
  "terminology.instruments-voices": ["terminology.instruments.passage"],

  "aural-rhythm.metre-six-eight.g7": ["aural-rhythm.metre.identify.g6"],
  "aural-pitch.memory.perform.g4": ["aural-pitch.echo.perform.g3"],
  "aural-pitch.sight-sing-upper.perform.g7": ["aural-pitch.sight-sing.perform.g6"],
  "aural-pitch.sight-sing-lower.perform.g8": ["aural-pitch.sight-sing-upper.perform.g7"],
  "aural-pitch.echo-upper.perform.g6": ["aural-pitch.memory.perform.g5"],
  "aural-pitch.echo-lower.perform.g7": ["aural-pitch.echo-upper.perform.g6"],
  "aural-pitch.echo-lowest.perform.g8": ["aural-pitch.echo-lower.perform.g7"],
  "aural-harmony.cadential-progression.g8": ["aural-harmony.cadence-chords.g7"],
};

const skills = { ENRICHMENT_FAMILIES, FIRST_TAUGHT, FORM_SKILLS, ABOUT_ADDED, CARRIES_ON };

export default skills;
