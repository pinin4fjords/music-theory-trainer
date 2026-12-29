// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* content/generators/compose.js - question generators for composing a melody from an opening
 * (Grades 6 and 8).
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
 *   longQuestion           plan and write twelve bars, for either of two instruments
 * and, for other tasks written over the same harmony, compose, reachOf, sing, pitchesOf, crotchetSec and SPEEDS
 */
import M from "../../music.js";
import RM from "../../rhythm-model.js";
import N from "../../notation.js";
import melodyCheck from "../../melody-check.js";
import audio from "../../audio.js";
import staffSound from "../../staff-sound.js";
import helpers from "../helpers.js";
import buildTasks from "../build-tasks.js";
import gradeScope from "../grade-scope.js";
import instrumentsData from "../data/instruments.js";
import melodyLines from "../melody-lines.js";
import modulation from "./modulation.js";

const { pick, drawUntil, staffBlock, melodic, keyPitches, nameWithSign, noteList, keyName } = helpers;
const { buildQ } = buildTasks;
const { keyLabel, sameKey } = gradeScope;
const { METRES, plan, degreeAt, has, linesOver, pickLine } = melodyLines;
const { pickHome, relatedKeys, newSign } = modulation;

const PHRASE = 4; // bars
const HALF_PHRASE = 2;
const [TONIC, DOMINANT, LEADING_NOTE] = [1, 5, 7];

// --- Instruments ------------------------------------------------------------------

// Those whose parts are written at the pitch they sound.
const INSTRUMENTS = instrumentsData.INSTRUMENTS.filter(({ name }) => ["flute", "oboe", "violin", "viola", "cello", "bassoon"].includes(name));
const LEDGER_ROOM = 6; // steps past the stave the learner may go

/** Where to write for an instrument in a key: the `low` and `high` places on the stave, as notes of the key, and its real `limits`. */
function reachOf({ name, clef }, { key, mode }) {
  const top = N.topLine(clef);
  const limits = instrumentsData.SOUNDING_RANGES[name].map(([n, octave]) => M.parseSpelled(n, octave));
  const [lowest, highest] = limits.map(M.spelledToMidi);
  const sig = M.keySignature(key, mode);
  const places = Array.from({ length: 9 + 2 * LEDGER_ROOM }, (_, i) => M.noteInKey(top - 8 - LEDGER_ROOM + i, sig))
    .filter((n) => M.spelledToMidi(n) >= lowest && M.spelledToMidi(n) <= highest);
  // An E♯ at the top, or a C♭ at the bottom, sounds as the next place on, which a piano can't tell it from.
  const plain = (n, by) => M.spelledToMidi(M.fromDiatonic(M.diatonic(n) + by));
  const low = places.find((n) => M.spelledToMidi(n) > plain(n, -1));
  const high = places.reverse().find((n) => M.spelledToMidi(n) < plain(n, 1));
  return { low, high, limits };
}

// --- Harmony ----------------------------------------------------------------------

// Where each chord may lead, by degree.
const NEXT = { 1: [2, 4, 5, 6], 2: [5], 4: [1, 2, 5], 5: [1, 6], 6: [2, 4] };


// A chord of `from` as a degree of `to`, or undefined if `to` does not have it.
function pivot(from, to, degree) {
  const chord = noteList(M.triad(from.key, from.mode, degree));
  return [2, 4, 6, 1].find((d) => noteList(M.triad(to.key, to.mode, d)) === chord);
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
    if (!from) return null;
    const close = { [slots.length - 2]: last, [slots.length - 1]: end }[i];
    const degree = close || pick(rng, NEXT[from]);
    if (!NEXT[from].includes(degree)) return null;
    chords.push({ key, degree });
  }
  return chords;
}

// --- Melody -----------------------------------------------------------------------

const keyPlace = ({ key }) => M.diatonic(M.parseSpelled(key, 4)); // on the stave
const stepsUp = (from, to) => (((keyPlace(to) - keyPlace(from)) % 7) + 7) % 7;

const pitches = new Map();
/** keyPitches, kept, as a melody is drawn by looking up thousands of notes. */
function pitchesOf({ key, mode }) {
  const id = `${key} ${mode}`;
  if (!pitches.has(id)) pitches.set(id, keyPitches(key, mode));
  return pitches.get(id);
}

// The lines and spaces a melody keeps to: the stave, and the space under it.
const onStave = (clef) => (d) => d >= N.topLine(clef) - 9 && d <= N.topLine(clef);

