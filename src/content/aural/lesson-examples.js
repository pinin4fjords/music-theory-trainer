/* content/aural/lesson-examples.js - what each aural exam lesson lets the
 * learner hear.
 *
 * EXAMPLES maps a topic id to examples of the shape lesson-examples.js has.
 * Those here are performed: dynamics, touch, tempo and accents are in the sound,
 * and most come in sets that differ in one thing, to be heard side by side. The
 * ear-training topics have examples of their own (generators/ear-training.js).
 *
 * Default export: the module's API object.
 *   EXAMPLES
 */
import M from "../../music.js";
import RM from "../../rhythm-model.js";
import staffSound from "../../staff-sound.js";
import shorthand from "../example-shorthand.js";
import helpers from "./helpers.js";
import performance from "./performance.js";

const { line, above, treble, bass, inKey, grand } = shorthand;
const { leadSound } = helpers;

const MODERATE = { tempo: { bpm: 100 } };

// An example whose stave is performed as `perf` asks (see performance.js). The
// lower stave of a pair accompanies the upper one.
function played(caption, spec, perf = {}) {
  const staves = spec.staves || [spec];
  const { bar, beat } = RM.metre(staves[0].timeSignature || "4/4");
  const events = staves.flatMap((stave, i) => staffSound.soundOf(stave).map((e) => ({ ...e, voice: i ? "bass" : "melody" })));
  const score = { beatsPerBar: bar / beat, beatUnit: beat / RM.TICKS_PER_CROTCHET, events };
  return { caption, spec, sound: performance.render(score, { ...MODERATE, ...perf }), beatSec: 1 };
}

// The same after what an examiner plays first: `lead` as leadFor has it, its notes written.
function afterLead(shown, { chord = null, note = null, bars = 0, beats = 4, beatSec = 0.6 }) {
  const midis = (text) => [].concat(line(text)[0]).map(M.spelledToMidi);
  const { list, ms } = leadSound({ chord: chord && midis(chord), note: note && midis(note)[0], beats: bars * beats, beatSec });
  return { ...shown, sound: [...list, ...shown.sound.map((e) => ({ ...e, at: e.at + ms / 1000 }))] };
}

const range = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
const onNotes = (notes, at, fields) => notes.map((n, i) => (at.includes(i) ? { ...n, ...fields } : n));
const time = (timeSignature, barlines, extra) => ({ timeSignature, barlines, accidentals: "bar", endBar: "final", ...extra });
const COMMON = "4/4";

// --- Metre -----------------------------------------------------------------

const counted = (caption, metre, [upper, counts, barlines, beams = undefined], [lower, lowerBars], perf) => played(caption,
  grand(treble(above(line(upper), counts), time(metre, barlines, { beams })), bass(line(lower), time(metre, lowerBars))), { articulation: "detached", ...perf });

const IN_TWO = counted("<b>Two time</b>: every other beat is strong. Count ONE two.", "2/4",
  ["C5 G4 A4:8 B4:8 C5 B4 D5 C5:h", [1, 2, 1, null, 2, 1, 2, "1 2"], [1, 4, 6], [[2, 3]]],
  ["C3 E3+G3 F3 A3+C4 G2 F3+B3 C3:h", [1, 3, 5]]);
const IN_THREE = counted("The same tune in <b>three time</b>: two lighter beats follow each strong one. Count ONE two three.", "3/4",
  ["C5:h G4 A4 B4 C5 B4:h D5 C5:h.", ["1 2", 3, 1, 2, 3, "1 2", 3, "1 2 3"], [1, 4, 6]],
  ["C3 E3+G3 E3+G3 F3 A3+C4 A3+C4 G2 F3+B3 F3+B3 C3:h.", [2, 5, 8]]);
const IN_FOUR = counted("The same tune in <b>four time</b>: beat 3 has a lighter stress of its own. Count ONE two THREE four.", COMMON,
  ["C5:h G4 G4 A4 B4 C5:h B4:h D5:h C5:w", ["1 2", 3, 4, 1, 2, "3 4", "1 2", "3 4", "1 2 3 4"], [2, 5, 7]],
  ["C3 E3+G3 G2 E3+G3 F3 A3+C4 C3 A3+C4 G2 F3+B3 G2 F3+B3 C3:w", [3, 7, 11]]);
const EACH_IN_TWO = counted("<b>2/4</b>: two beats in a bar, and each divides into <b>two</b>.", "2/4",
  ["C5:8 B4:8 A4:8 B4:8 C5 G4 A4:8 B4:8 C5:8 D5:8 C5:h", [1, "and", 2, "and", 1, 2, 1, "and", 2, "and", "1 2"], [3, 5, 9], [[0, 1], [2, 3], [6, 7], [8, 9]]],
  ["C3 E3+G3 C3 E3+G3 F3 G2 C3:h", [1, 3, 5]], { tempo: { bpm: 72 } });
