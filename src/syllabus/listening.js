// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* syllabus/listening.js - the listening skills of each grade.
 *
 * LISTENING lists the practical listening tasks with the parameters the specification fixes for
 * each. EAR_TRAINING lists the skills the exam doesn't ask for, with what each may ask.
 */

const DYNAMICS_G1_3 = ["loud", "quiet", "sudden", "gradual"];
const DYNAMICS = ["loud", "quiet", "getting louder", "getting quieter", "sudden", "gradual"];
const ARTICULATION = ["smooth", "detached"];
const TEMPO = ["getting faster", "getting slower", "staying the same"];
/** @type {("major"|"minor")[]} */
const TONALITY = ["major", "minor"];
const CHANGES = ["pitch: a note was higher", "pitch: a note was lower",
  "rhythm: a note was held longer, so the next came late", "rhythm: a note was cut shorter, so the next came early"];
const TWO_THREE = ["2", "3"];
const TWO_THREE_FOUR = ["2", "3", "4"];
/** @type {import("../core/curriculum-manifest.js").Metre[]} */
const SIMPLE_CLAP = ["2/4", "3/4", "4/4"];
/** @type {import("../core/curriculum-manifest.js").Clef[]} */
const EITHER_CLEF = ["treble", "bass"];
const OCTAVE = 12;
/** @type {("major"|"minor")[]} */
const MAJOR = ["major"];
const MAJOR_FROM_TONIC = { modes: MAJOR, startsOnTonic: true };
const THIRD = 4;

