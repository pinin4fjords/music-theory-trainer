/* content/exam-coverage.js - what the app practises of a grade's written exam,
 * and what it doesn't, for the grades it covers only in part.
 *
 * Each `covered` line names the question families it describes, and each
 * `missing` line the specification points (syllabus/specification.js) it leaves
 * out. `partly` marks a missing line whose points do have some questions.
 * test/exam-coverage.test.js holds both lists to the manifest, so a new skill,
 * or first questions on a missing point, must be written here too. It cannot
 * tell when a `partly` line is filled.
 *
 * Default export: the module's API object.
 *   of(grade)  { covered, missing }, or null for a grade with no gaps
 */
const covered = (text, ...families) => Object.freeze({ text, families });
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
      partly("Music in modern styles: scores without key signatures, and composing a melody that is not in a major or minor key", "6.5/structure-and-style", "6.4/melody-composition"),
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
      covered("Adding figures to a bass to fit its melody, with 7th chords in every position, suspensions, the Neapolitan 6th and the diminished 7th", "harmony.writing.figures"),
      covered("Rewriting a melody with suspensions and other decoration", "harmony.writing.decoration"),
      covered("Continuing a solo over a piano part", "harmony.writing.solo"),
      covered("Questions on a score of up to thirteen staves, with horns in E and E♭ among the instruments that transpose", "analysis.score.g7"),
    ],
    missing: [
      partly("Figuring a bass: suspensions over 7th chords, held notes that need a sign, and chromatic chords other than the Neapolitan 6th and the diminished 7th on the leading note", "7.2/figuring-a-bass"),
      partly("Composing a melody over given chords for an instrument you choose, which the exam sets instead of continuing a solo", "7.4/solo-continuation"),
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
      covered("Directions to horn players, and the bass clarinet's names in Italian, French and German", "terminology.directions.g8", "terminology.instrument-names.g8"),
      covered("Italian, French and German terms", "terminology.terms.g8"),
      covered("Continuing a trio sonata for two violins over a figured bass", "harmony.writing.trio"),
      covered("Completing a keyboard piece from an outline, working out its chords, in styles from Haydn's to Chopin's and Schumann's", "harmony.writing.keyboard"),
      covered("Continuing a melody to twelve bars, for either of two instruments", "harmony.compose.twelve"),
      covered("Questions on a full orchestral score, of up to thirteen staves", "analysis.score.g8"),
    ],
    missing: [
      partly("Completing a keyboard passage in a style later than the Romantics', with two rhythms at once in a hand, or that changes key", "8.3/keyboard-outline"),
      partly("Writing slurs, accents and changes of loudness on the music you compose", "8.4/melody-continuation"),
      partly("In a score: canon, how motifs develop at length, and naming chromatic chords or their enharmonic equivalents", "8.5/musical-features"),
      partly("In a score: extracts longer than eight bars or with more than thirteen staves, orchestral music later than the Romantic period, and marked answers on structure and style, which you judge for yourself here", "8.5/structure-and-style"),
      partly("Bass clarinet and double bassoon parts", "8.5/intervals-and-transposition"),
      partly("Secondary dominants in minor keys or in inversion", "8.1/all-chords"),
      partly("V9, V11 and V13 in inversion, and other chromatic chords", "8.1/all-chords"),
    ],
  },
});

const of = (grade) => COVERAGE[grade] || null;

const api = { of };

export default api;
