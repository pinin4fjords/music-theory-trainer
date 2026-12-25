/* content/generators/cadence-melody.js - choosing chords for the cadences of a
 * melody.
 *
 * The question prints two four-bar phrases, with five groups of notes in lettered
 * brackets where the phrases close, and asks for a chord for each group in turn, as
 * parts of one set (see ui/quiz/extract.js).
 *
 * The harmony comes first. Every group of notes in the melody, bracketed or not, is
 * drawn to fit a chord: it starts and ends on notes of the chord, and any other note
 * passes between two of them by step. A bracketed group must also rule out the other
 * chords on offer: by its own notes, or for the last of a phrase by those and the chord
 * before, since the two have to make a cadence.
 *
 * Default export: the module's API object.
 *   cadenceMelodyQuestion(rng) -> the question
 *   couldBe(steps) -> the chords, as degrees, that a learner might fit to a group,
 *        given its notes as steps above the key note
 */
import M from "../../music.js";
import N from "../../notation.js";
import RM from "../../rhythm-model.js";
import audio from "../../audio.js";
import staffSound from "../../staff-sound.js";
import curriculum from "../../core/curriculum-manifest.js";
import helpers from "../helpers.js";
import buildTasks from "../build-tasks.js";
import harmony from "./harmony.js";

const { pick, drawUntil, staffBlock, aOrAn, noteList, triadDegrees, melodic } = helpers;
const { scopeChords } = buildTasks;
const SCOPE = curriculum.WRITTEN_SCOPE[5];

const CHORDS = scopeChords(5).degrees;
const { majorNumeral: numeral, G5_CADENCE_PAIRS } = harmony;
const cadenceOf = (a, b) => G5_CADENCE_PAIRS.find(({ chords }) => chords[0] === a && chords[1] === b);

// The three chords that close a phrase, by cadence. Those listed twice are likelier,
// so that no one chord is right too often.
const CLOSES = {
  perfect: [[2, 5, 1], [2, 5, 1], [2, 5, 1], [4, 5, 1], [1, 5, 1]],
  plagal: [[1, 4, 1]],
  imperfect: [[1, 2, 5], [1, 2, 5], [4, 2, 5], [1, 4, 5], [5, 1, 5]],
};
const CADENCE_WEIGHT = { perfect: 0.35, plagal: 0.2, imperfect: 0.45 };

// Rhythms for a whole bar and, where a bar halves, for half of one: each value with
// its dots.
const values = (text) => text.split(" ").map((t) => ({ duration: t.replace(".", ""), dots: t.endsWith(".") ? 1 : 0 }));
const METRES = {
  "2/4": { whole: ["q q", "8 8 q", "q 8 8", "8 8 8 8"], half: ["8 8", "q"], last: ["h"] },
  "3/4": { whole: ["q q q", "h q", "q 8 8 q", "q q 8 8"], last: ["h."] },
  "4/4": { whole: ["h h", "q q h", "h q q", "q q q q"], half: ["q q", "q 8 8", "8 8 q"], last: ["w", "h h"] },
  "6/8": { whole: ["q 8 q 8", "8 8 8 q.", "q. 8 8 8"], half: ["8 8 8", "q 8"], last: ["h."] },
};

const degreeAt = (step) => ((step % 7) + 7) % 7 + 1;
const has = (chord, step) => triadDegrees(chord).includes(degreeAt(step));
// The dominant 7th's own note counts as V's too, as a learner may know that chord.
const mightHave = (chord, step) => has(chord, step) || (chord === 5 && degreeAt(step) === 4);
const byStep = (a, b) => Math.abs(b - a) === 1;

function couldBe(steps) {
  return CHORDS.filter((chord) => steps.every((step, i) => mightHave(chord, step)
    || (i > 0 && byStep(steps[i - 1], step) && (i === steps.length - 1 || byStep(step, steps[i + 1])))));
}

// Whether a bracketed group rules out every chord but its own; `before` is the chord
// of the group before when this one ends a phrase.
const settles = (steps, chord, before) => couldBe(steps).every((c) => c === chord || (before && !cadenceOf(before, c)));

const LOWEST = M.diatonic(M.spelled("D", 0, 4));
const HIGHEST = M.diatonic(M.spelled("F", 0, 5));
const FURTHEST_IN = 4;
const FURTHEST_WITHIN = 3;
// How often a bracketed group that can have a passing note is made to.
const PASSING_SHARE = 0.5;