const EACH_IN_THREE = counted("<b>6/8</b>: still two beats in a bar, but each divides into <b>three</b>, so it lilts.", "6/8",
  ["C5:8 B4:8 A4:8 B4:8 A4:8 B4:8 C5:q. G4:q. A4:8 B4:8 C5:8 D5:8 C5:8 B4:8 C5:h.", [1, "and", "a", 2, "and", "a", 1, 2, 1, "and", "a", 2, "and", "a", "1 2"],
    [5, 7, 13], [[0, 2], [3, 5], [8, 10], [11, 13]]],
  ["C3:q. E3+G3:q. C3:q. E3+G3:q. A3:q. G2:q. C3:h.", [1, 3, 5]], { tempo: { bpm: 72 } });

const PULSE = played("The upper stave is the tune, and the lower one is the <b>pulse</b> you clap. It keeps going evenly while the tune's notes get longer and shorter.",
  grand(treble(line("C5 G4 A4:8 B4:8 C5 B4 D5 C5:h"), time("2/4", [1, 4, 6], { beams: [[2, 3]] })), bass(line("C3 C3 C3 C3 C3 C3 C3 C3"), time("2/4", [1, 3, 5]))),
  { articulation: "detached", voices: { bass: 0.9 } });

// --- Clapping a rhythm back ------------------------------------------------

const RHYTHM = "h q 8 8 q q";
const rhythmOn = (pitches, texts) => treble(above(line(RHYTHM.split(" ").map((d, i) => `${pitches[i % pitches.length]}:${d}`).join(" ")), texts || []),
  time("3/4", [1], { beams: [[2, 3]] }));
const TUNE_TO_CLAP = played("A short tune. Listen to which notes are <b>long</b> and which are <b>short</b>.", rhythmOn(["C5", "G4", "A4", "B4", "D5", "C5"], ["long"]));
const RHYTHM_ALONE = played("The <b>rhythm</b> you clap: the same long and short notes, with a little weight on the first of each bar.", rhythmOn(["B4"]), { articulation: "staccato" });

// --- Echoes ----------------------------------------------------------------

const TONIC_C = "C4+E4+G4";
const LEAD_C = { chord: TONIC_C, note: "C4", bars: 2 };

// A phrase and its echo, straight on from it.
function echo(caption, text, barlines, lead, extra = {}, metre = COMMON) {
  const phrase = line(text);
  const first = above(phrase, ["listen"]);
  const n = phrase.length;
  const again = [...barlines, n - 1, ...barlines.map((b) => b + n)];
  return afterLead(played(caption, treble([...first, ...above(phrase, ["sing"])], time(metre, again, extra))), lead);
}
const FIRST_HEARD = "First comes the <b>key chord</b>, then the <b>starting note</b>, then two bars are counted. The phrase follows, and your echo comes in straight after it, in time.";

const ECHO_0 = [
  echo(FIRST_HEARD, "C4 E4 D4 C4", [], LEAD_C),
  played("This one goes <b>up</b> by step to the third note of the scale and stays there.", treble(line("C4 D4 E4:h"), time(COMMON, []))),
];
const ECHO_1 = [
  echo(FIRST_HEARD, "C4 D4 E4:h D4 E4 C4:h", [2], LEAD_C),
  played("<b>Steps</b>: each note is next door to the last.", treble(line("C4 D4 E4 D4 C4:w"), time(COMMON, [3]))),
  played("A <b>skip</b>: from the first note of the scale to the third, missing out the second.", treble(line("C4 E4 C4 E4 C4:w"), time(COMMON, [3]))),
];
const ECHO_2 = [
  echo(FIRST_HEARD, "C4 E4 G4 F4 E4 D4 C4:h", [3], LEAD_C),
  played("The new top note is the <b>5th</b> of the scale. Sing up to it from the key note: 1, 2, 3, 4, 5.",
    treble(above(line("C4 D4 E4 F4 G4:w"), [1, 2, 3, 4, 5]), time(COMMON, [3]))),
];
const A_MINOR = inKey("A", "minor");
const LEAD_A = { chord: "A4+C5+E5", note: "A4", bars: 2 };
const ECHO_3 = [
  echo(`In a <b>minor</b> key. ${FIRST_HEARD}`, "A4 B4 C5 E5 D5 B4 A4:h", [3], LEAD_A, A_MINOR),
  played("A <b>leap of a 5th</b> down and back up, the widest you will meet.", treble(line("E5 A4 E5 D5 C5 B4 A4:h"), time(COMMON, [3], A_MINOR))),
];

