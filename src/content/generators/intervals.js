// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* content/generators/intervals.js - question generators for the intervals
 * strand: tones and semitones, interval number and quality, compound intervals
 * and inversion.
 *
 * A generator takes the seeded rng and returns a fresh Question (see
 * core/validate.js); content/curriculum.js wires it to its topics.
 */
import M from "../../music.js";
import audio from "../../audio.js";
import curriculum from "../../core/curriculum-manifest.js";
import helpers from "../helpers.js";
import buildTasks from "../build-tasks.js";
import gradeScope from "../grade-scope.js";

const { pick, pickByAnswer, itemFromSet, newItemFromSet, choices, tieredChoices, neighbours, crossedChoices, tagsOn, staffBlock, kbBlock, keyName, aOrAn, cap, notePair, withNotes, asked, notExamined } = helpers;
const { buildIntervalQ, signatureFor, signatureWhy, KEY_FORMS } = buildTasks;
const { pickGradeKey, pickInScope, placeInAClef } = gradeScope;
const inKey = (q, key, mode, ...about) => Object.assign(q, { meta: { ...q.meta, key, mode, ...(about.length ? { about } : {}) } });
const SCOPE = curriculum.WRITTEN_SCOPE;

function intervalContrast(iv) {
  const noun = M.ordinal(iv.number);
  if ([1, 4, 5, 8].indexOf(M.simpleNumber(iv.number)) !== -1) {
    if (iv.quality === "perfect") return `These intervals are called <b>'perfect'</b> because medieval theorists considered them the purest consonances - they arise from the simplest frequency ratios (2:1, 3:2, 4:3) and were stable enough to close a phrase. A semitone wider gives an <b>augmented ${noun}</b>; a semitone narrower, a <b>diminished ${noun}</b>.`;
    if (iv.quality === "augmented") return `<b>Augmented</b> means enlarged: this ${noun} has been stretched a semitone beyond its perfect form. Narrow it by a semitone and it becomes a <b>perfect ${noun}</b>.`;
    return `<b>Diminished</b> means made smaller: this ${noun} has been shrunk a semitone below its perfect form. Widen it by a semitone and it becomes a <b>perfect ${noun}</b>.`;
  }
  if (iv.quality === "major") {
    if (iv.number === 2) return `A major 2nd is a whole step (2 semitones) - the standard step size. It appears between the tonic and 2nd degree of every major <i>and</i> natural minor scale (e.g. C to D in C major or C minor). A semitone narrower gives a <b>minor 2nd</b>; wider, an <b>augmented 2nd</b>.`;
    const exNote = { 3: "E", 6: "A", 7: "B" }[iv.number];
    return `In a major scale, the 3rd, 6th, and 7th above the tonic are all major - that is where these quality names come from. A <b>major ${noun}</b> is the ${noun} as it appears above the tonic in a major scale${exNote ? ` (e.g. C to ${exNote} in C major)` : ""}. A semitone narrower gives a <b>minor ${noun}</b>; wider, an <b>augmented ${noun}</b>.`;
  }
  if (iv.quality === "minor") {
    if (iv.number === 2) return `A minor 2nd is a half step (1 semitone) - the smallest interval in Western music. Unlike the 3rd, 6th, and 7th, the minor 2nd does not appear between the tonic and 2nd degree of any major or minor scale; 'minor' simply marks it as the smaller of the two step sizes. A semitone wider gives a <b>major 2nd</b>; narrower, a <b>diminished 2nd</b>.`;
    const exNote = { 3: "E♭", 6: "A♭", 7: "B♭" }[iv.number];
    return `In a natural minor scale, the 3rd, 6th, and 7th above the tonic are all minor - that is where these quality names come from. A <b>minor ${noun}</b> is the ${noun} as it appears above the tonic in a minor scale${exNote ? ` (e.g. C to ${exNote} in C minor)` : ""}. A semitone wider gives a <b>major ${noun}</b>; narrower, a <b>diminished ${noun}</b>.`;
  }
  if (iv.quality === "augmented") return `<b>Augmented</b> means enlarged: this ${noun} has been stretched a semitone beyond its major form. Narrow it by a semitone and it becomes a <b>major ${noun}</b>.`;
  return `<b>Diminished</b> means made smaller: this ${noun} has been shrunk a semitone below its minor form. Widen it by a semitone and it becomes a <b>minor ${noun}</b>.`;
}

