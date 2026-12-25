/* content/generators/score-devices.js - question generators for what composers do with
 * their material: sequences, imitation and other changes to a tune, and pedal points,
 * harmonic sequences, false relations and the Tierce de Picardie in four parts.
 *
 * Default export: the module's API object.
 *   tuneDeviceQuestion(rng, grade), passageFeatureQuestion(rng, grade) -> a Question
 *        (see core/validate.js)
 *   TUNE_DEVICES, PASSAGE_FEATURES -> { name, lvl, is, ... }: each device, the grade it is
 *        first asked at and what it is (HTML)
 *   tunePassage(rng, name, { key, mode }), featurePassage(rng, name, { key, mode })
 *        -> a StaffSpec that shows the named device
 */
import M from "../../music.js";
import RM from "../../rhythm-model.js";
import audio from "../../audio.js";
import staffSound from "../../staff-sound.js";
import curriculum from "../../core/curriculum-manifest.js";
import helpers from "../helpers.js";
import buildTasks from "../build-tasks.js";
import fourParts from "../four-parts.js";

const { pick, choices, asked, cap, drawUntil, nameWithSign, withNotes, newItemFromSet } = helpers;
const { pickScopeKey, keyLabel } = buildTasks;
const { chordOf, setChords, onTwoStaves } = fourParts;
const SCOPE = curriculum.WRITTEN_SCOPE;

const named = (list, name) => list.find((x) => x.name === name);
const isWord = (x) => `${cap(x.name)}: ${x.is}.`;

// A device to ask about, with the choices to offer. Each is as likely as the others to be
// right when offered, and a grade that adds some asks for them more.
function pickDevice(rng, list, grade) {
  const pool = list.filter((x) => x.lvl <= grade);
  return newItemFromSet(rng, pool, pool.filter((x) => x.lvl === grade), (x) => x.name, (x) => choices(rng, x.name, pool.map((y) => y.name)));
}

function deviceQuestion(ask, spec, { item, list }, { grade, all, where }) {
  return withNotes({
    ...asked(ask, spec),
    choices: list,
    answer: item.name,
    explanation: `<b>${cap(item.name)}</b>: ${item.is}. ${where}`,
    audio: () => audio.events(staffSound.soundOf(spec)),
    ...(item.lvl < grade && { meta: { revises: true } }),
  }, (c) => isWord(named(all, c)));
}

// --- What happens to a tune -------------------------------------------------

const TUNE_DEVICES = [
  { name: "sequence", lvl: 6, is: "a figure is repeated straight away in the same part, starting higher or lower",
    where: "Each bar has the first bar's shape, one step further on." },
  { name: "imitation", lvl: 6, is: "one part copies what another has just played",
    where: "The lower part enters in bar 2 with the upper part's first bar." },
  { name: "augmentation", lvl: 6, is: "the same notes come back in longer values",
    where: "From bar 2 the first bar's notes return, each twice as long." },
  { name: "diminution", lvl: 6, is: "the same notes come back in shorter values",
    where: "In bar 3 the notes of the first two bars return, each half as long." },
  { name: "syncopation", lvl: 6, is: "longer or stressed notes start off the beat",
    where: "In bars 1 and 2 the crotchets start halfway through a beat." },
  { name: "inversion", lvl: 7, is: "the figure is turned upside down, so that each rise becomes a fall",
    where: "Bar 2 has the first bar's rhythm, moving the opposite way by the same steps." },
];

// A figure's note values fill a bar of 4/4, and the same doubled fill two.
const FIGURE_RHYTHMS = [["q", "8", "8", "h"], ["8", "8", "q", "h"], ["q.", "8", "q", "q"], ["q", "q", "8", "8", "q"]];
const DOUBLED = { 8: "q", q: "h", "q.": "h.", h: "w" };
const SYNCOPATED = ["8", "q", "q", "q", "8"];
const value = (v) => ({ duration: v.replace(".", ""), ...(v.endsWith(".") && { dots: 1 }) });

