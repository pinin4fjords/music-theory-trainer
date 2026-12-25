/* core/pitch-guide.js - follows a voice through a line of notes as it is sung.
 *
 * Unlike sing-grade.js, which cuts a finished take into notes, this answers at
 * once: each note is held in turn until it has sounded in tune for long enough.
 *
 * create(midis, holdMs) -> {
 *   place()    the note being sung, counted from 0; midis.length once all are done
 *   held()     how much of it has been held, 0 to 1
 *   offsets()  for each note done, how far from its centre it was held, in semitones
 *   feed(midi) takes one detector frame (an exact MIDI pitch, or null where none is
 *              heard) -> null, or { midi, away, inTune, moved }: the pitch in the
 *              line's own octave, semitones above the note, and whether this frame
 *              finished the note
 * }
 * The line may be sung in any octave: the first note sets it.
 *
 * wayTo(away)      what to do about being `away` semitones off
 * remark(offsets)  how the whole line was tuned
 *
 * Default export: the module's API object.
 */
import audioInput from "../audio-input.js";

// Wider than a finished note is judged by, as one reading wavers more than the
// middle of many.
const IN_TUNE = 0.35;
// Readings whose middle value is taken, so that one misread octave is ignored.
const SMOOTHED = 3;
// Cents either side of the centre that a listener would hardly notice.
const CLOSE_CENTS = 10;

function middle(values) {
  return values.slice().sort((a, b) => a - b)[Math.floor(values.length / 2)];
}

function create(midis, holdMs) {
  const framesToHold = Math.ceil(holdMs / audioInput.PITCH_HOP_MS);
  const offsets = [];
  let recent = [];
  let kept = [];
  let frames = 0;
  let octave = 0;

  function slip() { frames = Math.max(0, frames - 1); }

  function feed(midi) {
    const place = offsets.length;
    if (place === midis.length) return null;
    if (midi == null) {
      recent = [];
      slip();
      return null;
    }
    recent = [...recent, midi].slice(-SMOOTHED);
    const heard = middle(recent);
    if (place === 0) octave = 12 * Math.round((heard - midis[0]) / 12);
    const away = heard - octave - midis[place];
    const inTune = Math.abs(away) <= IN_TUNE;
    if (inTune) {
      frames++;
      kept.push(away);
    } else {
      slip();
    }
    const moved = frames >= framesToHold;
    if (moved) {
      offsets.push(middle(kept));
      kept = [];
      frames = 0;
    }
    return { midi: heard - octave, away, inTune, moved };
  }

  return { place: () => offsets.length, held: () => frames / framesToHold, offsets: () => offsets.slice(), feed };
}

const DISTANCES = { 0: "a little", 1: "about a semitone", 2: "about a tone", 12: "about an octave" };

function wayTo(away) {
  if (Math.abs(away) <= IN_TUNE) return "In tune. Hold it.";
  const size = Math.round(Math.abs(away));
  const distance = DISTANCES[size] || (size > 12 ? "more than an octave" : `about ${size} semitones`);
  return `Go ${away < 0 ? "up" : "down"} ${distance}.`;
}

function centsText(offset) {
  const cents = Math.round(offset * 100);
  return cents ? `${Math.abs(cents)} ${Math.abs(cents) === 1 ? "cent" : "cents"} ${cents < 0 ? "flat" : "sharp"}` : "exact";
}

function remark(offsets) {
  const cents = offsets.map((o) => o * 100);
  if (cents.every((c) => Math.abs(c) <= CLOSE_CENTS)) return offsets.length > 1 ? "Every note was close to its centre." : "It was close to the centre of the note.";
  const mean = cents.reduce((sum, c) => sum + c, 0) / cents.length;
  if (Math.abs(mean) <= CLOSE_CENTS) return "Some notes were a little off, but you didn't lean flat or sharp overall.";
  const side = mean < 0 ? "flat" : "sharp";
  return `${offsets.length > 1 ? "On the whole you were" : "You were"} a little ${side}. Next time, aim slightly ${mean < 0 ? "higher" : "lower"}.`;
}

const api = { IN_TUNE, create, wayTo, centsText, remark };

export default api;