const numberOf = (name) => M.parseIntervalName(name).number;
const sameNumber = (name, pool) => pool.filter((n) => numberOf(n) === numberOf(name));
const semitonesOf = (name) => { const { number, quality } = M.parseIntervalName(name); return M.intervalSemitones(number, quality); };
const bySize = (pool) => [...pool].sort((a, b) => numberOf(a) - numberOf(b) || semitonesOf(a) - semitonesOf(b));
// Choices for naming an interval: the other qualities of its number first, then the
// intervals nearest in size.
const NEAREST = 5;
const intervalChoices = (rng, name, pool) => tieredChoices(rng, name, [sameNumber(name, pool), neighbours(rng, bySize(pool), name, NEAREST)]);

/** @returns {[string, number]} */
const qualityAndNumber = (name) => { const { quality, number } = M.parseIntervalName(name); return [quality, number]; };
// Choices that cross an interval's quality with its number.
const crossedIntervals = (rng, name, pool, fallback = () => intervalChoices(rng, name, pool)) => crossedChoices(rng,
  qualityAndNumber(name), pool.map(qualityAndNumber), ([quality, number]) => `${quality} ${M.ordinal(number)}`, fallback);

// The interval to name and its choices. Every number is as likely as the rest, and choices
// with two or more intervals the grade adds lean a little toward those.
const INTERVAL_LEAN = 0.5;
function intervalFromSet(rng, pool, added, choicesFor) {
  const list = choicesFor(pickByAnswer(rng, pool, numberOf));
  const asked = list.filter((name) => pool.includes(name));
  const fresh = asked.filter((name) => added.includes(name));
  return { item: pick(rng, fresh.length > 1 && rng.bool(INTERVAL_LEAN) ? fresh : asked), list };
}

// How wide a picked interval is, to compare with the one asked about.
function widthNote(name) {
  const { number, quality } = M.parseIntervalName(name);
  return `${cap(aOrAn(name))} <b>${name}</b> spans ${number} letter names and ${M.semitoneCount(M.intervalSemitones(number, quality))}.`;
}

const TS_PAIRS = [
  ["E", "F", "semitone"], ["B", "C", "semitone"], ["C", "D", "tone"], ["F", "G", "tone"],
  ["G", "A", "tone"], ["A", "B", "tone"], ["D", "E", "tone"], ["C", "C#", "semitone"], ["F", "F#", "semitone"],
  ["E", "F#", "tone"], ["B", "C#", "tone"], ["Bb", "C", "tone"], ["A", "Bb", "semitone"], ["F#", "G", "semitone"],
];
function toneSemitoneQuestion(rng) {
  const [a, b, ans] = pick(rng, TS_PAIRS);
  const aBase = a[0], bBase = b[0];
  const noteA = M.parseSpelled(a, 4);
  // If b's letter wraps around below a (e.g. B→C), it lives in the next octave.
  const noteB = M.parseSpelled(b, M.LETTERS.indexOf(bBase) < M.LETTERS.indexOf(aBase) ? 5 : 4);
  const spec = { clef: "treble", notes: [noteA, noteB], accidentals: "all" };
  return {
    prompt: `Is the distance from <b>${a}</b> up to <b>${b}</b> a tone or a semitone?`,
    choices: choices(rng, ans, ["tone", "semitone"]),
    answer: ans,
    explanation: `${a} up to ${b} is a <b>${ans}</b> - ${ans === "semitone" ? "the smallest step, one key on the piano" : "two semitones"}.` + staffBlock(spec) + kbBlock([M.spelledToMidi(noteA), M.spelledToMidi(noteB)]),
    audio: () => audio.sequence([noteA, noteB]),
  };
}

// Four neighbouring interval numbers, noting any that a known slip in counting gives.
function intervalNumberChoices(rng, scale) {
  const pool = SCOPE[1].intervalNumbers;
  const numberTo = (n) => M.interval(scale[0], n).number;
  const semitonesTo = (n) => M.spelledToMidi(n) - M.spelledToMidi(scale[0]);
  const slips = (n) => [[M.ordinal(numberTo(n) - 1), "interval-exclusive-count"], [M.ordinal(semitonesTo(n)), "interval-semitone-count"]];
  const tops = scale.slice(1);
  const { item: top, list } = itemFromSet(rng, tops, pick(rng, tops), (n) => M.ordinal(numberTo(n)),
    (n) => rng.shuffle(neighbours(rng, pool, M.ordinal(numberTo(n)), 4)));
  const answer = M.ordinal(numberTo(top));
  return { top, offer: { choices: list, answer, meta: { type: "intervalNumber", number: numberTo(top), semitones: semitonesTo(top), distractors: tagsOn(list, answer, slips(top)) } } };
}

