/* content/generators/compose.js - question generators for composing a melody from an opening
 * (Grade 6).
 *
 * Each question has a whole melody behind it, drawn over chords that lead to its cadences. Its
 * opening is what the learner continues, and the rest is shown afterwards as one answer of many.
 * What the learner writes is read by melody-check.js, never compared with it.
 *
 * Default export: the generators, each taking the seeded rng and returning a fresh Question
 * (see core/validate.js).
 *   continuationQuestion   choose the ending that closes in the key asked for
 *   answerQuestion         write a four-bar answer to a first phrase
 *   moveQuestion           write two bars that move to a new key
 *   wholeQuestion          plan and write eight bars
 */
import M from "../../music.js";
import RM from "../../rhythm-model.js";
import N from "../../notation.js";
import melodyCheck from "../../melody-check.js";
import audio from "../../audio.js";
import staffSound from "../../staff-sound.js";
import helpers from "../helpers.js";
import buildTasks from "../build-tasks.js";
import instrumentsData from "../data/instruments.js";
import melodyLines from "../melody-lines.js";
import modulation from "./modulation.js";

const { pick, drawUntil, staffBlock, melodic, keyPitches, nameWithSign } = helpers;
const { buildQ, keyLabel } = buildTasks;
const { METRES, plan, degreeAt, linesOver } = melodyLines;
const { pickHome, relatedKeys, newSign } = modulation;

const PHRASE = 4; // bars
const HALF_PHRASE = 2;
const [TONIC, DOMINANT, LEADING_NOTE] = [1, 5, 7];

// --- Instruments ------------------------------------------------------------------

// Those whose parts are written at the pitch they sound.
const INSTRUMENTS = [["flute", "treble"], ["oboe", "treble"], ["violin", "treble"], ["viola", "alto"], ["cello", "bass"], ["bassoon", "bass"]]
  .map(([name, clef]) => ({ name, clef, wind: ["flute", "oboe", "bassoon"].includes(name) }));
const LEDGER_ROOM = 6; // steps past the stave the learner may go

function reachOf({ name, clef }) {
  const top = N.topLine(clef);
  const [low, high] = instrumentsData.SOUNDING_RANGES[name].map(([n, octave]) => M.parseSpelled(n, octave));
  const [bottom, ceiling] = [top - 8 - LEDGER_ROOM, top + LEDGER_ROOM].map(M.fromDiatonic);
  const [lowest, highest] = [low, high].map(M.spelledToMidi);
  return { low: lowest > M.spelledToMidi(bottom) ? low : bottom, high: highest < M.spelledToMidi(ceiling) ? high : ceiling };
}

// --- Harmony ----------------------------------------------------------------------

// Where each chord may lead, by degree.
const NEXT = { 1: [2, 4, 5, 6], 2: [5], 4: [1, 2, 5], 5: [1, 6], 6: [2, 4] };

const names = (notes) => notes.map((n) => M.spelledName(n)).join();
const sameKey = (a, b) => a.key === b.key && a.mode === b.mode;

// A chord of `from` as a degree of `to`, or undefined if `to` does not have it.
function pivot(from, to, degree) {
  const chord = names(M.triad(from.key, from.mode, degree));
  return [2, 4, 6, 1].find((d) => names(M.triad(to.key, to.mode, d)) === chord);
}

/** Chords for a phrase in `home` that closes in `goal`, by slot as { key, degree }, or null if the way there is blocked. */
function harmonyFor(rng, slots, home, goal, [last, end], opening = []) {
  const firstBar = slots[0].bar;
  const chords = opening.slice();
  while (chords.length < slots.length) {
    const i = chords.length;
    const key = slots[i].bar - firstBar < HALF_PHRASE ? home : goal;
    const before = chords[i - 1];
    if (!before) { chords.push({ key, degree: TONIC }); continue; }
    const from = sameKey(before.key, key) ? before.degree : pivot(before.key, key, before.degree);
    const degree = i === slots.length - 1 ? end : i === slots.length - 2 ? last : from && pick(rng, NEXT[from]);
    if (!from || !NEXT[from].includes(degree)) return null;
    chords.push({ key, degree });
  }
  return chords;
}

