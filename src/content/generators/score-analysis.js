/* content/generators/score-analysis.js - linked questions on one passage of a real
 * score, for Grades 6 to 8: a string quartet, a piano piece, a song or an orchestra.
 *
 * The passages are in content/data/scores.js. Each builder asks one thing the notes
 * settle (content/score-reading.js), or gives null. `extract.review` adds a question with
 * no one right answer, which the learner answers in their own words and then judges
 * against points read from the same notes.
 *
 * Default export: the module's API object.
 *   scoreQuestion(rng, grade) -> a Question with `extract.parts`
 *   scoresFor(grade) -> the passages the grade may be given
 *   printed(score) -> a score that has been read, without its silent staves
 *   partsFor(rng, score, grade) -> every part a passage can be asked
 *   systems(score, marked) -> the StaffSpecs that print it
 */
import audio from "../../audio.js";
import M from "../../music.js";
import N from "../../notation.js";
import RM from "../../rhythm-model.js";
import buildTasks from "../build-tasks.js";
import chordsInKey from "../chords-in-key.js";
import helpers from "../helpers.js";
import reading from "../score-reading.js";
import scoresData from "../data/scores.js";

const { pick, pickByAnswer, crossedPairs, staffBlock, cap, aOrAn } = helpers;
const { keyLabel, relativeKey } = buildTasks;
const { SCORES } = scoresData;
const { read, soundingAt, chordAt, keyAround, numeral } = reading;

const MOST_PARTS = 6;
const FEWEST_PARTS = 4;
// How often a kind that nearly every score offers is asked, where it is not always.
const SHARE = { composer: 0.5, crossing: 0.6 };

// --- What each grade may be given and asked -------------------------------------

// The most staves sounding, and the instruments whose transposition is asked about.
const GRADE = {
  6: { kinds: ["quartet", "piano", "song", "orchestra"], staves: 10, transposing: ["clarinet in B♭", "clarinet in A", "horn in F"] },
  7: { kinds: ["quartet", "song", "orchestra"], staves: 14, transposing: ["clarinet in B♭", "clarinet in A", "horn in F", "horn in D", "horn in E♭", "horn in E", "horn in G", "trumpet in D"] },
  8: { kinds: ["quartet", "orchestra"], staves: 24, transposing: ["clarinet in B♭", "clarinet in A", "horn in F", "horn in D", "horn in E♭", "horn in E", "horn in G", "trumpet in D"] },
};
const ORCHESTRAL_SHARE = { 6: 0.35, 7: 0.6, 8: 0.7 };

// A printed score leaves out the staves of parts that are silent throughout a page.
const lineOf = (part) => part.voices[0];
function printed(score) {
  return { ...score, parts: score.parts.filter((p) => lineOf(p).some((e) => e.notes.length)).map((p, index) => ({ ...p, index })) };
}

const scoresFor = (function () {
  const known = new Map();
  return (grade) => {
    if (!known.has(grade)) {
      known.set(grade, SCORES.filter((s) => GRADE[grade].kinds.includes(s.kind)).map((s) => printed(read(s)))
        .filter((s) => s.parts.length <= GRADE[grade].staves));
    }
    return known.get(grade);
  };
}());

// --- Reading the score -------------------------------------------------------------

const the = (part) => `the ${part.instrument.label}`;
const beatOf = (score) => RM.metre(score.metre).beat;
const beatName = (score, at) => `beat ${(at % score.barTicks) / beatOf(score) + 1} of bar ${Math.floor(at / score.barTicks) + 1}`;
const range = (n) => Array.from({ length: n }, (_, i) => i);
const single = (e) => e.notes.length === 1;
const transposes = (part) => !!part.instrument.interval && part.instrument.name !== "double bass";
const inScope = (part, grade) => !transposes(part) || GRADE[grade].transposing.includes(part.instrument.label);
// One stave for two instruments an octave apart has no one sounding pitch.
const onePitch = (part) => part.instrument.name !== "cello and double bass";
const inBar = (part, bar) => lineOf(part).filter((e) => e.bar === bar);
const midi = M.spelledToMidi;

// --- Parts ---------------------------------------------------------------------

const IMPERFECT = ["major", "minor", "augmented", "diminished"];
const PERFECT = ["perfect", "augmented", "diminished"];
const qualitiesOf = (number) => ([1, 4, 5].includes(M.simpleNumber(number)) || number % 7 === 1 ? PERFECT : IMPERFECT);
const intervalText = (quality, number) => M.compoundName(`${quality} ${M.ordinal(number)}`);