// Minor keys use the harmonic form.
function intervalNumberQuestion(rng, grade) {
  const { key, mode } = pickGradeKey(rng, grade);
  const sc = M.keyScale(key, mode);
  const { top, offer } = intervalNumberChoices(rng, sc);
  const iv = M.interval(sc[0], top);
  // From Grade 2 the point is to count letters whatever their signs.
  if (grade > 1 && ![sc[0], top].some((n) => n.accidental)) offer.meta.revises = true;
  const correct = M.ordinal(iv.number);
  const spec = placeInAClef(rng, grade, [sc[0], top]);
  return inKey(withNotes({
    ...asked("What is the <b>number</b> of this interval? (count the letter names)", spec),
    ...offer,
    explanation: `Counting ${M.spelledName(sc[0])} as 1, up to ${M.spelledName(top)} is ${iv.number} letter names - ${correct === "octave" || correct === "unison" ? "an " + correct : "a " + correct}. The number counts letter names; sharps and flats change the <i>quality</i>, not the number.`,
    audio: () => audio.sequence(spec.notes),
  }, (c) => {
    return `${cap(aOrAn(c))} <b>${c}</b> spans ${M.parseOrdinal(c)} letter names, counting both notes.`;
  }), key, mode, notePair(sc[0], top));
}

// Grade 3 measures up from the key note, in a key one of whose scales has the interval.
function aboveKeyNote(rng, name) {
  const { number, quality } = M.parseIntervalName(name);
  const { key, mode } = pickGradeKey(rng, 3, (k) => KEY_FORMS[k.mode].some(([form]) => {
    const [tonic, ...rest] = M.scale(k.key, form);
    return rest.some((n) => M.interval(tonic, n).name === name);
  }));
  const [low] = M.keyScale(key, mode);
  return { low, high: M.transpose(low, number, quality), key, mode };
}

function intervalQuestion(rng) {
  const pool = SCOPE[3].intervals;
  const { item, list } = intervalFromSet(rng, pool, SCOPE[3].added.intervals, (name) => intervalChoices(rng, name, pool));
  const { low, high, key, mode } = aboveKeyNote(rng, item);
  return inKey(nameIntervalQuestion(rng, 3, [low, high], list), key, mode);
}
// An interval to read and name, in any clef of the grade that can hold it.
// `nameOf` words the names it offers, and `why` ends the explanation.
function nameIntervalQuestion(rng, grade, pair, offered, { ask = "Name this interval, by number and type.", why = intervalContrast(M.interval(...pair)), nameOf = String } = {}) {
  const placed = placeInAClef(rng, grade, pair);
  const keySignature = grade > 4 ? signatureFor(rng, grade, pair) : undefined;
  const spec = { ...placed, ...(keySignature && { keySignature, accidentals: "bar" }) };
  const [low, high] = spec.notes;
  const iv = M.interval(low, high);
  const answer = nameOf(iv.name);
  return withNotes({
    ...asked(ask, spec),
    choices: offered.map(nameOf),
    answer,
    explanation: `${M.spelledName(low)} up to ${M.spelledName(high)} spans ${iv.number} letter names and ${M.semitoneCount(iv.semitones)}, making it ${aOrAn(answer)} <b>${answer}</b>. ${signatureWhy(keySignature, pair)}${why}`,
    audio: () => audio.sequence([low, high]),
    meta: { type: "interval", number: iv.number, quality: iv.quality, about: [notePair(low, high)] },
  }, widthNote);
}

// Grade 4 measures between any two notes of a key, not only up from the
// tonic, so the minor forms supply the augmented 2nd and 5th and the
// diminished 4th and 7th, and the major scale the augmented 4th and
// diminished 5th.
const G4_BY_NAME = new Map(SCOPE[4].intervals.map((name) => [name, []]));
[["minor", SCOPE[4].minorKeys], ["major", SCOPE[4].majorKeys]].forEach(([mode, keys]) => keys.forEach((key) => KEY_FORMS[mode].forEach(([form, formLabel]) => {
  const sc = [...M.scale(key, form), ...M.scale(key, form, 5).slice(1)];
  for (let i = 0; i < 7; i++) {
    for (let j = i + 1; j <= i + 7; j++) {
      const low = sc[i], high = sc[j];
      const iv = M.interval(low, high);
      if (G4_BY_NAME.has(iv.name)) G4_BY_NAME.get(iv.name).push({ low, high, iv, context: `${keyName(key)} ${formLabel}`, key, mode });
    }
  }
})));
// The name comes first, then a key and pair of notes that give it, so the
// intervals every scale holds many times do not crowd out the rarer ones.
const g4Named = (rng, name) => pick(rng, G4_BY_NAME.get(name));
const g4DiatonicInterval = (rng) => g4Named(rng, pickInScope(rng, 4, "intervals"));

