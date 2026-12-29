// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* labs.js - deterministic models and teaching content for music labs.
 *
 * The models in this file do not touch the DOM or audio. The lab UI supplies
 * native controls, then passes their values here so calculations stay directly
 * testable and the written alternative always describes the same result.
 *
 * Default export: the module's API object.
 */
import shorthand from "./content/example-shorthand.js";
import music from "./music.js";
import staffSound from "./staff-sound.js";
import auralData from "./content/aural/data.js";

const { MULTI_BEAT, UNDER_LEVEL } = auralData;

const round = (value, places) => {
  const scale = Math.pow(10, places == null ? 2 : places);
  return Math.round(value * scale) / scale;
};
const centsBetween = (lower, upper) => 1200 * Math.log2(upper / lower);
const beatFrequency = (first, second) => Math.abs(second - first);
const stringFrequency = (lengthMetres, tensionNewtons, densityKgPerMetre) =>
  Math.sqrt(tensionNewtons / densityKgPerMetre) / (2 * lengthMetres);

const SOURCES = {
  pitch: {
    label: "UNSW Music Acoustics: frequency and pitch",
    url: "https://www.animations.physics.unsw.edu.au/jw/frequency-pitch-sound.htm",
  },
  ellis: {
    label: "Ellis and Helmholtz, On the Sensations of Tone",
    url: "https://wellcomecollection.org/works/rby988rq",
  },
  strings: {
    label: "Piano acoustics: multiple strings (Wikipedia)",
    url: "https://en.wikipedia.org/wiki/Piano_acoustics",
  },
  beats: {
    label: "OpenStax University Physics: beats",
    url: "https://openstax.org/books/university-physics-volume-1/pages/17-6-beats",
  },
  pitchReview: {
    label: "Oxenham, Pitch Perception",
    url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC3481156/",
  },
  string: {
    label: "OpenStax University Physics: standing waves",
    url: "https://openstax.org/books/university-physics-volume-1/pages/16-6-standing-waves-and-resonance",
  },
  monochord: {
    label: "Whipple Museum: the monochord",
    url: "https://www.whipplemuseum.cam.ac.uk/explore-whipple-collections/acoustics/monochord",
  },
  mersenne: {
    label: "Stanford Encyclopedia of Philosophy: Marin Mersenne",
    url: "https://plato.stanford.edu/entries/mersenne/",
  },
  streams: {
    label: "McAdams and Bregman, Hearing Musical Streams",
    url: "https://www.mcgill.ca/mpcl/files/mpcl/mcadams_1979_compmusj.pdf",
  },
  voiceLeading: {
    label: "Huron, Tone and Voice",
    url: "https://doi.org/10.1525/mp.2001.19.1.1",
  },
  parallels: {
    label: "Music Theory for the 21st-Century Classroom: objectionable parallels",
    url: "https://musictheory.pugetsound.edu/mt21c/ObjectionableParallels.html",
  },
  leadingNote: {
    label: "ChoraleGUIDE: leading notes",
    url: "https://choraleguide.com/vl-leadingnotes.php",
  },
  cadences: {
    label: "Music Theory for the 21st-Century Classroom: cadences",
    url: "https://musictheory.pugetsound.edu/mt21c/cadences.html",
  },
  fifthsHistory: {
    label: "Wikipedia: consecutive fifths",
    url: "https://en.wikipedia.org/wiki/Consecutive_fifths",
  },
  cathedrale: {
    label: "Wikipedia: La cathédrale engloutie",
    url: "https://en.wikipedia.org/wiki/La_cath%C3%A9drale_engloutie",
  },
};

// Each interval takes the lower frequency to the upper one.
const STEPS = {
  add: { label: "Add 110 Hz", from: (hz) => hz + 110 },
  octave: { label: "Octave (2:1)", from: (hz) => hz * 2 },
  fifth: { label: "Pure 5th (3:2)", from: (hz) => hz * 1.5 },
  third: { label: "Pure major 3rd (5:4)", from: (hz) => hz * 1.25 },
  pianoThird: { label: "The piano's major 3rd", from: (hz) => hz * 2 ** (4 / 12) },
  semitone: { label: "The piano's semitone", from: (hz) => hz * 2 ** (1 / 12) },
};

