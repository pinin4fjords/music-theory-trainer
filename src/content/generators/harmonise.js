/* content/generators/harmonise.js - question generators for choosing the chords that go
 * with a melody (Grade 6).
 *
 * The harmony comes first: a progression that leads to a cadence, then a melody drawn over
 * it. So every melody has at least one good answer, which is shown as a model. Answers are marked on the rules of
 * harmony-check.js, so any chords that keep them are right.
 *
 * Each question takes the seeded rng and returns a fresh Question (see core/validate.js).
 */
import M from "../../music.js";
import RM from "../../rhythm-model.js";
import N from "../../notation.js";
import harmonyCheck from "../../harmony-check.js";
import partLayout from "../../part-layout.js";
import audio from "../../audio.js";
import staffSound from "../../staff-sound.js";
import helpers from "../helpers.js";
import buildTasks from "../build-tasks.js";
import chordsInKey from "../chords-in-key.js";
import melodyLines from "../melody-lines.js";

const { pick, drawUntil, staffBlock, melodic, keyPitches, withNotes, tieredChoices } = helpers;
const { pickScopeKey, keyLabel } = buildTasks;
const { figureFor, figureText, triadsIn } = chordsInKey;
const { values, degreeAt, onStaff, linesOver } = melodyLines;

// --- Chords ---------------------------------------------------------------------

// The 7th chords of the grade, and the inversions it uses each in.
const SEVENTHS = { 2: [0, 1], 5: [0, 1, 2, 3] };

/** The chords to choose from in a key, as harmony-check.js takes them. */
function menuOf({ key, mode }) {
  return triadsIn(key, mode).filter(({ usual }) => usual).map(({ degree, roman, notes }) => ({
    name: roman, degree, notes, ...(SEVENTHS[degree] && { seventh: M.seventh(key, mode, degree)[3], sevenths: SEVENTHS[degree] }),
  }));
}

// A chord as degree and position, "5" or "2b", with a 7th in "57c".
const pickOf = (menu, code) => {
  const [, degree, seventh, letter] = /^(\d)(7?)([bcd]?)$/.exec(code);
  // A minor key has two triads on the 7th degree, of which this is the one on the leading note.
  const name = menu.filter((c) => c.degree === Number(degree)).find((c, _, all) => all.length === 1 || c.name.endsWith("°")).name;
  return { name, inversion: chordsInKey.POSITION_LETTER.indexOf(letter), seventh: !!seventh };
};

// Where each chord may lead.
const NEXT = {
  1: ["1b", "4", "5", "6", "2b", "5b", "7b", "57c"], "1b": ["4", "2b", "5", "7b", "57c"], "1c": ["5", "57"],
  2: ["5", "57", "5b"], "2b": ["5", "57", "1c"], "27b": ["5", "1c"], 3: ["6", "4"], 4: ["5", "57", "1", "1c", "2b"],
  5: ["1", "6", "57d", "1b"], "5b": ["1"], 57: ["1", "6"], "57c": ["1", "1b"], "57d": ["1b"], 6: ["4", "2b", "27b", "2", "3"], "7b": ["1", "1b"],
};
// A minor key's supertonic triad is diminished, so it is kept to first inversion.
const codesIn = (mode) => Object.keys(NEXT).filter((code) => mode === "major" || code !== "2");
const CLOSES = [["5", "1"], ["57", "1"], ["57", "1"], ["4", "1"]];
const PAUSES = [["2b", "5"], ["1", "5"], ["4", "5"], ["1c", "5"], ["5", "6"]];

// A chord for each of `count` slots, ending as one of `ends`, or null if the way there is blocked.
function progression(rng, count, ends) {
  const [last, end] = pick(rng, ends);
  const codes = ["1"];
  while (codes.length < count - 2) codes.push(pick(rng, NEXT[codes[codes.length - 1]]));
  return NEXT[codes[codes.length - 1]].includes(last) && NEXT[last].includes(end) ? [...codes, last, end] : null;
}

// --- Rhythm -----------------------------------------------------------------------

