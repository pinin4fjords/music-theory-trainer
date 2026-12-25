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
  const upper = [root, third, fifth].flatMap((a, i, all) => all.filter((_, j) => j !== i).map((b, j, rest) => [a, b, rest[1 - j]]));
  const doubled = [third, third, fifth];
  const orders = degree === 6 ? upper.concat([0, 1, 2].map((k) => doubled.map((_, i) => doubled[(i + k) % 3]))) : upper;
  return inPart(root, 0).flatMap((bass) => orders.flatMap((order) => order.reduce((sets, note, i) =>
    sets.flatMap((set) => inPart(note, i + 1)
      .filter((n) => midi(n) > midi(set[i]) && midi(n) - midi(set[i]) <= WIDEST_GAP[i]).map((n) => [...set, n])), [[bass]])));
}

function follows(from, to, leading, tonic) {
  return from.every((n, i) => Math.abs(midi(to[i]) - midi(n)) <= FURTHEST[i]
    && (!(leading && n.letter === leading.letter) || (to[i].letter === tonic.letter && midi(to[i]) - midi(n) === 1)))
    && !M.consecutives(from, to).length;
}

const distance = (from, to) => from.reduce((sum, n, i) => sum + Math.abs(midi(to[i]) - midi(n)), 0);

function setChords(rng, key, degrees) {
  const options = degrees.map((degree) => settings(key, degree));
  const [tonic, , , , , , leading] = M.scale(key, "major");
  return drawUntil(() => {
    const chords = [pick(rng, options[0])];
    for (let i = 1; i < degrees.length; i++) {
      const last = chords[i - 1];
      const rises = degrees[i - 1] === 5 && [1, 6].includes(degrees[i]);
      const next = options[i].filter((c) => follows(last, c, rises && leading, tonic));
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
