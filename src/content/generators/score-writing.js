/* content/generators/score-writing.js - question generators for writing music over a given harmony
 * (Grades 7 and 8).
 *
 * Each starts from a melody drawn over chords by compose.js, and prints some of the music it
 * makes with them. What the learner writes is read by score-check.js against those chords, never
 * compared with the music they came from, which is shown afterwards as one answer of many.
 *
 * Default export: the generators, each taking the seeded rng and returning a fresh Question
 * (see core/validate.js).
 *   decorationQuestion   rewrite a plain melody with suspensions and other decoration
 *   soloQuestion         continue a solo over a piano accompaniment
 *   trioQuestion         continue two violins over a figured bass
 *   keyboardQuestion     complete the outline of a keyboard piece
 */
import M from "../../music.js";
import RM from "../../rhythm-model.js";
import N from "../../notation.js";
import VL from "../../voice-leading.js";
import scoreCheck from "../../score-check.js";
import audio from "../../audio.js";
import staffSound from "../../staff-sound.js";
import instrumentsData from "../data/instruments.js";
import helpers from "../helpers.js";
import buildTasks from "../build-tasks.js";
import chordsInKey from "../chords-in-key.js";
import melodyLines from "../melody-lines.js";
import composing from "./compose.js";

const { pick, drawUntil, staffBlock } = helpers;
const { keyLabel, sameKey } = buildTasks;
const { figureFor } = chordsInKey;
const { compose, reachOf, sing, pitchesOf } = composing;
const midi = M.spelledToMidi;
const lastOf = (list) => list[list.length - 1];

const BARS = 8;
const GIVEN = 2;
const COLUMNS = 12; // to a line of music, where an answer is printed
const [TONIC, SUPERTONIC, DOMINANT, SUBMEDIANT] = [1, 2, 5, 6];

// --- Harmony ----------------------------------------------------------------------

const QUALITY = { major: "major", minor: "minor", diminished: "diminished", augmented: "augmented" };
const stack = (root, intervals) => [root, ...intervals.map(([number, quality]) => M.transpose(root, number, quality))];
const SEVENTH = [[3, "major"], [5, "perfect"], [7, "minor"]];

// Richer chords that may stand for a plain one, with the numeral of each. `next` is the degree it leads to.
function richer({ key, mode }, degree, next, grade) {
  const triad = M.triad(key, mode, degree);
  const numeral = M.romanNumeral(key, mode, degree);
  const dominantOf = (root) => stack(root, SEVENTH);
  return [
    degree === DOMINANT && next === TONIC && { notes: M.seventh(key, mode, degree), roman: `${numeral}7` },
    degree === SUPERTONIC && next === DOMINANT && { notes: M.seventh(key, mode, degree), roman: `${numeral}7` },
    degree === SUBMEDIANT && next === SUPERTONIC && mode === "major" && { notes: M.seventh(key, mode, degree), roman: `${numeral}7` },
    degree === SUPERTONIC && next === DOMINANT && mode === "minor" && { notes: stack(M.transpose(M.triad(key, mode, TONIC)[0], 2, "minor"), [[3, "major"], [5, "perfect"]]), roman: "♭II", inversion: 1 },
    grade > 7 && degree === SUPERTONIC && next === DOMINANT && { notes: dominantOf(triad[0]), roman: "V7/V" },
    grade > 7 && degree === SUBMEDIANT && next === SUPERTONIC && mode === "major" && { notes: dominantOf(triad[0]), roman: "V7/ii" },
  ].filter(Boolean);
}

function nameOf(notes) {
  const root = M.spelledName(notes[0]);
  const quality = M.triadQuality(notes.slice(0, 3));
  if (notes.length < 4) return `the ${root} ${QUALITY[quality]} chord`;
  if (quality !== "major") return `the 7th chord on ${root}`;
  return M.interval(notes[0], notes[3]).quality === "minor" ? `the ${root}7 chord` : `the 7th chord on ${root}`;
}