function intervalChoices(rng, { quality, number }) {
  const near = [number - 2, number - 1, number + 1, number + 2].filter((n) => n > 1 && (n > 8) === (number > 8));
  const altered = quality === "augmented" || quality === "diminished";
  const pool = [number, ...near].flatMap((n) => qualitiesOf(n).filter((q) => altered || !/ed$/.test(q) || PERFECT === qualitiesOf(n)).map((q) => [q, n]));
  const pairs = crossedPairs(rng, [quality, number], pool);
  return pairs && rng.shuffle(pairs.map(([q, n]) => intervalText(q, n)));
}

const written = (part) => (part.instrument.interval
  ? ` ${cap(the(part))} sounds ${aOrAn(intervalText(part.instrument.interval[1], part.instrument.interval[0]))} ${intervalText(part.instrument.interval[1], part.instrument.interval[0])} ${part.instrument.interval[2] > 0 ? "higher" : "lower"} than written.`
  : "");

function askInterval(rng, low, high, about, ask, why) {
  const iv = M.interval(low, high);
  if (!iv.quality || !IMPERFECT.concat("perfect").includes(iv.quality) || iv.number < 2) return null;
  const choices = intervalChoices(rng, iv);
  const answer = intervalText(iv.quality, iv.number);
  return choices && {
    ...about, prompt: ask, choices, answer,
    explanation: `${why} From ${M.spelledNoteName(low)} up to ${M.spelledNoteName(high)} is ${aOrAn(answer)} ${answer}.`,
  };
}

// Two notes that start together in different parts.
function betweenParts(rng, score, grade) {
  const parts = score.parts.filter((p) => inScope(p, grade) && onePitch(p));
  const pairs = parts.flatMap((a, i) => parts.slice(i + 1).flatMap((b) => lineOf(a).filter(single).flatMap((ea) => {
    const eb = lineOf(b).find((e) => e.at === ea.at && single(e));
    return eb ? [{ a, b, ea, eb }] : [];
  })));
  // An instrument that does not sound as written is what makes this hard, so it comes first.
  const hard = pairs.filter(({ a, b }) => transposes(a) !== transposes(b) || (grade > 6 && transposes(a)));
  const pool = hard.length && rng.bool(0.8) ? hard : pairs;
  if (!pool.length) return null;
  const { a, b, ea, eb } = pickByAnswer(rng, pool, (p) => {
    const iv = M.interval(...M.byPitch([p.ea.sounding[0], p.eb.sounding[0]]));
    return `${iv.quality} ${iv.number}`;
  });
  const [low, high] = M.byPitch([ea.sounding[0], eb.sounding[0]]);
  return askInterval(rng, low, high, { kind: "interval-between", marks: [ea, eb], about: [] },
    `Bar ${ea.bar + 1} has two notes marked *, in ${the(a)} and ${the(b)}. What is the interval between them <b>as they sound</b>?`,
    [a, b].filter((p) => p.instrument.interval).map(written).join("").trim() || "Both parts sound as written.");
}

// Two notes next to each other in one part, usually with something to work out.
function melodicInterval(rng, score) {
  const pairs = score.parts.flatMap((p) => lineOf(p).flatMap((e, i, line) => {
    const next = line[i + 1];
    if (!next || !single(e) || !single(next) || e.tie) return [];
    const [low, high] = M.byPitch([e.notes[0], next.notes[0]]);
    const iv = M.interval(low, high);
    return iv.number > 2 || /ed$/.test(iv.quality || "") ? [{ p, e, next, low, high, iv }] : [];
  }));
  if (!pairs.length) return null;
  const x = pickByAnswer(rng, pairs, (q) => `${q.iv.quality} ${q.iv.number}`);
  return askInterval(rng, x.low, x.high, { kind: "interval-melodic", marks: [x.e, x.next], about: [] },
    `What is the interval between the two notes marked * in ${the(x.p)} (bar ${x.e.bar + 1})?`, `Read them in the ${x.p.clef} clef.`);
}

