// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* voice-leading.js - what is wrong with chords written in four parts.
 *
 * diagnose(chords, { profile }) reads a list of chords, each { notes, chord }:
 * `notes` has one spelled note a part from the bass up, or null where nothing is
 * written, and `chord`, optional, is the harmony it should spell, as
 * content/four-parts.js chordOf() gives it: { notes, root, tends, leading }. It returns
 * diagnostics in the order of the music, each
 *   { rule, level, profile, parts, at, note?, expected? }
 * `parts` are indices from the bass up and `at` the chords involved: one, or two in a
 * row. `level` is "error", or "advice" for something allowed but better avoided.
 *
 * RULES whose scope is "spelling" hold in any style: the notes have to spell the chord. Their
 * `profile` is null. All others are matters of style, so each PROFILES entry lists the
 * ones it applies, and a diagnostic names the profile it came from. A chromatic chord
 * is spelled right or wrong by those same rules, whichever profile is in use.
 *
 * No text for learners is written here: see part-check.js.
 *
 * Default export: the module's API object.
 *   PARTS, STYLES ({ profile, parts } by what the chords are written for: "voices" or "keyboard")
 *   RULES ({ scope: "spelling"|"chord"|"move" } by rule), PROFILES
 *   diagnose(chords, options), errorsIn(diagnostics)
 *   overlaps(from, to), isExposed(from, to), mustStep(chord, note, next), steps(a, b)
 *   holds(chord, note), fits(chord, note) which goes by sound, isAugmented(a, b)
 */
import M from "./music.js";

const midi = M.spelledToMidi;
const { sameName } = M;
const steps = (a, b) => M.diatonic(b) - M.diatonic(a);
function isAugmented(a, b) {
  const { quality } = M.interval(a, b);
  return steps(a, b) !== 0 && (!quality || quality.endsWith("augmented"));
}

const range = (low, high) => ({ low: M.parseSpelled(low[0], Number(low[1])), high: M.parseSpelled(high[0], Number(high[1])) });
const PARTS = Object.freeze([
  { name: "bass", ...range("E2", "D4") },
  { name: "tenor", ...range("C3", "G4") },
  { name: "alto", ...range("G3", "D5") },
  { name: "soprano", ...range("C4", "G5") },
]);
// Keyboard writing has the bass in the left hand and the other three parts in the right. A hand has no
// fixed range, so these are only where its notes sit well on the treble stave.
const HAND_PARTS = Object.freeze([
  PARTS[0],
  { name: "lower part", ...range("F3", "D5") },
  { name: "middle part", ...range("A3", "F5") },
  { name: "top part", ...range("C4", "A5") },
]);
const STYLES = Object.freeze({ voices: { profile: "chorale", parts: PARTS }, keyboard: { profile: "keyboard", parts: HAND_PARTS } });

// What each rule looks at.
const rule = (scope) => Object.freeze({ scope });
const RULES = Object.freeze({
  "wrong-note": rule("spelling"),
  misspelt: rule("spelling"),
  "missing-note": rule("spelling"),
  "no-fifth": rule("chord"),
  "doubled-leading-note": rule("chord"),
  "doubled-seventh": rule("chord"),
  "doubled-third": rule("chord"),
  "doubled-six-four": rule("chord"),
  "out-of-range": rule("chord"),
  "edge-of-range": rule("chord"),
  crossing: rule("chord"),
  spacing: rule("chord"),
  "hand-span": rule("chord"),
  "parallel-fifths": rule("move"),
  "parallel-octaves": rule("move"),
  exposed: rule("move"),
  "unresolved-leading-note": rule("move"),
  "unresolved-seventh": rule("move"),
  "unresolved-six-four": rule("move"),
  "leading-note-falls": rule("move"),
  "augmented-leap": rule("move"),
  "wide-leap": rule("move"),
  overlap: rule("move"),
});

