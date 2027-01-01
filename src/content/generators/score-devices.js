// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* content/generators/score-devices.js - question generators for what composers do with
 * their material: sequences, imitation and other changes to a tune, and pedal points,
 * harmonic sequences, false relations and the Tierce de Picardie in four parts.
 *
 * Default export: the module's API object.
 *   tuneDeviceQuestion(rng, grade), passageFeatureQuestion(rng, grade) -> a Question
 *        (see core/validate.js)
 *   TUNE_DEVICES, PASSAGE_FEATURES -> { name, lvl, is, ... }: each device, the grade it is
 *        first asked at and what it is (HTML)
 *   crossRelations(from, to) -> [part left, part contradicting it] for each false relation
 */
import M from "../../music.js";
import RM from "../../rhythm-model.js";
import audio from "../../audio.js";
import staffSound from "../../staff-sound.js";
import partLayout from "../../part-layout.js";
import helpers from "../helpers.js";
import gradeScope from "../grade-scope.js";
import fourParts from "../four-parts.js";
import ringing from "../rings.js";

const { pick, choices, asked, cap, drawUntil, nameWithSign, withNotes, itemFromSet, newItemFromSet, revision } = helpers;
const { pickScopeKey } = gradeScope;
const { chordOf, setChords, onTwoStaves, placeIn } = fourParts;
const { found, ringed, columns } = ringing;

const named = (list, name) => list.find((x) => x.name === name);
const isWord = (x) => `${cap(x.name)}: ${x.is}.`;

function deviceQuestion(ask, spec, { item, list }, { grade, all, where, players, rings }) {
  return withNotes({
    ...asked(ask, spec),
    choices: list,
    answer: item.name,
    explanation: `<b>${cap(item.name)}</b>: ${item.is}. ${where}`,
    audio: () => audio.events(staffSound.soundOf(spec, players)),
    ...rings,
    meta: revision(item, grade),
  }, (c) => isWord(named(all, c)));
}

// --- What happens to a tune -------------------------------------------------

const TUNE_DEVICES = [
  { name: "sequence", lvl: 6, is: "a figure is repeated straight away in the same part, starting higher or lower",
    where: "Each bar has the first bar's shape, one step further on." },
  { name: "imitation", lvl: 6, is: "one part copies what another has just played",
    where: "The lower part enters in bar 2 with the upper part's first bar." },
  { name: "augmentation", lvl: 6, is: "the same notes come back in longer values",
    where: "From bar 2 the first bar's notes return, each twice as long." },
  { name: "diminution", lvl: 6, is: "the same notes come back in shorter values",
    where: "In bar 3 the notes of the first two bars return, each half as long." },
  { name: "syncopation", lvl: 6, is: "longer or stressed notes start off the beat",
    where: "In bars 1 and 2 the crotchets start halfway through a beat." },
  { name: "inversion", lvl: 7, is: "the figure is turned upside down, so that each rise becomes a fall",
    where: "Bar 2 has the first bar's rhythm, moving the opposite way by the same steps." },
];

// A figure's note values fill a bar of 4/4, and the same doubled fill two.
const FIGURE_RHYTHMS = [["q", "8", "8", "h"], ["8", "8", "q", "h"], ["q.", "8", "q", "q"], ["q", "q", "8", "8", "q"]];
const DOUBLED = { 8: "q", q: "h", "q.": "h.", h: "w" };
const SYNCOPATED = ["8", "q", "q", "q", "8"];
const value = RM.parseValue;

// A figure's notes, in steps from its first. It moves both ways, by steps and 3rds, and
// comes to rest on a note of the chord whose 3rd it starts on.
function figure(rng, length) {
  return drawUntil(() => {
    const steps = [0];
    for (let i = 1; i < length; i++) steps.push(steps[i - 1] + pick(rng, [-2, -1, -1, 1, 1, 2]));
    return steps;
  }, (steps) => [-2, 0, 2].includes(steps[length - 1]) && steps.every((s) => Math.abs(s) <= 3)
    && [1, -1].every((way) => steps.some((s, i) => i && Math.sign(s - steps[i - 1]) === way)));
}