// The chords of a melody from compose.js, some made richer, as { notes, roman, label, from, to }.
function harmonyOf(rng, { slots, chords, timeSignature }, grade) {
  const { bar } = RM.metre(timeSignature);
  return chords.map(({ key, degree }, i) => {
    const next = chords[i + 1] && sameKey(chords[i + 1].key, key) ? chords[i + 1].degree : 0;
    const triad = M.triad(key.key, key.mode, degree);
    // A diminished triad is at home in first inversion.
    const plain = { notes: triad, roman: M.romanNumeral(key.key, key.mode, degree), ...(M.triadQuality(triad) === "diminished" && { inversion: 1 }) };
    const chord = rng.bool(0.6) ? pick(rng, [plain, ...richer(key, degree, next, grade)].slice(-3)) : plain;
    const from = slots[i].bar * bar + slots[i].at;
    return { ...chord, key, degree, label: nameOf(chord.notes), from, to: from + RM.valueTicks(slots[i].duration, slots[i].dots) };
  });
}

// --- The given parts --------------------------------------------------------------

const PARALLEL = 100;
const WIDE = 40;
const inOctaves = (n, low, high) => [1, 2, 3, 4, 5].map((octave) => M.spelled(n.letter, n.accidental, octave)).filter((m) => midi(m) >= midi(low) && midi(m) <= midi(high));
const isParallel = (from, to) => M.consecutives(from, to).length > 0;

// The cheapest way through one option for each chord.
function cheapest(options, costOf) {
  let ways = options[0].map((o) => ({ cost: costOf(null, o, 0), way: [o] }));
  options.slice(1).forEach((list, i) => {
    ways = list.map((o) => ways.map(({ cost, way }) => ({ cost: cost + costOf(lastOf(way), o, i + 1), way: [...way, o] })).reduce((a, b) => (b.cost < a.cost ? b : a)));
  });
  return ways.reduce((a, b) => (b.cost < a.cost ? b : a)).way;
}

const LOW = M.spelled("E", 0, 2);
const HIGH = M.spelled("C", 0, 4);
/** A bass note for each chord, with its `inversion`. `tops` are the notes of the parts over each chord as it starts and as it ends. */
function bassUnder(harmony, tops) {
  const isCadence = (i) => i >= harmony.length - 2 || i === 0;
  const options = harmony.map(({ notes, inversion }, i) => (inversion !== undefined ? [inversion] : isCadence(i) ? [0] : [0, 1])
    .flatMap((inv) => inOctaves(notes[inv], LOW, HIGH).map((note) => ({ note, inversion: inv }))));
  return cheapest(options, (before, { note, inversion }, i) => {
    const leading = harmony[i].degree === DOMINANT && inversion === 1 && tops[i].starts.some((n) => M.sameName(n, note));
    const cost = inversion * 2 + (leading ? PARALLEL : 0);
    if (!before) return cost + Math.abs(midi(note) - midi(M.spelled("C", 0, 3)));
    const move = Math.abs(midi(note) - midi(before.note));
    const clash = tops[i].starts.some((n, p) => isParallel([before.note, tops[i - 1].ends[p]], [note, n]));
    return cost + (move || 4) + (move > 9 && move !== 12 ? WIDE : 0) + (clash ? PARALLEL : 0) + (VL.isAugmented(before.note, note) ? WIDE : 0);
  });
}

// Three notes of each chord close together, moving as little as they can.
function handOver(harmony, bass, low, high) {
  const options = harmony.map(({ notes }) => {
    const wanted = notes.length > 3 ? [notes[0], notes[1], notes[3]] : notes;
    return [0, 1, 2].flatMap((turn) => inOctaves(wanted[turn], low, high).map((first) => {
      const place = (n, over) => inOctaves(n, over, M.spelled("C", 0, 8)).find((m) => midi(m) > midi(over));
      const second = place(wanted[(turn + 1) % 3], first);
      return [first, second, second && place(wanted[(turn + 2) % 3], second)];
    })).filter((set) => set.every(Boolean) && midi(set[2]) <= midi(high));
  });
  return cheapest(options, (before, set, i) => {
    if (!before) return 0;
    const moved = set.reduce((sum, n, k) => sum + Math.abs(midi(n) - midi(before[k])), 0);
    return moved + (isParallel([bass[i - 1].note, ...before], [bass[i].note, ...set]) ? PARALLEL : 0);
  });
}

