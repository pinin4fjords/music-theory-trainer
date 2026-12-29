// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* content/phrases.js - short melodies from real music to play back by ear, for
 * the Playground's "Call and response".
 *
 * A phrase is the first LENGTH notes of an excerpt whose key a cadence or an
 * analysis confirms, where the melody sounds one note at a time, stays in the
 * key and spans no more than an octave.
 *
 * Default export: the module's API object.
 *   pieces(grade)       -> the excerpts in a mode the grade knows that begin with
 *                          such a phrase
 *   build(grade, piece) -> the phrase in a key the grade knows:
 *     key, mode, credit
 *     notes     [{ midi, note, at, beats }], `note` spelled, times in crotchets
 *     written   the phrase as printed: { timeSignature, events, barlines, beams, places },
 *               `places` being where each note starts among the events
 *     chord     the key chord, as MIDI numbers
 *     beatSec   seconds to a crotchet
 */
import M from "../music.js";
import RM from "../rhythm-model.js";
import excerpts from "./aural/excerpts.js";
import stimulus from "./aural/stimulus.js";
import helpers from "./aural/helpers.js";
import melodyEngine from "./aural/melody-engine.js";
import phraseEngine from "./aural/phrase-engine.js";
import gradeScope from "./grade-scope.js";

const LENGTH = 10;
const OCTAVE = 12;
const MIN_PITCHES = 4;
// The longest a phrase may take, and any silence in it, in crotchets.
const MAX_SPAN = 16;
const MAX_REST = 2;
// Seconds: the shortest note an ear can follow, and the slowest crotchet.
const SHORTEST_NOTE = 0.25;
const SLOWEST = 0.9;
// How many times slower than its own speed a tune may go and be itself.
const MAX_SLOWING = 1.5;
// The lowest note a phrase is moved to, so that it sits around middle C.
const LOWEST = 57;

const crotchetSec = (ex) => 60 / ex.tempo.bpm / ex.beatUnit;

function opening(ex) {
  return excerpts.melody(ex).slice(0, LENGTH)
    .map((e, i, all) => ({ midi: e.notes[0], at: e.at - all[0].at, beats: e.beats }));
}

// Seconds to a crotchet at which every note can be followed.
const paceOf = (ex, notes) => Math.max(Math.min(crotchetSec(ex), SLOWEST), SHORTEST_NOTE / Math.min(...notes.map((n) => n.beats)));

// Whether every voice keeps to the key while the phrase sounds. The key is read
// from the excerpt's close, and music may open in another: a minor key's raised
// 6th without its raised 7th belongs to one of those.
function opensInKey(ex, { key, mode }, span) {
  const tonic = M.pitchClass(key);
  const all = excerpts.events(ex);
  const from = all.find((e) => e.voice === "melody").at;
  const degrees = new Set(all.filter((e) => e.at < from + span && e.at + e.beats > from).map((e) => M.pcOf(e.notes[0] - tonic)));
  return [...degrees].every((pc) => melodyEngine.DEGREE_OF[mode][pc] != null)
    && !(mode === "minor" && degrees.has(9) && !degrees.has(11));
}

const VALUES = ["w.", "w", "h.", "h", "q.", "q", "8.", "8", "16"].map(RM.parseValue).map((v) => ({ dots: 0, ...v }));

// A stretch of time as the fewest note values, none crossing a bar line; null if none fit.
function valuesFor(from, to, bar) {
  const out = [];
  for (let at = from; at < to;) {
    const room = Math.min(to, bar * (Math.floor(at / bar) + 1)) - at;
    const value = VALUES.find((v) => RM.valueTicks(v.duration, v.dots) <= room);
    if (!value) return null;
    out.push(value);
    at += RM.valueTicks(value.duration, value.dots);
  }
  return out;
}