function g4IntervalQuestion(rng) {
  const pool = SCOPE[4].intervals;
  const { item, list } = intervalFromSet(rng, pool, SCOPE[4].added.intervals, (name) => intervalChoices(rng, name, pool));
  const { low, high, iv, context, key, mode } = g4Named(rng, item);
  return inKey(nameIntervalQuestion(rng, 4, [low, high], list, { why: `Both notes belong to ${context}. ${intervalContrast(iv)}` }), key, mode);
}

function buildG4IntervalQuestion(rng) {
  const { low, high, context, key, mode } = g4DiatonicInterval(rng);
  return inKey(buildIntervalQ(rng, 4, [low, high], { context }), key, mode);
}

// Grade 5 names any interval, simple or compound, from any note: here the
// key notes of its keys. A root whose upper note would need more than a
// double sharp or flat is left out.
const isCompound = (name) => numberOf(name) > 8;
const isSimple = (name) => !isCompound(name);
const G5_SIMPLE = SCOPE[5].intervals.filter(isSimple);
const G5_COMPOUND = SCOPE[5].intervals.filter(isCompound);
const G5_ROOTS = [...new Set([...SCOPE[5].majorKeys, ...SCOPE[5].minorKeys])].map((key) => M.parseSpelled(key, 4));
const G5_PAIRS = new Map(SCOPE[5].intervals.map((name) => {
  const { number, quality } = M.parseIntervalName(name);
  const pairs = G5_ROOTS.map((root) => [root, M.transpose(root, number, quality)]).filter(([, high]) => Math.abs(high.accidental) <= 2);
  if (!pairs.length) throw new Error("No Grade 5 root gives a " + name);
  return [name, pairs];
}));
// An interval wider than an octave has two names, "major 10th" and "compound
// major 3rd", and each question uses one of them throughout.
const compoundWording = (rng) => pick(rng, [String, M.compoundName]);
function buildG5IntervalQuestion(rng) {
  return buildIntervalQ(rng, 5, pick(rng, G5_PAIRS.get(pickInScope(rng, 5, "intervals"))), { nameOf: compoundWording(rng) });
}

// Two notes of a Grade 5 interval and the four names to choose from.
function g5IntervalFrom(rng, keep, choicesFor) {
  const { item, list } = intervalFromSet(rng, SCOPE[5].intervals.filter(keep), SCOPE[5].added.intervals, choicesFor);
  return { pair: pick(rng, G5_PAIRS.get(item)), offered: list };
}

function intervalQualityQuestion(rng) {
  const { pair, offered } = g5IntervalFrom(rng, isSimple, (name) => intervalChoices(rng, name, G5_SIMPLE));
  return nameIntervalQuestion(rng, 5, pair, offered);
}

// Compound intervals (greater than an octave). The simple interval an octave
// smaller is the likeliest slip, so a third of the questions offer it: it is never
// right, so more would make it a clue.
const COMPOUND_REACH = 3;
function compoundChoices(rng, name) {
  const near = G5_COMPOUND.filter((n) => Math.abs(numberOf(n) - numberOf(name)) <= COMPOUND_REACH);
  const octaveLower = G5_SIMPLE.filter((n) => numberOf(n) === numberOf(name) - 7).concat(sameNumber(name, G5_COMPOUND));
  const [first, second] = rng.bool(1 / 3) ? [octaveLower, near] : [near, octaveLower];
  return crossedIntervals(rng, name, first, () => crossedIntervals(rng, name, second, () => intervalChoices(rng, name, G5_COMPOUND)));
}

function compoundIntervalQuestion(rng) {
  const { pair, offered } = g5IntervalFrom(rng, isCompound, (name) => compoundChoices(rng, name));
  const { name } = M.interval(...pair);
  const simple = M.simpleName(name);
  return nameIntervalQuestion(rng, 5, pair, offered, {
    ask: "This interval is wider than an octave. Name it, by number and type.",
    why: `Take away an octave (7 letter names) and ${aOrAn(simple)} <b>${simple}</b> is left, so it can be called either ${aOrAn(name)} <b>${name}</b> or a <b>${M.compoundName(name)}</b>.`,
    nameOf: compoundWording(rng),
  });
}

