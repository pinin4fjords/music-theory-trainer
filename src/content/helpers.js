// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* content/helpers.js - authoring helpers for the content files.
 *
 * `Q` and `QM` wire a generator to its learning objective (core/objectives.js);
 * the rest are the rng-threaded choice builders and the staff, keyboard and
 * plain-text (a11y) helpers that generators share.
 *
 * Default export: the helpers, which the content files import. Only
 * content/index.js publishes the content tree the rest of the app reads.
 */
import M from "../music.js";
import O from "../core/objectives.js";
import N from "../notation.js";
import givesAway from "../core/gives-away.js";

function Q(id, title, strand, taskKind, difficulty, generator) {
  return O.wrap(O.define(id, title, strand, taskKind, difficulty), generator);
}

// `select` picks a generator's index from the rng, or is an array of
// relative weights, one per generator.
function QM(generators, select) {
  if (!Array.isArray(select)) return O.mix(generators, select);
  const indices = generators.map((_, i) => i);
  return O.mix(generators, (rng) => rng.pickWeighted(indices, (i) => select[i]));
}

// --- Authoring helpers (all rng-threaded) ------------------------------

function pick(rng, arr) { return rng.pick(arr); }

// A stage's drills mostly ask what that stage adds: this share of draws comes
// from its `added` scope, the rest from the whole cumulative list, so earlier
// material is still revised.
const ADDED_SHARE = 0.5;
function pickAdded(rng, all, added) {
  return rng.bool(ADDED_SHARE) && added.length ? pick(rng, added) : pick(rng, all);
}

// `all` in the order repeated pickAdded draws would give. Wrong choices taken in
// this order are offered about as often as they are right; an even draw would
// make an added item usually the answer whenever it is offered.
function orderAdded(rng, all, added) {
  const left = [...all];
  const out = [];
  while (left.length) {
    const next = pickAdded(rng, left, left.filter((x) => added.includes(x)));
    out.push(...left.splice(left.indexOf(next), 1));
  }
  return out;
}

// An item from `pool` chosen so that each answer is equally likely, however many
// items share it, so that no answer is right by habit. `answerOf(item)` gives
// a string or a number.
function pickByAnswer(rng, pool, answerOf) {
  const answer = pick(rng, [...new Set(pool.map(answerOf))]);
  return pick(rng, pool.filter((x) => answerOf(x) === answer));
}

// Choices, and the item to ask about, one of `items`. Choices made for one answer can
// show which it is by the company it keeps: a number beside the slips made from it, or
// what a grade adds beside what it does not. So they are made for `first`, then the
// answer is drawn evenly from those that are some item's.
function itemFromSet(rng, items, first, answerOf, choicesFor) {
  const list = choicesFor(first);
  return { item: askedFrom(rng, items, list, answerOf), list };
}
function askedFrom(rng, items, list, answerOf) {
  const answer = pick(rng, list.filter((c) => items.some((x) => answerOf(x) === c)));
  return pick(rng, items.filter((x) => answerOf(x) === answer));
}

// The same for a drill that mostly asks what its grade adds. A set holds two or more
// new answers, so that asking for them a little more often marks neither.
const NEW_LEAN = 0.25;
const TRIES_FOR_TWO_NEW = 20;
function newItemFromSet(rng, items, added, answerOf, choicesFor) {
  const fresh = items.filter((x) => added.includes(x));
  let list = [];
  let asked = [];
  const enough = () => new Set(asked.map(answerOf)).size > 1;
  for (let i = 0; i < TRIES_FOR_TWO_NEW && !enough(); i++) {
    list = choicesFor(pickAdded(rng, items, fresh));
    asked = fresh.filter((x) => list.includes(answerOf(x)));
  }
  return { item: askedFrom(rng, enough() && rng.bool(NEW_LEAN) ? asked : items, list, answerOf), list };
}

// Marks a question on something a lower grade already asks.
const revision = (item, grade) => (item.lvl < grade ? { revises: true } : {});

function drawUntil(make, fits, limit = 200) {
  for (let tries = 0; tries < limit; tries++) {
    const drawn = make();
    if (fits(drawn)) return drawn;
  }
  throw new Error("No draw fits");
}

// n answer choices including the correct one plus distinct distractors.
// Pass excludeEnharmonic: true for questions whose answer is a specific
// note/pitch, so no two choices sound the same: F# is never a "wrong" choice
// beside Gb, and C# and Db never both appear, which would mark both wrong.
function choices(rng, correct, distractors, n = 4, { excludeEnharmonic = false } = {}) {
  const key = excludeEnharmonic ? M.pitchClass : undefined;
  return tieredChoices(rng, correct, [distractors], { n, key });
}

