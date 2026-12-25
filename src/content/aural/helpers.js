/* content/aural/helpers.js - authoring helpers for the aural tasks.
 *
 * Staff and sung-target builders for mic tasks, the rhythm-accent builders,
 * playback of several lines together, and the aural answer-choice shuffler.
 */
import music from "../../music.js";
import notation from "../../notation.js";
import audio from "../../audio.js";
import melodyEngine from "./melody-engine.js";
import phraseEngine from "./phrase-engine.js";
import RM from "../../rhythm-model.js";
import auralData from "./data.js";

const { BEAT_NAMES, MULTI_BEAT } = auralData;

function auralGen() { return melodyEngine; }

// A melody for a spec with `metres`: one metre is chosen and the rhythm drawn
// bar by bar from the phrase engine's tune rhythms.
function metredMelody(rng, spec) {
  const metre = rng.pick(spec.metres);
  const rhythms = phraseEngine.barRhythms(rng, metre, spec.bars);
  const { beatsPerBar } = phraseEngine.METRES[metre];
  return Object.assign(melodyEngine.generateMelody(rng, Object.assign({}, spec, { rhythms, beatsPerBar })), { metre });
}

// How far from the middle line a note may be, in steps, with two ledger lines.
const TWO_LEDGER_LINES = 9;

// Notes on a staff, in the treble clef unless one is so low that it needs more
// than two ledger lines.
function sequenceStaff(notes) {
  const clef = notes.some((n) => notation.middleLine("treble") - music.diatonic(n) > TWO_LEDGER_LINES) ? "bass" : "treble";
  return `<div class="staff-wrap">${notation.staffHTML({ clef, notes, accidentals: "each" })}</div>`;
}
// `notes` (a melody's own, or a line that goes with it) spelled in its key.
function spellMelody(melody, notes = melody.notes) {
  return notes.map((midi) => phraseEngine.spellNote(midi, melody.key, melody.mode));
}

// Written value of a duration in crotchet beats.
const NOTE_VALUE = { 0.5: { duration: "8" }, 1: { duration: "q" }, 1.5: { duration: "q", dots: 1 },
  2: { duration: "h" }, 3: { duration: "h", dots: 1 }, 4: { duration: "w" } };

// The rhythm of a metred melody written out: each note's value, its bar
// lines, and its beams.
function writtenRhythm(melody, notes) {
  const written = notes.map((note, i) => Object.assign({}, note, NOTE_VALUE[melody.durations[i]]));
  const timeSignature = melody.metre;
  const barlines = RM.expectedBarlines({ timeSignature, events: written });
  return { notes: written, timeSignature, barlines, beams: RM.barBeams({ timeSignature, events: written, barlines }), endBar: "final" };
}

function sightSingNotation(melody) {
  const notes = spellMelody(melody);
  return Object.assign({
    clefs: ["treble", "bass"],
    accidentals: "bar",
    notes: notes,
    keySignature: music.keySignature(melody.key, melody.mode),
  }, melody.metre ? writtenRhythm(melody, notes) : null);
}

// A low voice reads sight-singing in bass clef and sings it an octave below
// the treble-clef line.
const OCTAVES_BELOW_TREBLE = { treble: 0, bass: 1 };

// A sight-singing line in each clef it may be read in, with that reading's
// written notes and sung targets. ui/quiz/mic-sequence.js sets `clef` when the
// learner chooses; staff() is the line as printed in that clef, and inRegister()
// moves the music played around it into the singer's register.
function clefReadings(melody) {
  const written = sightSingNotation(melody);
  const byClef = {};
  written.clefs.forEach(function (clef) {
    const down = OCTAVES_BELOW_TREBLE[clef];
    const notes = down
      ? written.notes.map((note) => Object.assign({}, note, music.transpose(note, 1 + 7 * down, "perfect", -1)))
      : written.notes;
    byClef[clef] = { notes, targets: makeSequenceTargets(notes) };
  });
  const reading = {
    written,
    byClef,
    clef: written.clefs[0],
    staff: function () {
      return Object.assign({}, written, { clefs: undefined, clef: reading.clef, notes: byClef[reading.clef].notes });
    },
    inRegister: (midi) => midi - 12 * OCTAVES_BELOW_TREBLE[reading.clef],
  };
  return reading;
}

