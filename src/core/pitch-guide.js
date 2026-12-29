// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* core/pitch-guide.js - follows a voice through a line of notes as it is sung.
 *
 * Unlike sing-grade.js, which cuts a finished take into notes, this answers at
 * once: each note is held in turn until it has sounded in tune for long enough.
 *
 * create(midis, holdMs) -> {
 *   place()    the note being sung, counted from 0; midis.length once all are done
 *   held()     how much of it has been held, 0 to 1
 *   octave()   semitones, a multiple of 12, from the line as written to where it is sung
 *   offsets()  for each note done, how far from its centre it was held, in semitones
 *   feed(midi) takes one detector frame (an exact MIDI pitch, or null where none is
 *              heard) -> null, or { midi, away, inTune, moved }: the pitch now, in the
 *              line's own octave, how far above the note the voice is centred, in
 *              semitones, and whether this frame finished the note
 * }
 * The line may be sung in any octave: the first note sets it.
 *
 * wayTo(away)      { turn, text }: what to do about being `away` semitones off
 * centsText(offset)
 * remark(offsets)  how the whole line was tuned
 *
 * Default export: the module's API object.
 */
import audioInput from "../audio-input.js";
import singGrade from "../sing-grade.js";

const { median, MATCH_SEMITONES } = singGrade;

// Between what the grader calls spot on and what it lets pass, as a beginner has to
// hold the note there.
const IN_TUNE = 0.35;
// Readings that show where the voice is now, ignoring one misread octave.
const NOW = 3;
// Readings that show where it is centred: over half a second, so a few swings of vibrato.
const CENTRED = 7;
// Further than vibrato swings, so the voice has moved to another note.
const LEAP = 1.2;

// The mean without the two highest and two lowest, or fewer of a short run.
function centre(values) {
  const drop = Math.min(2, Math.floor((values.length - 1) / 2));
  const kept = values.slice().sort((a, b) => a - b).slice(drop, values.length - drop);
  return kept.reduce((sum, v) => sum + v, 0) / kept.length;
}

const octavesFrom = (midi, target) => 12 * Math.round((midi - target) / 12);

function create(midis, holdMs) {
  const framesToHold = Math.ceil(holdMs / audioInput.PITCH_HOP_MS);
  const offsets = [];
  let recent = [];
  let kept = [];
  let frames = 0;
  let octave = 0;

  function slip() {
    frames = Math.max(0, frames - 1);
    if (!frames) kept = [];
  }

  function feed(midi) {
    const place = offsets.length;
    if (place === midis.length) return null;
    if (midi == null) {
      recent = [];
      slip();
      return null;
    }
    recent = [...recent, midi].slice(-CENTRED);
    const now = median(recent.slice(-NOW));
    if (Math.abs(now - centre(recent)) > LEAP) recent = recent.slice(-NOW);
    const heard = centre(recent);
    if (place === 0) octave = octavesFrom(heard, midis[0]);
    const away = heard - octave - midis[place];
    const inTune = Math.abs(away) <= IN_TUNE;
    if (inTune) {
      frames++;
      kept = [...kept, heard].slice(-framesToHold);
    } else {
      slip();
    }
    const moved = frames >= framesToHold;
    if (moved) {
      const held = median(kept);
      if (place === 0) octave = octavesFrom(held, midis[0]);
      offsets.push(held - octave - midis[place]);
      kept = [];
      frames = 0;
    }
    return { midi: now - octave, away, inTune, moved };
  }

  return { place: () => offsets.length, held: () => frames / framesToHold, octave: () => octave, offsets: () => offsets.slice(), feed };
}

const DISTANCES = { 0: "a little", 1: "about a semitone", 2: "about a tone", 12: "about an octave" };

function wayTo(away) {
  if (Math.abs(away) <= IN_TUNE) return { turn: "In tune", text: "In tune. Hold it." };
  const size = Math.round(Math.abs(away));
  const distance = DISTANCES[size] || (size > 12 ? "more than an octave" : `about ${size} semitones`);
  const turn = away < 0 ? "Go up" : "Go down";
  return { turn, text: `${turn} ${distance}.` };
}

function centsText(offset) {
  const cents = Math.round(offset * 100);
  return cents ? `${Math.abs(cents)} ${Math.abs(cents) === 1 ? "cent" : "cents"} ${cents < 0 ? "flat" : "sharp"}` : "exact";
}

function remark(offsets) {
  if (offsets.every((o) => Math.abs(o) <= MATCH_SEMITONES)) return offsets.length > 1 ? "Every note was well in tune." : "It was well in tune.";
  const mean = offsets.reduce((sum, o) => sum + o, 0) / offsets.length;
  const [side, aim] = mean < 0 ? ["flat", "higher"] : ["sharp", "lower"];
  return `${offsets.length > 1 ? "Your tuning leaned" : "It was"} a little ${side}. Next time, aim slightly ${aim}.`;
}

const api = { IN_TUNE, create, wayTo, centsText, remark };

export default api;
