/* content/four-parts.js - chords set in four parts on two staves.
 *
 * Default export: the module's API object.
 *   chordOf(key, mode, degree, inversion?, seventh?) -> a chord to set: its `roman`
 *        numeral, `degree` and `inversion`, its `root`, its `notes` from the bass up, and in `tends` the notes that have to
 *        move by step, as [note, 1 or -1]: a leading note, a 7th, and the 6th and 4th
 *        of chord Ic. They do where the next chord has the note they lead to
 *   setOnStaves(rng, { key, mode }, chords, lengths, extra) -> a StaffSpec of the chords
 *        one after another in 4/4, in four parts, two on each stave. `lengths` are their
 *        note values, and `extra` goes on both staves
 *   onTwoStaves({ key, mode }, set, lengths, extra) -> the same StaffSpec from chords
 *        already set, as setChords gives them
 *   inVoices({ key, mode }, set, lengths, extra) -> the same with a voice to each part,
 *        stems up and down. A null in `set` leaves its part blank. `extra` may hold `texts`,
 *        printed above the chords, and `figures`, under them
 *   setChords(rng, chords) -> the same chords, each as its four notes from the bass up.
 *        No two parts move in 5ths or octaves or overlap, none of the upper three leaps
 *        far or by an augmented or diminished interval, and no note that has to move by
 *        step is doubled
 */
import M from "../music.js";
import VL from "../voice-leading.js";
import helpers from "./helpers.js";
import chordsInKey from "./chords-in-key.js";

const { melodic } = helpers;
const { steps, overlaps, isExposed } = VL;
const midi = M.spelledToMidi;
const sameName = (a, b) => M.spelledName(a) === M.spelledName(b);

