// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* content/curriculum.js - the curriculum.
 *
 * Every grade/topic the app teaches. Each topic carries:
 *   why       - the logical, acoustic or perceptual reason the topic exists or
 *               works as it does; never the exam requirement
 *   history   - optional historical or etymological reason, shown labelled
 *   exam      - optional note of what the exam asks, kept out of `why`
 *   what      - the concise lesson (HTML string)
 *   examples  - optional notated examples shown under it, from
 *               lesson-examples.js; a rule a stave shows belongs in its
 *               caption, not in `what`
 *   hear      - optional instruments to play under it, from instrument-sounds.js
 *   questions - a generator (rng) => Question, producing a fresh question each
 *               call so practice never runs dry. The rng is a seeded generator
 *               (see core/rng.js): pass a fixed seed and a generator is exactly
 *               reproducible, which is what the tests assert on.
 *
 * A Question is { prompt, choices, answer, explanation?, audio?, a11yText?,
 * meta? } - see core/validate.js. `meta` describes the question's structure so
 * core/diagnose.js can explain the *likely confusion* behind a wrong answer.
 *
 * Every topic has question generators. exam-coverage.js lists what Grades 6-8 leave out.
 *
 * Also holds the "Why" explainer index and the maps linking topics to an
 * explainer or a music lab.
 *
 * This is the file to grow. The engine (session, srs, ui) is content-agnostic.
 */
import N from "../notation.js";
import curriculum from "../core/curriculum-manifest.js";
import labs from "../labs.js";
import helpers from "./helpers.js";
import examForms from "./exam-forms.js";
import vocabulary from "./vocabulary.js";
import signsData from "./data/signs.js";
import ornamentsData from "./data/ornaments.js";
import buildTasks from "./build-tasks.js";
import notationGenerators from "./generators/notation.js";
import rhythmGenerators from "./generators/rhythm.js";
import rhythmBuild from "./generators/rhythm-build.js";
import pitchBuild from "./generators/pitch-build.js";
import keysGenerators from "./generators/keys.js";
import intervalsGenerators from "./generators/intervals.js";
import terminologyGenerators from "./generators/terminology.js";
import harmonyGenerators from "./generators/harmony.js";
import figuredBassGenerators from "./generators/figured-bass.js";
import partWriting from "./generators/part-writing.js";
import harmonise from "./generators/harmonise.js";
import composeGenerators from "./generators/compose.js";
import scoreWriting from "./generators/score-writing.js";
import cadenceGenerators from "./generators/cadences.js";
import modulationGenerators from "./generators/modulation.js";
import scoreGenerators from "./generators/score-analysis.js";
import scoreDevices from "./generators/score-devices.js";
import orchestraGenerators from "./generators/orchestra.js";
import upperChords from "./generators/upper-chords.js";
import cadenceMelody from "./generators/cadence-melody.js";
import decorationGenerators from "./generators/decoration.js";
import extractGenerators from "./generators/extract.js";
import firstSteps from "./first-steps.js";
import instrumentSounds from "./instrument-sounds.js";
import lessonExamples from "./lesson-examples.js";
import microLessons from "./micro-lessons.js";

const { QM } = helpers;
const { withForms } = examForms;
// A skill, asked in its exam forms too: half the time, or always where it has
// no generator of its own.
const Q = (id, title, strand, taskKind, difficulty, generator = undefined) => helpers.Q(id, title, strand, taskKind, difficulty, withForms(id, generator));
const { buildNoteQuestion, buildTonicTriadQuestion, buildIntervalAboveQuestion, buildNumberIntervalQuestion,
  buildDominantSeventhQuestion } = buildTasks;
const { barlinesQuestion, beamingQuestion, gradeBeamingQuestion, completeBarQuestion, tupletBuildQuestion, fillGapQuestion,
  completeRestsQuestion, upbeatBarlinesQuestion, upbeatCompleteQuestion, wholeBarRestBuildQuestion } = rhythmBuild;
const { keySignatureBuildQuestion, rewriteMelodyQuestion, transposeMelodyQuestion, scaleBuildQuestion,
  triadBuildQuestion, enharmonicBuildQuestion, ledgerBuildQuestion, accidentalBuildQuestion, chromaticBuildQuestion } = pitchBuild;
const SCOPE = curriculum.WRITTEN_SCOPE;
const { SIGNS } = signsData;
const { ORNAMENT_HISTORY } = ornamentsData;
const { stemQuestion, readNotesQuestion, ledgerReadQuestion, accidentalReadQuestion, cancelDoubleQuestion, altoClefQuestion, enharmonicQuestion, octaveTransposeQuestion,
  fourClefQuestion, clefRewriteQuestion, transposeInstrumentQuestion,
  transposeIntervalQuestion } = notationGenerators;
const { basicValueQuestion, wholeBarRestQuestion, timeClassifyQuestion, dottedPairQuestion,
  dottedValueQuestion, tupletQuestion, breveValueQuestion, demisemiquaverValueQuestion, simpleTimeQuestion,
  barCompletionQuestion, irregularTimeQuestion, irregularDivisionQuestion } = rhythmGenerators;
const { keySignatureQuestion, degreeNumberQuestion, relativeKeyQuestion, melodicMinorQuestion,
  minorFormQuestion, degreeNameQuestion, chromaticScaleQuestion } = keysGenerators;
const { toneSemitoneQuestion, intervalNumberQuestion, intervalQuestion, g4IntervalQuestion,
  buildG4IntervalQuestion, buildG5IntervalQuestion, intervalQualityQuestion,
  compoundIntervalQuestion, intervalInversionQuestion } = intervalsGenerators;
const { ornamentQuestion, ornamentSignQuestion, termQuestion, signQuestion,
  instrumentQuestion, instrumentPassageQuestion, percussionPitchQuestion, realiseOrnamentQuestion } = terminologyGenerators;
const { triadFunctionQuestion, tonicTriadQuestion, chordIdQuestion, g5CadenceQuestion,
  beyondGrade5, interruptedCadenceQuestion, cadenceHarmonyQuestion,
  supertonic7thQuestion, dominant7thNotationQuestion, suspensionQuestion,
  secondarySeventhQuestion, chromaticChordQuestion, augmentedSixthQuestion,
  secondaryDominantQuestion } = harmonyGenerators;
const { triadInKeyQuestion, figuresForChordsQuestion, figuredBassInKeyQuestion, figuredBassQuestion, dominant7thQuestion } = figuredBassGenerators;
const { cadenceInKeyQuestion, cadentialSixFourQuestion } = cadenceGenerators;
const { modulationQuestion, unrelatedQuestion } = modulationGenerators;
const { scoreQuestion } = scoreGenerators;
const { tuneDeviceQuestion, passageFeatureQuestion } = scoreDevices;
const { directionQuestion, instrumentNameQuestion, noteNameQuestion } = orchestraGenerators;
const { enharmonicTriadQuestion, extendedDominantQuestion } = upperChords;
const { cadenceMelodyQuestion } = cadenceMelody;
const { extractQuestion } = extractGenerators;

// A grade that introduces no signs gets no signs drill of its own: it would
// only repeat the previous grade's.
function termsAndSigns(grade) {
  const terms = Q(`terminology.terms.g${grade}`, `Recognise Grade ${grade} terms`, "terminology", "recognise", grade, (rng) => termQuestion(rng, grade));
  const signs = SIGNS.some((s) => s.lvl === grade)
    && Q(`terminology.signs.g${grade}`, `Read Grade ${grade} signs`, "terminology", "recognise", grade, (rng) => signQuestion(rng, grade));
  const questions = signs ? QM([terms, signs], (rng) => (rng.bool(0.6) ? 0 : 1)) : terms;
  return Object.assign(questions, { vocabulary: vocabulary.steps(grade, { terms: terms.objectives[0], signs: signs && signs.objectives[0] }) });
}

const tuneDevices = (grade) => Q(`harmony.tune-devices.g${grade}`, "Recognise what happens to a tune", "harmony", "recognise", grade, (rng) => tuneDeviceQuestion(rng, grade));
const passageFeatures = (grade, title) => Q(`harmony.passage-features.g${grade}`, title, "harmony", "recognise", grade, (rng) => passageFeatureQuestion(rng, grade));
const directions = (grade) => Q(`terminology.directions.g${grade}`, "Follow directions to the players", "terminology", "recognise", grade, (rng) => directionQuestion(rng, grade));
const instrumentNames = (grade) => Q(`terminology.instrument-names.g${grade}`, "Know instruments by their Italian, French and German names", "terminology", "recognise", grade, (rng) => instrumentNameQuestion(rng, grade));

// How to approach a set of questions on one extract, for every grade's set.
const READ_AN_EXTRACT = "<p>Take in the whole extract before answering anything. Check the <b>clef</b>, the <b>key signature</b> and the <b>time signature</b> first: most of the later questions depend on them. A sharp or flat in the key signature applies to every note with that letter name, in every octave. Bars are counted from the first, and notes within a bar left to right, leaving out rests.</p><p>Some questions are statements to mark true or false, or sentences to finish with one of several endings; others want a number, such as how many times a note appears or which bar holds something. For a count, go bar by bar and tick off each one, since one missed note changes the answer.</p>";
const SCORE_FIRST = "<p><b>Look over the whole page first.</b> Find each stave's instrument, its clef and its key signature. Staves that are silent throughout are left out, as they are in printed scores.</p>";
const MELODY_WHY = "A melody is where keys, rhythms and signs meet. Reading them together is what lets you play or sing it, and it shows how the pieces depend on each other: the same key signature means one key or another depending on the notes it governs.";

