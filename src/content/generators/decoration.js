/* content/generators/decoration.js - naming notes of melodic decoration.
 *
 * Each question draws a two-bar fragment, a melody over one chord a bar, built
 * from the definition of the decoration it asks about: how the note is reached,
 * where it falls and how it is left. Every rhythm serves several kinds, so only
 * the pitches and the chords tell them apart.
 *
 * Default export: the module's API object.
 */
import M from "../../music.js";
import audio from "../../audio.js";
import RM from "../../rhythm-model.js";
import staffSound from "../../staff-sound.js";
import buildTasks from "../build-tasks.js";
import helpers from "../helpers.js";

const { pick, tieredChoices, staffBlock, a11y, aOrAn, cap, noteList, centreOn, withNotes, triadDegrees, altered, melodic, drawUntil } = helpers;
const { pickScopeKey } = buildTasks;

// Melody notes are degrees counted from the tonic, 0, up to a 10th above it.
const DEGREES = Array.from({ length: 10 }, (_, i) => i);
const inChord = (chord, degree) => triadDegrees(chord).includes((degree % 7) + 1);
const leapsBack = (from, mark, to) => (mark - from) * (to - mark) < 0;
const passing = (from, mark, to) => Math.abs(mark - from) === 1 && to - mark === mark - from;
const auxiliary = (from, mark, to) => Math.abs(mark - from) === 1 && to === from;

// `strong` kinds fall on the first beat of a bar, with its chord; the others don't.
// `fits` tells a shape of the kind by the degrees of its three notes.
const KINDS = [
  { name: "unaccented passing note", strong: false, fits: passing, desc: "fills the gap between two different chord notes by step, away from the strong beat", why: "it bridges a leap smoothly, so the line walks rather than jumps" },
  { name: "accented passing note", strong: true, fits: passing, desc: "fills the gap between two different chord notes by step, and falls on the strong beat", why: "it arrives with the new chord, so the clash is heard before the chord note is" },
  { name: "diatonic auxiliary note", strong: false, fits: auxiliary, desc: "steps to a neighbouring note of the key and back to the same chord note", why: "it adds shape to a repeated note without changing the harmony" },
  { name: "chromatic auxiliary note", strong: false, fits: auxiliary, desc: "steps to a note from outside the key, a semitone away, and back to the same chord note", why: "it colours a repeated note without changing the harmony" },
  { name: "suspension", strong: true, fits: (from, mark, to) => mark === from && to === mark - 1,
    desc: "a note kept from the previous chord, tied or struck again, that clashes and then resolves down by step", why: "the note fits the old chord but clashes with the new one, and the step down releases that tension" },
  { name: "appoggiatura", strong: true, fits: (from, mark, to) => [2, 3, 4].includes(Math.abs(mark - from)) && Math.abs(to - mark) === 1 && leapsBack(from, mark, to),
    desc: "a leaning accented non-chord note approached by leap and resolved by step", why: "it falls on the beat and delays the real chord note, so the dissonance is exposed and expressive (Italian <i>appoggiare</i>, to lean)" },
  { name: "anticipation", strong: false, fits: (from, mark, to) => Math.abs(mark - from) === 1 && to === mark,
    desc: "a note of the next chord sounded early, before the chord arrives", why: "it gives away where the harmony is heading, so the arrival feels prepared" },
  { name: "changing note (échappée)", strong: false, fits: (from, mark, to) => Math.abs(mark - from) === 1 && Math.abs(to - mark) === 2 && leapsBack(from, mark, to),
    desc: "leaves a chord note by step, then leaps the other way to the next chord note", why: "it slips out of the harmony for a moment, which is what the French <i>échappée</i>, 'escaped', describes" },
];
const CHROMATIC_PASSING_WHY = "it splits a whole tone into two semitones, so the line slides between the chord notes";

// The supertonic triad of a minor key is diminished, so its progressions leave it out.
const MAJOR = [[1, 4], [1, 5], [4, 1], [5, 1], [1, 6], [2, 5], [4, 5], [6, 4], [6, 2]];
const PROGRESSIONS = { major: MAJOR, minor: MAJOR.filter((chords) => !chords.includes(2)) };