// Rhythms for the notes over one chord, by its length. `bars` has the chords of each bar of
// a phrase, as lengths, and `half` says whether the bar has a second strong beat.
const RHYTHMS = {
  h: ["h", "q q", "q q", "q. 8", "q 8 8", "8 8 q"],
  q: ["q", "q", "8 8"],
  "q.": ["q.", "q 8", "8 8 8"],
  "h.": ["h q", "q q q", "h q", "q 8 8 q"],
  w: ["h q q", "q q h", "q q q q"],
};
const METRES = {
  "4/4": { bars: [[["w"], ["h", "h"], ["h", "h"], ["w"]], [["h", "h"], ["h", "h"], ["h", "h"], ["w"]]], half: true },
  "2/4": { bars: [[["h"], ["h"], ["q", "q"], ["h"]], [["h"], ["q", "q"], ["q", "q"], ["h"]]] },
  "3/4": { bars: [[["h."], ["h."], ["h", "q"], ["h."]], [["h."], ["h", "q"], ["h", "q"], ["h."]]] },
  "6/8": { bars: [[["q.", "q."], ["q.", "q."], ["q.", "q."], ["h."]]], half: true },
};
const RHYTHM_POOL = 2;

/** The slots of a phrase, from bar `from`, each with a rhythm: { rhythm, weak, duration, dots, weight, bar }. */
function plan(rng, metre, from) {
  const { bars, half } = METRES[metre];
  const { bar: barTicks } = RM.metre(metre);
  // Few rhythms, so that the phrase repeats some.
  const pools = Object.fromEntries(Object.keys(RHYTHMS).map((length) => [length, rng.shuffle(RHYTHMS[length]).slice(0, RHYTHM_POOL)]));
  const lengths = pick(rng, bars);
  return lengths.flatMap((list, b) => {
    let at = 0;
    return list.map((length) => {
      const isEnd = b === lengths.length - 1;
      const rhythm = values(isEnd ? length : pick(rng, pools[length]));
      const weak = RM.spans({ events: rhythm }).map(([start]) => start > 0 && !(half && (at + start) % (barTicks / 2) === 0));
      const slot = { rhythm, weak, ...values(length)[0], weight: at ? 0 : 1, bar: from + b };
      at += RM.valueTicks(slot.duration, slot.dots);
      return slot;
    });
  });
}

// --- Melody -------------------------------------------------------------------------

const KEY_NOTE = 1;
const LEADING_NOTE = 7;

// Sings each slot over its chord, or gives null where nothing will do.
function sing(rng, slots, codes, { inRange, leap }, start) {
  const sung = [start, start];
  const lines = [];
  for (const [i, { weak }] of slots.entries()) {
    const chord = Number(codes[i][0]);
    const last = sung[sung.length - 1];
    const rises = i > 0 && codes[i - 1][0] === "5" && chord === 1 && degreeAt(last) === LEADING_NOTE;
    const isLast = i === slots.length - 1;
    const options = linesOver({ chord, weak }, sung, { inRange, leap })
      .filter((line) => (!rises || line[0] === last + 1) && (!isLast || degreeAt(line[0]) === KEY_NOTE));
    if (!options.length) return null;
    // Small moves are likelier than leaps.
    const size = (line) => line.reduce(([sum, from], to) => [sum + Math.abs(to - from), to], [0, last])[0] / line.length;
    const line = rng.pickWeighted(options, (option) => 1 / (0.5 + size(option)));
    lines.push(line);
    sung.push(...line);
  }
  return lines;
}

/**
 * A melody of one or two four-bar phrases, with chords that suit it:
 * { home, timeSignature, slots, picks, codes, spec }. `spec` is what harmony-check.js marks by.
 * `featuring(mode)`, if given, names a chord to use between the first and the last.
 */
function compose(rng, phrases, featuring = undefined) {
  const { key, mode } = pickScopeKey(rng, 6);
  const wanted = featuring && featuring(mode);
  const home = { key, mode };
  const menu = menuOf(home);
  const timeSignature = pick(rng, Object.keys(METRES));
  const tonic = M.parseSpelled(key, 4);
  const pitches = keyPitches(key, mode);
  const noteAt = (step) => pitches.at(M.diatonic(tonic) + step);
  const inRange = onStaff(tonic);
  const limits = { inRange, leap: (a, b) => a === b || melodic(noteAt(a), noteAt(b)) };
  const drawn = drawUntil(() => {
    const parts = Array.from({ length: phrases }, (_, p) => plan(rng, timeSignature, p * 4));
    const codes = parts.map((slots, p) => progression(rng, slots.length, p === phrases - 1 ? CLOSES : PAUSES));
    if (codes.some((list) => !list)) return null;
    const chords = codes.flat();
    if (!chords.every((code) => codesIn(mode).includes(code)) || (wanted && !chords.slice(1, -1).includes(wanted))) return null;
    const start = pick(rng, [-3, 0, 2, 4].filter((step) => inRange(step)));
    const lines = sing(rng, parts.flat(), chords, limits, start);
    if (!lines || !lines.flat().some((step) => degreeAt(step) === 3)) return null;
    const slots = parts.flat().map(({ rhythm, weak: _weak, ...slot }, i) => ({ ...slot, notes: lines[i].map((step, k) => ({ ...noteAt(step), ...rhythm[k] })) }));
    const picks = chords.map((code) => pickOf(menu, code));
    const ends = parts.map((_, p) => parts.slice(0, p + 1).flat().length - 1);
    const spec = { check: "harmony", menu, slots: slots.map(({ notes, weight }) => ({ notes, weight })), ends, given: [] };
    return harmonyCheck.diagnose(spec, picks).length ? null : { slots, picks, codes: chords, spec };
  }, Boolean, 20000);
  return { home, timeSignature, ...drawn };
}

