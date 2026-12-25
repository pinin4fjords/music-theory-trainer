/* content/melody-lines.js - melodies drawn to fit chords.
 *
 * A melody note is a number of steps above the key note, so that 0 is the key note and
 * -1 the 7th degree below it. A group is the notes sung over one chord.
 *
 * Default export: the module's API object.
 *   values(text)           a rhythm from "q. 8 h", each value as { duration, dots }
 *   degreeAt(step)         the degree of the scale, 1 to 7
 *   has(chord, step)       whether the triad on a degree has the note
 *   byStep(a, b)           whether two notes are a step apart
 *   sprawls(a, b, c)       whether three notes make two leaps awkward to sing
 *   onStaff(tonic)         tests whether a step is in the range these melodies keep to
 *   linesOver({ chord, weak }, sung, { inRange, leap })  every way to sing a group over
 *        `chord` after the notes `sung`. It starts and ends on notes of the chord, and
 *        any other passes by step between two of them, where `weak[i]` allows. `leap(a, b)`
 *        says whether a melody may move between two notes
 *   FURTHEST_IN            the furthest a group may start from the note before, in steps
 */
import M from "../music.js";
import helpers from "./helpers.js";

const { triadDegrees } = helpers;

const LOWEST = M.diatonic(M.spelled("D", 0, 4));
const HIGHEST = M.diatonic(M.spelled("F", 0, 5));
const FURTHEST_IN = 4;
const FURTHEST_WITHIN = 3;

const values = (text) => text.split(" ").map((t) => ({ duration: t.replace(".", ""), dots: t.endsWith(".") ? 1 : 0 }));
const degreeAt = (step) => ((step % 7) + 7) % 7 + 1;
const has = (chord, step) => triadDegrees(chord).includes(degreeAt(step));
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

const api = { FURTHEST_IN, values, degreeAt, has, byStep, sprawls, onStaff, linesOver };

export default api;