function chordOf(key, mode, degree, inversion = 0, seventh = false) {
  const stacked = (seventh ? M.seventh : M.triad)(key, mode, degree);
  const [root, third, , top] = stacked;
  const roman = `${M.romanNumeral(key, mode, degree)}${seventh ? "7" : ""}${chordsInKey.POSITION_LETTER[inversion]}`;
  /** @type {[any, number][]} */
  const tends = degree === 5 ? [[third, 1]] : degree === 7 ? [[root, 1]] : degree === 1 && inversion === 2 ? [[third, -1], [root, -1]] : [];
  if (top) tends.push([top, -1]);
  return { roman, degree, inversion, notes: M.invert(stacked, inversion), root, tends };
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
// For all four parts moving the same way.
const ALL_ONE_WAY = 6;

const inPart = (note, part) => [2, 3, 4, 5].map((octave) => ({ ...note, octave }))
  .filter((n) => midi(n) >= COMPASS[part][0] && midi(n) <= COMPASS[part][1]);

const orders = (list) => (list.length < 2 ? [list] : list.flatMap((x, i) => orders(list.filter((_, j) => j !== i)).map((rest) => [x, ...rest])));

// The three upper notes a chord may have, with what each choice costs. A complete V7
// can leave the chord it resolves to without its 5th, so a root position triad may be
// `bare` there.
function uppers({ notes, root, tends }) {
  const above = notes.slice(1);
  if (above.length === 3) return [{ upper: above, cost: 0 }];
  const free = notes.filter((n) => !tends.some(([t]) => sameName(t, n)));
  const full = free.map((n) => ({ upper: [...above, n], cost: sameName(n, root) ? 0 : DOUBLING }));
  return sameName(notes[0], root) ? [...full, { upper: [root, root, above[0]], cost: NO_FIFTH, bare: true }] : full;
}

function settings(chord) {
  const basses = inPart(chord.notes[0], 0).map((bass) => [bass]);
  const addPart = (sets, note, i) => sets.flatMap((set) => inPart(note, i + 1)
    .filter((n) => midi(n) > midi(set[i]) && midi(n) - midi(set[i]) <= WIDEST_GAP[i]).map((n) => [...set, n]));
  return uppers(chord).flatMap(({ upper, ...rest }) => orders(upper).flatMap((order) => order.reduce(addPart, basses)).map((set) => ({ set, ...rest })));
}

function follows(from, to, tends, next) {
  return from.every((n, i) => {
    if (Math.abs(midi(to[i]) - midi(n)) > FURTHEST[i]) return false;
    // The bass is free to leap, but not by a 7th.
    if (i === 0) return Math.abs(steps(n, to[i])) !== 6;
    if (n.letter !== to[i].letter && !melodic(n, to[i])) return false;
    const step = (tends.find(([t]) => sameName(t, n)) || [])[1];
    const goal = step && next.notes.some((x) => x.letter === M.fromDiatonic(M.diatonic(n) + step).letter);
    return !goal || steps(n, to[i]) === step;
  }) && !overlaps(from, to).length && !isExposed(from, to) && !M.consecutives(from, to).length;
}

const movement = (from, to) => from.reduce((sum, n, i) => sum + Math.abs(midi(to[i]) - midi(n)) * (i ? 1 : 0.5), 0);
const falseRelations = (from, to) => from.filter((n, i) => to[i].letter !== n.letter
  && to.some((m) => m.letter === n.letter && m.accidental !== n.accidental)).length;

const oneWay = (from, to) => new Set(from.map((n, i) => Math.sign(midi(to[i]) - midi(n)))).size === 1 && midi(to[0]) !== midi(from[0]);

// How many of the smoothest settings to try before giving up on the chord before.
const TRIES = 4;
const VARIETY = 3;
function setChords(rng, chords) {
  const options = chords.map(settings);
  const extend = (set, i) => {
    if (i === chords.length) return [];
    const ranked = options[i].filter((o) => (!o.bare || chords[i - 1].notes.length === 4) && follows(set, o.set, chords[i - 1].tends, chords[i]))
      .map((o) => ({ set: o.set, cost: o.cost + movement(set, o.set) + FALSE_RELATION * falseRelations(set, o.set) + (oneWay(set, o.set) ? ALL_ONE_WAY : 0) + VARIETY * rng.next() }))
      .sort((a, b) => a.cost - b.cost).slice(0, TRIES);
    for (const o of ranked) {
      const rest = extend(o.set, i + 1);
      if (rest) return [o.set, ...rest];
    }
    return null;
  };
  for (const { set } of rng.shuffle(options[0].filter((o) => !o.bare)).sort((a, b) => a.cost - b.cost)) {
    const rest = extend(set, 1);
    if (rest) return [set, ...rest];
  }
  throw new Error(`No setting for ${chords.map((c) => c.roman).join(" - ")}`);
}

function onTwoStaves({ key, mode }, set, lengths, extra) {
  const stave = (clef, from) => ({ clef, keySignature: M.keySignature(key, mode), timeSignature: "4/4", accidentals: "bar", ...extra,
    notes: set.map((notes, i) => notes.slice(from, from + 2).map((n) => ({ ...n, duration: lengths[i] }))) });
  return { brace: true, staves: [stave("treble", 2), stave("bass", 0)] };
}

function inVoices({ key, mode }, set, lengths, { texts = [], figures = undefined, ...extra } = {}) {
  const part = (p, printed = []) => set.map((notes, i) => ({ ...(notes[p] || { gap: "blank" }), duration: lengths[i], ...(printed[i] && { text: printed[i] }) }));
  const stave = (clef, voices, more) => ({ clef, keySignature: M.keySignature(key, mode), ...extra, ...more, voices });
  return { brace: true, staves: [stave("treble", [part(3, texts), part(2)]), stave("bass", [part(1), part(0)], figures && { figures })] };
}

const setOnStaves = (rng, home, chords, lengths, extra) => onTwoStaves(home, setChords(rng, chords), lengths, extra);

const api = { chordOf, setChords, onTwoStaves, inVoices, setOnStaves };

export default api;
