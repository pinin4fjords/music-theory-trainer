/* content/four-parts.js - chords set in four parts on two staves.
 *
 * Default export: the module's API object.
 *   chordOf(key, mode, degree, inversion?, seventh?) -> a chord to set: its `roman`
 *        numeral, its `notes` from the bass up, and in `tends` the notes that have to
 *        move by step, as [note, 1 or -1]: a leading note, a 7th, and the 6th and 4th
 *        of chord Ic. They do where the next chord has the note they lead to
 *   setChords(rng, chords) -> the chords one after another, each as its four notes from
 *        the bass up. No two parts move in 5ths or octaves, none of the upper three
 *        leaps far or by an augmented or diminished interval, and no note that has to
 *        move by step is doubled
 *   grandStaff(chords, sig, shared) -> a StaffSpec of them: the upper two notes on the
 *        treble stave and the lower two on the bass. Each chord is
 *        { notes, duration, dots? }, and `shared` goes on both staves
 */
import M from "../music.js";
import helpers from "./helpers.js";

const { melodic } = helpers;
const midi = M.spelledToMidi;
const sameName = (a, b) => M.spelledName(a) === M.spelledName(b);

function chordOf(key, mode, degree, inversion = 0, seventh = false) {
  const notes = (seventh ? M.seventh : M.triad)(key, mode, degree, inversion);
  const [root, third, , top] = (seventh ? M.seventh : M.triad)(key, mode, degree);
  const roman = `${M.romanNumeral(key, mode, degree)}${seventh ? "7" : ""}${["", "b", "c", "d"][inversion]}`;
  /** @type {[any, number][]} */
  const tends = degree === 5 ? [[third, 1]] : degree === 1 && inversion === 2 ? [[third, -1], [root, -1]] : [];
  if (top) tends.push([top, -1]);
  return { roman, notes, root, tends };
}

// The compass of each part from the bass up, and how far apart neighbours may be.
const COMPASS = [["E", 2, "D", 4], ["C", 3, "G", 4], ["G", 3, "C", 5], ["C", 4, "G", 5]]
  .map(([low, from, high, to]) => [midi(M.spelled(low, 0, from)), midi(M.spelled(high, 0, to))]);
const WIDEST_GAP = [19, 12, 12];
// The furthest a part may move, in semitones: an octave in the bass, a 4th above it.
const FURTHEST = [12, 5, 5, 5];
// What a setting costs, in semitones of movement, for doubling a note other than the
// root, for leaving out the 5th, and for a note and its altered form in different parts.
const DOUBLING = 2;
const NO_FIFTH = 6;
const FALSE_RELATION = 8;

const inPart = (note, part) => [2, 3, 4, 5].map((octave) => ({ ...note, octave }))
  .filter((n) => midi(n) >= COMPASS[part][0] && midi(n) <= COMPASS[part][1]);

const orders = (list) => (list.length < 2 ? [list] : list.flatMap((x, i) => orders(list.filter((_, j) => j !== i)).map((rest) => [x, ...rest])));

// The three upper notes a chord may have, with what each choice costs. A complete V7
// can leave the chord it resolves to without its 5th, so a root position triad may be.
function uppers({ notes, root, tends }) {
  const above = notes.slice(1);
  if (above.length === 3) return [{ upper: above, cost: 0 }];
  const free = notes.filter((n) => !tends.some(([t]) => sameName(t, n)));
  const full = free.map((n) => ({ upper: [...above, n], cost: sameName(n, root) ? 0 : DOUBLING }));
  return sameName(notes[0], root) ? [...full, { upper: [root, root, above[0]], cost: NO_FIFTH }] : full;
}

function settings(chord) {
  const basses = inPart(chord.notes[0], 0).map((bass) => [bass]);
  return uppers(chord).flatMap(({ upper, cost }) => orders(upper).flatMap((order) => order.reduce((sets, note, i) =>
    sets.flatMap((set) => inPart(note, i + 1)
      .filter((n) => midi(n) > midi(set[i]) && midi(n) - midi(set[i]) <= WIDEST_GAP[i]).map((n) => [...set, n])), basses))
    .map((set) => ({ set, cost })));
}

const steps = (a, b) => M.diatonic(b) - M.diatonic(a);
function follows(from, to, tends, next) {
  return from.every((n, i) => {
    if (Math.abs(midi(to[i]) - midi(n)) > FURTHEST[i]) return false;
    // The bass is free to leap.
    if (i === 0) return true;
    if (n.letter !== to[i].letter && !melodic(n, to[i])) return false;
    const step = (tends.find(([t]) => sameName(t, n)) || [])[1];
    const goal = step && next.notes.some((x) => x.letter === M.fromDiatonic(M.diatonic(n) + step).letter);
    return !goal || steps(n, to[i]) === step;
  }) && !M.consecutives(from, to).length;
}

const movement = (from, to) => from.reduce((sum, n, i) => sum + Math.abs(midi(to[i]) - midi(n)) * (i ? 1 : 0.5), 0);
const falseRelations = (from, to) => from.filter((n, i) => to[i].letter !== n.letter
  && to.some((m) => m.letter === n.letter && m.accidental !== n.accidental)).length;

// How many of the smoothest settings to try before giving up on the chord before.
const TRIES = 4;
const VARIETY = 3;
function setChords(rng, chords) {
  const options = chords.map(settings);
  const extend = (set, i) => {
    if (i === chords.length) return [];
    const ranked = options[i].filter((o) => follows(set, o.set, chords[i - 1].tends, chords[i]))
      .map((o) => ({ set: o.set, cost: o.cost + movement(set, o.set) + FALSE_RELATION * falseRelations(set, o.set) + VARIETY * rng.next() }))
      .sort((a, b) => a.cost - b.cost).slice(0, TRIES);
    for (const o of ranked) {
      const rest = extend(o.set, i + 1);
      if (rest) return [o.set, ...rest];
    }
    return null;
  };
  for (const { set } of rng.shuffle(options[0]).sort((a, b) => a.cost - b.cost)) {
    const rest = extend(set, 1);
    if (rest) return [set, ...rest];
  }
  throw new Error(`No setting for ${chords.map((c) => c.roman).join(" - ")}`);
}

function grandStaff(chords, sig, shared) {
  const stave = (clef, from) => ({ clef, keySignature: sig, ...shared,
    notes: chords.map(({ notes, duration, dots = 0 }) => notes.slice(from, from + 2).map((n) => ({ ...n, duration, dots }))) });
  return { brace: true, staves: [stave("treble", 2), stave("bass", 0)] };
}

const api = { chordOf, setChords, grandStaff };

export default api;
