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
import staffSound from "../../staff-sound.js";
import buildTasks from "../build-tasks.js";
import helpers from "../helpers.js";

const { pick, tieredChoices, staffBlock, a11y, aOrAn, cap, noteList, centreOn, withNotes } = helpers;
const { pickScopeKey } = buildTasks;

// `strong` kinds fall on the first beat of a bar, with its chord; the others don't.
const KINDS = [
  { name: "unaccented passing note", strong: false, desc: "fills the gap between two different chord notes by step, away from the strong beat", why: "it bridges a leap smoothly, so the line walks rather than jumps" },
  { name: "accented passing note", strong: true, desc: "fills the gap between two different chord notes by step, and falls on the strong beat", why: "it arrives with the new chord, so the clash is heard before the chord note is" },
  { name: "diatonic auxiliary note", strong: false, desc: "steps to a neighbouring note of the key and back to the same chord note", why: "it adds shape to a repeated note without changing the harmony" },
  { name: "chromatic auxiliary note", strong: false, desc: "steps to a note from outside the key, a semitone away, and back to the same chord note", why: "it colours a repeated note without changing the harmony" },
  { name: "suspension", strong: true, desc: "a note held over from the previous chord, clashing, then resolving down by step", why: "the held note fits the old chord but clashes with the new one, and the step down releases that tension" },
  { name: "appoggiatura", strong: true, desc: "a leaning accented non-chord note approached by leap and resolved by step", why: "it falls on the beat and delays the real chord note, so the dissonance is exposed and expressive (Italian <i>appoggiare</i>, to lean)" },
  { name: "anticipation", strong: false, desc: "a note of the next chord sounded early, before the chord arrives", why: "it gives away where the harmony is heading, so the arrival feels prepared" },
  { name: "changing note (échappée)", strong: false, desc: "leaves a chord note by step, then leaps the other way to the next chord note", why: "it slips out of the harmony for a moment, which is what the French <i>échappée</i>, 'escaped', describes" },
];
const kindOf = (name) => KINDS.find((k) => k.name === name);

const PROGRESSIONS = {
  major: [[1, 4], [1, 5], [4, 1], [5, 1], [1, 6], [2, 5], [4, 5], [6, 4], [6, 2]],
  minor: [[1, 4], [1, 5], [4, 1], [5, 1], [1, 6], [4, 5], [6, 4]],
};

// Where the marked note falls, as the rhythm of each bar: `lead` is a chord note
// before the shape, `from`, `mark` and `to` the shape, `tail` a chord note after it.
const LAST_HALVES = [["to:h"], ["to:q", "tail:q"]];
const RHYTHMS = {
  // The marked note ends bar 1 and is left for the next chord.
  before: [["from:q", "mark:q"], ["from:q.", "mark:8"], ["lead:q", "from:8", "mark:8"]].flatMap((bar) => LAST_HALVES.map((next) => [bar, next])),
  // The shape is over before the chord changes.
  within: [[["from:q", "mark:8", "to:8"], ["tail:h"]], [["from:q", "mark:8", "to:8"], ["tail:q", "end:q"]]],
  // The marked note starts bar 2 with the new chord.
  on: [["from:h"], ["lead:q", "from:q"]].flatMap((bar) => [["mark:q", "to:q"], ["mark:q.", "to:8"], ["mark:8", "to:8", "tail:q"]].map((next) => [bar, next])),
};

// Melody notes are degrees counted from the tonic, 0, up to a 10th above it.
const DEGREES = Array.from({ length: 10 }, (_, i) => i);
const inChord = (chord, degree) => [0, 2, 4].includes((((degree - chord + 1) % 7) + 7) % 7);
const leapsBack = (from, mark, to) => (mark - from) * (to - mark) < 0;

const FITS = {
  "unaccented passing note": (from, mark, to) => Math.abs(mark - from) === 1 && to - mark === mark - from,
  "diatonic auxiliary note": (from, mark, to) => Math.abs(mark - from) === 1 && to === from,
  suspension: (from, mark, to) => mark === from && to === mark - 1,
  appoggiatura: (from, mark, to) => [2, 3, 4].includes(Math.abs(mark - from)) && Math.abs(to - mark) === 1 && leapsBack(from, mark, to),
  anticipation: (from, mark, to) => Math.abs(mark - from) === 1 && to === mark,
  "changing note (échappée)": (from, mark, to) => Math.abs(mark - from) === 1 && Math.abs(to - mark) === 2 && leapsBack(from, mark, to),
};
FITS["accented passing note"] = FITS["unaccented passing note"];
FITS["chromatic auxiliary note"] = FITS["diatonic auxiliary note"];