// Two-part phrases for the streaming lab, note against note in C major: one upper
// line, and a lower one that moves with it or mostly against it. Moving against
// it brings the lines no farther apart, so that the gap is not a second help.
const UPPER_LINE = [76, 77, 79, 77, 76, 77, 74, 76];
const LOWER_LINES = {
  together: [67, 69, 71, 69, 67, 69, 67, 72],
  opposite: [72, 69, 67, 69, 72, 69, 71, 72],
};
const lineNames = (line) => line.map((n) => music.midiToName(n)).join(" ");

// Four chords in C major for the rules lab, each [bass, tenor, alto, soprano].
// Every version keeps the first two chords. `marked` are the notes that break the rule, as
// [chord, note], and `bracket` names them on their stave.
const PASSAGES = {
  rules: { label: "By the rules", chords: ["C3 G3 E4 C5", "F2 A3 F4 C5", "G2 G3 F4 B4", "C3 G3 E4 C5"], marked: [],
    headline: "Every part goes its own way, then home",
    check: "The outer parts move in opposite directions into the third chord, and the leading note, B, rises to C.",
    heard: "It should sound settled at the end." },
  parallel: { label: "Parallel 5ths", chords: ["C3 G3 E4 C5", "F2 A3 F4 C5", "G2 B3 F4 D5", "C3 C4 E4 C5"],
    marked: [[1, "F2"], [1, "C5"], [2, "G2"], [2, "D5"]], bracket: { clef: "treble", label: "parallel 5ths" },
    headline: "The outer parts move in parallel 5ths",
    check: "F and C move up to G and D. Each pair is a 5th, ignoring the octaves between.",
    heard: "Listen for the top and bottom moving as one block." },
  leading: { label: "Leading note left hanging", chords: ["C3 G3 E4 C5", "F2 A3 F4 C5", "G2 G3 F4 B4", "C3 G3 E4 G4"],
    marked: [[2, "B4"], [3, "G4"]], bracket: { clef: "treble", label: "B falls to G" },
    headline: "The leading note falls instead of rising",
    check: "The leading note, B, is in the top part, where it is easiest to hear. It drops a 3rd to G and never reaches C.",
    heard: "Sing the C that you expected after the B." },
  ending: { label: "A different last chord", chords: ["C3 G3 E4 C5", "F2 A3 F4 C5", "G2 G3 F4 B4", "A2 C4 E4 C5"],
    marked: [[2, "G2"], [3, "A2"]], bracket: { clef: "bass", label: "G steps up to A" },
    headline: "The bass goes to A at the end",
    check: "The top part rises from B to C, but the bass steps up from G to A, so the last chord is A minor and not C major. This is an interrupted cadence.",
    heard: "It should sound as if the music has more to say." },
};
// Each chord's parts, or only its outer ones.
const partsOf = (version, outer) => PASSAGES[version].chords.map((chord) => chord.split(" ")).map((parts) => (outer ? [parts[0], parts[3]] : parts));
const PASSAGE_BEATS = [1, 1, 1, 2];

// Notes to tune a pair of strings for.
const STRING_NOTES = [
  { note: "A3", label: "A below middle C" },
  { note: "A4", label: "A above middle C" },
  { note: "A5", label: "A an octave higher" },
].map((string) => ({ ...string, hz: music.midiToFreq(music.noteToMidi(string.note)) }));