// --- What changed? -----------------------------------------------------------

const PHRASE = "C4 E4 G4 E4 F4 D4 C4:h";
const heardAs = (caption, text, marked, barlines = [3], extra = {}) => played(caption, treble(onNotes(line(text), marked, { mark: true }), time(COMMON, barlines, extra)));
const FIRST_PLAYING = afterLead(heardAs("The <b>first playing</b>. Before it come the <b>key chord</b>, the <b>key note</b> and two counted bars, which give you the key and the beat.", PHRASE, []), LEAD_C);
const PITCH_CHANGES = [
  heardAs("Changed near the <b>beginning</b>: the second note is a step higher.", "C4 F4 G4 E4 F4 D4 C4:h", [1]),
  heardAs("Changed near the <b>end</b>: the sixth note is a step higher.", "C4 E4 G4 E4 F4 E4 C4:h", [5]),
];
const RHYTHM_CHANGES = [
  heardAs("<b>Rhythm</b>: the second note is held <b>longer</b>, so the next comes late. The tune is the same.", "C4 E4:q. G4:8 E4 F4 D4 C4:h", [1, 2]),
  heardAs("<b>Rhythm</b>: the second note is cut <b>shorter</b>, so the next comes early. The tune is the same.", "C4 E4:8 G4:q. E4 F4 D4 C4:h", [1, 2]),
];
const HIGHER = heardAs("<b>Pitch</b>: the second note is a step <b>higher</b>. The rhythm is the same.", "C4 F4 G4 E4 F4 D4 C4:h", [1]);
const longer = (caption, text, marked) => played(caption, treble(onNotes(line(text), marked, { mark: true }), time("3/4", [2, 4, 7], A_MINOR)));
const LONGER_CHANGES = [
  afterLead(longer("A <b>longer phrase</b> in a minor key. The key chord, the key note and two counted bars come first.", "A4 C5 B4 A4:h E5 D5 C5 B4 A4:h.", []), { ...LEAD_A, beats: 3 }),
  longer("<b>Pitch</b>: one note near the beginning is a step higher.", "A4 D5 B4 A4:h E5 D5 C5 B4 A4:h.", [1]),
  longer("<b>Rhythm</b>: one note in the third bar is held longer, and the next is cut short.", "A4 C5 B4 A4:h E5 D5:q. C5:8 B4 A4:h.", [5, 6]),
];

// --- Dynamics, articulation and tempo --------------------------------------

const TUNE = "G4 C5 E5 D5 C5 A4 G4:h";
const LAST = 6;
const tune = (caption, perf, change = (notes) => notes, extra = {}) => played(caption, treble(change(line(TUNE)), time(COMMON, [3], extra)), perf);
const marked = (signs) => (notes) => notes.map((n, i) => (signs[i] ? { ...n, dynamic: signs[i] } : n));

const LOUD = tune("<b>Loud</b> (forte) all through.", { dynamics: { level: "f" } }, marked({ 0: "f" }));
const QUIET = tune("<b>Quiet</b> (piano) all through.", { dynamics: { level: "p" } }, marked({ 0: "p" }));
const SUDDEN = tune("A <b>sudden</b> change: quiet, then loud all at once in the second bar.", { dynamics: { level: "p", change: "sudden", to: "f", from: 0.5 } }, marked({ 0: "p", 4: "f" }));
const GRADUAL = tune("A <b>gradual</b> change: each note a little louder than the last.", { dynamics: { level: "pp", change: "cresc", to: "f" } },
  marked({ 0: "pp", [LAST]: "f" }), { hairpins: [[1, LAST - 1, "cresc"]] });
const SMOOTH = tune("<b>Smooth</b> (legato): each note joins the next.", { articulation: "legato" }, undefined, { slurs: [[0, LAST]] });
const DETACHED = tune("<b>Detached</b> (staccato): each note is short, with silence after it.", { articulation: "staccato" }, (notes) => onNotes(notes, range(0, LAST), { articulation: "staccato" }));

const LONG_TUNE = "C5 G4 A4 B4 C5 D5 E5 C5 D5 B4 G4 B4 C5:w";
const paced = (caption, change, text) => played(caption, treble(above(line(LONG_TUNE), [null, null, null, null, text]), time(COMMON, [3, 7, 11])),
  { tempo: { bpm: 112, change, from: 0.25, amount: 0.5 } });
const STEADY = paced("<b>Staying the same</b>: tap along, and your taps still fit at the end.", "steady");
const FASTER = paced("<b>Getting faster</b> (accelerando): each beat comes a little sooner than the last.", "accel", "accel.");
const SLOWER = paced("<b>Getting slower</b> (ritardando): each beat takes a little longer than the last.", "rit", "rit.");

