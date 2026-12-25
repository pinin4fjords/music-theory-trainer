/* content/four-parts.js - chords set in four parts on two staves.
 *
 * Default export: the module's API object.
 *   setChords(rng, key, degrees) -> the root position triads on `degrees` of the
 *        major key `key`, one after another, each as its four notes from the
 *        bass up. No two parts move in 5ths or octaves, no part leaps far, and a
 *        leading note rises to the key note when V goes to I or vi.
 *   grandStaff(chords, sig, shared) -> a StaffSpec of them: the upper two notes
 *        on the treble stave and the lower two on the bass. Each chord is
 *        { notes, duration, dots? }, and `shared` goes on both staves
 */
import M from "../music.js";
import helpers from "./helpers.js";

const { pick, drawUntil } = helpers;
const midi = M.spelledToMidi;

// The compass of each part from the bass up, and how far apart neighbours may be.
const COMPASS = [["F", 2, "C", 4], ["C", 3, "F", 4], ["G", 3, "B", 4], ["D", 4, "F", 5]]
  .map(([low, from, high, to]) => [midi(M.spelled(low, 0, from)), midi(M.spelled(high, 0, to))]);
const WIDEST_GAP = [19, 12, 12];
// The furthest a part may move, in semitones: an octave in the bass, a 4th above it.
const FURTHEST = [12, 5, 5, 5];
// How much further than the smoothest setting one may move in all.
const SLACK = 4;

const inPart = (note, part) => [2, 3, 4, 5].map((octave) => ({ ...note, octave }))
  .filter((n) => midi(n) >= COMPASS[part][0] && midi(n) <= COMPASS[part][1]);

// Every setting of a root position triad. The root is doubled, or in vi the 3rd,
// which lets V move to it without consecutive 5ths.
function settings(key, degree) {
  const [root, third, fifth] = M.triad(key, "major", degree);
  const orders = [[root, third, fifth], [root, fifth, third], [third, root, fifth], [third, fifth, root], [fifth, root, third], [fifth, third, root]];
  if (degree === 6) orders.push([third, third, fifth], [third, fifth, third], [fifth, third, third]);
  return inPart(root, 0).flatMap((bass) => orders.flatMap((order) => order.reduce((sets, note, i) =>
    sets.flatMap((set) => inPart(note, i + 1)
      .filter((n) => midi(n) > midi(set[i]) && midi(n) - midi(set[i]) <= WIDEST_GAP[i]).map((n) => [...set, n])), [[bass]])));
}

const STEP = 2;
const BASS_7THS = [10, 11];
// Whether the outer parts reach a 5th or octave in the same direction with a leap on top.
function isExposed(from, to) {
  const [low, high] = [0, 3].map((i) => midi(to[i]) - midi(from[i]));
  return low * high > 0 && Math.abs(high) > STEP && [0, 7].includes((midi(to[3]) - midi(to[0])) % 12);
}
// Whether a part moves past where its neighbour has just been.
const overlaps = (from, to) => from.some((_, i) => i && (midi(to[i]) < midi(from[i - 1]) || midi(to[i - 1]) > midi(from[i])));

// Whether one chord can lead to the next. `leading` is the leading note, if it has to rise.
function follows(from, to, leading) {
  const moves = from.map((n, i) => midi(to[i]) - midi(n));
  return moves.every((move, i) => Math.abs(move) <= FURTHEST[i] && (!leading || from[i].letter !== leading.letter || move === 1))
    && !BASS_7THS.includes(Math.abs(moves[0])) && !overlaps(from, to) && !isExposed(from, to) && !M.consecutives(from, to).length;
}

const distance = (from, to) => from.reduce((sum, n, i) => sum + Math.abs(midi(to[i]) - midi(n)), 0);

function setChords(rng, key, degrees) {
  const options = degrees.map((degree) => settings(key, degree));
  const leading = M.scale(key, "major")[6];
  return drawUntil(() => {
    const chords = [pick(rng, options[0])];
    for (let i = 1; i < degrees.length; i++) {
      const last = chords[i - 1];
      const rises = degrees[i - 1] === 5 && [1, 6].includes(degrees[i]);
      const next = options[i].filter((c) => follows(last, c, rises && leading));
      const least = Math.min(...next.map((c) => distance(last, c)));
      if (!next.length) return null;
      chords.push(pick(rng, next.filter((c) => distance(last, c) <= least + SLACK)));
    }
    return chords;
  }, Boolean);
}

function grandStaff(chords, sig, shared) {
  const stave = (clef, from) => ({ clef, keySignature: sig, ...shared,
    notes: chords.map(({ notes, duration, dots = 0 }) => notes.slice(from, from + 2).map((n) => ({ ...n, duration, dots }))) });
  return { brace: true, staves: [stave("treble", 2), stave("bass", 0)] };
}

const api = { setChords, grandStaff };

export default api;