// --- Melody -----------------------------------------------------------------------

const stepsUp = (from, to) => (((M.diatonic(M.parseSpelled(to.key, 4)) - M.diatonic(M.parseSpelled(from.key, 4))) % 7) + 7) % 7;

// The lines and spaces a melody keeps to: the stave, and the space under it.
const onStave = (clef) => (d) => d >= N.topLine(clef) - 9 && d <= N.topLine(clef);

// Sings each slot over its chord after the notes `sung`, as places on the stave, or gives
// null where nothing will do. A phrase that closes on a tonic chord does so by step on the key note.
function sing(rng, slots, chords, home, clef, sung) {
  const zero = M.diatonic(M.parseSpelled(home.key, 4));
  const inRange = onStave(clef);
  const noteAt = ({ key, mode }, step) => keyPitches(key, mode).at(zero + step);
  const lines = [];
  for (const [i, { weak }] of slots.entries()) {
    const { key, degree } = chords[i];
    const up = stepsUp(home, key);
    const before = chords[i - 1] || chords[i];
    const all = sung.concat(lines.flat());
    const last = all[all.length - 1];
    const closes = i === slots.length - 1 && degree === TONIC;
    const options = linesOver({ chord: degreeAt(degree - 1 + up), weak }, /** @type {[number, number]} */ (all.slice(-2)), {
      inRange: (step) => inRange(zero + step), leap: (a, b) => a === b || melodic(noteAt(key, a), noteAt(key, b)),
    }).filter(([first]) => (first === last || melodic(noteAt(before.key, last), noteAt(key, first)))
      && (!closes || (degreeAt(first - up) === TONIC && Math.abs(first - last) === 1))
      && (degreeAt(last - up) !== LEADING_NOTE || degree !== TONIC || first === last + 1));
    if (!options.length) return null;
    const size = (line) => line.reduce(([sum, from], to) => [sum + Math.abs(to - from), to], [0, last])[0] / line.length;
    lines.push(rng.pickWeighted(options, (option) => 1 / (0.5 + size(option))));
  }
  return lines;
}

/** @param {number[][]} lines */
const eventsOf = (slots, chords, lines, home) => {
  const zero = M.diatonic(M.parseSpelled(home.key, 4));
  return slots.flatMap(({ rhythm, bar }, i) => rhythm.map(({ duration, dots }, k) => ({
    notes: [keyPitches(chords[i].key.key, chords[i].key.mode).at(zero + lines[i][k])], duration, dots, rest: false, tie: false, bar,
  })));
};

/** A key to close in, as melody-check.js takes it. @returns {any} */
function goalOf(home, target) {
  const goal = { key: target.key, mode: target.mode, label: keyLabel(target) };
  if (sameKey(home, target)) return goal;
  const sign = newSign(home, target);
  const own = M.keySignature(home.key, home.mode);
  const { letter, accidental } = sign ? sign.note : M.stepInKey(M.triad(home.key, home.mode, DOMINANT)[1], 0, own);
  const lead = { letter, accidental, octave: 4 };
  return { ...goal, relation: target.relation, sign: lead, signs: sign ? newNotes(home, target) : [lead], certain: !!sign };
}

// The notes of a key, a minor one with its raised 7th, that the other has in no form.
function newNotes(home, target) {
  const forms = home.mode === "minor" ? ["melodicMinorAsc", "naturalMinor"] : ["major"];
  const known = new Set(forms.flatMap((form) => M.scale(home.key, form)).map((n) => M.spelledName(n)));
  return M.keyScale(target.key, target.mode, 4).filter((n) => !known.has(M.spelledName(n)));
}

