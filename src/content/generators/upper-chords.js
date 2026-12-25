/* content/generators/upper-chords.js - question generators for the enharmonic
 * equivalent of a triad (Grade 7) and for the dominant 9th, 11th and 13th (Grade 8).
 *
 * Default export: the module's API object.
 *   enharmonicTriadQuestion(rng), extendedDominantQuestion(rng) -> a Question (see
 *        core/validate.js)
 *   extendedDominant(key, mode, number, top) -> a chord of EXTENDED and the I it goes to,
 *        as { chord, next }, each four notes from the bass up
 */
import M from "../../music.js";
import audio from "../../audio.js";
import helpers from "../helpers.js";
import buildTasks from "../build-tasks.js";

const { pick, pickByAnswer, itemFromSet, choices, asked, noteList, placeFrom, resolving, withNotes, staffBlock, TREBLE_CHORD_FLOOR } = helpers;
const { pickScopeKey } = buildTasks;

// --- The enharmonic equivalent of a triad -----------------------------------

const QUALITIES = ["major", "minor"];
const LETTERS = ["C", "D", "E", "F", "G", "A", "B"];
const nameOf = ({ root, quality }) => `${M.spelledName(root)} ${quality}`;
const notesOf = ({ root, quality }) => M.chordTriad(root, quality);
const isWritable = (chord) => notesOf(chord).every((n) => Math.abs(n.accidental) < 2);
const TRIADS = LETTERS.flatMap((letter) => [-1, 0, 1].flatMap((accidental) => QUALITIES.map((quality) => ({ root: M.spelled(letter, accidental, 4), quality })))).filter(isWritable);
const soundsLike = (a, b) => M.pitchClass(M.spelledName(a)) === M.pitchClass(M.spelledName(b));
const respelling = (chord) => TRIADS.find((x) => x.quality === chord.quality && soundsLike(x.root, chord.root) && x.root.letter !== chord.root.letter);
const RESPELT = TRIADS.filter(respelling);
const soundsOf = (chord) => notesOf(chord).map((n) => M.pitchClass(M.spelledName(n)));
const inCommon = (a, b) => soundsOf(a).filter((x) => soundsOf(b).includes(x)).length;

// Triads to choose from: the same root with the other quality, triads sharing notes with
// it, and perhaps the same sound under its other name. All of them are the answer to some
// question.
function triadChoices(rng, chord) {
  const twin = respelling(chord);
  const others = rng.shuffle(RESPELT.filter((x) => x !== chord && x !== twin));
  const list = [chord, ...(rng.bool() ? [twin] : [])];
  for (const count of [2, 1, 0]) for (const x of others) if (inCommon(chord, x) === count && list.length < 4) list.push(x);
  return rng.shuffle(list);
}

function enharmonicTriadQuestion(rng) {
  const { item: answer, list } = itemFromSet(rng, RESPELT, pick(rng, RESPELT), nameOf, (x) => triadChoices(rng, x).map(nameOf));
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
  { number: 7, name: "V7", degrees: [7, 2, 4], omits: "" },
  { number: 9, name: "V9", degrees: [7, 4, 6], omits: "the 5th" },
  { number: 11, name: "V11", degrees: [2, 4, 1], omits: "the 3rd and the 9th" },
  { number: 13, name: "V13", degrees: [7, 4, 3], omits: "the 5th, the 9th and the 11th" },
];
// Where each degree goes when the chord moves to I, in diatonic steps.
const MOVES = { 7: 1, 2: -1, 4: -1, 6: -1, 1: 0, 3: -2 };
const TOP_LOW = M.diatonic(M.spelled("B", 0, 3));
const ADDED = { 9: "falls by step", 11: "stays where it is", 13: "falls a 3rd to the key note" };

function extendedDominant(key, mode, number) {
  const { degrees } = EXTENDED.find((x) => x.number === number);
  const scale = M.keyScale(key, mode, 2);
  const root = scale[4];
  const bass = M.diatonic(root) > M.diatonic(M.spelled("E", 0, 3)) ? { ...root, octave: root.octave - 1 } : root;
  // Each upper note above the last, the one that names the chord on top.
  const upper = degrees.reduce((list, degree) => {
    const n = { ...scale[degree - 1] };
    const floor = list.length ? M.diatonic(list[list.length - 1]) + 1 : TOP_LOW;
    while (M.diatonic(n) < floor) n.octave += 1;
    while (M.diatonic(n) - 7 >= floor) n.octave -= 1;
    return [...list, n];
  }, []);
  const at = (d) => { const n = M.fromDiatonic(d); return { ...scale.find((x) => x.letter === n.letter), octave: n.octave }; };
  const tonicBass = at(M.diatonic(bass) - 4);
  return {
    chord: [bass, ...upper],
    next: [M.diatonic(tonicBass) < M.diatonic(M.spelled("E", 0, 2)) ? { ...tonicBass, octave: tonicBass.octave + 1 } : tonicBass,
      ...upper.map((n, i) => at(M.diatonic(n) + MOVES[degrees[i]]))],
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
  const why = c.number === 7 ? `Above the root, ${M.spelledName(bass)}, are its 3rd, 5th and 7th and nothing more, so it is plain <b>V7</b>.`
    : `Above the root, ${M.spelledName(bass)}, ${M.spelledName(top)} is ${c.number === 11 ? "an" : "a"} ${c.number}th, so this is <b>${c.name}</b>. In four parts ${c.omits} ${c.number === 9 ? "is" : "are"} left out. When it goes to I, the ${c.number}th ${ADDED[c.number]}.`;
  return withNotes({
    ...asked(`In <b>${k}</b>, which dominant chord is this?`, onStaves(sig, [chord])),
    choices: rng.shuffle(EXTENDED.map((x) => x.name)),
    answer: c.name,
    explanation: why + staffBlock(onStaves(sig, [chord, next])),
    audio: () => audio.events(resolving(chord, next)),
  }, (name) => {
    const { number } = EXTENDED.find((x) => x.name === name);
    return `<b>${name}</b> would have ${M.spelledName(degree(number))}, the ${M.ordinal(number)} above the root${number === 7 ? ", and nothing beyond it" : ""}.`;
  });
}

// Which note a chord has that V7 lacks.
function addedNoteQuestion(rng, k, degree) {
  const c = pick(rng, EXTENDED.slice(1));
  const numbers = [9, 11, 13];
  const names = numbers.map((number) => M.spelledName(degree(number)));
  return withNotes({
    prompt: `In <b>${k}</b>, which note does <b>${c.name}</b> add to V7?`,
    choices: choices(rng, M.spelledName(degree(c.number)), [...names, M.spelledName(degree(7))]),
    answer: M.spelledName(degree(c.number)),
    explanation: `Count up from the root of V, ${M.spelledName(degree(1))}. ${M.spelledName(degree(c.number))} is the ${M.ordinal(c.number)} above it: an octave and a ${M.ordinal(c.number - 7)}.`,
  }, (name) => `${name} is the ${M.ordinal([7, ...numbers].find((number) => M.spelledName(degree(number)) === name))} above the root.`);
}

const api = { enharmonicTriadQuestion, extendedDominantQuestion, extendedDominant, onStaves, EXTENDED };

export default api;
