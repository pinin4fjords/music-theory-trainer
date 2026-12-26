/* content/build-tasks.js - build-task (constructed-answer) authoring.
 *
 * A build task swaps the multiple-choice buttons for an interactive staff
 * (src/staff-editor.js): the learner nudges noteheads to construct the answer.
 * `choices`/`answer` are sentinels so core/validate.js keeps passing (the same
 * trick mic tasks use); the real grading is q.buildTask.target + spelling.
 */
import M from "../music.js";
import N from "../notation.js";
import RM from "../rhythm-model.js";
import audio from "../audio.js";
import curriculum from "../core/curriculum-manifest.js";
import helpers from "./helpers.js";

const { pick, pickAdded, orderAdded, staffBlock, aOrAn, cap, byOctaves, centreOn, diatonicShift, keyName, notePair } = helpers;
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

// The compass the editor allows in each clef unless a task sets its own: what the first
// grade to read past the staff there reads.
const EDITOR_RANGE = Object.fromEntries(Object.entries({ treble: 2, bass: 2, alto: 4, tenor: 5 }).map(([clef, grade]) => {
  const { all } = gradeNotes(grade, clef);
  return [clef, { minMidi: M.spelledToMidi(all[0]), maxMidi: M.spelledToMidi(all.at(-1)) }];
}));

// A start note `steps` away from `target`, or as far the other way if that does not fit.
function seedNote(target, steps, fits) {
  const s = diatonicShift(target, steps);
  return fits(s) ? s : diatonicShift(target, -steps);
}

function inRange(n, range) {
  const midi = M.spelledToMidi(n);
  return midi >= range.minMidi && midi <= range.maxMidi;
}

// Seconds per crotchet: crotchet = 120 by default, never slower than crotchet = 60.
const PLAYBACK = { beatSec: 0.5, minTotalSec: 4, minNoteSec: 0.2, maxBeatSec: 1 };

function readableBeatSec(beats) {
  return paceFor(beats.reduce((t, b) => t + b, 0), Math.min(...beats));
}

// The same for music `total` beats long whose shortest note lasts `shortest`.
function paceFor(total, shortest) {
  const wanted = Math.max(PLAYBACK.beatSec, PLAYBACK.minTotalSec / total, PLAYBACK.minNoteSec / shortest);
  return Math.min(wanted, PLAYBACK.maxBeatSec);
}

// A question's audio for a written rhythm. `notes` defaults to the events' own
// pitches; give it to sound other pitches under the same rhythm.
function rhythmAudio(flat, { tuplets = [], notes = flat.events.map((e) => (e.rest ? null : e.note)) } = {}) {
  const beats = RM.spans({ events: flat.events, tuplets }).map(([a, b]) => (b - a) / RM.TICKS_PER_CROTCHET);
  const beatSec = readableBeatSec(beats);
  return () => audio.sequenceRhythm(notes, beats, beatSec);
}

// Plays a staff editor's getModel(): the learner's own rhythm.
function playModel(model) {
  rhythmAudio(model, { tuplets: model.tuplets, notes: model.events.map((e) => (e.rest ? null : e.notes[0])) })();
}

// How to set an accidental on the staff editor, for a question's a11yText.
const WITH_SIGN_CONTROLS = "with the sharp and flat buttons, or the S and F keys";

// `range` stretched to hold every note of `target`, both the line or space it
// is written on and its sound, which an accidental can put past the other.
function coverRange(range, target) {
  const midis = target.flatMap((n) => [n, diatonicShift(n, 0)]).map(M.spelledToMidi);
  return { minMidi: Math.min(range.minMidi, ...midis), maxMidi: Math.max(range.maxMidi, ...midis) };
}