/** @type {[number, number]} */
const CLOSES = [DOMINANT, TONIC];
const PAUSES = [[2, DOMINANT], [4, DOMINANT], [TONIC, DOMINANT]];
const FULL_PLAN = { peak: "", middle: "", speed: "Moderato", start: "mf", second: "mf" };

// The model of a melody, as the editors give one.
function modelOf(timeSignature, events) {
  const barlines = RM.expectedBarlines({ timeSignature, events });
  return { timeSignature, events: events.map(({ bar: _bar, ...event }) => event), barlines, tuplets: [], plan: FULL_PLAN };
}

/**
 * A melody of one or two four-bar phrases, the second beginning like the first:
 * { home, target, instrument, timeSignature, events, check }, its first `given` bars being what the
 * question gives. The first phrase closes in `target`, or with none pauses on the dominant chord.
 * `check` is what melody-check.js reads a learner's melody by, and this one draws no comment from it.
 */
function compose(rng, { phrases, given, isMoving }) {
  const home = pickHome(rng);
  const target = isMoving ? pick(rng, relatedKeys(home).slice(0, 3)) : null;
  const instrument = pick(rng, INSTRUMENTS);
  const { clef } = instrument;
  const timeSignature = pick(rng, Object.keys(METRES));
  const zero = M.diatonic(M.parseSpelled(home.key, 4));
  const starts = Array.from({ length: 71 }, (_, i) => i - 35).filter((step) => onStave(clef)(zero + step) && [1, 3, 5].includes(degreeAt(step)));
  const bars = phrases * PHRASE;
  const goals = [target && goalOf(home, target), ...(phrases > 1 ? [goalOf(home, home)] : [])];
  const events = drawUntil(() => {
    const first = plan(rng, timeSignature, 0);
    const chords = harmonyFor(rng, first, home, target || home, target ? CLOSES : pick(rng, PAUSES));
    if (!chords) return null;
    const start = pick(rng, starts);
    const lines = sing(rng, first, chords, home, clef, [start, start]);
    if (!lines) return null;
    const written = eventsOf(first, chords, lines, home);
    if (phrases === 1) return written;
    const early = first.filter(({ bar }) => bar < HALF_PHRASE).length;
    const second = [...first.slice(0, early).map((slot) => ({ ...slot, bar: slot.bar + PHRASE })), ...plan(rng, timeSignature, PHRASE).filter(({ bar }) => bar >= PHRASE + HALF_PHRASE)];
    const after = harmonyFor(rng, second, home, home, CLOSES, chords.slice(0, early));
    const rest = after && sing(rng, second.slice(early), after.slice(early), home, clef, lines.slice(0, early).flat());
    return rest && written.concat(eventsOf(second, after, [...lines.slice(0, early), ...rest], home));
  }, (drawn) => {
    if (!drawn) return false;
    const opening = drawn.filter(({ bar }) => bar < given).map(({ notes }) => notes[0]);
    return opening.some(({ letter }) => letter === M.triad(home.key, home.mode, 1)[1].letter)
      && !melodyCheck.diagnose(checkFor({ goals, bars, given: opening.length, instrument, isPlanned: phrases > 1 }), modelOf(timeSignature, drawn)).length;
  }, 20000);
  return { home, target, instrument, timeSignature, events, bars, given, goals };
}

function checkFor({ goals, bars, given, instrument, isPlanned }) {
  const { low, high } = reachOf(instrument);
  return { check: "melody", given, bars, instrument: instrument.name, low, high, ...(isPlanned && { plan: true }),
    phrases: goals.map((goal, p) => ({ last: (p + 1) * PHRASE - 1, goal })) };
}

// --- Showing one ------------------------------------------------------------------

const MOST_IN_LINE = 14;

const written = ({ notes: [note], duration, dots, rest, tie }) => ({ ...note, duration, dots, ...(rest && { rest }), ...(tie && { tieToNext: true }) });