const event = (notes, duration, dots = 0) => ({ notes, duration, dots, rest: false, tie: false });
const fromSlots = (slots, notesAt) => slots.map(({ duration, dots }, i) => event(notesAt(i), duration, dots));
const QUAVER = RM.TICKS_PER_CROTCHET / 2;
// Broken chords in quavers: the lowest note, then the others in turn.
const BROKEN = [0, 2, 1, 2];
const BROKEN_IN_THREES = [0, 1, 2];
function broken(slots, hands, timeSignature) {
  const pattern = RM.metre(timeSignature).compound || timeSignature === "3/4" ? BROKEN_IN_THREES : BROKEN;
  return slots.flatMap(({ duration, dots, bar }, i) => {
    if (bar === lastOf(slots).bar) return [event(hands[i], duration, dots)];
    return Array.from({ length: RM.valueTicks(duration, dots) / QUAVER }, (_, k) => event([hands[i][pattern[k % pattern.length]]], "8"));
  });
}

const modelOf = (timeSignature, events) => ({ timeSignature, events, barlines: RM.expectedBarlines({ timeSignature, events }), tuplets: [], editable: events.map(() => true) });
const written = ({ notes, duration, dots, rest, tie }) => notes.map((n, i) => ({ ...n, ...(!i && { duration, dots, ...(rest && { rest }), ...(tie && { tieToNext: true }) }) }));

/** Events as a stave to print. */
function staveOf({ home, timeSignature }, clef, name, events, more = {}) {
  const barlines = RM.expectedBarlines({ timeSignature, events });
  return { clef, name, keySignature: M.keySignature(home.key, home.mode), timeSignature, accidentals: "bar", endBar: "final",
    notes: events.map(written), barlines, beams: RM.barBeams({ timeSignature, events, barlines }), ...more };
}
const figuresUnder = ({ home }, harmony, bass) => harmony.map(({ notes }, i) => figureFor(M.invert(notes, bass[i].inversion), bass[i].inversion, M.keySignature(home.key, home.mode)));
const withNumerals = (stave, harmony, bass) => ({ ...stave, notes: stave.notes.map((col, i) => [{ ...col[0], text: `${harmony[i].roman}${"/" === harmony[i].roman[2] ? "" : M.POSITION_LETTER[bass[i].inversion]}` }, ...col.slice(1)]) });

const startsAndEnds = (slots, ...lines) => {
  const counts = lines.map(({ events, timeSignature }) => RM.spans({ events, timeSignature }));
  let at = 0;
  return slots.map(({ duration, dots }) => {
    const [from, to] = [at, at + RM.valueTicks(duration, dots)];
    at = to;
    const sounding = (t) => lines.map(({ events }, l) => events[counts[l].findIndex(([a, b]) => a <= t && b > t)].notes[0]);
    return { starts: sounding(from), ends: sounding(to - 1) };
  });
};

// --- The task ---------------------------------------------------------------------

const REVIEW = {
  unity: "Something from the opening, a rhythm or a shape, comes back later.",
  shape: "Each line goes somewhere: it builds towards a high point, then relaxes.",
  tension: "Each suspension is heard: the note is held over, clashes on the beat, then falls.",
  tune: "The original melody can be heard under the decoration.",
  variety: "The decoration changes from bar to bar, and leaves some notes plain to rest on.",
  partner: "The solo and the piano sound like partners: one moves where the other holds.",
  bow: "It lies well for the player, with places to breathe or change bow.",
  equals: "The two violins are equals: they swap ideas, imitate, or take turns to lead.",
  style: "It sounds like the opening: the same kinds of rhythm, and no sudden change of style.",
  hands: "Each hand can be played as written, without stretches or tangles.",
  marks: "I know where I would add slurs, accents and changes of loudness.",
};

