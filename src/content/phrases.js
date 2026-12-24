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
 *     chord     the key chord, as MIDI numbers
 *     beatSec   seconds to a crotchet
 */
import M from "../music.js";
import excerpts from "./aural/excerpts.js";
import helpers from "./aural/helpers.js";
import melodyEngine from "./aural/melody-engine.js";
import phraseEngine from "./aural/phrase-engine.js";
import buildTasks from "./build-tasks.js";

const LENGTH = 10;
const OCTAVE = 12;
const MIN_PITCHES = 4;
// The longest a phrase may take, and any silence in it, in crotchets.
const MAX_SPAN = 16;
const MAX_REST = 2;
// Seconds: the shortest note an ear can follow, and the slowest crotchet.
const SHORTEST_NOTE = 0.25;
const SLOWEST = 0.9;
// The lowest note a phrase is moved to, so that it sits around middle C.
const LOWEST = 57;

function opening(ex) {
  return excerpts.events(ex).filter((e) => e.voice === "melody").slice(0, LENGTH)
    .map((e, i, all) => ({ midi: e.notes[0], at: e.at - all[0].at, beats: e.beats }));
}

function suits(ex) {
  const notes = opening(ex);
  if (notes.length < LENGTH) return false;
  const { key, mode } = ex.facts.key;
  const tonic = M.pitchClass(key);
  const midis = notes.map((n) => n.midi);
  const last = notes[LENGTH - 1];
  return midis.every((midi) => melodyEngine.DEGREE_OF[mode][phraseEngine.pcOf(midi - tonic)] != null)
    && Math.max(...midis) - Math.min(...midis) <= OCTAVE
    && new Set(midis).size >= MIN_PITCHES
    && last.at + last.beats <= MAX_SPAN
    && notes.slice(1).every((n, i) => {
      const gap = n.at - notes[i].at - notes[i].beats;
      return gap >= 0 && gap <= MAX_REST;
    });
}

const keysIn = (grade, mode) => buildTasks.gradeKeys(grade).filter((k) => k.mode === mode);
const pieces = (grade) => excerpts.matching("key", (ex) => keysIn(grade, ex.facts.key.mode).length > 0 && suits(ex));

function build(grade, piece) {
  const from = piece.facts.key;
  const tonic = M.pitchClass(from.key);
  // How far up each key of the grade is, in semitones; the piece's own is 0.
  const up = (k) => (M.pitchClass(k.key) - tonic + OCTAVE) % OCTAVE;
  const near = (k) => Math.min(up(k), OCTAVE - up(k));
  const { key, mode } = keysIn(grade, from.mode).sort((a, b) => near(a) - near(b))[0];
  const raw = opening(piece);
  const lowest = Math.min(...raw.map((n) => n.midi)) + up({ key });
  const shift = up({ key }) + OCTAVE * Math.ceil((LOWEST - lowest) / OCTAVE);
  const notes = raw.map((n) => ({ ...n, midi: n.midi + shift, note: phraseEngine.spellNote(n.midi + shift, key, mode) }));
  const crotchet = 60 / piece.tempo.bpm / piece.beatUnit;
  return {
    key, mode, notes,
    credit: excerpts.credit(piece, key === from.key ? "The melody line." : `The melody line, written here in ${M.prettyAccidentals(helpers.keyModeLabel({ key, mode }))}.`),
    chord: M.triad(key, mode, 1, 0, 4).map(M.spelledToMidi),
    beatSec: Math.max(Math.min(crotchet, SLOWEST), SHORTEST_NOTE / Math.min(...notes.map((n) => n.beats))),
  };
}

const api = { LENGTH, pieces, build };

export default api;