// --- Showing one -----------------------------------------------------------------------

const BARS_IN_LINE = 2;
const MOST_NOTES = 14;

/** A melody with chords under it, "?" where `hide(i)`, as the systems to print. */
function shown(tune, hide = (_i) => false) {
  const { home, slots, picks, spec } = tune;
  const sig = M.keySignature(home.key, home.mode);
  const bass = harmonyCheck.placeBass(spec, picks);
  const counts = slots.reduce((sum, { notes }) => sum + notes.length, 0) / ((slots[slots.length - 1].bar + 1) / 4);
  return partLayout.underMelody(tune, bass.map((n, i) => (hide(i) ? { gap: true } : n)), {
    bars: counts > MOST_NOTES ? BARS_IN_LINE : 4,
    texts: picks.map((p, i) => (hide(i) ? "?" : harmonyCheck.labelOf(p))),
    figures: picks.map((p, i) => (hide(i) ? [] : figureFor(harmonyCheck.notesOf(spec.menu, p), p.inversion, sig))),
  }).map((system) => system.spec);
}

// The melody with a bass and the rest of each chord between them, for listening to.
const INNER = [M.spelledToMidi(M.spelled("C", 0, 3)), M.spelledToMidi(M.spelled("C", 0, 4))];
const crotchets = ({ duration, dots }) => RM.valueTicks(duration, dots) / RM.TICKS_PER_CROTCHET;
function soundOf({ slots, spec }, picks) {
  const bass = harmonyCheck.placeBass(spec, picks);
  const melody = staffSound.soundOf({ notes: slots.flatMap(({ notes }) => notes) });
  let at = 0;
  return melody.concat(slots.flatMap((slot, i) => {
    const event = { at, beats: crotchets(slot) };
    at += event.beats;
    if (!picks[i]) return [];
    const inner = harmonyCheck.notesOf(spec.menu, picks[i]).slice(1).map((n) => [3, 4].map((octave) => M.spelled(n.letter, n.accidental, octave))
      .find((m) => M.spelledToMidi(m) >= INNER[0] && M.spelledToMidi(m) < INNER[1])).filter(Boolean);
    return [{ ...event, notes: [bass[i], ...inner] }];
  }));
}
const melodyAlone = ({ slots }) => audio.events(staffSound.soundOf({ notes: slots.flatMap(({ notes }) => notes) }));

const numerals = (picks) => picks.map(harmonyCheck.labelOf).join(" - ");
const inWords = ({ slots, timeSignature }) => slots.map(({ notes, bar }, i) => `Chord ${i + 1}, bar ${bar + 1}: ${N.describe({ notes })}`).join(" ") + ` Time signature ${timeSignature}.`;

// --- Choosing chords for a melody ---------------------------------------------------------

const TO_FINISH = 3;

