/* harmony-reading.js - which chords explain music whose harmony the learner chose.
 *
 * read(spec, notes, metre, faultsIn) returns the chords of a score-check.js spec, in order, changed only
 * where others explain what is written better. `notes` is all the music, each { notes, from, to }, and
 * `faultsIn(chords, near?)` finds what a reading leaves unexplained of the learner's notes (`mine`, a list),
 * and counts the `given` notes it treats worse than as notes of the chord, everywhere or only `near` a stretch of it, { from, to }.
 *
 * The given notes set the harmony, so no reading may leave more of them outside it. A chord of the `menu` has to have
 * `need` of its notes heard, or all three of a triad's where it comes and goes faster than the spec's chords,
 * and one that `falls` has to lead to a chord with the note a step below that. Almost any two notes belong to
 * some 7th or chromatic chord, so without this nothing would ever be wrong. The music always closes on the
 * last of the spec's chords.
 *
 * Default export: the module's API object.
 */
import M from "./music.js";

const MOST_TRIED = 8; // chords, for one stretch of music
const MOST_PASSES = 4;
const WHOLE_TRIAD = 3;
const isSame = (a, b) => a && a.notes === b.notes;
const overlaps = (from, to) => (x) => x.from < to && x.to > from;

// One chord to a beat, so that the harmony may change on any of them.
const byBeat = (chords, beat) => chords.flatMap((c) => Array.from({ length: Math.ceil((c.to - c.from) / beat) }, (_, i) => ({ ...c, from: c.from + i * beat, to: Math.min(c.to, c.from + (i + 1) * beat) })));
const joined = (beats) => beats.reduce((list, c) => {
  const last = list[list.length - 1];
  return isSame(last, c) ? [...list.slice(0, -1), { ...last, to: c.to }] : [...list, c];
}, /** @type {any[]} */ ([]));

const isResolved = ({ falls }, next) => !falls || !next || next.notes.some((n) => n.letter === M.fromDiatonic(M.diatonic(falls) - 1).letter);
const areResolved = (chords) => chords.every((c, i) => isResolved(c, chords[i + 1]));

// The chords worth trying from one time to another, those that leave the least out first.
function candidates(menu, notes, { from, to }, isFast) {
  const heard = notes.filter(overlaps(from, to)).flatMap((n) => n.notes.map((note) => ({ note, ticks: Math.min(to, n.to) - Math.max(from, n.from) })));
  const has = (chord, note) => chord.notes.some((c) => M.soundsAs(c, note));
  return menu.filter((chord) => chord.notes.filter((c) => heard.some(({ note }) => M.soundsAs(c, note))).length >= Math.max(chord.need, isFast ? WHOLE_TRIAD : 0))
    .map((chord) => ({ chord, outside: heard.reduce((sum, { note, ticks }) => sum + (has(chord, note) ? 0 : ticks), 0) }))
    .sort((a, b) => a.outside - b.outside).slice(0, MOST_TRIED).map(({ chord }) => chord);
}

function read({ chords, menu }, notes, { bar, beat }, faultsIn) {
  if (!menu) return chords;
  if (!faultsIn(chords).mine.length) return chords;
  let beats = byBeat(chords, beat);
  const starts = new Set(chords.flatMap(({ from, to }) => [from, to]));
  const known = new Map();
  const choicesFor = (from, to) => {
    const id = `${from}-${to}`;
    if (!known.has(id)) known.set(id, candidates(menu, notes, { from, to }, !(starts.has(from) && starts.has(to))));
    return known.get(id);
  };
  // The best change to one stretch that starts at each beat in turn, over again until nothing is gained.
  for (let k = 0; k < MOST_PASSES; k += 1) {
    let isBetter = false;
    // The last beat keeps its chord, which is the close.
    for (let i = 0; i < beats.length - 1; i += 1) {
      /** @type {any} */
      let best = null;
      for (let j = i; j < beats.length - 1 && beats[j].to - beats[i].from <= bar; j += 1) {
        const near = { from: beats[i].from - bar, to: beats[j].to + bar };
        const before = faultsIn(joined(beats), near);
        const isHere = overlaps(beats[i].from, beats[j].to);
        if (!before.mine.some(({ note, next }) => isHere(note) || (!!next && isHere(next)))) continue;
        choicesFor(beats[i].from, beats[j].to).forEach((chord) => {
          const tried = beats.map((b, n) => (n >= i && n <= j ? { ...b, notes: chord.notes, label: chord.label, falls: chord.falls } : b));
          const reading = joined(tried);
          if (!areResolved(reading)) return;
          const found = faultsIn(reading, near);
          const gain = before.mine.length - found.mine.length;
          if (gain > 0 && (!best || gain > best.gain) && found.given <= before.given) best = { gain, tried };
        });
      }
      if (best) { beats = best.tried; isBetter = true; }
    }
    if (!isBetter) break;
  }
  return joined(beats);
}

const api = { read };

export default api;