// Practical listening tasks, from the aural-test requirements shared by every
// instrument's practical syllabus, 2027-2028 edition. `test` is
// "grade/letter". Optional `params`:
//   phrases   number of echo phrases sung in one task
//   notes     number of notes in a sung sequence
//   maxRange  widest span, in semitones, of any sung line
//   metres    the clap-back or sight-singing metres, all of which must occur
//   clefs     the clefs the singer may choose between
//   modes     the key modes, all of which must occur
//   maxAccidentals  most sharps or flats in the key
//   startsOnTonic / endsOnTonic  the first sung line begins / ends on the tonic
//   maxInterval  widest step, in semitones, between adjacent sung notes
//   risingFourthToTonic  also allows a rising perfect 4th onto the tonic
//   answers   the permitted answers, all of which must occur; each choice is
//             compared lower-cased, without markup, parentheses or a leading
//             "modulates to the"
//   chords    the chord symbols an answer may name, compared case-insensitively
/** @type {import("../core/curriculum-manifest.js").ListeningEntry[]} */
const LISTENING = [
  { id: "aural-rhythm.pulse.perform.g0", test: "0/A" },
  { id: "aural-rhythm.echo.perform.g0", test: "0/B" },
  { id: "aural-pitch.echo.perform.g0", test: "0/C", params: { phrases: 2, maxRange: 4, ...MAJOR_FROM_TONIC } },
  { id: "aural-features.identify.g0", test: "0/D", params: { answers: ["loud", "quiet", "smooth", "detached"] } },

  { id: "aural-rhythm.pulse.perform.g1", test: "1/A" },
  { id: "aural-rhythm.metre.identify.g1", test: "1/A", params: { answers: TWO_THREE } },
  { id: "aural-pitch.echo.perform.g1", test: "1/B", params: { phrases: 3, maxRange: 4, ...MAJOR_FROM_TONIC } },
  { id: "aural-pitch.change-location.g1", test: "1/C", params: { answers: ["at the beginning", "at the end"] } },
  { id: "aural-features.dynamics.g1", test: "1/D", params: { answers: DYNAMICS_G1_3 } },
  { id: "aural-features.articulation.g1", test: "1/D", params: { answers: ARTICULATION } },

  { id: "aural-rhythm.pulse.perform.g2", test: "2/A" },
  { id: "aural-rhythm.metre.identify.g2", test: "2/A", params: { answers: TWO_THREE } },
  { id: "aural-pitch.echo.perform.g2", test: "2/B", params: { phrases: 3, maxRange: 7, ...MAJOR_FROM_TONIC } },
  { id: "aural-pitch.change-type.g2", test: "2/C", params: { answers: CHANGES } },
  { id: "aural-features.dynamics.g2", test: "2/D", params: { answers: DYNAMICS_G1_3 } },
  { id: "aural-features.articulation.g2", test: "2/D", params: { answers: ARTICULATION } },
  { id: "aural-features.tempo.g2", test: "2/D", params: { answers: TEMPO } },

  { id: "aural-rhythm.pulse.perform.g3", test: "3/A" },
  { id: "aural-rhythm.metre.identify.g3", test: "3/A", params: { answers: TWO_THREE_FOUR } },
  { id: "aural-pitch.echo.perform.g3", test: "3/B", params: { phrases: 3, maxRange: OCTAVE, modes: TONALITY } },
  { id: "aural-pitch.change-type.g3", test: "3/C", params: { answers: CHANGES } },
  { id: "aural-features.dynamics.g3", test: "3/D", params: { answers: DYNAMICS_G1_3 } },
  { id: "aural-features.articulation.g3", test: "3/D", params: { answers: ARTICULATION } },
  { id: "aural-features.tempo.g3", test: "3/D", params: { answers: TEMPO } },
  { id: "aural-features.tonality.g3", test: "3/D", params: { answers: TONALITY } },

  { id: "aural-pitch.memory.perform.g4", test: "4/A", params: { maxRange: OCTAVE, modes: TONALITY, maxAccidentals: 3 } },
  { id: "aural-pitch.sight-sing.perform.g4", test: "4/B", params: { clefs: EITHER_CLEF, notes: 5, maxRange: 7, ...MAJOR_FROM_TONIC, maxAccidentals: 1,
    endsOnTonic: true, maxInterval: THIRD } },
  { id: "aural-features.dynamics.g4", test: "4/C", params: { answers: DYNAMICS } },
  { id: "aural-features.articulation.g4", test: "4/C", params: { answers: ARTICULATION } },
  { id: "aural-features.tempo.g4", test: "4/C", params: { answers: TEMPO } },
  { id: "aural-features.tonality.g4", test: "4/C", params: { answers: TONALITY } },
  { id: "aural-features.character.g4", test: "4/C" },
  { id: "aural-rhythm.clap-metre.perform.g4", test: "4/C", params: { metres: SIMPLE_CLAP } },
  { id: "aural-rhythm.metre.identify.g4", test: "4/C", params: { answers: TWO_THREE_FOUR } },

  { id: "aural-pitch.memory.perform.g5", test: "5/A", params: { maxRange: OCTAVE, modes: TONALITY, maxAccidentals: 3 } },
  { id: "aural-pitch.sight-sing.perform.g5", test: "5/B", params: { clefs: EITHER_CLEF, notes: 6, maxRange: OCTAVE, ...MAJOR_FROM_TONIC, maxAccidentals: 2,
    endsOnTonic: true, maxInterval: THIRD, risingFourthToTonic: true } },
  { id: "aural-features.dynamics.g5", test: "5/C", params: { answers: DYNAMICS } },
  { id: "aural-features.articulation.g5", test: "5/C", params: { answers: ARTICULATION } },
  { id: "aural-features.tempo.g5", test: "5/C", params: { answers: TEMPO } },
  { id: "aural-features.tonality.g5", test: "5/C", params: { answers: TONALITY } },
  { id: "aural-features.character.g5", test: "5/C" },
  { id: "aural-features.style-devices.g5", test: "5/C" },
  { id: "aural-rhythm.clap-metre.perform.g5", test: "5/C", params: { metres: SIMPLE_CLAP } },
  { id: "aural-rhythm.metre.identify.g5", test: "5/C", params: { answers: TWO_THREE_FOUR } },

  { id: "aural-pitch.echo-upper.perform.g6", test: "6/A", params: { maxRange: OCTAVE, modes: TONALITY, maxAccidentals: 3 } },
  { id: "aural-pitch.sight-sing.perform.g6", test: "6/B", params: { clefs: EITHER_CLEF, maxRange: OCTAVE, modes: TONALITY, maxAccidentals: 3, metres: SIMPLE_CLAP } },
  { id: "aural-harmony.cadence.identify.g6", test: "6/C", params: { answers: ["perfect cadence", "imperfect cadence"] } },
  { id: "aural-features.texture.g6", test: "6/D" },
  { id: "aural-features.structure.g6", test: "6/D" },
  { id: "aural-features.dynamics.g6", test: "6/D", params: { answers: DYNAMICS } },
  { id: "aural-features.articulation.g6", test: "6/D", params: { answers: ARTICULATION } },
  { id: "aural-features.tempo.g6", test: "6/D", params: { answers: TEMPO } },
  { id: "aural-features.tonality.g6", test: "6/D", params: { answers: TONALITY } },
  { id: "aural-features.character.g6", test: "6/D" },
  { id: "aural-features.style-devices.g6", test: "6/D" },
  { id: "aural-rhythm.clap-metre.perform.g6", test: "6/D", params: { metres: SIMPLE_CLAP } },
  { id: "aural-rhythm.metre.identify.g6", test: "6/D", params: { answers: TWO_THREE_FOUR } },

  { id: "aural-pitch.echo-lower.perform.g7", test: "7/A", params: { maxRange: OCTAVE, modes: TONALITY, maxAccidentals: 3 } },
  { id: "aural-pitch.sight-sing-upper.perform.g7", test: "7/B", params: { clefs: EITHER_CLEF, maxRange: OCTAVE, modes: TONALITY, maxAccidentals: 4, metres: SIMPLE_CLAP } },
  { id: "aural-harmony.cadence.identify.g7", test: "7/C", params: { answers: ["perfect cadence", "imperfect cadence", "interrupted cadence"] } },
  { id: "aural-harmony.cadence-chords.g7", test: "7/C", params: { chords: ["I", "IV", "V", "V7", "VI"] } },
  { id: "aural-harmony.modulation.g7", test: "7/C", params: { answers: ["dominant", "subdominant", "relative minor"] } },
  { id: "aural-features.texture.g7", test: "7/D" },
  { id: "aural-features.structure.g7", test: "7/D" },
  { id: "aural-features.dynamics.g7", test: "7/D", params: { answers: DYNAMICS } },
  { id: "aural-features.articulation.g7", test: "7/D", params: { answers: ARTICULATION } },
  { id: "aural-features.tempo.g7", test: "7/D", params: { answers: TEMPO } },
  { id: "aural-features.tonality.g7", test: "7/D", params: { answers: TONALITY } },
  { id: "aural-features.character.g7", test: "7/D" },
  { id: "aural-features.style-devices.g7", test: "7/D" },
  { id: "aural-rhythm.clap-metre.perform.g7", test: "7/D", params: { metres: [...SIMPLE_CLAP, "6/8"] } },
  { id: "aural-rhythm.metre-six-eight.g7", test: "7/D", params: { answers: ["two time", "three time", "four time", "6/8 time"] } },

  { id: "aural-pitch.echo-lowest.perform.g8", test: "8/A", params: { maxRange: OCTAVE, modes: TONALITY, maxAccidentals: 3 } },
  { id: "aural-harmony.cadence.identify.g8", test: "8/A", params: { answers: ["perfect cadence", "imperfect cadence", "interrupted cadence", "plagal cadence"] } },
  { id: "aural-harmony.cadential-progression.g8", test: "8/A", params: { chords: ["Ia", "Ib", "Ic", "IIa", "IIb", "IVa", "Va", "Vb", "Vc", "V7a", "VIa"] } },
  { id: "aural-pitch.sight-sing-lower.perform.g8", test: "8/B", params: { clefs: EITHER_CLEF, maxRange: OCTAVE, modes: TONALITY, maxAccidentals: 4, metres: SIMPLE_CLAP } },
  { id: "aural-harmony.modulation.g8", test: "8/C", params: { answers: ["dominant", "subdominant", "relative minor", "relative major"] } },
  { id: "aural-features.describe-multiple.g8", test: "8/D" },
];