// What the lower part can have in a bar while the upper has the tune, as notes below the
// bar's first note: { steps down, value }. Every device draws from these, so that the bass
// alone does not tell which it is.
const UNDER = [[[9, "w"]], [[11, "w"]], [[9, "h"], [11, "h"]], [[11, "h"], [9, "h"]]];
const REST_SHARE = 0.4;

// Whether two parts, each { notes with values }, move in consecutive 5ths or octaves.
function hasConsecutives(upper, lower) {
  const starts = (notes) => { let at = 0; return notes.map((n) => { const from = at; at += RM.valueTicks(n.duration, n.dots || 0); return { n, from }; }); };
  const parts = [lower, upper].map(starts);
  const times = [...new Set(parts.flat().map((x) => x.from))].sort((a, b) => a - b);
  const pairs = times.map((time) => parts.map((part) => part.filter((x) => x.from <= time).pop().n));
  return pairs.slice(1).some((to, i) => ![...pairs[i], ...to].some((n) => n.rest) && M.consecutives(pairs[i], to).length > 0);
}

// Two parts in three bars of 4/4 that show the named device and no other.
function tunePassage(rng, name, { key, mode }) {
  const sig = M.keySignature(key, mode);
  const { third, notesOf } = place(key, mode, sig);
  const bar = (from, shape, values) => shape.map((s, i) => ({ ...notesOf(from + s), ...value(values[i]) }));
  const under = (from) => pick(rng, UNDER).map(([down, v]) => ({ ...notesOf(from - down), ...value(v) }));
  const opening = (from) => (rng.bool(REST_SHARE) ? [{ rest: true, ...value("w") }] : under(from));
  const minim = (step) => ({ ...notesOf(third + step), ...value("h") });
  const end = { ...notesOf(third - 2), ...value("w") };
  const home = { ...notesOf(third - 9), ...value("w") };
  const passage = () => {
    const rhythm = pick(rng, FIGURE_RHYTHMS);
    const steps = figure(rng, rhythm.length);
    const doubled = rhythm.map((v) => DOUBLED[v]);
    const first = bar(third, steps, rhythm);
    const below = () => [...opening(third), ...under(third), home];
    return {
      sequence: () => {
        const by = pick(rng, [-1, 1]);
        const starts = [0, by, 2 * by].map((d) => third + d);
        return { upper: starts.flatMap((s) => bar(s, steps, rhythm)), lower: [...opening(starts[0]), ...under(starts[1]), ...under(starts[2])] };
      },
      imitation: () => ({ upper: [...first, ...pick(rng, [[2, 0], [0, 2], [2, -2]]).map(minim), end], lower: [...opening(third), ...bar(third - 7, steps, rhythm), home] }),
      augmentation: () => ({ upper: [...first, ...bar(third, steps, doubled)], lower: below() }),
      diminution: () => ({ upper: [...bar(third, steps, doubled), ...first], lower: below() }),
      syncopation: () => {
        const [a, b] = drawUntil(() => [figure(rng, 5), figure(rng, 5)], ([x, y]) => x.some((s, i) => s !== y[i]) && x.some((s, i) => s !== -y[i]));
        return { upper: [...bar(third, a, SYNCOPATED), ...bar(third, b, SYNCOPATED), end], lower: below() };
      },
      inversion: () => ({ upper: [...first, ...bar(third, steps.map((s) => -s), rhythm), end], lower: below() }),
    }[name]();
  };
  const { upper, lower } = drawUntil(passage, (x) => !hasConsecutives(x.upper, x.lower));
  const stave = (clef, notes) => {
    const music = { timeSignature: "4/4", events: notes };
    const barlines = RM.expectedBarlines(music);
    return { clef, keySignature: sig, timeSignature: "4/4", notes, barlines, beams: RM.barBeams({ ...music, barlines }), endBar: "double" };
  };
  return { brace: true, staves: [stave("treble", upper), stave("bass", lower)] };
}