function staveOf({ home, instrument, timeSignature }, events, { from = 0, isEnd = true } = {}) {
  const barlines = RM.expectedBarlines({ timeSignature, events });
  return { clef: instrument.clef, keySignature: M.keySignature(home.key, home.mode), accidentals: "bar", ...(from ? { barNumber: from + 1 } : { timeSignature }),
    notes: events.map(written), barlines, beams: RM.barBeams({ timeSignature, events, barlines }), ...(isEnd && { endBar: "final" }) };
}

/** A melody as the lines of music to print. */
function shown(tune) {
  const phrase = tune.events.filter(({ bar }) => bar < PHRASE).length;
  const size = phrase > MOST_IN_LINE ? HALF_PHRASE : PHRASE;
  return Array.from({ length: tune.bars / size }, (_, k) => staveOf(tune, tune.events.filter(({ bar }) => Math.floor(bar / size) === k), { from: k * size, isEnd: (k + 1) * size === tune.bars }));
}

const SPEEDS = { Andante: 76, Moderato: 96, Allegretto: 108, Allegro: 126 }; // beats a minute
const crotchetSec = (timeSignature, bpm) => (60 / bpm) * (RM.TICKS_PER_CROTCHET / RM.metre(timeSignature).beat);
const LOUDER = { p: 0.45, mp: 0.65, mf: 0.85, f: 1.1 };

// Plays a melody at the speed, and as loud, as it was planned.
function play(timeSignature, events, chosen = {}) {
  const second = PHRASE * RM.metre(timeSignature).bar / RM.TICKS_PER_CROTCHET;
  const sound = staffSound.soundOf({ timeSignature, notes: events.map(written) }).map((e) => {
    const vel = LOUDER[e.at < second ? chosen.start : chosen.second];
    return vel ? { ...e, vel } : e;
  });
  audio.events(sound, crotchetSec(timeSignature, SPEEDS[chosen.speed] || SPEEDS.Moderato));
}

// --- Writing ----------------------------------------------------------------------

const relationOf = ({ relation }) => (relation ? `, the ${relation}` : "");

function whyMoves({ target, events, goals }) {
  if (!target) return "";
  const { sign, label, certain } = goals[0];
  const at = events.find(({ notes: [n], bar }) => bar >= 1 && n.letter === sign.letter && n.accidental === sign.accidental);
  return ` ${nameWithSign(sign)}${at ? ` in bar ${at.bar + 1}` : ""} shows the move to <b>${label}</b>${certain ? "" : ", as the opening key raises that note"}.`;
}

const REVIEW = {
  unity: "It sounds like one melody: something from the opening, a rhythm or a shape, comes back.",
  shape: "It goes somewhere: the line builds towards a high point, then relaxes.",
  balance: "The second phrase sounds like an answer to the first.",
  move: "The new key sounds as if it was led up to, not as if it came from nowhere.",
  breath: "A player could take a breath at the end of the first phrase without rushing.",
  bow: "It lies well for the player, with no wide leaps in fast notes.",
  marks: "The speed and loudness suit its character, and I know where I would add slurs, accents or a crescendo.",
};