const TONAL = {
  "parallel-fifths": "error", "parallel-octaves": "error",
  "doubled-leading-note": "error", "doubled-seventh": "error",
  "unresolved-leading-note": "error", "unresolved-seventh": "error", "unresolved-six-four": "error",
  "augmented-leap": "error", crossing: "error",
};
const PROFILES = Object.freeze({
  // What any tonal writing in independent parts keeps to.
  tonal: TONAL,
  // Four voices, as in a chorale.
  chorale: {
    ...TONAL, "out-of-range": "error", spacing: "error",
    "no-fifth": "advice", "doubled-third": "advice", "doubled-six-four": "advice", "edge-of-range": "advice", "leading-note-falls": "advice", exposed: "advice", overlap: "advice", "wide-leap": "advice",
  },
  // A figured bass realised at a keyboard, where the hand need not keep to voices' ranges.
  keyboard: { ...TONAL, "hand-span": "error", "no-fifth": "advice", "doubled-third": "advice", "doubled-six-four": "advice", "leading-note-falls": "advice", exposed: "advice", "wide-leap": "advice" },
});

const OCTAVE = 12;
const WIDE_LEAP = 7;
// Voices' ranges are approximate, so a tone past the end of one is only advised against.
const PAST_RANGE = 2;

const letterAt = (n) => M.LETTERS.indexOf(n.letter);
// Which member of the chord a note is, counted from the root: 1, 3, 5 or 7.
const memberOf = (chord, n) => (letterAt(n) - letterAt(chord.root) + 7) % 7 + 1;
const tendencyOf = (chord, n) => (chord.tends.find(([t]) => sameName(t, n)) || [])[1];
/** Which way a note of `chord` has to step, 1 or -1, if the `next` chord has the note it leads to. */
function mustStep(chord, n, next) {
  const way = tendencyOf(chord, n);
  const goal = way && M.fromDiatonic(M.diatonic(n) + way).letter;
  return next.notes.some((c) => c.letter === goal) ? way : undefined;
}
const isLeading = (chord, n) => !!chord.leading && sameName(chord.leading, n);
function tendencyName(chord, n) {
  if (isLeading(chord, n)) return "leading-note";
  return memberOf(chord, n) === 7 ? "seventh" : "six-four";
}
const holds = (chord, n) => chord.notes.some((c) => sameName(c, n));
// A piano can't tell B♭ from A♯.
const fits = (chord, n) => chord.notes.some((c) => M.soundsAs(c, n));

/** The parts, but the lowest, that pass where a neighbour has just been. */
const overlaps = (from, to) => from.map((_, i) => i)
  .filter((i) => i && [from, to].every((notes) => notes[i] && notes[i - 1]) && (midi(to[i]) < midi(from[i - 1]) || midi(to[i - 1]) > midi(from[i])));

/** Whether the outer parts reach a 5th or octave in the same direction with a leap on top. */
function isExposed(from, to) {
  const top = from.length - 1;
  const [low, high] = [0, top].map((i) => midi(to[i]) - midi(from[i]));
  return low * high > 0 && Math.abs(steps(from[top], to[top])) > 1 && [0, 7].includes((midi(to[top]) - midi(to[0])) % OCTAVE);
}

function spelling({ notes, chord }) {
  if (!chord) return [];
  const found = notes.flatMap((n, i) => {
    if (!n || holds(chord, n)) return [];
    const respelt = chord.notes.find((c) => (midi(c) - midi(n)) % OCTAVE === 0);
    return [{ rule: respelt ? "misspelt" : "wrong-note", parts: [i], note: n, ...(respelt && { expected: respelt }) }];
  });
  if (notes.includes(null)) return found;
  const missing = chord.notes.filter((c) => !notes.some((n) => sameName(n, c)));
  // Without its 5th a diminished or augmented triad is no longer one.
  const spare = (c) => memberOf(chord, c) === 5 && M.interval(chord.root, c).quality === "perfect";
  return found.concat(missing.map((c) => ({ rule: spare(c) ? "no-fifth" : "missing-note", parts: [], expected: c })));
}

// `before` is the chord it comes after. V to VI doubles the 3rd of VI, so that the leading
// note can rise and the other parts fall.
function doubling({ notes, chord }, before) {
  if (!chord) return [];
  return chord.notes.flatMap((c) => {
    const parts = notes.flatMap((n, i) => (n && sameName(n, c) ? [i] : []));
    if (parts.length < 2) return [];
    if (isLeading(chord, c) || tendencyOf(chord, c)) return [{ rule: `doubled-${tendencyName(chord, c)}`, parts, note: c }];
    const isMajorThird = memberOf(chord, c) === 3 && M.interval(chord.root, c).quality === "major";
    const fromLeading = before && before.leading && mustStep(before, before.leading, { notes: [c] });
    return isMajorThird && !fromLeading && sameName(chord.notes[0], chord.root) ? [{ rule: "doubled-third", parts, note: c }] : [];
  });
}