function soundsAs(rng, score, grade) {
  const pool = score.parts.filter((p) => transposes(p) && GRADE[grade].transposing.includes(p.instrument.label))
    .flatMap((p) => range(score.bars).flatMap((bar) => {
      const first = inBar(p, bar).find((e) => e.notes.length);
      return first && single(first) ? [{ p, e: first }] : [];
    }));
  if (!pool.length) return null;
  const { p, e } = pick(rng, pool);
  const [number, quality, way] = p.instrument.interval;
  const others = [2, 3, 4, 5, 6, 7].flatMap((n) => (n === 4 || n === 5 ? ["perfect"] : ["major", "minor"]).map((q) => [q, n]));
  // The other choices are what instruments built in other keys would sound.
  const pairs = crossedPairs(rng, [quality, number], others.concat([["perfect", number], [quality, 4], [quality, 5]].filter(([q, n]) => qualitiesOf(n).includes(q))));
  const list = pairs || [[quality, number], ...rng.shuffle(others.filter(([q, n]) => q !== quality || n !== number)).slice(0, 3)];
  const names = list.map(([q, n]) => M.spelledNoteName(M.transpose(e.notes[0], n, q, way)));
  if (new Set(names).size < 4) return null;
  return {
    kind: "sounds-as", about: [p.instrument.label],
    prompt: `Which note does ${the(p)} <b>sound</b> when it plays its first note in bar ${e.bar + 1}?`,
    choices: rng.shuffle(names), answer: names[0],
    explanation: `${written(p).trim()} So a written ${M.spelledNoteName(e.notes[0])} sounds as ${names[0]}.`,
  };
}

// The key a bar is in: its own, or that of the bars on both sides if they agree.
function keyOf(score, bar) {
  const own = keyAround(score, Math.min(bar, score.bars - 2));
  if (own) return own;
  const [before, after] = [bar >= 2 && keyAround(score, bar - 2), bar + 1 < score.bars - 1 && keyAround(score, bar + 1)];
  return before && after && before.key === after.key && before.mode === after.mode ? before : null;
}

const POSITIONS = ["", "b", "c", "d"];
function chordsIn(score) {
  const beat = beatOf(score);
  return range(score.bars * Math.floor(score.barTicks / beat)).flatMap((i) => {
    const at = i * beat;
    const key = keyOf(score, Math.floor(at / score.barTicks));
    const chord = key && chordAt(score, at, at + beat);
    // Without its root on the beat, a chord could be taken for the one a 3rd above.
    const rooted = chord && soundingAt(score, at, at + 1).some(({ note }) => midi(note) % 12 === midi(chord.root) % 12);
    const name = rooted && numeral(chord, key);
    return name ? [{ at, key, chord, name }] : [];
  });
}

function chord(rng, score) {
  const pool = chordsIn(score).filter(({ chord: c, name }) => (c.seventh == null ? c.inversion < 3 : /^V7|^ii/.test(name)));
  if (!pool.length) return null;
  const { at, key, chord: c, name } = pickByAnswer(rng, pool, (x) => x.name);
  const position = POSITIONS[c.inversion];
  const roman = position ? name.slice(0, -1) : name;
  const sevenths = c.seventh != null;
  const numerals = sevenths ? ["V7", key.mode === "major" ? "ii7" : "iiø7"] : chordsInKey.triadsIn(key.key, key.mode).filter((t) => t.usual).map((t) => t.roman);
  if (!numerals.includes(roman)) return null;
  const pairs = crossedPairs(rng, [roman, position], numerals.flatMap((r) => POSITIONS.slice(0, sevenths ? 4 : 3).map((p) => [r, p])));
  if (!pairs) return null;
  const label = keyLabel(key);
  const names = c.notes.map((n) => M.spelledName(n));
  return {
    kind: "chord", about: [label], namesKey: true,
    prompt: `At bar ${Math.floor(at / score.barTicks) + 1} the music is in <b>${label}</b>. Which chord is heard on ${beatName(score, at)}?`,
    choices: rng.shuffle(pairs.map((x) => x.join(""))), answer: name,
    explanation: `The notes sounding are ${M.andList(names)}, which make ${name} in ${label}. The lowest is ${names[c.inversion]}, ${["the root", "so it is in first inversion", "so it is in second inversion", "so it is in third inversion"][c.inversion]}.`,
  };
}

const same = (a, b) => a.key === b.key && a.mode === b.mode;
function relatives({ key, mode }) {
  const at = (number, quality, dir) => M.spelledName(M.transpose(M.parseSpelled(key), number, quality, dir), { unicode: false });
  const near = [{ key, mode }, { key: at(5, "perfect", 1), mode }, { key: at(4, "perfect", 1), mode }];
  return near.flatMap((k) => [k, relativeKey(k)]);
}

