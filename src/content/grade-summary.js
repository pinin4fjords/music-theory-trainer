// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* content/grade-summary.js - what each grade's exams ask for, at a glance.
 *
 * Grades 1 to 5 are listed topic by topic, as what the grade adds. Each line names the
 * specification points (syllabus/specification.js) it covers;
 * test/grade-summary.test.js fails if a grade leaves one out. Keys, metres, note
 * values and the like are read from WRITTEN_SCOPE, and terms, signs and instruments
 * from their data tables. Grades 6 to 8 are described by exam-coverage.js instead.
 *
 * Default export: the module's API object.
 *   theory(grade)  [{ topic, text, points }] for Grades 1 to 5, else null
 *   aural(grade)   [{ id, title, features }], a grade's aural tests in order, with the
 *                  features a listening test may ask about
 */
import M from "../music.js";
import curriculum from "../core/curriculum-manifest.js";
import helpers from "./helpers.js";
import termsData from "./data/terms.js";
import signsData from "./data/signs.js";
import ornamentsData from "./data/ornaments.js";
import instrumentsData from "./data/instruments.js";
import auralExam from "./aural/exam.js";

const { cap } = helpers;
const { andList } = M;
const SCOPE = curriculum.WRITTEN_SCOPE;
const addedAt = (items, grade) => items.filter((item) => item.lvl === grade);
const added = (grade, fact) => andList(SCOPE[grade].added[fact]);

// "A, B♭ and E♭ major; A, E and D minor"
function keys(grade) {
  const { majorKeys, minorKeys } = SCOPE[grade].added;
  return [[majorKeys, "major"], [minorKeys, "minor"]].filter(([tonics]) => tonics.length)
    .map(([tonics, mode]) => `${M.prettyAccidentals(andList(tonics))} ${mode}`).join("; ");
}

// The specification lists Latin "ad libitum" among the Italian terms.
const LANGUAGES = { ...termsData.LANG_NAME, "Lat.": "Italian" };
const terms = (grade) => `${andList([...new Set(addedAt(termsData.TERMS, grade).map((t) => LANGUAGES[t.lang]))])} terms`;
const signs = (grade) => andList(addedAt(signsData.SIGNS, grade).map((s) => s.name));
const instruments = (grade) => andList(addedAt(instrumentsData.INSTRUMENTS, grade).map((i) => i.name));

// Rests are listed only where they differ from the notes of the same grade.
function values(grade) {
  const { noteValues, rests } = SCOPE[grade].added;
  const own = rests.filter((rest) => !noteValues.includes(rest.replace(/ rest$/, "")));
  return andList(noteValues) + (own.length < rests.length ? ", with their rests" : "") + (own.length ? `; ${andList(own)}` : "");
}

const row = (topic, text, ...points) => ({ topic, text: `${cap(text)}.`, points });