// A figure's notes, in steps from its first. It moves both ways, by steps and 3rds, and
// comes to rest on a note of the chord whose 3rd it starts on.
function figure(rng, length) {
  return drawUntil(() => {
    const steps = [0];
    for (let i = 1; i < length; i++) steps.push(steps[i - 1] + pick(rng, [-2, -1, -1, 1, 1, 2]));
    return steps;
  }, (steps) => [-2, 0, 2].includes(steps[length - 1]) && steps.every((s) => Math.abs(s) <= 3)
    && [1, -1].every((way) => steps.some((s, i) => i && Math.sign(s - steps[i - 1]) === way)));
}

const rests = (...values) => values.map((v) => ({ rest: true, ...value(v) }));

// Two parts in three bars of 4/4. The lower holds long notes a 10th below the start of each
// bar, except where it has the tune, so that only the device named is there to find.
function tunePassage(rng, name, { key, mode }) {
  const sig = M.keySignature(key, mode);
  const { third, notesOf } = place(key, mode, sig);
  const rhythm = pick(rng, FIGURE_RHYTHMS);
  const steps = figure(rng, rhythm.length);
  const bar = (from, shape = steps, values = rhythm) => shape.map((s, i) => ({ ...notesOf(from + s), ...value(values[i]) }));
  const held = (from, v = "w") => ({ ...notesOf(from - 9), ...value(v) });
  const end = { ...notesOf(third - 2), ...value("w") };
  const home = held(third);
  const doubled = rhythm.map((v) => DOUBLED[v]);
  const parts = {
    sequence: () => {
      const by = pick(rng, [-1, 1]);
      const starts = [0, 1, 2].map((i) => third + i * by);
      return { upper: starts.flatMap((s) => bar(s)), lower: starts.map((s) => held(s)) };
    },
    imitation: () => ({ upper: [...bar(third), { ...notesOf(third + 2), ...value("h") }, { ...notesOf(third), ...value("h") }, end],
      lower: [...rests("w"), ...bar(third - 7), home] }),
    augmentation: () => ({ upper: [...bar(third), ...bar(third, steps, doubled)], lower: [home, home, home] }),
    diminution: () => ({ upper: [...bar(third, steps, doubled), ...bar(third)], lower: [home, home, home] }),
    syncopation: () => {
      const line = drawUntil(() => [figure(rng, 5), figure(rng, 5)], ([a, b]) => a.some((s, i) => s !== b[i]) && a.some((s, i) => s !== -b[i]));
      return { upper: [...line.flatMap((shape) => bar(third, shape, SYNCOPATED)), end], lower: [home, home, home] };
    },
    inversion: () => ({ upper: [...bar(third), ...bar(third, steps.map((s) => -s)), end], lower: [home, home, home] }),
  }[name]();
  const stave = (clef, notes) => {
    const music = { timeSignature: "4/4", events: notes };
    const barlines = RM.expectedBarlines(music);
    return { clef, keySignature: sig, timeSignature: "4/4", notes, barlines, beams: RM.barBeams({ ...music, barlines }), endBar: "double" };
  };
  return { brace: true, staves: [stave("treble", parts.upper), stave("bass", parts.lower)] };
}

// The 3rd of the key near the middle of the treble stave, as a diatonic step, and the note
// of the key signature at any step.
function place(key, mode, sig) {
  const middle = M.diatonic(M.spelled("G", 0, 4));
  const own = M.diatonic(M.parseSpelled(key, 4)) + 2;
  return { third: own - 7 * Math.round((own - middle) / 7), notesOf: (d) => M.noteInKey(d, sig) };
}