function keySettled(rng, score) {
  const pool = range(score.bars - 1).map((bar) => ({ bar, key: keyAround(score, bar) })).filter((x) => x.key);
  if (!pool.length) return null;
  const { bar, key } = pickByAnswer(rng, pool, (x) => x.key.key + x.key.mode);
  const near = relatives(key).filter((k) => !same(k, key));
  // The relative and one more pair of relatives, so that no choice is the odd one out.
  const pair = pick(rng, [near.slice(1, 3), near.slice(3, 5)]);
  const labels = [key, near[0], ...pair].map((k) => keyLabel(k));
  if (new Set(labels).size < 4) return null;
  const scale = M.scale(key.key, key.mode === "major" ? "major" : "harmonicMinor").map((n) => M.spelledName(n));
  return {
    kind: "key", about: [labels[0]], asksKey: true,
    prompt: `Which key is the music in at bars ${bar + 1} and ${bar + 2}?`,
    choices: rng.shuffle(labels), answer: labels[0],
    explanation: `Every note there belongs to ${labels[0]}, including its leading note, ${scale[6]}, and its 4th, ${scale[3]}, and its tonic chord is heard.`,
  };
}

// Two parts with the same rhythm and the same notes through a bar, some octaves apart.
function doubling(rng, score) {
  const lines = (bar) => score.parts.filter(onePitch).map((p) => ({ p, notes: inBar(p, bar) })).filter(({ notes }) => notes.filter(single).length >= 3 && notes.every((e) => e.rest || single(e)));
  const twins = (a, b) => a.notes.length === b.notes.length && a.notes.every((e, i) => e.at === b.notes[i].at && e.ticks === b.notes[i].ticks && e.rest === b.notes[i].rest
    && (e.rest || (midi(e.sounding[0]) - midi(b.notes[i].sounding[0])) % 12 === 0));
  const pool = range(score.bars).flatMap((bar) => {
    const all = lines(bar);
    return all.flatMap((a) => {
      const like = all.filter((b) => b !== a && twins(a, b));
      const unlike = score.parts.filter((p) => p !== a.p && onePitch(p) && !like.some((b) => b.p === p) && inBar(p, bar).some((e) => e.notes.length));
      return like.length === 1 && unlike.length >= 2 ? [{ bar, a: a.p, b: like[0].p, unlike }] : [];
    });
  });
  if (!pool.length) return null;
  const { bar, a, b, unlike } = pickByAnswer(rng, pool, (x) => x.b.instrument.label);
  const [x, y] = [a, b].map((p) => inBar(p, bar).find((e) => e.notes.length).sounding[0]);
  const gap = Math.abs(midi(x) - midi(y)) / 12;
  const apart = gap === 0 ? "at the same pitch" : `${gap === 1 ? "an octave" : `${gap} octaves`} ${midi(y) > midi(x) ? "higher" : "lower"}`;
  return {
    kind: "doubling", about: [],
    prompt: `Which part plays the same tune as ${the(a)} in bar ${bar + 1}, at the same pitch or some octaves away?`,
    choices: rng.shuffle([b, ...rng.shuffle(unlike).slice(0, 3)].map((p) => cap(p.instrument.label))), answer: cap(b.instrument.label),
    explanation: `${cap(the(b))} doubles ${the(a)}: the same rhythm and the same notes, sounding ${apart}.`,
  };
}

// Which part sounds highest or lowest, where the page may suggest another.
function extremePart(rng, score, grade) {
  const highest = rng.bool();
  const pool = range(score.bars).flatMap((bar) => {
    const tops = score.parts.filter((p) => onePitch(p)).flatMap((p) => {
      const notes = inBar(p, bar).flatMap((e) => e.sounding).map(midi);
      return notes.length ? [{ p, at: highest ? Math.max(...notes) : Math.min(...notes) }] : [];
    }).sort((a, b) => (highest ? b.at - a.at : a.at - b.at));
    return tops.length >= 4 && tops[0].at !== tops[1].at && tops.every(({ p }) => inScope(p, grade)) ? [{ bar, tops }] : [];
  }).filter(({ tops }) => tops[0].p.index !== (highest ? 0 : score.parts.length - 1));
  if (!pool.length) return null;
  const { bar, tops } = pickByAnswer(rng, pool, (x) => x.tops[0].p.instrument.label);
  const answer = cap(tops[0].p.instrument.label);
  return {
    kind: "extreme-part", about: [],
    prompt: `Which part <b>sounds</b> the ${highest ? "highest" : "lowest"} note in bar ${bar + 1}?`,
    choices: rng.shuffle(tops.slice(0, 4).map(({ p }) => cap(p.instrument.label))), answer,
    explanation: `Its ${highest ? "highest" : "lowest"} note there sounds as ${M.midiToName(tops[0].at, true)}, and ${the(tops[1].p)} reaches only ${M.midiToName(tops[1].at, true)}.${written(tops[0].p)}`,
  };
}