const PRIMARY_PROGRESSIONS = ["I - V - V - I", "I - IV - V - I", "I - IV - IV - I", "I - IV - I - V", "I - V - I - V", "I - I - IV - V"];

// Naming intervals, chords and progressions by ear, a grade or so after written
// theory names them. `answers` runs from narrow to wide, or from like to unlike, as
// neighbours are offered together.
/** @type {import("../core/curriculum-manifest.js").EarTrainingEntry[]} */
const EAR_TRAINING = [
  { id: "aural-pitch.interval.identify.g2", grade: 2, answers: ["2nd", "3rd", "5th", "octave"] },
  { id: "aural-pitch.interval.identify.g3", grade: 3, answers: ["minor 3rd", "major 3rd", "perfect 4th", "perfect 5th", "perfect octave"] },
  { id: "aural-harmony.chord-quality.identify.g3", grade: 3, answers: ["major", "minor"] },
  { id: "aural-pitch.interval.identify.g4", grade: 4, answers: ["minor 2nd", "major 2nd", "minor 3rd", "major 3rd", "perfect 4th", "perfect 5th",
    "minor 6th", "major 6th", "minor 7th", "major 7th", "perfect octave"] },
  { id: "aural-pitch.interval.identify.g5", grade: 5, answers: ["minor 2nd", "major 2nd", "minor 3rd", "major 3rd", "perfect 4th", "tritone", "perfect 5th",
    "minor 6th", "major 6th", "minor 7th", "major 7th", "perfect octave"] },
  { id: "aural-harmony.chord-quality.identify.g5", grade: 5, answers: ["diminished", "minor", "major", "augmented"] },
  { id: "aural-harmony.progression.identify.g5", grade: 5, answers: PRIMARY_PROGRESSIONS },
  { id: "aural-harmony.chord-quality.identify.g6", grade: 6, answers: ["diminished", "minor", "minor 7th", "dominant 7th", "major", "augmented"] },
  { id: "aural-harmony.progression.identify.g6", grade: 6, answers: ["I - IV - V - I", "I - ii - V - I", "I - vi - ii - V", "I - vi - IV - V",
    "I - V - vi - IV", "I - V - I - IV", "I - IV - V - vi", "I - ii - V - vi"] },
  { id: "aural-harmony.chord-quality.identify.g7", grade: 7, answers: ["major 7th", "dominant 7th", "minor 7th", "half-diminished 7th", "diminished 7th"] },
];

const listening = { LISTENING, EAR_TRAINING };

export default listening;