// Two leaps the same way that make a 7th, or more than an octave, are awkward to sing.
const LEAP = 2;
function sprawls(a, b, c) {
  const [first, second] = [b - a, c - b];
  const whole = Math.abs(c - a);
  return first * second > 0 && Math.min(Math.abs(first), Math.abs(second)) >= LEAP && (whole === 6 || whole > 7);
}

// Every way to sing a group over `chord` after the notes `sung`, as steps above the key
// note. `weak[i]` says whether a passing note may fall there.
function linesOver({ chord, weak }, sung, { inRange, leap }) {
  const end = weak.length - 1;
  const extend = (line) => {
    const i = line.length;
    if (i > end) return [line];
    const [beforeLast, last] = [...sung, ...line].slice(-2);
    const passing = i > 1 && !has(chord, last);
    const reach = i ? FURTHEST_WITHIN : FURTHEST_IN;
    const options = passing ? [2 * last - beforeLast]
      : Array.from({ length: 2 * reach + 1 }, (_, k) => last - reach + k);
    return options.filter((step) => inRange(step) && leap(last, step) && !sprawls(beforeLast, last, step)
      && (has(chord, step) ? step !== last || i === 0 : !passing && i > 0 && i < end && weak[i] && byStep(last, step)))
      .flatMap((step) => extend([...line, step]));
  };
  return extend([]);
}

// The groups of one phrase, in order: { chord, rhythm, weak, boxed }.
function phrasePlan(rng, metre, boxes) {
  const cadence = rng.pickWeighted(Object.keys(CLOSES), (name) => CADENCE_WEIGHT[name]);
  const [first, second, last] = pick(rng, CLOSES[cadence]);
  const { whole, half, last: ends } = METRES[metre];
  const halfBar = RM.metre(metre).bar / 2;
  const group = (chord, rhythms, boxed) => {
    const rhythm = values(pick(rng, rhythms));
    const weak = RM.spans({ events: rhythm }).map(([start]) => !half || start % halfBar !== 0);
    return { chord, rhythm, weak, boxed };
  };
  const inThree = boxes === 3;
  if (inThree && half && rng.bool()) {
    return [group(1, whole, false), group(first === 1 ? pick(rng, [4, 5]) : 1, whole, false),
      group(first, half, true), group(second, half, true), group(last, ends, true)];
  }
  return [group(1, whole, false), group(first, whole, inThree), group(second, whole, true), group(last, ends, true)];
}

// Sings `plan` after the notes `earlier`, or gives null where a group has no line that will
// do. A group that comes with its steps keeps them.
function singPhrase(rng, plan, earlier, limits) {
  const groups = [];
  const sung = [...earlier];
  for (const [i, group] of plan.entries()) {
    const before = groups[i - 1];
    // A leading note at the end of V rises to the key note.
    const leads = before && before.chord === 5 && group.chord === 1 && degreeAt(sung[sung.length - 1]) === 7;
    const lines = (group.steps ? [group.steps] : linesOver(group, sung, limits)).filter((steps) => (!leads || steps[0] === sung[sung.length - 1] + 1)
      && (!group.boxed || settles(steps, group.chord, i === plan.length - 1 && before.chord)));
    if (!lines.length) return null;
    const passing = lines.filter((steps) => steps.some((step) => !has(group.chord, step)));
    const steps = pick(rng, group.boxed && passing.length && rng.bool(PASSING_SHARE) ? passing : lines);
    groups.push({ ...group, steps });
    sung.push(...steps);
  }
  return groups;
}

const LETTERS = "ABCDE";
const ECHO_SHARE = 0.6;