/**
 * A writing question. `lines` are { name, clef, instrument, reach, start, own, answer, isSung }: `start` the
 * events the editor opens with, of which `own` says which are the learner's, and `answer` one good way to go on.
 */
function writing({ tune, harmony, lines, given, bass, ask, review, needs = undefined, isStrict = false, style = "", brace = false, tells = "" }) {
  const { home, timeSignature } = tune;
  const keySignature = M.keySignature(home.key, home.mode);
  const range = ({ low, high }) => ({ minMidi: midi(M.fromDiatonic(M.diatonic(low) - 1)) + 1, maxMidi: midi(M.fromDiatonic(M.diatonic(high) + 1)) - 1 });
  const staves = (of) => [...(given.above || []), ...lines.map((line) => staveOf(tune, line.clef, line.name, of(line))), ...(given.below || [])];
  const check = checkFor(tune, harmony, lines, bass, { needs, isStrict, style });
  const sound = (all) => audio.events(staffSound.soundOf({ staves: all }), 60 / composing.SPEEDS.Andante * (RM.TICKS_PER_CROTCHET / RM.metre(timeSignature).beat));
  const playing = given.silent ? (all) => all.filter((s) => !given.silent.includes(s.name)) : (all) => all;
  const reaches = lines.map(({ reach }) => range(reach));
  const opening = { brace, staves: staves(({ start }) => start) };
  return {
    prompt: ask,
    a11yText: M.spokenAccidentals(`${helpers.plain(ask)} ${N.describe(opening)}`),
    choices: ["Correct", "Not yet"],
    answer: "Correct",
    explanation: `This is one of many ways to do it.${tells}${N.wrap({ brace, staves: staves(({ answer }) => answer) }, COLUMNS).map(({ spec }) => staffBlock(spec)).join("")}`,
    audio: () => sound(playing(staves(({ start, own }) => start.map((e, i) => (own[i] && !needs ? { ...e, rest: true } : e))))),
    meta: { key: home.key, mode: home.mode },
    buildTask: {
      check,
      clef: lines[0].clef,
      timeSignature,
      score: {
        brace, given, label: `Writing in ${keyLabel(home)}`,
        lines: lines.map(({ clef, name, start, own, reach }) => {
          const barlines = RM.expectedBarlines({ timeSignature, events: start });
          return { clef, name, keySignature, timeSignature, columns: start.map(({ notes }) => notes), editableCols: own.flatMap((mine, i) => (mine ? [i] : [])),
            rhythm: start.map(({ duration, dots, rest, tie }) => ({ duration, dots, rest, tie })), barlines, beams: RM.barBeams({ timeSignature, events: start, barlines }),
            endBar: "final", tools: ["duration", "dot", "rest", "tie", "insert", "barline"], maxColumns: 12 * BARS, range: range(reach) };
        }),
      },
      pianoRange: { from: Math.min(...reaches.map((r) => r.minMidi)), to: Math.max(...reaches.map((r) => r.maxMidi)) },
      praise: "It does what was asked",
      review: { intro: "None of this is marked, as good answers differ. Play yours again and tick what is true of it. Whatever is left is something to work on next time.", items: review.map((id) => REVIEW[id]) },
      untimed: true,
      playLabel: "Hear it all together",
      playAttempt: (model) => sound(playing([...(given.above || []), ...lines.map((line, l) => ({ ...staveOf(tune, line.clef, line.name, model.lines[l].events), barlines: model.lines[l].barlines })), ...(given.below || [])])),
      answerText: "any that does what was asked",
    },
  };
}

function checkFor({ home, timeSignature }, harmony, lines, bass, options) {
  return { check: "lines", home: { ...home, label: keyLabel(home) }, bars: BARS,
    chords: harmony.map(({ from, to, notes, label }) => ({ from, to, notes, label })), ...(bass && { bass: modelOf(timeSignature, bass) }),
    lines: lines.map(({ name, instrument, reach, isSung = true }) => ({ name, instrument, ...reach, isSung })), ...options };
}