// Where a tune passage shows its device.
function deviceRings(name, { staves }) {
  const [upper, lower] = staves.map(({ notes, barlines }, stave) => {
    const ends = [...barlines, notes.length - 1];
    return (from, to = from) => columns(from ? ends[from - 1] + 1 : 0, ends[to], { stave });
  });
  const offBeat = [0, 1].flatMap((bar) => upper(bar).slice(1, -1).map((place) => [place]));
  const [says, at] = {
    sequence: () => ["the figure, each time it comes", [0, 1, 2].map((bar) => upper(bar))],
    imitation: () => ["the figure and its imitation", [upper(0), lower(1)]],
    augmentation: () => ["the figure, then in longer values", [upper(0), upper(1, 2)]],
    diminution: () => ["the figure, then in shorter values", [upper(0, 1), upper(2)]],
    syncopation: () => ["starting off the beat", offBeat],
    inversion: () => ["the figure, then upside down", [upper(0), upper(1)]],
  }[name]();
  return ringed(found(says, at));
}

// The 3rd of the key near the middle of the treble stave, as a diatonic step, and the note
// of the key signature at any step.
function place(key, mode, sig) {
  const middle = M.diatonic(M.spelled("G", 0, 4));
  const own = M.diatonic(M.parseSpelled(key, 4)) + 2;
  return { third: own - 7 * Math.round((own - middle) / 7), notesOf: (d) => M.noteInKey(d, sig) };
}

function tuneDeviceQuestion(rng, grade) {
  const home = pickScopeKey(rng, grade);
  const pool = TUNE_DEVICES.filter((x) => x.lvl <= grade);
  const names = pool.map((x) => x.name);
  const picked = newItemFromSet(rng, pool, pool.filter((x) => x.lvl === grade), (x) => x.name, (x) => choices(rng, x.name, names));
  const spec = tunePassage(rng, picked.item.name, home);
  return deviceQuestion(`This passage is in <b>${home.label}</b>. Which device does it use?`, spec, picked,
    { rings: deviceRings(picked.item.name, spec), grade, all: TUNE_DEVICES, where: picked.item.where, players: partLayout.PLAYERS.duet });
}

// --- What happens in four parts -----------------------------------------------

const PASSAGE_FEATURES = [
  { name: "tonic pedal", lvl: 6, is: "the key note stays in the bass while the chords above it change" },
  { name: "dominant pedal", lvl: 6, is: "the 5th note of the key stays in the bass while the chords above it change" },
  { name: "harmonic sequence", lvl: 6, is: "a pattern of chords is repeated, starting higher or lower" },
  { name: "false relation", lvl: 7, is: "a note in one part is contradicted by the same letter with a different sign in another part" },
  { name: "Tierce de Picardie", lvl: 7, is: "music in a minor key ends on a major tonic chord" },
];

// Chords over a held bass, as degrees of the key.
const OVER_PEDAL = {
  1: [[1, 4, 5, 1, 4, 1], [1, 5, 1, 4, 5, 1], [1, 2, 5, 1, 4, 1], [1, 4, 1, 5, 4, 1]],
  5: [[5, 1, 4, 5, 1, 5], [5, 4, 1, 5, 1, 5], [1, 5, 4, 1, 2, 5], [5, 1, 5, 4, 1, 5]],
};
const isHeld = (chords) => chords.every(([bass]) => M.sameSpelling(bass, chords[0][0]));
function pedal(rng, { key, mode }, degree) {
  const held = M.triad(key, mode, degree)[0];
  return drawUntil(() => setChords(rng, pick(rng, OVER_PEDAL[degree]).map((d) => {
    const { notes, ...rest } = chordOf(key, mode, d);
    return { ...rest, notes: [held, ...notes] };
  })), isHeld);
}