function composeMelody(rng) {
  const key = pick(rng, SCOPE.cadenceKeys);
  const metre = pick(rng, Object.keys(METRES));
  const sig = M.keySignature(key, "major");
  const tonic = M.parseSpelled(key, 4);
  const noteAt = (step) => M.stepInKey(tonic, step, sig);
  const inRange = (step) => { const d = M.diatonic(tonic) + step; return d >= LOWEST && d <= HIGHEST; };
  const limits = { inRange, leap: (a, b) => melodic(noteAt(a), noteAt(b)) };
  const boxes = pick(rng, [[2, 3], [3, 2]]);
  const plans = boxes.map((count) => phrasePlan(rng, metre, count));
  const starts = [-3, -1, 0, 2, 4].filter((step) => inRange(step) && has(1, step));
  const start = pick(rng, starts);
  const first = singPhrase(rng, plans[0], [start, start], limits);
  if (!first) return null;
  const [opening] = first;
  const sung = first.flatMap(({ steps }) => steps);
  const [beforeLast, last] = sung.slice(-2);
  const [again, next] = opening.steps;
  const echoes = rng.bool(ECHO_SHARE) && Math.abs(again - last) <= FURTHEST_IN && limits.leap(last, again)
    && !sprawls(beforeLast, last, again) && !sprawls(last, again, next);
  if (echoes) plans[1][0] = opening;
  const second = singPhrase(rng, plans[1], sung.slice(-2), limits);
  if (!second) return null;
  [...first, ...second].filter((g) => g.boxed).forEach((g, i) => { g.letter = LETTERS[i]; });
  return { key, metre, sig, noteAt, phrases: [first, second] };
}

// Groups of notes as a stave, with a bracket over each that has a letter.
function staveOf({ metre, sig, noteAt }, groups, extra) {
  const notes = [];
  const brackets = [];
  groups.forEach(({ steps, rhythm, letter }) => {
    if (letter) brackets.push([notes.length, notes.length + steps.length - 1, letter]);
    steps.forEach((step, i) => notes.push({ ...noteAt(step), ...rhythm[i] }));
  });
  const barlines = RM.expectedBarlines({ timeSignature: metre, events: notes });
  const beams = RM.barBeams({ timeSignature: metre, events: notes, barlines });
  return { clef: "treble", keySignature: sig, notes, barlines, beams, brackets, ...extra };
}

// Why a group takes its chord, with nothing said of a group still to come.
function whyChord({ key, noteAt }, group, before, isLast) {
  const { steps, chord } = group;
  const name = (step) => M.spelledName(noteAt(step));
  const names = (list) => M.andList([...new Set(list.map(name))]);
  const own = steps.filter((step) => has(chord, step));
  const passing = steps.filter((step) => !has(chord, step));
  const owned = new Set(own.map(name)).size;
  const label = `<b>${numeral(chord)}</b>`;
  const others = couldBe(steps).filter((c) => c !== chord);
  const contains = `Chord ${label} is ${noteList(M.triad(key, "major", chord))}, which has ${names(own)}.`;
  const alone = ` No other choice has ${owned > 1 ? `${owned === 2 ? "both" : "all"} of those` : "that note"}.`;
  const between = passing.length ? ` ${names(passing)} ${new Set(passing.map(name)).size > 1 ? "are passing notes" : "is a passing note"}, moving by step between chord notes.` : "";
  if (!isLast) return contains + alone + between;
  const { name: cadence } = cadenceOf(before.chord, chord);
  return contains + between
    + (others.length ? ` ${M.andList(others.map(numeral))} would fit the notes too, but after ${numeral(before.chord)} only ${label} makes a cadence.` : "")
    + ` ${numeral(before.chord)} - ${numeral(chord)} is ${aOrAn(cadence)} <b>${cadence} cadence</b>.`;
}

function cadenceMelodyQuestion(rng) {
  const melody = drawUntil(() => composeMelody(rng), Boolean, 1000);
  const { key, metre, phrases } = melody;
  const systems = phrases.map((groups, i) => staveOf(melody, groups, i ? { barNumber: 5 } : { timeSignature: metre }));
  const words = `These are the first two phrases of a melody in <b>${key} major</b>. Choose a chord for each bracketed group of notes, so that each phrase ends with a cadence.`;
  // One order for all the groups, to be read once.
  const choices = rng.shuffle(CHORDS.map(numeral));
  const parts = phrases.flatMap((groups) => groups.map((group, i) => group.letter && {
    kind: "cadence-chord",
    prompt: `Which chord fits group <b>${group.letter}</b>?`,
    choices,
    answer: numeral(group.chord),
    explanation: whyChord(melody, group, groups[i - 1], i === groups.length - 1),
  }).filter(Boolean));
  return {
    prompt: words + systems.map(staffBlock).join(""),
    a11yText: [N.plainText(words), ...systems.map((spec, i) => `Phrase ${i + 1}. ${N.describe(spec)}`)].join(" "),
    extract: { parts },
    audio: () => audio.events(staffSound.soundOf(staveOf(melody, phrases.flat()))),
    meta: { type: "cadenceChords", key, mode: "major" },
  };
}

const api = { cadenceMelodyQuestion, couldBe };

export default api;