const DYNAMICS = [LOUD, QUIET, SUDDEN, GRADUAL];
const ARTICULATION = [SMOOTH, DETACHED];
const TEMPO = [STEADY, FASTER, SLOWER];

// --- Tonality --------------------------------------------------------------

const inMode = (caption, third, mode) => played(caption, grand(
  treble(above(line(`C4 ${third}4 G4 ${third}4 F4 D4 C4:h`), [null, "3rd"]), time(COMMON, [3], inKey("C", mode))),
  bass(line(`C3+${third}3+G3:w G2+B3:h C3+${third}3+G3:h`), time(COMMON, [0], inKey("C", mode)))));
const TONALITY = [
  inMode("<b>Major</b>: the 3rd of the scale is four semitones above the key note.", "E", "major"),
  inMode("The same tune in the <b>minor</b>: the 3rd is a semitone lower.", "Eb", "minor"),
];

// --- Character -------------------------------------------------------------

const CHARACTER = [
  played("<b>March-like</b>: a steady, moderate two in a bar, firm and detached.", grand(
    treble(line("G4:8. G4:16 C5 E5 C5 D5:8. D5:16 B4 C5:h"), time("2/4", [2, 4, 7], { beams: [[0, 1], [5, 6]] })),
    bass(line("C3 E3+G3 C3 E3+G3 G2 D3+F3 C3:h"), time("2/4", [1, 3, 5]))), { tempo: { bpm: 100 }, articulation: "detached", dynamics: { level: "f" } }),
  played("<b>Playful</b>: quick, light and high, with short, skipping notes.", grand(
    treble(line("G5:8 E5:8 C5:8 G5:8 E5:8 C5:8 F5 D5:8 B4 G4:8 C5:h."), time("6/8", [5, 9], { beams: [[0, 2], [3, 5]] })),
    bass(line("C4+E4:q. C4+E4:q. B3+D4:q. B3+F4:q. C4+E4:h."), time("6/8", [1, 3]))), { tempo: { bpm: 104 }, articulation: "staccato", dynamics: { level: "mp" } }),
  played("<b>Songful</b>: a flowing tune, every note joined to the next, over held chords.", grand(
    treble(line("E5:h D5 C5:h G4 B4 C5 D5 C5:h."), time("3/4", [1, 3, 6], { slurs: [[0, 3], [4, 7]] })),
    bass(line("C3+G3:h. A2+C4:h. G2+F3:h. C3+E3:h."), time("3/4", [0, 1, 2]))), { tempo: { bpm: 84 }, articulation: "legato", dynamics: { level: "mp" } }),
  played("<b>Solemn</b>: slow, low and minor, with a heavy tread.", grand(
    treble(line("E4:h D4 C4 B3:h A3:h"), time(COMMON, [2], A_MINOR)),
    bass(line("A2+E3:w E2+G#3:h A2+E3:h"), time(COMMON, [0], A_MINOR))), { tempo: { bpm: 54 }, articulation: "legato", dynamics: { level: "p" } }),
];

// --- Style -------------------------------------------------------------------

const STYLE = [
  played("A <b>decorated sequence</b>: the same turning figure, a step lower each time, in a strict beat. Common in <b>Baroque</b> music.",
    treble(line("E5 F5:16 E5:16 D5:16 E5:16 D5 E5:16 D5:16 C5:16 D5:16 C5 D5:16 C5:16 B4:16 C5:16 B4 G4 C5:h"),
      time("2/4", [4, 9, 14, 16], { beams: [[1, 4], [6, 9], [11, 14]] })), { tempo: { bpm: 76 }, articulation: "detached" }),
  played("An <b>Alberti bass</b>: a chord broken low, high, middle, high under a clear tune. Common in <b>Classical</b> music.", grand(
    treble(line("E5:h G5:h F5 D5 C5:h"), time(COMMON, [1])),
    bass(line("C3:8 G3:8 E3:8 G3:8 C3:8 G3:8 E3:8 G3:8 B2:8 G3:8 F3:8 G3:8 C3:8 G3:8 E3:8 G3:8"), time(COMMON, [7], { beams: [[0, 3], [4, 7], [8, 11], [12, 15]] }))),
  { tempo: { bpm: 108 }, articulation: "legato" }),
  played("A tune with <b>chromatic</b> notes between its steps, a beat that gives and takes (<b>rubato</b>), and a wide swell. Common in <b>Romantic</b> music.", grand(
    treble(line("G4 G#4 A4 C5:h A4 G4 F#4 F4 E4:h."), time("3/4", [2, 4, 7], { slurs: [[0, 8]], hairpins: [[0, 3, "cresc"], [4, 8, "dim"]] })),
    bass(line("C3+E3+C4:h. F2+C3+A3:h. G2+F3+B3:h. C3+G3:h."), time("3/4", [0, 1, 2]))),
  { tempo: { bpm: 80, change: "rubato", amount: 0.4 }, articulation: "legato", dynamics: { level: "p", change: "swell", to: "ff" } }),
  played("A <b>whole-tone</b> scale, with no semitones and no clear home note, in uneven lengths. One of the new sounds of the early <b>twentieth century</b>.",
    treble(line("C4:8 D4:q. E4:8 F#4:q. G#4:8 A#4:q. G#4:8 E4:q."), time(COMMON, [3])), { tempo: { bpm: 92 } }),
];