function tuneDeviceQuestion(rng, grade) {
  const home = pickScopeKey(rng, grade);
  const picked = pickDevice(rng, TUNE_DEVICES, grade);
  return deviceQuestion(`This passage is in <b>${home.label}</b>. Which device does it use?`, tunePassage(rng, picked.item.name, home), picked,
    { grade, all: TUNE_DEVICES, where: picked.item.where });
}

// --- What happens in four parts -----------------------------------------------

const PASSAGE_FEATURES = [
  { name: "tonic pedal", lvl: 6, is: "the key note stays in the bass while the chords above it change" },
  { name: "dominant pedal", lvl: 6, is: "the 5th note of the key stays in the bass while the chords above it change" },
  { name: "harmonic sequence", lvl: 6, is: "a pattern of chords is repeated, starting higher or lower" },
  { name: "false relation", lvl: 7, is: "a note in one part is contradicted by the same letter with a different sign in another part" },
  { name: "Tierce de Picardie", lvl: 7, is: "music in a minor key ends on a major tonic chord" },
];

// Chords over a held bass, as degrees of the key.
const OVER_PEDAL = {
  1: [[1, 4, 5, 1, 4, 1], [1, 5, 1, 4, 5, 1], [1, 2, 5, 1, 4, 1], [1, 4, 1, 5, 4, 1]],
  5: [[5, 1, 4, 1, 5, 1], [5, 1, 2, 5, 1, 5], [5, 4, 1, 5, 1, 5], [5, 1, 5, 4, 1, 5]],
};
function pedal(rng, { key, mode }, degree) {
  const held = M.triad(key, mode, degree)[0];
  return pick(rng, OVER_PEDAL[degree]).map((d) => {
    const { notes, ...rest } = chordOf(key, mode, d);
    return { ...rest, notes: [held, ...notes] };
  });
}

// A pair of root position chords, the second a 5th above or below the first, set once and
// then moved by step or 3rd as it stands.
const PAIRS = [{ degrees: [1, 5], by: -2 }, { degrees: [6, 2], by: -1 }, { degrees: [3, 6], by: -1 }];
function harmonicSequence(rng, { key, mode }) {
  const sig = M.keySignature(key, mode);
  const inKey = (chord) => ({ ...chord, notes: chord.notes.map((n) => M.noteInKey(M.diatonic(n), sig)), tends: [] });
  return drawUntil(() => {
    const { degrees, by } = pick(rng, PAIRS);
    const pair = setChords(rng, degrees.map((d) => inKey(chordOf(key, mode, d))));
    return [0, 1, 2].flatMap((i) => pair.map((notes) => notes.map((n) => M.stepInKey(n, i * by, sig))));
  }, (chords) => chords.slice(1).every((to, i) => !M.consecutives(chords[i], to).length)
    && M.diatonic(chords[chords.length - 1][0]) >= M.diatonic(M.spelled("E", 0, 2)) && chords.every(([, tenor, alto]) => M.diatonic(alto) - M.diatonic(tenor) >= 0 && M.diatonic(alto) >= M.diatonic(M.spelled("G", 0, 3))));
}

// Notes a part leaves by moving to another letter, while another part takes that letter
// with a different sign: [part it is left in, part it is taken up in].
function falseRelations(from, to) {
  return from.flatMap((n, i) => (to[i].letter === n.letter ? [] : to.flatMap((m, j) => (j !== i && from[j].letter !== n.letter && m.letter === n.letter && m.accidental !== n.accidental ? [[i, j]] : []))));
}

// The chord whose note is contradicted, then the dominant 7th in first inversion that does
// it in the bass.
function withFalseRelation(rng, { key, mode }) {
  const at = (...args) => chordOf(key, mode, ...args);
  const natural = (degree) => {
    const notes = M.stackThirds(M.scale(key, "naturalMinor"), degree, 3);
    return { roman: M.numeralOf(degree, M.triadQuality(notes)), notes, root: notes[0], tends: [] };
  };
  const secondary = () => {
    const notes = M.seventh(M.spelledName(M.triad(key, mode, 2)[0], { unicode: false }), "minor", 5);
    return { roman: "V7b/ii", notes: M.invert(notes, 1), root: notes[0], tends: [[notes[1], 1], [notes[3], -1]] };
  };
  const chords = mode === "major" ? [at(1), at(6), secondary(), at(2), at(5), at(1)] : [at(1), at(6), natural(3), at(5, 1), at(1), at(5)];
  return drawUntil(() => setChords(rng, chords), (set) => falseRelations(set[1], set[2]).length + falseRelations(set[2], set[3]).length > 0);
}