// A pair of root position chords, set once and then moved by step or 3rd as it stands.
const PAIRS = [
  { degrees: [1, 5], by: -2 }, { degrees: [3, 6], by: -1 }, { degrees: [5, 1], by: -1 },
  { degrees: [1, 4], by: 1 }, { degrees: [3, 6], by: 1 }, { degrees: [4, 1], by: 1 },
];
const LOWEST_BASS = M.diatonic(M.spelled("E", 0, 2));
const LOWEST_ALTO = M.diatonic(M.spelled("G", 0, 3));
const HIGHEST_BASS = M.diatonic(M.spelled("D", 0, 4));
const HIGHEST_TENOR = M.diatonic(M.spelled("G", 0, 4));
const HIGHEST = M.diatonic(M.spelled("A", 0, 5));
const inRange = (notes) => {
  const [bass, tenor, alto, soprano] = notes.map(M.diatonic);
  return bass >= LOWEST_BASS && bass <= HIGHEST_BASS && alto >= LOWEST_ALTO && tenor <= HIGHEST_TENOR && alto >= tenor && soprano <= HIGHEST;
};
const isDiminished = (notes) => notes.some((a) => notes.some((b) => (M.spelledToMidi(b) - M.spelledToMidi(a) + 120) % 12 === 6));
const isSmooth = (from, to) => ![6, 8].includes(Math.abs(M.diatonic(to[0]) - M.diatonic(from[0]))) && !M.consecutives(from, to).length;

function harmonicSequence(rng, { key, mode }) {
  const sig = M.keySignature(key, mode);
  const inKey = (chord) => ({ ...chord, notes: chord.notes.map((n) => M.noteInKey(M.diatonic(n), sig)), tends: [] });
  return drawUntil(() => {
    const { degrees, by } = pick(rng, PAIRS);
    const pair = setChords(rng, degrees.map((d) => inKey(chordOf(key, mode, d))));
    return [0, 1, 2].flatMap((i) => pair.map((notes) => notes.map((n) => M.stepInKey(n, i * by, sig))));
  }, (chords) => chords.every((notes) => inRange(notes) && !isDiminished(notes)) && chords.slice(1).every((to, i) => isSmooth(chords[i], to)), 2000);
}

// Notes a part leaves by moving to another letter, while another part takes that letter
// with a different sign: [part it is left in, part it is taken up in].
function crossRelations(from, to) {
  return from.flatMap((n, i) => (to[i].letter === n.letter ? [] : to.flatMap((m, j) => (j !== i && from[j].letter !== n.letter && m.letter === n.letter && m.accidental !== n.accidental ? [[i, j]] : []))));
}

// The chord whose note is contradicted, then the dominant 7th in first inversion that does
// it in the bass.
function withFalseRelation(rng, { key, mode }) {
  const at = (...args) => chordOf(key, mode, ...args);
  const natural = (degree) => {
    const notes = M.stackThirds(M.scale(key, "naturalMinor"), degree, 3);
    return { roman: M.numeralOf(degree, M.triadQuality(notes)), notes, root: notes[0], tends: [] };
  };
  const dominantOfTwo = () => chordOf(M.spelledName(M.triad(key, mode, 2)[0], { unicode: false }), "minor", 5, 1, true);
  const chords = mode === "major" ? [at(1), at(6), dominantOfTwo(), at(2), at(5), at(1)] : [at(1), at(6), natural(3), at(5, 1), at(1), at(5)];
  return drawUntil(() => setChords(rng, chords), (set) => crossRelations(set[1], set[2]).length + crossRelations(set[2], set[3]).length > 0);
}

const PICARDY = [[1, 4, 1, 2, 5, 1], [1, 6, 4, 1, 5, 1], [1, 5, 1, 4, 5, 1]];
function picardy(rng, { key }) {
  const chords = pick(rng, PICARDY).map((d, i) => chordOf(key, "minor", d, d === 2 ? 1 : 0));
  chords[5] = chordOf(key, "major", 1);
  return setChords(rng, chords);
}

