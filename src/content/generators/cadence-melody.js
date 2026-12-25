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
 *   couldBe(degrees) -> the chords, as degrees, that a learner might fit to a group,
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
import chordsData from "../data/chords.js";

const { pick, drawUntil, staffBlock, aOrAn, noteList, triadDegrees, melodic } = helpers;
const { scopeChords } = buildTasks;
const SCOPE = curriculum.WRITTEN_SCOPE[5];

const CHORDS = scopeChords(5).degrees;
const numeral = (degree) => M.romanNumeral("C", "major", degree);
const CHOICES = CHORDS.map(numeral);
const PAIRS = chordsData.CADENCE_PAIRS.filter((pair) => SCOPE.cadences.includes(pair.name));
const cadenceOf = (a, b) => PAIRS.find(({ chords }) => chords[0] === a && chords[1] === b);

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

// Every way to sing `rhythm` over `chord` after the note `from`, as steps above the key
// note. `weak[i]` says whether a passing note may fall there.
function linesOver({ chord, weak }, from, sung) {
  const { inRange, leap } = sung;
  const end = weak.length - 1;
  const extend = (line) => {
    const i = line.length;
    if (i > end) return [line];
    const last = i ? line[i - 1] : from;
    const passing = i > 1 && !has(chord, last);
    const reach = i ? FURTHEST_WITHIN : FURTHEST_IN;
    const options = passing ? [2 * last - line[i - 2]]
      : Array.from({ length: 2 * reach + 1 }, (_, k) => last - reach + k);
    return options.filter((step) => inRange(step) && leap(last, step)
      && (has(chord, step) ? step !== last || i === 0 : !passing && i > 0 && i < end && weak[i] && byStep(last, step)))
      .flatMap((step) => extend([...line, step]));
  };
  return extend([]);
}

// The groups of one phrase, in order: { chord, rhythm, weak, bar, boxed }.
function phrasePlan(rng, metre, boxes) {
  const cadence = rng.pickWeighted(Object.keys(CLOSES), (name) => CADENCE_WEIGHT[name]);
  const [first, second, last] = pick(rng, CLOSES[cadence]);
  const { whole, half, last: ends } = METRES[metre];
  const halfBar = RM.metre(metre).bar / 2;
  const group = (chord, bar, rhythms, boxed) => {
    const rhythm = values(pick(rng, rhythms));
    let at = 0;
    const weak = rhythm.map(({ duration, dots }) => {
      const starts = at;
      at += RM.valueTicks(duration, dots);
      return !half || starts % halfBar !== 0;
    });
    return { chord, bar, rhythm, weak, boxed };
  };
  const inThree = boxes === 3;
  if (inThree && half && rng.bool()) {
    return [group(1, 0, whole, false), group(first === 1 ? pick(rng, [4, 5]) : 1, 1, whole, false),
      group(first, 2, half, true), group(second, 2, half, true), group(last, 3, ends, true)];
  }
  return [group(1, 0, whole, false), group(first, 1, whole, inThree), group(second, 2, whole, true), group(last, 3, ends, true)];
}

const endOf = ({ steps }) => steps[steps.length - 1];

// Sings `plan` from the note `from`, or gives null where a group has no line that will do.
function singPhrase(rng, plan, from, sung, opening) {
  const groups = [];
  for (const [i, group] of plan.entries()) {
    const before = groups[i - 1];
    const last = before ? endOf(before) : from;
    // A leading note at the end of V rises to the key note.
    const leads = before && before.chord === 5 && group.chord === 1 && degreeAt(last) === 7;
    const lines = (i === 0 && opening ? [opening] : linesOver(group, last, sung)).filter((steps) => (!leads || steps[0] === last + 1)
      && (!group.boxed || settles(steps, group.chord, i === plan.length - 1 && before.chord)));
    if (!lines.length) return null;
    const passing = lines.filter((steps) => steps.some((step) => !has(group.chord, step)));
    groups.push({ ...group, steps: pick(rng, group.boxed && passing.length && rng.bool(PASSING_SHARE) ? passing : lines) });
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
  const sung = { inRange, leap: (a, b) => melodic(noteAt(a), noteAt(b)) };
  const boxes = pick(rng, [[2, 3], [3, 2]]);
  const plans = boxes.map((count) => phrasePlan(rng, metre, count));
  const starts = [-3, -1, 0, 2, 4].filter((step) => inRange(step) && has(1, step));
  const first = singPhrase(rng, plans[0], pick(rng, starts), sung);
  if (!first) return null;
  const [opening] = first;
  const end = endOf(first[first.length - 1]);
  const echoes = rng.bool(ECHO_SHARE) && Math.abs(opening.steps[0] - end) <= FURTHEST_IN && sung.leap(end, opening.steps[0]);
  if (echoes) plans[1][0] = opening;
  const second = singPhrase(rng, plans[1], end, sung, echoes && opening.steps);
  return second && { key, metre, sig, noteAt, phrases: [first, second] };
}

// A run of groups as a stave, with the bracketed ones lettered from `letters`.
function staveOf({ metre, sig, noteAt }, groups, letters, barNumber) {
  const notes = [];
  const barlines = [];
  const brackets = [];
  groups.forEach(({ steps, rhythm, bar, boxed }, g) => {
    if (g && bar !== groups[g - 1].bar) barlines.push(notes.length - 1);
    if (boxed) brackets.push([notes.length, notes.length + steps.length - 1, letters[brackets.length]]);
    steps.forEach((step, i) => notes.push({ ...noteAt(step), ...rhythm[i] }));
  });
  const beams = RM.barBeams({ timeSignature: metre, events: notes, barlines });
  return { clef: "treble", keySignature: sig, timeSignature: metre, notes, barlines, beams, brackets, ...(barNumber && { barNumber }) };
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
  const { key, phrases } = melody;
  const boxedIn = phrases.map((groups) => groups.filter((g) => g.boxed));
  const letters = boxedIn.map((boxed, i) => (i ? LETTERS.slice(boxedIn[0].length) : LETTERS.slice(0, boxed.length)));
  const systems = phrases.map((groups, i) => staveOf(melody, groups, letters[i], i && 5));
  delete systems[1].timeSignature;
  const whole = staveOf(melody, [...phrases[0], ...phrases[1].map((g) => ({ ...g, bar: g.bar + 4 }))], LETTERS);
  const words = `These are the first two phrases of a melody in <b>${key} major</b>. Choose a chord for each bracketed group of notes, so that each phrase ends with a cadence.`;
  const parts = phrases.flatMap((groups, p) => boxedIn[p].map((group, i) => {
    const at = groups.indexOf(group);
    return {
      kind: "cadence-chord",
      prompt: `Which chord fits group <b>${letters[p][i]}</b>?`,
      choices: CHOICES,
      answer: numeral(group.chord),
      explanation: whyChord(melody, group, groups[at - 1], at === groups.length - 1),
    };
  }));
  return {
    prompt: words + systems.map(staffBlock).join(""),
    a11yText: [M.spokenAccidentals(words.replace(/<[^>]+>/g, "")), ...systems.map((spec, i) => `Phrase ${i + 1}. ${N.describe(spec)}`)].join(" "),
    extract: { parts },
    audio: () => audio.events(staffSound.soundOf(whole)),
    meta: { type: "cadenceChords", key, mode: "major" },
  };
}

const api = { cadenceMelodyQuestion, couldBe };

export default api;