// The question around a build task. Everything in `spec` but the question's
// own fields goes to the task, and so on to the staff editor. A task with a
// `check` spec is graded by src/staff-check.js when submitted; one without
// is graded against `target`, and its `readBack(notes)` may say what a wrong
// answer actually is.
function buildQ(spec) {
  const { prompt, a11yText, explanation, audio: sound, meta, ...task } = spec;
  const clef = task.clef || "treble";
  const range = task.range || EDITOR_RANGE[clef];
  return {
    prompt,
    a11yText,
    choices: ["Correct", "Not yet"],
    answer: "Correct",
    explanation,
    audio: sound,
    meta,
    buildTask: Object.assign({
      spelling: "exact",
      allowAccidentals: true,
      resizable: false,
      keySignature: null,
      answerText: task.target && task.target.map(M.spelledNoteName).join(" "),
      label: a11yText || prompt,
    }, task, { clef, range: task.target && !task.ignoreOctave ? coverRange(range, task.target) : range }),
  };
}

// A rhythm build task: the learner edits a melody's rhythm (values, bar
// lines, beams or tuplets) and src/rhythm-model.js grades the result by
// `spec.check`.
function rhythmBuildQ(spec) {
  return buildQ(Object.assign({ allowAccidentals: false, piano: false, endBar: "final", barlines: [], beams: [], tuplets: [] }, spec));
}

