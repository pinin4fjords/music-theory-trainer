/* content/aural/generators/ear-training.js - naming intervals, chords and
 * chord progressions from sound alone.
 *
 * These go past what the practical exam asks. What each grade may ask is
 * EAR_TRAINING in syllabus/listening.js. The notes are written out only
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

const { pick, itemFromSet, neighbours, drawUntil, withNotes, asExtra, staffBlock, andList, cap, aOrAn } = helpers;
const { line, treble, bass, inKey, grand, example } = shorthand;

const answersOf = (id) => curriculum.EAR_TRAINING.find((task) => task.id === id).params.answers;

// `hear` is also the hint for a learner who picks the interval wrongly, so it
// never names another interval on offer.
const INTERVALS = {
  "minor 2nd": { hear: "The notes are next-door neighbours, as close as two different keys on the piano can be. Together they clash." },
  "major 2nd": { hear: "The notes are one step apart, like the first two notes of a major scale. Together they rub against each other." },
  "minor 3rd": { hear: "The notes are the bottom two of a minor chord." },
  "major 3rd": { hear: "The notes are the bottom two of a major chord." },
  "perfect 4th": { hear: "The lower note sounds like the dominant and the upper one like the key note it leads to." },
  tritone: { up: [4, "augmented"], hear: "The notes are three whole tones apart, exactly half an octave. They sound unsettled, as if one of them had to move." },
  "perfect 5th": { hear: "The notes are the outside two of a major or minor chord. Together they sound open and hollow." },
  "minor 6th": { hear: "The notes reach a semitone further than the outside two of a major or minor chord." },
  "major 6th": { hear: "The notes reach a whole tone further than the outside two of a major or minor chord, and they blend together." },
  "minor 7th": { hear: "The notes stop a whole tone short of an octave, like the outside two of a dominant 7th chord." },
  "major 7th": { hear: "The notes stop just a semitone short of an octave, so the upper one seems to reach for it. Together they clash." },
  "perfect octave": { hear: "The notes sound like the same one at two heights, and blend almost into one." },
};

const CHORDS = {
  major: { triad: "major", make: "a major 3rd with a minor 3rd on top", hear: "It sounds settled, and the wider of its two gaps is at the bottom." },
  minor: { triad: "minor", make: "a minor 3rd with a major 3rd on top", hear: "It sounds settled, and the narrower of its two gaps is at the bottom." },
  diminished: { triad: "diminished", make: "two minor 3rds", hear: "It sounds cramped and tense. Both its gaps are narrow, so its outside notes are a tritone apart." },
  augmented: { triad: "augmented", make: "two major 3rds", hear: "It sounds stretched and unsettled. Both its gaps are wide, so its top note seems to want to climb." },
  "dominant 7th": { triad: "major", seventh: "minor",
    hear: "It has four different notes. The lowest three are settled on their own, and the top one makes the chord want to move on." },
  "major 7th": { triad: "major", seventh: "major",
    hear: "Its top note is only a semitone short of the root an octave up, which gives a settled chord a soft clash." },
  "minor 7th": { triad: "minor", seventh: "minor",
    hear: "It has four different notes. Its gaps run narrow, wide, narrow, with no tritone among its notes, so it sounds mellow." },
  "half-diminished 7th": { triad: "diminished", seventh: "minor",
    hear: "Its lowest two gaps are narrow and cramped, and the top gap is wider." },
  "diminished 7th": { triad: "diminished", seventh: "diminished",
    hear: "All its gaps are the same narrow size, so it is tense and no one note sounds like the root." },
};

// How a progression that ends on each chord sounds as it stops.
const ENDINGS = {
  1: "comes to rest on the key chord", 4: "stops away from home, on the subdominant",
  5: "stops on the dominant, sounding unfinished", 6: "ends on a minor chord, away from home",
};

const BEAT_SEC = 0.7;

const NEVER_ASKED = "The exam never asks for this.";
const NOT_ASKED_YET = "The exam doesn't ask for this at this grade.";

// Whether every note is one a learner could read at a glance.
const plainlySpelled = (notes) => notes.every((n) => Math.abs(n.accidental) <= 1 && !/^(E♯|B♯|C♭|F♭)$/.test(M.spelledName(n)));

const intervalOf = (name) => {
  if (INTERVALS[name].up) return INTERVALS[name].up;
  const { number, quality } = M.parseIntervalName(name);
  return [number, quality];
};
const intervalOn = (root, name) => [root, M.transpose(root, ...intervalOf(name))];

function chordOn(root, name) {
  const { triad, seventh } = CHORDS[name];
  return [...M.chordTriad(root, triad), ...(seventh ? [M.transpose(root, 7, seventh)] : [])];
}
const makeOf = (name) => CHORDS[name].make || `a ${CHORDS[name].triad} triad with a ${CHORDS[name].seventh} 7th above the root`;

// Each key of the piano a question may build on, by its usual names.
const ROOTS = ["Bb3 A#3", "B3", "C4", "C#4 Db4", "D4", "Eb4 D#4", "E4", "F4", "F#4 Gb4", "G4", "G#4 Ab4"].map(line);

/**
 * Draws the notes for a name, from `build(root, name)`. Only roots that suit
 * every name in `pool` are used, so the root says nothing about the answer.
 */