// Every shape of a kind over each progression, in degrees. A minor key's 6th and 7th
// have two forms each, which would leave it unsaid whether one is in the key, so
// they are never the marked note.
function shapesOf(name, mode) {
  const places = kindOf(name).strong ? ["on"] : ["before", "within"];
  return PROGRESSIONS[mode].flatMap((chords) => places.flatMap((place) => {
    const [first, second] = chords;
    const under = place === "on" ? second : first;
    const after = place === "within" ? first : second;
    return DEGREES.flatMap((from) => DEGREES.flatMap((mark) => DEGREES.filter((to) => FITS[name](from, mark, to)
      && inChord(first, from) && !inChord(under, mark) && inChord(after, to)
      && (name === "anticipation" || !inChord(second, mark))
      && !(mode === "minor" && mark % 7 > 4)).map((to) => ({ chords, place, from, mark, to }))));
  }));
}
// A passing note may also fill a whole tone with the semitone between, altering the
// letter it leaves. Without these, a sign on the marked note would always mean an auxiliary.
function chromaticPassing(strong) {
  return PROGRESSIONS.major.flatMap((chords) => DEGREES.flatMap((from) => [from - 1, from + 1]
    .filter((to) => to >= 0 && inChord(chords[0], from) && inChord(chords[1], to))
    .map((to) => ({ chords, place: strong ? "on" : "before", from, mark: from, to, chromatic: true }))));
}
const CHROMATIC_PASSING = { "unaccented passing note": chromaticPassing(false), "accented passing note": chromaticPassing(true) };
const CHROMATIC_SHARE = 0.3;

const SHAPES = Object.fromEntries(["major", "minor"].map((mode) => [mode, Object.fromEntries(KINDS.map(({ name }) => [name, shapesOf(name, mode)]))]));

const altered = (n, by) => ({ ...n, accidental: n.accidental + by });
const midi = M.spelledToMidi;
const singable = (a, b) => !/augmented|diminished/.test(M.interval(...M.byPitch([a, b])).quality);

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
  const { chords: [first, second], place } = shape;
  const pitch = (degree, chord) => altered(M.stepInKey(tonic, degree, sig), mode === "minor" && chord === 5 && degree % 7 === 6 ? 1 : 0);
  const [under, after] = [place === "on" ? second : first, place === "within" ? first : second];
  const notes = { from: pitch(shape.from, first), mark: pitch(shape.mark, under), to: pitch(shape.to, after) };
  if (name === "chromatic auxiliary note") notes.mark = chromaticAuxiliary(notes.from, notes.mark, shape.mark, mode);
  if (shape.chromatic) {
    const gap = midi(notes.to) - midi(notes.from);
    notes.mark = Math.abs(gap) === 2 ? altered(notes.from, Math.sign(gap)) : null;
  }
  if (!notes.mark) return null;
  // The chord's notes at any of `steps` from one of the shape's notes, sung from it.
  const near = (role, chord, steps) => steps.map((step) => shape[role] + step).filter((degree) => degree >= 0 && inChord(chord, degree))
    .map((degree) => pitch(degree, chord)).filter((n) => singable(n, notes[role]));
  const one = (list) => (list.length ? pick(rng, list) : null);
  const [bar, next] = pick(rng, RHYTHMS[place]);
  notes.lead = one(near("from", first, [-4, -3, -2, 2, 3, 4]));
  const tails = near("to", second, place === "within" ? [-2, -1, 0, 1, 2] : [-4, -3, -2, 2, 3, 4]);
  notes.tail = one(tails);
  notes.end = one(tails.filter((n) => n !== notes.tail)) || notes.tail;
  const bars = [bar, next].map((tokens) => tokens.map((token) => {
    const [, role, duration, dot] = /^(\w+):([hq8])(\.?)$/.exec(token);
    return notes[role] && { ...notes[role], role, duration, dots: dot ? 1 : 0 };
  }));
  const line = bars.flat();
  if (line.some((n) => !n)) return null;
  if (!shape.chromatic && !(singable(notes.from, notes.mark) && singable(notes.mark, notes.to))) return null;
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