function crossing(rng, score) {
  const pool = score.parts.slice(0, -1).flatMap((a, i) => {
    const b = score.parts[i + 1];
    if (![a, b].every((p) => p.instrument.family === "strings" && onePitch(p))) return [];
    const over = range(score.bars).filter((bar) => inBar(a, bar).some((e) => single(e) && inBar(b, bar).some((f) => single(f)
      && f.at < e.at + e.ticks && e.at < f.at + f.ticks && midi(f.sounding[0]) > midi(e.sounding[0]))));
    return over.length === 1 ? [{ a, b, bar: over[0] }] : [];
  });
  if (!pool.length) return null;
  const { a, b, bar } = pick(rng, pool);
  const answer = `Bar ${bar + 1}`;
  return {
    kind: "crossing", about: [],
    prompt: `In which bar does ${the(b)} go <b>above</b> ${the(a)}?`,
    choices: [bar, ...rng.shuffle(range(score.bars).filter((x) => x !== bar)).slice(0, 3)].sort((x, y) => x - y).map((x) => `Bar ${x + 1}`), answer,
    explanation: `The parts cross in bar ${bar + 1}: for a moment ${the(b)} is the higher of the two. Everywhere else it stays at or below ${the(a)}.`,
  };
}

// A figure that a second part takes up after the first, starting on any note.
const FIGURE = 4;
const LATEST = 2; // bars between the two entries
function figuresOf(part) {
  const line = lineOf(part);
  return line.flatMap((first, i) => {
    const notes = line.slice(i, i + FIGURE);
    if (notes.length < FIGURE || !notes.every(single) || (i && line[i - 1].tie)) return [];
    const steps = notes.slice(1).map((e, k) => M.diatonic(e.notes[0]) - M.diatonic(notes[k].notes[0]));
    const varied = new Set(steps).size > 1 && steps.some((x) => x) && new Set(notes.map((e) => e.ticks)).size > 1;
    return varied ? [{ part, at: first.at, bar: first.bar, shape: `${notes.map((e) => e.ticks)}|${steps}` }] : [];
  });
}
function imitation(rng, score) {
  const all = score.parts.flatMap(figuresOf);
  const pool = all.flatMap((x) => {
    const opens = !all.some((y) => y.part === x.part && y.bar === x.bar && y.at < x.at);
    const alike = all.filter((y) => y.shape === x.shape && y.part !== x.part);
    const owners = [...new Set(alike.map((y) => y.part))];
    if (!opens || owners.length !== 1) return [];
    const entry = alike.reduce((a, b) => (b.at < a.at ? b : a));
    const later = entry.at - x.at;
    const others = score.parts.filter((p) => p !== x.part && p !== owners[0]);
    return later > 0 && later <= LATEST * score.barTicks && others.length >= 2 ? [{ x, entry, others }] : [];
  });
  if (!pool.length) return null;
  const { x, entry, others } = pickByAnswer(rng, pool, (o) => o.entry.part.instrument.label);
  return {
    kind: "imitation", about: [],
    prompt: `${cap(the(x.part))} has a figure that starts on ${beatName(score, x.at)}. Which part <b>imitates</b> it?`,
    choices: rng.shuffle([entry.part, ...rng.shuffle(others).slice(0, 3)].map((p) => cap(p.instrument.label))), answer: cap(entry.part.instrument.label),
    explanation: `${cap(the(entry.part))} takes it up on ${beatName(score, entry.at)}, with the same rhythm and the same rises and falls.`,
  };
}

function sameRhythm(rng, score) {
  const rhythm = (p, bar) => inBar(p, bar).map((e) => `${e.ticks}${e.rest ? "r" : ""}`).join();
  const tune = (p, bar) => inBar(p, bar).map((e) => e.notes.map((n) => midi(n)).join("+")).join();
  const pool = score.bars < 5 ? [] : score.parts.flatMap((p) => range(score.bars).flatMap((bar) => {
    const notes = inBar(p, bar).filter((e) => e.notes.length);
    if (notes.length < 3 || new Set(notes.map((e) => e.ticks)).size < 2) return [];
    const like = range(score.bars).filter((b) => b !== bar && rhythm(p, b) === rhythm(p, bar));
    return like.length === 1 && tune(p, like[0]) !== tune(p, bar) ? [{ p, bar, like: like[0] }] : [];
  }));
  if (!pool.length) return null;
  const { p, bar, like } = pickByAnswer(rng, pool, (x) => x.like);
  const others = rng.shuffle(range(score.bars).filter((b) => b !== bar && b !== like)).slice(0, 3);
  return {
    kind: "same-rhythm", about: [],
    prompt: `Look at ${the(p)} in bar ${bar + 1}. In which other bar does it have the <b>same rhythm</b> with different notes?`,
    choices: [like, ...others].sort((a, b) => a - b).map((b) => `Bar ${b + 1}`), answer: `Bar ${like + 1}`,
    explanation: `Bars ${Math.min(bar, like) + 1} and ${Math.max(bar, like) + 1} share every note value in ${the(p)}, and no other bar does. Keeping the rhythm while the notes change makes them sound related.`,
  };
}