// Which chord of the two sounds with the marked note, and which with the note after it.
const CHORD_AT = { before: { under: 0, after: 1 }, within: { under: 0, after: 0 }, on: { under: 1, after: 1 } };

// Where the marked note falls, as the rhythm of each bar: `lead` is a chord note
// before the shape, `from`, `mark` and `to` the shape, `tail` a chord note after it.
const LAST_HALVES = [[["to", "h"]], [["to", "q"], ["tail", "q"]]];
const RHYTHMS = {
  // The marked note ends bar 1 and is left for the next chord.
  before: [[["from", "q"], ["mark", "q"]], [["from", "q", 1], ["mark", "8"]], [["lead", "q"], ["from", "8"], ["mark", "8"]]]
    .flatMap((bar) => LAST_HALVES.map((next) => [bar, next])),
  // The shape is over before the chord changes, its marked note between two beats.
  within: [[["tail", "h"]], [["tail", "q"], ["end", "q"]]].map((next) => [[["from", "8"], ["mark", "8"], ["to", "q"]], next]),
  // The marked note starts bar 2 with the new chord.
  on: [[["from", "h"]], [["lead", "q"], ["from", "q"]]].flatMap((bar) => [
    [["mark", "q"], ["to", "q"]], [["mark", "q", 1], ["to", "8"]], [["mark", "8"], ["to", "8"], ["tail", "q"]],
  ].map((next) => [bar, next])),
};

// A 6th above the root clashes only with the 5th, which the melody is about to sing instead.
const clashes = (chord, degree) => (degree + 1 - chord + 7) % 7 !== 5;

// Every shape of a kind over each progression, in degrees. A minor key's 6th and 7th
// have two forms each, which would leave it unsaid whether one is in the key, so
// they are never the marked note.
function shapesOf({ name, strong, fits }, mode) {
  const places = strong ? ["on"] : ["before", "within"];
  const marks = mode === "minor" ? DEGREES.filter((degree) => degree % 7 < 5) : DEGREES;
  return PROGRESSIONS[mode].flatMap((chords) => places.flatMap((place) => {
    const { under, after } = CHORD_AT[place];
    const starts = DEGREES.filter((from) => inChord(chords[0], from));
    const ends = DEGREES.filter((to) => inChord(chords[after], to));
    return marks.filter((mark) => !inChord(chords[under], mark) && (name === "anticipation" || !inChord(chords[1], mark))
      && (!strong || clashes(chords[1], mark)))
      .flatMap((mark) => starts.flatMap((from) => ends.filter((to) => fits(from, mark, to)).map((to) => ({ chords, place, from, mark, to }))));
  }));
}

// A passing note may also fill a whole tone with the semitone between, altering the
// letter it leaves. Without these, a sign on the marked note would always mean an
// auxiliary. In a minor key, falling from the 4th would spell its major 3rd as a flat 4th.
function chromaticPassing(mode) {
  const home = mode === "minor" ? DEGREES.filter((degree) => degree % 7 < 5) : DEGREES;
  return PROGRESSIONS[mode].flatMap((chords) => home.filter((from) => inChord(chords[0], from))
    .flatMap((from) => [from - 1, from + 1].filter((to) => home.includes(to) && inChord(chords[1], to) && !(mode === "minor" && from % 7 === 3 && to < from))
      .map((to) => ({ chords, place: "before", from, mark: from, to, chromatic: true }))));
}
const CHROMATIC_SHARE = 0.5;

const forModes = (make) => ({ major: make("major"), minor: make("minor") });
const SHAPES = forModes((mode) => new Map(KINDS.map((kind) => [kind.name, shapesOf(kind, mode)])));
const CHROMATIC_PASSING = forModes(chromaticPassing);

const midi = M.spelledToMidi;