// Intervals up from A by semitones, with the note each one reaches.
const ABOVE_A = [
  ["A", "the same note"], ["Bb", "a semitone"], ["B", "a tone"], ["C", "a minor 3rd"], ["C#", "a major 3rd"], ["D", "a perfect 4th"],
  ["D#", "six semitones"], ["E", "a perfect 5th"], ["F", "a minor 6th"], ["F#", "a major 6th"], ["G", "a minor 7th"], ["G#", "a major 7th"],
];
const OPEN_A = 45; // A2, in MIDI
/** The piano note nearest `hz`: its name, how far it is from the A `from`, and how many cents off the piano's it is. */
function nearestNote(hz, from = OPEN_A) {
  const exact = music.hzToMidi(hz);
  const midi = Math.round(exact);
  const name = ABOVE_A[(midi - OPEN_A + 120) % 12][0];
  const steps = Math.abs(midi - from);
  const interval = steps && steps % 12 === 0 ? (steps === 12 ? "an octave" : "two octaves")
    : `${steps > 12 ? "an octave and " : ""}${ABOVE_A[steps % 12][1]}`;
  const cents = Math.round((exact - midi) * 100);
  return {
    midi, name, cents, note: `${name}${Math.floor(midi / 12) - 1}`,
    interval,
    offset: cents ? `${Math.abs(cents)} ${Math.abs(cents) === 1 ? "cent" : "cents"} ${cents > 0 ? "higher" : "lower"} than the piano's` : "the same as the piano's",
  };
}
// The beats that notes in time start on, in the order that a piano's two staves draw them.
const startsOf = (names) => staffSound.startsOf(shorthand.acrossStaves(shorthand.line(names.join(" "))));
const PARTIAL_LEVEL = (n) => 1 / n;

// An open string tuned to A2.
const OPEN_STRING = { cm: 120, kgPerMetre: 0.005 };
OPEN_STRING.newtons = (2 * (OPEN_STRING.cm / 100) * music.midiToFreq(OPEN_A)) ** 2 * OPEN_STRING.kgPerMetre;

function stringHeadline({ midi, name, interval, cents }) {
  if (midi !== OPEN_A) return `${music.prettyAccidentals(name)}, ${interval} ${midi > OPEN_A ? "above" : "below"} the open string`;
  return cents ? `A little ${cents > 0 ? "higher" : "lower"} than the open string` : "A, the same as the open string";
}
const speedOf = (times) => ({ 1: "as fast", 0.5: "half as fast" }[times] || `${times} times as fast`);