// Up to n - 1 distractors taken tier by tier, so the first tiers (the closest
// relatives of the answer) are used up before the later ones are touched.
// Choices with the same `key` count as the same choice.
function tieredChoices(rng, correct, tiers, { n = 4, key = (d) => d } = {}) {
  const out = [];
  const taken = new Set([key(correct)]);
  for (const tier of tiers) {
    for (const d of rng.shuffle([...new Set(tier)])) {
      if (out.length >= n - 1) break;
      if (taken.has(key(d))) continue;
      taken.add(key(d));
      out.push(d);
    }
  }
  return rng.shuffle([correct, ...out]);
}

// The `span` neighbours around `item` on `ladder`, a list in order of size, pushed in
// at its ends. Where a size is judged by eye or ear, an answer far from the right one is
// ruled out at a glance, so choices come from here.
function neighbours(rng, ladder, item, span) {
  const before = Math.floor((span - rng.int(0, 1)) / 2);
  const start = Math.max(0, Math.min(ladder.indexOf(item) - before, ladder.length - span));
  return ladder.slice(start, start + span);
}

// Wrong answers that each alter the right one leave it the choice most like the
// others, which shows without the skill. So near misses are built from two
// independent changes: the right answer, each change alone, and both together.
// Every choice then has the same likeness to the rest. Each change should give
// something that could be right for another question: one that is wrong at sight
// rules out both the choices that have it.

// The right answer, then n - 1 wrong ones: version(a, b) gives what results
// from making the first change, the second, both or neither.
function crossed(rng, version, n = 4) {
  return [version(false, false), ...rng.shuffle([version(true, false), version(false, true), version(true, true)]).slice(0, n - 1)];
}

// The right answer, then three wrong ones, made from two changes given as
// values: build(changes) makes a version from the list of changes in it, empty
// for the answer.
function crossedChanges(rng, a, b, build) {
  return crossed(rng, (first, second) => build([...(first ? [a] : []), ...(second ? [b] : [])]));
}

// Four choices for an answer with two parts, such as an interval's quality and
// number: [a, b] first, then three pairs from `pool` that change one part or
// both. Null if the pool has no such four.
function crossedPairs(rng, [a, b], pool) {
  const has = (x, y) => pool.some(([p, q]) => p === x && q === y);
  const corners = pool.filter(([p, q]) => p !== a && q !== b && has(p, b) && has(a, q));
  if (!corners.length) return null;
  const [p, q] = pick(rng, corners);
  return crossed(rng, (first, second) => [first ? p : a, second ? q : b]);
}

// Shuffled choices for an answer with two parts, from crossedPairs, worded by
// `format`; fallback() gives them if the pool has too few.
function crossedChoices(rng, answer, pool, format, fallback) {
  const pairs = crossedPairs(rng, answer, pool);
  return pairs ? rng.shuffle(pairs.map(format)) : fallback();
}

// Options for staveChoices with two faults crossed. `right` is whatever draw()
// needs to make the right stave. Each of `axes` lists faults that exclude each
// other, { change, note }: change(state) gives `right` or a faulty version of it
// with the fault made, and faults on earlier axes are made first. draw(state)
// gives null for a stave that can't be offered. Empty if no two faults cross.
function crossedStaves(rng, axes, right, draw, n = 4) {
  const pairs = axes.flatMap((axis, i) => axes.slice(i + 1).flatMap((other) => axis.flatMap((a) => other.map((b) => [a, b]))));
  for (const [a, b] of rng.shuffle(pairs)) {
    const options = crossedChanges(rng, a, b, (faults) => ({ spec: draw(faults.reduce((state, f) => f.change(state), right)), note: faults[0]?.note }));
    if (options.every((o) => o.spec) && new Set(options.map((o) => N.staffHTML(o.spec))).size === 4) return options.slice(0, n);
  }
  return [];
}

// Choices that offer the wrong answers a known misconception produces before
// any others. `tagged` is [[choice, misconceptionId]]; the tags of those
// that make it onto the list go in `distractors` for core/diagnose.js.
function taggedChoices(rng, correct, tagged, rest, { n = 4, key = (d) => d } = {}) {
  const list = tieredChoices(rng, correct, [tagged.map(([c]) => c), rest], { n, key });
  return { choices: list, distractors: tagsOn(list, correct, tagged) };
}

function tagsOn(list, correct, tagged) {
  const distractors = {};
  tagged.forEach(([c, id]) => { if (c !== correct && list.includes(c) && !(c in distractors)) distractors[c] = id; });
  return distractors;
}

