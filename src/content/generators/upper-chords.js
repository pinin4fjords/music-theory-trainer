// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* content/generators/upper-chords.js - question generators for the enharmonic
 * equivalent of a triad (Grade 7) and for the dominant 9th, 11th and 13th (Grade 8).
 *
 * Default export: the module's API object.
 *   enharmonicTriadQuestion(rng), extendedDominantQuestion(rng) -> a Question (see
 *        core/validate.js)
 *   extendedDominant(key, mode, number) -> a chord of EXTENDED and the I it goes to,
 *        as { chord, next }, each four notes from the bass up
 */
import M from "../../music.js";
import audio from "../../audio.js";
import helpers from "../helpers.js";
import gradeScope from "../grade-scope.js";

const { pick, pickByAnswer, itemFromSet, tieredChoices, keyPitches, aOrAn, asked, noteList, placeFrom, resolving, withNotes, staffBlock, TREBLE_CHORD_FLOOR } = helpers;
const { pickScopeKey } = gradeScope;

// --- The enharmonic equivalent of a triad -----------------------------------

const QUALITIES = ["major", "minor"];
const nameOf = ({ root, quality }) => `${M.spelledName(root)} ${quality}`;
const notesOf = ({ root, quality }) => M.chordTriad(root, quality);
const isWritable = (chord) => notesOf(chord).every((n) => Math.abs(n.accidental) < 2);
const TRIADS = M.LETTERS.flatMap((letter) => [-1, 0, 1].flatMap((accidental) => QUALITIES.map((quality) => ({ root: M.spelled(letter, accidental, 4), quality })))).filter(isWritable);
const pitchClass = (n) => M.pitchClass(M.spelledName(n));
const respelling = (chord) => TRIADS.find((x) => x.quality === chord.quality && pitchClass(x.root) === pitchClass(chord.root) && x.root.letter !== chord.root.letter);
const RESPELT = TRIADS.filter(respelling);
const soundsOf = (chord) => notesOf(chord).map(pitchClass);
const inCommon = (a, b) => soundsOf(a).filter((x) => soundsOf(b).includes(x)).length;

// Triads to choose from: the same root with the other quality, triads sharing notes with
// it, and perhaps the same sound under its other name. All of them are the answer to some
// question.
function triadChoices(rng, chord) {
  const twin = respelling(chord);
  const others = rng.shuffle(RESPELT.filter((x) => x !== chord && x !== twin));
  const sharing = (count) => others.filter((x) => inCommon(chord, x) === count).map(nameOf);
  return tieredChoices(rng, nameOf(chord), [rng.bool() ? [nameOf(twin)] : [], sharing(2), sharing(1), sharing(0)]);
}

function enharmonicTriadQuestion(rng) {
  const { item: answer, list } = itemFromSet(rng, RESPELT, pick(rng, RESPELT), nameOf, (x) => triadChoices(rng, x));
  const chord = respelling(answer);
  const position = rng.int(0, 2);
  const notes = M.invert(notesOf(chord), position);
  const spec = { clef: "treble", notes: [placeFrom(notes, TREBLE_CHORD_FLOOR)] };
  const right = placeFrom(M.invert(notesOf(answer), position), TREBLE_CHORD_FLOOR);
  return withNotes({
    ...asked("Which chord is the <b>enharmonic equivalent</b> of this triad?", spec),
    choices: list,
    answer: nameOf(answer),
    explanation: `This is <b>${nameOf(chord)}</b>, ${noteList(notesOf(chord))}. Give each note its other name and it is ${noteList(notesOf(answer))}, <b>${nameOf(answer)}</b>: the same sound, spelled another way.`
      + staffBlock({ clef: "treble", notes: [right] }),
    audio: () => audio.chord(notes),
    meta: { chord: nameOf(answer) },
  }, (c) => {
    if (c === nameOf(chord)) return "That is the name of the chord as it is written. Now give its root another name.";
    const [root, quality] = c.split(" ");
    return `${c} is ${noteList(M.chordTriad(M.parseSpelled(root, 4), quality))}.`;
  });
}

// --- V7, V9, V11 and V13 ------------------------------------------------------