// What the marking would say of the answer the question has ready.
function faultsOf(tune, harmony, lines, bass, options) {
  const { timeSignature } = tune;
  return scoreCheck.check(checkFor(tune, harmony, lines, bass, options), { timeSignature, lines: lines.map(({ answer }) => modelOf(timeSignature, answer)) })
    .diagnostics.filter(({ level, rule }) => level === "error" || ["hard-leap", "misspelt", "one-rhythm", "no-suspension"].includes(rule));
}

// The bars left to write, as a note to a beat for the learner to change.
function toWrite({ timeSignature }, count, resting) {
  const { bar, beat } = RM.metre(timeSignature);
  const { duration, dots } = RM.valueOfTicks(beat);
  return Array.from({ length: count * (bar / beat) }, () => event([resting], duration, dots));
}
const barsOf = ({ timeSignature }, events) => {
  const { bar } = RM.metre(timeSignature);
  return RM.spans({ events }).map(([start]) => Math.floor(start / bar));
};
// A line that is given in the bars `isGiven` allows, and the learner's in the rest.
function partly(tune, line, isGiven) {
  const bars = barsOf(tune, line.answer);
  const sig = M.keySignature(tune.home.key, tune.home.mode);
  let resting = M.stepInKey(line.answer[0].notes[0], 0, sig);
  const parts = Array.from({ length: BARS }, (_, b) => {
    const here = line.answer.filter((_e, i) => bars[i] === b);
    if (isGiven(b)) { resting = M.stepInKey(lastOf(here).notes[0], 0, sig); return here.map((e) => ({ e, own: false })); }
    return toWrite(tune, 1, resting).map((e) => ({ e, own: true }));
  }).flat();
  // A tie into a bar left to write has nothing to join.
  const start = parts.map(({ e, own }, i) => (e.tie && !own && parts[i + 1] && parts[i + 1].own ? { ...e, tie: false } : e));
  return { ...line, start, own: parts.map(({ own }) => own) };
}

/** @returns {any} */
const player = (name) => instrumentsData.INSTRUMENTS.find((i) => i.name === name);
const TRIES = 4000;
const RELATIONS = ["any", ""];

// --- Suspensions and decoration -----------------------------------------------------

const HALVES = { w: ["h", "h"], h: ["q", "q"], q: ["8", "8"], "h.": ["h", "q"], "q.": ["q", "8"] };
const IN_COMPOUND = { "h.": ["q.", "q."] };
const lengthOf = ({ duration, dots }) => `${duration}${dots ? "." : ""}`;
function split(e, notes, timeSignature) {
  const values = (RM.metre(timeSignature).compound && IN_COMPOUND[lengthOf(e)]) || HALVES[lengthOf(e)];
  return values.map((value, i) => event([notes[i]], value[0], value.length - 1));
}

// A plain line, one note to a chord, with a suspension or another decoration where `choose` asks for one.
function decorate(rng, line, { slots, timeSignature }, harmony, wanted) {
  const stepOf = (a, b) => M.diatonic(b) - M.diatonic(a);
  const out = line.map((e) => [{ ...e }]);
  const suspended = rng.shuffle(heldOver(line, slots, harmony)).slice(0, wanted);
  suspended.forEach((i) => { out[i] = split(line[i], [line[i - 1].notes[0], line[i].notes[0]], timeSignature); });
  line.forEach((e, i) => {
    const next = line[i + 1];
    if (!next || out[i].length > 1 || suspended.includes(i + 1) || !HALVES[lengthOf(e)]) return;
    const [a, b] = [e.notes[0], next.notes[0]];
    const by = stepOf(a, b);
    const between = pitchesOf(harmony[i].key).at(M.diatonic(a) + (Math.abs(by) === 2 ? by / 2 : -1));
    if (Math.abs(by) === 2 || by === 0) out[i] = split(e, [a, between], timeSignature);
  });
  suspended.forEach((i) => { const before = lastOf(out[i - 1]); if (M.sameSpelling(before.notes[0], out[i][0].notes[0])) before.tie = true; });
  return out.flat();
}

const NEEDS = { suspensions: 2, others: 3 };