function featurePassage(rng, name, home) {
  const chords = {
    "tonic pedal": () => pedal(rng, home, 1),
    "dominant pedal": () => pedal(rng, home, 5),
    "harmonic sequence": () => harmonicSequence(rng, home),
    "false relation": () => withFalseRelation(rng, home),
    "Tierce de Picardie": () => picardy(rng, home),
  }[name]();
  return onTwoStaves(home, chords, Array(6).fill("h"), { barlines: [1, 3], endBar: "double" });
}

const chordsOf = ({ staves: [upper, lower] }) => lower.notes.map((notes, i) => [...notes, ...upper.notes[i]]);
// The false relation in a passage: the chord that contradicts the one before, and the parts.
function falseRelationIn(chords) {
  const at = chords.findIndex((notes, i) => i && crossRelations(chords[i - 1], notes).length);
  const [[from, to]] = crossRelations(chords[at - 1], chords[at]);
  return { at, from, to };
}

function featureRings(name, spec, { key }) {
  const chords = chordsOf(spec);
  const bass = chords.map((_, i) => placeIn(0, i));
  const last = chords.length - 1;
  if (name.endsWith("pedal")) return ringed(found("the held bass note", bass.map((place) => [place])));
  if (name === "harmonic sequence") return ringed(found("the pattern in the bass, each time it comes", [0, 2, 4].map((i) => bass.slice(i, i + 2))));
  if (name === "Tierce de Picardie") {
    const third = M.triad(key, "major", 1)[1];
    return ringed(found("the major 3rd", chords[last].flatMap((n, part) => (M.sameName(n, third) ? [[placeIn(part, last)]] : []))));
  }
  const { at, from, to } = falseRelationIn(chords);
  return ringed(found("the two notes that disagree", [[placeIn(from, at - 1), placeIn(to, at)]]));
}

// Where the feature is in a passage.
function whereFeature(name, spec, { key, mode, label }) {
  const lower = spec.staves[1].notes;
  const bass = lower.map(([n]) => M.spelledName(n));
  if (name.endsWith("pedal")) return `The bass stays on ${bass[0]}, ${name.startsWith("tonic") ? "the key note" : "the 5th note"} of ${label}.`;
  if (name === "harmonic sequence") return `Each bar has two chords with the bass moving the same way: ${[0, 2, 4].map((i) => `${bass[i]}-${bass[i + 1]}`).join(", then ")}.`;
  if (name === "Tierce de Picardie") return `The last chord has ${nameWithSign(M.triad(key, "major", 1)[1])}, where the key of ${label} has ${nameWithSign(M.triad(key, mode, 1)[1])}.`;
  const chords = chordsOf(spec);
  const { at, from, to } = falseRelationIn(chords);
  const PARTS = ["bass", "tenor", "alto", "soprano"];
  return `The ${PARTS[from]} has ${nameWithSign(chords[at - 1][from])} in chord ${at}, then the ${PARTS[to]} has ${nameWithSign(chords[at][to])} in chord ${at + 1}.`;
}

// A Tierce de Picardie needs a minor key, so whenever it is offered the key is minor,
// whatever the answer.
function passageFeatureQuestion(rng, grade) {
  const pool = PASSAGE_FEATURES.filter((x) => x.lvl <= grade);
  const names = pool.map((x) => x.name);
  const picked = itemFromSet(rng, pool, pick(rng, pool), (x) => x.name, (x) => choices(rng, x.name, names));
  const home = pickScopeKey(rng, grade, { minorOnly: picked.list.includes("Tierce de Picardie") });
  const { name } = picked.item;
  const spec = featurePassage(rng, name, home);
  return deviceQuestion(`This passage is in <b>${home.label}</b>. Which of these does it have?`, spec, picked,
    { rings: featureRings(name, spec, home), grade, all: PASSAGE_FEATURES, where: whereFeature(name, spec, home), players: partLayout.PLAYERS.voices });
}

const api = { tuneDeviceQuestion, passageFeatureQuestion, crossRelations, TUNE_DEVICES, PASSAGE_FEATURES };

export default api;