// Sings each slot over its chord after the notes `sung`, as places on the stave, or gives
// null where nothing will do. A phrase that closes on a tonic chord does so by step on the key note.
function sing(rng, slots, chords, home, clef, sung) {
  const zero = keyPlace(home);
  const inRange = onStave(clef);
  const noteAt = (key, step) => pitchesOf(key).at(zero + step);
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
    lines.push(pickLine(rng, options, last));
  }
  return lines;
}

/** @param {number[][]} lines */
const eventsOf = (slots, chords, lines, home) => {
  const zero = keyPlace(home);
  return slots.flatMap(({ rhythm, bar }, i) => rhythm.map(({ duration, dots }, k) => ({
    notes: [pitchesOf(chords[i].key).at(zero + lines[i][k])], duration, dots, rest: false, tie: false, bar,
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

// The notes of a key, a minor one with its raised 7th, that the other does not have, apart
// from a minor key's raised 6th, which is only heard on the way up to its raised 7th.
function newNotes(home, target) {
  const forms = home.mode === "minor" ? ["harmonicMinor", "naturalMinor"] : ["major"];
  const known = new Set(forms.flatMap((form) => M.scale(home.key, form)).map((n) => M.spelledName(n)));
  return M.keyScale(target.key, target.mode, 4).filter((n) => !known.has(M.spelledName(n)));
}

/** @type {[number, number]} */
const CLOSES = [DOMINANT, TONIC];
const PAUSES = [[2, DOMINANT], [4, DOMINANT], [TONIC, DOMINANT]];
const FULL_PLAN = { peak: "", middle: "", speed: "Moderato", start: "mf", second: "mf", third: "mf" };

// The model of a melody, as the editors give one.
function modelOf(timeSignature, events) {
  return { timeSignature, events, barlines: RM.expectedBarlines({ timeSignature, events }), tuplets: [], plan: FULL_PLAN };
}

const openingOf = ({ events, givenBars }) => events.filter(({ bar }) => bar < givenBars);
const RELATIONS = ["dominant", "subdominant", "relative major", "relative minor"];

function firstPhrase(rng, { home, target, clef, timeSignature }) {
  const slots = plan(rng, timeSignature, 0);
  const chords = harmonyFor(rng, slots, home, target || home, target ? CLOSES : pick(rng, PAUSES));
  if (!chords) return null;
  const zero = keyPlace(home);
  const start = pick(rng, Array.from({ length: 71 }, (_, i) => i - 35).filter((step) => onStave(clef)(zero + step) && has(TONIC, step)));
  const lines = sing(rng, slots, chords, home, clef, [start, start]);
  return lines && { slots, chords, lines };
}

// A phrase of its own between two others, that goes on from the first and pauses on the dominant chord.
function middlePhrase(rng, first, { home, clef, timeSignature }) {
  const slots = plan(rng, timeSignature, PHRASE);
  const chords = harmonyFor(rng, slots, home, home, pick(rng, PAUSES));
  const lines = chords && sing(rng, slots, chords, home, clef, first.lines.flat().slice(-2));
  return lines && { slots, chords, lines };
}

// A phrase that starts at bar `from` with the first two bars of another, and closes at home.
function lastPhrase(rng, first, { home, clef, timeSignature }, from) {
  const kept = first.slots.filter(({ bar }) => bar < HALF_PHRASE).map((slot) => ({ ...slot, bar: slot.bar + from }));
  const slots = kept.concat(plan(rng, timeSignature, from).filter(({ bar }) => bar >= from + HALF_PHRASE));
  const chords = harmonyFor(rng, slots, home, home, CLOSES, first.chords.slice(0, kept.length));
  if (!chords) return null;
  const opening = first.lines.slice(0, kept.length);
  const rest = sing(rng, slots.slice(kept.length), chords.slice(kept.length), home, clef, opening.flat());
  return rest && { slots, chords, lines: opening.concat(rest) };
}

/**
 * A melody of one to three four-bar phrases, the last beginning like the first:
 * { home, target, instrument, timeSignature, events, slots, chords, bars, givenBars, goals }, its first
 * `givenBars` being what the question gives, and `chords` the { key, degree } under each slot. The first phrase closes in `target`, the key with `relation` to
 * `home` ("any" for whichever), or without one pauses on the dominant chord. melody-check.js has
 * no comment to make on it.
 */
function compose(rng, { phrases, givenBars, relation = "", players = INSTRUMENTS, metres = Object.keys(METRES) }) {
  const near = (key) => relatedKeys(key).filter((k) => (relation === "any" ? RELATIONS.includes(k.relation) : k.relation === relation));
  const home = drawUntil(() => pickHome(rng), (key) => !relation || near(key).length > 0);
  const target = relation ? pick(rng, near(home)) : null;
  const instrument = pick(rng, players);
  const timeSignature = pick(rng, metres);
  const setting = { home, target, clef: instrument.clef, timeSignature };
  const goals = [target && goalOf(home, target), ...(phrases > 2 ? [null] : []), ...(phrases > 1 ? [goalOf(home, home)] : [])];
  const tune = { home, target, instrument, timeSignature, bars: phrases * PHRASE, givenBars, goals };
  const third = M.triad(home.key, home.mode, TONIC)[1].letter;
  const whole = drawUntil(() => {
    const first = firstPhrase(rng, setting);
    const middle = first && phrases > 2 && middlePhrase(rng, first, setting);
    const last = first && middle !== null && phrases > 1 && lastPhrase(rng, first, setting, (phrases - 1) * PHRASE);
    if (!first || middle === null || last === null) return null;
    const parts = [first, middle, last].filter(Boolean);
    return { slots: parts.flatMap(({ slots }) => slots), chords: parts.flatMap(({ chords }) => chords),
      events: parts.flatMap(({ slots, chords, lines }) => eventsOf(slots, chords, lines, home)) };
  }, (found) => {
    if (!found) return false;
    const { events: drawn } = found;
    const opening = openingOf({ events: drawn, givenBars });
    // The 3rd of the chord tells major from minor.
    return opening.some(({ notes: [n] }) => n.letter === third)
      && !melodyCheck.diagnose(checkFor(tune, opening.length, phrases > 1), modelOf(timeSignature, drawn)).length;
  }, 20000);
  return { ...tune, ...whole };
}

/** @param {any} tune
 * What melody-check.js reads a melody by, `given` being how many of its events the question wrote. */
function checkFor({ home, goals, bars, instrument, players }, given, isPlanned) {
  return { check: "melody", ...(players && { players: players.map((p) => ({ instrument: p.name, ...reachOf(p, home) })) }), home, given, bars, instrument: instrument.name, isPlanned, ...reachOf(instrument, home),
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
const LOUDER = { p: 0.4, mp: 0.6, mf: 0.8, f: 1 };

// Plays a melody at the speed, as loud and on the instrument it was planned for.
function play({ timeSignature, instrument }, events, chosen = {}) {
  const phrase = PHRASE * RM.metre(timeSignature).bar / RM.TICKS_PER_CROTCHET;
  const sound = staffSound.soundOf({ timeSignature, notes: events.map(written) }, chosen.player || instrument.name).map((e) => {
    const vel = LOUDER[[chosen.start, chosen.second, chosen.third][Math.floor(e.at / phrase)]];
    return vel ? { ...e, vel } : e;
  });
  audio.events(sound, crotchetSec(timeSignature, SPEEDS[chosen.speed] || SPEEDS.Moderato));
}

// --- Writing ----------------------------------------------------------------------

const relationOf = ({ relation }) => (relation ? `, the ${relation}` : "");

function whyMoves({ target, events, goals }) {
  if (!target) return "";
  const { signs, label, certain } = goals[0];
  const { notes: [sign], bar } = events.find((e) => e.bar >= HALF_PHRASE && signs.some((s) => M.sameName(s, e.notes[0])));
  return ` ${nameWithSign(sign)} in bar ${bar + 1} shows the move to <b>${label}</b>${certain ? "" : ", as the opening key raises that note"}.`;
}

const REVIEW = {
  unity: "It sounds like one melody: something from the opening, a rhythm or a shape, comes back.",
  shape: "It goes somewhere: the line builds towards a high point, then relaxes.",
  balance: "The second phrase sounds like an answer to the first.",
  contrast: "The middle phrase brings something new, and the return of the opening idea after it feels earned.",
  move: "The new key sounds as if it was led up to, not as if it came from nowhere.",
  breath: "A player could take a breath at the end of the first phrase without rushing.",
  bow: "It lies well for the player, with no wide leaps in fast notes.",
  marks: "The speed and loudness suit its character, and I know where I would add slurs, accents or a crescendo.",
};

// `count` bars left to write, as a note to a beat for the learner to change.
function blankBars(timeSignature, count, resting) {
  const { bar, beat } = RM.metre(timeSignature);
  const { duration, dots } = RM.valueOfTicks(beat);
  return Array.from({ length: count * (bar / beat) }, () => ({ notes: [resting], duration, dots, rest: false, tie: false }));
}

// The sound of the line or space `by` steps from a note's own.
const placeMidi = (n, by = 0) => M.spelledToMidi(M.fromDiatonic(M.diatonic(n) + by));
// The editor's compass for an instrument's reach: up to the next line or space either way,
// as a sharp or flat may lie between.
const editorRange = ({ low, high }) => ({ minMidi: placeMidi(low, -1) + 1, maxMidi: placeMidi(high, 1) - 1 });

function writing(tune, ask, review, { isPlanned = false } = {}) {
  const { home, instrument, timeSignature, bars, givenBars } = tune;
  const { clef } = instrument;
  const opening = openingOf(tune);
  const keySignature = M.keySignature(home.key, home.mode);
  const resting = M.stepInKey(opening[opening.length - 1].notes[0], 0, keySignature);
  const empty = blankBars(timeSignature, bars - givenBars, resting);
  const all = opening.concat(empty);
  const barlines = RM.expectedBarlines({ timeSignature, events: all });
  const check = checkFor(tune, opening.length, isPlanned);
  const reaches = check.players || [check];
  const low = reaches.map((r) => r.low).reduce((a, b) => (M.spelledToMidi(b) < M.spelledToMidi(a) ? b : a));
  const high = reaches.map((r) => r.high).reduce((a, b) => (M.spelledToMidi(b) > M.spelledToMidi(a) ? b : a));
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
    range: editorRange({ low, high }),
    pianoRange: { from: Math.min(placeMidi(low), M.spelledToMidi(low)), to: Math.max(placeMidi(high), M.spelledToMidi(high)) },
    check,
    ...(isPlanned && { plan: { bars, first: PHRASE, middle: !tune.target, ...(check.players && { players: check.players.map((p) => p.instrument) }), speeds: Object.keys(SPEEDS) } }),
    label: `A melody for ${instrument.name} in ${keyLabel(home)}`,
    praise: "Your melody does what was asked",
    review: { intro: "None of this is marked, as good melodies differ. Play yours again and tick what is true of it. Whatever is left is something to work on next time.", items: review.map((id) => REVIEW[id]) },
    untimed: true,
    playLabel: "Hear your melody",
    playAttempt: (model) => play(tune, model.events, model.plan),
    answerText: "any melody that does what was asked",
    explanation: `This is one of many melodies that would do.${whyMoves(tune)}${shown(tune).map(staffBlock).join("")}`,
    audio: () => play(tune, opening),
    meta: { key: home.key, mode: home.mode },
  });
}

const forPlayer = ({ name }) => `<b>${name}</b>`;

function answerQuestion(rng) {
  const tune = compose(rng, { phrases: 2, givenBars: PHRASE });
  const { home, instrument } = tune;
  return writing(tune, `Here is the first phrase of a melody for ${forPlayer(instrument)} in <b>${keyLabel(home)}</b>. It pauses on a note of the dominant chord. Write a <b>four-bar answer</b> that closes in ${keyLabel(home)}.`,
    ["unity", "balance", "shape"]);
}

function moveQuestion(rng) {
  const tune = compose(rng, { phrases: 1, givenBars: HALF_PHRASE, relation: "any" });
  const { home, instrument, goals: [goal] } = tune;
  return writing(tune, `This melody for ${forPlayer(instrument)} opens in <b>${keyLabel(home)}</b>. Write <b>bars 3 and 4</b>, so that it moves to <b>${goal.label}</b>${relationOf(goal)}, and closes there.`,
    ["move", "unity"]);
}

const MOVING_SHARE = 0.6;

function wholeQuestion(rng) {
  const tune = compose(rng, { phrases: 2, givenBars: HALF_PHRASE, relation: rng.bool(MOVING_SHARE) ? "any" : "" });
  const { home, instrument, target, goals: [goal] } = tune;
  const route = target ? ` Close in <b>${goal.label}</b>${relationOf(goal)}, at the end of bar 4, then come back to finish in ${keyLabel(home)}.` : ` Finish in ${keyLabel(home)}.`;
  return writing(tune, `Compose a melody of <b>eight bars</b> for ${forPlayer(instrument)}, using this opening in <b>${keyLabel(home)}</b>.${route}`,
    ["unity", "shape", ...(target ? ["move"] : ["balance"]), instrument.family === "woodwind" ? "breath" : "bow", "marks"], { isPlanned: true });
}

// Twelve bars: a phrase that moves to another key, one of its own that pauses, and one that
// brings the opening back and closes at home.
const PAIRS = [["flute", "oboe"], ["oboe", "violin"], ["flute", "violin"], ["cello", "bassoon"]];

function longQuestion(rng) {
  const players = pick(rng, PAIRS).map((n) => INSTRUMENTS.find(({ name }) => name === n));
  const tune = { ...compose(rng, { phrases: 3, givenBars: HALF_PHRASE, relation: "any", players }), players };
  const { home, goals: [goal] } = tune;
  return writing(tune, `Continue this opening in <b>${keyLabel(home)}</b> to make a melody of <b>twelve bars</b>, for ${players.map(forPlayer).join(" or ")}. Close in <b>${goal.label}</b>${relationOf(goal)}, at the end of bar 4, and finish in ${keyLabel(home)}. What happens in bars 5 to 8 is up to you.`,
    ["unity", "shape", "contrast", "move", "marks"], { isPlanned: true });
}

// --- Choosing an ending -------------------------------------------------------------

// The same line four ways: in the notes of either key, and closing on either key note. So every
// choice is as like the others, and each of the two that hang together is the answer to
// one of the two questions that can be asked.
function continuationQuestion(rng) {
  // A move to the relative major brings no new note, so it could be the old key with its 7th not raised.
  const relation = pick(rng, RELATIONS.filter((r) => r !== "relative major"));
  const { tune, endings, keys } = drawUntil(() => {
    const drawn = compose(rng, { phrases: 1, givenBars: HALF_PHRASE, relation });
    return { tune: drawn, ...endingsOf(drawn) };
  }, ({ endings: found }) => !!found);
  const isHome = rng.bool();
  const [wanted, other] = isHome ? [keys.home, keys.target] : [keys.target, keys.home];
  const at = (notes, close) => endings.find((e) => e.notes === notes && e.close === close);
  const opening = openingOf(tune);
  const specOf = ({ events }) => staveOf(tune, events, { from: HALF_PHRASE });
  const noted = (key) => `Its notes are those of ${key.label}`;
  const options = [
    [at(wanted, wanted)],
    [at(other, wanted), `${noted(other)}, though it stops on ${keyName(wanted.key)}.`],
    [at(wanted, other), `${noted(wanted)}, but it stops on ${keyName(other.key)}, which is not the key note of ${wanted.label}.`],
    [at(other, other), `It closes in ${other.label}.`],
  ].map(([ending, note]) => ({ spec: specOf(ending), note }));
  const ask = `This melody opens in <b>${keys.home.label}</b>. Which ending most clearly makes it ${isHome ? "stay there and close" : `move to <b>${keys.target.label}</b>${relationOf(keys.target)}, and close there`}?`;
  const right = at(wanted, wanted);
  const signIn = (key) => nameWithSign(noteOf(at(key, wanted), keys.target.sign.letter));
  return helpers.staveChoices(rng, {
    ...helpers.asked(ask, staveOf(tune, opening, { isEnd: false })),
    explanation: `It closes on <b>${keyName(wanted.key)}</b>, the key note of ${wanted.label}, and ${signIn(wanted)} on the way, rather than ${signIn(other)}, points to that key and not to ${other.label}. Look for both signs of a key: its own notes on the way, and its key note at the end.`,
    audio: () => play(tune, opening),
    afterwards: [{ label: "Hear it with the ending", play: () => play(tune, opening.concat(right.events)) }],
    meta: { key: tune.home.key, mode: tune.home.mode },
  }, options);
}
// The first note of an ending, before its last, with a letter.
const noteOf = ({ events }, letter) => events.slice(0, -1).map(({ notes: [n] }) => n).find((n) => n.letter === letter);

function endingsOf({ home, goals, events, instrument }) {
  const [target] = goals;
  const keys = { home: goalOf(home, home), target };
  const line = events.filter(({ bar }) => bar >= HALF_PHRASE);
  const before = events[events.length - line.length - 1].notes[0];
  const approach = M.diatonic(line[line.length - 2].notes[0]);
  const inKey = (key, d) => pitchesOf(key).at(d);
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
  // The two that hang together lead to their key notes.
  const strays = [keys.home, target].some((k) => {
    const { events: own } = endings.find((e) => e.notes === k && e.close === k);
    return melodyCheck.strayedLeading(own.map(({ notes: [n] }) => n), M.parseSpelled(k.key, 4)) >= 0;
  });
  return flows && !strays && noteOf(endings[0], target.sign.letter) ? { endings, keys } : {};
}

const api = { continuationQuestion, answerQuestion, moveQuestion, wholeQuestion, longQuestion, compose, reachOf, sing, pitchesOf, crotchetSec, blankBars, editorRange, SPEEDS };

export default api;