// The marked note outside the key, a semitone from the note it decorates, or null
// where that would be a note of the key.
function chromaticAuxiliary(from, mark, degree, mode) {
  const up = midi(mark) > midi(from);
  if (Math.abs(midi(mark) - midi(from)) !== 2) return null;
  // Above, only the flattened 6th of a major key is at home.
  if (up && !(mode === "major" && degree % 7 === 5)) return null;
  return altered(mark, up ? -1 : 1);
}

// The melody as two bars of spelled notes, or null if this shape can't be sung in the key.
function melodyOf(rng, name, { tonic, mode, sig }, shape) {
  const { chords, place } = shape;
  const [first, second] = chords;
  const pitch = (degree, chord) => altered(M.stepInKey(tonic, degree, sig), mode === "minor" && chord === 5 && degree % 7 === 6 ? 1 : 0);
  const { under, after } = CHORD_AT[place];
  const notes = { from: pitch(shape.from, first), mark: pitch(shape.mark, chords[under]), to: pitch(shape.to, chords[after]) };
  if (name === "chromatic auxiliary note") notes.mark = chromaticAuxiliary(notes.from, notes.mark, shape.mark, mode);
  if (shape.chromatic) {
    const gap = midi(notes.to) - midi(notes.from);
    notes.mark = Math.abs(gap) === 2 ? altered(notes.from, Math.sign(gap)) : null;
  }
  if (!notes.mark) return null;
  // The chord's notes at any of `steps` from one of the shape's notes, sung from it.
  const near = (role, chord, steps) => steps.map((step) => shape[role] + step).filter((degree) => degree >= 0 && inChord(chord, degree))
    .map((degree) => pitch(degree, chord)).filter((n) => melodic(n, notes[role]));
  const one = (list) => (list.length ? pick(rng, list) : null);
  const [bar, next] = pick(rng, RHYTHMS[place]);
  notes.lead = one(near("from", first, [-4, -3, -2, 2, 3, 4]));
  const tails = near("to", second, place === "within" ? [-2, -1, 0, 1, 2] : [-4, -3, -2, 2, 3, 4]);
  notes.tail = one(tails);
  notes.end = one(tails.filter((n) => n !== notes.tail)) || notes.tail;
  const line = [...bar, ...next].map(([role, duration, dots = 0]) => notes[role] && { ...notes[role], role, duration, dots });
  if (line.some((n) => !n)) return null;
  if (!shape.chromatic && !(melodic(notes.from, notes.mark) && melodic(notes.mark, notes.to))) return null;
  const placed = centreOn(line, "treble").map((n, i) => ({ ...line[i], octave: n.octave }));
  // A held note is tied or sounded again, and a note sounded early may be tied on.
  const held = { suspension: "from", anticipation: "mark" }[name];
  const tied = held && rng.bool(name === "suspension" ? 0.6 : 0.4);
  const flagged = placed.map((n) => ({ ...n, ...(n.role === "mark" && { mark: true }), ...(tied && n.role === held && { tieToNext: true }) }));
  return [flagged.slice(0, bar.length), flagged.slice(bar.length)];
}

const LOWEST = midi(M.spelled("E", 0, 2));
const HIGHEST = midi(M.spelled("E", 0, 4));
const HAND_SPAN = 16;

// Every way to set a chord's root and the notes the melody leaves out below it, or its
// 5th where the melody leaves out nothing, as one note alone would not show the chord.
function settings(triad, bar) {
  const sung = new Set(bar.map((n) => n.letter));
  const ceiling = Math.min(HIGHEST, ...bar.map((n) => midi(n) - 1));
  const at = (n) => [2, 3, 4].map((octave) => ({ ...n, octave })).filter((p) => midi(p) >= LOWEST && midi(p) <= ceiling);
  const unsung = triad.slice(1).filter((n) => !sung.has(n.letter));
  return (unsung.length ? unsung : [triad[2]]).reduce((sets, n) => sets.flatMap((set) => at(n)
    .filter((p) => midi(p) > midi(set[0]) && midi(p) - midi(set[0]) <= HAND_SPAN).map((p) => [...set, p])), at(triad[0]).map((root) => [root]))
    .map(M.byPitch);
}

