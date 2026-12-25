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
      covered("Naming melodic decoration, such as passing notes", "harmony.non-chord-notes"),
      covered("Modulation from major and minor keys", "harmony.modulation.principles"),
      covered("Italian, French and German terms", "terminology.terms.g6"),
    ],
    missing: [
      missing("Writing chords in four parts above a bass", "6.2/four-part-chords-over-bass"),
      missing("Choosing chords for a whole melody, or adding a bass to it", "6.3/melody-harmonisation"),
      missing("Composing a melody", "6.4/melody-composition"),
      missing("Questions on a score", "6.5/score-questions"),
      missing("Writing out ornaments from their signs", "6.1/ornamentation"),
    ],
  },
  7: {
    covered: [
      covered("Neapolitan 6ths, and diminished 7ths in root position", "harmony.chromatic-chords.g7"),
      covered("Secondary 7ths in major keys, in root position", "harmony.secondary-sevenths"),
      covered("Suspensions and their figures, in major keys", "harmony.figured-bass.suspensions"),
      covered("Naming a chord from its bass note and figure", "harmony.figured-bass.g7"),
      covered("Italian, French and German terms", "terminology.terms.g7"),
    ],
    missing: [
      missing("Adding figures to a bass to fit its melody", "7.2/figuring-a-bass"),
      missing("Rewriting a passage with suspensions and decoration", "7.3/suspensions-and-decoration"),
      missing("Continuing a solo line, or composing a melody", "7.4/solo-continuation"),
      missing("Questions on a score", "7.5/score-questions"),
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
      covered("Italian, French and German terms", "terminology.terms.g8"),
    ],
    missing: [
      missing("Continuing a trio sonata passage", "8.2/trio-sonata-continuation"),
      missing("Completing a keyboard passage from an outline", "8.3/keyboard-outline"),
      missing("Continuing a melody", "8.4/melody-continuation"),
      missing("Questions on a score", "8.5/score-questions"),
      partly("Secondary dominants in minor keys or in inversion", "8.1/all-chords"),
      partly("V9, V11 and V13, and other chromatic chords", "8.1/all-chords"),
    ],
  },
});

const of = (grade) => COVERAGE[grade] || null;

const api = { of };

export default api;
