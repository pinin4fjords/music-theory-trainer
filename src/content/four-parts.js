// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* content/four-parts.js - chords set in four parts on two staves.
 *
 * Default export: the module's API object.
 *   chordOf(key, mode, degree, inversion?, seventh?) -> a chord to set: its `roman`
 *        numeral, `degree` and `inversion`, its `root`, its `notes` from the bass up, and in `tends` the notes that have to
 *        move by step, as [note, 1 or -1]: a leading note, a 7th, and the 6th and 4th
 *        of chord Ic. They do where the next chord has the note they lead to.
 *        `leading`, which a chord may do without, is the key's leading note
 *   setOnStaves(rng, { key, mode }, chords, lengths, extra) -> a StaffSpec of the chords
 *        one after another in 4/4, in four parts, two on each stave. `lengths` are their
 *        note values, and `extra` goes on both staves
 *   onTwoStaves({ key, mode }, set, lengths, extra) -> the same StaffSpec from chords
 *        already set, as setChords gives them
 *   placeIn(part, column) -> where onTwoStaves prints a part's note, counted from the bass, as a place (rings.js)
 *   inPart(note, part) -> the octaves of a note that part, counted from the bass, is given
 *   setChords(rng, chords, { style, bass, opening }) -> the same chords, each as its four notes from the bass up,
 *        for "voices" unless `style` is "keyboard" (voice-leading.js STYLES),
 *        and over the notes of `bass` if they are given. `opening` is the first chords already set, to go on from.
 *        No two parts move in 5ths or octaves or overlap, none of the upper three leaps
 *        far or by an augmented or diminished interval, and no note that has to move by
 *        step is doubled
 */
import M from "../music.js";
import VL from "../voice-leading.js";
import helpers from "./helpers.js";
import chordsInKey from "./chords-in-key.js";
import ringing from "./rings.js";

const { melodic } = helpers;
const { steps, overlaps, isExposed, mustStep } = VL;
const midi = M.spelledToMidi;
const { sameName } = M;

function chordOf(key, mode, degree, inversion = 0, seventh = false) {
  const stacked = (seventh ? M.seventh : M.triad)(key, mode, degree);
  const [root, third, , top] = stacked;
  const roman = `${M.romanNumeral(key, mode, degree)}${seventh ? "7" : ""}${chordsInKey.POSITION_LETTER[inversion]}`;
  /** @type {[any, number][]} */
  const tends = degree === 5 ? [[third, 1]] : degree === 7 ? [[root, 1]] : degree === 1 && inversion === 2 ? [[third, -1], [root, -1]] : [];
  if (top) tends.push([top, -1]);
  return { roman, degree, inversion, notes: M.invert(stacked, inversion), root, tends, leading: M.keyScale(key, mode)[6] };
}

// The compass of each part from the bass up, and how far apart neighbours may be.
// The alto is kept a tone below its highest, where it would crowd the soprano.
const ALTO = 2;
const compassOf = (parts) => parts.map(({ low, high }) => [midi(low), midi(high)]);
const belowTop = ([low, high]) => [low, high - 2];
// `span` is the most between the lowest and highest of the upper three parts.
const LIMITS = {
  voices: { compass: compassOf(VL.PARTS).map((ends, i) => (i === ALTO ? belowTop(ends) : ends)), gaps: [19, 12, 12], span: 24 },
  keyboard: { compass: compassOf(VL.STYLES.keyboard.parts), gaps: [26, 12, 12], span: 12 },
};
// The furthest a part may move, in semitones: an octave in the bass, a 4th above it.
const FURTHEST = [12, 5, 5, 5];
// What a setting costs, in semitones of movement, for doubling a note other than the
// root, for leaving out the 5th, and for a note and its altered form in different parts.
const DOUBLING = 2;
const NO_FIFTH = 6;
const FALSE_RELATION = 8;
// For all four parts moving the same way.
const ALL_ONE_WAY = 6;