// A lead (see leadFor) that sounds in the register of the chosen reading.
function readingLead(lead, reading) {
  return {
    beats: lead.beats,
    beatSec: lead.beatSec,
    get chord() { return lead.chord.map(reading.inRegister); },
    get note() { return lead.note == null ? null : reading.inRegister(lead.note); },
  };
}

// The tonic chord of a melody's key in root position, as MIDI numbers, with
// its root at the melody's tonic.
function tonicChordOf(melody) {
  const notes = music.triad(melody.key, melody.mode, 1, 0, 4).map(music.spelledToMidi);
  const shift = melody.tonicMidi - notes[0];
  return notes.map((n) => n + shift);
}

// What an examiner plays before a sung test: the key chord, the starting
// note, and a count-in of `beats` beats `beatSec` apart. ui/quiz/lead-in.js
// plays it before the question's own music.
function leadFor(melody, start, beats, beatSec) {
  return { chord: tonicChordOf(melody), note: start, beats: beats || 0, beatSec: beatSec || 0.5 };
}

const LEAD_CHORD_SEC = 1.2;
const LEAD_NOTE_SEC = 1.0;
const LEAD_GAP_SEC = 0.3;
const TICK_MIDI = 96;

// A lead's sound as audio.events entries timed in seconds, and when the music
// after it should start. There is no click sound, so the count-in is high piano
// ticks with the first beat of each bar louder.
function leadSound(lead) {
  const list = [];
  let t = 0;
  if (lead.chord && lead.chord.length) {
    list.push({ at: t, beats: LEAD_CHORD_SEC, notes: lead.chord, vel: 0.6, sound: 1 });
    t += LEAD_CHORD_SEC + LEAD_GAP_SEC;
  }
  if (Number.isFinite(lead.note)) {
    list.push({ at: t, beats: LEAD_NOTE_SEC, notes: [lead.note], vel: 0.6, sound: 1 });
    t += LEAD_NOTE_SEC + LEAD_GAP_SEC;
  }
  const beats = lead.beats || 0;
  const beatSec = lead.beatSec || 0.5;
  const perBar = Math.max(1, beats / 2);
  for (let i = 0; i < beats; i++) {
    list.push({ at: t + i * beatSec, beats: 0.12, notes: [TICK_MIDI], vel: i % perBar === 0 ? 0.7 : 0.4, sound: 1 });
  }
  t += beats * beatSec;
  return { list, ms: Math.round(t * 1000) };
}

function keyModeLabel(melody) {
  return `${melody.key} ${melody.mode}`;
}

// Draws from the rng differently from the shared choices() in
// content/helpers.js, so it is kept apart: a seed then rebuilds the same
// aural question.
function choices(rng, correct, distractors, n) {
  n = n || 4;
  const pool = rng.shuffle([...new Set(distractors)].filter((d) => d !== correct));
  return rng.shuffle([correct, ...pool.slice(0, n - 1)]);
}

// The targets of a sequence micTask, one per spelled note:
// { midi, name, pitchName, octave }. ui/quiz/mic-sequence.js uses midi and name
// for pitch comparison and labels, and pitchName (no octave) to name a note any octave of which will do.
function makeSequenceTargets(spelledNotes) {
  return spelledNotes.map(function (spelled) {
    const pitchName = music.spelledName(spelled);
    return { midi: music.spelledToMidi(spelled), name: pitchName + spelled.octave, pitchName, octave: spelled.octave };
  });
}

function melodyUsesFlats(melody) {
  return music.keyUsesFlats(melody.key, melody.mode);
}

// --- Rhythm patterns ------------------------------------------------------

const ON_ONE_LINE = { letter: "B", accidental: 0, octave: 4 };