function respelled(rng, score) {
  const pool = score.parts.flatMap((p) => lineOf(p).flatMap((e, i, line) => {
    const next = line[i + 1];
    return next && single(e) && single(next) && midi(e.notes[0]) === midi(next.notes[0]) && e.notes[0].letter !== next.notes[0].letter ? [{ p, e }] : [];
  }));
  if (pool.length !== 1) return null;
  const { p, e } = pool[0];
  const others = rng.shuffle(range(score.bars).filter((b) => b !== e.bar)).slice(0, 3);
  return {
    kind: "respelled", about: [],
    prompt: `In which bar does ${the(p)} have a note that is followed by the same sound spelled another way?`,
    choices: [e.bar, ...others].sort((x, y) => x - y).map((b) => `Bar ${b + 1}`), answer: `Bar ${e.bar + 1}`,
    explanation: `${M.spelledName(e.notes[0])} in bar ${e.bar + 1} is followed by its enharmonic equivalent: a new name for the same key on a piano.`,
  };
}

const COMPOSERS = [
  ["Baroque", ["Henry Purcell", "Johann Sebastian Bach", "Antonio Vivaldi", "George Frideric Handel"]],
  ["Classical", ["Joseph Haydn", "Wolfgang Amadeus Mozart", "Luigi Boccherini"]],
  ["Romantic", ["Franz Liszt", "Johannes Brahms", "Pyotr Tchaikovsky", "Frédéric Chopin"]],
  ["Twentieth century", ["Béla Bartók", "Igor Stravinsky", "Dmitri Shostakovich"]],
];
function composer(rng, score) {
  if (!score.evidence) return null;
  const others = COMPOSERS.filter(([period]) => period !== score.period).map(([period, names]) => `${pick(rng, names)} (${period})`);
  const answer = `${score.composer} (${score.period})`;
  return {
    kind: "composer", about: [],
    prompt: "Who is most likely to have composed this music?",
    choices: rng.shuffle([answer, ...rng.shuffle(others).slice(0, 2)]), answer,
    explanation: `It is by ${score.composer} (${score.lifespan}). ${score.evidence}`,
  };
}

const BUILDERS = [betweenParts, melodicInterval, soundsAs, chord, keySettled, doubling, extremePart, crossing, imitation, sameRhythm, respelled, composer];
const partsFor = (rng, score, grade) => BUILDERS.flatMap((build) => build(rng, score, grade) || []);

// --- The question the learner judges ----------------------------------------------------------

const LOUD = ["pp", "p", "mp", "mf", "f", "ff"];
const barsText = (bars) => `bar${bars.length > 1 ? "s" : ""} ${M.andList(bars.map((b) => b + 1))}`;

// What the notes show about how full the music is and where it changes.
function textureFacts(score) {
  const playing = range(score.bars).map((bar) => score.parts.filter((p) => inBar(p, bar).some((e) => e.notes.length)));
  const most = Math.max(...playing.map((p) => p.length));
  const least = Math.min(...playing.map((p) => p.length));
  const fullest = range(score.bars).filter((b) => playing[b].length === most);
  const thinnest = range(score.bars).filter((b) => playing[b].length === least);
  const marks = score.parts.flatMap((p) => lineOf(p).filter((e) => LOUD.includes(e.dynamic)).map((e) => ({ bar: e.bar, at: e.at, level: e.dynamic })))
    .sort((a, b) => a.at - b.at).filter((m, i, all) => !i || all[i - 1].level !== m.level);
  const busiest = score.parts.map((p) => ({ p, n: lineOf(p).filter((e) => e.notes.length).length })).sort((a, b) => b.n - a.n);
  return [
    least === most ? `All ${score.parts.length} staves have notes in every bar, so the change is not in how many play.`
      : `The music is fullest in ${barsText(fullest)}, where ${most} staves have notes, and thinnest in ${barsText(thinnest)}, with ${least}.`,
    marks.length > 1 ? `The dynamics are marked ${M.andList(marks.slice(0, 5).map((m) => `<i>${m.level}</i> (bar ${m.bar + 1})`))}.`
      : `${marks.length ? `The only level marked is <i>${marks[0].level}</i>` : "No dynamics are marked"}, so look at rhythm and register for any change of mood.`,
    busiest[0].n > busiest[1].n ? `${cap(the(busiest[0].p))} has the most notes. Did you say whether that makes it the tune or the accompaniment?` : null,
  ].filter(Boolean);
}