// --- Cadences and chords ---------------------------------------------------

// [upper chord, bass note, Roman numeral] for each chord in C major.
const chords = (caption, list, { texts = [], key = "C", mode = "major", perf = {}, lengths = list.map(() => "h"), barlines = [1] } = {}) => {
  const column = (at) => list.map((c, i) => `${c[at]}:${lengths[i]}`).join(" ");
  const chordLine = line(column(0)).map((c, i) => (texts[i] ? [{ ...[].concat(c)[0], text: texts[i] }, ...[].concat(c).slice(1)] : c));
  const signature = inKey(key, mode);
  return played(caption, grand(treble(chordLine, time(COMMON, barlines, signature)),
    bass(line(column(1)), time(COMMON, barlines, { ...signature, figures: list.map((c) => (c[2] ? [c[2]] : [])) }))),
  { articulation: "legato", voices: { bass: 1 }, ...perf });
};
const I = ["E4+G4+C5", "C3", "I"];
const IV = ["F4+A4+C5", "F3", "IV"];
const V = ["D4+G4+B4", "G3", "V"];
const V7 = ["F4+G4+B4", "G3", "V7"];
const VI = ["C4+E4+C5", "A3", "vi"];
const LOW_IV = ["F4+A4+C5", "F2", "IV"];

const PERFECT = chords("<b>Perfect</b>, V to I: it comes home, like a full stop.", [I, IV, V, I]);
const IMPERFECT = chords("<b>Imperfect</b>, ending on V: it stops part-way, like a comma.", [I, IV, I, V]);
const INTERRUPTED = chords("<b>Interrupted</b>, V to vi: V leads you to expect I, and a minor chord comes instead.", [I, IV, V, VI]);
const PLAGAL = chords("<b>Plagal</b>, IV to I: it comes home too, but gently, as the top note stays where it is.", [I, ["E4+A4+C5", "A2", "vi"], LOW_IV, I]);
const INVERTED = chords("A <b>perfect</b> cadence with V in first inversion (Vb). It still goes from V to I, but the bass moves up a step, so it closes less firmly.",
  [I, IV, ["D4+G4+D5", "B2", "Vb"], I]);

const pair = (caption, from, to) => chords(caption, [I, from, to], { texts: ["key chord"], lengths: ["w", "h", "h"], barlines: [0] });
const CHORD_PAIRS = [
  pair("<b>V - I</b>. The bass goes from the 5th note of the scale to the key note.", V, I),
  pair("<b>V7 - I</b>. The bass is the same, but V7 has an extra note that clashes a little and wants to move.", V7, I),
  pair("<b>I - V</b>. The bass starts on the key note and moves away to the 5th.", I, V),
  pair("<b>IV - V</b>. The bass goes up one step, from the 4th note to the 5th.", IV, V),
  pair("<b>V - vi</b>. The bass goes up one step, from the 5th note to the 6th, onto a minor chord.", V, VI),
];
const IIB = ["F4+A4+D5", "F3", "iib"];
const LIKE_CHORDS = [
  pair("<b>IV</b> before V. The bass is the 4th note of the scale, and the chord is <b>major</b>. The top note here is the key note.", IV, V),
  pair("<b>iib</b> before V. The bass is the <b>same note</b>, but the chord is <b>minor</b>: the 2nd of the scale has replaced the key note.", IIB, V),
  pair("<b>V</b> before I: three different notes, settled in themselves.", V, I),
  pair("<b>V7</b> before I: the added note is the 4th of the scale. Listen for it falling a step onto the 3rd.", V7, I),
  chords("One chord in three <b>positions</b>. Sing the bass note: the root is <b>a</b>, the 3rd is <b>b</b> and the 5th is <b>c</b>.",
    [["E4+G4+C5", "C3", "Ia"], ["E4+G4+C5", "E3", "Ib"], ["E4+G4+C5", "G3", "Ic"]], { lengths: ["h", "h", "w"] }),
];