function builder(pool, build) {
  const spell = (names, name) => names.map((root) => build(root, name)).find(plainlySpelled);
  const roots = ROOTS.filter((names) => pool.every((name) => spell(names, name)));
  return (rng, name) => spell(pick(rng, roots), name);
}

/**
 * Draws an answer and up to four choices from `pool`, which is in order of size
 * or likeness: a first name, a neighbour it could be mistaken for, and others. No
 * choice is the only one with its `traitOf`, which would settle it by itself. The
 * others come from `othersFor(first)`.
 * @param {(name: string) => unknown} [traitOf]
 * @param {(first: string) => string[]} [othersFor]
 */
function drawName(rng, pool, traitOf = (_name) => "", othersFor = (_first) => pool) {
  const closeSet = (first) => drawUntil(() => {
    const at = pool.indexOf(first);
    const beside = pick(rng, [pool[at - 1], pool[at + 1]].filter(Boolean));
    const others = rng.shuffle(othersFor(first).filter((x) => x !== first && x !== beside)).slice(0, 2);
    return pool.filter((x) => x === first || x === beside || others.includes(x));
  }, (set) => set.every((x) => set.some((y) => y !== x && traitOf(y) === traitOf(x))));
  const { item, list } = itemFromSet(rng, pool, pick(rng, pool), (x) => x, closeSet);
  return { name: item, list };
}

// `heard` is what the question plays: a session never plays the same thing twice.
function earQuestion(q, heard, noteOf, extraNote = NEVER_ASKED) {
  const { stimulus } = S.meta("generalise", null, "atomic");
  return asExtra(withNotes({ ...q, meta: { ...q.meta, stimulus: { ...stimulus, heard: JSON.stringify(heard) } } }, noteOf), "Extra", extraNote);
}

// A hint for a wrong choice, worded so as not to seem to describe what was played.
const wouldSound = (choice, hear) => `${cap(aOrAn(choice))} <b>${choice}</b> would be different. ${hear}`;

const inTurn = (notes) => notes.map((n, i) => ({ at: i, beats: 1, notes: [n] }));
const PLAYINGS = {
  rising: { how: "one after the other, going up", events: inTurn },
  falling: { how: "one after the other, going down", events: (notes) => inTurn([...notes].reverse()) },
  together: { how: "together", events: (notes) => [{ at: 0, beats: 3, notes }] },
};

// The five intervals nearest in size: all of them, at the grades that hear so few.
const drawInterval = (rng, pool) => drawName(rng, pool, undefined, (first) => neighbours(rng, pool, first, 5));

/** Naming two notes played in one of the ways `ways` lists. */
function intervalQuestion(id, ways) {
  const pool = answersOf(id);
  const build = builder(pool, intervalOn);
  return (rng) => {
    const { name, list } = drawInterval(rng, pool);
    const { how, events } = PLAYINGS[pick(rng, ways)];
    const heard = events(build(rng, name));
    return earQuestion({
      prompt: `Listen to two notes played <b>${how}</b>. Which interval is it?`,
      choices: list,
      answer: name,
      explanation: `It is ${aOrAn(name)} <b>${name}</b>: ${M.semitoneCount(M.intervalSemitones(...intervalOf(name)))}. ${INTERVALS[name].hear}`
        + staffBlock(treble(heard.map((e) => e.notes))),
      slowReplay: heard.length > 1,
      audio: () => audio.events(heard, BEAT_SEC),
    }, heard, (choice) => wouldSound(choice, INTERVALS[choice].hear));
  };
}

const numberOf = M.parseOrdinal;
const degreeOn = (root, ordinal) => [root, M.transpose(root, numberOf(ordinal), [4, 5, 8].includes(numberOf(ordinal)) ? "perfect" : "major")];