function phraseFacts(score) {
  const top = lineOf(score.parts[0]);
  const rests = [...new Set(top.filter((e, i) => e.rest && i && top[i - 1].notes.length).map((e) => e.bar))];
  const long = Math.max(...top.filter((e) => e.notes.length).map((e) => e.ticks));
  const held = [...new Set(top.filter((e) => e.notes.length && e.ticks === long).map((e) => e.bar))];
  return [
    rests.length ? `${cap(the(score.parts[0]))} has a rest after a note in ${barsText(rests)}: a possible place for a phrase to end.` : `${cap(the(score.parts[0]))} never rests after a note, so the phrases have to be found from the harmony and the rhythm.`,
    held.length <= 3 ? `Its longest notes are in ${barsText(held)}, and phrases often end on one.` : null,
    "You gave each phrase by its bar numbers, with none left out.",
    "You gave a reason for each ending: a cadence, a rest, a long note, or an idea that starts again.",
  ].filter(Boolean);
}

const REVIEWS = [
  { kind: "phrases", when: (score) => score.bars >= 8 && score.parts[0].instrument.name !== "piano left hand",
    prompt: "How would you divide this passage into phrases? Give the bars of each one, and your reasons.", items: phraseFacts },
  { kind: "texture", when: () => true,
    prompt: "Describe the texture of this passage and how it changes. Say who has the tune, who accompanies, and where the mood shifts, with bar numbers.", items: textureFacts },
];

function reviewOf(rng, score) {
  const { prompt, items } = pick(rng, REVIEWS.filter((r) => r.when(score)));
  return { ask: prompt, intro: "More than one answer can be right, so this isn't marked. Tick what yours covered:", items: items(score) };
}

// --- Printing and playing -------------------------------------------------------------------

const BARS_PER_LINE = 4;
const FULL_BAR = 7; // events, beyond which two bars fill a line
const barsPerLine = (score) => (Math.max(...score.parts.map((p) => lineOf(p).length / score.bars)) > FULL_BAR ? BARS_PER_LINE / 2 : BARS_PER_LINE);

function staveSpec(score, part, from, to, marked) {
  const all = lineOf(part).filter((e) => e.bar >= from && e.bar < to);
  const next = lineOf(part)[lineOf(part).indexOf(all[all.length - 1]) + 1];
  const spans = (open, close) => {
    const out = [];
    let start = null;
    all.forEach((e, i) => {
      if (close(e) && start != null && start.i !== i) { out.push([start.i, i, start.what]); start = null; }
      if (open(e)) start = { i, what: open(e) };
    });
    return out;
  };
  const barlines = all.flatMap((e, i) => (i < all.length - 1 && all[i + 1].bar !== e.bar ? [i] : []));
  const values = all.map((e) => ({ duration: e.duration, dots: e.dots, rest: e.rest }));
  return {
    name: part.instrument.label, clef: part.clef,
    keySignature: part.sig ? M.keySignature(MAJOR_BY_SHARPS[part.sig + 7], "major") : null,
    ...(from ? { barNumber: from + 1, metre: score.metre } : { timeSignature: score.metre }),
    accidentals: "bar", barlines,
    beams: RM.barBeams({ timeSignature: score.metre, events: values, barlines }),
    slurs: spans((e) => e.slurs.includes("("), (e) => e.slurs.includes(")")).map(([a, b]) => [a, b]),
    hairpins: spans((e) => (e.pins.includes("<") ? "cresc" : e.pins.includes(">") && "dim"), (e) => e.pins.length || e.dynamic),
    ...(to === score.bars ? { endBar: "none" } : {}),
    notes: all.map((e) => {
      const column = (e.notes.length ? e.notes : [M.spelled("B", 0, 4)]).map((n) => ({ ...n, duration: e.duration, dots: e.dots }));
      const [head] = column;
      if (e.rest) head.rest = true;
      ["articulation", "ornament", "dynamic"].forEach((f) => { if (e[f]) head[f] = e[f]; });
      if (e.grace) head.grace = { note: e.grace };
      if (e.tie && (e !== all[all.length - 1] || !next)) column.forEach((n) => { n.tieToNext = true; });
      if (marked.includes(e)) head.mark = true;
      return column.length === 1 ? head : column;
    }),
  };
}