// The left hand's two chords: those that move least, with no consecutive 5ths or
// octaves among themselves or with the melody. Undefined if there are none.
function accompany(triads, bars) {
  const chordNote = (list, triad) => list.find((n) => triad.some((t) => t.letter === n.letter && t.accidental === n.accidental));
  const [last, goal] = [chordNote(bars[0].slice().reverse(), triads[0]), chordNote(bars[1], triads[1])];
  const seconds = settings(triads[1], bars[1]);
  const smooth = settings(triads[0], bars[0]).flatMap((a) => seconds
    .filter((b) => [[bars[0].at(-1), bars[1][0]], [last, goal]].every(([x, y]) => !M.consecutives([...a, x], [...b, y]).length))
    .map((b) => ({ move: Math.abs(midi(a[0]) - midi(b[0])) + Math.abs(midi(a.at(-1)) - midi(b.at(-1))), chords: [a, b] })));
  return smooth.sort((p, q) => p.move - q.move)[0]?.chords;
}

// One shape set to music in a key, or null if it can't be.
function setShape(rng, name) {
  const { key, mode, label } = pickScopeKey(rng, 6);
  const sig = M.keySignature(key, mode);
  const chromatic = name === "unaccented passing note" && rng.bool(CHROMATIC_SHARE);
  const shape = pick(rng, chromatic ? CHROMATIC_PASSING[mode] : SHAPES[mode].get(name));
  const bars = melodyOf(rng, name, { tonic: M.parseSpelled(key, 4), mode, sig }, shape);
  const triads = shape.chords.map((degree) => M.triad(key, mode, degree));
  const chords = bars && accompany(triads, bars);
  return chords ? { label, key, mode, sig, shape, bars, triads, chords } : null;
}

function drawFragment(rng, name) {
  const { label, key, mode, sig, shape, bars, triads, chords } = drawUntil(() => setShape(rng, name), Boolean);
  const melody = bars.flat();
  const stave = { keySignature: sig, timeSignature: "2/4" };
  const spec = { brace: true, staves: [
    { clef: "treble", ...stave, barlines: [bars[0].length - 1], beams: RM.beamsIn(melody, stave.timeSignature), notes: melody.map(({ role, ...n }) => n) },
    { clef: "bass", ...stave, barlines: [0], notes: chords.map((chord) => chord.map((n) => ({ ...n, duration: "h" }))) },
  ] };
  const { under } = CHORD_AT[shape.place];
  return { label, spec, marked: melody.find((n) => n.mark), triad: triads[under], numeral: M.romanNumeral(key, mode, shape.chords[under]), chromatic: shape.chromatic };
}

function decorationQuestion(rng) {
  const { name, strong, desc, why } = pick(rng, KINDS);
  const { label, spec, marked, triad, numeral, chromatic } = drawFragment(rng, name);
  const names = (kinds) => kinds.map((k) => k.name);
  const ask = `the note marked <b>*</b> is not part of the chord beneath it. What kind of melodic decoration is it?`;
  return withNotes({
    prompt: `In <b>${label}</b>, ${ask}` + staffBlock(spec),
    a11yText: a11y(`In ${label}, ${ask.replace("<b>*</b>", "with an asterisk")}`, spec),
    // Those on the same beat come first, so that where the note falls does not settle it.
    choices: tieredChoices(rng, name, [names(KINDS.filter((k) => k.strong === strong)), names(KINDS)]),
    answer: name,
    explanation: `The marked ${M.spelledName(marked)} sits over chord <b>${numeral}</b> (${noteList(triad)}), so it is ${aOrAn(name)} <b>${name}</b>: ${desc}. ${cap(chromatic ? CHROMATIC_PASSING_WHY : why)}.`,
    audio: () => audio.events(staffSound.soundOf(spec)),
  }, (c) => { const { desc: means } = KINDS.find((k) => k.name === c); return `${cap(aOrAn(c))} <b>${c}</b> ${/^an? /.test(means) ? "is " : ""}${means}.`; });
}

const api = { decorationQuestion, KINDS };

export default api;