// Every way to set a chord's root and the notes the melody leaves out below it.
function settings(triad, bar) {
  const sung = new Set(bar.map((n) => n.letter));
  const ceiling = Math.min(HIGHEST, ...bar.map((n) => midi(n) - 1));
  const at = (n) => [2, 3, 4].map((octave) => ({ ...n, octave })).filter((p) => midi(p) >= LOWEST && midi(p) <= ceiling);
  return triad.slice(1).filter((n) => !sung.has(n.letter)).reduce((sets, n) => sets.flatMap((set) => at(n)
    .filter((p) => midi(p) > midi(set[0]) && midi(p) - midi(set[0]) <= HAND_SPAN).map((p) => [...set, p])), at(triad[0]).map((root) => [root]))
    .map(M.byPitch);
}

// The left hand's two chords: those that move least, with no consecutive 5ths or
// octaves among themselves or with the melody. Null if there are none.
function accompany(triads, bars) {
  const chordNote = (list, triad) => list.find((n) => triad.some((t) => t.letter === n.letter && t.accidental === n.accidental));
  const [last, goal] = [chordNote(bars[0].slice().reverse(), triads[0]), chordNote(bars[1], triads[1])];
  /** @type {{ move: number, chords: object[][] } | null} */
  let best = null;
  settings(triads[0], bars[0]).forEach((a) => settings(triads[1], bars[1]).forEach((b) => {
    const clash = [[bars[0].at(-1), bars[1][0]], [last, goal]].some(([x, y]) => M.consecutives([...a, x], [...b, y]).length);
    if (clash) return;
    const move = Math.abs(midi(a[0]) - midi(b[0])) + Math.abs(midi(a.at(-1)) - midi(b.at(-1)));
    if (!best || move < best.move) best = { move, chords: [a, b] };
  }));
  return /** @type {any} */ (best)?.chords;
}

function drawFragment(rng, name) {
  const { key, mode, label } = pickScopeKey(rng, 6);
  const sig = M.keySignature(key, mode);
  const chromatic = mode === "major" && CHROMATIC_PASSING[name];
  const shape = pick(rng, chromatic && rng.bool(CHROMATIC_SHARE) ? chromatic : SHAPES[mode][name]);
  const bars = melodyOf(rng, name, { tonic: M.parseSpelled(key, 4), mode, sig }, shape);
  if (!bars) return drawFragment(rng, name);
  const triads = shape.chords.map((degree) => M.triad(key, mode, degree));
  const chords = accompany(triads, bars);
  if (!chords) return drawFragment(rng, name);
  const melody = bars.flat();
  const quavers = melody.flatMap((n, i) => (n.duration === "8" && !n.dots ? [i] : []));
  const beams = quavers.slice(1).flatMap((i, k) => (quavers[k] === i - 1 && i !== bars[0].length ? [[i - 1, i]] : []));
  const stave = { keySignature: sig, timeSignature: "2/4" };
  const spec = { brace: true, staves: [
    { clef: "treble", ...stave, barlines: [bars[0].length - 1], beams, notes: melody.map(({ role, ...n }) => n) },
    { clef: "bass", ...stave, barlines: [0], notes: chords.map((chord) => chord.map((n) => ({ ...n, duration: "h" }))) },
  ] };
  const under = shape.place === "on" ? 1 : 0;
  return { label, spec, marked: melody.find((n) => n.mark), triad: triads[under], numeral: M.romanNumeral(key, mode, shape.chords[under]) };
}

function decorationQuestion(rng) {
  const { name, strong, desc, why } = pick(rng, KINDS);
  const { label, spec, marked, triad, numeral } = drawFragment(rng, name);
  const names = (kinds) => kinds.map((k) => k.name);
  const ask = `the note marked <b>*</b> is not part of the chord beneath it. What kind of melodic decoration is it?`;
  return withNotes({
    prompt: `In <b>${label}</b>, ${ask}` + staffBlock(spec),
    a11yText: a11y(`In ${label}, ${ask.replace("<b>*</b>", "with an asterisk")}`, spec),
    // Those on the same beat come first, so that where the note falls does not settle it.
    choices: tieredChoices(rng, name, [names(KINDS.filter((k) => k.strong === strong)), names(KINDS)]),
    answer: name,
    explanation: `The marked ${M.spelledName(marked)} sits over chord <b>${numeral}</b> (${noteList(triad)}), so it is ${aOrAn(name)} <b>${name}</b>: ${desc}. ${cap(why)}.`,
    audio: () => audio.events(staffSound.soundOf(spec)),
  }, (c) => { const { desc: means } = kindOf(c); return `${cap(aOrAn(c))} <b>${c}</b> ${/^an? /.test(means) ? "is " : ""}${means}.`; });
}

const api = { decorationQuestion, KINDS };

export default api;
