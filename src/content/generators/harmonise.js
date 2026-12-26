/* content/generators/harmonise.js - question generators for choosing the chords that go
 * with a melody (Grade 6), and for figuring a bass that is given with one (Grade 7).
 *
 * The harmony comes first: a progression that leads to a cadence, then a melody drawn over
 * it. So every melody has at least one good answer, which is shown as a model. Answers are
 * marked on the rules of harmony-check.js, so any chords that keep them are right.
 *
 * Each question takes the seeded rng and returns a fresh Question (see core/validate.js).
 */
import M from "../../music.js";
import N from "../../notation.js";
import curriculum from "../../core/curriculum-manifest.js";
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
const { sameName } = M;
const { SEVENTHS } = curriculum;
const { METRES, plan, degreeAt, onStaff, linesOver, pickLine } = melodyLines;

// --- Chords ---------------------------------------------------------------------

// The 7th above the tonic falls to the 6th degree, so a minor key takes it from the key signature.
const seventhOf = (key, mode, degree) => (degree === 1 && mode === "minor" ? M.scale(key, "naturalMinor")[6] : M.seventh(key, mode, degree)[3]);

/** The chords to choose from in a key, as harmony-check.js takes them. */
function menuOf({ key, mode }, sevenths = SEVENTHS[6]) {
  return triadsIn(key, mode).filter(({ usual }) => usual).map(({ degree, roman, notes }) => ({
    name: roman, degree, notes, ...(sevenths[degree] && { seventh: seventhOf(key, mode, degree), sevenths: sevenths[degree] }),
  }));
}

const ALL_POSITIONS = [0, 1, 2, 3];
// The mediant of a minor key is left without its 7th, as the raised 7th makes it hard to use.
const sevenths7 = (mode) => (mode === "major" ? SEVENTHS[7] : { ...SEVENTHS[7], 3: undefined });

// A chord as degree and position, "5" or "2b", with a 7th in "57c".
const pickOf = (menu, code) => {
  const [, degree, seventh, letter] = /^(\d)(7?)([bcd]?)$/.exec(code);
  // A minor key has two triads on the 7th degree, of which this is the one on the leading note.
  const name = menu.filter((c) => c.degree === Number(degree)).find((c, _, all) => all.length === 1 || c.name.endsWith("°")).name;
  return { name, inversion: M.POSITION_LETTER.indexOf(letter), seventh: !!seventh };
};

// Where each chord may lead.
const NEXT = {
  1: ["1b", "4", "5", "6", "2b", "5b", "7b", "57c"], "1b": ["4", "2b", "5", "7b", "57c"], "1c": ["5", "57"],
  2: ["5", "57", "5b"], "2b": ["5", "57", "1c"], "27b": ["5", "1c"], 3: ["6", "4"], 4: ["5", "57", "1", "1c", "2b"],
  5: ["1", "6", "57d", "1b"], "5b": ["1"], 57: ["1", "6"], "57c": ["1", "1b"], "57d": ["1b"], 6: ["4", "2b", "27b", "2", "3"], "7b": ["1", "1b"],
};
const NEXT_7 = {
  ...NEXT, 1: [...NEXT[1], "17d", "47"], "17d": ["6", "4b"], "4b": ["5", "57"], 47: ["5", "57"], 27: ["5", "57"], "27c": ["57d", "5"], 6: [...NEXT[6], "67", "67d"], 67: ["2b", "27", "27b"], "67d": ["4", "2b"],
  2: [...NEXT[2], "27d"], "27d": ["5b", "57b"], "57b": ["1"], 4: [...NEXT[4], "27b"], "1b": [...NEXT["1b"], "27", "47"],
};
// A minor key's supertonic triad is diminished, so it is kept to first inversion.
const codesIn = (mode, next = NEXT) => Object.keys(next).filter((code) => mode === "major" || code !== "2");
const CLOSES = [["5", "1"], ["57", "1"], ["57", "1"], ["4", "1"]];
const PAUSES = [["2b", "5"], ["1", "5"], ["4", "5"], ["1c", "5"], ["5", "6"]];

// A chord for each of `count` slots, ending as one of `ends`, or null if the way there is blocked.
function progression(rng, count, ends, next = NEXT) {
  const [last, end] = pick(rng, ends);
  const codes = ["1"];
  while (codes.length < count - 2) codes.push(pick(rng, next[codes[codes.length - 1]]));
  return next[codes[codes.length - 1]].includes(last) && next[last].includes(end) ? [...codes, last, end] : null;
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
    const line = pickLine(rng, options, last);
    lines.push(line);
    sung.push(...line);
  }
  return lines;
}

