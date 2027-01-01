// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* content/generators/score-analysis.js - linked questions on one passage of a real
 * score, for Grades 6 to 8: a string quartet, a piano piece, a song or an orchestra.
 *
 * The passages are in content/data/scores.js, which content/real-music.js loads. Each builder asks one thing the notes
 * settle (content/score-reading.js), or gives null. `extract.review` adds a question with
 * no one right answer, which the learner answers in their own words and then judges
 * against points read from the same notes.
 *
 * Default export: the module's API object.
 *   scoreQuestion(rng, grade) -> a Question with `extract.parts`
 *   printed(score) -> a score that has been read, without its silent staves
 *   partsFor(rng, score, grade) -> a part of every kind a passage can be asked
 *   stavesOf(id) -> the StaffSpecs that print a passage, or none if there is no such one
 */
import audio from "../../audio.js";
import M from "../../music.js";
import RM from "../../rhythm-model.js";
import curriculum from "../../core/curriculum-manifest.js";
import gradeScope from "../grade-scope.js";
import chordsInKey from "../chords-in-key.js";
import helpers from "../helpers.js";
import printing from "../score-printing.js";
import ringing from "../rings.js";
import reading from "../score-reading.js";
import realMusic from "../real-music.js";
import modulation from "./modulation.js";

const { pick, pickByAnswer, crossedPairs, cap, aOrAn, kept } = helpers;
const { found, near, ringed, each, placed } = ringing;
const { keyLabel, sameKey } = gradeScope;
const { read, soundingAt, chordAt, isDiatonic, keyAround, numeral } = reading;

const MOST_PARTS = 6;
const FEWEST_PARTS = 3;
// How often a kind that nearly every score offers is asked, where it is not always.
const SHARE = { crossing: 0.6, doubling: 0.7, composer: 0.6 };
// Entries come mostly in bar 2 of an invention and bar 3 of a page of four bars, which would be the ones to guess.
const IMITATED_IN = { 2: 0.35, 3: 0.25 };

// --- What each grade may be given and asked -------------------------------------

// The most staves sounding, how often the score is an orchestra's, and the instruments
// whose transposition is asked about.
const G6_TRANSPOSING = ["clarinet in B♭", "clarinet in A", "horn in F"];
const G7_TRANSPOSING = [...G6_TRANSPOSING, "horn in D", "horn in E♭", "horn in E", "horn in G", "trumpet in D"];
const GRADE = {
  6: { kinds: ["quartet", "piano", "song", "orchestra"], staves: 10, orchestral: 0.35, transposing: G6_TRANSPOSING },
  7: { kinds: ["quartet", "song", "orchestra"], staves: 14, orchestral: 0.6, transposing: G7_TRANSPOSING },
  8: { kinds: ["quartet", "orchestra"], staves: 24, orchestral: 0.7, transposing: G7_TRANSPOSING },
};

// A printed score leaves out the staves of parts that are silent throughout a page.
function printed(score) {
  return { ...score, parts: score.parts.filter((p) => p.line.some((e) => e.notes.length)) };
}