// "Build the note X on the <clef> staff." Exact letter, any octave.
function buildNoteQuestion(rng, grade = 1, c = pick(rng, SCOPE[grade].clefs)) {
  const target = [pick(rng, gradeNotes(grade, c).all)];
  const { letter } = target[0];
  const start = [seedNote(target[0], pick(rng, [-3, -2, 2, 3]), (n) => canRead(grade, c, [n]))];
  return buildQ({
    clef: c,
    prompt: `Build the note <b>${letter}</b> on the <b>${c} clef</b>. Move the notehead up or down to its line or space.`,
    a11yText: `Build the note ${letter} on the ${c} clef by moving the notehead up or down.`,
    columns: [start],
    editableCols: [0],
    target,
    spelling: "exact",
    ignoreOctave: true,
    explanation: `<b>${letter}</b> sits here on the ${c} clef.` + staffBlock({ clef: c, notes: target, accidentals: "none" }),
    audio: () => audio.note(target[0]),
    meta: { about: [N.placeName(target[0], c)] },
  });
}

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
function pickInScope(rng, grade, fact, keep = () => true) {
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
function pickGradeKey(rng, grade, keep = () => true) {
  const { all, added } = GRADE_KEYS[grade];
  const { key, mode } = pickAdded(rng, all.filter(keep), added.filter(keep));
  return { key, mode, label: keyLabel({ key, mode }) };
}

const pickGradeMinor = (rng, grade) => pickGradeKey(rng, grade, ({ mode }) => mode === "minor").key;

// "Build the tonic triad of <key> major" - three notes, any octave/voicing,
// spelt correctly (a set: root, 3rd, 5th). The learner finds the root first: from
// a given one, stacking 3rds alone would finish every key whose triad is all naturals.
function buildTonicTriadQuestion(rng, grade) {
  const { key, mode, label } = pickGradeKey(rng, grade);
  const { clef, notes: target } = placeInAClef(rng, grade, M.triad(key, mode, 1));
  return buildQ({
    clef,
    prompt: `Build the <b>tonic triad</b> of <b>${label}</b> - the key note with a 3rd and a 5th stacked above it. Move the note to the key note, press <b>+</b> to stack each 3rd, then add any sharps or flats.`,
    a11yText: `Build the tonic triad of ${label}. Move the given note to the key note, press plus to stack each third above it, then add any sharps or flats ${WITH_SIGN_CONTROLS}.`,
    columns: [[seedNote(target[0], pick(rng, [-3, -1, 1, 3]), (n) => canRead(grade, clef, [n]))]],
    resizable: true,
    editableCols: [0],
    target,
    check: { check: "chord", target, anyOrder: true },
    ignoreOctave: true,
    explanation: `The tonic triad of ${label} is <b>${target.map((n) => M.spelledName(n)).join(" - ")}</b>.` + staffBlock({ clef, notes: [target] }),
    audio: () => audio.chord(target),
    meta: { type: "chordBuild", numeral: "I", inversion: "a", about: [`${label} tonic triad`], needs: [label] },
  });
}

// The scale forms a key's notes are drawn from, labelled for explanations.
// Intervals in a minor key use the harmonic or melodic form, whose
// descending form is the natural minor.
const KEY_FORMS = {
  major: [["major", "major"]],
  minor: [["harmonicMinor", "harmonic minor"], ["melodicMinorAsc", "melodic minor (ascending)"], ["naturalMinor", "natural minor"]],
};
// Up to Grade 3 intervals are named above the key note.
function intervalAboveTonic(rng, grade) {
  const { key, mode } = pickGradeKey(rng, grade);
  const sc = M.scale(key, pick(rng, KEY_FORMS[mode])[0]);
  return { key, mode, low: sc[0], high: pick(rng, sc.slice(1)) };
}

// "Write the note a <quality> <number> above this one" - tonic fixed, top
// editable, spelt exactly (so E, not Fb, for a major 3rd above C).
function buildIntervalAboveQuestion(rng, grade) {
  const { key, mode, low, high } = intervalAboveTonic(rng, grade);
  const q = buildIntervalQ(rng, grade, [low, high], { context: keyLabel({ key, mode }) });
  return Object.assign(q, { meta: { ...q.meta, key, mode } });
}
// Grades 1-2 name intervals above the key note by number alone, so the key
// decides the note's sharp or flat.
function buildNumberIntervalQuestion(rng, grade) {
  const { key, mode, label } = pickGradeKey(rng, grade);
  const { clef, notes: scale } = placeInAClef(rng, grade, M.keyScale(key, mode));
  const number = rng.int(2, 8);
  const [low, high] = [scale[0], scale[number - 1]];
  const name = M.ordinal(number);
  const scaleLabel = mode === "minor" ? `${keyName(key)} harmonic minor` : label;
  const form = mode === "minor" ? " Use the harmonic form of the scale." : "";
  return buildQ({
    clef,
    prompt: `The key is <b>${label}</b>. Write the note ${aOrAn(name)} <b>${name}</b> above the key note, with a sharp or flat if it needs one.${form} The lower note is fixed.`,
    a11yText: `The key is ${label}. Write the note ${aOrAn(name)} ${name} above the key note, with a sharp or flat if it needs one.${form} The lower note is fixed; move the upper one.`,
    columns: [[low], [seedNote(high, pick(rng, [-2, -1, 1, 2]), (n) => canRead(grade, clef, [n]))]],
    editableCols: [1],
    target: [low, high],
    ordered: true,
    readBack: ([from, to]) => {
      const steps = M.diatonic(to) - M.diatonic(from);
      if (steps < 0) return `Your note is below ${M.spelledName(from)}, and it should be above.`;
      if (steps === number - 1) return `The number is right, but <b>${M.spelledName(to)}</b> is not in the scale of ${scaleLabel}.`;
      return `<b>${M.spelledName(from)}</b> up to your <b>${M.spelledName(to)}</b> is ${aOrAn(M.ordinal(steps + 1))} <b>${M.ordinal(steps + 1)}</b>.`;
    },
    meta: { type: "intervalNumber", number, key, mode, about: [notePair(low, high)], needs: [label] },
    explanation: `Count ${M.spelledName(low)} as 1 and go up the scale of ${scaleLabel}: number ${number} is <b>${M.spelledName(high)}</b>.` + staffBlock({ clef, notes: [low, high] }),
    audio: () => audio.sequence([low, high]),
  });
}
// Whether a key signature makes `n` the sharp or flat it is.
const isSigned = (n, sig) => !!n.accidental && M.noteInKey(M.diatonic(n), sig).accidental === n.accidental;
// Half the time, a key signature of the grade that sharpens or flattens the letter of either
// note, whether or not the interval keeps that sign.
function signatureFor(rng, grade, pair) {
  if (rng.bool()) return undefined;
  const fits = SCOPE[grade].majorKeys.map((key) => M.keySignature(key, "major"))
    .filter((sig) => pair.some((n) => M.noteInKey(M.diatonic(n), sig).accidental) && pair.every((n) => n.accidental * sig.count >= 0));
  return fits.length ? pick(rng, fits) : undefined;
}
function signatureWhy(sig, pair) {
  if (!sig || !pair.some((n) => isSigned(n, sig))) return "";
  const signed = [...new Set(pair.filter((n) => isSigned(n, sig)).map((n) => M.spelledName(n)))];
  return `The key signature gives ${M.andList(signed)}. `;
}

// The lower note is left for the learner to read, in any clef of the grade.
// `nameOf` words the interval's name.
function buildIntervalQ(rng, grade, pair, { context = "", nameOf = String } = {}) {
  const { clef, notes: target } = placeInAClef(rng, grade, pair);
  const [low, high] = target;
  const iv = M.interval(low, high);
  const name = nameOf(iv.name);
  const a = aOrAn(name);
  const keySignature = grade > 4 ? signatureFor(rng, grade, target) : undefined;
  const signed = keySignature && { keySignature, accidentals: "bar" };
  const seed = seedNote(high, pick(rng, [-2, -1, 1, 2]), (n) => canRead(grade, clef, [n]) && inRange(n, coverRange(EDITOR_RANGE[clef], target)));
  const start = keySignature ? M.noteInKey(M.diatonic(seed), keySignature) : seed;
  return buildQ({
    clef,
    ...signed,
    prompt: `Write the note ${a} <b>${name}</b> above this one. The lower note is fixed; build the upper one.`,
    a11yText: `Write the note ${a} ${name} above ${N.noteName(low)}. The lower note is fixed; move the upper one.`,
    columns: [[low], [start]],
    editableCols: [1],
    target,
    spelling: "exact",
    ordered: true,
    readBack: ([from, to]) => {
      if (M.diatonic(to) < M.diatonic(from)) return `Your note is below ${M.spelledName(from)}, and it should be above.`;
      const built = M.interval(from, to);
      return `<b>${M.spelledName(from)}</b> up to your <b>${M.spelledName(to)}</b> is ${aOrAn(built.name)} <b>${built.name}</b>.`;
    },
    meta: { type: "interval", number: iv.number, quality: iv.quality, about: [notePair(low, high)] },
    explanation: `${cap(a)} ${name} above ${M.spelledName(low)} is <b>${M.spelledName(high)}</b>${context ? `, as in ${context}` : ""}. ${signatureWhy(keySignature, target)}` + staffBlock({ clef, ...signed, notes: target }),
    audio: () => audio.sequence(target),
  });
}

// "Build the dominant 7th (V7) of <key> major" - four notes, any voicing.
function buildDominantSeventhQuestion(rng, keys) {
  const key = pick(rng, keys);
  const dom = M.triad(key, "major", 5);
  const seventh = M.transpose(dom[0], 7, "minor");
  const target = [dom[0], dom[1], dom[2], seventh];
  return buildQ({
    prompt: `Build the <b>dominant seventh (V7)</b> of <b>${key} major</b> - the triad on the 5th degree with a minor 7th added on top. Move the note to the root, press <b>+</b> to stack each 3rd, then add any sharps or flats.`,
    a11yText: `Build the dominant seventh chord of ${key} major. Move the given note to the root, press plus to stack each third above it, then add any sharps or flats ${WITH_SIGN_CONTROLS}.`,
    columns: [[M.spelled("C", 0, 4)]],
    editableCols: [0],
    resizable: true,
    target,
    check: { check: "chord", target, anyOrder: true },
    ignoreOctave: true,
    explanation: `The dominant 7th of ${key} major is <b>${target.map((n) => M.spelledName(n)).join(" - ")}</b>.` + staffBlock({ clef: "treble", notes: [target] }),
    audio: () => audio.chord(target),
  });
}

const api = { gradeNotes, canRead, placeOnStaff, placeInAClef, sharedNotes, EDITOR_RANGE, WITH_SIGN_CONTROLS, inRange, readableBeatSec, paceFor, rhythmAudio, playModel, buildQ, rhythmBuildQ, buildNoteQuestion, keyLabel, degreeOf, shownByScale, gradeKeys, sameKey, relativeKey, parallelKey, pickScopeKey, pickInScope, othersInScope, keysByScope, pickGradeKey, pickGradeMinor, capitalNumeral, scopeChords, KEY_FORMS, buildTonicTriadQuestion,
  intervalAboveTonic, buildIntervalAboveQuestion, buildNumberIntervalQuestion, buildIntervalQ, signatureFor, signatureWhy,
  buildDominantSeventhQuestion };

export default api;