/**
 * A melody of one or two four-bar phrases, with chords that suit it:
 * { home, timeSignature, slots, picks, codes, spec }. `spec` is what harmony-check.js marks by.
 * With `isFeatured`, one chord of the key, `wanted`, is chosen first and used between the
 * first and the last.
 */
function compose(rng, phrases, { isFeatured = false, grade = 6 } = {}) {
  const next = grade > 6 ? NEXT_7 : NEXT;
  const { key, mode } = pickScopeKey(rng, 6);
  const wanted = isFeatured && pick(rng, codesIn(mode));
  const home = { key, mode };
  const menu = grade > 6 ? menuOf(home, sevenths7(mode)) : menuOf(home);
  const timeSignature = pick(rng, Object.keys(METRES));
  const tonic = M.parseSpelled(key, 4);
  const pitches = keyPitches(key, mode);
  const noteAt = (step) => pitches.at(M.diatonic(tonic) + step);
  const inRange = onStaff(tonic);
  const limits = { inRange, leap: (a, b) => a === b || melodic(noteAt(a), noteAt(b)) };
  const drawn = drawUntil(() => {
    const parts = Array.from({ length: phrases }, (_, p) => plan(rng, timeSignature, p * 4));
    const codes = parts.map((slots, p) => progression(rng, slots.length, p === phrases - 1 ? CLOSES : PAUSES, next));
    if (codes.some((list) => !list)) return null;
    const chords = codes.flat();
    if (!chords.every((code) => codesIn(mode, next).includes(code)) || (wanted && !chords.slice(1, -1).includes(wanted))) return null;
    const start = pick(rng, [-3, 0, 2, 4].filter((step) => inRange(step)));
    const lines = sing(rng, parts.flat(), chords, limits, start);
    if (!lines || !lines.flat().some((step) => degreeAt(step) === 3)) return null;
    const slots = parts.flat().map(({ rhythm, weak: _weak, ...slot }, i) => ({ ...slot, notes: lines[i].map((step, k) => ({ ...noteAt(step), ...rhythm[k] })) }));
    const picks = chords.map((code) => pickOf(menu, code));
    const ends = parts.map((_, p) => parts.slice(0, p + 1).flat().length - 1);
    const spec = { check: "harmony", menu, slots, ends, given: [] };
    return harmonyCheck.diagnose(spec, picks).length ? null : { slots, picks, codes: chords, spec };
  }, Boolean, 20000);
  return { home, timeSignature, wanted, ...drawn };
}

// --- Showing one -----------------------------------------------------------------------

const BARS_IN_LINE = 2;
const MOST_NOTES = 10;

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
const INNER_FLOOR = M.spelled("C", 0, 3);
function soundOf({ slots, spec }, picks) {
  const bass = harmonyCheck.placeBass(spec, picks);
  const chords = slots.map(({ duration, dots }, i) => (picks[i]
    ? [{ ...bass[i], duration, dots }, ...harmonyCheck.notesOf(spec.menu, picks[i]).slice(1).flatMap((n) => helpers.placeFrom([n], INNER_FLOOR))]
    : { gap: true, duration, dots }));
  return staffSound.soundOf({ staves: [{ notes: slots.flatMap(({ notes }) => notes) }, { notes: chords }] });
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
  const given = helpers.indicesWhere(slots, (_, i) => isGiven(i, slots.length));
  const check = { ...spec, given };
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
      check,
      clef: "treble",
      timeSignature,
      harmony: { home, timeSignature, spec: check, picks: start, label: `Choosing chords in ${k}` },
      piano: false,
      playLabel: "Hear it with your chords",
      playAttempt: ({ picks: chosen }) => audio.events(soundOf(tune, chosen)),
      answerText: `any that keep the rules, such as ${numerals(picks)}`,
    },
  };
}

const cadenceQuestion = (rng) => writing(rng, 1, (k) => `This melody is in <b>${k}</b>. Choose the <b>last three chords</b>, so that it leads to a cadence. The bass follows from your chords.`,
  (i, count) => i < count - TO_FINISH);