// A line of one note to a chord, that likes to fall by step onto a strong beat, where a suspension can go.
const LINE_LOW = M.spelled("D", 0, 4);
const LINE_HIGH = M.spelled("G", 0, 5);
const FALLS = 6;
function plainLine(rng, { slots, home }, harmony) {
  const key = M.triad(home.key, home.mode, TONIC)[0];
  const options = harmony.map(({ notes }, i) => (i === harmony.length - 1 ? [key] : notes.slice(0, 3)).flatMap((n) => inOctaves(n, LINE_LOW, LINE_HIGH)));
  return cheapest(options, (before, n, i) => {
    if (!before) return 4 * rng.next();
    const move = Math.abs(midi(n) - midi(before));
    const falls = slots[i].weight && i < slots.length - 1 && M.diatonic(before) - M.diatonic(n) === 1 && !VL.holds(harmony[i], before);
    return (move || 3) + 4 * rng.next() + (move > 7 || VL.isAugmented(before, n) ? WIDE : 0) - (falls ? FALLS : 0);
  }).map((n, i) => event([n], slots[i].duration, slots[i].dots));
}

// Where holding on to the note before, a step above and outside the chord, would make a suspension.
const heldOver = (line, slots, harmony) => line.flatMap((e, i) => {
  if (!i || i === line.length - 1 || !slots[i].weight || !HALVES[lengthOf(e)]) return [];
  const [before, now] = [line[i - 1].notes[0], e.notes[0]];
  return M.diatonic(before) - M.diatonic(now) === 1 && !VL.holds(harmony[i], before) ? [i] : [];
});

function decorationQuestion(rng) {
  const violin = player("violin");
  const drawn = drawUntil(() => {
    const tune = compose(rng, { phrases: 2, givenBars: GIVEN, relation: pick(rng, RELATIONS), players: [violin] });
    const harmony = harmonyOf(rng, tune, 7);
    const plain = plainLine(rng, tune, harmony);
    if (heldOver(plain, tune.slots, harmony).length < NEEDS.suspensions) return null;
    const answer = decorate(rng, plain, tune, harmony, NEEDS.suspensions + 1);
    const bass = bassUnder(harmony, startsAndEnds(tune.slots, { events: plain }));
    const low = fromSlots(tune.slots, (i) => [bass[i].note]);
    const line = { name: "melody", clef: "treble", instrument: "violin", reach: reachOf(violin, tune.home), start: plain, own: plain.map(() => true), answer };
    const isGood = !faultsOf(tune, harmony, [{ ...line, answer: plain }], low, { isStrict: true }).length
      && !faultsOf(tune, harmony, [line], low, { needs: NEEDS, isStrict: true }).length;
    return isGood ? { tune, harmony, bass, low, line } : null;
  }, Boolean, TRIES);
  const { tune, harmony, bass, low, line } = drawn;
  const original = { ...staveOf(tune, "treble", "as given", line.start), endBar: "final" };
  const under = withNumerals(staveOf(tune, "bass", "bass", low), harmony, bass);
  return writing({ tune, harmony, lines: [line], bass: low, given: { above: [original], below: [under], silent: ["as given"] }, needs: NEEDS, isStrict: true,
    ask: `This passage in <b>${keyLabel(tune.home)}</b> is plain. Rewrite the melody with at least <b>${NEEDS.suspensions} suspensions</b> and <b>${NEEDS.others} other decorating notes</b>, such as passing notes. Keep to the chords marked under it.`,
    review: ["tension", "tune", "variety"],
    tells: ` ${scoreCheck.describeFound(scoreCheck.check(checkFor(tune, harmony, [line], low, {}), { timeSignature: tune.timeSignature, lines: [modelOf(tune.timeSignature, line.answer)] }).found, "It has")}` });
}

// --- A solo over a piano --------------------------------------------------------------