// --- Modulation --------------------------------------------------------------

// Home, then four beats that close in the new key.
const moves = (caption, home, away, arrival, options) => chords(caption, [...home, ...away],
  { texts: [...home, ...away].map((_, i, all) => (i === all.length - 1 ? arrival : null)), lengths: ["q", "q", "q", "q", "q", "q", "h"], barlines: [3], ...options });
const HOME = [I, IV, V, I];
const MODULATIONS = [
  moves("To the <b>dominant</b>, from C to G major. The new note is F♯, the old 4th <b>raised</b>.", HOME,
    [["E4+A4+C5", "A2"], ["F#4+A4+C5", "D3"], ["D4+G4+B4", "G2"]], "home in G"),
  moves("To the <b>subdominant</b>, from C to F major. The new note is B♭, the old 7th <b>lowered</b>.", HOME,
    [["D4+G4+Bb4", "G2"], ["E4+G4+Bb4", "C3"], ["F4+A4", "F2"]], "home in F"),
  moves("To the <b>relative minor</b>, from C major to A minor. The new note is G♯, the old 5th <b>raised</b>.", HOME,
    [["E4+A4+C5", "A2"], ["E4+G#4+B4", "E3"], ["E4+A4+C5", "A2"]], "home in A minor"),
];
const HOME_MINOR = [["E4+A4+C5", "A2", "i"], ["F4+A4+D5", "D3", "iv"], ["E4+G#4+B4", "E3", "V"], ["E4+A4+C5", "A2", "i"]];
const MINOR_KEY = { key: "A", mode: "minor" };
const MINOR_MODULATIONS = [
  moves("From A minor to the <b>relative major</b>, C. G is natural again, and the music brightens.", HOME_MINOR,
    [["F4+A4+D5", "F3"], ["D4+G4+B4", "G3"], ["E4+G4+C5", "C3"]], "home in C", MINOR_KEY),
  moves("From A minor to the <b>dominant</b>, E minor. The new note is D♯, the old 4th <b>raised</b>.", HOME_MINOR,
    [["E4+A4+C5", "A2"], ["D#4+F#4+B4", "B2"], ["E4+G4+B4", "E3"]], "home in E minor", MINOR_KEY),
  moves("From A minor to the <b>subdominant</b>, D minor. The home chord turns <b>major</b>, with a C♯, and leads on.", HOME_MINOR,
    [["E4+A4+C#5", "A2"], ["E4+G4+C#5", "A2"], ["F4+A4+D5", "D3"]], "home in D minor", MINOR_KEY),
];

// --- Texture and structure -------------------------------------------------

const G_MAJOR = inKey("G", "major");
const UPPER = "G4 A4 B4 G4 C5 A4 G4:h";
const textured = (caption, lower, perf) => {
  const upper = treble(line(UPPER), time(COMMON, [3], G_MAJOR));
  return played(caption, lower ? grand(upper, bass(line(lower[0]), time(COMMON, lower[1], { ...G_MAJOR, beams: lower[2] }))) : upper, { articulation: "legato", ...perf });
};
const TEXTURE = [
  textured("A <b>single line</b>: one note at a time."),
  textured("The same tune as a <b>melody with accompaniment</b>: chords support it from below.",
    ["G2 D3+B3 D3+B3 D3+B3 D3 F#3+C4 G2+B3:h", [3]]),
  textured("The same tune with a <b>second independent line</b>. The lower part has a tune of its own that you could sing.",
    ["B3 A3:8 F#3:8 G3 E3 A3:8 G3:8 F#3 G3:h", [4], [[1, 2], [5, 6]]], { voices: { bass: 0.95 } }),
];

const SECTION_A = ["C5 D5 E5 C5 D5 B4 C5:h", [3, 6]];
const SECTION_B = ["B4:8 C5:8 D5 G4:h A4 F#4 G4:h", [3, 6], [[0, 1]]];
const SECTION_B_HOME = ["G4:8 A4:8 B4 D5:h F5 B4 C5:h", [3, 6], [[0, 1]]];
function form(caption, sections) {
  const notes = [];
  const barlines = [];
  const beams = [];
  const barStyles = {};
  sections.forEach(([name, [text, ends, groups = []]], i) => {
    const from = notes.length;
    notes.push(...above(line(text), [name]));
    beams.push(...groups.map((group) => group.map((at) => at + from)));
    barlines.push(...ends.map((at) => at + from));
    if (i < sections.length - 1) barStyles[notes.length - 1] = "double";
  });
  barlines.pop();
  return played(caption, treble(notes, time(COMMON, barlines, { beams, barStyles })), { tempo: { bpm: 126 } });
}
const FORMS = [
  form("<b>AB</b> (binary): two different sections, and the opening does not come back.", [["A", SECTION_A], ["B", SECTION_B_HOME]]),
  form("<b>ABA</b> (ternary): the opening comes back after something different.", [["A", SECTION_A], ["B", SECTION_B], ["A", SECTION_A]]),
  form("<b>AABA</b> (song form): the opening twice, something different, then the opening again.", [["A", SECTION_A], ["A", SECTION_A], ["B", SECTION_B], ["A", SECTION_A]]),
];

