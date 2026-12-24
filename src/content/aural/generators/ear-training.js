/* content/aural/generators/ear-training.js - naming intervals, chords and
 * chord progressions from sound alone.
 *
 * These go past what the practical exam asks. What each grade may ask is
 * EAR_TRAINING in core/curriculum-manifest.js. The notes are written out only
 * in the explanation, so nothing before the answer shows them.
 *
 * A generator takes the seeded rng and returns a fresh Question (see
 * core/validate.js); content/aural/curriculum.js wires it to its topics.
 */
import M from "../../../music.js";
import audio from "../../../audio.js";
import curriculum from "../../../core/curriculum-manifest.js";
import helpers from "../../helpers.js";
import shorthand from "../../example-shorthand.js";
import phraseEngine from "../phrase-engine.js";
import S from "../stimulus.js";

const { pick, itemFromSet, drawUntil, withNotes, asExtra, staffBlock, stack, andList, cap, aOrAn } = helpers;
const { line, treble, bass, inKey, grand, example } = shorthand;

const answersOf = (id) => curriculum.EAR_TRAINING.find((task) => task.id === id).params.answers;

// `hear` is also the hint for a learner who picks the interval wrongly, so it
// never names another interval on offer.
const INTERVALS = {
  "minor 2nd": { up: [2, "minor"], hear: "The notes are next-door neighbours, as close as two different keys on the piano can be. Together they clash." },
  "major 2nd": { up: [2, "major"], hear: "The notes are one step apart, like the first two notes of a major scale. Together they rub against each other." },
  "minor 3rd": { up: [3, "minor"], hear: "The notes are the bottom two of a minor chord." },
  "major 3rd": { up: [3, "major"], hear: "The notes are the bottom two of a major chord." },
  "perfect 4th": { up: [4, "perfect"], hear: "The lower note sounds like the dominant and the upper one like the key note it leads to." },
  tritone: { up: [4, "augmented"], hear: "The notes are three whole tones apart, exactly half an octave. They sound unsettled, as if one of them had to move." },
  "perfect 5th": { up: [5, "perfect"], hear: "The notes are the outside two of a major or minor chord. Together they sound open and hollow." },
  "minor 6th": { up: [6, "minor"], hear: "The notes reach a semitone further than the outside two of a major or minor chord." },
  "major 6th": { up: [6, "major"], hear: "The notes reach a whole tone further than the outside two of a major or minor chord, and they blend together." },
  "minor 7th": { up: [7, "minor"], hear: "The notes stop a whole tone short of an octave, like the outside two of a dominant 7th chord." },
  "major 7th": { up: [7, "major"], hear: "The notes stop just a semitone short of an octave, so the upper one seems to reach for it. Together they clash." },
  "perfect octave": { up: [8, "perfect"], hear: "The notes sound like the same one at two heights, and blend almost into one." },
};

const CHORDS = {
  major: { up: [[3, "major"], [5, "perfect"]], make: "a major 3rd with a minor 3rd on top", hear: "It sounds settled, and the wider of its two gaps is at the bottom." },
  minor: { up: [[3, "minor"], [5, "perfect"]], make: "a minor 3rd with a major 3rd on top", hear: "It sounds settled, and the narrower of its two gaps is at the bottom." },
  diminished: { up: [[3, "minor"], [5, "diminished"]], make: "two minor 3rds", hear: "It sounds cramped and tense. Both its gaps are narrow, so its outside notes are a tritone apart." },
  augmented: { up: [[3, "major"], [5, "augmented"]], make: "two major 3rds", hear: "It sounds stretched and unsettled. Both its gaps are wide, so its top note seems to want to climb." },
  "dominant 7th": { up: [[3, "major"], [5, "perfect"], [7, "minor"]], make: "a major triad with a minor 7th above the root",
    hear: "It has four different notes. The lowest three are settled on their own, and the top one makes the chord want to move on." },
  "major 7th": { up: [[3, "major"], [5, "perfect"], [7, "major"]], make: "a major triad with a major 7th above the root",
    hear: "Its top note is only a semitone short of the root an octave up, which gives a settled chord a soft clash." },
  "minor 7th": { up: [[3, "minor"], [5, "perfect"], [7, "minor"]], make: "a minor triad with a minor 7th above the root",
    hear: "Its lowest three notes make a minor chord, and the top one adds no tritone, so it sounds mellow." },
  "half-diminished 7th": { up: [[3, "minor"], [5, "diminished"], [7, "minor"]], make: "a diminished triad with a minor 7th above the root",
    hear: "Its lowest two gaps are narrow and cramped, and the top gap is wider." },
  "diminished 7th": { up: [[3, "minor"], [5, "diminished"], [7, "diminished"]], make: "a diminished triad with a diminished 7th above the root",
    hear: "All its gaps are the same narrow size, so it is tense and no one note sounds like the root." },
};