/** Naming an interval up from the key note of a major key by its number only. */
function intervalNumberQuestion(id) {
  const pool = answersOf(id);
  const build = builder(pool, degreeOn);
  return (rng) => {
    const { name, list } = drawInterval(rng, pool);
    const notes = build(rng, name);
    const heard = inTurn(notes);
    const climb = (ordinal) => `Sing up a major scale from the lower note, counting it as 1. ${cap(aOrAn(ordinal))} ${ordinal} would be note ${numberOf(ordinal)}.`;
    return earQuestion({
      prompt: "Listen to two notes. The first is the key note of a major key, and the second is <b>higher</b>. What is the interval number?",
      choices: list,
      answer: name,
      explanation: `It is ${aOrAn(name)} <b>${name}</b>. ${climb(name)}` + staffBlock(treble(notes)),
      slowReplay: true,
      audio: () => audio.events(heard, BEAT_SEC),
    }, heard, climb);
  };
}

// The chord together, then its notes from the bottom.
const blockThenBroken = (notes) => [{ at: 0, beats: 2, notes }, ...inTurn(notes).map((e) => ({ ...e, at: e.at + 2.4 }))];

/** Naming a root-position chord by its quality. */
function chordQuestion(id) {
  const pool = answersOf(id);
  const build = builder(pool, chordOn);
  return (rng) => {
    const { name, list } = drawName(rng, pool, (choice) => !!CHORDS[choice].seventh);
    const notes = build(rng, name);
    const heard = blockThenBroken(notes);
    return earQuestion({
      prompt: "Listen to a chord in root position, played together and then one note at a time from the bottom. What kind of chord is it?",
      choices: list,
      answer: name,
      explanation: `It is ${aOrAn(name)} <b>${name}</b> chord: ${makeOf(name)}. ${CHORDS[name].hear}` + staffBlock(treble([notes])),
      slowReplay: true,
      audio: () => audio.events(heard, BEAT_SEC),
    }, heard, (choice) => wouldSound(`${choice} chord`, CHORDS[choice].hear));
  };
}

const romansOf = (progression) => progression.split(" - ");
const degreesOf = (progression) => romansOf(progression).map(M.romanDegree);
const endingOf = (progression) => ENDINGS[degreesOf(progression).at(-1)];
const figuresOf = (progression) => romansOf(progression).map((roman) => [roman]);
const bassStory = (progression) => `the bass plays degrees ${andList(degreesOf(progression))} of the scale, and the music ${endingOf(progression)}.`;

// The bass is brought out, as it is what the learner follows.
const PROGRESSION_PERF = { tempo: { bpm: 80 }, articulation: "legato", dynamics: { level: "mf" }, voices: { melody: 0.7, bass: 1 } };
const CADENCE_ONTO = { 1: "perfect", 6: "interrupted" };
// In these keys the bass moves by step wherever the roots do.
const STEPWISE_KEYS = ["C", "G", "F", "D"];

/** Naming the four root-position chords of a phrase in a major key. */
function progressionQuestion(id) {
  const pool = answersOf(id);
  return (rng) => {
    const { name, list } = drawName(rng, pool, endingOf);
    const degrees = degreesOf(name);
    const stim = S.phrase(rng, {
      keys: STEPWISE_KEYS, mode: "major", metre: "2/4", plan: degrees, rhythms: degrees.map(() => [2]),
      accompaniment: "block", chordsNamed: true, cadence: CADENCE_ONTO[degrees.at(-1)] || "imperfect",
    });
    const { key, mode, chords } = stim.facts;
    const bassLine = chords.map((c) => phraseEngine.spellNote(c.bass, key, mode));
    return earQuestion({
      prompt: "Listen to four chords in a major key, following the <b>lowest</b> notes. Each chord is in root position, and the first is the key chord. Which progression is it?",
      choices: list,
      answer: name,
      explanation: `It is <b>${name}</b>: ${bassStory(name)} This is the bass line:`
        + staffBlock(bass(bassLine, inKey(key, "major", { figures: figuresOf(name) }))),
      slowReplay: true,
      audio: S.playable(stim, PROGRESSION_PERF),
    }, stim.score.events, (choice) => `In that progression ${bassStory(choice)}`, NOT_ASKED_YET);
  };
}

// --- What a lesson lets the learner hear ----------------------------------

const MIDDLE_C = line("C4")[0];
const intervalExample = (name) => {
  const notes = intervalOn(MIDDLE_C, name);
  return example(`<b>${cap(name)}</b>. ${INTERVALS[name].hear}`, treble([...notes, notes]));
};
const numberExample = (name) => example(`<b>${cap(name)}</b>, from the key note up to note ${numberOf(name)}.`,
  treble(degreeOn(MIDDLE_C, name)));
const chordExample = (name) => {
  const notes = chordOn(MIDDLE_C, name);
  return example(`<b>${cap(name)}</b>: ${makeOf(name)}. ${CHORDS[name].hear}`, treble([notes, ...notes]));
};
const progressionExample = (name, upper, lower) => example(`<b>${name}</b>. The music ${endingOf(name)}.`,
  grand(treble(line(upper)), bass(line(lower), { figures: figuresOf(name) })));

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