// Says what each wrong choice of `q` really is or would mean, as a hint for a
// learner who picks it: noteOf(choice) gives HTML, or nothing. A note that
// would name the answer is left out.
function withNotes(q, noteOf) {
  const notes = q.choices.filter((c) => c !== q.answer).map((c) => [c, noteOf(c)])
    .filter(([c, note]) => note && !givesAway.namesAnswer(note, q, c));
  return notes.length ? Object.assign(q, { meta: { ...q.meta, choiceNotes: Object.fromEntries(notes) } }) : q;
}

// A question answered by choosing one of several staves. The first of
// `options` ({ spec, note }) is right; `note` hints at what is wrong with each
// of the others. Options that draw the same stave count once.
function staveChoices(rng, q, options, n = 4) {
  const notes = new Map();
  options.forEach(({ spec, note }) => {
    const html = N.staffHTML(spec);
    if (!notes.has(html) && notes.size < n) notes.set(html, note);
  });
  const list = [...notes.keys()];
  return withNotes({ ...q, choices: rng.shuffle(list), answer: list[0] }, (c) => notes.get(c));
}

// Question fields asking `ask` (HTML) about the staff of `spec`.
function asked(ask, spec) {
  return { prompt: ask + staffBlock(spec), a11yText: a11y(N.plainText(ask), spec) };
}

// Marks a question as going past what its grade is examined on: `tag` in a pill, then `note`.
function asExtra(q, tag, note) {
  q.prompt = `<p class="beyond-note"><span class="pill outline">${tag}</span> <span class="muted">${note}</span></p>` + q.prompt;
  if (q.a11yText) q.a11yText = `${tag}. ${note} ${q.a11yText}`;
  return q;
}

// Marks a question on something the exam leaves out at every grade.
const notExamined = (q) => asExtra(q, "Extra", "Not something the exam asks, so it doesn't count towards moving up a grade.");

/** `work(of)`, done once for each object. */
function kept(work) {
  const known = new WeakMap();
  return (of) => {
    if (!known.has(of)) known.set(of, work(of));
    return known.get(of);
  };
}

const indicesWhere = (list, test) => list.flatMap((x, i) => (test(x, i) ? [i] : []));

const altered = (n, by) => M.spelled(n.letter, n.accidental + by, n.octave);

// `n` a semitone out, by the sign most likely to be mistaken for it: dropped
// where it has one; where it has not, added to match the signs of the notes
// `among` which it stands. An E♯, B♯, C♭ or F♭ is written only where most of those
// have signs, as a sign of the other kind would look wrong there.
function misspelt(rng, n, among) {
  if (n.accidental) return altered(n, -Math.sign(n.accidental));
  const matching = Math.sign(among.reduce((sum, m) => sum + m.accidental, 0));
  const mostSigned = among.filter((m) => m.accidental).length > among.length / 2;
  if ("EBCF".includes(n.letter) && !mostSigned) return altered(n, "EB".includes(n.letter) ? -1 : 1);
  return altered(n, matching || pick(rng, [-1, 1]));
}

// A note's name, with a natural sign where it has no other.
const { nameWithSign } = M;

// A statement to judge, with any staves it is about.
function trueOrFalse(statement, isTrue, specs, rest) {
  return {
    prompt: `True or false? ${statement}` + specs.map(staffBlock).join(""),
    a11yText: [`True or false? ${N.plainText(statement)}`, ...specs.map((s) => s.label || N.describe(s))].join(" "),
    choices: ["True", "False"],
    answer: isTrue ? "True" : "False",
    ...rest,
  };
}

const ORDINALS = ["1st", "2nd", "3rd", "4th", "5th", "6th", "7th", "8th"];
// "the 2nd and 5th notes", from indices.
const notesAt = (places) => `the ${M.andList(places.map((i) => ORDINALS[i]))} note${places.length > 1 ? "s" : ""}`;

function poolPitch(pool, note) {
  return pool.find((x) => M.sameSound(M.parseSpelled(x), note));
}

function staffBlock(spec) {
  return `<div class="staff-wrap">${N.staffHTML(spec)}</div>`;
}

function kbBlock(midiSet, opts) {
  return `<div class="kb-wrap">${N.keyboardHTML(midiSet, opts)}</div>`;
}

// Plain-text alternative for a staff-bearing prompt.
function a11y(text, spec) {
  return text + " " + (spec.label || N.describe(spec));
}

function keyName(key) { return M.spelledName(M.parseSpelled(key)); }

const aOrAn = M.aOrAn;