const MAJOR_BY_SHARPS = ["Cb", "Gb", "Db", "Ab", "Eb", "Bb", "F", "C", "G", "D", "A", "E", "B", "F#", "C#"];

function systems(score, marked = []) {
  const size = barsPerLine(score);
  return range(Math.ceil(score.bars / size)).map((i) => ({
    staves: score.parts.map((p) => staveSpec(score, p, i * size, Math.min((i + 1) * size, score.bars), marked)),
    ...(score.kind === "piano" ? { brace: true } : {}),
  }));
}

// Seconds to a crotchet, from the speed the tempo heading suggests.
/** @type {[RegExp, number][]} */
const PACE = [[/prest|vivace/i, 0.42], [/allegr/i, 0.5], [/andant|moderat|menuet|minuet/i, 0.75], [/adagio|larg|lento/i, 1.1]];
function soundOf(score) {
  const beatSec = (PACE.find(([word]) => word.test(score.tempo)) || [/./, 0.65])[1];
  const T = RM.valueTicks("q");
  const events = score.parts.flatMap((p) => p.voices.flatMap((line) => line.flatMap((e, i) => {
    if (!e.notes.length || (line[i - 1] && line[i - 1].tie)) return [];
    let ticks = e.ticks;
    for (let k = i; line[k].tie && line[k + 1]; k++) ticks += line[k + 1].ticks;
    return [{ at: e.at / T, beats: ticks / T, notes: e.sounding }];
  }))).sort((a, b) => a.at - b.at);
  return () => audio.events(events, beatSec);
}

// --- A set ------------------------------------------------------------------------------------

const PRINTED = {
  quartet: "a string quartet", piano: "a piano piece", song: "a song with piano", orchestra: "an orchestral score",
};
const creditOf = (s) => `<p>${s.composer} (${s.lifespan}), ${s.work}, from bar ${s.first}. Edition: <a href="${s.source}" target="_blank" rel="noopener">Mutopia Project</a>, CC0 1.0.</p>`;

function drawScore(rng, grade) {
  const all = scoresFor(grade);
  const orchestral = rng.bool(ORCHESTRAL_SHARE[grade]);
  const kind = all.filter((s) => (s.kind === "orchestra") === orchestral);
  const pool = kind.length ? kind : all;
  // A period first, then a work, as some have many more passages than others.
  const { period } = pickByAnswer(rng, pool, (s) => s.period);
  return pickByAnswer(rng, pool.filter((s) => s.period === period), (s) => s.work);
}

const MOST_TRIES = 60;
function scoreQuestion(rng, grade) {
  for (let i = 0; i < MOST_TRIES; i++) {
    const score = drawScore(rng, grade);
    const parts = [];
    // What an instrument sounds is asked whenever it can be, as few passages have one.
    const all = rng.shuffle(partsFor(rng, score, grade)).filter((p) => rng.bool(SHARE[p.kind] || 1));
    all.sort((a, b) => Number(b.kind === "sounds-as") - Number(a.kind === "sounds-as"));
    all.forEach((p) => {
      const clash = parts.some((q) => (p.marks && q.marks) || (p.asksKey && q.namesKey) || (p.namesKey && q.asksKey));
      if (parts.length < MOST_PARTS && !clash) parts.push(p);
    });
    if (parts.length < FEWEST_PARTS) continue;
    const marks = parts.flatMap((p) => p.marks || []);
    const specs = systems(score, marks);
    const heading = score.tempo ? ` It is headed <i>${score.tempo.replace(/\./g, "").replace(/[A-Z]{2,}/g, (w) => cap(w.toLowerCase()))}</i>.` : "";
    const text = `Read these ${score.bars} bars from ${PRINTED[score.kind]}, then answer the questions about them.${heading}`;
    const asked = parts.map(({ marks: _m, namesKey: _n, asksKey: _a, ...p }) => ({ format: "pick", ...p }));
    return {
      prompt: `${text}<div class="full-score">${specs.map(staffBlock).join("")}</div>`,
      a11yText: `${text.replace(/<[^>]+>/g, "")} ${specs.map((spec) => N.describe(spec)).join(" ")}`,
      extract: { parts: asked, review: reviewOf(rng, score), credit: creditOf(score) },
      audio: soundOf(score),
      meta: { type: "score", about: asked.flatMap((p) => p.about), kind: score.kind, excerpt: score.id },
    };
  }
  throw new Error(`No Grade ${grade} score set in ${MOST_TRIES} tries`);
}

const api = { scoreQuestion, scoresFor, printed, partsFor, systems };

export default api;