const PICARDY = [[1, 4, 1, 2, 5, 1], [1, 6, 4, 1, 5, 1], [1, 5, 1, 4, 5, 1]];
function picardy(rng, { key }) {
  const chords = pick(rng, PICARDY).map((d, i) => chordOf(key, "minor", d, d === 2 ? 1 : 0));
  const root = chords[5].root;
  chords[5] = { roman: "I", notes: M.chordTriad(root, "major"), root, tends: [] };
  return setChords(rng, chords);
}

function featurePassage(rng, name, home) {
  const chords = {
    "tonic pedal": () => setChords(rng, pedal(rng, home, 1)),
    "dominant pedal": () => setChords(rng, pedal(rng, home, 5)),
    "harmonic sequence": () => harmonicSequence(rng, home),
    "false relation": () => withFalseRelation(rng, home),
    "Tierce de Picardie": () => picardy(rng, home),
  }[name]();
  return onTwoStaves(home, chords, Array(6).fill("h"), { barlines: [1, 3], endBar: "double" });
}

// Where the feature is in a passage.
function whereFeature(name, spec, { key, mode, label }) {
  const [upper, lower] = spec.staves.map((s) => s.notes);
  const bass = lower.map(([n]) => M.spelledName(n));
  if (name.endsWith("pedal")) return `The bass stays on ${bass[0]}, ${name.startsWith("tonic") ? "the key note" : "the 5th note"} of ${label}.`;
  if (name === "harmonic sequence") return `Each bar has two chords with the bass moving the same way: ${[0, 2, 4].map((i) => `${bass[i]}-${bass[i + 1]}`).join(", then ")}.`;
  if (name === "Tierce de Picardie") return `The last chord has ${nameWithSign(M.triad(key, "major", 1)[1])}, where the key of ${label} has ${nameWithSign(M.triad(key, mode, 1)[1])}.`;
  const chords = lower.map((notes, i) => [...notes, ...upper[i]]);
  const at = chords.findIndex((notes, i) => i && falseRelations(chords[i - 1], notes).length);
  const [[from, to]] = falseRelations(chords[at - 1], chords[at]);
  const PARTS = ["bass", "tenor", "alto", "soprano"];
  return `The ${PARTS[from]} has ${nameWithSign(chords[at - 1][from])} in chord ${at}, then the ${PARTS[to]} has ${nameWithSign(chords[at][to])} in chord ${at + 1}.`;
}

function passageFeatureQuestion(rng, grade) {
  const picked = pickDevice(rng, PASSAGE_FEATURES, grade);
  const { name } = picked.item;
  const home = name === "Tierce de Picardie" ? minorKey(rng, grade) : pickScopeKey(rng, grade);
  const spec = featurePassage(rng, name, home);
  return deviceQuestion(`This passage is in <b>${home.label}</b>. Which of these does it have?`, spec, picked,
    { grade, all: PASSAGE_FEATURES, where: whereFeature(name, spec, home) });
}

function minorKey(rng, grade) {
  const key = pick(rng, SCOPE[grade].minorKeys);
  return { key, mode: "minor", label: keyLabel({ key, mode: "minor" }) };
}

const api = { tuneDeviceQuestion, passageFeatureQuestion, tunePassage, featurePassage, falseRelations, TUNE_DEVICES, PASSAGE_FEATURES };

export default api;