// Interval inversion, for the simple intervals whose inversion Grade 5 also
// names.
const invertible = (name) => {
  const { number, quality } = M.parseIntervalName(name);
  return number < 8 && G5_SIMPLE.includes(M.invertInterval(number, quality).name);
};
function intervalInversionQuestion(rng) {
  const inversionOf = (name) => { const { number, quality } = M.parseIntervalName(name); return M.invertInterval(number, quality).name; };
  const pool = G5_SIMPLE.filter(invertible);
  const { item, list } = newItemFromSet(rng, pool, SCOPE[5].added.intervals, inversionOf, (name) => crossedIntervals(rng, inversionOf(name), pool));
  const { number: num, quality: qual } = M.parseIntervalName(item);
  const original = qual + " " + M.ordinal(num);
  const inv = M.invertInterval(num, qual);
  // Concrete example rooted on C for the explanation staff.
  const exLow = M.parseSpelled("C", 4);
  const exHigh = M.transpose(exLow, num, qual);
  const exInvHigh = M.transpose(exHigh, inv.number, inv.quality);
  const spec1 = { clef: "treble", notes: [exLow, exHigh], label: `${original}: C up to ${M.spelledName(exHigh)}` };
  const spec2 = { clef: "treble", notes: [exHigh, exInvHigh], label: `${inv.name}: ${M.spelledName(exHigh)} up to ${M.spelledName(exInvHigh)}` };
  const qualityRule = qual === inv.quality ? `a ${qual} interval stays ${qual}` : `the quality flips (${qual} becomes ${inv.quality})`;
  const [size, rest] = [exHigh, exInvHigh].map((n, i) => M.spelledToMidi(n) - M.spelledToMidi([exLow, exHigh][i]));
  return notExamined(withNotes({
    prompt: `What is the <b>inversion</b> of ${aOrAn(original)} <b>${original}</b>?`,
    choices: list,
    answer: inv.name,
    explanation: `Invert ${aOrAn(original)} ${original} and you get ${aOrAn(inv.name)} <b>${inv.name}</b>: the numbers add up to 9 (${num} + ${inv.number}), and ${qualityRule}. The sum-to-9 rule follows from the octave: both intervals together span 8 letter-names (C to C), but the shared boundary note is counted in both, so ${num} + ${inv.number} = 8 + 1 = 9. The semitones add up to 12 (${size} + ${rest}), so the wider one is, the narrower the other.`
      + `<div style="display:flex;gap:12px;align-items:flex-start;flex-wrap:wrap;margin-top:10px">`
      + `<div><div class="muted text-small" style="margin-bottom:2px">${original}</div>${staffBlock(spec1)}</div>`
      + `<div><div class="muted text-small" style="margin-bottom:2px">inverted → ${inv.name}</div>${staffBlock(spec2)}</div>`
      + `</div>`,
    meta: { type: "interval", number: inv.number, quality: inv.quality, about: [`inversion: ${[original, inv.name].sort().join(" and ")}`] },
  }, (c) => `${widthNote(c)} An interval and its inversion together span an octave, 12 semitones.`));
}

// Two notes that make an interval the grade names, other than a unison: { low, high }, and
// before Grade 3, when an interval is only a number of notes up a scale, its { key, mode }.
function intervalPair(rng, grade) {
  if (grade < 3) {
    const { key, mode } = pickGradeKey(rng, grade);
    const [low, ...rest] = M.keyScale(key, mode);
    return { low, high: pick(rng, rest), key, mode };
  }
  const name = pickInScope(rng, Math.min(grade, 5), "intervals", (n) => semitonesOf(n) > 0);
  if (grade === 3) return pairOnly(aboveKeyNote(rng, name));
  if (grade === 4) return pairOnly(g4Named(rng, name));
  const [low, high] = pick(rng, G5_PAIRS.get(name));
  return { low, high };
}
const pairOnly = ({ low, high }) => ({ low, high });

const api = { intervalPair, toneSemitoneQuestion, intervalNumberQuestion, intervalQuestion,
  g4IntervalQuestion, buildG4IntervalQuestion, buildG5IntervalQuestion, intervalQualityQuestion,
  compoundIntervalQuestion, intervalInversionQuestion };

export default api;