const grades = [
  {
    grade: 1, title: "Grade 1", opening: firstSteps.opening,
    topics: [
      {
        id: "g1-notes", title: "Reading notes & accidentals",
        why: "The two staves are one system split around middle C - learn the landmark lines and you can read either clef without counting up from the bottom every time.",
        history: "Both clefs are stylised letters that medieval scribes wrote on a line to fix its pitch: the treble clef is an ornate G, the bass clef an F.",
        what: "<p>Each clef points at the note it is named after, and the other notes are counted from there. Middle C sits one ledger line below the treble staff and one above the bass.</p><p>A <b>sharp</b> (♯) raises a note a semitone and a <b>flat</b> (♭) lowers it. Either one holds for the rest of the bar on its own line or space, and a <b>natural</b> (♮) cancels it. The bar line clears them all.</p>",
        questions: QM([
          Q("notation.note.construct", "Construct notes on the staff", "notation", "construct", 1, buildNoteQuestion),
          Q("notation.note.read", "Read notes in treble and bass clef", "notation", "recognise", 1, readNotesQuestion),
          Q("notation.accidentals.read", "Read sharps, flats and naturals through a bar", "notation", "recognise", 1, accidentalReadQuestion),
          Q("notation.accidentals.construct", "Write and cancel sharps and flats", "notation", "construct", 1, accidentalBuildQuestion),
        ], [20, 45, 20, 15]),
      },
      {
        id: "g1-rhythm", title: "Note values, tones & semitones",
        why: "Everything in rhythm is built by halving: each value splits into two of the next. And every scale is just a pattern of tones and semitones.",
        history: "<i>Semibreve</i> means half a breve, once a short note. <i>Minim</i> is from Latin <i>minima</i>, 'smallest': it was the shortest note early notation could write. <i>Crotchet</i> is from French <i>crochet</i>, 'little hook', and to quaver is to shake or tremble. The American names (whole, half, quarter, eighth) spell out the halving.",
        what: "<p>Each note value is half the one before: semibreve, minim, crotchet, quaver, semiquaver. A <b>tie</b> is a curve joining two notes of the same pitch, which are played as one long note. A <b>semitone</b> is the smallest step (one key on the piano); a <b>tone</b> is two semitones.</p>",
        questions: QM([
          Q("rhythm.note-values.g1", "Relate basic note values", "rhythm", "calculate", 1, basicValueQuestion),
          Q("intervals.tone-semitone", "Distinguish tones and semitones", "intervals", "recognise", 1, toneSemitoneQuestion),
        ], (rng) => rng.bool() ? 0 : 1),
      },
      {
        id: "g1-keys", title: "C, G, D & F major",
        why: "C major uses only the white keys; start the same pattern of tones and semitones on any other note and some notes must be raised or lowered to fit it. From G you need F♯, from F you need B♭. G and F lie a 5th either side of C, and each needs just one accidental, which is where the circle of fifths begins.",
        history: "The flat, natural and sharp signs all began as the letter b. Medieval singers wrote a round b for the 'soft' B (our B♭) and a square b for the 'hard' B (our B♮). The round b became ♭; the square b became both ♮ and ♯.",
        what: "<p>A <b>key signature</b> is the group of sharps or flats at the start of every line of music. Each one changes <b>every</b> note of that letter, high or low, so they need not be written each time. C major has none; G, D and F major each need the signature shown below. A melody usually ends on its key note, which helps to tell its key.</p><p>Each note of a scale is numbered as a <b>degree</b>, counting the tonic as 1, and an interval up from the tonic takes the same number.</p>",
        questions: QM([
          Q("keys.signature.g1", "Recognise Grade 1 key signatures", "keys", "recognise", 1, (rng) => keySignatureQuestion(rng, 1, "major")),
          Q("intervals.number.g1", "Count intervals by number", "intervals", "calculate", 1, (rng) => intervalNumberQuestion(rng, 1)),
          Q("keys.degree-number.g1", "Number the degrees of Grade 1 scales", "keys", "recognise", 1, (rng) => degreeNumberQuestion(rng, 1)),
          Q("keys.scale.construct.major.g1", "Write major scales with accidentals", "keys", "construct", 1, (rng) => scaleBuildQuestion(rng, 1, ["major"])),
          Q("intervals.number.construct.g1", "Write a note to make a numbered interval", "intervals", "construct", 1, (rng) => buildNumberIntervalQuestion(rng, 1)),
          Q("keys.scale.check.g1", "Check and complete written major scales", "keys", "recognise", 1),
        ], [24, 18, 14, 16, 12, 16]),
      },
      {
        id: "g1-time", title: "Time signatures & beats",
        why: "Two numbers stacked at the start of a piece tell you how to feel it: how many beats fill a bar, and which note value <i>is</i> the beat. They look like a fraction but aren't one - the bar is a measure of time, not a sum.",
        history: "Bar lines came late. Renaissance singers read unbarred parts, each from their own part-book. Barring grew out of keyboard and lute tablature and only became regular in the 17th century.",
        what: "<p>The <b>top</b> number counts the beats per bar; the <b>bottom</b> names the beat by how many fit a semibreve (2 = minim, 4 = crotchet, 8 = quaver). Bar lines fall after each full group of beats.</p>",
        questions: QM([
          Q("rhythm.time-signature.simple.g1", "Interpret simple time signatures", "rhythm", "calculate", 1, simpleTimeQuestion),
          Q("rhythm.bar-completion.g1", "Complete a bar with one note or rest", "rhythm", "calculate", 1, barCompletionQuestion),
          Q("rhythm.bar-completion.construct.g1", "Write notes and rests to complete a bar", "rhythm", "construct", 1, completeBarQuestion),
          Q("rhythm.barlines.g1", "Add bar lines in simple time", "rhythm", "construct", 1, (rng) => barlinesQuestion(rng, 1)),
          Q("rhythm.beaming.g1", "Beam notes by the beat in simple time", "rhythm", "construct", 1, (rng) => beamingQuestion(rng, 1, SCOPE[1].timeSignatures)),
        ], (rng) => rng.int(0, 4)),
      },
      {
        id: "g1-stems", title: "Which way stems go",
        why: "A stem is about as long as an octave on the staff. Pointing it back towards the middle line keeps it on the staff or close to it; pointing it the other way would send it far above or below.",
        exam: "You may be asked to group and beam notes, but not which way their stems go. This topic is an extra, and it doesn't count towards moving up a grade.",
        what: "<p>In a single line of music, the stem depends on which side of the <b>middle line</b> the note is: <b>down</b> from a note above it, <b>up</b> from a note below it. For a note on the middle line either way is right, though down is more usual.</p><p>Notes joined by a <b>beam</b> all have their stems the same way. The note <b>furthest from the middle line</b> decides for the whole group.</p>",
        questions: Q("notation.stem-direction.g1", "Point note stems the right way", "notation", "recognise", 1, stemQuestion),
      },
      {
        id: "g1-whole-bar-rest", title: "The whole-bar rest",
        why: "A bar where nothing sounds is common, and spelling it out with rests that add up to the bar would make the player do sums for nothing. One sign that always means 'this whole bar is silent' is read at a glance, so the semibreve rest does that job in nearly every time signature.",
        what: "<p>A <b>semibreve rest</b> hangs from the fourth line of the staff. On its own in a bar it means <b>the whole bar is silent</b>, however long the bar is: two crotchet beats in 2/4, three in 3/4, four in 4/4. It is written in the middle of the bar.</p><p>A silence that fills only part of a bar is written with ordinary rests that add up to it.</p>",
        questions: QM([
          Q("rhythm.whole-bar-rest.g1", "Recognise the whole-bar rest", "rhythm", "recognise", 1, wholeBarRestQuestion),
          Q("rhythm.whole-bar-rest.construct.g1", "Write a whole-bar rest", "rhythm", "construct", 1, wholeBarRestBuildQuestion),
        ], [60, 40]),
      },
      {
        id: "g1-triad", title: "The tonic triad",
        why: "Stack a 3rd and a 5th on the key note and you have the tonic triad, the principal point of rest in common-practice tonal music. It is one historically important way to organise harmony, not a physical template for every chord or musical tradition.",
        history: "<i>Triad</i> is from Latin <i>trias</i>, 'a group of three'. The German theorist Johannes Lippius is credited with the term <i>trias harmonica</i>, 'harmonic triad', in 1612.",
        what: "<p>A <b>triad</b> is three notes a 3rd apart: a root, the note a 3rd above, and the note a 5th above. Built on the <b>tonic</b> (the key note), it is the <b>tonic triad</b> - C-E-G in C major. It is the most stable chord in the key, which is why so many pieces begin and end on it.</p>",
        questions: QM([
          Q("harmony.tonic-triad.construct.g1", "Construct tonic triads", "harmony", "construct", 1, (rng) => buildTonicTriadQuestion(rng, 1)),
          Q("harmony.tonic-triad.identify.g1", "Identify tonic triads", "harmony", "recognise", 1, (rng) => tonicTriadQuestion(rng, 1)),
        ], (rng) => rng.bool(0.35) ? 0 : 1),
      },
      {
        id: "g1-terms", title: "Everyday terms & signs",
        why: "Notes alone don't say how fast, how loud, or how smoothly to play. A shared set of short words lets a composer say that on the page, and any player who knows the words can follow them, whatever language they speak.",
        history: "The words are mostly Italian because opera, the sonata and the concerto took shape in Italy in the 17th and early 18th centuries, and Italian musicians worked all over Europe. Their working vocabulary became everyone's.",
        what: "<p>The everyday speed words, the loud and soft marks from <i>pp</i> to <i>ff</i>, gradual changes of speed and volume, smooth and detached playing, the words that send you back to the start and tell you where to stop, and the metronome mark and common-time sign that set the beat.</p>" + vocabulary.listed(1),
        questions: termsAndSigns(1),
      },
      {
        id: "g1-melody", title: "Questions on a melody",
        why: "Each drill so far isolates one skill, but music never arrives that way: the same few bars carry a key, a metre, note names, intervals and performance directions all at once. Reading a melody means taking them in together, and noticing how they connect, such as a key signature that changes how every F is played.",
        exam: "The last section of the paper prints one short melody and asks five one-mark questions on it, drawing on everything in the grade: a true-or-false statement, a question with one answer to choose, and sentences to complete.",
        what: READ_AN_EXTRACT + "<p>To name the key, read the key signature, then look at the last note: a melody usually ends on its key note. A <b>tie</b> joins two notes of the same pitch; a <b>slur</b> joins different pitches.</p><p>A <b>phrase</b> is a few bars that belong together, like a line of a song. The melodies here fall into two, and the first often ends on a longer note about halfway through.</p>",
        questions: Q("analysis.extract.g1", "Answer questions on a melody", "notation", "analyse", 1, (rng) => extractQuestion(rng, 1)),
      },
    ],
  },
  {
    grade: 2, title: "Grade 2",
    topics: [
      {
        id: "g2-keys", title: "More keys, major & minor",
        why: "A major key a 5th higher keeps all but one note of the old key, and the one that changes is raised to become its new leading note. So each step round the circle of fifths adds exactly one sharp (or, going the other way, one flat). A relative minor shares its major's signature because it uses the same seven notes, starting from the major's 6th.",
        what: "<p>Major keys out to A, B♭ and E♭, plus the minor keys <b>A, E and D minor</b> - the relative minors of C, G and F major.</p><p>A <b>minor key</b> has its 3rd note a semitone lower than the major key on the same key note. It takes its key signature from its <b>relative major</b>, the major key that starts on that 3rd note: A minor's 3rd note is C, so it has C major's signature.</p>",
        questions: QM([
          Q("keys.signature.major.g2", "Recognise Grade 2 major key signatures", "keys", "recognise", 2, (rng) => keySignatureQuestion(rng, 2, "major")),
          Q("keys.signature.minor.g2", "Recognise Grade 2 minor key signatures", "keys", "recognise", 2, (rng) => keySignatureQuestion(rng, 2, "minor")),
          Q("keys.relative.g2", "Pair relative major and minor keys", "keys", "recognise", 2, (rng) => relativeKeyQuestion(rng, 2)),
          Q("keys.degree-number.g2", "Number the degrees of Grade 2 scales", "keys", "recognise", 2, (rng) => degreeNumberQuestion(rng, 2)),
          Q("keys.scale.construct.harmonic-minor.g2", "Write harmonic minor scales with accidentals", "keys", "construct", 2, (rng) => scaleBuildQuestion(rng, 2, SCOPE[2].minorScaleForms)),
          Q("keys.scale.check.g2", "Check and complete written major and harmonic minor scales", "keys", "recognise", 2),
        ], [25, 15, 14, 13, 16, 17]),
      },
      {
        id: "g2-time", title: "Minim-beat & quaver-beat metres, and triplets",
        why: "The beat isn't always a crotchet: the bottom number tells you when it is a minim (2/2, 3/2, 4/2) or a quaver (3/8). And a triplet lets three notes share the space of two, borrowing a moment of the compound feel inside simple time.",
        what: "<p>The <b>bottom</b> number still names the beat by how many fill a semibreve: 2 = minim, 4 = crotchet, 8 = quaver. So <b>3/2</b> is three minim beats, and <b>3/8</b> three quaver beats. A <b>triplet</b> fits three equal notes into the time of two, marked with a small <b>3</b>.</p><p>Beams and rests are grouped to show these beats, so that a reader can see where each one starts.</p>",
        questions: QM([
          Q("rhythm.time-signature.simple.g2", "Interpret Grade 2 time signatures", "rhythm", "calculate", 2, (rng) => simpleTimeQuestion(rng, 2)),
          Q("rhythm.tuplet.triplet", "Recognise triplets", "rhythm", "recognise", 2, (rng) => tupletQuestion(rng, "triplet")),
          Q("rhythm.barlines.g2", "Add bar lines in minim-beat and quaver-beat metres", "rhythm", "construct", 2, (rng) => barlinesQuestion(rng, 2, SCOPE[2].added.timeSignatures)),
          Q("rhythm.beaming.g2", "Beam notes in minim-beat and quaver-beat metres", "rhythm", "construct", 2, (rng) => beamingQuestion(rng, 2, SCOPE[2].added.timeSignatures)),
          Q("rhythm.bar-completion.construct.g2", "Fill a bar with rests that show each beat", "rhythm", "construct", 2, (rng) => completeRestsQuestion(rng, 2)),
          Q("rhythm.tuplet.construct.triplet", "Mark triplets", "rhythm", "construct", 2, (rng) => tupletBuildQuestion(rng, "triplet")),
        ], [30, 14, 14, 14, 14, 14]),
      },
      {
        id: "g2-intervals", title: "Intervals by number",
        why: "Counting letter names gives an interval a number that ignores sharps and flats: C-E and C♯-E♭ are both 3rds, though they span different numbers of semitones. The number tells you how the notes sit on the staff; the exact size, the quality, is a separate fact you add later.",
        history: "Interval names are ordinal numbers inherited from Latin (<i>tertia</i>, 'third'; <i>quinta</i>, 'fifth'). Ordinals count positions starting from the first, so both end notes are counted and a note against itself is a unison, 'one', never zero. The older Greek names counted the same way: the 5th was <i>diapente</i>, 'through five'.",
        what: "<p>Count the lower note as 1 and step up the letters to the higher note. C up to G is C-D-E-F-G = a 5th. The same count works regardless of any sharps or flats.</p>",
        questions: QM([
          Q("intervals.number.g2", "Count Grade 2 intervals by number", "intervals", "calculate", 2, (rng) => intervalNumberQuestion(rng, 2)),
          Q("intervals.number.construct.g2", "Write a note to make a numbered interval in Grade 2 keys", "intervals", "construct", 2, (rng) => buildNumberIntervalQuestion(rng, 2)),
        ], [60, 40]),
      },
      {
        id: "g2-rhythm", title: "Note values & rests",
        why: "Rests mirror note values because a player who stops still has to know exactly when to come back in. A dot adds half the value again, which is how a system built entirely by halving gets a note worth three of the next value down.",
        history: "Early plainchant had no rests: a single voice simply paused. Once medieval polyphony wove independent lines together, each singer had to count exactly how long to wait, so each note value was given a matching sign for its silence. Franco of Cologne's notation (c.1280) already had them.",
        what: "<p>Every note value has a <b>rest</b> of the same length. A <b>dot</b> adds half the value again, so a dotted note lasts three of the next value down. Rests take dots too: a <b>dotted crotchet rest</b> is three quavers' silence.</p>",
        questions: Q("rhythm.note-values.g2", "Relate Grade 2 note values and rests", "rhythm", "calculate", 2, dottedPairQuestion),
      },
      {
        id: "g2-ledger-lines", title: "Ledger lines",
        why: "Five lines cover only about an octave and a half, so the staff is extended one short line at a time. Ledger lines keep the same line-space pattern as the staff, so the letter names keep running in order.",
        what: "<p>A <b>ledger line</b> is a short extra line for a note above or below the staff. Read it by counting on from the nearest staff line: lines go up or down two letters at a time. Grade 2 goes up to the note just past the second ledger line on either side.</p>",
        questions: QM([
          Q("notation.ledger-lines.read.g2", "Read notes up to two ledger lines from the staff", "notation", "recognise", 2, (rng) => ledgerReadQuestion(rng, 2)),
          Q("notation.ledger-lines.construct.g2", "Write notes up to two ledger lines from the staff", "notation", "construct", 2, (rng) => ledgerBuildQuestion(rng, 2)),
        ], [60, 40]),
      },
      {
        id: "g2-same-pitch", title: "Same pitch, treble & bass",
        why: "The treble and bass staves are two views of one run of pitches, and they overlap around middle C. A note there can be written on either staff and sounds exactly the same: only the line or space that shows it changes.",
        what: "<p>Work from <b>middle C</b>: one ledger line below the treble staff, one ledger line above the bass staff. A note keeps its distance from middle C in either clef. The letter name and any sharp or flat stay the same.</p><p>Because the staves overlap only around middle C, these rewrites stay near it: from the G just past the second ledger line below the treble staff up to the F just past the second ledger line above the bass.</p>",
        questions: Q("notation.rewrite.same-pitch.g2", "Rewrite a melody at the same pitch in the other clef", "notation", "transcribe", 2, (rng) => rewriteMelodyQuestion(rng, 2)),
      },
      {
        id: "g2-triad", title: "Tonic triads, major & minor",
        why: "Lower the 3rd of a major triad by a semitone and you have a minor triad: the root and 5th stay put and only the 3rd changes. That one note is the whole difference between the two chords.",
        history: "<i>Major</i> and <i>minor</i> are Latin for 'greater' and 'lesser': the major 3rd is the larger of the two 3rds.",
        what: "<p>The tonic triad is still root + 3rd + 5th on the key note. In a <b>minor</b> key the 3rd is a semitone lower than in major (A-C-E, not A-C♯-E), which is the whole difference in colour. The 5th is unchanged.</p>",
        questions: QM([
          Q("harmony.tonic-triad.construct.g2", "Construct Grade 2 tonic triads", "harmony", "construct", 2, (rng) => buildTonicTriadQuestion(rng, 2)),
          Q("harmony.tonic-triad.identify.g2", "Identify major and minor tonic triads", "harmony", "recognise", 2, (rng) => tonicTriadQuestion(rng, 2)),
        ], (rng) => rng.bool(0.3) ? 0 : 1),
      },
      {
        id: "g2-terms", title: "More terms & signs",
        why: "<i>Dal segno</i> sends the player back to a sign instead of the start, so a repeat can begin partway through. The other new words fill in the slowest and fastest speeds, changes of speed that happen at once rather than gradually, and small words like <i>molto</i> and <i>poco</i> that sharpen the others.",
        history: "The navigation words are plain Italian: <i>da capo</i> means 'from the head' (the beginning), <i>dal segno</i> 'from the sign' and <i>fine</i> 'end'.",
        what: "<p>The slowest and fastest everyday speeds, sudden changes of speed, more shades of character, the small words (<i>molto, poco, più, meno, con, senza</i>) that combine with the others, and signs for gently detached notes, two minim beats in a bar and bars of rest counted in one.</p>" + vocabulary.listed(2),
        questions: termsAndSigns(2),
      },
      {
        id: "g2-melody", title: "Questions on a melody",
        why: MELODY_WHY,
        exam: "As at Grade 1, five one-mark questions on one printed melody, now with this grade's keys, metres and signs, and a number to find, such as how often a note occurs.",
        what: READ_AN_EXTRACT + "<p>From this grade a key signature can stand for a major key or its <b>relative minor</b>. A minor melody almost always shows the leading note, its raised 7th, as an accidental, so look for it: if it is there, the key is minor; if not, and the melody ends on the major key note, it is major.</p>",
        questions: Q("analysis.extract.g2", "Answer questions on a melody", "notation", "analyse", 2, (rng) => extractQuestion(rng, 2)),
      },
    ],
  },
  {
    grade: 3, title: "Grade 3",
    topics: [
      {
        id: "g3-melodic", title: "The three minor scales",
        why: "Natural minor has no leading note: its 7th sits a whole tone below the tonic, so it lacks the semitone pull into the tonic that makes a cadence sound final. Harmonic minor raises the 7th to get that pull back, which gives the dominant chord its leading note (hence 'harmonic'), but leaves an awkward augmented 2nd between the 6th and 7th. Melodic minor smooths that gap for a tune (hence 'melodic') by raising the 6th too on the way up, then falls back to the natural form on the way down, where no leading note is needed.",
        what: "<p>All three share a key signature; what differs is the <b>6th</b> and <b>7th</b>.</p><p>The exam asks for the <b>harmonic</b> and <b>melodic</b> forms. The natural minor is here because it explains the other two.</p>",
        questions: QM([
          Q("keys.scale.construct.minor.g3", "Write harmonic and melodic minor scales", "keys", "construct", 3, (rng) => scaleBuildQuestion(rng, 3, SCOPE[3].minorScaleForms)),
          Q("keys.minor-scale.melodic-descending", "Check a written melodic minor scale in each direction", "keys", "recognise", 3, melodicMinorQuestion),
          Q("keys.minor-scale.forms", "Tell harmonic and melodic minor scales apart", "keys", "recognise", 3, minorFormQuestion),
        ], [35, 20, 45]),
      },
      {
        id: "g3-keys", title: "Keys up to 4 sharps and flats",
        why: "Each step further round the circle adds one more accidental, and the new one is always in the same place in the scale: a new sharp is the new key's leading note, and a new flat is the new key's 4th. A relative minor starts on its major's 6th, a minor 3rd below the major's tonic, and borrows its signature.",
        what: "<p>All major and minor keys up to <b>four sharps or flats</b>: the majors C, G, D, A, E and F, B♭, E♭, A♭, and the minors A, E, B, F♯, C♯ and D, G, C, F. A minor key takes the key signature of its relative major, a minor 3rd above it.</p><p>Each new key brings its tonic triad and its scale degrees, numbered from the tonic as 1.</p>",
        questions: QM([
          Q("keys.signature.major.g3", "Recognise Grade 3 major key signatures", "keys", "recognise", 3, (rng) => keySignatureQuestion(rng, 3, "major")),
          Q("keys.signature.minor.g3", "Recognise Grade 3 minor key signatures", "keys", "recognise", 3, (rng) => keySignatureQuestion(rng, 3, "minor")),
          Q("keys.degree-number.g3", "Number the degrees of Grade 3 scales", "keys", "recognise", 3, (rng) => degreeNumberQuestion(rng, 3)),
          Q("harmony.tonic-triad.identify.g3", "Identify Grade 3 tonic triads", "harmony", "recognise", 3, (rng) => tonicTriadQuestion(rng, 3)),
          Q("harmony.tonic-triad.construct.g3", "Construct Grade 3 tonic triads", "harmony", "construct", 3, (rng) => buildTonicTriadQuestion(rng, 3)),
          Q("keys.signature.construct.g3", "Write Grade 3 key signatures", "keys", "construct", 3, (rng) => keySignatureBuildQuestion(rng, 3)),
          Q("keys.scale.check.g3", "Check and complete written major and minor scales", "keys", "recognise", 3),
        ], [20, 20, 12, 10, 8, 14, 16]),
      },
      {
        id: "g3-compound", title: "Simple & compound time",
        why: "Whether each beat divides into three or two is what separates 6/8 from 2/4: both have two beats in a bar, but in 6/8 each beat splits into three quavers. How a written metre actually sounds, lilting or marching, still depends on tempo, accent and performance style.",
        history: "Medieval mensural notation called triple division <i>perfect</i> and duple <i>imperfect</i>, and marked them with a full circle and a broken one. That broken circle survives as the C sign for 4/4: it was never a C for 'common time'.",
        what: "<p>In compound time (6/8, 9/8, 12/8) the beat is a dotted note dividing into three; divide the top number by three for the number of beats. Beams and rests are grouped to show those dotted beats.</p>",
        questions: QM([
          Q("rhythm.metre.simple-compound", "Classify simple and compound metre", "rhythm", "recognise", 3, timeClassifyQuestion),
          Q("rhythm.barlines.g3", "Add bar lines in compound time", "rhythm", "construct", 3, (rng) => barlinesQuestion(rng, 3, SCOPE[3].added.timeSignatures)),
          Q("rhythm.beaming.g3", "Beam notes by the beat in compound time", "rhythm", "construct", 3, (rng) => beamingQuestion(rng, 3, SCOPE[3].added.timeSignatures)),
          Q("rhythm.bar-completion.construct.g3", "Fill a bar of compound time with rests that show each beat", "rhythm", "construct", 3, (rng) => completeRestsQuestion(rng, 3)),
        ], (rng) => rng.int(0, 3)),
      },
      {
        id: "g3-upbeat", title: "Music that starts with an upbeat",
        why: "Plenty of melodies begin on a weak beat that leans into a strong one, much as many spoken phrases open with an unstressed word before the first stress. Bar lines mark the strong beats, not where the music happens to start, so the notes before the first strong beat make an incomplete opening bar.",
        what: "<p>An <b>upbeat</b> (also called an <b>anacrusis</b>) is a note or group of notes before the first strong beat. It stands before the first bar line, in a bar shorter than the time signature gives. Count the bars from that first bar line: every full bar after it holds exactly what the time signature says.</p><p>The <b>last bar</b> is usually shortened by the length of the upbeat, so that the upbeat and the last bar add up to one whole bar. A melody in 3/4 that opens with a one-beat upbeat usually ends with a two-beat bar.</p>",
        questions: QM([
          Q("rhythm.upbeat.barlines.g3", "Add bar lines to a melody that starts with an upbeat", "rhythm", "construct", 3, upbeatBarlinesQuestion),
          Q("rhythm.upbeat.complete.g3", "Complete the last bar of a melody that starts with an upbeat", "rhythm", "construct", 3, upbeatCompleteQuestion),
        ], [50, 50]),
      },
      {
        id: "g3-quality", title: "Interval quality",
        why: "Interval numbers count letters, so two 3rds can differ by a semitone: C-E spans four semitones (major), C-E♭ three (minor). Quality names the exact size. 4ths, 5ths and octaves don't come in a major and minor pair the way 3rds do; their usual size is called perfect.",
        history: "'Perfect' and 'imperfect' come from medieval classifications of consonance: the unison, 4th, 5th and octave were the perfect consonances, 3rds and 6ths imperfect. Simple frequency ratios help explain how some of these intervals sound, but how they feel in music also depends on style, timbre, context and learned convention.",
        what: "<p>2nds, 3rds, 6ths and 7ths are major or minor; unisons, 4ths, 5ths and octaves are perfect. A semitone larger than major or perfect is <b>augmented</b>; a semitone smaller than minor or perfect is <b>diminished</b>.</p><p>At this grade every interval is measured up from the key note, in a major key or in the harmonic or melodic form of a minor key. Above a major key note every interval is major or perfect; above a minor one the 3rd is minor, and the 6th and 7th are minor or major depending on the form.</p><p>You can always check by counting semitones. A major 2nd has 2, a minor 3rd 3, a major 3rd 4, a perfect 4th 5, a perfect 5th 7, a minor 6th 8, a major 6th 9, a minor 7th 10, a major 7th 11 and an octave 12.</p>",
        questions: QM([
          Q("intervals.quality.construct.g3", "Construct intervals by quality", "intervals", "construct", 3, (rng) => buildIntervalAboveQuestion(rng, 3)),
          Q("intervals.quality.identify.g3", "Identify interval number and quality", "intervals", "calculate", 3, intervalQuestion),
        ], (rng) => rng.bool(0.3) ? 0 : 1),
      },
      {
        id: "g3-notation", title: "Demisemiquavers, ledger lines & octave transposition",
        why: "Note values halve without end, so the demisemiquaver is just the next rung down. An octave line exists because notes far above or below the staff need stacks of ledger lines that are slow to read; moving the line an octave keeps every letter name and changes only the register.",
        history: "<i>Demisemiquaver</i> stacks two 'halves' onto quaver: <i>demi</i> and <i>semi</i> both mean half, so it is half of half a quaver. <i>8va</i> abbreviates Italian <i>ottava</i>, 'octave'.",
        what: "<p>A <b>demisemiquaver</b> is half a semiquaver: two of them fill one semiquaver, 32 fill a semibreve. The halving just continues. <b>Octave transposition</b> rewrites a melody an octave higher or lower; because an octave is the 'same note' higher, every letter name and interval is kept - only the octave number changes, which is how a part hops between treble and bass clef without ledger-line pile-ups. Notes three <b>ledger lines</b> away are read the same way as nearer ones, counting on two letters per line from the staff.</p>",
        questions: QM([
          Q("rhythm.note-values.demisemiquaver", "Relate demisemiquaver values", "rhythm", "calculate", 3, demisemiquaverValueQuestion),
          Q("rhythm.note-values.construct.g3", "Write demisemiquavers and dotted semiquavers into a bar", "rhythm", "construct", 3, (rng) => fillGapQuestion(rng, 3)),
          Q("notation.transpose.octave", "Transpose notation by an octave", "notation", "calculate", 3, octaveTransposeQuestion),
          Q("notation.rewrite.octave.g3", "Rewrite a melody an octave away in the other clef", "notation", "transcribe", 3, (rng) => rewriteMelodyQuestion(rng, 3)),
          Q("notation.ledger-lines.read.g3", "Read notes up to three ledger lines from the staff", "notation", "recognise", 3, (rng) => ledgerReadQuestion(rng, 3)),
          Q("notation.ledger-lines.construct.g3", "Write notes up to three ledger lines from the staff", "notation", "construct", 3, (rng) => ledgerBuildQuestion(rng, 3)),
        ], [18, 18, 18, 16, 15, 15]),
      },
      {
        id: "g3-terms", title: "Terms & signs",
        why: "Once speed and volume are covered, most new words describe character: whether the music is light or heavy, calm or agitated, simple or majestic, and whether a change comes gradually or <i>subito</i>.",
        history: "Many terms are everyday Italian words: <i>sforzando</i> means 'forcing', <i>pesante</i> 'weighing' and <i>scherzando</i> 'joking', from the same root as the <i>scherzo</i>.",
        what: "<p>Mostly words of character and mood, with the sudden accent <i>sforzando</i> and a few more small words.</p>" + vocabulary.listed(3),
        questions: termsAndSigns(3),
      },
      {
        id: "g3-melody", title: "Questions on a melody",
        why: MELODY_WHY,
        exam: "As at Grades 1 and 2, five one-mark questions on one printed melody, now with this grade's keys, compound metres and interval types.",
        what: READ_AN_EXTRACT + "<p>In <b>compound time</b> the top number divides by 3 and the beat is a dotted note: 6/8 has two dotted-crotchet beats, not six quaver beats. Intervals between the key note and a note above it now take a <b>type</b> as well as a number: major, minor or perfect.</p>",
        questions: Q("analysis.extract.g3", "Answer questions on a melody", "notation", "analyse", 3, (rng) => extractQuestion(rng, 3)),
      },
    ],
  },
  {
    grade: 4, title: "Grade 4",
    topics: [
      {
        id: "g4-degree-names", title: "Technical names of scale degrees",
        why: "Naming a note by its place relative to the tonic, rather than by its letter, works the same in every key, so it describes the note's role. Most names are positional: the dominant is the 5th above the tonic, the subdominant the 5th below it, the mediant halfway (a 3rd) from tonic up to dominant, and the submediant halfway from tonic down to subdominant. The leading note is the one name that describes behaviour: a semitone below the tonic, it leads up into it.",
        history: "<i>Mediant</i> comes from Latin for 'in the middle'. The subdominant ('under-dominant') appears as <i>soudominant</i> in Dandrieu's 1719 treatise on accompaniment, and Rameau took it up in 1726 as the dominant's mirror image a 5th below the tonic.",
        what: "<p>Each degree has a name as well as a number. The subdominant sits a 5th <i>below</i> the tonic (mirroring the dominant a 5th above), and the leading note is only a semitone below the tonic in major and harmonic/melodic (ascending) minor. In natural minor the unraised 7th is a whole tone below the tonic and is called the <i>subtonic</i> instead - it doesn't lean into the tonic the way a true leading note does.</p>",
        questions: Q("keys.scale-degree.names", "Name scale-degree functions", "keys", "recognise", 4, degreeNameQuestion),
      },
      {
        id: "g4-intervals", title: "Intervals by number and quality",
        why: "An interval's <i>number</i> (count the letter names) and its <i>quality</i> (the exact semitone span) are two separate facts. That's why C-E and C-E♭ are both 'thirds' yet sound different: same number, different quality.",
        what: "<p>Count letter names inclusively for the number (C up to E = C,D,E = a 3rd). Then size it: major/minor for 2nds 3rds 6ths 7ths, perfect for unison 4th 5th octave, with augmented/diminished one semitone outside.</p><p>Measure between <i>any</i> two notes of a key, not just up from the tonic, and augmented and diminished intervals appear on their own, above all around the raised 7th of harmonic minor.</p>",
        questions: QM([
          Q("intervals.quality.construct.g4", "Construct Grade 4 intervals", "intervals", "construct", 4, buildG4IntervalQuestion),
          Q("intervals.quality.identify.g4", "Identify Grade 4 intervals", "intervals", "calculate", 4, g4IntervalQuestion),
        ], (rng) => rng.bool(0.3) ? 0 : 1),
      },
      {
        id: "g4-double-acc", title: "Double sharps/flats & enharmonics",
        why: "Every major and minor scale uses each letter name once, so sometimes a note that is already sharp has to be raised again. A scale with G♯ in it that needs the note just below writes F𝄪, not G, because G is taken.",
        what: `<p>A <b>double sharp</b> ${N.glyphBeside("double sharp")} raises a note two semitones; a <b>double flat</b> ${N.glyphBeside("double flat")} lowers it two. Two notes that sound identical but are spelled differently - like F𝄪 and G, or G♯ and A♭ - are <b>enharmonic equivalents</b>. Which spelling you use depends on the key and the musical direction.</p><p>A double sharp or flat lasts until the bar line, like any other sign. One ordinary sign <b>cancels</b> it: a single ♯ turns F𝄪 back into F♯, and a single ♮ makes it F.</p>`,
        questions: QM([
          Q("notation.enharmonic.double-accidentals", "Resolve double accidentals and enharmonics", "notation", "calculate", 4, enharmonicQuestion),
          Q("notation.enharmonic.construct", "Respell notes enharmonically", "notation", "construct", 4, enharmonicBuildQuestion),
          Q("notation.accidentals.cancel-double", "Cancel double sharps and flats", "notation", "recognise", 4, cancelDoubleQuestion),
        ], [40, 30, 30]),
      },
      {
        id: "g4-key-signatures", title: "Keys up to 5 sharps and flats",
        why: "Key signatures aren't arbitrary - they fall straight out of the circle of fifths. Each step clockwise adds one sharp, each step anticlockwise adds one flat, always in a fixed order (FCGDAEB / BEADGCF). That order isn't arbitrary either: each new sharp is a 5th above the previous one (F♯→C♯→G♯→...), and each new flat a 5th below (B♭→E♭→A♭→...). The same interval that generates the keys generates their accidentals.",
        what: "<p>This level covers all major and minor keys up to five sharps and five flats, in the treble, alto and bass clefs, plus harmonic and melodic minor forms.</p>",
        questions: QM([
          Q("keys.signature.g4", "Recognise Grade 4 key signatures", "keys", "recognise", 4, (rng) => keySignatureQuestion(rng, 4)),
          Q("keys.signature.construct.g4", "Write Grade 4 key signatures", "keys", "construct", 4, (rng) => keySignatureBuildQuestion(rng, 4)),
          Q("keys.scale.check.g4", "Check and complete written scales in Grade 4 keys", "keys", "recognise", 4),
        ], [40, 25, 35]),
      },
      {
        id: "g4-alto-clef", title: "The alto (C) clef",
        why: "The viola's range sits between the treble and bass staves, so either of those clefs would need many ledger lines. The alto clef puts middle C on the middle line, which keeps most viola notes on the staff.",
        history: "The clef sign is a stylised letter C. Medieval scribes fixed the pitch of a staff by writing a letter on one of its lines; the treble clef is a stylised G and the bass clef an F. The C clef could sit on different lines for different voices, which is why alto and tenor versions both survive.",
        what: "<p>The alto clef is a <b>C clef</b>: its centre marks <b>middle C (C4)</b>. From there, read up and down in line/space steps just like any clef.</p>",
        questions: QM([
          Q("notation.clef.alto", "Read the alto clef", "notation", "recognise", 4, altoClefQuestion),
          Q("notation.note.construct.alto", "Place notes in the alto clef", "notation", "construct", 4, (rng) => buildNoteQuestion(rng, 4, "alto")),
          Q("notation.rewrite.clef.g4", "Rewrite a melody in or out of the alto clef", "notation", "transcribe", 4, (rng) => rewriteMelodyQuestion(rng, 4)),
        ], [45, 25, 30]),
      },
      {
        id: "g4-time", title: "Time, duplets, double dots & the breve",
        why: "Whether a beat splits in two or in three is what gives a march its stride and a jig its lilt - it's the difference between simple and compound time.",
        history: "The breve's name is Latin <i>brevis</i>, 'short'. In medieval notation it was shorter than the long (<i>longa</i>) and the maxima; as music came to be written in ever shorter values, the breve ended up the longest note still in common use.",
        what: "<p>In <b>simple time</b> (2/4, 3/4, 4/4) each beat divides into two. In <b>compound time</b> (6/8, 9/8, 12/8) each beat is a <i>dotted</i> note that divides into three; the top number divided by three gives the number of beats. The same rules cover the other beat lengths: <b>4/8</b> is four quaver beats, <b>6/4</b> and <b>9/4</b> have dotted-minim beats, and <b>6/16</b>, <b>9/16</b> and <b>12/16</b> have dotted-quaver beats. A <b>dot</b> adds half a note's value, a <b>second dot</b> adds half again. A <b>duplet</b> fits two notes into the time of three; a <b>triplet</b> fits three into the time of two. The <b>breve</b> is the longest common value - twice a semibreve. Each has a rest that lasts as long, and rests take one dot or two just as notes do.</p>",
        questions: QM([
          Q("rhythm.note-values.breve", "Relate the breve and its rest to shorter values", "rhythm", "calculate", 4, breveValueQuestion),
          Q("rhythm.note-values.double-dotted", "Calculate double-dotted notes and rests", "rhythm", "calculate", 4, dottedValueQuestion),
          Q("rhythm.tuplet.duplet", "Recognise duplets", "rhythm", "recognise", 4, (rng) => tupletQuestion(rng, "duplet")),
          Q("rhythm.metre.simple-compound.g4", "Tell simple from compound in Grade 4 time signatures", "rhythm", "recognise", 4, (rng) => timeClassifyQuestion(rng, 4)),
          Q("rhythm.barlines.g4", "Add bar lines in Grade 4 time signatures", "rhythm", "construct", 4, (rng) => barlinesQuestion(rng, 4, SCOPE[4].added.timeSignatures)),
          Q("rhythm.beaming.g4", "Beam notes in Grade 4 time signatures", "rhythm", "construct", 4, (rng) => beamingQuestion(rng, 4, SCOPE[4].added.timeSignatures)),
          Q("rhythm.tuplet.construct.duplet", "Mark duplets", "rhythm", "construct", 4, (rng) => tupletBuildQuestion(rng, "duplet")),
          Q("rhythm.note-values.construct.g4", "Write breves and double-dotted notes into a bar", "rhythm", "construct", 4, (rng) => fillGapQuestion(rng, 4)),
        ], (rng) => rng.int(0, 7)),
      },
      {
        id: "g4-triads", title: "Tonic, subdominant & dominant triads",
        why: "I, IV and V between them contain all seven notes of the scale - which is why so much music is built from just these three chords.",
        what: "<p>A <b>triad</b> stacks two 3rds: a root, a 3rd and a 5th, all in <b>root position</b>. The three primary triads are built on the <b>tonic (I)</b>, <b>subdominant (IV)</b> and <b>dominant (V)</b>. In a minor key they come from the harmonic minor, and I and IV are minor chords. The numerals are capitals either way. Inversions of these chords are a Grade 5 topic.</p>",
        questions: QM([
          Q("harmony.primary-triads.function", "Identify primary-triad functions", "harmony", "recognise", 4, triadFunctionQuestion),
          Q("harmony.primary-triads.construct", "Write primary triads", "harmony", "construct", 4, (rng) => triadBuildQuestion(rng, 4)),
        ], (rng) => rng.bool(0.6) ? 0 : 1),
      },
      {
        id: "g4-ornaments", title: "Ornaments",
        why: "An ornament sign packs a short group of decorating notes into one symbol, so the score stays readable and the player knows which decoration is meant.",
        history: ORNAMENT_HISTORY + " <i>Mordent</i> comes from Italian <i>mordente</i>, 'biting'.",
        what: "<p>An ornament is a sign for a few quick decorating notes. The first four are signs above the note; the others are small <b>grace notes</b> before it: one with a stroke through its stem, one without, or a group.</p>",
        questions: Q("terminology.ornaments.sound", "Recognise ornament signs", "terminology", "recognise", 4, ornamentQuestion),
      },
      {
        id: "g4-chromatic", title: "The chromatic scale",
        why: "Major and minor scales pick seven notes and skip the rest. The chromatic scale skips nothing: it walks all twelve semitones in the octave, the complete palette every other scale is carved from.",
        history: "<i>Chromatic</i> comes from Greek <i>chroma</i>, 'colour'. Ancient Greek theory used it as the name of one of its three kinds of tetrachord (a four-note scale segment).",
        what: "<p>A <b>chromatic scale</b> rises or falls entirely by <b>semitones</b>, so it sounds all twelve different pitches before repeating at the octave. The name is from Greek <i>chroma</i> (colour) - the extra notes 'colour' the plain diatonic scale. The seven notes of a major scale plus these five in-between notes make the full twelve.</p><p>Written out, a chromatic scale must move only by semitones, sound each pitch once before the octave, and put one or two notes on every line and space in turn, missing none out. Either key note can share its line or space with one more note: C C♯ D and B♭ B♮ C are both good starts. The 'harmonic' chromatic scale is one reliable spelling: one note for each key note and the dominant, and two everywhere else, the same way up and down.</p>",
        questions: QM([
          Q("keys.scale.chromatic", "Recognise chromatic-scale spelling", "keys", "recognise", 4, chromaticScaleQuestion),
          Q("keys.scale.chromatic.construct", "Write a chromatic scale", "keys", "construct", 4, chromaticBuildQuestion),
        ], [60, 40]),
      },
      {
        id: "g4-terms", title: "Terms & signs",
        why: "Composers write directions in whatever language they choose, and from the late 19th century many French composers used French, so reading their scores means knowing the French words too.",
        history: "Debussy and Ravel are well-known examples: Debussy's piano preludes are marked in French, such as <i>Très calme et doucement expressif</i>, rather than in Italian.",
        what: "<p>More Italian terms of speed and character, the first <b>French</b> terms, with German to follow at Grade 5, and the string players' directions: plucked or bowed, muted or not, which string to stay on, and which way each bow stroke travels.</p>" + vocabulary.listed(4),
        questions: termsAndSigns(4),
      },
      {
        id: "g4-instruments", title: "Orchestral instruments",
        why: "A passage is usually written for a particular instrument, and knowing the instrument tells you a lot about the part: what family it belongs to, how high or low it sits, and which instruments could share or answer its line.",
        what: "<p>The orchestra's standard instruments fall into four <b>families</b>: <b>strings</b> (violin, viola, cello, double bass), <b>woodwind</b> (flute, oboe, clarinet, bassoon), <b>brass</b> (trumpet, horn, trombone, tuba) and <b>percussion</b> (timpani, side drum, bass drum, cymbals). Within a family the larger instruments sound lower: the violin, flute and trumpet are the highest of their families, and the double bass, bassoon and tuba the lowest.</p><p>Each reads the <b>clef</b> that keeps its usual notes on the stave. The viola reads the alto clef. The violin, flute, oboe, clarinet, trumpet and horn read the treble clef, and the cello, double bass, bassoon, trombone, tuba and timpani normally read the bass clef.</p><p>Percussion is of <b>definite pitch</b> when it sounds notes you can name, like the tuned timpani, and of <b>indefinite pitch</b> when it does not, like the side drum, bass drum and cymbals.</p>",
        hear: instrumentSounds.families(4),
        questions: QM([
          Q("terminology.instruments.passage", "Answer questions on a passage's instrument", "terminology", "recognise", 4, instrumentPassageQuestion),
          Q("terminology.instruments.percussion", "Tell definite from indefinite pitch", "terminology", "recognise", 4, (rng) => percussionPitchQuestion(rng, 4)),
        ], [75, 25]),
      },
      {
        id: "g4-passage", title: "Questions on a melody or passage",
        why: "A part is written for someone to play. Knowing the instrument tells you why the passage sits where it does, which clef it uses and which instruments share its family, and the theory of the grade explains what the player is asked to do.",
        exam: "The section doubles to ten one-mark questions, on a melody or on a passage for a named orchestral instrument (with a question on the instrument itself): mostly numbers to find, such as a count or a bar number, then statements to mark true or false and answers to choose.",
        what: READ_AN_EXTRACT + "<p>A passage is written in the clef its instrument reads, which may be the <b>alto clef</b> for the viola. Degrees now have their <b>technical names</b> (tonic, supertonic, mediant and so on), any two neighbouring notes can be asked as an interval, or counted (how many times the music moves by a perfect 4th), and an <b>ornament</b> sign may appear on a note.</p>",
        questions: Q("analysis.extract.g4", "Answer questions on a melody or passage", "notation", "analyse", 4, (rng) => extractQuestion(rng, 4)),
      },
    ],
  },
  {
    grade: 5, title: "Grade 5",
    topics: [
      {
        id: "g5-key-id", title: "All keys & key identification",
        why: "A key signature lists exactly the notes the key needs, so the key can be read off it. In a sharp key the last sharp is the leading note, a semitone below the major tonic; with two or more flats, the second-to-last flat names the major key. Each signature also stands for a minor key, a minor 3rd below its relative major.",
        what: "<p>All major and minor keys up to <b>six</b> sharps and flats. Recognise a key from its signature, and give the signature of any named key. A minor key borrows the signature of its relative major (a minor 3rd above).</p>",
        questions: QM([
          Q("keys.identify.g5", "Identify all Grade 5 keys", "keys", "recognise", 5, (rng) => keySignatureQuestion(rng, 5)),
          Q("keys.signature.construct.g5", "Write Grade 5 key signatures", "keys", "construct", 5, (rng) => keySignatureBuildQuestion(rng, 5)),
          Q("keys.scale.check.g5", "Check and complete written scales in Grade 5 keys", "keys", "recognise", 5),
        ], [40, 25, 35]),
      },
      {
        id: "g5-intervals", title: "All intervals, compound & inverted",
        why: "An interval's number follows the spelling and its quality gives the exact size, so C-G♯ (augmented 5th) and C-A♭ (minor 6th) sound the same on a piano but are different intervals: they belong to different keys and move differently. Inverted intervals add up to 9, not 8, because the note the two intervals share is counted in both.",
        exam: "Intervals may be in any clef, and a wide one may go by either of its names. You won't be asked to invert one. That skill is an extra, and it doesn't count towards moving up a grade.",
        what: "<p>Name any interval from any note by number and quality, including chromatic intervals such as the <b>augmented 3rd</b>, <b>diminished 6th</b>, <b>augmented 7th</b> and <b>diminished octave</b>. A <b>compound</b> interval is larger than an octave (a 9th, 10th... up to a 15th, two octaves) and takes the quality of the simple interval an octave smaller. It has two names: a major 10th is also a <b>compound major 3rd</b>.</p><p>To <b>invert</b> an interval, move its lower note up an octave: the numbers add to 9 and the quality flips (major↔minor, augmented↔diminished, perfect stays perfect).</p><p>Writing an interval means finding the right letter first (count up the number), then the accidental that gives the quality.</p>",
        questions: QM([
          Q("intervals.quality.g5", "Name all interval qualities", "intervals", "calculate", 5, intervalQualityQuestion),
          Q("intervals.compound", "Name compound intervals", "intervals", "calculate", 5, compoundIntervalQuestion),
          Q("intervals.construct.g5", "Write simple and compound intervals above any note", "intervals", "construct", 5, buildG5IntervalQuestion),
          Q("intervals.inversion", "Invert intervals", "intervals", "calculate", 5, intervalInversionQuestion),
        ], [40, 20, 20, 20]),
      },
      {
        id: "g5-chords", title: "Chords & cadences",
        why: "A Roman numeral names a chord by the scale degree of its root, so the label shows the chord's job in the key (I is home, V the dominant) whatever the key. An inversion changes which note is in the bass, and with it how settled the chord sounds, without changing its name. A cadence is the chord pair at a phrase end: V-I sounds closed partly because the leading note in V rises a semitone to the tonic while the bass moves from dominant to tonic.",
        history: "Roman numerals for chord roots appear in Vogler's writing in 1778 and were popularised by Gottfried Weber in 1817-21, who used capitals for major chords and small letters for minor ones. <i>Cadence</i> comes from Latin <i>cadere</i>, 'to fall'. <i>Plagal</i> is from Greek <i>plagios</i>, 'oblique'; it was the 'Amen' cadence of church music.",
        what: "<p>Identify the triads on <b>I, II, IV and V</b> in root position and first/second inversion. The letter after the numeral gives the position: <b>a</b> is root position, <b>b</b> first inversion and <b>c</b> second inversion, so <b>Vb</b> is V with its 3rd in the bass. The numerals are capitals whatever the kind of chord, as in the exam: in a major key II is minor, and in a minor key, using the harmonic minor, I and IV are minor and II is diminished. Many books write small letters for these, such as ii and iv, and you will meet them from Grade 6. Recognise three cadences in C, G, D and F major: <b>perfect</b> (V-I), <b>plagal</b> (IV-I) and <b>imperfect</b> (ending on V). The <b>interrupted</b> cadence (V-VI) and building the <b>dominant seventh</b> (V7) appear now and then as extras, marked <i>Beyond Grade 5</i>; they do not count toward your Grade 5 level.</p><p>A cadence closes most firmly with both chords in root position, and all the cadences at this grade are shown that way.</p><p>To choose chords for a melody, take each group of notes together. A <b>passing note</b> fills the step between two notes of the chord and need not belong to it. Some groups fit more than one chord, so check that the last two make a cadence.</p>",
        questions: QM([
          Q("harmony.chord.function-inversion", "Identify chord function and inversion", "harmony", "calculate", 5, chordIdQuestion),
          Q("harmony.chord.construct-inversion", "Write chords in root position and inversion", "harmony", "construct", 5, (rng) => triadBuildQuestion(rng, 5)),
          Q("harmony.cadence.identify", "Identify cadence types", "harmony", "recognise", 5, g5CadenceQuestion),
          Q("harmony.cadence.choose-chords", "Choose chords at cadence points", "harmony", "calculate", 5, cadenceHarmonyQuestion),
          Q("harmony.cadence.chords-for-melody", "Choose chords for a melody's cadences", "harmony", "calculate", 5, cadenceMelodyQuestion),
          Q("harmony.cadence.interrupted", "Recognise the interrupted cadence (beyond Grade 5)", "harmony", "recognise", 5, interruptedCadenceQuestion),
          Q("harmony.dominant-seventh.construct", "Construct dominant seventh chords (beyond Grade 5)", "harmony", "construct", 5, (rng) => beyondGrade5(buildDominantSeventhQuestion(rng, SCOPE[5].majorKeys))),
        ], [22, 14, 18, 12, 18, 6, 10]),
      },
      {
        id: "g5-ornaments", title: "Written-out ornaments",
        why: "A single squiggle can stand for a whole flurry of notes. Recognising an ornament from its written-out realisation - and knowing the sign it replaces - lets you read at a glance what a composer wants decorated.",
        what: "<p>The common signs and their realisations: the <b>trill</b> (a long alternation with the note above), the <b>upper</b> and <b>lower mordent</b> (one quick alternation above or below), and the <b>turn</b> (above, main note, below, main note), also called an <b>upper turn</b>. A group of small <b>grace notes</b> runs quickly to the main note. An <b>acciaccatura</b> is a crushed note, over almost at once, and an <b>appoggiatura</b> leans on the main note and takes part of its value, often half. Grade 5 shows the ornament written out within a melody and asks you to name it. The notes above and below come from the key signature.</p>",
        questions: Q("terminology.ornaments.sign", "Name ornaments written out in a melody", "terminology", "recognise", 5, ornamentSignQuestion),
      },
      {
        id: "g5-clefs", title: "The four clefs",
        why: "Each clef puts a different part of the pitch range on the five lines, so each instrument can use the one that keeps its usual notes on the staff. The tenor clef serves the higher notes of the cello, bassoon and trombone, which would otherwise need ledger lines above the bass staff.",
        history: "All four come from one idea: medieval scribes wrote a letter on a staff line to fix its pitch, and the G, F and C clefs are those letters stylised over centuries. The C clef could be placed on whichever line suited a voice, which is why it survives in two positions, alto and tenor.",
        what: "<p>The <b>tenor clef</b> is a C clef centring middle C on the <b>fourth line up</b> (used for higher cello, bassoon and trombone passages). With the alto clef (middle C on the centre line) you can now read all four common clefs, and compare a melody rewritten from one clef to another at the same pitch or an octave or two away.</p>",
        questions: QM([
          Q("notation.clefs.four", "Read treble, bass, alto and tenor clefs", "notation", "recognise", 5, fourClefQuestion),
          Q("notation.clefs.octave-rewrite", "Recognise a melody rewritten in another clef", "notation", "recognise", 5, clefRewriteQuestion),
          Q("notation.rewrite.clef.g5", "Rewrite a melody in or out of the tenor clef", "notation", "transcribe", 5, (rng) => rewriteMelodyQuestion(rng, 5)),
        ], [45, 25, 30]),
      },
      {
        id: "g5-transposition", title: "Transposition",
        why: "A transposing part is written so that the same written note always takes the same fingering, whatever size the instrument is. A player can switch between B♭ and A clarinets, or between different saxophones, without relearning; working out the gap between written and sounding pitch is the composer's or arranger's job.",
        history: "18th-century natural horns and trumpets had no valves and could play only the notes of one harmonic series. To change key the player swapped a crook, a length of tubing that changed the instrument's pitch, and the part was written as if in C. Clarinettists did the same job by switching between instruments in C, B♭ and A. Valves and keywork removed most of the need, but the notation stayed.",
        what: "<p>Transpose a melody by a named interval, up or down. Know the common transposing instruments: instruments <b>in B♭</b> sound a major 2nd lower than written, <b>in A</b> a minor 3rd lower, <b>in F</b> a perfect 5th lower. To sound a given concert pitch you write that interval <i>higher</i>.</p>",
        questions: QM([
          Q("notation.transpose.instrument", "Transpose for common instruments", "notation", "calculate", 5, transposeInstrumentQuestion),
          Q("notation.transpose.interval", "Transpose notes by a named interval", "notation", "calculate", 5, transposeIntervalQuestion),
          Q("notation.transpose.melody", "Rewrite a melody for a transposing instrument", "notation", "transcribe", 5, transposeMelodyQuestion),
        ], (rng) => rng.int(0, 2)),
      },
      {
        id: "g5-terms", title: "Foreign terms & signs",
        why: "Directions are written in whatever language the composer chooses, so a working vocabulary needs Italian plus the French and German that many 19th- and 20th-century composers used.",
        history: "Italian is the default because opera, the sonata and the concerto took shape in Italy in the 17th and early 18th centuries, and Italian musicians worked all over Europe. Later composers sometimes chose their own language: Beethoven gave German tempo markings in his Piano Sonata Op. 101 (1816), which a reviewer at the time took as a sign of a German-minded style.",
        what: "<p>The dying-away dynamics, more Italian terms of character, the first <b>German</b> terms, and the pianist's directions: the two pedals, which hand takes a note, and the spread chord.</p>" + vocabulary.listed(5),
        questions: termsAndSigns(5),
      },
      {
        id: "g5-instruments", title: "Instruments & voices",
        why: "The families group instruments by how they make sound: a vibrating string, a reed or an air edge, the player's lips, or something struck or shaken. That shapes each instrument's tone and range, and scores list the families in a fixed order so a reader always knows where to look.",
        history: "The voice names are older than the modern voice types. <i>Tenor</i> is from Latin <i>tenere</i>, 'to hold': in medieval music the tenor part held the main melody. <i>Alto</i> is Latin <i>altus</i>, 'high', meaning higher than the tenor. <i>Soprano</i> is from Italian <i>sopra</i>, 'above'.",
        what: "<p>The four families - <b>strings, woodwind, brass, percussion</b> - how each produces its sound, and the clef each instrument reads. Grade 5 adds the <b>harp</b>, <b>piccolo</b>, <b>cor anglais</b> and <b>piano</b>, and more percussion: the <b>triangle, tambourine, castanets</b> and <b>tam-tam</b> (indefinite pitch) and the <b>xylophone, marimba, glockenspiel, vibraphone, celesta</b> and <b>tubular bells</b> (definite pitch). The harp, piano, marimba and celesta read from two staves.</p><p>Reed instruments use a <b>single reed</b> (clarinet) or a <b>double reed</b> (oboe, cor anglais, bassoon). A <b>transposing</b> instrument sounds a different note from the one written: the clarinet and trumpet are usually in B♭, the horn and cor anglais in F.</p><p>The six standard voices from highest to lowest: <b>soprano, mezzo-soprano, alto, tenor, baritone, bass</b>.</p><p class=\"muted text-small\"><b>What defines the families?</b> Strings are bowed or plucked (the vibrating string is the source). Woodwind produce sound by a reed (oboe, clarinet, bassoon, saxophone) or an edge-tone across a hole (flute, piccolo) - the material doesn't matter, which is why the saxophone is woodwind despite being metal. Brass use the player's vibrating lips against a cup mouthpiece (trumpet, horn, trombone, tuba). Percussion are struck or shaken.</p>",
        hear: instrumentSounds.families(5),
        questions: Q("terminology.instruments-voices", "Classify instruments and voices", "terminology", "recognise", 5, instrumentQuestion),
      },
      {
        id: "g5-irregular", title: "Irregular metres & divisions",
        why: "Not every bar splits evenly: a top number of 5 or 7 won't divide into neat 2s or 3s, so the beats fall into unequal groups - the off-kilter drive of a Balkan dance or 'Take Five'. And not every beat splits evenly either: note values only ever halve, so five or seven notes to a beat need a number written over them.",
        history: "These metres have long histories in Balkan, Turkish and other performance traditions. They became prominent in twentieth-century Western concert music through composers including Bartók and Stravinsky, but that reception history is not their origin.",
        what: "<p><b>Unequal</b> (often called irregular, asymmetric or additive) metres such as <b>5/4, 7/4, 5/8 and 7/8</b> combine longer and shorter beats or pulse groups - 5/8 may be 3+2 or 2+3, while 7/8 may be 2+2+3 or another ordering. Beaming, accents and performance tell you which grouping applies.</p><p>A beat can also be split irregularly. A <b>quintuplet</b> or <b>sextuplet</b> fits 5 or 6 equal notes into the time of <b>4</b> of the same value, marked with the number over the group: five semiquavers in the time of a crotchet, say.</p>",
        questions: QM([
          Q("rhythm.metre.irregular", "Interpret irregular metres", "rhythm", "calculate", 5, irregularTimeQuestion),
          Q("rhythm.tuplet.irregular", "Calculate irregular divisions", "rhythm", "calculate", 5, irregularDivisionQuestion),
          Q("rhythm.barlines.g5", "Add bar lines in irregular metres", "rhythm", "construct", 5, (rng) => barlinesQuestion(rng, 5, SCOPE[5].added.timeSignatures)),
          Q("rhythm.beaming.g5", "Beam Grade 5 metres, irregular bars in groups of 2 and 3", "rhythm", "construct", 5, (rng) => gradeBeamingQuestion(rng, 5)),
          Q("rhythm.tuplet.construct.irregular", "Mark irregular divisions", "rhythm", "construct", 5, (rng) => tupletBuildQuestion(rng, rng.pick(SCOPE[5].added.tuplets))),
        ], (rng) => rng.int(0, 4)),
      },
      {
        id: "g5-passage", title: "Questions on a piano piece or passage",
        why: "Theory exists to explain real music. A passage brings every grade's material together on one page, and noticing things across it, such as a rhythm that comes back or the highest point of a phrase, is how a player starts to see its shape rather than just its notes.",
        exam: "Ten one-mark questions on a short piano piece or a passage for an orchestral instrument, testing general musical observation as well as the grade's theory: mostly statements to mark true or false, with numbers to find and answers to choose, including which instrument could play part of a piano piece.",
        what: READ_AN_EXTRACT + "<p>Piano music sits on two staves joined by a brace: the right hand reads the upper, usually treble, the left hand the lower, usually bass. Notes struck together line up vertically, so an interval between the hands is read from one stave to the other, and is often more than an octave (a <b>compound</b> interval). To say whether an instrument could play a phrase at the same pitch, find the phrase's lowest and highest notes and compare them with the instrument's range: a violin cannot go below the G below middle C, and a double bass or tuba rarely rises far above middle C. A cello, bassoon or trombone part may move into the <b>tenor clef</b> for its higher notes. Look across the passage as well as at single notes: which bar repeats a rhythm, where the highest note falls, what the signs ask for. Any key up to six sharps or flats, and any metre of the grade, may appear.</p>",
        questions: Q("analysis.extract.g5", "Answer questions on a piano piece or passage", "notation", "analyse", 5, (rng) => extractQuestion(rng, 5)),
      },
    ],
  },
  {
    grade: 6, title: "Grade 6",
    topics: [
      {
        id: "g6-triads", title: "Triads on every degree",
        why: "Every degree of the scale can carry a triad, and its quality comes from the scale itself. In a major key the pattern is always the same: major on 1, 4 and 5, minor on 2, 3 and 6, diminished on 7. In a minor key the 6th and 7th degrees can be raised, so several degrees have two triads to choose from.",
        what: "<p>A major key has <b>I, ii, iii, IV, V, vi</b> and <b>vii°</b>. A minor key usually has <b>i, ii°, III, iv, V, VI</b>, and either <b>VII</b> or, on the raised 7th, <b>vii°</b>. The harmonic and melodic scales also give <b>III+</b>, <b>ii</b>, <b>IV</b>, <b>v</b> and <b>vi°</b>.</p><p>Up to Grade 5 every numeral is a capital. From here the numeral shows the kind of chord too: capitals are major chords and small letters minor; ° marks a diminished chord and + an augmented one. Any of them may be in root position (<b>a</b>), in first inversion (<b>b</b>) or in second inversion (<b>c</b>).</p>",
        questions: Q("harmony.chord.function-inversion.g6", "Identify a triad on any degree", "harmony", "calculate", 6, triadInKeyQuestion),
      },
      {
        id: "g6-figured-bass", title: "Figured bass & inversions",
        why: "The figures count intervals above the bass, so a bass line plus a few numbers fixes the whole chord and its inversion without writing out every part.",
        history: "It comes from Baroque continuo practice (c.1600-1750): keyboard and lute players improvised the harmony from a bass line and these figures, while the composer wrote out the melody and the bass.",
        what: "<p>The figures count intervals above the bass. A triad: <b>5/3</b> (root), <b>6</b> (first inversion), <b>6/4</b> (second inversion). A 7th chord: <b>7</b>, <b>6/5</b>, <b>4/3</b>, <b>4/2</b> for its four positions.</p><p>Each interval follows the key signature unless the figure has a sign. A ♯, ♭ or ♮ after a number, as in 6♯, changes that note. A sign <b>on its own</b>, with no number, belongs to the <b>3rd</b> above the bass, so V in a minor key usually carries a lone ♯ or ♮ for its raised leading note.</p>",
        questions: QM([
          Q("harmony.figured-bass.positions", "Decode figured-bass positions", "harmony", "calculate", 6, figuredBassQuestion),
          Q("harmony.figured-bass.in-key", "Match figures, with their signs, to chords in a key", "harmony", "calculate", 6, figuresForChordsQuestion),
          Q("harmony.dominant-seventh.positions", "Identify dominant seventh positions", "harmony", "calculate", 6, dominant7thQuestion),
        ], [30, 45, 25]),
      },
      {
        id: "g6-chords", title: "Dominant & supertonic 7ths",
        why: "The dominant 7th holds two notes that each lie a semitone from a note of the tonic chord. In C major it is G-B-D-F: B, the leading note, rises to C, and F, the 7th, falls to E. Those two semitone steps, a tritone apart and moving inward, are why V7 resolves so firmly onto I.",
        what: "<p><b>V7</b> adds a minor 7th above the dominant triad (e.g. G-B-D-F in C major). The tritone between the 3rd and 7th of the chord (B-F) resolves inward, to the tonic and the 3rd of I. It has four positions - root position plus three inversions (V7, V7b, V7c, V7d). The <b>supertonic 7th (ii7)</b> commonly precedes V; at Grade 6 it appears in root position (figure 7) and first inversion (figure 6/5). In a minor key its triad is diminished, so the chord is half-diminished, <b>iiø7</b> (B-D-F-A in A minor).</p>",
        questions: QM([
          Q("harmony.dominant-seventh.identify", "Identify dominant seventh chords", "harmony", "recognise", 6, dominant7thNotationQuestion),
          Q("harmony.supertonic-seventh.identify", "Identify supertonic seventh chords", "harmony", "recognise", 6, supertonic7thQuestion),
        ], (rng) => rng.bool() ? 0 : 1),
      },
      {
        id: "g6-cadences", title: "Cadences in every key",
        why: "The four cadences rest on the same degrees in every key, so the bass usually settles which one you have. Before a cadence, holding the dominant in the bass and letting a 6th and 4th fall onto V puts off the chord everyone is waiting for, which makes its arrival stronger.",
        what: "<p>The cadences are <b>perfect</b> (V-I), <b>plagal</b> (IV-I), <b>imperfect</b> (ending on V) and <b>interrupted</b> (V-vi). In a minor key they are V-i, iv-i, ending on V, and V-VI, where V keeps its raised leading note. V may have its 7th.</p><p>The <b>cadential 6/4</b> is chord Ic leading to V over the same bass note, the dominant: the 6th falls to a 5th and the 4th to a 3rd. It is figured <b>6/4 - 5/3</b>, or in a minor key 6/4 - 5/♯ or 6/4 - 5/♮, and it stands on a stronger beat than the V that follows.</p>",
        questions: QM([
          Q("harmony.cadence.identify.g6", "Identify cadences in any key", "harmony", "recognise", 6, cadenceInKeyQuestion),
          Q("harmony.cadence.six-four", "Recognise and figure the cadential 6/4", "harmony", "recognise", 6, cadentialSixFourQuestion),
        ], [55, 45]),
      },
      {
        id: "g6-part-writing", title: "Writing chords in four parts",
        why: "Each part, sung or played, needs a line that makes sense by itself, and together the lines have to make the chord. Most of the rules protect one or the other: smooth lines, and four parts that can be heard as four.",
        history: "Four-part writing for soprano, alto, tenor and bass is the texture of the Lutheran chorale, and Bach's chorale harmonisations have long been the standard model for it.",
        exam: "You are given a bass of about four bars and told which chords to write above it, in four parts for voices or for keyboard, whichever you like. Here the chords are always shown by figures.",
        what: "<p>For voices, the four parts are <b>soprano</b> and <b>alto</b> on the treble stave and <b>tenor</b> and <b>bass</b> on the bass stave. Stems go up for soprano and tenor, down for alto and bass.</p>"
          + "<p><b>Each chord.</b> A triad has three notes for four parts, so one is doubled: usually the <b>root</b>, or the <b>5th</b> when it is in the bass of a 6/4. Never double the <b>leading note</b>. A perfect 5th may be left out if it has to be, but not the root or 3rd. Keep soprano and alto, and alto and tenor, within an octave of each other. The tenor can be any distance from the bass. The parts must not cross.</p>"
          + "<p><b>Between chords.</b> Keep a note that both chords share, and move the others as little as you can. No two parts may move from one <b>perfect 5th</b> to another, or from one <b>octave</b> to another. These are <b>parallel</b> or <b>consecutive</b> 5ths and octaves. The leading note in V or vii° <b>rises</b> to the tonic, though in an inner part it may fall instead. In a minor key, avoid the <b>augmented 2nd</b> between the 6th and the raised 7th.</p>"
          + "<p><b>For keyboard.</b> The left hand has the bass and the right hand the other three, called here the <b>top</b>, <b>middle</b> and <b>lower</b> parts. They go on the treble stave: the top part with its stems up, the other two sharing stems that go down. They have to fit under one hand, so the lowest and highest notes are no more than an <b>octave</b> apart. The parts have no set ranges. The rules for doubling, and for moving between chords, are the same.</p>"
          + "<p>There are many good answers. Yours is marked on the rules, not against one model.</p>",
        questions: QM([
          Q("harmony.four-part.faults", "Find the fault in four-part writing", "harmony", "recognise", 6, partWriting.faultQuestion),
          Q("harmony.four-part.chord", "Write one chord in four parts", "harmony", "construct", 6, partWriting.chordQuestion),
          Q("harmony.four-part.join", "Join two chords in four parts", "harmony", "construct", 6, partWriting.joinQuestion),
          Q("harmony.four-part.passage", "Write four parts above a figured bass", "harmony", "construct", 6, partWriting.passageQuestion),
          Q("harmony.four-part.keyboard", "Write for keyboard above a figured bass", "harmony", "construct", 6, partWriting.keyboardQuestion),
          Q("harmony.four-part.whole", "Write four parts above a four-bar bass", "harmony", "construct", 6, partWriting.wholeQuestion),
        ], [25, 15, 20, 15, 10, 15]),
      },
      {
        id: "g6-non-chord", title: "Melodic decoration",
        why: "Melodies move by step far more than chords change, so notes between or around the chord notes are unavoidable. Naming them by how they are approached and left tells you whether a clash is a passing colour or a deliberate tension that resolves.",
        history: "Several names describe the gesture: <i>appoggiatura</i> is from Italian <i>appoggiare</i>, 'to lean', and <i>échappée</i> is French for 'escaped'.",
        what: "<p><b>Passing notes</b> step on from one chord note to another. They are <b>accented</b> on a strong beat, <b>unaccented</b> elsewhere. <b>Auxiliary notes</b> step away and back: <b>diatonic</b> if they are in the key, <b>chromatic</b> if not.</p><p>An <b>appoggiatura</b> is reached by leap and left by step, on the beat. An <b>anticipation</b> sounds a note of the next chord early. A <b>changing note</b>, or <b>échappée</b>, leaves by step, then leaps the other way.</p><p>Some books call a pair of notes, one either side of the chord note, <i>changing notes</i> too. A <b>grace note</b> is easier to spot: it is printed small, as you met with ornaments.</p>",
        questions: Q("harmony.non-chord-notes", "Identify melodic decoration", "harmony", "recognise", 6, decorationGenerators.decorationQuestion),
      },
      {
        id: "g6-ornaments", title: "Playing ornaments",
        why: "A sign says which ornament to play, but the notes come from the key and the main note. Working them out is what turns the sign into music.",
        what: "<p>Start from the <b>main note</b>, the one the sign is on. The notes above and below it follow the key signature, unless a small ♯, ♭ or ♮ is printed with the sign. One printed above the sign changes the upper note, and one below it the lower note.</p><p>The written-out notes must add up to the value of the main note. The <b>inverted turn</b> is new: it starts with the note below, where a turn starts with the note above.</p><p>There is often more than one good way to play an ornament, and custom has varied with time and place. The answers here are common ones.</p>",
        questions: Q("terminology.ornaments.realise", "Work out how an ornament is played", "terminology", "transcribe", 6, realiseOrnamentQuestion),
      },
      {
        id: "g6-devices", title: "Sequences, pedals and imitation",
        why: "Composers make a lot from a little. Once you can see a figure come back higher, slower or in another part, a page of notes becomes a few ideas and what is done with them.",
        what: "<p>Look first at the <b>tune</b>. A <b>sequence</b> repeats a figure higher or lower in the same part. <b>Imitation</b> passes it to another part. <b>Augmentation</b> makes its notes longer, and <b>diminution</b> shorter. <b>Syncopation</b> puts longer or stressed notes off the beat.</p><p>Then look at the <b>bass</b>. If one note stays while the chords change, it is a <b>pedal</b>: a <b>tonic pedal</b> on the key note, or a <b>dominant pedal</b> on the 5th. If a pattern of chords comes again higher or lower, it is a <b>harmonic sequence</b>.</p>",
        questions: QM([tuneDevices(6), passageFeatures(6, "Recognise pedals and harmonic sequences")], [55, 45]),
      },
      {
        id: "g6-instruments", title: "Reading an orchestral score",
        why: "Scores were printed for players in many countries, so the names down the left-hand side may be in Italian, French or German. The short directions over the notes tell players who plays, and how.",
        what: "<p>Learn each instrument's name in <b>Italian</b>, <b>French</b> and <b>German</b>. Many look like the English, so give most time to those that don't, such as <i>Bratsche</i> (viola), <i>hautbois</i> (oboe) and <i>Posaune</i> (trombone). The full list is in the Library, and in the step by step lesson.</p><p>Directions such as <b>a2</b>, <b>div.</b> and <b>unis.</b> say how players on one stave share the notes. Others are signs, such as strokes through a stem or a line between two notes.</p>",
        questions: QM([directions(6), instrumentNames(6)], [50, 50]),
      },
      {
        id: "g6-modulation", title: "Principles of modulation",
        why: "Closely related keys have key signatures that differ by one sharp or flat at most, so they share most of their notes and several of their chords. A pivot chord that belongs to both keys lets the change happen smoothly, and the new key's dominant 7th then confirms it.",
        what: "<p>Music most often modulates to <b>closely related keys</b>: the <b>dominant</b> (a 5th above), the <b>subdominant</b> (a 4th above), the <b>relative minor</b> or <b>relative major</b>, and the relatives of the dominant and subdominant. From a minor key, the related dominant and subdominant keys are minor.</p><p>From a major key, a <b>raised 4th</b> points to the dominant, a <b>flattened 7th</b> to the subdominant and a <b>raised 5th</b> to the relative minor. From a minor key, take care: a raised 7th, and a raised 6th on the way up to it, belong to the home key and show no change. A <b>raised 4th</b> points to the dominant minor and a <b>raised 3rd</b> to the subdominant minor. A move to the relative major brings no new note, but the raised 7th drops back to its ordinary form. </p><p>The other related keys have signs of their own. From C major, C♯ points to D minor and D♯ to E minor. From A minor, B♭ points to F major, and F♯ to G major when G stays natural. In every case, look for the new key's V7 and a cadence to be sure.</p><p>A <b>pivot chord</b> belongs to both keys and has a function in each: C-E-G is III in A minor and I in C major.</p>",
        questions: Q("harmony.modulation.principles", "Analyse closely related modulations", "harmony", "calculate", 6, modulationQuestion),
      },
      {
        id: "g6-terms", title: "Terms in three languages",
        why: "A direction is often a phrase rather than a single word, and the small words decide what it means: <i>sans</i>, <i>nicht</i> or <i>non</i> turns an instruction round, and <i>très</i>, <i>etwas</i> or <i>tanto</i> sets how far to go.",
        what: "<p>More Italian words of character and pace, and the short French and German words that build longer directions: with and without, very and rather, a and not. Read a phrase one word at a time: <i>nicht zu schnell</i> is 'not too fast', <i>très doux</i> 'very sweetly'.</p>" + vocabulary.listed(6),
        questions: termsAndSigns(6),
      },
      {
        id: "g6-harmony-write", title: "Harmonising a melody",
        why: "Choosing chords for a melody puts the separate rules together: each chord must suit the melody notes over it, and the progression must lead convincingly to the cadence. There are many good answers.",
        exam: "You are given a melody of about eight bars. You either name chords to go with it, in any standard way, or write a bass for it with figures. Here you can do either: the buttons above the music change from one to the other, and both follow the same rules of harmony.",
        what: "<p><b>Start at the cadences.</b> Find where each phrase ends, and choose the last two chords there first: <b>V - I</b> or <b>IV - I</b> at the end of the melody, and often a chord leading to <b>V</b> halfway. The last chord of all is the tonic in root position.</p>"
          + "<p><b>Fit the notes.</b> A chord should have the main melody notes over it. A note that moves by step between two others can be a <b>passing</b> or <b>auxiliary</b> note, and need not belong.</p>"
          + "<p><b>Lead somewhere.</b> <b>ii</b> and <b>IV</b> go well to <b>V</b>, and <b>V</b> to <b>I</b> or <b>vi</b>. Moving back from V to IV or ii is weaker. Use <b>vii°</b> in first inversion.</p>"
          + "<p><b>Mind the bass.</b> Its position decides the bass note, so inversions make a smoother line. Bass and melody must not move in <b>parallel 5ths</b> or <b>octaves</b>, or both have the <b>leading note</b>. A <b>6/4</b> needs a reason: before V at a cadence, or with a bass that passes by step or stays still. The 7th in the bass of <b>V7d</b> falls a step, to <b>Ib</b>.</p>"
          + "<p><b>If you write the bass</b>, each note needs figures only where its chord is not a root position triad: <b>6</b> for first inversion, <b>6/4</b> for second, and <b>7</b>, <b>6/5</b>, <b>4/3</b> or <b>4/2</b> for a 7th chord. In a minor key, V needs a sign for the raised leading note, even in root position. You also choose the octave of each note, so keep the bass below the melody and avoid wide leaps.</p>"
          + "<p>Your answer is marked on these rules, not against one model.</p>",
        questions: QM([
          Q("harmony.melody.missing-chord", "Find the chord that fits a melody", "harmony", "analyse", 6, harmonise.fitQuestion),
          Q("harmony.melody.cadence", "Choose the last three chords for a melody", "harmony", "construct", 6, harmonise.cadenceQuestion),
          Q("harmony.melody.phrase", "Choose chords for a four-bar phrase", "harmony", "construct", 6, harmonise.phraseQuestion),
          Q("harmony.melody.whole", "Choose chords for an eight-bar melody", "harmony", "construct", 6, harmonise.melodyQuestion),
        ], [30, 25, 25, 20]),
      },
      {
        id: "g6-melody-write", title: "Composing a melody",
        why: "A melody holds together when its parts answer one another. A phrase that stops on an open note leaves a question, the next phrase can answer it, and a rhythm that comes back tells the ear that both belong to one tune.",
        exam: "You choose one of the instruments offered, and continue a given opening to make a melody of eight to ten bars. It may have to move to a related key. Guides to the exam advise adding dynamics and articulation too. Here the instrument is chosen for you, and you write eight bars.",
        what: "<p><b>Plan first.</b> Eight bars usually make two phrases of four. Decide where each comes to rest: the first often stops on a note of <b>V</b>, or closes in a new key, and the second closes on the <b>key note</b>. Choose a place for one <b>highest note</b>, often about two thirds of the way through.</p>"
          + "<p><b>Use the opening.</b> Bring back its rhythm, or its shape higher or lower. The second phrase can start just like the first.</p>"
          + "<p><b>Changing key.</b> With no chords underneath, the melody has to show the new key by itself. Use the note that the new key has and the old one doesn't, then close on the new key note. In the second phrase, use the old form of that note again to come home.</p>"
          + "<p><b>Think of the player.</b> Stay in a comfortable range, move mostly by step with a few leaps, and turn back after a wide one. Leave a wind player somewhere to breathe.</p>"
          + "<p>Practice checks what can be checked: the bars, the range, and closing in the right keys. It then offers advice, and a list to judge your own melody by. No one melody is the answer.</p>",
        questions: QM([
          Q("harmony.compose.continuation", "Find the ending that closes in a key", "harmony", "analyse", 6, composeGenerators.continuationQuestion),
          Q("harmony.compose.answer", "Write a four-bar answer to a phrase", "harmony", "construct", 6, composeGenerators.answerQuestion),
          Q("harmony.compose.modulation", "Take a melody to a new key", "harmony", "construct", 6, composeGenerators.moveQuestion),
          Q("harmony.compose.whole", "Compose an eight-bar melody from its opening", "harmony", "construct", 6, composeGenerators.wholeQuestion),
        ], [30, 25, 25, 20]),
      },
      {
        id: "g6-score", title: "Reading a score",
        why: "A score shows everything at once: who has the tune, who supports it and how the harmony moves. Reading it well means knowing where to look, and what each stave really sounds.",
        exam: "You answer questions on a printed score, such as a string quartet, a piano piece, a song, or an orchestra of up to ten staves. They ask about intervals, transposing instruments, harmony, phrases, texture, style and the likely composer. The questions here are on eight bars, or four for an orchestra.",
        what: SCORE_FIRST
          + "<p><b>Transposing instruments</b> don't sound as written. A clarinet in B♭ sounds a major 2nd lower, a clarinet in A a minor 3rd lower, and a horn in F a perfect 5th lower. A double bass sounds an octave lower. Work out what both notes sound before you name the interval between two parts.</p>"
          + "<p><b>To name a chord</b>, collect the notes that sound on that beat from every stave, put them in 3rds, and look at the lowest for the inversion. <b>To name a key</b>, find its leading note and its tonic chord.</p>"
          + "<p><b>Texture</b> is how the parts fit together. Look for who has the tune, who doubles it, and who plays repeated or held notes underneath. <b>Style</b> shows in the instruments used as well as the notes.</p>"
          + "<p>Each set ends with a question that has more than one good answer. Answer it in your own words, then judge it against the points shown. It isn't marked.</p>",
        questions: Q("analysis.score.g6", "Answer questions on a score", "harmony", "analyse", 6, (rng) => scoreQuestion(rng, 6)),
      },
    ],
  },
  {
    grade: 7, title: "Grade 7",
    topics: [
      {
        id: "g7-chromatic", title: "Chromatic chords",
        why: "The diminished 7th is built entirely from minor 3rds, so it divides the octave into four equal parts: there are only three different ones, and each can resolve into several keys, which makes it a useful pivot. The Neapolitan replaces the supertonic chord with a major chord on the flattened 2nd, whose ♭2 falls to the leading note when it moves to V.",
        history: "The name <i>Neapolitan</i> conventionally links the chord to the opera composers of early 18th-century Naples, such as Alessandro Scarlatti and Pergolesi, who used it often. The chord is older: it already appears in Carissimi, Corelli and Purcell. The name's exact origin is uncertain.",
        what: "<p>The <b>diminished 7th</b> stacks minor 3rds and is highly unstable. The <b>Neapolitan 6th</b> is a major triad on the <i>flattened</i> supertonic (♭II), almost always in first inversion, used to approach the dominant. Plus secondary (non-dominant) 7th chords.</p>",
        questions: Q("harmony.chromatic-chords.g7", "Identify diminished sevenths and Neapolitan sixths", "harmony", "recognise", 7, chromaticChordQuestion),
      },
      {
        id: "g7-secondary-sevenths", title: "Secondary 7th chords",
        why: "Add another 3rd on top of any triad in the key and you get a 7th chord. The added 7th is a dissonance that wants to fall by step, so these chords push forward to the next chord, as in ii7-V7-I. 'Half-diminished' means only the triad is diminished: the 7th above the root is minor, not diminished as in a full diminished 7th.",
        what: "<p>The diatonic 7ths of a major key: <b>Imaj7</b> and <b>IVmaj7</b> (major 7ths); <b>ii7, iii7, vi7</b> (minor 7ths); <b>V7</b> (dominant 7th); and <b>viiø7</b> (half-diminished). Each has four positions, figured <b>7, 6/5, 4/3, 4/2</b> like any 7th chord.</p>",
        questions: Q("harmony.secondary-sevenths", "Identify secondary seventh chords", "harmony", "calculate", 7, secondarySeventhQuestion),
      },
      {
        id: "g7-figured-bass", title: "Suspensions in figured bass",
        why: "Reading the figures for suspensions (4-3, 7-6, 9-8) lets you follow - and realise - the expressive clashes that drive Baroque and Classical part-writing.",
        what: "<p>A suspension is figured by the dissonance resolving to the consonance: <b>4-3</b>, <b>7-6</b>, <b>9-8</b>. The first figure is the held, clashing note; the second is its stepwise resolution. Most of the other c.1620-1790 bass figures give the inversions of triads and 7th chords.</p>",
        questions: QM([
          Q("harmony.figured-bass.suspensions", "Decode figured-bass suspensions", "harmony", "calculate", 7, suspensionQuestion),
          Q("harmony.figured-bass.g7", "Decode figured bass in a key", "harmony", "calculate", 7, figuredBassInKeyQuestion),
        ], (rng) => rng.bool() ? 0 : 1),
      },
      {
        id: "g7-devices", title: "False relations, inversion and the Tierce de Picardie",
        why: "Each of these is a small surprise: a tune turned upside down, two parts that disagree about a note, or a minor piece that ends in the major.",
        what: "<p><b>Inversion</b> turns a figure upside down: where it rose it now falls, by the same number of steps. This is different from the inversion of a chord.</p><p>A <b>false relation</b> is a note in one part contradicted by another part, such as C in the soprano and then C♯ in the bass. If the same part moved from C to C♯, it would not be one.</p><p>A <b>Tierce de Picardie</b> is a major tonic chord at the end of music in a minor key. Its 3rd is a semitone higher than the key gives.</p>",
        questions: QM([tuneDevices(7), passageFeatures(7, "Recognise false relations and the Tierce de Picardie")], [35, 65]),
      },
      {
        id: "g7-enharmonic", title: "Enharmonic triads",
        why: "C♯ major and D♭ major are the same three keys on a piano. Composers choose the spelling that suits the key they are in or going to, so the same chord can look quite different a few bars later.",
        what: "<p>Two chords are <b>enharmonic equivalents</b> if they sound the same but are spelled differently. First name the chord you see: put its notes in 3rds and find the root. Then give the root its other name and keep the quality, major or minor.</p>",
        questions: Q("harmony.triad-respelling", "Find the enharmonic equivalent of a triad", "harmony", "calculate", 7, enharmonicTriadQuestion),
      },
      {
        id: "g7-instruments", title: "More of the orchestral score",
        why: "Later scores ask players for more colours, and for less common instruments. They also name notes in their own language, which matters when a horn or a drum has to be in the right key.",
        what: "<p>String players may be asked for <b>harmonics</b>, or to move the bow to a different place: <i>sul tasto</i>, <i>sul ponticello</i>. The French or German words may be used too.</p><p>In <b>German</b>, H is B and B is B♭. In <b>French</b> and <b>Italian</b>, notes are <i>do, re</i> (<i>ré</i> in French)<i>, mi, fa, sol, la, si</i>.</p>",
        questions: QM([
          directions(7),
          instrumentNames(7),
          Q("terminology.note-names", "Read German, French and Italian note names", "terminology", "recognise", 7, noteNameQuestion),
        ], [35, 40, 25]),
      },
      {
        id: "g7-terms", title: "More terms in three languages",
        why: "Ensemble music needs directions about how the players fit together as well as how each part sounds: who follows whom, which version to play, and whether the beat keeps its speed when the metre changes.",
        what: "<p>Italian words for working with other players and reading a part (<i>colla parte</i>, <i>ossia</i>, <i>l'istesso tempo</i>, <i>segue</i>), French directions that change the speed, and German words of feeling and tone. Several are abbreviations of words met earlier, such as <i>legg.</i> and <i>marc.</i></p>" + vocabulary.listed(7),
        questions: termsAndSigns(7),
      },
      {
        id: "g7-modulation", title: "Moving to an unrelated key",
        why: "Closely related keys share most of their notes, so a move between them is smooth. A key further off changes many notes at once, and composers use the jolt for drama or a new colour. A note that both keys have in common can hold the two together.",
        what: "<p>The <b>closely related</b> keys are the dominant, the subdominant and the three relatives. Any other key is <b>unrelated</b>. C major to D♭ major is one example: the keys differ by five flats.</p><p>To name the new key, read its <b>V7</b>. The 3rd of that chord is the new <b>leading note</b>, and the key note is a semitone above it. The V7 alone doesn't say whether the new key is major or minor, because both have the same one. The chord it resolves to settles that. In these questions the passage stops first, but only one of the two is an unrelated key.</p>",
        questions: Q("harmony.modulation.unrelated", "Name an unrelated key from its V7", "harmony", "calculate", 7, unrelatedQuestion),
      },
      {
        id: "g7-score", title: "Reading a larger score",
        why: "The bigger the score, the more it helps to read in groups: woodwind, brass, strings. Within a group, the parts often double each other, so there is less to read than there seems to be.",
        exam: "The scores may have up to fourteen staves. The questions cover the same ground as in Grade 6, with more instruments that transpose, such as horns in E or G and instruments in D or E♭.",
        what: SCORE_FIRST
          + "<p><b>The key in an instrument's name</b> is the note it sounds when C is written. A horn sounds below its written note: in G a perfect 4th, in E a minor 6th, in E♭ a major 6th, in D a minor 7th. A trumpet in D sounds a major 2nd <b>higher</b> than written.</p>"
          + "<p>Classical horn and trumpet parts usually have no key signature. Their sharps and flats are written in as they come.</p>"
          + "<p><b>Imitation</b> is easiest to see by its rhythm. Find a short figure with a rhythm of its own, then look for that rhythm in the other staves a beat or a bar later.</p>",
        questions: Q("analysis.score.g7", "Answer questions on a score", "harmony", "analyse", 7, (rng) => scoreQuestion(rng, 7)),
      },
      {
        id: "g7-composition", title: "Figured bass & melody writing",
        why: "Figures were a shorthand: a player read a bass line with numbers under it and made up the rest. Adding them yourself shows that you hear which chord each note of the bass implies, and writing over a harmony, with suspensions and a line that sings, puts that to use.",
        exam: "You add figures to a bass under a given melody, rewrite a passage with suspensions and other melodic decoration, and either continue a solo over a full keyboard part or compose a melody over given chords. Here each passage is eight bars, and the last task is always a solo over a piano part.",
        what: "<p><b>Figuring a bass.</b> Look at each bass note with the melody above it, and list the chords that have both. The numbers count up from the bass: <b>6</b> means first inversion, and no figure means root position. A 7th chord is <b>7</b>, <b>6 5</b>, <b>4 3</b> or <b>4 2</b>, from root position to third inversion. Find the cadences first. Where the melody repeats a note over a new bass note and then falls a step, the figures show that <b>suspension</b>: <b>4-3</b>, <b>7-6</b> or <b>9-8</b>. A note from outside the key calls for the <b>Neapolitan 6th</b> or a <b>diminished 7th</b>.</p>"
          + "<p><b>Suspensions.</b> Look for a place where the melody <b>falls by step</b> as the chord changes. Hold the first note over the change, so that it clashes on the beat, then let it fall. That makes the three stages: preparation, suspension, resolution.</p>"
          + "<p><b>Other decoration.</b> Fill a 3rd with a <b>passing note</b>, or brighten a repeated note with an <b>auxiliary note</b>. Leave some notes plain, so that the ear can rest.</p>"
          + "<p><b>A solo over a piano.</b> Read the piano part first: it tells you the chord under every note. Put notes of that chord on the main beats, and reach any other note by step. Use the rhythms of the opening, and move when the piano holds still.</p>"
          + "<p>Practice checks what can be checked, such as the bars, the range, and whether each note fits the harmony. It then offers advice, and a list to judge your own work by. No one answer is the right one.</p>",
        questions: QM([
          Q("harmony.writing.figures", "Figure a bass under a melody", "harmony", "construct", 7, harmonise.figuringQuestion),
          Q("harmony.writing.decoration", "Rewrite a passage with suspensions and decoration", "harmony", "construct", 7, scoreWriting.decorationQuestion),
          Q("harmony.writing.solo", "Continue a solo over a piano part", "harmony", "construct", 7, scoreWriting.soloQuestion),
        ], [40, 30, 30]),
      },
    ],
  },
  {
    grade: 8, title: "Grade 8",
    topics: [
      {
        id: "g8-aug-sixth", title: "Augmented 6th chords",
        why: "All three chords surround the dominant from both sides: in C, A♭ lies a semitone above G and F♯ a semitone below it. The augmented 6th between them opens out by step to an octave on the dominant, which is why these chords lead so strongly to V.",
        history: "The names Italian, French and German are conventional labels of uncertain origin; they don't describe where the chords were used.",
        what: "<p>All three have a major 3rd and an <b>augmented 6th</b> above the bass; what else is added tells them apart. The <b>German</b> sounds like a dominant 7th.</p><p>The German 6th's perfect 5th needs careful voice-leading, to avoid parallel 5ths as it resolves.</p>",
        questions: Q("harmony.augmented-sixths", "Identify augmented sixth chords", "harmony", "recognise", 8, augmentedSixthQuestion),
      },
      {
        id: "g8-secondary-dominant", title: "Secondary dominants",
        why: "Any major or minor chord in the key can be made to sound like a brief tonic by putting its own dominant before it. The dominant's 3rd becomes a temporary leading note, usually a note outside the key, which is why V/V and the rest add colour without leaving the key.",
        history: "Walter Piston popularised the term 'secondary dominant' in his 1941 textbook <i>Harmony</i>. Hugo Riemann's earlier German term, <i>Zwischendominante</i> ('in-between dominant'), is still used in German.",
        what: "<p>A <b>secondary dominant</b> is the dominant 7th (or triad) of a chord other than I, written V/x, or V7/x with the 7th. V/V resolves to V, V/ii to ii, and so on - a momentary 'mini-key' within the prevailing key. To label one, find its root: it lies a perfect 5th above the chord it resolves to, and its 3rd is usually a note outside the key.</p>",
        questions: Q("harmony.secondary-dominants", "Identify secondary dominants", "harmony", "calculate", 8, secondaryDominantQuestion),
      },
      {
        id: "g8-extended-dominants", title: "V9, V11 and V13",
        why: "Keep adding 3rds to V7 and you reach the 9th, the 11th and the 13th. Each adds a note of the scale that V7 doesn't have, which colours the pull to I without changing where it goes.",
        what: "<p>Count the highest note up from the <b>root</b> of V. A 9th makes it <b>V9</b>, an 11th <b>V11</b> and a 13th <b>V13</b>. In C major these add A, C and E to G-B-D-F. In a minor key the 9th and the 13th are a semitone lower.</p><p>Four parts can't hold every note, so some are left out: usually the 5th in V9, the 3rd in V11, and all but the root, 3rd and 7th below the 13th in V13. They are mostly in root position.</p>",
        questions: Q("harmony.extended-dominants", "Identify V9, V11 and V13", "harmony", "recognise", 8, extendedDominantQuestion),
      },
      {
        id: "g8-instruments", title: "Directions for horns, and the bass clarinet",
        why: "A horn player's hand in the bell can change the sound completely, and composers in the late nineteenth and early twentieth centuries asked for it in several languages.",
        what: "<p><i>Bouché</i>, <i>chiuso</i> and <i>gestopft</i> all mean the same: close the bell with the hand. <i>Cuivré</i> asks for a forced, brassy sound. Directions from Grades 6 and 7 come up here too.</p><p>The <b>bass clarinet</b> joins the instruments to know in Italian, French and German.</p>",
        questions: QM([directions(8), instrumentNames(8)], [70, 30]),
      },
      {
        id: "g8-terms", title: "Advanced terms in three languages",
        why: "Late Romantic and early twentieth-century scores ask for fine shades of speed and character, so they need many words for pressing on, holding back and fading, each with a slightly different colour.",
        what: "<p>Italian words for urging the speed on (<i>incalzando</i>, <i>precipitando</i>, <i>stretto</i>) or fading the sound (<i>mancando</i>, <i>estinto</i>), French and German comparatives and adverbs such as <i>peu à peu</i>, <i>schneller</i> and <i>ruhiger</i>, and <i>loco</i>, which cancels an octave sign.</p>" + vocabulary.listed(8),
        questions: termsAndSigns(8),
      },
      {
        id: "g8-score", title: "Analysing a score",
        why: "At this level the questions join up: a chord explains a change of key, which marks a section, which the scoring underlines. Seeing those links is what turns a list of facts into an analysis.",
        exam: "The scores may have up to twenty-four staves, and the questions reach all the harmony of the grade. The longest scores here have thirteen staves, and none has a bass clarinet or a double bassoon.",
        what: SCORE_FIRST
          + "<p><b>Work from large to small.</b> Find the changes of key and the places where the scoring thins or fills out, since they often fall together. Then look at how each short idea is treated: repeated, moved higher or lower, or passed from part to part.</p>"
          + "<p><b>Give evidence.</b> When you describe texture or structure, name the bar and the instrument each time. 'The oboe takes over the tune in bar 3' says more than 'the tune moves around'.</p>"
          + "<p>Two instruments the scores here don't have: a <b>bass clarinet</b> in B♭ sounds a major 9th lower than written in the treble clef, and a <b>double bassoon</b> sounds an octave lower.</p>",
        questions: Q("analysis.score.g8", "Answer questions on a score", "harmony", "analyse", 8, (rng) => scoreQuestion(rng, 8)),
      },
      {
        id: "g8-composition", title: "Composing in a style",
        why: "Going on from someone else's opening means working out what makes it sound as it does: how often the chords change, who has the tune, which rhythms come back. Then you use the same habits to say something of your own.",
        exam: "You continue the opening of a Baroque trio sonata over a figured bass, complete a short keyboard piece from an outline, in a style from Haydn's time or later, and continue the opening of a melody for an instrument you choose.",
        what: "<p><b>A trio sonata</b> has two equal upper parts over a bass. Work out the chords from the figures, then write the two violins <b>together</b>. Let them move mostly in 3rds and 6ths, take turns to lead, and copy each other. Typical of the style is a <b>suspension</b>: one violin holds its note while the other moves on, then falls by step. Avoid 5ths and octaves in a row between any two parts.</p>"
          + "<p><b>A keyboard outline.</b> Work out the <b>chords</b> first. Where one hand is given, find the chord that holds its main notes, and check that each chord leads well to the next. Then look at what each hand does in the opening, and keep to it: Mozart's left hand often breaks each chord into even quavers, a Schubert waltz has a bass note then chords, and a Chopin nocturne spreads each chord over more than an octave. Move to the next chord by the shortest way.</p>"
          + "<p><b>Twelve bars of melody</b> can make three phrases. Move to the new key in the first, do something different in the second, and bring the opening back in the third. Save the highest note for the second half.</p>"
          + "<p>Practice checks what can be checked, such as the bars, the range, and whether each note fits the harmony. It then offers advice, and a list to judge your own work by. No one answer is the right one.</p>",
        questions: QM([
          Q("harmony.writing.trio", "Continue a trio sonata", "harmony", "construct", 8, scoreWriting.trioQuestion),
          Q("harmony.writing.keyboard", "Complete a keyboard piece from its outline", "harmony", "construct", 8, scoreWriting.keyboardQuestion),
          Q("harmony.compose.twelve", "Compose a twelve-bar melody from its opening", "harmony", "construct", 8, composeGenerators.longQuestion),
        ], [35, 30, 35]),
      },
    ],
  },
];

