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
 *     play(model?) plays the opening and then a staff editor's model, or the
 *               composer's ending; playOpening() stops at the break
 */
import M from "../music.js";
import RM from "../rhythm-model.js";
import audio from "../audio.js";
import staffSound from "../staff-sound.js";
import extract from "./generators/extract.js";
import real from "./generators/extract-real.js";

const { BARS } = extract;
const ENDING_BARS = 2;
const BREAK = BARS - ENDING_BARS;
// The highest grade whose extracts are a single melody of this length.
const TOP_GRADE = 5;

const pieces = (grade) => real.candidates(Math.min(grade, TOP_GRADE), "melody").map((c) => c.ex);

const headOf = (ev) => ({ ...ev.notes[0], duration: ev.duration, dots: ev.dots, rest: ev.rest, tieToNext: ev.tie });

function build(rng, grade, piece) {
  const ext = extract.realExtract(rng, Math.min(grade, TOP_GRADE), "melody", piece);
  if (!ext) return null;
  const before = ext.events.slice(0, ext.starts[BREAK]);
  if (before.at(-1).tieToNext) return null;
  const lead = before.filter((e) => !e.rest).at(-1).note;
  const { bar, beat } = RM.metre(ext.timeSignature);
  const beats = bar / beat;
  const count = ENDING_BARS * beats;
  const opening = [[1, BARS / 2], [BARS / 2 + 1, BREAK]].map(([from, to]) => extract.scoreSpec(ext, from, to, []));
  const composer = extract.scoreSpec(ext, BREAK + 1, BARS, []);
  const beginning = staffSound.soundOf(extract.scoreSpec(ext, 1, BREAK, []));
  const at = BREAK * bar / RM.TICKS_PER_CROTCHET;
  const whole = (ending) => beginning.concat(ending.map((e) => ({ ...e, at: e.at + at })));
  const composed = whole(staffSound.soundOf(composer));
  // One tempo for every ending, so that two can be compared.
  const beatSec = extract.crotchetSec(ext, composed);
  return {
    key: ext.key, mode: ext.mode, clef: ext.clef, timeSignature: ext.timeSignature, keySignature: ext.sig, credit: ext.credit,
    opening, composer, lead,
    start: {
      columns: Array.from({ length: count }, () => [M.spelled(lead.letter, lead.accidental, lead.octave)]),
      rhythm: Array.from({ length: count }, () => RM.valueOfTicks(beat)),
      barlines: [beats - 1],
    },
    playOpening: () => audio.events(beginning, beatSec),
    play: (model) => audio.events(model
      ? whole(staffSound.soundOf({ timeSignature: ext.timeSignature, barlines: model.barlines, notes: model.events.map(headOf) })) : composed, beatSec),
  };
}

const api = { pieces, build };

export default api;