const cap = M.capitalise;
// The end of a sentence whose last words are `html`, which may be an abbreviation with a full stop of its own.
const ended = (html) => (/\.$/.test(N.plainText(html, true)) ? html : `${html}.`);

const sigCount = M.sigCount;
// A key signature's size in words, for a sentence that may be about any key.
const signsText = (sig) => (sig.count ? sigCount(sig) : "no sharps or flats");

// "F♯ C♯ G♯"
function sigOrder(sig) { return sig.accidentals.map((l) => l + (sig.type === "sharp" ? "♯" : "♭")).join(" "); }

// An interval's two notes as a subject for meta.about.
const notePair = (low, high) => `${M.spelledName(low)} up to ${M.spelledName(high)}`;

function noteList(notes) { return notes.map((n) => M.spelledName(n)).join("-"); }

// `bass` plus a note at each [number, quality] interval above it.
const DOMINANT_7TH = [[3, "major"], [5, "perfect"], [7, "minor"]];
const DIMINISHED_7TH = [[3, "minor"], [5, "diminished"], [7, "diminished"]];
const HALF_DIMINISHED_7TH = [[3, "minor"], [5, "diminished"], [7, "minor"]];
function stack(bass, intervals) {
  return [bass, ...intervals.map(([num, qual]) => M.transpose(bass, num, qual))];
}

// The harmonic chromatic scale over an octave: one note each for the tonics and
// the dominant, two on every other line and space, the same way up and down.
// A note's index is its number of semitones above the tonic.
function harmonicChromatic(tonic) {
  return stack(tonic, [
    [2, "minor"], [2, "major"], [3, "minor"], [3, "major"], [4, "perfect"], [4, "augmented"],
    [5, "perfect"], [6, "minor"], [6, "major"], [7, "minor"], [7, "major"], [8, "perfect"],
  ]);
}

const byOctaves = (notes, octaves) => notes.map((n) => M.spelled(n.letter, n.accidental, n.octave + octaves));

// Move a chord by whole octaves so its lowest note is `floor` or up to a 7th above.
function placeFrom(notes, floor) {
  const k = Math.ceil((M.diatonic(floor) - M.diatonic(notes[0])) / 7);
  return byOctaves(notes, k);
}

// The notes moved by whole octaves so they sit around the middle line.
function centreOn(notes, clef) {
  const mean = notes.reduce((sum, n) => sum + M.diatonic(n), 0) / notes.length;
  return byOctaves(notes, Math.round((N.middleLine(clef) - mean) / 7));
}
const TREBLE_CHORD_FLOOR = M.spelled("B", 0, 3);

// A chord and the chord it moves to, as one sound for audio().events().
const resolving = (chord, next) => [{ at: 0, beats: 2.4, notes: chord }, { at: 2.6, beats: 2.4, notes: next }];

// Move a spelled note `steps` diatonic steps (accidental reset), for seeding a
// start position a little away from the target so there is something to do.
function diatonicShift(n, steps) { return M.fromDiatonic(M.diatonic(n) + steps); }

function phrase(rng, n, extra) {
  const start = diatonicShift(M.spelled("E", 0, 4), rng.int(0, 5));
  const dir = rng.bool() ? 1 : -1;
  return Array.from({ length: n }, (_, i) => Object.assign(diatonicShift(start, dir * [0, 1, 2, 1, 0, 1][i]), extra ? extra(i) : {}));
}

// Two crotchet-minim bars with a curve between bars: a tie (same pitch) or a
// slur (a step apart).
function tieSpec(rng, slur) {
  const n = phrase(rng, 3);
  const held = Object.assign({}, n[1], { duration: "h" });
  const next = slur ? diatonicShift(n[1], 1) : n[1];
  return {
    clef: "treble", timeSignature: "3/4", barlines: [1],
    notes: [n[0], slur ? held : Object.assign(held, { tieToNext: true }), next, Object.assign({}, n[2], { duration: "h" })],
    slurs: slur ? [[1, 2]] : [],
    label: `Treble clef, time signature 3/4. A curved line joins ${N.noteName(held)} in the first bar to ${N.noteName(next)} in the second.`,
  };
}

// `length` diatonic positions moving by steps and skips, starting within
// `start` of the clef's middle line and turning back before passing `reach`.
function clefWalk(rng, clef, start, reach, length = 4) {
  const middle = N.middleLine(clef);
  let p = middle + rng.int(-start, start);
  const positions = [p];
  for (let i = 1; i < length; i++) {
    const next = p + pick(rng, [-2, -1, 1, 2]);
    p = Math.abs(next - middle) <= reach ? next : p - (next - p);
    positions.push(p);
  }
  return positions;
}