// The rhythm of the opening as it is printed, or null if it takes more than plain values.
function writtenRhythm(ex) {
  const { bar } = RM.metre(ex.metre);
  const ticks = (beats) => Math.round(beats * RM.TICKS_PER_CROTCHET);
  const start = ticks(excerpts.melody(ex)[0].at) % bar;
  const notes = opening(ex).map(({ at, beats }) => ({ from: start + ticks(at), to: start + ticks(at + beats) }));
  // The silence before an upbeat is worked out with the notes, then left off.
  const parts = [{ from: 0, to: start, rest: true }, ...notes.flatMap((n, i) => [...(i ? [{ from: notes[i - 1].to, to: n.from, rest: true }] : []), n])];
  const events = [], places = [];
  let before = 0;
  for (const { from, to, rest = false } of parts) {
    const values = valuesFor(from, to, bar);
    if (!values) return null;
    if (!rest) places.push(events.length);
    values.forEach((v, i) => events.push({ ...v, ...(rest ? { rest } : { tieToNext: i < values.length - 1 }) }));
    if (from === 0 && rest) before = events.length;
  }
  const model = { timeSignature: ex.metre, events };
  const barlines = RM.expectedBarlines(model);
  const later = (i) => i - before;
  return {
    timeSignature: ex.metre, events: events.slice(before), places: places.map(later),
    barlines: barlines.map(later).filter((i) => i >= 0),
    beams: RM.barBeams({ ...model, barlines }).map((beam) => beam.map(later)),
  };
}

function suits(ex) {
  const notes = opening(ex);
  if (notes.length < LENGTH) return false;
  const midis = notes.map((n) => n.midi);
  const last = notes[LENGTH - 1];
  const span = last.at + last.beats;
  return Math.max(...midis) - Math.min(...midis) <= OCTAVE
    && new Set(midis).size >= MIN_PITCHES
    && span <= MAX_SPAN
    && paceOf(ex, notes) <= MAX_SLOWING * crotchetSec(ex)
    && opensInKey(ex, ex.facts.key, span)
    && writtenRhythm(ex) !== null
    && notes.slice(1).every((n, i) => {
      const gap = n.at - notes[i].at - notes[i].beats;
      return gap >= 0 && gap <= MAX_REST;
    });
}

// The corpus holds some tunes twice, from two places in a piece.
function once(list) {
  const heard = new Set();
  return list.filter((ex) => {
    const tune = `${ex.composer}|${opening(ex).map((n) => n.midi)}`;
    return !heard.has(tune) && heard.add(tune);
  });
}

const keysIn = (grade, mode) => gradeScope.gradeKeys(grade).filter((k) => k.mode === mode);
const pieces = (grade) => once(excerpts.matching("key", (ex) => keysIn(grade, ex.facts.key.mode).length > 0 && suits(ex)));

function build(grade, piece) {
  const from = piece.facts.key;
  const tonic = M.pitchClass(from.key);
  // How far up each key of the grade is, in semitones; the piece's own is 0.
  const up = (k) => (M.pitchClass(k.key) - tonic + OCTAVE) % OCTAVE;
  const near = (k) => Math.min(up(k), OCTAVE - up(k));
  const { key, mode } = keysIn(grade, from.mode).sort((a, b) => near(a) - near(b) || Number(b.key === from.key) - Number(a.key === from.key))[0];
  const raw = opening(piece);
  const lowest = Math.min(...raw.map((n) => n.midi)) + up({ key });
  const shift = up({ key }) + OCTAVE * Math.ceil((LOWEST - lowest) / OCTAVE);
  const notes = raw.map((n) => ({ ...n, midi: n.midi + shift, note: phraseEngine.spellNote(n.midi + shift, key, mode) }));
  return {
    key, mode, notes, written: writtenRhythm(piece),
    credit: stimulus.creditWithScore(piece, key === from.key ? "The melody line." : `The melody line, written here in ${M.prettyAccidentals(helpers.keyModeLabel({ key, mode }))}.`),
    chord: M.triad(key, mode, 1, 0, 4).map(M.spelledToMidi),
    beatSec: paceOf(piece, raw),
  };
}

const api = { LENGTH, pieces, build };

export default api;