function layout({ notes }) {
  const [, lowest, , top] = notes;
  const isWide = lowest && top && midi(top) - midi(lowest) > OCTAVE;
  return [...(isWide ? [{ rule: "hand-span", parts: [1, 3] }] : []), ...notes.flatMap((n, i) => {
    if (!n) return [];
    const found = [];
    const { low, high } = PARTS[i];
    const past = Math.max(midi(low) - midi(n), midi(n) - midi(high));
    if (past > 0) found.push({ rule: past > PAST_RANGE ? "out-of-range" : "edge-of-range", parts: [i], note: n });
    const below = i && notes[i - 1];
    if (below && midi(n) < midi(below)) found.push({ rule: "crossing", parts: [i - 1, i] });
    // The tenor may be any distance from the bass.
    if (below && i > 1 && midi(n) - midi(below) > OCTAVE) found.push({ rule: "spacing", parts: [i - 1, i] });
    return found;
  })];
}

function parallels(from, to) {
  const both = from.flatMap((n, i) => (n && to[i] ? [i] : []));
  return M.consecutives(both.map((i) => from[i]), both.map((i) => to[i])).map((pair) => {
    const parts = pair.map((i) => both[i]);
    const [low, high] = parts.map((i) => midi(to[i]));
    return { rule: (high - low) % OCTAVE ? "parallel-fifths" : "parallel-octaves", parts };
  });
}

// A note that has to move by step, unless the next chord has the note itself. In an inner
// part a leading note may fall instead, by a tone or to the dominant.
function resolution(from, to, chord, next) {
  if (!chord || !next) return [];
  return from.flatMap((n, i) => {
    const way = n && to[i] && !holds(next, n) && mustStep(chord, n, next);
    if (!way || steps(n, to[i]) === way) return [];
    const kind = tendencyName(chord, n);
    const inner = i > 0 && i < from.length - 1;
    const drop = midi(n) - midi(to[i]);
    const falls = kind === "leading-note" && inner && ((steps(n, to[i]) === -1 && drop === 2) || steps(n, to[i]) === -2);
    return [{ rule: falls ? "leading-note-falls" : `unresolved-${kind}`, parts: [i], note: n }];
  });
}

function lines(from, to) {
  return from.flatMap((n, i) => {
    if (!n || !to[i]) return [];
    if (isAugmented(n, to[i])) return [{ rule: "augmented-leap", parts: [i], note: n }];
    // The bass often leaps from root to root.
    const leap = Math.abs(midi(to[i]) - midi(n));
    return leap > (i ? WIDE_LEAP : OCTAVE) ? [{ rule: "wide-leap", parts: [i], note: n }] : [];
  });
}

function between(a, b) {
  const [from, to] = [a.notes, b.notes];
  const moved = parallels(from, to);
  const outer = [from, to].every((notes) => notes[0] && notes.at(-1));
  const top = from.length - 1;
  const exposed = outer && isExposed(from, to) && !moved.some(({ parts }) => parts[0] === 0 && parts[1] === top);
  return [
    ...moved,
    ...resolution(from, to, a.chord, b.chord),
    ...lines(from, to),
    ...overlaps(from, to).map((i) => ({ rule: "overlap", parts: [i - 1, i] })),
    ...(exposed ? [{ rule: "exposed", parts: [0, top] }] : []),
  ];
}

function diagnose(chords, { profile = "chorale" } = {}) {
  const style = PROFILES[profile];
  const graded = (at) => (found) => {
    const invariant = RULES[found.rule].scope === "spelling";
    const level = invariant ? "error" : style[found.rule];
    return level ? [{ ...found, at, level, profile: invariant ? null : profile }] : [];
  };
  return chords.flatMap((c, i) => [
    ...(i ? between(chords[i - 1], c).flatMap(graded([i - 1, i])) : []),
    ...[...spelling(c), ...doubling(c, i ? chords[i - 1].chord : undefined), ...layout(c)].flatMap(graded([i])),
  ]);
}

const errorsIn = (diagnostics) => diagnostics.filter((d) => d.level === "error");

const api = { PARTS, STYLES, RULES, PROFILES, diagnose, errorsIn, overlaps, isExposed, mustStep, steps, holds, fits, isAugmented };

export default api;