// As the Explainers index shows them: what a beginner needs first, the physics last.
const explainerGroups = [
  { title: "Notes and rhythm", explainers: [
    { id: "four-clefs", title: "The four clefs", blurb: "Same note, four different positions - middle C as your anchor." },
    { id: "note-values", title: "How long notes last", blurb: "Hear a semibreve split into halves, quarters and smaller, and what a dot adds." },
    { id: "metre", title: "How beats group", blurb: "Simple, compound and irregular - hear the pulse split in twos, threes and unequal groups." },
  ] },
  { title: "Keys and scales", explainers: [
    { id: "circle-of-fifths", title: "The circle of fifths", blurb: "Where key signatures come from." },
    { id: "three-minors", title: "Why minor has three forms", blurb: "Natural, harmonic, melodic - and the awkward gap." },
    { id: "modes", title: "Modes beyond major & minor", blurb: "Play the seven modes and hear the note that makes each one different." },
  ] },
  { title: "Intervals, chords and harmony", explainers: [
    { id: "keyboard", title: "How big is an interval?", blurb: "Tap two keys to count the semitones and name the interval, then build one on a staff." },
    { id: "build-triads", title: "Build a triad", blurb: "Stack thirds yourself and hear the quality change." },
    { id: "break-the-rules", title: "Break the rules of harmony", blurb: "Change one thing in four chords and hear what each rule of four-part writing is for." },
    { id: "streaming", title: "Following one tune out of two", blurb: "Practise picking out one line while another plays." },
  ] },
  { title: "The science of sound", explainers: [
    { id: "monochord", title: "How a string makes a note", blurb: "Shorten or tighten a string and hear the pitch change." },
    { id: "harmonic-series", title: "The harmonic series", blurb: "One string, many notes at once." },
    { id: "timbre", title: "Why instruments sound different", blurb: "Take harmonics out of a note, then hear one tune on many instruments." },
    { id: "consonance", title: "Why close notes beat", blurb: "Move two notes closer together and listen for the beats." },
    { id: "cents", title: "Why equal steps aren't equal in hertz", blurb: "Hear why an octave is a doubling, and what a cent measures." },
    { id: "temperament", title: "Why pianos are slightly out of tune", blurb: "Compare a pure 3rd with a piano's, and hear why both can't fit." },
  ] },
];
const explainers = explainerGroups.flatMap((group) => group.explainers);