// --- Remembering a melody, and following one line --------------------------

const MELODY = "E4 F4 G4 C5 B4 A4 G4 E4 F4 D4 C4:h";
const MEMORY = [
  afterLead(played("The <b>key chord</b> and the <b>starting note</b> come first, then two counted bars, then the melody. It is played twice, though only once here. This one starts on the 3rd of the scale, not the key note.",
    treble(line(MELODY), time(COMMON, [3, 7]))), { ...LEAD_C, note: "E4" }),
  played("The same melody as <b>shapes</b> to remember: up to the high key note, down by step, then home.",
    treble(above(line(MELODY), ["up", null, null, null, "down", null, null, null, "home"]), time(COMMON, [3, 7], { slurs: [[0, 3], [4, 7], [8, 10]] }))),
];

const LINES = {
  upper: "G4 A4 B4 D5 C5 A4 G4:h",
  middle: "D4 D4 G4 A4 G4 C4 B3:h",
  lower: "B3 F#3 G3 F#3 E3 F#3 G3:h",
};
const LEAD_G = { chord: "G4+B4+D5", bars: 2 };
const alone = (caption, name, clef = treble) => played(caption, clef(line(LINES[name]), time(COMMON, [3], G_MAJOR)));
const together = (caption, upper, perf) => played(caption, grand(
  upper.length > 1 ? treble([], { voices: upper.map((name) => line(LINES[name])), ...time(COMMON, [3], G_MAJOR) }) : treble(line(LINES[upper[0]]), time(COMMON, [3], G_MAJOR)),
  bass(line(LINES.lower), time(COMMON, [3], G_MAJOR))), { voices: { bass: 1 }, ...perf });
const FOLLOW_FIRST = "The key chord and the <b>first note of your line</b> come first, then two counted bars.";
const FOLLOW_UPPER = [
  afterLead(together(`Two lines together. ${FOLLOW_FIRST}`, ["upper"]), { ...LEAD_G, note: "G4" }),
  alone("The <b>upper line</b> alone. Hear it, then go back and follow it through both.", "upper"),
];
const FOLLOW_LOWER = [
  afterLead(together(`Two lines together. ${FOLLOW_FIRST}`, ["upper"]), { ...LEAD_G, note: "B3" }),
  alone("The <b>lower line</b> alone. Hear it, then go back and follow it through both.", "lower", bass),
];
const FOLLOW_LOWEST = [
  afterLead(together(`Three lines together. ${FOLLOW_FIRST}`, ["upper", "middle"]), { ...LEAD_G, note: "B3" }),
  together("The same, with the <b>lowest line</b> brought out.", ["upper", "middle"], { voices: { melody: 0.35, bass: 1 } }),
  alone("The <b>lowest line</b> alone. Hear it, then go back and follow it through all three.", "lower", bass),
];

// --- Singing from the page -------------------------------------------------

const free = (caption, text, numbers) => afterLead(played(caption, treble(above(line(text), numbers)), { tempo: { bpm: 72 } }), { chord: TONIC_C, note: "C4" });
const SIGHT_4 = [
  free("The <b>key chord</b> and the <b>starting note</b>, then the five notes. The numbers count up from the key note, and 7 is the note just below it.", "C4 E4 D4 B3 C4", [1, 3, 2, 7, 1]),
];
const SIGHT_5 = [
  free("The <b>key chord</b> and the <b>starting note</b>, then six notes. The last move is the rising 4th, from the 5th of the scale below up to the key note.", "C4 E4 C4 A3 G3 C4", [1, 3, 1, 6, 5, 1]),
  played("That <b>rising 4th</b> on its own, a few times over.", treble(above(line("G3 C4 G3 C4:h"), [5, 1, 5, 1]))),
];
const SUNG = treble(line("E4 F4 G4 A4:h G4 F4 D4 B3 C4:h."), time("3/4", [2, 4, 7]));
const SIGHT_6 = [
  afterLead(played("The melody with its <b>accompaniment</b>. The key chord and the <b>starting note</b> come first, then two counted bars. This one starts on the 3rd of the scale.",
    grand(SUNG, bass(line("C3+G3:h. F3:h C3 D3:h G2 C3:h."), time("3/4", [0, 2, 4])))), { ...LEAD_C, note: "E4", beats: 3 }),
  played("The <b>melody</b> alone.", SUNG),
];
const SIGHT_7 = [
  afterLead(together(`Both parts. ${FOLLOW_FIRST}`, ["upper"]), { ...LEAD_G, note: "G4" }),
  alone("The <b>upper part</b>, which you sing.", "upper"),
  alone("The <b>lower part</b>, which is played with you.", "lower", bass),
];
const SIGHT_8 = [
  afterLead(together(`Both parts. ${FOLLOW_FIRST}`, ["upper"]), { ...LEAD_G, note: "B3" }),
  alone("The <b>lower part</b>, which you sing.", "lower", bass),
  alone("The <b>upper part</b>, which is played with you.", "upper"),
];