// The notes above the bass of each in four parts, as degrees of the key, and what is
// left out. All but V11 have the leading note, which would clash with an 11th.
const EXTENDED = [
  { number: 7, name: "V7", degrees: [7, 2, 4] },
  { number: 9, name: "V9", degrees: [7, 4, 6], omits: "the 5th is", resolves: "falls by step" },
  { number: 11, name: "V11", degrees: [2, 4, 1], omits: "the 3rd and the 9th are", resolves: "stays where it is" },
  { number: 13, name: "V13", degrees: [7, 4, 3], omits: "the 5th, the 9th and the 11th are", resolves: "falls a 3rd to the key note" },
];
// Where each degree goes when the chord moves to I, in diatonic steps.
const MOVES = { 7: 1, 2: -1, 4: -1, 6: -1, 1: 0, 3: -2 };

function extendedDominant(key, mode, number) {
  const { degrees } = EXTENDED.find((x) => x.number === number);
  const scale = M.keyScale(key, mode, 2);
  const { at } = keyPitches(key, mode);
  const lowest = (n, floor) => placeFrom([n], floor)[0];
  const bass = lowest(scale[4], M.spelled("F", 0, 2));
  // Each upper note above the last, so the one that names the chord is on top.
  const upper = [];
  degrees.forEach((degree, i) => upper.push(lowest(scale[degree - 1], i ? M.fromDiatonic(M.diatonic(upper[i - 1]) + 1) : TREBLE_CHORD_FLOOR)));
  return {
    chord: [bass, ...upper],
    next: [lowest(scale[0], M.spelled("E", 0, 2)), ...upper.map((n, i) => at(M.diatonic(n) + MOVES[degrees[i]]))],
  };
}

const onStaves = (sig, chords) => ({ brace: true, staves: [
  { clef: "treble", keySignature: sig, notes: chords.map((notes) => M.byPitch(notes.slice(1)).filter((n, i, all) => !i || !M.sameSpelling(n, all[i - 1])).map((n) => ({ ...n, duration: "h" }))) },
  { clef: "bass", keySignature: sig, notes: chords.map(([n]) => ({ ...n, duration: "h" })) },
] });

function extendedDominantQuestion(rng) {
  const { key, mode, label: k } = pickScopeKey(rng, 8);
  const sig = M.keySignature(key, mode);
  const degree = (number) => M.keyScale(key, mode)[(4 + number - 1) % 7];
  if (rng.bool(0.3)) return addedNoteQuestion(rng, k, degree);
  const c = pickByAnswer(rng, EXTENDED, (x) => x.name);
  const { chord, next } = extendedDominant(key, mode, c.number);
  const [bass, ...upper] = chord;
  const top = upper[2];
  const root = M.spelledName(bass);
  const nth = M.ordinal(c.number);
  const why = c.number === 7 ? `Above the root, ${root}, are its 3rd, 5th and 7th and nothing more, so it is plain <b>V7</b>.`
    : `Above the root, ${root}, ${M.spelledName(top)} is ${aOrAn(nth)} ${nth}, so this is <b>${c.name}</b>. In four parts ${c.omits} left out. When it goes to I, the ${nth} ${c.resolves}.`;
  return withNotes({
    ...asked(`In <b>${k}</b>, which dominant chord is this?`, onStaves(sig, [chord])),
    choices: rng.shuffle(EXTENDED.map((x) => x.name)),
    answer: c.name,
    explanation: why + staffBlock(onStaves(sig, [chord, next])),
    audio: () => audio.events(resolving(chord, next)),
    meta: { chord: c.name },
  }, (name) => {
    const { number } = EXTENDED.find((x) => x.name === name);
    return `<b>${name}</b> would have ${M.spelledName(degree(number))}, the ${M.ordinal(number)} above the root${number === 7 ? ", and nothing beyond it" : ""}.`;
  });
}

// Which note gives a chord its name.
function addedNoteQuestion(rng, k, degree) {
  const c = pick(rng, EXTENDED.slice(1));
  const nth = M.ordinal(c.number);
  const nameAt = (number) => M.spelledName(degree(number));
  return withNotes({
    prompt: `In <b>${k}</b>, which note is the <b>${nth}</b> of <b>${c.name}</b>?`,
    choices: rng.shuffle(EXTENDED.map((x) => nameAt(x.number))),
    answer: nameAt(c.number),
    explanation: `Count up from the root of V, ${nameAt(1)}. ${nameAt(c.number)} is the ${nth} above it: an octave and a ${M.ordinal(c.number - 7)}.`,
    meta: { chord: c.name },
  }, (name) => `${name} is the ${M.ordinal(EXTENDED.find((x) => nameAt(x.number) === name).number)} above the root.`);
}

const api = { enharmonicTriadQuestion, extendedDominantQuestion, extendedDominant, onStaves, EXTENDED };

export default api;