function soloQuestion(rng) {
  const { tune, line, hands, bass, harmony } = drawUntil(() => {
    const drawn = compose(rng, { phrases: 2, givenBars: GIVEN, relation: pick(rng, RELATIONS), players: ["flute", "oboe", "violin"].map(player) });
    const chords = harmonyOf(rng, drawn, 7);
    const low = bassUnder(chords, startsAndEnds(drawn.slots, drawn));
    const solo = { name: drawn.instrument.name, clef: "treble", instrument: drawn.instrument.name, reach: reachOf(drawn.instrument, drawn.home), answer: drawn.events.map((e) => ({ ...e })) };
    return faultsOf(drawn, chords, [solo], null, {}).length ? null
      : { tune: drawn, harmony: chords, bass: low, line: partly(drawn, solo, (b) => b < GIVEN), hands: handOver(chords, low, M.spelled("G", 0, 3), M.spelled("D", 0, 5)) };
  }, Boolean, TRIES);
  const right = staveOf(tune, "treble", "piano", broken(tune.slots, hands, tune.timeSignature));
  const left = staveOf(tune, "bass", "", fromSlots(tune.slots, (i) => [bass[i].note]));
  const { target, goals: [goal], home, instrument } = tune;
  return writing({ tune, harmony, lines: [line], bass: fromSlots(tune.slots, (i) => [bass[i].note]), given: { below: [right, left] },
    ask: `Here is the opening of a piece for <b>${instrument.name} and piano</b> in <b>${keyLabel(home)}</b>, with the whole piano part. Continue the <b>${instrument.name} part</b> to the end of bar ${BARS}.${target ? ` The piano moves to ${goal.label} by bar 4, then comes back.` : ""} The piano part shows which chords to fit.`,
    review: ["unity", "shape", "partner", "bow", "marks"] });
}

// --- Two violins over a figured bass ----------------------------------------------------

// The second violin over the same chords, starting a little lower than the first.
function secondLine(rng, tune, first) {
  const slots = melodyLines.otherRhythms(rng, tune.timeSignature, tune.slots);
  const zero = M.diatonic(M.parseSpelled(tune.home.key, 4));
  const start = M.diatonic(first[0].notes[0]) - zero - pick(rng, [2, 2, 4, 5]);
  if (!melodyLines.has(TONIC, start)) return null;
  const lines = sing(rng, slots, tune.chords, tune.home, "treble", [start, start]);
  return lines && slots.flatMap(({ rhythm }, i) => rhythm.map(({ duration, dots }, k) => event([pitchesOf(tune.chords[i].key).at(zero + lines[i][k])], duration, dots)));
}

// Holds a note of one line over into the next chord wherever that makes a suspension, up to `most` times.
function suspend(rng, events, slots, harmony, timeSignature, most) {
  const spans = RM.spans({ events });
  const { bar } = RM.metre(timeSignature);
  const places = rng.shuffle(events.flatMap((e, i) => {
    const chord = harmony.findIndex(({ from }) => from === spans[i][0]);
    const before = events[i - 1];
    if (chord < 1 || !slots[chord].weight || slots[chord].bar >= BARS - 1 || slots[chord].bar === GIVEN || !HALVES[lengthOf(e)] || spans[i][0] < bar) return [];
    return M.diatonic(before.notes[0]) - M.diatonic(e.notes[0]) === 1 && !VL.holds(harmony[chord], before.notes[0]) && VL.holds(harmony[chord - 1], before.notes[0]) ? [i] : [];
  })).slice(0, most);
  return events.flatMap((e, i) => {
    if (!places.includes(i)) return [places.includes(i + 1) ? { ...e, tie: true } : e];
    return split(e, [events[i - 1].notes[0], e.notes[0]], timeSignature);
  });
}