function writing(tune, ask, review, { isPlanned = false } = {}) {
  const { home, instrument, timeSignature, events, bars, given } = tune;
  const { clef } = instrument;
  const opening = events.filter(({ bar }) => bar < given);
  const keySignature = M.keySignature(home.key, home.mode);
  const resting = M.stepInKey(opening[opening.length - 1].notes[0], 0, keySignature);
  const { bar, beat } = RM.metre(timeSignature);
  const empty = Array.from({ length: (bars - given) * (bar / beat) }, () => ({ notes: [resting], ...RM.valueOfTicks(beat), rest: false, tie: false }));
  const all = opening.concat(empty);
  const barlines = RM.expectedBarlines({ timeSignature, events: all });
  const { low, high } = reachOf(instrument);
  const check = checkFor({ ...tune, given: opening.length, isPlanned });
  return buildQ({
    prompt: ask,
    a11yText: M.spokenAccidentals(`${helpers.plain(ask)} The opening: ${N.describe(staveOf(tune, opening, { isEnd: false }))}`),
    clef,
    keySignature,
    timeSignature,
    columns: all.map(({ notes }) => notes),
    editableCols: empty.map((_, i) => opening.length + i),
    rhythm: all.map(({ duration, dots }) => ({ duration, dots })),
    barlines,
    beams: RM.barBeams({ timeSignature, events: all, barlines }),
    endBar: "final",
    tools: ["duration", "dot", "rest", "tie", "insert", "barline"],
    maxColumns: 12 * bars,
    range: { minMidi: M.spelledToMidi(low), maxMidi: M.spelledToMidi(high) },
    pianoRange: { from: M.spelledToMidi(low), to: M.spelledToMidi(high) },
    check,
    ...(isPlanned && { plan: { bars, first: PHRASE, middle: !tune.target, speeds: Object.keys(SPEEDS) } }),
    label: `A melody for ${instrument.name} in ${keyLabel(home)}`,
    praise: "Your melody does what was asked",
    review: review.map((id) => REVIEW[id]),
    playLabel: "Hear your melody",
    playAttempt: (model) => play(timeSignature, model.events, model.plan),
    answerText: "any melody that does what was asked",
    explanation: `Here is one of the many melodies that would do.${whyMoves(tune)}${shown(tune).map(staffBlock).join("")}`,
    audio: () => play(timeSignature, opening),
    meta: { key: home.key, mode: home.mode },
  });
}

const forPlayer = ({ name }) => `<b>${name}</b>`;

function answerQuestion(rng) {
  const tune = compose(rng, { phrases: 2, given: PHRASE, isMoving: false });
  const { home, instrument } = tune;
  return writing(tune, `Here is the first phrase of a melody for ${forPlayer(instrument)} in <b>${keyLabel(home)}</b>. It pauses on a note of the dominant chord. Write a <b>four-bar answer</b> that closes in ${keyLabel(home)}.`,
    ["unity", "balance", "shape"]);
}

function moveQuestion(rng) {
  const tune = compose(rng, { phrases: 1, given: HALF_PHRASE, isMoving: true });
  const { home, instrument, goals: [goal] } = tune;
  return writing(tune, `This melody for ${forPlayer(instrument)} opens in <b>${keyLabel(home)}</b>. Write <b>bars 3 and 4</b>, so that it moves to <b>${goal.label}</b>${relationOf(goal)}, and closes there.`,
    ["move", "unity"]);
}

const MOVING_SHARE = 0.6;

function wholeQuestion(rng) {
  const tune = compose(rng, { phrases: 2, given: HALF_PHRASE, isMoving: rng.bool(MOVING_SHARE) });
  const { home, instrument, target, goals: [goal] } = tune;
  const route = target ? ` Close in <b>${goal.label}</b>${relationOf(goal)}, at the end of bar 4, then come back to finish in ${keyLabel(home)}.` : ` Finish in ${keyLabel(home)}.`;
  return writing(tune, `Compose a melody of <b>eight bars</b> for ${forPlayer(instrument)}, using this opening in <b>${keyLabel(home)}</b>.${route}`,
    ["unity", "shape", ...(target ? ["move"] : ["balance"]), instrument.wind ? "breath" : "bow", "marks"], { isPlanned: true });
}

// --- Choosing an ending -------------------------------------------------------------