// Whether a melody can move between two notes: by no augmented or diminished
// interval, such as the step from the 6th of a minor key to its raised 7th.
const melodic = (a, b) => /^(perfect|major|minor)$/.test(M.interval(a, b).quality);

// Notes of a key by diatonic step, spelled from its major or harmonic minor
// scale, and the scale degree (1-7) of any step.
function keyPitches(key, mode) {
  const scale = M.keyScale(key, mode, 3);
  const spelling = Object.fromEntries(scale.slice(0, 7).map((n) => [n.letter, n.accidental]));
  const tonic = M.diatonic(scale[0]);
  const at = (d) => { const n = M.fromDiatonic(d); return M.spelled(n.letter, spelling[n.letter], n.octave); };
  const nextSteps = new Map();
  return {
    at,
    // Where a melody may go from step `d`, likelier moves listed twice.
    nextFrom: (d) => {
      if (!nextSteps.has(d)) nextSteps.set(d, [-2, -1, -1, 1, 1, 2, 3, -3].map((step) => d + step).filter((to) => melodic(at(d), at(to))));
      return nextSteps.get(d);
    },
    degree: (d) => (((d - tonic) % 7) + 7) % 7 + 1,
  };
}

// The scale degrees (1-7) of the triad on `root`, root first.
const triadDegrees = (root) => [0, 2, 4].map((step) => ((root - 1 + step) % 7) + 1);

// A melody's next-note function: steps and small leaps in the key, starting
// on a note of the tonic triad near `centre` and staying within `reach` steps
// of it.
function keyWalk(rng, pitches, centre, reach) {
  let d = centre + rng.int(-2, 2);
  while (![1, 3, 5].includes(pitches.degree(d))) d += 1;
  return () => {
    const out = pitches.at(d);
    d = pick(rng, pitches.nextFrom(d).filter((to) => Math.abs(to - centre) <= reach));
    return out;
  };
}

// Whether a melody sounds in the key of `pitches`: it ends on the key note and
// has the 3rd that makes the key major or minor.
function settles(pitches, notes) {
  const degrees = notes.map((n) => pitches.degree(M.diatonic(n)));
  return degrees.at(-1) === 1 && degrees.includes(3);
}

// Sets each item's `lvl` to the grade `table` ({ grade: [keys] }) lists it
// under: Infinity when no grade does.
function stampGrades(items, table, keyOf) {
  const gradeOf = new Map(Object.entries(table).flatMap(([g, names]) => names.map((name) => [name, +g])));
  items.forEach((item) => { item.lvl = gradeOf.get(keyOf(item)) ?? Infinity; });
}

// Why one octave of a melodic minor scale has the 6th and 7th it does, naming
// them; `notes` are in the order written.
function melodicMinorWhy(notes, descending) {
  const tonic = M.spelledName(notes[0]);
  const [sixth, seventh] = (descending ? [2, 1] : [5, 6]).map((i) => `<b>${M.spelledName(notes[i])}</b>`);
  return descending
    ? `Coming down, the line moves away from the upper ${tonic} and needs no leading note, so ${tonic} melodic minor uses ${seventh} and ${sixth}, the same notes as ${tonic} natural minor.`
    : `Going up, ${tonic} melodic minor has ${seventh} as its leading note, a semitone below ${tonic}, and ${sixth} before it, so there is no augmented 2nd between the two.`;
}

const api = { NEW_LEAN, drawUntil, itemFromSet, newItemFromSet, revision, Q, QM, pick, pickAdded, orderAdded, pickByAnswer, choices, tieredChoices, neighbours, crossed, crossedChanges, crossedPairs, crossedChoices, crossedStaves, altered, misspelt, taggedChoices, tagsOn, withNotes, staveChoices, asked, asExtra, notExamined, kept, indicesWhere, nameWithSign, trueOrFalse, ORDINALS, notesAt, plain: N.plainText, poolPitch, staffBlock,
  kbBlock, a11y, keyName, aOrAn, andList: M.andList, clefWalk, cap, ended, sigCount, signsText, sigOrder, noteList, notePair, stack, DOMINANT_7TH, DIMINISHED_7TH, HALF_DIMINISHED_7TH, harmonicChromatic, placeFrom, byOctaves, centreOn,
  TREBLE_CHORD_FLOOR, resolving, diatonicShift, phrase, tieSpec, keyPitches, melodic, keyWalk, settles, triadDegrees, stampGrades,
  melodicMinorWhy };

export default api;
