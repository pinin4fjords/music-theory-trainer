// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* content/tunes.js - real tunes with the last bars taken off, for the
 * Playground's "Finish the tune".
 *
 * Default export: the module's API object.
 *   pieces(grade)      -> the excerpts a grade can read as a melody
 *   build(rng, grade, piece) -> a tune, or null when the piece has no clean
 *        break before its ending:
 *     key, mode, clef, timeSignature, keySignature, credit
 *     opening   the staves to print, up to the break
 *     composer  the staff of the composer's ending
 *     lead      the last note before the break
 *     start     the editor's columns, rhythm and barlines: one held note a beat
 *     play(ending) plays the opening and then a staff, by default the
 *               composer's; playOpening() stops at the break
 */
import M from "../music.js";
import RM from "../rhythm-model.js";
import staffSound from "../staff-sound.js";
import excerpts from "./aural/excerpts.js";
import real from "./generators/extract-real.js";
import score from "./generators/extract-score.js";

const { BARS } = score;
const ENDING_BARS = 2;
const BREAK = BARS - ENDING_BARS;
// The highest grade whose extracts are a single melody of this length.
const TOP_GRADE = 5;

// A longer excerpt is cut in the middle of its music, so its eighth bar is no ending.
const pieces = (grade) => real.candidates(Math.min(grade, TOP_GRADE), "melody").map((c) => c.ex).filter((ex) => excerpts.bars(ex) === BARS);

function build(rng, grade, piece) {
  const ext = score.realExtract(rng, Math.min(grade, TOP_GRADE), "melody", { piece });
  if (!ext) return null;
  const before = ext.events.slice(0, ext.starts[BREAK]);
  if (before[before.length - 1].tieToNext) return null;
  const lead = before.filter((e) => !e.rest).pop().note;
  const { bar, beat } = RM.metre(ext.timeSignature);
  const beats = bar / beat;
  const count = ENDING_BARS * beats;
  const opening = [[1, BARS / 2], [BARS / 2 + 1, BREAK]].map(([from, to]) => score.scoreSpec(ext, from, to, []));
  const composer = score.scoreSpec(ext, BREAK + 1, BARS, []);
  const sounding = (spec) => staffSound.soundOf(spec, score.playerOf(ext));
  const beginning = sounding(score.scoreSpec(ext, 1, BREAK, []));
  const at = BREAK * bar / RM.TICKS_PER_CROTCHET;
  const startsFrom = (spec, bars) => staffSound.startsOf(spec).map((start) => start + bars * bar / RM.TICKS_PER_CROTCHET);
  const openingStarts = opening.flatMap((spec, i) => startsFrom(spec, i * BARS / 2));
  const whole = (ending) => beginning.concat(ending.map((e) => ({ ...e, at: e.at + at })));
  // One tempo for every ending, so that two can be compared.
  const beatSec = score.crotchetSec(ext, whole(sounding(composer)));
  return {
    key: ext.key, mode: ext.mode, clef: ext.clef, timeSignature: ext.timeSignature, keySignature: ext.sig, credit: ext.credit,
    opening, composer, lead,
    start: {
      columns: Array.from({ length: count }, () => [M.spelled(lead.letter, lead.accidental, lead.octave)]),
      rhythm: Array.from({ length: count }, () => RM.valueOfTicks(beat)),
      barlines: Array.from({ length: ENDING_BARS - 1 }, (_, i) => (i + 1) * beats - 1),
    },
    heardOpening: { sound: beginning, beatSec, starts: openingStarts },
    heardWith: (ending = composer) => ({ sound: whole(sounding(ending)), beatSec, starts: openingStarts.concat(startsFrom(ending, BREAK)) }),
  };
}

const api = { ENDING_BARS, pieces, build };

export default api;