// Bars of note lengths, in crotchets, as a staff of one repeated note. `namesTime` is
// false where the time signature would answer a question.
function rhythmStaff(timeSignature, bars, namesTime = true) {
  const durations = bars.flat();
  const written = writtenRhythm({ metre: timeSignature, durations }, durations.map(() => ON_ONE_LINE));
  const label = `${namesTime ? `${timeSignature}: ` : ""}${bars.map((bar) => bar.map((d) => BEAT_NAMES[d]).join(", ")).join(", bar line, ")}`;
  return notation.staffHTML({ ...written, timeSignature: namesTime ? timeSignature : undefined, clef: "treble", hideClef: true, label });
}

// Per-note loudness for a clapped rhythm so the bar-lines are audible: the
// first note of each bar is accented, and four-time gets a lighter secondary
// accent on beat 3. `durations` is the flat (already bar-repeated) array.
function rhythmAccents(durations, beatsPerBar) {
  const vel = [];
  let beatPos = 0;
  for (let i = 0; i < durations.length; i++) {
    const inBar = ((beatPos % beatsPerBar) + beatsPerBar) % beatsPerBar;
    if (inBar < 1e-6) vel.push(1.0);
    else if (beatsPerBar === 4 && Math.abs(inBar - 2) < 1e-6) vel.push(0.66);
    else vel.push(0.4);
    beatPos += durations[i];
  }
  return vel;
}

function compoundRhythmAccents(durations) {
  const velocities = [];
  let beatPos = 0;
  durations.forEach(function (duration) {
    const inBar = ((beatPos % 3) + 3) % 3;
    if (inBar < 1e-6) velocities.push(1.0);
    else if (Math.abs(inBar - 1.5) < 1e-6) velocities.push(0.66);
    else velocities.push(0.4);
    beatPos += duration;
  });
  return velocities;
}

// Milliseconds a rhythmic phrase sounds for.
function phraseMs(durations, beatSec) {
  return durations.reduce(function (s, d) { return s + d; }, 0) * beatSec * 1000;
}

// The same plus a small buffer, used to time when the mic opens for a
// response.
function echoRespondMs(durations, beatSec) {
  return Math.round(phraseMs(durations, beatSec) + 350);
}

// micTask payload for a clap-back interaction (answer mode "clap"). The target
// rhythm plays via the question's top-level `audio` (so the match-the-notation
// fallback still hears it when no mic is available); ui/quiz/clap.js detects the clapped
// onsets and grades the inter-onset intervals against `targetIOIs` (in ms). The
// final note carries no following onset, so only the gaps between notes count.
// `others` are the note lengths of rhythms this one could be taken for.
function buildClapMicTask(durations, beatSec, beatsPerBar, others) {
  const gaps = function (lengths) { return lengths.slice(0, -1).map(function (d) { return d * beatSec * 1000; }); };
  return {
    type: "clap",
    beatsPerBar: beatsPerBar,
    bars: durations.reduce(function (sum, duration) { return sum + duration; }, 0) / beatsPerBar,
    targetIOIs: gaps(durations),
    others: others.map(gaps),
    autoPlayAndRespondMs: echoRespondMs(durations, beatSec),
  };
}

// A line of notes as score events, one after another. Each has `fields` as well.
function lineEvents(notes, durations, fields) {
  let at = 0;
  return notes.map((note, i) => {
    const event = { at, beats: durations[i], notes: [note], ...fields };
    at += durations[i];
    return event;
  });
}

// Play several note-against-note lines together with a shared rhythm. `levels`,
// when given, is each line's loudness (0-1), and a line at 0 is left out.
function playParts(lines, durations, levels, beatSec = MULTI_BEAT) {
  return function () {
    const list = lines.flatMap((line, k) => (levels && !levels[k] ? [] : lineEvents(line, durations, levels && { vel: levels[k] })));
    audio.events(list, beatSec);
  };
}

const api = { auralGen, metredMelody, sequenceStaff, spellMelody,
  clefReadings, readingLead, keyModeLabel, tonicChordOf, leadFor, leadSound, writtenRhythm, auralChoices: choices, makeSequenceTargets, melodyUsesFlats,
  rhythmStaff, rhythmAccents,
  compoundRhythmAccents, phraseMs, echoRespondMs, buildClapMicTask, lineEvents, playParts };

export default api;
