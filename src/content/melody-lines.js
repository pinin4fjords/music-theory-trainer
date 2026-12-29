// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* content/melody-lines.js - melodies drawn to fit chords.
 *
 * A melody note is a number of steps above the key note, so that 0 is the key note and
 * -1 the 7th degree below it. A group is the notes sung over one chord.
 *
 * Default export: the module's API object.
 *   values(text)           a rhythm from "q. 8 h", each value as { duration, dots }
 *   degreeAt(step)         the degree of the scale, 1 to 7
 *   has(chord, step)       whether a chord has the note. The chord is the degree a triad is on, or the
 *        degrees of its notes
 *   byStep(a, b)           whether two notes are a step apart
 *   sprawls(a, b, c)       whether three notes make two leaps awkward to sing
 *   onStaff(tonic)         tests whether a step is in the range these melodies keep to
 *   pickLine(rng, options, last)  one of those ways, after the note `last`
 *   linesOver({ chord, weak }, sung, { inRange, leap })  every way to sing a group over
 *        `chord` after the notes `sung`. It starts and ends on notes of the chord, and
 *        any other passes by step between two of them, where `weak[i]` allows. `leap(a, b)`
 *        says whether a melody may move between two notes
 *   METRES                 the time signatures there are phrases for
 *   plan(rng, metre, from) the chords' places in a four-bar phrase that starts at bar `from`, each with
 *        a rhythm for its notes: { rhythm, weak, duration, dots, length, at, weight, bar }, `at` being
 *        how far into its bar it starts, in ticks
 *   otherRhythms(rng, metre, slots)  the same places, for another part
 *   FURTHEST_IN            the furthest a group may start from the note before, in steps
 */
import M from "../music.js";
import RM from "../rhythm-model.js";
import helpers from "./helpers.js";

const { triadDegrees } = helpers;

const LOWEST = M.diatonic(M.spelled("D", 0, 4));
const HIGHEST = M.diatonic(M.spelled("F", 0, 5));
const FURTHEST_IN = 4;
const FURTHEST_WITHIN = 3;

const values = (text) => text.split(" ").map((t) => ({ duration: t.replace(".", ""), dots: t.endsWith(".") ? 1 : 0 }));
const degreeAt = (step) => ((step % 7) + 7) % 7 + 1;
const has = (chord, step) => (Array.isArray(chord) ? chord : triadDegrees(chord)).includes(degreeAt(step));
const byStep = (a, b) => Math.abs(b - a) === 1;
const onStaff = (tonic) => (step) => { const d = M.diatonic(tonic) + step; return d >= LOWEST && d <= HIGHEST; };

// Two leaps the same way that make a 7th, or more than an octave, are awkward to sing.
const LEAP = 2;
function sprawls(a, b, c) {
  const [first, second] = [b - a, c - b];
  const whole = Math.abs(c - a);
  return first * second > 0 && Math.min(Math.abs(first), Math.abs(second)) >= LEAP && (whole === 6 || whole > 7);
}

function linesOver({ chord, weak }, sung, { inRange, leap }) {
  const end = weak.length - 1;
  const extend = (line) => {
    const i = line.length;
    if (i > end) return [line];
    const [beforeLast, last] = [...sung, ...line].slice(-2);
    const passing = i > 1 && !has(chord, last);
    const reach = i ? FURTHEST_WITHIN : FURTHEST_IN;
    const options = passing ? [2 * last - beforeLast]
      : Array.from({ length: 2 * reach + 1 }, (_, k) => last - reach + k);
    return options.filter((step) => inRange(step) && leap(last, step) && !sprawls(beforeLast, last, step)
      && (has(chord, step) ? step !== last || i === 0 : !passing && i > 0 && i < end && weak[i] && byStep(last, step)))
      .flatMap((step) => extend([...line, step]));
  };
  return extend([]);
}

/** One of the `options` for a group sung after `last`, small moves being likelier than leaps. */
function pickLine(rng, options, last) {
  const size = (line) => line.reduce(([sum, from], to) => [sum + Math.abs(to - from), to], [0, last])[0] / line.length;
  return rng.pickWeighted(options, (option) => 1 / (0.5 + size(option)));
}

// Rhythms for the notes over one chord, by its length. `bars` has the chords of each bar of
// a phrase, as lengths, and `half` says whether the bar has a second strong beat.
const RHYTHMS = {
  h: ["h", "q q", "q q", "q. 8", "q 8 8", "8 8 q"],
  q: ["q", "q", "8 8"],
  "q.": ["q.", "q 8", "8 8 8"],
  "h.": ["h q", "q q q", "h q", "q 8 8 q"],
  w: ["h q q", "q q h", "q q q q"],
};
// A bar of 6/8 divides in two, where a bar of 3/4 as long divides in three.
const COMPOUND_BAR = ["h.", "q. q.", "q 8 q.", "q. q 8"];
const rhythmsFor = (metre, length) => (length === "h." && RM.metre(metre).compound ? COMPOUND_BAR : RHYTHMS[length]);
const METRES = {
  "4/4": { bars: [[["w"], ["h", "h"], ["h", "h"], ["w"]], [["h", "h"], ["h", "h"], ["h", "h"], ["w"]]], half: true },
  "2/4": { bars: [[["h"], ["h"], ["q", "q"], ["h"]], [["h"], ["q", "q"], ["q", "q"], ["h"]]] },
  "3/4": { bars: [[["h."], ["h."], ["h", "q"], ["h."]], [["h."], ["h", "q"], ["h", "q"], ["h."]]] },
  "6/8": { bars: [[["q.", "q."], ["q.", "q."], ["q.", "q."], ["h."]]], half: true },
};
const RHYTHM_POOL = 2;

function plan(rng, metre, from) {
  const { bars, half } = METRES[metre];
  const { bar: barTicks } = RM.metre(metre);
  // Few rhythms, so that the phrase repeats some.
  const pools = Object.fromEntries(Object.keys(RHYTHMS).map((length) => [length, rng.shuffle(RHYTHMS[length]).slice(0, RHYTHM_POOL)]));
  const lengths = rng.pick(bars);
  return lengths.flatMap((list, b) => {
    let at = 0;
    return list.map((length) => {
      const isEnd = b === lengths.length - 1;
      const rhythm = values(isEnd ? length : rng.pick(pools[length]));
      const weak = RM.spans({ events: rhythm }).map(([start]) => start > 0 && !(half && (at + start) % (barTicks / 2) === 0));
      const slot = { rhythm, weak, ...values(length)[0], length, at, weight: at ? 0 : 1, bar: from + b };
      at += RM.valueTicks(slot.duration, slot.dots);
      return slot;
    });
  });
}

/** The same places with other rhythms for their notes, apart from the last of all. */
function otherRhythms(rng, metre, slots) {
  const { half } = METRES[metre];
  const { bar } = RM.metre(metre);
  return slots.map((slot, i) => {
    if (i === slots.length - 1) return slot;
    const rhythm = values(rng.pick(rhythmsFor(metre, slot.length)));
    return { ...slot, rhythm, weak: RM.spans({ events: rhythm }).map(([start]) => start > 0 && !(half && (slot.at + start) % (bar / 2) === 0)) };
  });
}

const api = { FURTHEST_IN, METRES, plan, otherRhythms, values, degreeAt, has, byStep, sprawls, onStaff, linesOver, pickLine };

export default api;