// How a progression that ends on each chord sounds as it stops.
const ENDINGS = {
  1: "comes to rest on the key chord", 4: "stops away from home, on the subdominant",
  5: "stops on the dominant, sounding unfinished", 6: "ends on a minor chord, away from home",
};

const BEAT_SEC = 0.7;
const EXTRA_NOTE = "The exam doesn't ask for this at this grade.";

// Whether every note is one a learner could read at a glance.
const plainlySpelled = (notes) => notes.every((n) => Math.abs(n.accidental) <= 1 && !/^(E♯|B♯|C♭|F♭)$/.test(M.spelledName(n)));

const ROOTS = ["Bb3", "B3", "C4", "C#4", "D4", "Eb4", "E4", "F4", "F#4", "G4"].flatMap(line);
const buildOn = (rng, up) => drawUntil(() => stack(pick(rng, ROOTS), up), plainlySpelled);

// Up to four of `pool`, which is in order of size or likeness: `first`, a neighbour
// it could be mistaken for, and others.
function closeSet(rng, pool, first) {
  const at = pool.indexOf(first);
  const beside = pick(rng, [pool[at - 1], pool[at + 1]].filter(Boolean));
  const others = rng.shuffle(pool.filter((x) => x !== first && x !== beside)).slice(0, 2);
  return pool.filter((x) => x === first || x === beside || others.includes(x));
}

function earQuestion(q, noteOf) {
  return asExtra(withNotes({ ...q, slowReplay: true, meta: { ...q.meta, ...S.meta("generalise", null, "atomic") } }, noteOf), "Extra", EXTRA_NOTE);
}

// A hint for a wrong choice, worded so as not to seem to describe what was played.
const wouldSound = (choice, hear) => `${cap(aOrAn(choice))} <b>${choice}</b> would be different. ${hear}`;

const inTurn = (notes) => notes.map((n, i) => ({ at: i, beats: 1, notes: [n] }));
const PLAYINGS = {
  rising: { how: "one after the other, going up", events: inTurn },
  falling: { how: "one after the other, going down", events: (notes) => inTurn([...notes].reverse()) },
  together: { how: "together", events: (notes) => [{ at: 0, beats: 3, notes }] },
};

/** Naming two notes played in one of the ways `ways` lists. */
function intervalQuestion(id, ways) {
  const pool = answersOf(id);
  return (rng) => {
    const { item: name, list } = itemFromSet(rng, pool, pick(rng, pool), (x) => x, (first) => closeSet(rng, pool, first));
    const { how, events } = PLAYINGS[pick(rng, ways)];
    const { up, hear } = INTERVALS[name];
    const notes = buildOn(rng, [up]);
    const heard = events(notes);
    return earQuestion({
      prompt: `Listen to two notes played <b>${how}</b>. Which interval is it?`,
      choices: list,
      answer: name,
      explanation: `It is ${aOrAn(name)} <b>${name}</b>: ${M.semitoneCount(M.intervalSemitones(...up))}. ${hear}`
        + staffBlock(treble(heard.map((e) => e.notes))),
      audio: () => audio.events(heard, BEAT_SEC),
    }, (choice) => wouldSound(choice, INTERVALS[choice].hear));
  };
}

// The number of steps up a major scale from its key note.
const numberOf = (ordinal) => M.parseOrdinal(ordinal);
const inMajorScale = (number) => [number, [4, 5, 8].includes(number) ? "perfect" : "major"];

/** Naming an interval up from the key note of a major key by its number only. */
function intervalNumberQuestion(id) {
  const pool = answersOf(id);
  return (rng) => {
    const { item: name, list } = itemFromSet(rng, pool, pick(rng, pool), (x) => x, (first) => closeSet(rng, pool, first));
    const notes = buildOn(rng, [inMajorScale(numberOf(name))]);
    const climb = (ordinal) => `Sing up a major scale from the lower note, counting it as 1. ${cap(aOrAn(ordinal))} ${ordinal} would be note ${numberOf(ordinal)}.`;
    return earQuestion({
      prompt: "Listen to two notes. The first is the key note of a major key, and the second is <b>higher</b>. What is the interval number?",
      choices: list,
      answer: name,
      explanation: `It is ${aOrAn(name)} <b>${name}</b>. ${climb(name)}` + staffBlock(treble(notes)),
      audio: () => audio.events(inTurn(notes), BEAT_SEC),
    }, climb);
  };
}

// The chord together, then its notes from the bottom.
const blockThenBroken = (notes) => [{ at: 0, beats: 2, notes }, ...inTurn(notes).map((e) => ({ ...e, at: e.at + 2.4 }))];

