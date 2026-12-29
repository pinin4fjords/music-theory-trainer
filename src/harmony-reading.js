// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* harmony-reading.js - which chords explain music whose harmony the learner chose.
 *
 * read(spec, notes, metre, judge) returns the chords of a score-check.js spec, or others that explain what is
 * written better. `notes` is all the music, each { note, from, to, isGiven, leads }, with `leads` true of one that
 * goes on by step, and so may be decoration. `judge(chords)` marks a whole reading: { faults, given, isWanted },
 * its unexplained notes, how many given ones it leaves outside the harmony, and whether it does what else was asked.
 *
 * The best way through the beats is found by an estimate, and judge() picks from the best few. The given
 * notes set the harmony, so no reading may leave more of them outside it. A chord of the `menu` has to
 * have `need` of its notes heard, or all three of a triad's where it does not keep to the places the spec's
 * chords change (but not the dominant of a cadence at the close), and one with a note that `tends` somewhere has to lead there. Almost any two notes belong to
 * some 7th or chromatic chord, so without this nothing would ever be wrong. The music always closes on the last of
 * the spec's chords.
 *
 * Default export: the module's API object.
 *   read(spec, notes, metre, judge)
 *   during({ from, to })   whether something sounds in that time
 */
import M from "./music.js";
import VL from "./voice-leading.js";

const during = ({ from, to }) => (x) => x.from < to && x.to > from;

const WAYS = 16; // kept at each beat
const JUDGED = 48; // at most, of the whole readings
const WHOLE_TRIAD = 3;
// What a reading costs: a note nothing could explain, one that may be decoration, and a chord other than the spec's.
const OUTSIDE = 1;
const DECORATION = 0.15;
const CHANGED = 0.05;

const pitchClass = (n) => M.spelledToMidi(n) % 12;
const isResolved = (chord, next) => !chord || !chord.tends || chord.notes === next.notes || !!VL.mustStep(chord, chord.tends[0][0], next);
const joined = (parts) => parts.reduce((list, c) => {
  const last = list[list.length - 1];
  return last && last.notes === c.notes ? [...list.slice(0, -1), { ...last, to: c.to }] : [...list, c];
}, /** @type {any[]} */ ([]));

// The cheapest `most` ways, leaving out those that come to the same chords by other stretches.
function distinct(ways, most) {
  const seen = new Set();
  return ways.sort((a, b) => a.cost - b.cost).filter(({ parts }) => {
    if (seen.size >= most) return false;
    const key = parts.map(({ classes, from }) => `${from}:${classes}`).join();
    return !seen.has(key) && !!seen.add(key);
  });
}

// Every chord that one stretch may have, with what it costs.
function choices({ chords, menu, isCadential }, notes, stretch, beat) {
  const heard = notes.filter(during(stretch));
  const classes = new Set(heard.map(({ pitch }) => pitch));
  const isFast = ![stretch.from, stretch.to].every((t) => chords.some(({ from, to }) => t === from || t === to));
  const costOf = ({ classes: own }, music = heard) => music.reduce((sum, { pitch, isGiven, leads, from }) =>
    sum + (own.includes(pitch) ? 0 : leads && !(isGiven && from % beat === 0) ? DECORATION : OUTSIDE), 0);
  const ownChord = chords.find(({ from, to }) => from <= stretch.from && to >= stretch.to);
  return [
    // The given notes were written over the spec's chords.
    ...(ownChord ? [{ chord: ownChord, cost: costOf(ownChord, heard.filter(({ isGiven }) => !isGiven)) }] : []),
    ...menu.filter((c) => c.classes.filter((p) => classes.has(p)).length >= Math.max(c.need, isFast && !isCadential(c, stretch) ? WHOLE_TRIAD : 0))
      .map((chord) => ({ chord, cost: costOf(chord) + CHANGED })),
  ].sort((a, b) => a.cost - b.cost).slice(0, WAYS);
}

function read(spec, notes, { bar, beat }, judge) {
  if (!spec.menu) return spec.chords;
  const first = judge(spec.chords);
  if (!first.faults && first.isWanted) return spec.chords;
  const withClasses = (list) => list.map((c) => ({ ...c, classes: c.notes.map(pitchClass) }));
  const known = { chords: withClasses(spec.chords), menu: withClasses(spec.menu),
    isCadential: ({ notes: [root, third] }, { from }) => !!spec.cadence && from >= (spec.bars - 2) * bar
      && [root, third].every((n, i) => M.sameName(n, spec.cadence.notes[i])) };
  const sounding = notes.map((n) => ({ ...n, pitch: pitchClass(n.note) }));
  const end = spec.chords[spec.chords.length - 1];
  const count = Math.round(end.to / beat);
  // The best ways to each beat, as { parts, cost }. The last beat has the chord to close on.
  /** @type {any[][]} */
  const ways = Array.from({ length: count + 1 }, () => []);
  ways[0] = [{ parts: [], cost: 0 }];
  for (let i = 0; i < count; i += 1) {
    const here = distinct(ways[i], WAYS);
    for (let j = i + 1; j <= count && (j - i) * beat <= bar; j += 1) {
      const stretch = { from: i * beat, to: j * beat };
      const all = choices(known, sounding, stretch, beat).filter(({ chord }) => j < count || chord.notes === end.notes);
      here.forEach(({ parts, cost }) => all.forEach(({ chord, cost: more }) => {
        if (isResolved(parts[parts.length - 1], chord)) ways[j].push({ parts: joined([...parts, { ...chord, ...stretch }]), cost: cost + more });
      }));
    }
  }
  const rank = ({ faults, isWanted }) => 2 * faults + (isWanted ? 0 : 1);
  let best = { chords: spec.chords, ...first };
  for (const { parts } of distinct(ways[count], JUDGED)) {
    const one = { chords: parts, ...judge(parts) };
    if (one.given <= first.given && rank(one) < rank(best)) best = one;
    if (!rank(best)) break;
  }
  return best.chords;
}

const api = { read, during };

export default api;
