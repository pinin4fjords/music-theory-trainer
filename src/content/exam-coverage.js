/* content/exam-coverage.js - what the app practises of a grade's written exam,
 * and what it doesn't, for the grades it covers only in part.
 *
 * Each `covered` line names the question families it describes, and each
 * `missing` line the specification points (curriculum-manifest.js) it leaves
 * out. `partly` marks a missing line whose points do have some questions.
 * test/exam-coverage.test.js holds both lists to the manifest, so a new skill,
 * or first questions on a missing point, must be written here too. It cannot
 * tell when a `partly` line is filled.
 *
 * Default export: the module's API object.
 *   of(grade)  { covered, missing }, or null for a grade with no gaps
 */
const covered = (text, ...families) => Object.freeze({ text, families });
const missing = (text, ...points) => Object.freeze({ text, points, partly: false });
const partly = (text, ...points) => Object.freeze({ text, points, partly: true });

const COVERAGE = Object.freeze({
  6: {
    covered: [
      covered("Triads on every degree of the scale", "harmony.chord.function-inversion.g6"),
      covered("Figures for triads and dominant 7ths, with their sharps, flats and naturals", "harmony.figured-bass.positions", "harmony.figured-bass.in-key", "harmony.dominant-seventh.positions"),
      covered("Cadences in every key, and the cadential 6/4", "harmony.cadence.identify.g6", "harmony.cadence.six-four"),
      covered("Dominant and supertonic 7ths", "harmony.dominant-seventh.identify", "harmony.supertonic-seventh.identify"),
      covered("Writing triads in four parts above a figured bass, for voices, up to a short phrase", "harmony.four-part.faults", "harmony.four-part.chord", "harmony.four-part.join", "harmony.four-part.passage"),
      covered("Choosing chords for a melody of up to eight bars", "harmony.melody.missing-chord", "harmony.melody.cadence", "harmony.melody.phrase", "harmony.melody.whole"),
      covered("Composing a melody of eight bars from its opening, with a change of key", "harmony.compose.continuation", "harmony.compose.answer", "harmony.compose.modulation", "harmony.compose.whole"),
      covered("Naming melodic decoration, such as passing notes", "harmony.non-chord-notes"),
      covered("Modulation from major and minor keys", "harmony.modulation.principles"),
      covered("Playing ornaments from their signs", "terminology.ornaments.realise"),
      covered("Sequences, imitation, augmentation, diminution, syncopation and pedal points", "harmony.tune-devices.g6", "harmony.passage-features.g6"),
      covered("Directions to orchestral players, and instrument names in Italian, French and German", "terminology.directions.g6", "terminology.instrument-names.g6"),
      covered("Italian, French and German terms", "terminology.terms.g6"),
      covered("Questions on a score of up to ten staves: intervals, transposing instruments, chords, keys, texture and the likely composer", "analysis.score.g6"),
    ],
    missing: [
      partly("In a score: extracts longer than eight bars, and marked answers on phrases and mood, which you judge for yourself here", "6.5/structure-and-style"),
      partly("Writing chords for a whole four-bar bass, or for keyboard instead of voices", "6.2/four-part-chords-over-bass"),
      partly("Writing your own figured bass for a melody, which the exam allows instead of naming chords", "6.3/melody-harmonisation"),
      partly("In your own melody: writing slurs, accents and changes of loudness on the music, and choosing which instrument to write for", "6.4/melody-composition"),
      partly("Canon, short motifs, and a note respelled enharmonically in the same part", "6.5/musical-features"),
      partly("Signs for repeated bars and patterns, other than strokes through a stem", "6.5/directions-and-instrument-names"),
    ],
  },
  7: {
    covered: [
      covered("Neapolitan 6ths, and diminished 7ths in root position", "harmony.chromatic-chords.g7"),
      covered("Secondary 7ths in major keys, in root position", "harmony.secondary-sevenths"),
      covered("Suspensions and their figures, in major keys", "harmony.figured-bass.suspensions"),
      covered("Naming a chord from its bass note and figure", "harmony.figured-bass.g7"),
      covered("Melodic inversion, false relations and the Tierce de Picardie", "harmony.tune-devices.g7", "harmony.passage-features.g7"),
      covered("Enharmonic equivalents of major and minor triads", "harmony.triad-respelling"),
      covered("More directions to players, less common instruments, and note names in German, French and Italian", "terminology.directions.g7", "terminology.instrument-names.g7", "terminology.note-names"),
      covered("Italian, French and German terms", "terminology.terms.g7"),
      covered("Moving to an unrelated key", "harmony.modulation.unrelated"),
      covered("Questions on a score of up to thirteen staves, with horns in E and E♭ among the instruments that transpose", "analysis.score.g7"),
    ],
    missing: [
      missing("Adding figures to a bass to fit its melody", "7.2/figuring-a-bass"),
      missing("Rewriting a passage with suspensions and decoration", "7.3/suspensions-and-decoration"),
      missing("Continuing a solo line, or composing a melody", "7.4/solo-continuation"),
      partly("Modulation to unrelated keys other than by a note in common", "7.1/unrelated-modulation"),
      partly("In a score: extracts longer than eight bars, and marked answers on structure and mood, which you judge for yourself here", "7.5/structure-and-style"),
      partly("In a score: parts for horns in D or G, trumpet in D or double bassoon, and alto and tenor clefs for any instrument but the viola", "7.5/intervals-and-transposition"),
      partly("In a score: naming chords other than triads, V7 and ii7", "7.5/musical-features"),
      partly("The same sound spelled differently in two parts at once", "7.5/musical-features"),
      partly("Suspensions in minor keys, whose figures may need signs", "7.1/period-figuring"),
      partly("Most secondary 7ths in minor keys or in inversion", "7.1/secondary-sevenths"),
      partly("Diminished 7ths in inversion", "7.1/neapolitan-and-diminished-seventh"),
      partly("Rarer figures, such as 5/4", "7.1/period-figuring"),
    ],
  },
  8: {
    covered: [
      covered("Italian, French and German augmented 6ths", "harmony.augmented-sixths"),
      covered("Secondary dominant 7ths in major keys, in root position", "harmony.secondary-dominants"),
      covered("V9, V11 and V13 in root position", "harmony.extended-dominants"),
      covered("Directions to horn players", "terminology.directions.g8"),
      covered("Italian, French and German terms", "terminology.terms.g8"),
      covered("Questions on a full orchestral score, of up to thirteen staves", "analysis.score.g8"),
    ],
    missing: [
      missing("Continuing a trio sonata passage", "8.2/trio-sonata-continuation"),
      missing("Completing a keyboard passage from an outline", "8.3/keyboard-outline"),
      missing("Continuing a melody", "8.4/melody-continuation"),
      partly("In a score: canon, how motifs develop at length, and naming chromatic chords or their enharmonic equivalents", "8.5/musical-features"),
      partly("In a score: extracts longer than eight bars or with more than thirteen staves, music later than the Romantic period, and marked answers on structure and style, which you judge for yourself here", "8.5/structure-and-style"),
      partly("Bass clarinet and double bassoon parts", "8.5/intervals-and-transposition"),
      partly("Secondary dominants in minor keys or in inversion", "8.1/all-chords"),
      partly("V9, V11 and V13 in inversion, and other chromatic chords", "8.1/all-chords"),
    ],
  },
});

const of = (grade) => COVERAGE[grade] || null;

const api = { of };

export default api;