/** Naming a root-position chord by its quality. */
function chordQuestion(id) {
  const pool = answersOf(id);
  return (rng) => {
    const { item: name, list } = itemFromSet(rng, pool, pick(rng, pool), (x) => x, (first) => closeSet(rng, pool, first));
    const { up, make, hear } = CHORDS[name];
    const notes = buildOn(rng, up);
    return earQuestion({
      prompt: "Listen to a chord in root position, played together and then one note at a time from the bottom. What kind of chord is it?",
      choices: list,
      answer: name,
      explanation: `It is ${aOrAn(name)} <b>${name}</b> chord: ${make}. ${hear}` + staffBlock(treble([notes])),
      audio: () => audio.events(blockThenBroken(notes), BEAT_SEC),
    }, (choice) => wouldSound(`${choice} chord`, CHORDS[choice].hear));
  };
}

const degreesOf = (progression) => progression.split(" - ").map(M.romanDegree);
const PROGRESSION_PERF = { tempo: { bpm: 80 }, articulation: "legato", dynamics: { level: "mf" } };
const CADENCE_ONTO = { 1: "perfect", 6: "interrupted" };

function followBass(progression) {
  const degrees = degreesOf(progression);
  return `In that progression the bass plays degrees ${andList(degrees)} of the scale and the music ${ENDINGS[degrees.at(-1)]}.`;
}

/** Naming the four root-position chords of a phrase in a major key. */
function progressionQuestion(id) {
  const pool = answersOf(id);
  return (rng) => {
    const { item: name, list } = itemFromSet(rng, pool, pick(rng, pool), (x) => x, (first) => closeSet(rng, pool, first));
    const degrees = degreesOf(name);
    const phrase = phraseEngine.generatePhrase(rng, {
      keys: S.MAJOR_KEYS, metre: "2/4", plan: degrees, rhythms: degrees.map(() => [2]),
      accompaniment: "block", cadence: CADENCE_ONTO[degrees.at(-1)] || "imperfect",
    });
    const bassLine = phrase.chords.map((c) => phraseEngine.spellNote(c.bass, phrase.key, phrase.mode));
    return earQuestion({
      prompt: "Listen to four chords in a major key, all in root position. The first is the <b>key chord</b>. Which progression is it?",
      choices: list,
      answer: name,
      explanation: `It is <b>${name}</b>. The bass plays degrees ${andList(degrees)} of the scale, and the music ${ENDINGS[degrees.at(-1)]}. This is the bass line:`
        + staffBlock(bass(bassLine, inKey(phrase.key, "major", { figures: name.split(" - ").map((roman) => [roman]) }))),
      audio: S.playable(S.generated(phrase), PROGRESSION_PERF),
    }, followBass);
  };
}

// --- What a lesson lets the learner hear ----------------------------------

const MIDDLE_C = line("C4")[0];
const intervalExample = (name) => {
  const notes = stack(MIDDLE_C, [INTERVALS[name].up]);
  return example(`<b>${cap(name)}</b>. ${INTERVALS[name].hear}`, treble([...notes, notes]));
};
const numberExample = (name) => example(`<b>${cap(name)}</b>, from the key note up to note ${numberOf(name)}.`,
  treble(stack(MIDDLE_C, [inMajorScale(numberOf(name))])));
const chordExample = (name) => {
  const notes = stack(MIDDLE_C, CHORDS[name].up);
  return example(`<b>${cap(name)}</b>: ${CHORDS[name].make}. ${CHORDS[name].hear}`, treble([notes, ...notes]));
};
const progressionExample = (name, upper, lower) => example(`<b>${name}</b>. The music ${ENDINGS[degreesOf(name).at(-1)]}.`,
  grand(treble(line(upper)), bass(line(lower), { figures: name.split(" - ").map((roman) => [roman]) })));

const examples = {
  numbers: (id) => answersOf(id).map(numberExample),
  intervals: (id) => answersOf(id).map(intervalExample),
  chords: (id) => answersOf(id).map(chordExample),
  primaryChords: [
    progressionExample("I - IV - V - I", "E4+G4+C5 F4+A4+C5 D4+G4+B4 E4+G4+C5", "C3 F3 G3 C3"),
    progressionExample("I - IV - I - V", "E4+G4+C5 F4+A4+C5 E4+G4+C5 D4+G4+B4", "C3 F3 C3 G3"),
  ],
  withMinorChords: [
    progressionExample("I - vi - IV - V", "E4+G4+C5 E4+A4+C5 F4+A4+C5 D4+G4+B4", "C3 A2 F2 G2"),
    progressionExample("I - vi - ii - V", "E4+G4+C5 E4+A4+C5 D4+F4+A4 D4+G4+B4", "C3 A2 D3 G2"),
  ],
};

const api = { intervalNumberQuestion, intervalQuestion, chordQuestion, progressionQuestion, examples };

export default api;