const definitions = [
  {
    id: "frequency-cents",
    explainer: "cents",
    title: "Frequency, ratios and cents",
    question: "Does adding the same number of hertz always make the same musical interval?",
    predictionPrompt: "Predict which setting will sound like the largest pitch step, and say why.",
    controls: [
      { id: "base", label: "Start from", type: "select", value: "45", options: [
        { value: "45", label: "Low A (110 Hz)" }, { value: "57", label: "A below middle C (220 Hz)" }, { value: "69", label: "A above middle C (440 Hz)" },
      ] },
      { id: "step", label: "Then go up by", type: "select", value: "add", options: Object.entries(STEPS).map(([value, { label }]) => ({ value, label })) },
    ],
    presetsLabel: "Compare",
    presets: [
      { label: "110 Hz + 110 Hz", values: { base: "45", step: "add" } },
      { label: "220 Hz + 110 Hz", values: { base: "57", step: "add" } },
      { label: "440 Hz + 110 Hz", values: { base: "69", step: "add" } },
      { label: "110 Hz, up an octave", values: { base: "45", step: "octave" } },
      { label: "440 Hz, up an octave", values: { base: "69", step: "octave" } },
    ],
    calculate(values) {
      const midi = Number(values.base);
      const lower = music.midiToFreq(midi);
      const upper = STEPS[values.step].from(lower);
      const cents = Math.round(centsBetween(lower, upper));
      const reached = nearestNote(upper, midi);
      const notes = [nearestNote(lower).note, reached.note];
      const name = music.prettyAccidentals(reached.name);
      return {
        headline: `A to ${name}: ${reached.interval}`,
        values: [
          ["Frequencies", `${Math.round(lower)} Hz to ${Math.round(upper)} Hz`],
          ["Difference", `${Math.round(upper - lower)} Hz`],
          ["Interval size", `${cents} cents`],
          [`This ${name}`, reached.offset],
        ],
        text: `From A at ${Math.round(lower)} hertz up to ${name} at ${Math.round(upper)} hertz is ${reached.interval}, or ${cents} cents. The difference is ${Math.round(upper - lower)} hertz.`,
        visual: { kind: "pitch-ratio", notes, midis: [midi, midi + cents / 100], cents },
        audio: { kind: "sequence", frequencies: [lower, upper], gap: 0.7, duration: 0.7, starts: startsOf(notes), beatSec: 0.7 },
      };
    },
    lenses: {
      mechanism: "Your ear compares two notes by how many times faster one vibrates than the other, not by the hertz between them. Double any frequency and you go up an octave: 110 to 220 Hz, or 440 to 880 Hz. Cents measure that. A semitone on the piano is 100 cents, and an octave is always 1,200.",
      history: "In 1885, Alexander J. Ellis helped make the cent a common unit for comparing musical scales. Researchers could describe very small differences and compare tuning systems without treating one system as the universal standard.",
      practice: "Play the first three buttons in turn. Each adds the same 110 Hz, and the interval shrinks from an octave to a 5th to a major 3rd. Then play the two octaves: the same interval, but four times as many hertz at the top.",
    },
    boundaries: {
      inferred: "Loudness and tone colour can make a note seem very slightly higher or lower than its frequency suggests.",
      convention: "Dividing the octave into twelve equal semitones is one way to tune. Other traditions divide it differently.",
    },
    sources: [SOURCES.pitch, SOURCES.ellis],
  },
  {
    id: "beating",
    explainer: "consonance",
    title: "Bring a piano string into tune",
    question: "Most piano notes have two or three strings, tuned alike. What do you hear when one of them is a little sharp?",
    predictionPrompt: "Predict what will happen to the sound as you bring the second string into tune.",
    controls: [
      { id: "base", label: "Piano note", type: "select", value: "440", options: STRING_NOTES.map(({ hz, label }) => ({ value: String(hz), label })) },
      { id: "offset", label: "Second string too high by", type: "range", min: 0, max: 12, step: 1, value: 4, unit: "Hz" },
    ],
    calculate(values) {
      const first = Number(values.base);
      const second = first + Number(values.offset);
      const beats = beatFrequency(first, second);
      return {
        headline: beats === 0 ? "In tune: the beats have gone" : `${round(beats, 1)} beat${beats === 1 ? "" : "s"} per second`,
        values: [
          ["First string", `${round(first, 1)} Hz`],
          ["Second string", `${round(second, 1)} Hz`],
        ],
        text: beats === 0
          ? `Both strings vibrate ${round(first, 1)} times a second, so they sound as one steady note.`
          : `The strings vibrate ${round(first, 1)} and ${round(second, 1)} times a second. Together, they make ${round(beats, 1)} loudness peak${beats === 1 ? "" : "s"} each second.`,
        visual: { kind: "beats", note: STRING_NOTES.find(({ hz }) => hz === first).note, beats },
        audio: { kind: "chord", slides: true, frequencies: [first, second], duration: 12 },
      };
    },
    lenses: {
      mechanism: "When two strings are nearly in tune, their waves sometimes line up and sometimes work against each other. The note grows louder and softer in a steady pulse. The number of pulses each second equals the difference between the frequencies. For example, 440 Hz and 444 Hz make four beats each second. Move the tones farther apart and you may hear roughness or two separate pitches instead of clear beats.",
      history: "Musicians have used beats to tune instruments for centuries. As two notes approach a unison, the beats slow down. A tuner can hear this change without an electronic display. Researchers in the nineteenth century also linked beating with roughness. Today, researchers know that roughness is only one part of musical consonance.",
      practice: "Press play, then move the second string slowly down while it sounds. The beats slow down as it comes into tune, and stop when the two strings match. A piano tuner does this by ear for every note with more than one string.",
    },
    boundaries: {
      measured: "You set the two frequencies. Their difference gives the beat rate in this simple model of two equally loud, steady notes.",
      inferred: "You may hear beats, roughness, or two separate pitches. The result depends on pitch range, spacing, volume, tone colour, and your hearing.",
      convention: "Beats can help you reach a chosen tuning. They cannot tell you which tuning system musicians should choose.",
    },
    sources: [SOURCES.beats, SOURCES.strings],
  },
  {
    id: "harmonic-spectrum",
    explainer: "timbre",
    title: "Harmonics and the missing fundamental",
    question: "Can a note keep its pitch if you take away its lowest part?",
    predictionPrompt: "Predict whether removing the fundamental will change the pitch, the tone colour, both, or neither.",
    controls: [
      {
        id: "fundamental", label: "Note", type: "select", value: "57",
        options: [{ value: "45", label: "Low A (110 Hz)" }, { value: "57", label: "A below middle C (220 Hz)" }],
      },
      {
        id: "spectrum", label: "Harmonics you hear", type: "select", value: "full",
        options: [
          { value: "full", label: "All six" },
          { value: "missing", label: "All but the lowest" },
          { value: "odd", label: "Only 1, 3 and 5" },
          { value: "one", label: "Only the lowest" },
        ],
      },
    ],
    presetsLabel: "Compare",
    presets: [
      { label: "1. All six", values: { spectrum: "full" } },
      { label: "2. Lowest taken out", values: { spectrum: "missing" } },
      { label: "3. Only 1, 3 and 5", values: { spectrum: "odd" } },
      { label: "4. Only the lowest", values: { spectrum: "one" } },
    ],
    calculate(values) {
      const midi = Number(values.fundamental);
      const fundamental = music.midiToFreq(midi);
      const partialNumbers = { full: [1, 2, 3, 4, 5, 6], missing: [2, 3, 4, 5, 6], odd: [1, 3, 5], one: [1] }[values.spectrum];
      const frequencies = partialNumbers.map((n) => fundamental * n);
      const missing = !partialNumbers.includes(1);
      const harmonics = [1, 2, 3, 4, 5, 6].map((n) => nearestNote(fundamental * n).note);
      const chord = partialNumbers.map((n) => harmonics[n - 1]).join("+");
      return {
        headline: missing ? `Nothing sounds at ${fundamental} Hz. Is it still an A?` : `An A, from ${partialNumbers.length === 1 ? "one harmonic" : `${partialNumbers.length} harmonics`}`,
        values: [],
        text: `You are hearing harmonics ${partialNumbers.join(", ")}, at ${frequencies.join(", ")} hertz.${missing ? ` ${fundamental} hertz itself is missing.` : ""}`,
        visual: { kind: "spectrum", notes: harmonics, fundamental, partialNumbers, level: PARTIAL_LEVEL },
        audio: { kind: "chord", frequencies, duration: 2.4, type: "sine", levels: partialNumbers.map(PARTIAL_LEVEL), starts: startsOf([chord]), beatSec: 1 },
      };
    },
    lenses: {
      mechanism: "One note on an instrument is many frequencies at once. These are its harmonics: 1, 2, 3 and more times the lowest. How loud each one is gives the note its colour. Take the lowest one out and you usually still hear the same note, because your ear works out the pitch from the pattern of the rest.",
      history: "In the nineteenth century, Hermann von Helmholtz used resonators to pick out separate frequencies inside a complex tone. In the twentieth century, J. F. Schouten and others studied why listeners hear a missing fundamental. Researchers now use several explanations based on the frequencies and timing in a sound.",
      practice: "Play 1, then 2. Is it the same note? What happened to its colour? Then try 3, which has a hollower sound, a little like a clarinet's low notes.",
    },
    boundaries: {
      inferred: "What you hear also depends on your speakers. A phone or tablet plays very low sounds faintly, so headphones help.",
      convention: "Words such as bright, hollow or thin are descriptions that musicians have agreed on, not measurements.",
    },
    sources: [SOURCES.pitchReview],
  },
  {
    id: "string-pitch",
    explainer: "monochord",
    title: "Shorten it, tighten it",
    question: "Which raises a string's note more: halving its length, or doubling its tension?",
    predictionPrompt: "Decide before you touch anything. Where would you put your finger to raise the note an octave?",
    resultInWords: true,
    controls: [
      { id: "length", label: "Vibrating length", type: "range", min: 60, max: 120, step: 1, value: 80, unit: "cm" },
      { id: "tension", label: "How tight", type: "select", value: "1", options: [{ value: "1", label: "Tuned to A" }, { value: "2", label: "Twice as tight" }, { value: "4", label: "Four times as tight" }] },
      { id: "weight", label: "How heavy", type: "select", value: "1", options: [{ value: "1", label: "A thin string" }, { value: "2", label: "Twice as heavy" }, { value: "4", label: "Four times as heavy" }] },
    ],
    presetsLabel: "Press the string and hear the open note, then the new one",
    presets: [
      { label: "Half", length: 60 }, { label: "Two-thirds", length: 80 }, { label: "Three-quarters", length: 90 }, { label: "Four-fifths", length: 96 },
    ].map(({ label, length }) => ({ label, values: { length: String(length), tension: "1", weight: "1" } })),
    calculate(values) {
      const share = Number(values.length) / OPEN_STRING.cm;
      const open = music.midiToFreq(OPEN_A);
      const frequency = stringFrequency(Number(values.length) / 100, OPEN_STRING.newtons * Number(values.tension), OPEN_STRING.kgPerMetre * Number(values.weight));
      const reached = nearestNote(frequency);
      const notes = [nearestNote(open).note, reached.note];
      const name = music.prettyAccidentals(reached.name);
      return {
        headline: stringHeadline(reached),
        values: [
          ["Frequency", `${Math.round(frequency)} Hz`],
          ["Open string", `${open} Hz`],
        ],
        text: `This string vibrates ${speedOf(round(frequency / open, 2))} as the open string.${reached.cents ? ` Its ${name} is ${reached.offset}.` : ""}`,
        visual: { kind: "string", notes, share, label: `${Math.round(share * 100)}% of the string is vibrating.` },
        audio: { kind: "sequence", frequencies: [open, frequency], gap: 0.9, duration: 0.9, type: "string", starts: startsOf(notes), beatSec: 0.9 },
      };
    },
    lenses: {
      mechanism: "Length, tension and weight set a string's note. Halve the length and it vibrates twice as fast, an octave higher. Two-thirds gives a 5th, three-quarters a 4th and four-fifths a major 3rd. Tension does less: a string has to be four times as tight to rise an octave. A heavier string sounds lower, which is why a piano's bass strings are wound with copper.",
      history: "Ancient Greek scholars used the monochord, a single string with a movable bridge, to connect string lengths with musical intervals. A later story credits Pythagoras, but no account from his lifetime confirms it. In 1636, Marin Mersenne published experiments on frequency, string length, tension and weight.",
      practice: "Press the string at each fraction and name the interval before you look. Violinists and guitarists do this with a finger, and the part between the finger and the bridge is what sounds. Then go back to the full length and make the string tighter instead.",
    },
    boundaries: {
      inferred: "Real strings are a little stiff, and the ends that hold them give slightly, so their notes differ a little from these.",
      convention: "Calling this note A, and tuning it to 110 Hz, is something musicians agreed on.",
    },
    sources: [SOURCES.string, SOURCES.monochord, SOURCES.mersenne],
  },
  {
    id: "auditory-streaming",
    explainer: "streaming",
    usesPiano: true,
    title: "Follow one line of two",
    question: "What makes one line easier to follow when two sound together?",
    predictionPrompt: "Predict which will help you most: a wide gap, a softer second line, or lines that move in opposite directions.",
    controls: [
      {
        id: "follow", label: "Line to follow", type: "select", value: "lower",
        options: [
          { value: "lower", label: "Lower line" },
          { value: "upper", label: "Upper line" },
        ],
      },
      {
        id: "gap", label: "Gap between the lines", type: "select", value: "wide",
        options: [
          { value: "wide", label: "Wide" },
          { value: "close", label: "Close" },
        ],
      },
      {
        id: "other", label: "The other line", type: "select", value: "equal",
        options: [
          { value: "equal", label: "Equally loud" },
          { value: "softer", label: "Softer" },
        ],
      },
      {
        id: "movement", label: "Movement", type: "select", value: "together",
        options: [
          { value: "together", label: "Same direction" },
          { value: "opposite", label: "Mostly opposite" },
        ],
      },
      {
        id: "heard", label: "Lines you hear", type: "select", value: "both",
        options: [
          { value: "both", label: "Both lines" },
          { value: "follow", label: "Your line alone" },
        ],
      },
    ],
    presetsLabel: "Four steps, one kind of help at a time",
    presets: [
      { label: "1. Far apart", values: { gap: "wide", other: "equal", movement: "together", heard: "both" } },
      { label: "2. Other line softer", values: { gap: "close", other: "softer", movement: "together", heard: "both" } },
      { label: "3. Opposite directions", values: { gap: "close", other: "equal", movement: "opposite", heard: "both" } },
      { label: "4. No help", values: { gap: "close", other: "equal", movement: "together", heard: "both" } },
    ],
    calculate(values) {
      const lower = LOWER_LINES[values.movement].map((n) => (values.gap === "wide" ? n - 12 : n));
      const softer = values.other === "softer";
      const gap = UPPER_LINE.reduce((sum, n, i) => sum + n - lower[i], 0) / lower.length;
      const upperMoves = music.directions(UPPER_LINE);
      const same = music.directions(lower).filter((move, i) => move === upperMoves[i]).length;
      const help = [
        values.gap === "wide" && "a wide gap",
        softer && `a softer ${values.follow === "lower" ? "upper" : "lower"} line`,
        values.movement === "opposite" && "opposite movement",
      ].filter(Boolean);
      const lines = [
        { name: "upper", notes: UPPER_LINE },
        { name: "lower", notes: lower },
      ].filter(({ name }) => values.heard === "both" || values.follow === name)
        .map((line) => ({ ...line, softer: softer && line.name !== values.follow }));
      const both = lines.length > 1;
      const from = both ? 2 : 0;
      return {
        headline: help.length ? `Help: ${help.join(" + ")}` : "No help: close, equally loud, moving together",
        values: [
          ["Average gap", music.semitoneCount(Math.round(gap))],
          ["Moves in the same direction", `${same} of ${upperMoves.length}`],
          ["The other line", softer ? "Softer than yours" : "As loud as yours"],
        ],
        text: `${both ? "First you hear the note your line starts on, then both lines. " : ""}You are hearing ${lines.map(({ name, notes }) => `the ${name} line, ${lineNames(notes)}`).join(", with ")}.`,
        visual: { kind: "lines", lines: lines.map((line) => ({ ...line, yours: line.name === values.follow })) },
        audio: {
          kind: "events",
          beatSec: MULTI_BEAT,
          starts: lines.flatMap((line) => line.notes.map((_, i) => from + i)),
          events: [
            ...(both ? [{ at: 0, beats: 1, notes: [lines.find(({ name }) => name === values.follow).notes[0]] }] : []),
            ...lines.flatMap((line) => line.notes.map((n, i) => ({ at: from + i, beats: 1, notes: [n], vel: line.softer ? UNDER_LEVEL : 1 }))),
          ],
        },
      };
    },
    lenses: {
      mechanism: "Your ear sorts the notes of a texture into streams, each heard as one line. Notes that are close in pitch tend to join up, so a line that keeps to its own register is easier to follow. A clear difference in loudness also lets you choose one line over the other. Lines that move in the same direction tend to blend, and opposite movement helps to keep them separate.",
      history: "In 1973, W. J. Dowling mixed pairs of well-known tunes by alternating their notes. Listeners recognised the tunes better as their ranges moved apart, and the biggest gain came once the ranges no longer overlapped. Albert Bregman called this kind of sorting auditory scene analysis. In 2001, David Huron argued that many traditional rules for writing in parts come from the same habits of hearing.",
      practice: "Choose the line to follow, then take the four steps in order. In each one, hum your line while both play, then hear it alone to check yourself. If a step is hard, go back one. In the exam nothing is made louder for you, so finish by finding the line with both equally loud.",
    },
    boundaries: {
      measured: "You set the gap, the loudness and the movement. The upper tune never changes, and the page counts the gap and the moves from the notes it plays.",
      inferred: "Which step feels easiest depends on your experience and where you put your attention. Much of the research used notes heard in turn, so it is a guide to notes that sound together and not a full account of them.",
      convention: "Separate lines are one aim among several. Composers also write parts that are meant to blend, and styles differ in how much independence they want.",
    },
    sources: [SOURCES.streams, SOURCES.voiceLeading],
  },
  {
    id: "break-the-rules",
    resultInWords: true,
    explainer: "break-the-rules",
    usesPiano: true,
    title: "Change one thing in four chords",
    question: "What do the rules of four-part writing do for the sound?",
    predictionPrompt: "Predict which change you will notice most: parallel 5ths, a leading note that does not rise, or a different last chord.",
    controls: [
      { id: "version", label: "Version", type: "select", presetsOnly: true, value: "rules",
        options: Object.keys(PASSAGES).map((value) => ({ value, label: PASSAGES[value].label })) },
      {
        id: "heard", label: "Parts you hear", type: "select", value: "all",
        options: [
          { value: "all", label: "All four parts" },
          { value: "outer", label: "Top and bottom only" },
        ],
      },
    ],
    presetsLabel: "Keep the rules, then break one at a time",
    presets: Object.keys(PASSAGES).map((version, i) => ({ label: `${i + 1}. ${PASSAGES[version].label}`, values: { version } })),
    calculate(values) {
      const passage = PASSAGES[values.version];
      const chords = partsOf(values.version, values.heard === "outer");
      const at = (i) => PASSAGE_BEATS.slice(0, i).reduce((sum, beats) => sum + beats, 0);
      return {
        headline: passage.headline,
        values: [],
        text: `${passage.check} ${passage.heard}`,
        visual: { kind: "chords", chords, beats: PASSAGE_BEATS, marked: passage.marked, bracket: passage.bracket },
        audio: { kind: "events", beatSec: 0.9, starts: [0, 1].flatMap(() => chords.map((_, i) => at(i))), events: chords.map((parts, i) => ({ at: at(i), beats: PASSAGE_BEATS[i], notes: parts.map(music.noteToMidi) })) },
      };
    },
    lenses: {
      mechanism: "Each rule protects something you can hear. Two notes a perfect 5th apart blend so well that when both move the same way by the same distance, two parts can sound like one. The leading note is a semitone below the key note and most naturally rises to it, so a tune that drops away from it can leave you waiting. The key chord at the end is what makes a phrase sound complete.",
      history: "Around 1300, the theorist Johannes de Garlandia banned parallel 5ths, the first theorist known to do so, although singing in 5ths had been common before then. Composers from the Renaissance to the Romantic period mostly avoided them. In 1910, Claude Debussy opened his piano prelude La cathédrale engloutie (The Sunken Cathedral) with parallel 5ths.",
      practice: "Play the first version until you could sing its top part. Then take each broken version in turn, and choose top and bottom only if the change is hard to hear. Say what you noticed before you read the result.",
    },
    boundaries: {
      inferred: "How strong each effect sounds depends on what you are used to. If you know a lot of rock music, whose power chords often move in parallel 5ths, they may not sound odd at all.",
      convention: "These are the habits of one style, and exams that ask for four-part harmony expect them. Even there they bend: a leading note may fall to the 5th of the key chord at a cadence, most often in a middle part, and an interrupted cadence is a normal way to surprise the listener.",
    },
    sources: [SOURCES.parallels, SOURCES.leadingNote, SOURCES.cadences, SOURCES.fifthsHistory, SOURCES.cathedrale],
  },
];

const byId = (id) => definitions.find((lab) => lab.id === id) || null;
const forExplainer = (explainerId) => definitions.filter((lab) => lab.explainer === explainerId);

const api = {
  definitions, byId, forExplainer,
  round, centsBetween, beatFrequency, stringFrequency,
};

export default api;
