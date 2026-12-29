// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* content/generators/harmony-forms.js - questions on triads and chords in the
 * forms a written exam sets them: statements to judge, triads to find the key
 * of, and chords to name in a passage.
 *
 * Each takes the seeded rng and a grade and draws on everything WRITTEN_SCOPE
 * gives that grade. content/exam-forms.js says which skills ask them.
 */
import M from "../../music.js";
import N from "../../notation.js";
import RM from "../../rhythm-model.js";
import audio from "../../audio.js";
import staffSound from "../../staff-sound.js";
import curriculum from "../../core/curriculum-manifest.js";
import helpers from "../helpers.js";
import gradeScope from "../grade-scope.js";
import harmony from "./harmony.js";

const { pick, choices, crossedChoices, withNotes, trueOrFalse, staffBlock, a11y, noteList, placeFrom, asked } = helpers;
const { keyLabel, gradeKeys, pickGradeKey, scopeChords, capitalNumeral } = gradeScope;
const { positionWhy, withOtherThird } = harmony;
const SCOPE = curriculum.WRITTEN_SCOPE;

// `chord` in root position or inversion, on the staff of `clef`.
const onStaff = (chord, clef) => placeFrom(chord, M.fromDiatonic(N.middleLine(clef) - 5));
const triadSpec = (key, mode, degree, clef) => ({ clef, notes: [onStaff(M.triad(key, mode, degree), clef)] });

// "This is the tonic triad of D major", or of the grade's other chords.
function triadStatementQuestion(rng, grade) {
  const { key, mode, label } = pickGradeKey(rng, grade);
  const clef = pick(rng, SCOPE[grade].clefs);
  const { degrees } = scopeChords(grade);
  const degree = pick(rng, degrees);
  const isTrue = rng.bool();
  const right = triadSpec(key, mode, degree, clef);
  // Most false statements keep the right root, so checking the lowest note is not enough.
  const otherDegrees = [...new Set([...degrees, 4, 5])].filter((d) => d !== degree);
  let spec = right;
  if (!isTrue) {
    spec = rng.bool(0.75) ? { ...right, notes: [withOtherThird(right.notes[0])] } : triadSpec(key, mode, pick(rng, otherDegrees), clef);
  }
  const name = M.degreeName(degree);
  return trueOrFalse(`This is the <b>${name} triad</b> of <b>${label}</b>.`, isTrue, [spec], {
    explanation: `The ${name} triad of ${label} is <b>${noteList(right.notes[0])}</b>${isTrue ? "" : `, and this one is ${noteList(spec.notes[0])}`}.`,
    audio: () => audio.chord(spec.notes[0]),
    meta: { key, mode, about: [`${label} ${name} triad`], partlyShows: [label] },
  });
}

// Four keys to choose from and one of them to ask for. The keys on a letter are offered
// together, so that the lowest note alone does not name the key. Where whole letters
// don't make four, the last places go to keys that are not asked for.
function keysByLetter(rng, grade) {
  const all = gradeKeys(grade);
  const onLetter = ({ key }) => all.filter((k) => k.key[0] === key[0]);
  let list = onLetter(pickGradeKey(rng, grade));
  for (const k of rng.shuffle(all)) {
    if (!list.includes(k) && list.length + onLetter(k).length <= 4) list = list.concat(onLetter(k));
  }
  const spare = rng.shuffle(all.filter((k) => !list.includes(k))).slice(0, 4 - list.length);
  return { asked: list, list: list.concat(spare) };
}

function triadKeyQuestion(rng, grade) {
  const all = gradeKeys(grade);
  const tonic = (k) => M.triad(k.key, k.mode, 1);
  const { list, asked: askable } = keysByLetter(rng, grade);
  const { key, mode } = pick(rng, askable);
  const label = keyLabel({ key, mode });
  const spec = triadSpec(key, mode, 1, pick(rng, SCOPE[grade].clefs));
  const byLabel = new Map(all.map((k) => [keyLabel(k), k]));
  return withNotes({
    ...asked("Which key is this the <b>tonic triad</b> of?", spec),
    choices: rng.shuffle(list.map(keyLabel)),
    answer: label,
    explanation: `The lowest note of a tonic triad in root position is the key note, and the 3rd above it shows whether the key is major or minor. <b>${noteList(spec.notes[0])}</b> is the tonic triad of ${label}.`,
    audio: () => audio.chord(spec.notes[0]),
    meta: { key, mode, about: [`${label} tonic triad`], ...(grade > 3 && { revises: true }) },
  }, (c) => `The tonic triad of <b>${c}</b> is ${noteList(tonic(byLabel.get(c)))}.`);
}