// The same line four ways: in the notes of either key, and closing on either key note. So every
// choice is as like the others, and each of the two that hang together is the answer to
// one of the two questions that can be asked.
function continuationQuestion(rng) {
  const { tune, endings, keys } = drawUntil(() => {
    const drawn = compose(rng, { phrases: 1, given: HALF_PHRASE, isMoving: true });
    return { tune: drawn, ...endingsOf(drawn) };
  }, ({ endings: found }) => !!found);
  const isHome = rng.bool();
  const [wanted, other] = isHome ? [keys.home, keys.target] : [keys.target, keys.home];
  const at = (notes, close) => endings.find((e) => e.notes === notes && e.close === close);
  const opening = tune.events.filter(({ bar }) => bar < HALF_PHRASE);
  const specOf = ({ events }) => staveOf(tune, events, { from: HALF_PHRASE });
  const noted = (key) => `Its notes are those of ${key.label}`;
  const options = [
    [at(wanted, wanted)],
    [at(other, wanted), `${noted(other)}, though it stops on ${key1(wanted)}.`],
    [at(wanted, other), `${noted(wanted)}, but it stops on ${key1(other)}, which is not the key note of ${wanted.label}.`],
    [at(other, other), `It closes in ${other.label}.`],
  ].map(([ending, note]) => ({ spec: specOf(ending), note }));
  const ask = `This melody opens in <b>${keys.home.label}</b>. Which ending most clearly makes it ${isHome ? "stay there and close" : `move to <b>${keys.target.label}</b>${relationOf(keys.target)}, and close there`}?`;
  const right = at(wanted, wanted);
  const signIn = (key) => nameWithSign(noteOf(at(key, wanted), keys.target.sign.letter));
  return helpers.staveChoices(rng, {
    ...helpers.asked(ask, staveOf(tune, opening, { isEnd: false })),
    explanation: `It closes on <b>${key1(wanted)}</b>, the key note of ${wanted.label}, and ${signIn(wanted)} on the way, rather than ${signIn(other)}, points to that key and not to ${other.label}. Look for both signs of a key: its own notes on the way, and its key note at the end.`,
    audio: () => play(tune.timeSignature, opening),
    afterwards: [{ label: "Hear it with the ending", play: () => play(tune.timeSignature, opening.concat(right.events)) }],
    meta: { key: tune.home.key, mode: tune.home.mode },
  }, options);
}
const key1 = ({ key }) => M.spelledName(M.parseSpelled(key));
// The first note of an ending, before its last, with a letter.
const noteOf = ({ events }, letter) => events.slice(0, -1).map(({ notes: [n] }) => n).find((n) => n.letter === letter);

function endingsOf({ home, goals, events, instrument }) {
  const [target] = goals;
  // Without a note of its own, the new key could be the old one with its 7th not raised.
  if (!target.certain) return {};
  const keys = { home: goalOf(home, home), target };
  const line = events.filter(({ bar }) => bar >= HALF_PHRASE);
  const before = events[events.length - line.length - 1].notes[0];
  const approach = M.diatonic(line[line.length - 2].notes[0]);
  const inKey = ({ key, mode }, d) => keyPitches(key, mode).at(d);
  // The key note nearest to the note before it.
  const closeOn = ({ key }) => {
    const near = [-3, -2, -1, 0, 1, 2, 3].map((by) => approach + by).filter((d) => d !== approach && onStave(instrument.clef)(d) && M.fromDiatonic(d).letter === key[0]);
    return near.length ? M.parseSpelled(key, M.fromDiatonic(near[0]).octave) : null;
  };
  const [homeNote, targetNote] = [keys.home, target].map(closeOn);
  if (!homeNote || !targetNote) return {};
  const endings = [keys.home, target].flatMap((notes) => [[keys.home, homeNote], [target, targetNote]].map(([close, last]) => ({
    notes, close, events: line.map((e, i) => ({ ...e, notes: [i === line.length - 1 ? last : inKey(notes, M.diatonic(e.notes[0]))] })),
  })));
  const flows = endings.every((e) => [before, ...e.events.map(({ notes: [n] }) => n)].every((n, i, all) => !i || M.sameSpelling(n, all[i - 1]) || melodic(all[i - 1], n)));
  return flows && noteOf(endings[0], target.sign.letter) ? { endings, keys } : {};
}

const api = { continuationQuestion, answerQuestion, moveQuestion, wholeQuestion, modelOf };

export default api;
