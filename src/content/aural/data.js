/* content/aural/data.js - shared tables for the aural tasks: the per-grade melody
 * specs the melody engine (content/aural/melody-engine.js) generates from, the
 * sung-pitch tolerance, MIDI pitch constants and the clap-back rhythm patterns.
 */

// Per-grade melody specs (see content/aural/melody-engine.js). These encode the exam-board
// constraints for each task so echo/memory/spot-change stimuli are generated
// fresh each time instead of being drawn from a memorisable fixed bank.

// Keys with up to three sharps or flats.
const MAJOR_KEYS_3 = ["C", "G", "D", "A", "F", "Bb", "Eb"];
const MINOR_KEYS_3 = ["A", "E", "B", "F#", "D", "G", "C"];

// Grade 6-8 sight-singing is counted in and accompanied, so it is a metred
// melody: four bars in a simple metre, rhythm drawn from the phrase engine.
const SIGHT_SING_METRED = { metres: ["2/4", "3/4", "4/4"], bars: 4, startsOn: "free", endsOn: "tonicChord", soundsTonic: true };
const SIGHT_SING_78 = {
  ...SIGHT_SING_METRED,
  keys: ["C", "G", "D", "A", "E", "F", "Bb", "Eb", "Ab"],
  minorKeys: ["A", "E", "B", "F#", "C#", "D", "G", "C", "F"],
  mode: "either",
  range: { above: 4, below: 3 },
  maxLeap: 3,
};

// Grades 7-8 ask for closer tuning than the sing grader's default, in
// semitones either side of the target.
const SING_TOLERANCE_ADVANCED = 0.4;

// One-bar rhythms by the number of crotchet beats in a bar, for the phrases sung
// back, compared or remembered. A bar of quavers and longer notes has every note
// of a crotchet or more on a beat.
const PLAIN_BARS = {
  2: [[1, 1], [2], [0.5, 0.5, 1]],
  3: [[1, 1, 1], [2, 1], [1, 2], [0.5, 0.5, 1, 1]],
  4: [[1, 1, 1, 1], [2, 1, 1], [1, 1, 2], [2, 2], [0.5, 0.5, 1, 2]],
};
const DOTTED_BARS = {
  2: [...PLAIN_BARS[2], [1.5, 0.5], [1, 0.5, 0.5]],
  3: [...PLAIN_BARS[3], [1.5, 0.5, 1], [1, 0.5, 0.5, 1]],
  4: [...PLAIN_BARS[4], [1.5, 0.5, 1, 1], [1.5, 0.5, 2], [1, 0.5, 0.5, 2]],
};
// Bars for a phrase whose rhythm may change. In most of them a note can only be
// lengthened or only be shortened, so a phrase needs one of each kind.
const CHANGE_BARS = {
  2: [[1, 1], [1.5, 0.5], [0.5, 0.5, 1], [2]],
  3: [[1, 1, 1], [2, 1], [1.5, 0.5, 1], [1, 2]],
  4: [[1, 1, 1, 1], [2, 1, 1], [1.5, 0.5, 2], [1, 1, 2], [1.5, 0.5, 1, 1]],
};

// The octave around the tonic, and the one above it.
const OCTAVE_RANGES = [{ above: 4, below: 3 }, { above: 7, below: 0 }];

const MAJOR = { keys: MAJOR_KEYS_3, mode: "major" };
const EITHER_MODE = { keys: MAJOR_KEYS_3, minorKeys: MINOR_KEYS_3, mode: "either" };
const FROM_TONIC = { startsOn: "tonic", endsOn: "free" };
// Grade 3's echoes are given a starting note, which is not said to be the tonic.
const FROM_A_CHORD_NOTE = { startsOn: ["tonic", "mediant", "dominant"], endsOn: "free" };
const TO_TONIC = { startsOn: ["tonic", "mediant", "dominant"], endsOn: "tonic", soundsThird: true };
const FROM_MEMORY = { ...EITHER_MODE, ...TO_TONIC, ranges: OCTAVE_RANGES, bars: 4, maxLeap: 4 };