const inPart = (note, part, { compass } = LIMITS.voices) => [2, 3, 4, 5].map((octave) => ({ ...note, octave }))
  .filter((n) => midi(n) >= compass[part][0] && midi(n) <= compass[part][1]);

const orders = (list) => (list.length < 2 ? [list] : list.flatMap((x, i) => orders(list.filter((_, j) => j !== i)).map((rest) => [x, ...rest])));

// The three upper notes a chord may have, with what each choice costs. A complete V7
// can leave the chord it resolves to without its 5th, so a root position triad may be
// `bare` there.
function uppers({ notes, root, tends, leading }) {
  const above = notes.slice(1);
  if (above.length === 3) return [{ upper: above, cost: 0 }];
  const free = notes.filter((n) => !(leading && sameName(leading, n)) && !tends.some(([t]) => sameName(t, n)));
  const full = free.map((n) => ({ upper: [...above, n], cost: sameName(n, root) ? 0 : DOUBLING }));
  return sameName(notes[0], root) ? [...full, { upper: [root, root, above[0]], cost: NO_FIFTH, bare: true }] : full;
}

function settings(chord, limits, low) {
  const basses = (low ? [low] : inPart(chord.notes[0], 0, limits)).map((bass) => [bass]);
  const addPart = (sets, note, i) => sets.flatMap((set) => inPart(note, i + 1, limits)
    .filter((n) => midi(n) > midi(set[i]) && midi(n) - midi(set[i]) <= limits.gaps[i]).map((n) => [...set, n]));
  return uppers(chord).flatMap(({ upper, ...rest }) => orders(upper).flatMap((order) => order.reduce(addPart, basses))
    .filter((set) => midi(set[3]) - midi(set[1]) <= limits.span).map((set) => ({ set, ...rest })));
}

function follows(from, to, chord, next) {
  return from.every((n, i) => {
    if (Math.abs(midi(to[i]) - midi(n)) > FURTHEST[i]) return false;
    // The bass is free to leap, but not by a 7th.
    if (i === 0) return Math.abs(steps(n, to[i])) !== 6;
    if (n.letter !== to[i].letter && !melodic(n, to[i])) return false;
    const step = mustStep(chord, n, next);
    return !step || steps(n, to[i]) === step;
  }) && !overlaps(from, to).length && !isExposed(from, to) && !M.consecutives(from, to).length;
}

const movement = (from, to) => from.reduce((sum, n, i) => sum + Math.abs(midi(to[i]) - midi(n)) * (i ? 1 : 0.5), 0);
const falseRelations = (from, to) => from.filter((n, i) => to[i].letter !== n.letter
  && to.some((m) => m.letter === n.letter && m.accidental !== n.accidental)).length;

const oneWay = (from, to) => new Set(from.map((n, i) => Math.sign(midi(to[i]) - midi(n)))).size === 1 && midi(to[0]) !== midi(from[0]);

// How many of the smoothest settings to try before giving up on the chord before.
const TRIES = 4;
const VARIETY = 3;
function setChords(rng, chords, { style = "voices", bass = [], opening = [] } = {}) {
  const options = chords.map((chord, i) => (opening[i] ? [{ set: opening[i], cost: 0 }] : settings(chord, LIMITS[style], bass[i])));
  const extend = (set, i) => {
    if (i === chords.length) return [];
    const ranked = options[i].filter((o) => (!o.bare || chords[i - 1].notes.length === 4) && follows(set, o.set, chords[i - 1], chords[i]))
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

const placeIn = (part, column) => ringing.on(column, { stave: part < 2 ? 1 : 0, head: part % 2 });

const setOnStaves = (rng, home, chords, lengths, extra) => onTwoStaves(home, setChords(rng, chords), lengths, extra);

const api = { chordOf, setChords, onTwoStaves, setOnStaves, placeIn, inPart };

export default api;