// How many staves printed() keeps, counted without reading the music, which is slow for hundreds of scores.
const sounding = (extract) => extract.staves.filter(({ music }) => /(^|[ &])[A-G][#b]*\d[+/]/.test(music)).length;

const allScores = () => realMusic.data().scores.SCORES;
const scoresFor = (function () {
  const known = new Map();
  return (grade) => {
    if (!known.has(grade)) {
      known.set(grade, allScores().filter((s) => GRADE[grade].kinds.includes(s.kind) && sounding(s) <= GRADE[grade].staves));
    }
    return known.get(grade);
  };
}());

// --- Reading the score -------------------------------------------------------------

const the = ({ instrument: { label } }) => (/ I+$/.test(label) ? label : `the ${label}`);
const beatOf = (score) => RM.metre(score.metre).beat;
const beatName = (score, at) => `beat ${(at % score.barTicks) / beatOf(score) + 1} of bar ${Math.floor(at / score.barTicks) + 1}`;
const range = (n) => Array.from({ length: n }, (_, i) => i);
const single = (e) => e.notes.length === 1;
const onBeat = (score, at) => (at % score.barTicks) % beatOf(score) === 0;
const transposes = (part) => !!part.instrument.interval && part.instrument.name !== "double bass";
const inScope = (part, grade) => !transposes(part) || GRADE[grade].transposing.includes(part.instrument.label);
// One stave for two instruments an octave apart has no one sounding pitch.
const onePitch = (part) => part.instrument.name !== "cello and double bass";
const inBar = (part, bar) => part.line.filter((e) => e.bar === bar);
const midi = M.spelledToMidi;
const keysIn = kept((score) => range(score.bars - 1).map((bar) => keyAround(score, bar)));
const nameOf = (part) => cap(part.instrument.label);
const barName = (bar) => `Bar ${bar + 1}`;
// `likely` says which bars a learner could not rule out unread, and these are offered first.
const barChoices = (rng, score, bar, except = [], likely = (_bar) => true) => ({
  choices: [bar, ...rng.shuffle(range(score.bars).filter((b) => b !== bar && !except.includes(b))).sort((a, b) => Number(likely(b)) - Number(likely(a))).slice(0, 3)].sort((a, b) => a - b).map(barName),
  answer: barName(bar),
});

// --- Parts ---------------------------------------------------------------------

// `rings` shows the answer on the score afterwards (content/rings.js). Each place is the event to
// ring, and the index of one of its notes if it is a chord: [event, head].
const spots = (events) => events.filter((e) => e.notes.length).map((e) => [e]);
const barGroup = (part, bar) => spots(inBar(part, bar));
// The events of a part's line in groups, one for each run of neighbours.
function runsOf(line, events) {
  const runs = [];
  line.forEach((e, i) => {
    if (!events.includes(e)) return;
    if (!events.includes(line[i - 1])) runs.push([]);
    runs[runs.length - 1].push([e]);
  });
  return runs;
}
// Each note of `events` that sounds and passes `test`, as a spot.
const notesWhere = (events, test) => events.flatMap((e) => e.sounding.flatMap((n, i) => (test(n) ? [[e, i]] : [])));

// No two parts of a set have the same `tells`, as one could give away the other, or, for
// "marks", print a second pair of marked notes.

const IMPERFECT = ["major", "minor", "augmented", "diminished"];
const PERFECT = ["perfect", "augmented", "diminished"];
const qualitiesOf = (number) => ([1, 4, 5].includes(M.simpleNumber(number)) || number % 7 === 1 ? PERFECT : IMPERFECT);
const intervalText = (quality, number) => M.compoundName(`${quality} ${M.ordinal(number)}`);

// The intervals nearest a chromatic semitone. A 2nd is offered with them too, so that a
// unison among the choices does not mark the answer.
const SMALLEST = ["augmented unison", "minor 2nd", "major 2nd"];
const BESIDE_SMALLEST = ["perfect unison", "augmented 2nd"];
// How many octaves an interval's name leaves out. A step to the next turns a compound 7th
// into a compound 2nd.
const octaveOf = (number) => (number - M.simpleNumber(number)) / 7;
function intervalChoices(rng, { quality, number }) {
  const name = intervalText(quality, number);
  if (name === "augmented 2nd") return rng.shuffle([name, ...SMALLEST]);
  if (SMALLEST.includes(name)) return rng.shuffle([pick(rng, BESIDE_SMALLEST), ...SMALLEST]);
  const near = [number - 2, number - 1, number + 1, number + 2].filter((n) => n > 1 && octaveOf(n) === octaveOf(number));
  const isAltered = (q) => /^(augmented|diminished)$/.test(q);
  // Beside majors and minors an altered interval would stand out, so it goes with others like it.
  const suits = (q, n) => qualitiesOf(n) === PERFECT || isAltered(q) === isAltered(quality);
  const pool = [number, ...near].flatMap((n) => qualitiesOf(n).filter((q) => suits(q, n)).map((q) => [q, n]));
  const pairs = crossedPairs(rng, [quality, number], pool);
  return pairs && rng.shuffle(pairs.map(([q, n]) => intervalText(q, n)));
}

function written({ instrument: { label, interval } }) {
  if (!interval) return "";
  const [number, quality, way] = interval;
  const name = intervalText(quality, number);
  return ` The ${label} sounds ${aOrAn(name)} ${name} ${way > 0 ? "higher" : "lower"} than written.`;
}

function askInterval(rng, low, high, about, ask, why) {
  const iv = M.interval(low, high);
  if (!iv.quality || !IMPERFECT.concat("perfect").includes(iv.quality) || (iv.number === 1 && iv.quality !== "augmented") || (iv.number > 8 && iv.number % 7 === 1)) return null;
  const choices = intervalChoices(rng, iv);
  const answer = intervalText(iv.quality, iv.number);
  return choices && {
    ...about, prompt: ask, choices, answer,
    explanation: `${why} From ${M.spelledNoteName(low)} up to ${M.spelledNoteName(high)} is ${aOrAn(answer)} ${answer}.`,
  };
}

// Two notes that start together in different parts.
function betweenParts(rng, score, grade) {
  const parts = score.parts.filter((p) => inScope(p, grade) && onePitch(p));
  const pairs = parts.flatMap((a, i) => parts.slice(i + 1).flatMap((b) => a.line.filter(single).flatMap((ea) => {
    const eb = b.line.find((e) => e.at === ea.at && single(e));
    return eb ? [{ a, b, ea, eb }] : [];
  })));
  // An instrument that does not sound as written is what makes this hard, so it comes first.
  const hard = pairs.filter(({ a, b }) => transposes(a) !== transposes(b) || (grade > 6 && transposes(a)));
  const pool = hard.length && rng.bool(0.8) ? hard : pairs;
  if (!pool.length) return null;
  const { a, b, ea, eb } = pickByAnswer(rng, pool, (p) => {
    const iv = M.interval(...M.byPitch([p.ea.sounding[0], p.eb.sounding[0]]));
    return `${iv.quality} ${iv.number}`;
  });
  const [low, high] = M.byPitch([ea.sounding[0], eb.sounding[0]]);
  return askInterval(rng, low, high, { kind: "interval-between", tells: "marks", marks: [ea, eb], about: [] },
    `Bar ${ea.bar + 1} has two notes marked *, in ${the(a)} and ${the(b)}. What is the interval between them <b>as they sound</b>?`,
    [a, b].filter((p) => p.instrument.interval).map(written).join("").trim() || "Both parts sound as written.");
}

// Two notes next to each other in one part, usually with something to work out.
function melodicInterval(rng, score) {
  const pairs = score.parts.flatMap((p) => p.line.flatMap((e, i, line) => {
    const next = line[i + 1];
    if (!next || !single(e) || !single(next) || e.tie) return [];
    const [low, high] = M.byPitch([e.notes[0], next.notes[0]]);
    const iv = M.interval(low, high);
    return iv.number > 2 || /ed$/.test(iv.quality || "") ? [{ p, e, next, low, high, iv }] : [];
  }));
  if (!pairs.length) return null;
  const x = pickByAnswer(rng, pairs, (q) => `${q.iv.quality} ${q.iv.number}`);
  return askInterval(rng, x.low, x.high, { kind: "interval-melodic", tells: "marks", marks: [x.e, x.next], about: [] },
    `What is the interval between the two notes marked * in ${the(x.p)} (bar ${x.e.bar + 1})?`, `Read them in the ${x.p.clef} clef.`);
}

function soundsAs(rng, score, grade) {
  const pool = score.parts.filter((p) => transposes(p) && inScope(p, grade))
    .flatMap((p) => range(score.bars).flatMap((bar) => {
      const notes = inBar(p, bar).filter((e) => e.notes.length);
      return [["first", notes[0]], ["last", notes[notes.length - 1]]].filter(([, e]) => e && single(e)).map(([which, e]) => ({ p, e, which }));
    }));
  if (!pool.length) return null;
  const { p, e, which } = pickByAnswer(rng, pool, (x) => M.spelledNoteName(x.e.sounding[0]));
  const [number, quality, way] = p.instrument.interval;
  const others = [2, 3, 4, 5, 6, 7].flatMap((n) => (n === 4 || n === 5 ? ["perfect"] : ["major", "minor"]).map((q) => [q, n]));
  // The other choices are what instruments built in other keys would sound.
  const pairs = crossedPairs(rng, [quality, number], others.concat([["perfect", number], [quality, 4], [quality, 5]].filter(([q, n]) => qualitiesOf(n).includes(q))));
  const list = pairs || [[quality, number], ...rng.shuffle(others.filter(([q, n]) => q !== quality || n !== number)).slice(0, 3)];
  const names = list.map(([q, n]) => M.spelledNoteName(M.transpose(e.notes[0], n, q, way)));
  if (new Set(names).size < 4) return null;
  return {
    kind: "sounds-as", about: [p.instrument.label],
    ...ringed(found(`the written ${M.spelledNoteName(e.notes[0])}`, [[[e]]])),
    prompt: `Which note does ${the(p)} <b>sound</b> when it plays its ${which} note in bar ${e.bar + 1}?`,
    choices: rng.shuffle(names), answer: names[0],
    explanation: `${written(p).trim()} So a written ${M.spelledNoteName(e.notes[0])} sounds as ${names[0]}.`,
  };
}

const hasLeadingNote = (score, bar, { key, mode }) => {
  const leading = M.scale(key, mode === "major" ? "major" : "harmonicMinor")[6];
  return soundingAt(score, bar * score.barTicks, (bar + 1) * score.barTicks).some(({ note }) => M.spelledName(note) === M.spelledName(leading));
};
// The key a bar is in: its own, or that of the bars on both sides if they agree.
function keyOf(score, bar) {
  const keys = keysIn(score);
  const last = bar === score.bars - 1;
  const own = keys[last ? bar - 1 : bar];
  const earlier = keys[bar - 1];
  // A key may be shown only by the second of its two bars, with the first still in another.
  const shown = own && (last || bar === 0 || (earlier && sameKey(earlier, own)) || hasLeadingNote(score, bar, own));
  if (shown) return own;
  const [before, after] = [keys[bar - 2], keys[bar + 1]];
  return before && after && sameKey(before, after) ? before : null;
}

const chordsIn = kept((score) => {
  const beat = beatOf(score);
  return range(score.bars * Math.floor(score.barTicks / beat)).flatMap((i) => {
    const at = i * beat;
    const key = keyOf(score, Math.floor(at / score.barTicks));
    const chord = key && chordAt(score, at, at + beat);
    // Without its root on the beat, a chord could be taken for the one a 3rd above.
    const rooted = chord && soundingAt(score, at, at + 1).some(({ note }) => M.soundsAs(note, chord.root));
    const name = rooted && numeral(chord, key);
    return name ? [{ at, key, chord, name }] : [];
  });
});

// With its root over its 3rd in the bass, iii is most often V with a note leaning on its 5th.
function chord(rng, score, grade) {
  const inGrade = ({ inversion }, name) => /^V7/.test(name) || (/^ii(?!i)/.test(name) && (grade > 6 || curriculum.SEVENTHS[6][2].includes(inversion)));
  const pool = chordsIn(score).filter(({ chord: c, name }) => (c.seventh == null ? c.inversion < 3 && name !== "iiib" : inGrade(c, name)));
  if (!pool.length) return null;
  // The tonic chord is the commonest of all, so it is seldom asked where there is another.
  const others = pool.filter(({ name }) => !/^[Ii][bc]?$/.test(name));
  const { at, key, chord: c, name } = pickByAnswer(rng, others.length && rng.bool(0.85) ? others : pool, (x) => x.name);
  const position = M.POSITION_LETTER[c.inversion];
  const roman = position ? name.slice(0, -1) : name;
  let choices;
  // The only 7th chords here are V7 and ii7, and V7 is much the commoner, so what is asked is the inversion.
  if (c.seventh != null) {
    choices = grade === 6 && !roman.startsWith("V") ? [roman, "V7"].flatMap((r) => curriculum.SEVENTHS[6][2].map((inv) => r + M.POSITION_LETTER[inv]))
      : M.POSITION_LETTER.map((p) => roman + p);
  }
  else {
    const numerals = chordsInKey.triadsIn(key.key, key.mode).filter((t) => t.usual).map((t) => t.roman);
    const pairs = numerals.includes(roman) && crossedPairs(rng, [roman, position], numerals.flatMap((r) => M.POSITION_LETTER.slice(0, 3).map((p) => [r, p])));
    if (!pairs) return null;
    choices = pairs.map((x) => x.join(""));
  }
  const label = keyLabel(key);
  const names = c.notes.map((n) => M.spelledName(n));
  const heard = [...new Set(soundingAt(score, at, at + beatOf(score)).map(({ event }) => event))];
  return {
    kind: "chord", tells: "key", about: [label],
    ...ringed(found(`the notes of ${name}`, each(spots(heard)))),
    prompt: `At bar ${Math.floor(at / score.barTicks) + 1} the music is in <b>${label}</b>. Which chord is heard on ${beatName(score, at)}?`,
    choices: rng.shuffle(choices), answer: name,
    explanation: `The notes sounding are ${M.andList(names)}, which make ${name} in ${label}. The lowest is ${names[c.inversion]}, ${["the root", "so it is in first inversion", "so it is in second inversion", "so it is in third inversion"][c.inversion]}.`,
  };
}

function keySettled(rng, score) {
  const pool = keysIn(score).map((key, bar) => ({ bar, key })).filter((x) => x.key);
  if (!pool.length) return null;
  const { bar, key } = pickByAnswer(rng, pool, (x) => x.key.key + x.key.mode);
  const [dominant, subdominant, relative, ofDominant, ofSubdominant] = modulation.relatedKeys(key);
  // The relative and one more pair of relatives, so that no choice is the odd one out.
  const pair = pick(rng, [[dominant, ofDominant], [subdominant, ofSubdominant]]);
  const labels = [key, relative, ...pair].map((k) => keyLabel(k));
  if (new Set(labels).size < 4) return null;
  const scale = M.scale(key.key, key.mode === "major" ? "major" : "harmonicMinor").map((n) => M.spelledName(n));
  const both = score.parts.flatMap((p) => [bar, bar + 1].flatMap((b) => inBar(p, b)));
  return {
    kind: "key", tells: "key", about: [labels[0]],
    ...ringed(found(`the leading note, ${scale[6]}, and the 4th, ${scale[3]}`, each(notesWhere(both, (n) => [scale[6], scale[3]].includes(M.spelledName(n)))))),
    prompt: `Which key is the music in at bars ${bar + 1} and ${bar + 2}?`,
    choices: rng.shuffle(labels), answer: labels[0],
    explanation: `Every note there belongs to ${labels[0]}, including its leading note, ${scale[6]}, and its 4th, ${scale[3]}, and its dominant chord leads to its tonic chord.`,
  };
}

// Whether a part has every note of a tune among its own, at any octave.
const covers = (part, tune) => tune.every((e) => part.line.some((f) => f.at <= e.at && f.at + f.ticks > e.at && f.sounding.some((n) => M.soundsAs(n, e.sounding[0]))));

// The one bar where two parts have the same rhythm and the same notes, some octaves apart.
function doubling(rng, score) {
  const tuneIn = (p, bar) => inBar(p, bar).filter((e) => e.notes.length);
  const isTwin = (a, b) => a.length >= 3 && a.length === b.length && a.every((e, i) => single(e) && single(b[i]) && e.at === b[i].at && e.ticks === b[i].ticks && M.soundsAs(e.sounding[0], b[i].sounding[0]));
  const parts = score.parts.filter(onePitch);
  const pool = parts.flatMap((a) => parts.filter((b) => b !== a).flatMap((b) => {
    const alike = range(score.bars).filter((bar) => tuneIn(a, bar).length && covers(b, tuneIn(a, bar)));
    return alike.length === 1 && isTwin(tuneIn(a, alike[0]), tuneIn(b, alike[0])) ? [{ a, b, bar: alike[0] }] : [];
  }));
  if (!pool.length) return null;
  const { a, b, bar } = pickByAnswer(rng, pool, (x) => x.bar);
  const [x, y] = [a, b].map((p) => tuneIn(p, bar)[0].sounding[0]);
  const gap = Math.abs(midi(x) - midi(y)) / 12;
  const apart = gap === 0 ? "at the same pitch" : `${gap === 1 ? "an octave" : `${gap} octaves`} ${midi(y) > midi(x) ? "higher" : "lower"}`;
  return {
    kind: "doubling", about: [],
    ...ringed(found(`the same tune in bar ${bar + 1}`, [a, b].map((p) => barGroup(p, bar)))),
    prompt: `In which bar does ${the(b)} <b>double</b> ${the(a)}, playing the same tune at the same pitch or some octaves away?`,
    ...barChoices(rng, score, bar),
    explanation: `In bar ${bar + 1} ${the(b)} has the same rhythm and the same notes as ${the(a)}, sounding ${apart}.`,
  };
}

function extremePart(rng, score, grade) {
  const highest = rng.bool();
  const pool = range(score.bars).flatMap((bar) => {
    const playing = score.parts.filter((p) => inBar(p, bar).some((e) => e.notes.length));
    // Where cellos and basses share a stave, theirs is the lowest note but it has no one pitch.
    if (!playing.every((p) => inScope(p, grade) && (highest || onePitch(p)))) return [];
    const tops = playing.filter(onePitch).map((p) => {
      const notes = M.byPitch(inBar(p, bar).flatMap((e) => e.sounding));
      return { p, note: notes[highest ? notes.length - 1 : 0] };
    }).sort((a, b) => (highest ? 1 : -1) * (midi(b.note) - midi(a.note)));
    return tops.length >= 4 && midi(tops[0].note) !== midi(tops[1].note) ? [{ bar, tops }] : [];
  });
  if (!pool.length) return null;
  // Mostly one where the page suggests another part, but not always, as that would rule out the outer two.
  const hidden = pool.filter(({ tops }) => tops[0].p !== score.parts[highest ? 0 : score.parts.length - 1]);
  const isPlain = rng.bool(0.2);
  if (!hidden.length && !isPlain) return null;
  const { bar, tops } = pickByAnswer(rng, isPlain ? pool : hidden, (x) => nameOf(x.tops[0].p));
  const [first, second] = tops;
  const extreme = highest ? "highest" : "lowest";
  const showing = ({ p, note }) => each(notesWhere(inBar(p, bar), (n) => midi(n) === midi(note)));
  return {
    kind: "extreme-part", tells: "height", about: [],
    ...ringed(found(`the ${extreme} to sound, in ${the(first.p)}`, showing(first)), near(`the next ${extreme}, in ${the(second.p)}`, showing(second))),
    prompt: `Which part <b>sounds</b> the ${highest ? "highest" : "lowest"} note in bar ${bar + 1}?`,
    choices: rng.shuffle(tops.slice(0, 4).map(({ p }) => nameOf(p))), answer: nameOf(first.p),
    explanation: `Its ${highest ? "highest" : "lowest"} note there sounds as ${M.spelledNoteName(first.note)}, and ${the(second.p)} reaches only ${M.spelledNoteName(second.note)}.${written(first.p)}`,
  };
}

// The one bar where the lower of two string parts next to each other goes above the upper.
function crossing(rng, score) {
  const pool = score.parts.slice(0, -1).flatMap((a, i) => {
    const b = score.parts[i + 1];
    if (![a, b].every((p) => p.instrument.family === "strings" && onePitch(p))) return [];
    const meetings = a.line.flatMap((e) => b.line.filter((f) => e.notes.length && f.notes.length && f.at < e.at + e.ticks && e.at < f.at + f.ticks).map((f) => ({ e, f })));
    const over = meetings.filter(({ e, f }) => Math.max(...f.sounding.map(midi)) > Math.min(...e.sounding.map(midi)));
    const bars = new Set(over.flatMap(({ e, f }) => [e.bar, f.bar]));
    return bars.size === 1 && over.some(({ e, f }) => single(e) && single(f)) ? [{ a, b, bar: over[0].e.bar, over }] : [];
  });
  if (!pool.length) return null;
  const { a, b, bar, over } = pick(rng, pool);
  const crossed = [...runsOf(a.line, over.map(({ e }) => e)), ...runsOf(b.line, over.map(({ f }) => f))];
  return {
    kind: "crossing", tells: "height", about: [],
    ...ringed(found("where the parts cross", crossed)),
    prompt: `In which bar does ${the(b)} go <b>above</b> ${the(a)}?`,
    ...barChoices(rng, score, bar),
    explanation: `The parts cross in bar ${bar + 1}: for a moment ${the(b)} is the higher of the two. Everywhere else it stays at or below ${the(a)}.`,
  };
}

// A figure that a second part takes up after the first, starting on any note.
const FIGURE = 4;
const LATEST = 2; // bars between the two entries
// Every figure of a part, with its exact `shape` and its `outline`: the rhythm and the rises and
// falls of its first three notes, by which a listener might hear another part imitate it.
const figuresOf = kept((part) => {
  const { line } = part;
  return line.flatMap((first, i) => {
    const notes = line.slice(i, i + FIGURE);
    const heads = notes.slice(0, FIGURE - 1);
    if (heads.length < FIGURE - 1 || !heads.every((e) => e.notes.length)) return [];
    const steps = notes.slice(1).map((e, k) => (e.notes.length ? M.diatonic(e.notes[0]) - M.diatonic(notes[k].notes[0] || e.notes[0]) : 0));
    const isWhole = notes.length === FIGURE && notes.every(single) && new Set(steps).size > 1 && new Set(notes.map((e) => e.ticks)).size > 1;
    const starts = !i || (line[i - 1].rest || first.slurs.includes("(")) && !line[i - 1].tie;
    return [{ part, notes, at: first.at, bar: first.bar, starts, shape: isWhole ? `${notes.map((e) => e.ticks)}|${steps}` : "",
      // The last of the three may be held for longer, or cut off by the end of the page.
      outline: `${heads.slice(0, -1).map((e) => e.ticks)}|${steps.slice(0, FIGURE - 2).map(Math.sign)}` }];
  });
});
function imitation(rng, score) {
  const all = score.parts.flatMap(figuresOf);
  // An imitation can only follow its figure, so a late figure would leave too few bars to choose from.
  const pool = all.filter((x) => x.shape && x.starts && onBeat(score, x.at) && x.bar <= score.bars - 3).flatMap((x) => {
    const alike = all.filter((y) => y.outline === x.outline);
    const owners = [...new Set(alike.map((y) => y.part))].filter((p) => p !== x.part);
    // A figure that keeps coming back is an accompaniment, and the first to have it is the one imitated.
    if (owners.length !== 1 || alike.some((y) => y.at < x.at) || alike.filter((y) => y.part === x.part).length > 2) return [];
    const entries = alike.filter((y) => y.part === owners[0]);
    const entry = entries.every((y) => y.bar === entries[0].bar) && entries.find((y) => y.shape === x.shape);
    return entry && entry.at > x.at && entry.at - x.at <= LATEST * score.barTicks && onBeat(score, entry.at) ? [{ x, entry }] : [];
  });
  if (!pool.length) return null;
  const { x, entry } = pickByAnswer(rng, pool, (o) => o.entry.bar);
  if (!rng.bool(IMITATED_IN[entry.bar + 1] || 1)) return null;
  return {
    kind: "imitation", about: [],
    ...ringed(found("the figure and its imitation", [x, entry].map(({ notes }) => spots(notes)))),
    prompt: `${cap(the(x.part))} has a figure that starts on ${beatName(score, x.at)}. In which bar does ${the(entry.part)} begin to <b>imitate</b> it?`,
    ...barChoices(rng, score, entry.bar, [], (b) => b >= x.bar),
    explanation: `${cap(the(entry.part))} takes it up on ${beatName(score, entry.at)}, with the same rhythm and the same rises and falls.`,
  };
}

function sameRhythm(rng, score) {
  const rhythm = (p, bar) => inBar(p, bar).map((e) => `${e.ticks}${e.rest ? "r" : ""}`).join();
  const tune = (p, bar) => inBar(p, bar).map((e) => e.notes.map((n) => midi(n)).join("+")).join();
  const pool = score.bars < 5 ? [] : score.parts.flatMap((p) => range(score.bars).flatMap((bar) => {
    const notes = inBar(p, bar).filter((e) => e.notes.length);
    if (notes.length < 3 || new Set(notes.map((e) => e.ticks)).size < 2) return [];
    const like = range(score.bars).filter((b) => b !== bar && rhythm(p, b) === rhythm(p, bar));
    return like.length === 1 && tune(p, like[0]) !== tune(p, bar) ? [{ p, bar, like: like[0] }] : [];
  }));
  if (!pool.length) return null;
  const { p, bar, like } = pickByAnswer(rng, pool, (x) => x.like);
  return {
    kind: "same-rhythm", about: [],
    ...ringed(found(`bars ${Math.min(bar, like) + 1} and ${Math.max(bar, like) + 1}, in the same rhythm`, [bar, like].map((b) => barGroup(p, b)))),
    prompt: `Look at ${the(p)} in bar ${bar + 1}. In which other bar does it have the <b>same rhythm</b> with different notes?`,
    ...barChoices(rng, score, like, [bar]),
    explanation: `Bars ${Math.min(bar, like) + 1} and ${Math.max(bar, like) + 1} share every note value in ${the(p)}, and no other bar does. Keeping the rhythm while the notes change makes them sound related.`,
  };
}

const BAROQUE = ["Johann Sebastian Bach"];
const CLASSICAL = ["Joseph Haydn", "Wolfgang Amadeus Mozart", "Ludwig van Beethoven"];
const ROMANTIC = { piano: ["Frédéric Chopin"], quartet: ["Antonín Dvořák"], orchestra: ["Antonín Dvořák"] };
const MODERN = ["Béla Bartók"];
// The composers a passage of each period might be by. Bach wrote no string quartets.
const rivals = (kind) => [
  ...(kind === "quartet" ? [["Twentieth century", MODERN]] : [["Baroque", BAROQUE]]),
  ["Classical", CLASSICAL],
  ["Romantic", ROMANTIC[kind]],
];
// What the explanation says of a twentieth-century passage, so no other is asked about.
const outsideKeys = kept((score) => range(score.bars - 1).every((bar) => !isDiatonic(score, bar, bar + 2)));
// Some passages could be told by habit: every song asked about is Schubert's, and only Classical quartets lack a tempo.
const showsComposer = (extract) => !!extract.evidence && extract.kind !== "song" && (extract.kind !== "quartet" || !!extract.tempo)
  && (extract.period !== "Twentieth century" || outsideKeys(readPrinted(extract)));

// How often to ask who composed a passage, for each composer of a kind of score. Most
// passages are by a few composers, who would be the ones to guess, so each period is asked
// about as often as the others, and each composer as often as others of the same period.
const composerShares = kept((pool) => {
  const drawn = new Map(), periods = new Map(), works = chosenFrom(pool);
  works.forEach((passages) => passages.filter(showsComposer).forEach(({ composer: name, period }) => {
    drawn.set(name, (drawn.get(name) || 0) + 1 / passages.length / works.size);
    periods.set(period, (periods.get(period) || new Set()).add(name));
  }));
  const excess = new Map([...periods.values()].flatMap((names) => [...names].map((name) => [name, drawn.get(name) * names.size])));
  const least = Math.min(...excess.values());
  return new Map([...excess].map(([name, n]) => [name, least / n]));
});
function composer(rng, score, grade) {
  const shares = composerShares(passagesOf(grade, score.kind));
  if (!showsComposer(score) || !rng.bool(shares.get(score.composer))) return null;
  // One who is never the answer could be struck out, so is offered only for a period with no other.
  const offered = (names) => (names.some((n) => shares.has(n)) ? names.filter((n) => shares.has(n)) : names);
  const others = rivals(score.kind).filter(([period]) => period !== score.period).map(([period, names]) => `${pick(rng, offered(names))} (${period})`);
  const answer = `${score.composer} (${score.period})`;
  return {
    kind: "composer", about: [],
    prompt: "Who is most likely to have composed this music?",
    choices: rng.shuffle([answer, ...others]), answer,
    explanation: `It is by ${score.composer} (${score.lifespan}). ${score.evidence}`,
  };
}

const BUILDERS = [betweenParts, melodicInterval, soundsAs, chord, keySettled, doubling, extremePart, crossing, imitation, sameRhythm, composer];
const partsFor = (rng, score, grade) => BUILDERS.flatMap((build) => build(rng, score, grade) || []);

// --- The question the learner judges ----------------------------------------------------------

const barsText = (bars) => `bar${bars.length > 1 ? "s" : ""} ${M.andList(bars.map((b) => b + 1))}`;

// What the notes show about how full the music is and where it changes.
function textureFacts(score) {
  const playing = range(score.bars).map((bar) => score.parts.filter((p) => inBar(p, bar).some((e) => e.notes.length)));
  const most = Math.max(...playing.map((p) => p.length));
  const least = Math.min(...playing.map((p) => p.length));
  const fullest = range(score.bars).filter((b) => playing[b].length === most);
  const thinnest = range(score.bars).filter((b) => playing[b].length === least);
  const levels = range(score.bars).map((bar) => M.andList([...new Set(score.parts.flatMap((p) => inBar(p, bar).filter((e) => e.dynamic).map((e) => `<i>${e.dynamic}</i>`)))]));
  const marks = levels.flatMap((level, bar) => (level && level !== levels.slice(0, bar).filter(Boolean).pop() ? [`${level} (bar ${bar + 1})`] : []));
  const swells = score.parts.some((p) => p.line.some((e) => e.pins.length));
  const busiest = score.parts.map((p) => ({ p, n: p.line.filter((e) => e.notes.length).length })).sort((a, b) => b.n - a.n);
  return [
    least === most ? `All ${score.parts.length} staves have notes in every bar, so the change is not in how many play.`
      : `The music is fullest in ${barsText(fullest)}, where ${most} staves have notes, and thinnest in ${barsText(thinnest)}, with ${least}.`,
    marks.length ? `The dynamics marked are ${M.andList(marks)}.` : `No dynamics are marked${swells ? " apart from hairpins" : ""}, so look at rhythm and register for any change of mood.`,
    busiest[0].n > busiest[1].n ? `${cap(the(busiest[0].p))} has the most notes. Did you say whether that makes it the tune or the accompaniment?` : null,
  ].filter(Boolean);
}

const MOST_BREAKS = 3;
function phraseFacts(score) {
  const top = score.parts[0].line;
  const rests = [...new Set(top.filter((e, i) => e.rest && i && top[i - 1].notes.length).map((e) => e.bar))];
  const long = Math.max(...top.filter((e) => e.notes.length).map((e) => e.ticks));
  const held = [...new Set(top.filter((e) => e.notes.length && e.ticks === long).map((e) => e.bar))];
  return [
    rests.length > MOST_BREAKS ? `${cap(the(score.parts[0]))} rests in many bars, so a rest alone doesn't show where a phrase ends.`
      : rests.length ? `${cap(the(score.parts[0]))} has a rest after a note in ${barsText(rests)}: a possible place for a phrase to end.` : `${cap(the(score.parts[0]))} never rests after a note, so the phrases have to be found from the harmony and the rhythm.`,
    held.length <= MOST_BREAKS ? `Its longest notes are in ${barsText(held)}, and phrases often end on one.` : null,
    "You gave each phrase by its bar numbers, with none left out.",
    "You gave a reason for each ending: a cadence, a rest, a long note, or an idea that starts again.",
  ].filter(Boolean);
}

const PHRASES = { ask: "How would you divide this passage into phrases? Give the bars of each one, and your reasons.", items: phraseFacts };
const TEXTURE = { ask: "Describe the texture of this passage and how it changes. Say who has the tune, who accompanies, and where the mood shifts, with bar numbers.", items: textureFacts };
const LONG_ENOUGH = 8; // bars, to have phrases to divide

function reviewOf(rng, score) {
  const { ask, items } = pick(rng, score.bars >= LONG_ENOUGH ? [PHRASES, TEXTURE] : [TEXTURE]);
  return { ask, intro: "More than one answer can be right, so this isn't marked. Tick what yours covered:", items: items(score) };
}

// --- Playing -------------------------------------------------------------------

// Seconds to a beat, from the speed the tempo heading suggests.
/** @type {[RegExp, number][]} */
const PACE = [[/prest|vivace/i, 0.42], [/allegr/i, 0.5], [/andant|moderat|menuet|minuet/i, 0.75], [/adagio|larg|lento/i, 1.1]];
// The shortest a note may last, in seconds, before the whole passage slows down.
const SHORTEST_NOTE = 0.1;
function soundOf(score) {
  const T = RM.valueTicks("q");
  const perBeat = (PACE.find(([word]) => word.test(score.tempo)) || [/./, 0.65])[1];
  const events = reading.heard(score).map(({ at, ticks, midi, part, sound }) => ({ at: at / T, beats: ticks / T, notes: [midi], sound, player: score.parts[part].instrument.player }))
    .sort((a, b) => a.at - b.at);
  // The beat of 3/8 is felt as the whole bar.
  const crotchetSec = (perBeat * T) / RM.metre(score.metre).beamUnit;
  return () => audio.events(events, Math.max(crotchetSec, SHORTEST_NOTE / Math.min(...events.map((e) => e.beats))));
}

// --- A set ------------------------------------------------------------------------------------

const PRINTED = {
  quartet: "a string quartet", piano: "a piano piece", song: "a song with piano", orchestra: "an orchestral score",
};
const creditOf = (s) => `<p>${s.composer} (${s.lifespan}), ${s.work}, from bar ${s.first}. Edition: <a href="${s.source}" target="_blank" rel="noopener">${s.corpus || "Mutopia Project"}</a>, CC0 1.0.</p>`;

const readPrinted = kept((extract) => printed(read(extract)));
const passagesOf = (function () {
  const known = new Map();
  return (grade, kind) => {
    const id = `${grade} ${kind}`;
    if (!known.has(id)) known.set(id, scoresFor(grade).filter((s) => s.kind === kind));
    return known.get(id);
  };
}());
// A work is drawn first, as some have many more passages than others. Composers who can't be
// asked about are drawn by name instead, so that their many works don't crowd out the rest.
const chosenFrom = kept((pool) => {
  const groups = new Map();
  pool.forEach((s) => {
    const from = s.evidence ? s.work : s.composer;
    groups.set(from, (groups.get(from) || []).concat(s));
  });
  return groups;
});
function drawScore(rng, grade) {
  const kind = rng.bool(GRADE[grade].orchestral) ? "orchestra" : pick(rng, GRADE[grade].kinds.filter((k) => k !== "orchestra"));
  const works = chosenFrom(passagesOf(grade, kind));
  return readPrinted(pick(rng, works.get(pick(rng, [...works.keys()]))));
}

const stavesOf = (id) => allScores().filter((s) => s.id === id).flatMap((s) => printing.systems(printed(read(s))));

const MOST_TRIES = 60;
function scoreQuestion(rng, grade) {
  if (!scoresFor(grade).length) throw new Error("The scores could not be loaded");
  for (let i = 0; i < MOST_TRIES; i++) {
    const score = drawScore(rng, grade);
    const parts = [];
    // What an instrument sounds is asked whenever it can be, as few passages have one.
    const all = rng.shuffle(partsFor(rng, score, grade)).filter((p) => rng.bool(SHARE[p.kind] || 1));
    all.sort((a, b) => Number(b.kind === "sounds-as") - Number(a.kind === "sounds-as"));
    all.forEach((p) => {
      const clash = p.tells && parts.some((q) => q.tells === p.tells);
      if (parts.length < MOST_PARTS && !clash) parts.push(p);
    });
    if (parts.length < FEWEST_PARTS) continue;
    const marks = parts.flatMap((p) => p.marks || []);
    const specs = printing.systems(score, { marked: marks });
    const heading = score.tempo ? ` It is headed <i>${score.tempo.replace(/\./g, "").replace(/[A-Z]{2,}/g, (w) => cap(w.toLowerCase()))}</i>.` : "";
    const text = `Read these ${score.bars} bars from ${PRINTED[score.kind]}, then answer the questions about them.${heading}`;
    const asked = parts.map(({ marks: notes, tells: _t, ...p }) => ({ format: "pick", ...p, ...(notes && { isMarked: true }),
      ...(p.rings && { rings: placed(p.rings, ([event, ...head]) => [...printing.placeOf(score, event), ...head]) }) }));
    return {
      prompt: `${text}${printing.html(specs)}`,
      a11yText: `${helpers.plain(text)} The parts are ${M.andList(score.parts.map((p) => p.instrument.label))}.`,
      extract: { parts: asked, review: reviewOf(rng, score), credit: creditOf(score) },
      audio: soundOf(score),
      meta: { type: "score", about: asked.flatMap((p) => p.about), kind: score.kind, excerpt: score.id, work: score.work },
    };
  }
  throw new Error(`No Grade ${grade} score set in ${MOST_TRIES} tries`);
}

const passages = (grade) => scoresFor(grade).map(readPrinted);

const api = { scoreQuestion, printed, partsFor, passages, stavesOf };

export default api;