const THEORY = {
  1: [
    row("Keys and scales", `${keys(1)}. The pattern of tones and semitones in a major scale, and degrees by number`, "1.4/key-signatures", "1.4/major-scale-construction", "1.4/degree-numbers"),
    row("Intervals", "above the key note, by number only, up to an octave", "1.4/intervals-above-tonic"),
    row("Chords", "tonic triads in root position", "1.4/tonic-triads"),
    row("Time signatures", `${added(1, "timeSignatures")}, with bar-lines and the grouping of notes`, "1.2/simple-time-signatures", "1.2/bar-lines", "1.2/grouping"),
    row("Notes and rests", `${values(1)}; ties, and the whole-bar rest`, "1.1/note-values", "1.1/rests", "1.1/ties", "1.1/single-dots", "1.1/whole-bar-rest"),
    row("Clefs and pitch", `the ${added(1, "clefs")} clefs, with sharps, flats and naturals`, "1.3/stave-and-clefs", "1.3/note-names", "1.3/accidentals"),
    row("Terms and signs", `${terms(1)} for speed, loudness and touch. Signs: ${signs(1)}`, "1.5/terms-and-signs"),
    row("Reading music", "simple questions about a melody", "1.5/melody-questions"),
  ],
  2: [
    row("Keys and scales", `${keys(2)}. Harmonic minor scales, and relative majors and minors`, "2.3/key-signatures", "2.3/harmonic-minor-construction", "2.3/relative-keys", "2.3/degree-numbers"),
    row("Intervals", "by number above the key note, in the new keys too", "2.3/intervals-above-tonic"),
    row("Chords", "tonic triads in the new keys", "2.3/tonic-triads"),
    row("Time signatures", `${added(2, "timeSignatures")}, and grouping rests as well as notes`, "2.1/simple-time-signatures", "2.1/grouping"),
    row("Notes and rests", `${values(2)}; triplets, including those with rests`, "2.1/triplets", "2.1/triplets-with-rests"),
    row("Clefs and pitch", "up to two ledger lines above and below the stave", "2.2/two-ledger-lines"),
    row("Transposing", "the same note written in the treble and bass clefs", "2.2/same-pitch-treble-bass"),
    row("Terms and signs", `more ${terms(2)}. Signs: ${signs(2)}`, "2.4/terms-and-signs"),
    row("Reading music", "questions about a melody, using what is new", "2.5/music-in-context"),
  ],
  3: [
    row("Keys and scales", `${keys(3)}, which makes every key of up to four sharps or flats. Harmonic and melodic minor scales`, "3.3/key-signatures", "3.3/relative-keys", "3.3/minor-scale-forms", "3.3/degree-numbers"),
    row("Intervals", "above the key note, by number and type, such as a minor 6th", "3.3/interval-number-and-type"),
    row("Chords", "tonic triads in the new keys", "3.3/tonic-triads"),
    row("Time signatures", `${added(3, "timeSignatures")}, the first compound times, with their grouping, and music that starts with an upbeat`, "3.1/compound-time-signatures", "3.1/grouping", "3.1/upbeat-opening"),
    row("Notes and rests", `${values(3)}; triplet demisemiquavers`, "3.1/demisemiquavers", "3.1/triplet-demisemiquavers"),
    row("Clefs and pitch", "beyond two ledger lines", "3.2/ledger-lines-beyond-two"),
    row("Transposing", "up or down an octave, between the treble and bass clefs", "3.2/octave-transposition-treble-bass"),
    row("Terms and signs", `more ${terms(3)}`, "3.4/terms-and-signs"),
    row("Reading music", "questions about a melody, using what is new", "3.5/music-in-context"),
  ],
  4: [
    row("Keys and scales", `${keys(4)}, which makes every key of up to five sharps or flats. Chromatic scales, and degrees by name, such as dominant`, "4.3/key-signatures", "4.3/relative-keys", "4.3/chromatic-scale", "4.3/technical-names"),
    row("Intervals", "between any two notes of a key, up to an octave", "4.3/intervals-within-octave"),
    row("Chords", "I, IV and V in root position, as triads and as chords", "4.4/primary-triads", "4.4/primary-chords"),
    row("Time signatures", `${added(4, "timeSignatures")}, which makes every simple and compound time, with their grouping`, "4.1/all-simple-and-compound-metres", "4.1/grouping"),
    row("Notes and rests", `${values(4)}; duplets`, "4.1/breve", "4.1/breve-rest", "4.1/double-dots", "4.1/double-dotted-rests", "4.1/duplets"),
    row("Clefs and pitch", `the ${added(4, "clefs")} clef; double sharps and double flats, and cancelling them; enharmonic equivalents`, "4.2/alto-clef", "4.2/double-accidentals", "4.2/cancelling-double-accidentals", "4.2/enharmonic-equivalents"),
    row("Transposing", "at the same pitch or an octave away, to and from the alto clef", "4.2/same-pitch-different-clefs", "4.2/octave-transposition-alto"),
    row("Terms and signs", `${terms(4)}, including directions to players such as pizzicato and con sordino. Signs: ${signs(4)}`, "4.5/terms-and-signs"),
    row("Ornaments", `the signs for ${andList(ornamentsData.ORNAMENTS.map((o) => o.name))}`, "4.5/ornaments"),
    row("Instruments", `${instruments(4)}: family, clef and rough range, and which percussion has definite pitch`, "4.5/instrument-families-and-ranges", "4.5/instrument-clefs", "4.5/percussion-pitch"),
  ],
  5: [
    row("Keys and scales", `${keys(5)}, which makes every key of up to six sharps or flats`, "5.3/key-signatures", "5.3/relative-keys"),
    row("Intervals", "any interval from any note, including chromatic ones and those wider than an octave", "5.3/simple-and-compound-intervals"),
    row("Chords", "I, II, IV and V in root position, first inversion and second inversion", "5.4/chord-inversions"),
    row("Cadences", `${added(5, "cadences")}, and choosing chords for one, in ${added(5, "cadenceKeys")} major`, "5.4/cadences", "5.4/cadence-chord-choice"),
    row("Time signatures", `${added(5, "timeSignatures")}, with their grouping`, "5.1/irregular-time-signatures", "5.1/grouping"),
    row("Notes and rests", `irregular groups, such as ${andList(SCOPE[5].added.tuplets.map((name) => `${name}s`))}`, "5.1/irregular-divisions"),
    row("Clefs and pitch", `the ${added(5, "clefs")} clef, which makes four`, "5.2/tenor-clef", "5.2/four-clefs"),
    row("Transposing", `a melody by an octave between any two clefs, and to or from concert pitch for instruments in ${M.prettyAccidentals(added(5, "transposingKeys"))}`, "5.2/octave-transposition-any-clef", "5.2/instrument-transposition"),
    row("Terms and signs", `${terms(5)}, including directions to pianists such as una corda. Signs: ${signs(5)}`, "5.5/terms-and-signs"),
    row("Ornaments", "replacing the written-out notes of an ornament with its sign", "5.5/ornament-signs"),
    row("Instruments and voices", `${instruments(5)}; their families, clefs and ways of making sound; single and double reeds; which instruments transpose, and which have definite pitch. The six types of voice and their ranges`, "5.5/voices-and-instruments", "5.5/instrument-clefs-and-sound"),
    row("Reading music", "general questions about a piece", "5.5/general-observation"),
  ],
};

const theory = (grade) => THEORY[grade] || null;

// The features that a grade's listening test may ask about, by the test's letter.
const featuresOf = (grade, id) => Object.keys(auralExam.FEATURE_NAMES)
  .filter((feature) => curriculum.LISTENING.some((task) => task.test === `${grade}/${id}` && task.id === auralExam.featureObjective(feature, grade)))
  .map((feature) => auralExam.FEATURE_NAMES[feature].toLowerCase());

const aural = (grade) => auralExam.TESTS[grade].map(({ id, title }) => ({ id, title, features: featuresOf(grade, id) }));

const api = { theory, aural };

export default api;