function writing(rng, phrases, ask, isGiven = (_i, _count) => false) {
  const tune = compose(rng, phrases);
  const { home, timeSignature, slots, picks, spec } = tune;
  const k = keyLabel(home);
  const given = slots.flatMap((_, i) => (isGiven(i, slots.length) ? [i] : []));
  const words = ask(k);
  const start = picks.map((p, i) => (given.includes(i) ? p : null));
  return {
    prompt: words,
    a11yText: M.spokenAccidentals(`${helpers.plain(words)} ${inWords(tune)}${given.length ? ` The first chords are ${numerals(picks.slice(0, given.length))}.` : ""}`),
    choices: ["Correct", "Not yet"],
    answer: "Correct",
    explanation: `These chords are one good answer of many: <b>${numerals(picks)}</b>.${shown(tune).map(staffBlock).join("")}`,
    audio: () => (given.length ? audio.events(soundOf(tune, start)) : melodyAlone(tune)),
    meta: home,
    buildTask: {
      check: { ...spec, given },
      clef: "treble",
      timeSignature,
      harmony: { home, timeSignature, slots, spec: { ...spec, given }, picks: start, label: `Choosing chords in ${k}` },
      piano: false,
      playLabel: "Hear it with your chords",
      playAttempt: ({ picks: chosen }) => audio.events(soundOf(tune, chosen)),
      answerText: "any that keep the rules, such as the ones shown",
    },
  };
}

const cadenceQuestion = (rng) => writing(rng, 1, (k) => `This melody is in <b>${k}</b>. Choose the <b>last three chords</b>, so that it leads to a cadence. The bass follows from your chords.`,
  (i, count) => i < count - TO_FINISH);
const phraseQuestion = (rng) => writing(rng, 1, (k) => `This melody is in <b>${k}</b>. Choose a <b>chord for each place</b>, to make a good accompaniment that ends with a cadence. The bass follows from your chords.`);
const melodyQuestion = (rng) => writing(rng, 2, (k) => `This eight-bar melody is in <b>${k}</b>. Choose a <b>chord for each place</b>, with a cadence at the end of each four-bar phrase. The bass follows from your chords.`);

// --- One missing chord ------------------------------------------------------------------

const allPicks = (menu) => menu.flatMap(({ name, sevenths = [] }) => [
  ...[0, 1, 2].map((inversion) => ({ name, inversion, seventh: false })),
  ...sevenths.map((inversion) => ({ name, inversion, seventh: true })),
]);

function fitQuestion(rng) {
  // The answer comes first, so that every chord offered is as likely to be right.
  let wanted = "";
  const tune = compose(rng, 1, (mode) => { wanted = pick(rng, codesIn(mode)); return wanted; });
  const { home, picks, spec } = tune;
  const at = pick(rng, tune.codes.flatMap((code, i) => (code === wanted && i && i < picks.length - 1 ? [i] : [])));
  const wrong = new Map();
  allPicks(spec.menu).forEach((other) => {
    const faults = harmonyCheck.diagnose(spec, picks.map((p, i) => (i === at ? other : p))).filter(({ level }) => level === "error");
    if (faults.length) wrong.set(harmonyCheck.labelOf(other), faults);
  });
  const answer = harmonyCheck.labelOf(picks[at]);
  // Chords that are answers elsewhere, so that a wrong one is not wrong at sight.
  const common = codesIn(home.mode).map((code) => harmonyCheck.labelOf(pickOf(spec.menu, code))).filter((label) => wrong.has(label));
  const ask = `This melody is in <b>${keyLabel(home)}</b>. Which chord belongs at the question mark?`;
  const systems = shown(tune, (i) => i === at);
  const chord = harmonyCheck.notesOf(spec.menu, picks[at]);
  const figures = figureText(figureFor(chord, picks[at].inversion, M.keySignature(home.key, home.mode)));
  const over = [...new Set(tune.slots[at].notes.map((n) => M.spelledName(n)))];
  return withNotes({
    prompt: ask + systems.map(staffBlock).join(""),
    a11yText: M.spokenAccidentals(`${helpers.plain(ask)} ${inWords(tune)} The chords are ${picks.map((p, i) => (i === at ? "question mark" : harmonyCheck.labelOf(p))).join(", ")}.`),
    choices: tieredChoices(rng, answer, [common, [...wrong.keys()]]),
    answer,
    explanation: `<b>${answer}</b> is ${helpers.noteList(chord)}${figures ? `, figured ${figures}` : ""}. The melody has ${M.andList(over)} here. It goes well between ${harmonyCheck.labelOf(picks[at - 1])} and ${harmonyCheck.labelOf(picks[at + 1])}: <b>${numerals(picks)}</b>.${shown(tune).map(staffBlock).join("")}`,
    audio: () => audio.events(soundOf(tune, picks.map((p, i) => (i === at ? null : p)))),
    meta: home,
  }, (label) => `${harmonyCheck.explain(wrong.get(label)[0])}.`);
}

const api = { fitQuestion, cadenceQuestion, phraseQuestion, melodyQuestion, compose, menuOf, shown };

export default api;