// Link topics to a relevant "Why" explainer so the answer reveal can offer a
// "dig deeper" thread into the science behind the question.
const EXPLAINER_FOR = {
  "g1-keys": "circle-of-fifths", "g2-keys": "circle-of-fifths", "g3-keys": "circle-of-fifths",
  "g4-key-signatures": "circle-of-fifths", "g5-key-id": "circle-of-fifths",
  "g3-melodic": "three-minors",
  "g2-intervals": "keyboard", "g3-quality": "keyboard", "g4-intervals": "keyboard", "g5-intervals": "keyboard",
  "g4-chromatic": "keyboard",
  "g1-triad": "build-triads", "g2-triad": "build-triads", "g4-triads": "build-triads", "g6-triads": "build-triads",
  "g2-rhythm": "note-values",
  "g1-notes": "four-clefs", "g4-alto-clef": "four-clefs", "g5-clefs": "four-clefs",
};
// A topic's lab brings its own explainer.
const LAB_FOR = {
  "g1-time": "metric-entrainment", "g2-time": "metric-entrainment",
  "g3-compound": "metric-entrainment", "g4-time": "metric-entrainment", "g5-irregular": "metric-entrainment",
  "g5-instruments": "harmonic-spectrum",
  "g6-part-writing": "break-the-rules",
};
grades.forEach((g) => g.topics.forEach((t) => {
  if (lessonExamples.EXAMPLES[t.id]) t.examples = lessonExamples.EXAMPLES[t.id];
  if (microLessons.LESSONS[t.id]) t.microLessons = microLessons.LESSONS[t.id];
  if (EXPLAINER_FOR[t.id]) t.explainer = EXPLAINER_FOR[t.id];
  if (LAB_FOR[t.id]) {
    t.lab = LAB_FOR[t.id];
    t.explainer = labs.byId(t.lab).explainer;
  }
}));

const api = { grades, explainerGroups, explainers };

export default api;