function trioQuestion(rng) {
  const violin = player("violin");
  const options = { isStrict: true, style: "trio" };
  const { tune, harmony, bass, low, lines } = drawUntil(() => {
    const drawn = compose(rng, { phrases: 2, givenBars: GIVEN, relation: pick(rng, RELATIONS), players: [violin] });
    const chords = harmonyOf(rng, drawn, 7);
    for (let k = 0; k < 25; k += 1) {
      const second = secondLine(rng, drawn, drawn.events);
      if (!second) continue;
      const pair = [drawn.events, second].map((events, l) => suspend(rng, events.map((e) => ({ ...e })), drawn.slots, chords, drawn.timeSignature, l ? 2 : 1));
      const under = bassUnder(chords, startsAndEnds(drawn.slots, { events: pair[0] }, { events: pair[1] }));
      const notes = fromSlots(drawn.slots, (i) => [under[i].note]);
      const both = pair.map((answer, l) => ({ name: `violin ${l ? "II" : "I"}`, clef: "treble", instrument: "violin", reach: reachOf(violin, drawn.home), answer }));
      if (!faultsOf(drawn, chords, both, notes, options).length) return { tune: drawn, harmony: chords, bass: under, low: notes, lines: both.map((line) => partly(drawn, line, (b) => b < GIVEN)) };
    }
    return null;
  }, Boolean, TRIES);
  const continuo = staveOf(tune, "bass", "continuo", low, { figures: figuresUnder(tune, harmony, bass) });
  const { target, goals: [goal], home } = tune;
  return writing({ tune, harmony, lines, bass: low, given: { below: [continuo] }, ...options,
    ask: `Here is the opening of a movement from a <b>Baroque trio sonata</b> in <b>${keyLabel(home)}</b>, with the whole figured bass. Continue <b>both violin parts</b> to the end of bar ${BARS}, following the figures.${target ? ` The bass moves to ${goal.label} by bar 4, then comes back.` : ""}`,
    review: ["equals", "tension", "style", "shape", "marks"] });
}

// --- A keyboard piece in outline ----------------------------------------------------------

// Which bars of each hand are printed: both to begin with, then one, the other, and neither.
const RIGHT_GIVEN = [0, 1, 2, 3];
const LEFT_GIVEN = [0, 1, 4, 5];
const RIGHT_REACH = { low: M.spelled("G", 0, 3), high: M.spelled("C", 0, 6) };
const LEFT_REACH = { low: M.spelled("C", 0, 2), high: M.spelled("G", 0, 4) };
const withLimits = ({ low, high }) => ({ low, high, limits: [low, high] });

function keyboardQuestion(rng) {
  const { tune, harmony, bass, lines } = drawUntil(() => {
    const drawn = compose(rng, { phrases: 2, givenBars: GIVEN, players: [player("violin")] });
    const chords = harmonyOf(rng, drawn, 8);
    const under = bassUnder(chords, startsAndEnds(drawn.slots, drawn));
    const hands = handOver(chords, under, M.spelled("C", 0, 3), M.spelled("F", 0, 4)).map((set, i) => (i === chords.length - 1 ? [under[i].note] : set));
    const both = [
      { name: "right hand", clef: "treble", instrument: "right hand", reach: withLimits(RIGHT_REACH), answer: drawn.events.map((e) => ({ ...e })) },
      { name: "left hand", clef: "bass", instrument: "left hand", isSung: false, reach: withLimits(LEFT_REACH), answer: broken(drawn.slots, hands, drawn.timeSignature) },
    ];
    return faultsOf(drawn, chords, both, null, {}).length ? null
      : { tune: drawn, harmony: chords, bass: under, lines: both.map((line, l) => partly(drawn, line, (b) => [RIGHT_GIVEN, LEFT_GIVEN][l].includes(b))) };
  }, Boolean, TRIES);
  const outline = withNumerals(staveOf(tune, "bass", "harmony", fromSlots(tune.slots, (i) => [bass[i].note])), harmony, bass);
  return writing({ tune, harmony, lines, bass: null, given: { below: [outline], silent: ["harmony"] },
    ask: `This is the outline of a piece for <b>keyboard</b> in <b>${keyLabel(tune.home)}</b>, in the style of Haydn or Mozart. Bars 1 and 2 show how it goes. Complete <b>both hands</b>, one note at a time in each, using the chords on the lowest stave. Only one hand is left to write in bars 3 to 6, and both in bars 7 and 8.`,
    review: ["style", "shape", "hands", "marks"] });
}

const api = { decorationQuestion, soloQuestion, trioQuestion, keyboardQuestion };

export default api;