// --- By topic ----------------------------------------------------------------

const CLAP_AND_TIME = [TUNE_TO_CLAP, RHYTHM_ALONE, IN_TWO, IN_THREE, IN_FOUR];
const FEATURES = [...TONALITY, ...DYNAMICS, ...ARTICULATION, ...TEMPO];

const EXAMPLES = {
  "g0-aural-pulse": [PULSE],
  "g0-aural-clap": [afterLead({ ...TUNE_TO_CLAP, caption: `Two bars are <b>counted in</b>, then you hear the tune. ${TUNE_TO_CLAP.caption}` }, { bars: 2, beats: 3 }), RHYTHM_ALONE],
  "g0-aural-sing": ECHO_0,
  "g0-aural-feature": [LOUD, QUIET, SMOOTH, DETACHED],
  "g1-aural-time": [IN_TWO, IN_THREE],
  "g1-aural-change": [FIRST_PLAYING, ...PITCH_CHANGES],
  "g1-aural-features": [...DYNAMICS, ...ARTICULATION],
  "g1-aural-sing": ECHO_1,
  "g2-aural-time": [IN_TWO, IN_THREE],
  "g2-aural-change": [FIRST_PLAYING, HIGHER, ...RHYTHM_CHANGES],
  "g2-aural-tempo": [...TEMPO, ...DYNAMICS, ...ARTICULATION],
  "g2-aural-sing": ECHO_2,
  "g3-aural-time": [IN_TWO, IN_THREE, IN_FOUR],
  "g3-aural-tonality": TONALITY,
  "g3-aural-change": LONGER_CHANGES,
  "g3-aural-features": FEATURES,
  "g3-aural-sing": ECHO_3,
  "g4-aural-time": CLAP_AND_TIME,
  "g4-aural-character": CHARACTER,
  "g4-aural-features": FEATURES,
  "g4-aural-sight-sing": SIGHT_4,
  "g4-aural-memory": MEMORY,
  "g5-aural-time": CLAP_AND_TIME,
  "g5-aural-style": STYLE,
  "g5-aural-features": [...FEATURES, ...CHARACTER],
  "g5-aural-sight-sing": SIGHT_5,
  "g5-aural-memory": MEMORY,
  "g6-aural-time": CLAP_AND_TIME,
  "g6-aural-cadence": [PERFECT, IMPERFECT],
  "g6-aural-features": TEXTURE,
  "g6-aural-structure": FORMS,
  "g6-aural-sing-echo-two-part": FOLLOW_UPPER,
  "g6-aural-sight-sing": SIGHT_6,
  "g7-aural-time": [EACH_IN_TWO, EACH_IN_THREE, IN_THREE, IN_FOUR],
  "g7-aural-cadence": [PERFECT, IMPERFECT, INTERRUPTED],
  "g7-aural-chords": CHORD_PAIRS,
  "g7-aural-modulation": MODULATIONS,
  "g7-aural-sing-echo-two-part": FOLLOW_LOWER,
  "g7-aural-features": [...TEXTURE, ...FORMS, ...STYLE],
  "g7-aural-sight-sing": SIGHT_7,
  "g8-aural-features": [...TEXTURE, ...FORMS, ...CHARACTER, ...STYLE],
  "g8-aural-cadence": [PERFECT, IMPERFECT, INTERRUPTED, PLAGAL, INVERTED],
  "g8-aural-chords": LIKE_CHORDS,
  "g8-aural-modulation": [...MODULATIONS, ...MINOR_MODULATIONS],
  "g8-aural-sing-echo-three-part": FOLLOW_LOWEST,
  "g8-aural-sight-sing": SIGHT_8,
};

const api = { EXAMPLES };

export default api;