const BASS_FLOOR = M.spelled("F", 0, 2);

// How the left hand can play a chord under a melody, given its notes from the bass
// up. Where the melody has one of the notes, the learner has to read both staves.
const TEXTURES = [
  { hand: (chord) => [chord.map((n) => ({ ...n, duration: "h" }))] },
  { hand: ([low, middle, high]) => [low, high, middle, high].map((n) => ({ ...n, duration: "8" })) },
  { hand: (chord, sung) => [chord.filter((n) => n.letter !== sung.letter).map((n) => ({ ...n, duration: "h" }))], shared: true },
];

// Three bars for keyboard, one chord to each, with the melody moving over
// them; the chord marked is the one to name.
function passageChordQuestion(rng, grade) {
  const { key, mode, label } = pickGradeKey(rng, grade);
  const { degrees, inversions } = scopeChords(grade);
  const sig = M.keySignature(key, mode);
  const asked = rng.int(0, 2);
  const { hand, shared } = pick(rng, TEXTURES);
  const chords = [];
  for (let i = 0; i < 3; i++) {
    const degree = pick(rng, degrees.filter((d) => !chords.length || d !== chords[i - 1].degree));
    chords.push({ degree, inversion: pick(rng, inversions) });
  }
  const spelled = ({ degree, inversion }) => M.triad(key, mode, degree, inversion);
  const hasPositions = inversions.length > 1;
  const name = ({ degree, inversion }) => capitalNumeral(degree) + (hasPositions ? M.CHORD_POSITIONS[inversion].letter : "");
  const played = chords.map((c) => placeFrom(spelled(c), BASS_FLOOR));
  const sung = chords.map((c, i) => {
    const notes = onStaff(spelled(c), "treble");
    const [first, second] = rng.shuffle(shared ? notes.filter((n) => n.letter !== played[i][0].letter) : notes);
    // A note from outside the chord could make a chord shared between the staves look like another.
    const moves = shared ? [second] : [second, M.stepInKey(first, pick(rng, [-1, 1]), sig)];
    return [{ ...first, duration: "q", mark: i === asked }, { ...pick(rng, moves), duration: "q" }];
  });
  const stave = (clef, bars) => {
    const notes = bars.flat();
    const timeSignature = "2/4";
    const events = notes.map((n) => [].concat(n)[0]);
    const barlines = RM.expectedBarlines({ timeSignature, events });
    const beams = RM.barBeams({ timeSignature, events, barlines });
    return { clef, keySignature: sig, timeSignature, accidentals: "bar", notes, barlines, beams, endBar: "final" };
  };
  const bass = played.map((chord, i) => hand(chord, sung[i][0]));
  const spec = { brace: true, staves: [stave("treble", sung), stave("bass", bass)] };
  const { degree: root, inversion: position } = chords[asked];
  const answer = name(chords[asked]);
  const all = degrees.flatMap((degree) => inversions.map((inversion) => ({ degree, inversion })));
  const parts = (c) => [c.degree, c.inversion];
  const byName = new Map(all.map((c) => [name(c), c]));
  const andPosition = hasPositions ? " and its position" : "";
  const lowest = M.spelledName(played[asked][0]);
  const found = shared ? `The left hand has <b>${noteList(bass[asked].flat())}</b>, and the melody adds <b>${M.spelledName(sung[asked][0])}</b> above.`
    : `The left hand has <b>${noteList(played[asked])}</b>.`;
  // The left hand has the notes in thirds already when it has the whole chord with the root lowest.
  const inThirds = !shared && !position ? "That is" : `Stacked in thirds that is ${noteList(M.triad(key, mode, root))},`;
  return withNotes({
    prompt: `The key is <b>${label}</b>. Name the chord in the bar marked *${andPosition}.` + staffBlock(spec),
    a11yText: a11y(`The key is ${label}. Name the chord in the marked bar${andPosition}.`, spec),
    choices: crossedChoices(rng, parts(chords[asked]), all.map(parts), ([degree, inversion]) => name({ degree, inversion }), () => choices(rng, answer, all.map(name))),
    answer,
    explanation: `${found} ${inThirds} the ${M.degreeName(root)} triad${hasPositions ? `, ${positionWhy(position, lowest)}` : ""}: <b>${answer}</b>.`,
    audio: () => audio.events(staffSound.soundOf(spec)),
    meta: { key, mode, about: [`${label} ${M.degreeName(root)} triad`] },
  }, (c) => { const notes = spelled(byName.get(c)); return `<b>${c}</b> is ${noteList(notes)}, with ${M.spelledName(notes[0])} in the bass.`; });
}

const api = { triadStatementQuestion, triadKeyQuestion, passageChordQuestion };

export default api;