const MELODY_SPECS = {
  initEcho: { ...MAJOR, ...FROM_TONIC, range: { above: 2, below: 0 }, bars: 1, maxLeap: 2,
    rhythmsByMetre: { 4: [[1, 1, 1, 1], [2, 1, 1], [1, 1, 2]] } },
  g1Echo: { ...MAJOR, ...FROM_TONIC, range: { above: 2, below: 0 }, bars: 2, maxLeap: 2,
    rhythmsByMetre: PLAIN_BARS, noteCount: [4, 6] },
  g2Echo: { ...MAJOR, ...FROM_TONIC, range: { above: 4, below: 0 }, bars: 2, maxLeap: 2,
    rhythmsByMetre: PLAIN_BARS, noteCount: [5, 7], reaches: { degree: 4, chance: 0.75 } },
  g3Echo: { ...EITHER_MODE, ...FROM_A_CHORD_NOTE, range: { above: 4, below: 3 }, bars: 2, maxLeap: 4,
    rhythmsByMetre: DOTTED_BARS, noteCount: [5, 8], spans: { degrees: 4, chance: 0.5 } },
  // Melodies from memory: a step up at Grade 5 in length, time and compass.
  g4Memory: { ...FROM_MEMORY, rhythmsByMetre: { 2: DOTTED_BARS[2], 3: DOTTED_BARS[3] }, noteCount: [7, 9], spans: { degrees: 5, chance: 0.5 } },
  g5Memory: { ...FROM_MEMORY, rhythmsByMetre: DOTTED_BARS, noteCount: [9, 12], spans: { degrees: 5, chance: 0.8 } },
  g1Change: { ...MAJOR, ...FROM_TONIC, range: { above: 4, below: 0 }, bars: 2, maxLeap: 2,
    rhythmsByMetre: PLAIN_BARS, noteCount: [4, 7] },
  // Two bars of two time have too few rhythms that can change either way.
  g2Change: { ...MAJOR, ...FROM_TONIC, range: { above: 4, below: 0 }, bars: 2, maxLeap: 2,
    rhythmsByMetre: { 3: CHANGE_BARS[3], 4: CHANGE_BARS[4] }, noteCount: [5, 8] },
  g3Change: { ...EITHER_MODE, ...FROM_TONIC, range: { above: 4, below: 3 }, bars: 4, maxLeap: 2,
    rhythmsByMetre: { 2: CHANGE_BARS[2], 3: CHANGE_BARS[3] }, noteCount: [7, 11] },
  // Grade 4 and 5 sight-singing is in free time, so one even bar stands for
  // the notes; the leap is Grade 5's single exception to its 3rd limit.
  g4SightSing: { keys: ["C", "F", "G"], mode: "major", range: { above: 2, below: 2 }, bars: 1, beatsPerBar: 5, rhythmPalette: [[1, 1, 1, 1, 1]], maxLeap: 2, startsOn: "tonic", endsOn: "tonic" },
  g5SightSing: { keys: ["C", "F", "G", "D", "Bb"], mode: "major", range: { above: 4, below: 3 }, bars: 1, beatsPerBar: 6, rhythmPalette: [[1, 1, 1, 1, 1, 1]], maxLeap: 2, startsOn: "tonic", endsOn: "tonic", leap: { from: -3, to: 0, chance: 0.5 } },
  g6SightSing: { ...SIGHT_SING_78, keys: MAJOR_KEYS_3, minorKeys: MINOR_KEYS_3 },
  g7SightSing: SIGHT_SING_78,
  g8SightSing: SIGHT_SING_78,
};

// --- Musical constants ---------------------------------------------------

const MIDI = {
  C3: 48, D3: 50, E3: 52, F3: 53, G3: 55, A3: 57, B3: 59,
  C4: 60, D4: 62, E4: 64, F4: 65, G4: 67, A4: 69, B4: 71,
  C5: 72, D5: 74, E5: 76, F5: 77, G5: 79, A5: 81, B5: 83,
};

// --- Rhythm (note values) -----------------------------------------------
// Durations are in beats (1 = crotchet, 0.5 = quaver, 1.5 = dotted
// crotchet, 2 = minim). Used anywhere a phrase needs real mixed note
// values instead of an isochronous pulse.

const BEAT_NAMES = { 0.5: "quaver", 1: "crotchet", 1.5: "dotted crotchet", 2: "minim" };

// One-bar rhythm patterns (beats sum to the time signature) for the Grade 4+
// clap-back and metre tasks, played on a single repeated pitch since a
// clapped rhythm carries no pitch information.
const CLAP_RHYTHM_PATTERNS = {
  2: [[1, 1], [0.5, 0.5, 1], [1, 0.5, 0.5], [1.5, 0.5]],
  3: [[1, 1, 1], [2, 1], [1, 2], [0.5, 0.5, 1, 1], [1.5, 0.5, 1]],
  4: [[1, 1, 1, 1], [2, 1, 1], [1, 1, 2], [0.5, 0.5, 1, 1, 1], [2, 0.5, 0.5, 1]],
};
const CLAP_RHYTHM_PATTERNS_68 = [
  [0.5, 0.5, 0.5, 0.5, 0.5, 0.5],
  [1, 0.5, 1, 0.5],
  [1.5, 0.5, 0.5, 0.5],
  [0.5, 1, 1.5],
];

// The top line of a phrase in two or three parts (the Grade 6-8 echoes and the
// texture question), which generateParts adds the lines below to. It has the
// keys of the melody from memory. The specification sets no length.
const MULTI_PART_SPEC = { ...EITHER_MODE, ...TO_TONIC, range: { above: 4, below: 3 }, bars: 4, maxLeap: 2,
  rhythmsByMetre: { 2: DOTTED_BARS[2] }, noteCount: [6, 8], spans: { degrees: 5, chance: 0.5 } };
const MULTI_BEAT = 0.55;
// How loud the other lines are when one is brought out.
const UNDER_LEVEL = 0.35;

// Periods of music, in order of time.
const PERIODS = ["Baroque", "Classical", "Romantic", "Twentieth century"];

const api = { PERIODS, SING_TOLERANCE_ADVANCED, MELODY_SPECS, MIDI, BEAT_NAMES, CLAP_RHYTHM_PATTERNS,
  CLAP_RHYTHM_PATTERNS_68, MULTI_PART_SPEC, MULTI_BEAT, UNDER_LEVEL };

export default api;