const phraseQuestion = (rng) => writing(rng, 1, (k) => `This melody is in <b>${k}</b>. Choose a <b>chord for each place</b>, to make a good accompaniment that ends with a cadence. The bass follows from your chords.`);
const melodyQuestion = (rng) => writing(rng, 2, (k) => `This eight-bar melody is in <b>${k}</b>. Choose a <b>chord for each place</b>, with a cadence at the end of each four-bar phrase. The bass follows from your chords.`);

// --- Figuring a bass -----------------------------------------------------------------------

const RICH = 2; // how many 7th chords there are at least, besides the last V7

// A tune's spec with its bass given, and every chord that can stand on each bass note, plainest first.
function withBass({ home, spec: asked, picks }) {
  const bass = harmonyCheck.placeBass(asked, picks);
  const { menu } = asked;
  const sig = M.keySignature(home.key, home.mode);
  const figures = bass.map((low) => menu.flatMap((entry) => ALL_POSITIONS.flatMap((inversion) => [false, true].flatMap((seventh) => {
    if (seventh ? !(entry.sevenths || []).includes(inversion) : inversion > 2) return [];
    const chosen = { name: entry.name, inversion, seventh };
    const notes = harmonyCheck.notesOf(menu, chosen);
    return sameName(notes[0], low) ? [{ pick: chosen, figures: figureFor(notes, inversion, sig) }] : [];
  }))).sort((a, b) => Number(a.pick.seventh) - Number(b.pick.seventh) || a.pick.inversion - b.pick.inversion));
  return { ...asked, bass, figures };
}

function figuringQuestion(rng) {
  const { tune, spec } = drawUntil(() => {
    const drawn = compose(rng, 2, { grade: 7 });
    return { tune: drawn, spec: withBass(drawn) };
  }, ({ tune: { picks }, spec: { figures, ...rest } }) => picks.filter(({ seventh }, i) => seventh && i < picks.length - 2).length >= RICH
    // A bass that would do with no figures has nothing to ask.
    && !harmonyCheck.check({ ...rest, figures }, { picks: figures.map(([plainest]) => plainest.pick) }).correct);
  const { home, timeSignature, slots, picks } = tune;
  const { bass } = spec;
  const k = keyLabel(home);
  const low = bass.map((n, i) => ({ ...n, duration: slots[i].duration, dots: slots[i].dots }));
  const ask = `Here are a melody and its bass in <b>${k}</b>. Add <b>figures</b> to the bass, to show a chord for each bass note that fits the melody and leads to a cadence at the end of each phrase.`;
  return {
    prompt: ask,
    a11yText: M.spokenAccidentals(`${helpers.plain(ask)} ${inWords(tune)} The bass: ${N.describe({ clef: "bass", notes: low })}`),
    choices: ["Correct", "Not yet"],
    answer: "Correct",
    explanation: `These figures are one good answer. They stand for <b>${numerals(picks)}</b>.${shown({ ...tune, spec }).map(staffBlock).join("")}`,
    audio: () => audio.events(staffSound.soundOf({ staves: [{ notes: slots.flatMap(({ notes }) => notes) }, { notes: low }] })),
    meta: home,
    buildTask: {
      check: spec,
      clef: "treble",
      timeSignature,
      harmony: { home, timeSignature, spec, picks: picks.map(() => null), label: `Figuring a bass in ${k}` },
      piano: false,
      playLabel: "Hear it with your chords",
      playAttempt: ({ picks: chosen }) => audio.events(soundOf({ slots, spec }, chosen)),
      answerText: `any that keep the rules, such as those for ${numerals(picks)}`,
      untimed: true,
    },
  };
}

// --- One missing chord ------------------------------------------------------------------

const allPicks = (menu) => menu.flatMap(({ name, sevenths = [] }) => [
  ...[0, 1, 2].map((inversion) => ({ name, inversion, seventh: false })),
  ...sevenths.map((inversion) => ({ name, inversion, seventh: true })),
]);

function fitQuestion(rng) {
  // The answer comes first, so that every chord offered is as likely to be right.
  const tune = compose(rng, 1, { isFeatured: true });
  const { home, picks, spec, wanted } = tune;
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
  }, (label) => `${harmonyCheck.explain(wrong.get(label)[0], at)}.`);
}

const api = { fitQuestion, cadenceQuestion, phraseQuestion, melodyQuestion, figuringQuestion, menuOf };

export default api;
