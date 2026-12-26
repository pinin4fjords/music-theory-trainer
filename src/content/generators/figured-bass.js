/* content/generators/figured-bass.js - question generators for the triads of a
 * key and for figured bass.
 *
 * Each takes the seeded rng and returns a fresh Question (see core/validate.js).
 */
import M from "../../music.js";
import audio from "../../audio.js";
import helpers from "../helpers.js";
import chordsData from "../data/chords.js";
import buildTasks from "../build-tasks.js";
import chordsInKey from "../chords-in-key.js";

const { pick, itemFromSet, pickByAnswer, choices, tieredChoices, asked, aOrAn, cap, noteList, placeFrom, keyPitches, triadDegrees, TREBLE_CHORD_FLOOR, withNotes } = helpers;
const { pickScopeKey, pickGradeKey, pickGradeMinor, keyLabel, placeInAClef } = buildTasks;
const { CHORD_MEMBER, POSITION_LETTER, V7_LABELS, SEVENTH_FIGURES, triadsIn, figureFor, figureText, figuresGive, figuredBass } = chordsInKey;
const { FIGURED } = chordsData;

const PLAIN = "5/3 (or no figure)";

// Every chord of `list` in each of its positions, with its label and figures.
function positionsOf(list, sig) {
  return list.flatMap(({ roman, notes, degree }) => notes.map((_, inv) => {
    const turned = M.invert(notes, inv);
    const figures = figureFor(turned, inv, sig);
    return { degree, roman, inv, notes: turned, label: roman + (notes.length === 3 ? M.CHORD_POSITIONS[inv].letter : POSITION_LETTER[inv]), figures, figure: figureText(figures) || PLAIN };
  }));
}
const seventhsIn = (key, mode) => [[2, mode === "minor" ? "iiø7" : "ii7"], [5, "V7"]]
  .map(([degree, roman]) => ({ degree, roman, notes: M.seventh(key, mode, degree) }));

const raisedNotes = (key, mode, notes) => notes.filter((n) => !M.inKeySignature(M.keySignature(key, mode), n));
// Why a chord has notes that its key signature does not give.
function raisedWhy(key, mode, notes) {
  const raised = raisedNotes(key, mode, notes);
  if (!raised.length) return "";
  return ` ${M.andList(raised.map((n) => `${M.spelledName(n)} is the raised ${M.ordinal(keyPitches(key, mode).degree(M.diatonic(n)))}`))} of ${keyLabel({ key, mode })}, which the key signature does not give.`;
}

// Wrong answers that share the bass note, then those on the same root. Numerals that
// differ only by a capital, such as V and v, are never offered together, as a screen
// reader reads them alike.
const chordChoices = (rng, all) => (own) => tieredChoices(rng, own.label, [
  all.filter((x) => M.spelledName(x.notes[0]) === M.spelledName(own.notes[0])),
  all.filter((x) => x.degree === own.degree),
  all,
].map((tier) => tier.map((x) => x.label)), { key: (label) => label.toLowerCase() });

// A triad on any degree of any key, to name from the stave.
function triadInKeyQuestion(rng) {
  const { key, mode, label: k } = pickGradeKey(rng, 6);
  const sig = M.keySignature(key, mode);
  const all = positionsOf(triadsIn(key, mode), sig);
  const { item: c, list } = itemFromSet(rng, all, pick(rng, all), (x) => x.label, chordChoices(rng, all));
  const { clef, notes } = placeInAClef(rng, 6, c.notes);
  const spec = { clef, keySignature: sig, notes: [notes] };
  return withNotes({
    ...asked(`In <b>${k}</b>, name this chord by its Roman numeral and its position, <b>a</b>, <b>b</b> or <b>c</b>.`, spec),
    choices: list,
    answer: c.label,
    explanation: `Stacked in 3rds, the notes are ${noteList(M.invert(c.notes, (3 - c.inv) % 3))}: the triad on degree ${c.degree}, <b>${c.roman}</b>, with its ${CHORD_MEMBER[c.inv]} in the bass, so <b>${c.label}</b>.${raisedWhy(key, mode, c.notes)}`,
    audio: () => audio.chord(notes),
    meta: { type: "chordId", key, mode, numeral: c.roman, inversion: c.inv, bassNumeral: M.romanNumeral(key, mode, triadDegrees(c.degree)[c.inv]) },
  }, (picked) => {
    const x = all.find((o) => o.label === picked);
    return `<b>${picked}</b> is ${noteList(x.notes)}, with ${M.spelledName(x.notes[0])} in the bass.`;
  });
}

const figuresWhy = (c) => (!c.figures.length ? "With no figure, a bass note takes a 3rd and a 5th above it."
  : /\d/.test(c.figures.at(-1)) ? "" : `A sign with no number belongs to the 3rd above the bass.`);
const joined = (...parts) => parts.filter(Boolean).join(" ");

// A figured bass note in a key names a chord, the step before writing it out in
// four parts.
function chordFromFigureQuestion(rng, key, mode, all) {
  const k = keyLabel({ key, mode });
  const { item: c, list } = itemFromSet(rng, all, pick(rng, all), (x) => x.label, chordChoices(rng, all));
  const spec = figuredBass(key, mode, c.notes, c.inv);
  return withNotes({
    ...asked(`In <b>${k}</b>, which chord does this bass note call for, with any figures under it?`, spec),
    choices: list,
    answer: c.label,
    explanation: joined(figuresWhy(c), `Counting up from <b>${M.spelledName(c.notes[0])}</b>, the notes are ${noteList(c.notes)}: <b>${c.label}</b>, with its ${CHORD_MEMBER[c.inv]} in the bass.${raisedWhy(key, mode, c.notes)}`),
    audio: () => audio.chord(c.notes),
    meta: { key, mode },
  }, (label) => {
    const x = all.find((o) => o.label === label);
    return `<b>${label}</b> has ${M.spelledName(x.notes[0])} in the bass and ${x.figures.length ? `is figured ${x.figure}` : "needs no figure"}.`;
  });
}

// The other way round: the figure a chord's bass note needs. Minor keys only, as in a
// major key the position settles it.
function figureForChordQuestion(rng, key, all) {
  const mode = "minor";
  const k = keyLabel({ key, mode });
  const sig = M.keySignature(key, mode);
  const sameShape = (a, b) => a.inv === b.inv && a.notes.length === b.notes.length;
  // A figure with a sign the chord could do without is right as well.
  const spare = (x, chord) => x.figure !== chord.figure && sameShape(x, chord) && figuresGive(x.figures, chord.notes, sig);
  const own = pickByAnswer(rng, all, (x) => x.figure);
  const wrong = all.filter((x) => !spare(x, own));
  const figures = tieredChoices(rng, own.figure, [wrong.filter((x) => x.inv === own.inv), wrong].map((tier) => tier.map((x) => x.figure)));
  const askable = all.filter((chord) => !all.some((x) => figures.includes(x.figure) && spare(x, chord)));
  const { item: c, list } = itemFromSet(rng, askable, own, (x) => x.figure, () => figures);
  const spec = { ...figuredBass(key, mode, c.notes, c.inv), figures: undefined };
  const raised = raisedNotes(key, mode, c.notes.slice(1));
  return withNotes({
    ...asked(`In <b>${k}</b>, this is the bass note of chord <b>${c.label}</b>. How is it figured?`, spec),
    choices: list,
    answer: c.figure,
    explanation: joined(`<b>${c.label}</b> is ${noteList(c.notes)}. With its ${CHORD_MEMBER[c.inv]} in the bass, it is figured <b>${c.figure}</b>.`,
      raised.length ? `Above ${M.spelledName(c.notes[0])}, ${M.andList(raised.map((n) => `${M.spelledName(n)} is the ${M.ordinal(M.simpleNumber(M.diatonic(n) - M.diatonic(c.notes[0]) + 1))}`))}, and the key signature does not give it, so the figure needs a sign.`
        : "The key signature gives every note above the bass, so the figure needs no sign.",
      figuresWhy(c)),
    audio: () => audio.chord(c.notes),
    meta: { key, mode },
  }, (figure) => {
    const same = all.filter((o) => o.figure === figure);
    if (same.some((o) => sameShape(o, c))) return "The position is right. Check each note above the bass against the key signature.";
    if (same.every((o) => o.notes.length !== c.notes.length)) return `That figure is for a ${c.notes.length === 3 ? "7th chord, but this is a triad" : "triad, but this is a 7th chord"}.`;
    return `Check the position first: the chord has its ${CHORD_MEMBER[c.inv]} in the bass.`;
  });
}

function figuresInKeyQuestion(rng, named, figured) {
  if (rng.bool(0.35)) {
    const key = pickGradeMinor(rng, 6);
    return figureForChordQuestion(rng, key, figured(key, "minor"));
  }
  const { key, mode } = pickScopeKey(rng, 6);
  return chordFromFigureQuestion(rng, key, mode, named(key, mode));
}
const triadPositions = (key, mode) => positionsOf(triadsIn(key, mode), M.keySignature(key, mode));
const allPositions = (key, mode) => [...triadPositions(key, mode), ...positionsOf(seventhsIn(key, mode), M.keySignature(key, mode))];
// Grade 6 has the supertonic 7th in root position and first inversion only.
const SEVENTHS_AT_6 = [{ degree: 2, positions: [0, 1] }, { degree: 5, positions: [0, 1, 2, 3] }];
const gradeSixPositions = (key, mode) => allPositions(key, mode).filter((x) => x.notes.length === 3
  || SEVENTHS_AT_6.some((s) => s.degree === x.degree && s.positions.includes(x.inv)));
const figuresForChordsQuestion = (rng) => figuresInKeyQuestion(rng, triadPositions, gradeSixPositions);
const figuredBassInKeyQuestion = (rng) => figuresInKeyQuestion(rng, allPositions, allPositions);

// What each figure means, whatever the key.
function figuredBassQuestion(rng) {
  const f = pick(rng, FIGURED);
  const sameSize = FIGURED.filter((x) => x.size === f.size);
  if (rng.bool()) {
    return withNotes({
      prompt: `In figured bass, what does the figure <b>${f.fig}</b> indicate?`,
      choices: tieredChoices(rng, f.inv, [sameSize.map((x) => x.inv), FIGURED.map((x) => x.inv)]),
      answer: f.inv,
      explanation: `<b>${f.fig}</b> indicates a <b>${f.inv}</b>. The figures count the intervals above the bass note.`,
    }, (c) => `${cap(aOrAn(c))} <b>${c}</b> is figured ${FIGURED.find((x) => x.inv === c).fig}.`);
  }
  const { key, label } = pickScopeKey(rng, 6, { majorOnly: true });
  const inv = sameSize.indexOf(f);
  const root = f.size === 4 ? M.seventh(key, "major", pick(rng, SEVENTHS_AT_6.filter((s) => s.positions.includes(inv))).degree) : pick(rng, triadsIn(key, "major")).notes;
  const notes = placeFrom(M.invert(root, inv), TREBLE_CHORD_FLOOR);
  const spec = { clef: "treble", keySignature: M.keySignature(key, "major"), notes: [notes] };
  return withNotes({
    ...asked(`In <b>${label}</b>, how is this chord figured?`, spec),
    choices: rng.shuffle(sameSize.map((x) => x.fig)),
    answer: f.fig,
    explanation: `Stacked in 3rds, the notes are ${noteList(root)}, so the lowest, <b>${M.spelledName(notes[0])}</b>, is the ${CHORD_MEMBER[inv]}. ${cap(aOrAn(f.inv))} ${f.inv} is figured <b>${f.fig}</b>.`,
    audio: () => audio.chord(notes),
    meta: { key, mode: "major" },
  }, (c) => `<b>${c}</b> means a ${FIGURED.find((x) => x.fig === c).inv}.`);
}

function dominant7thQuestion(rng) {
  const { key, mode, label } = pickScopeKey(rng, 6);
  const inv = pick(rng, [0, 1, 2, 3]);
  const notes = M.seventh(key, mode, 5, inv);
  const spec = figuredBass(key, mode, notes, inv);
  const figure = figureText(spec.figures[0]);
  const raised = raisedNotes(key, mode, notes.slice(1));
  return withNotes({
    ...asked(`This figured bass note calls for the dominant 7th of <b>${label}</b>. Which position is it in?`, spec),
    choices: choices(rng, V7_LABELS[inv], V7_LABELS),
    answer: V7_LABELS[inv],
    explanation: `Without any signs the figure is <b>${SEVENTH_FIGURES[inv]}</b>, which puts the ${CHORD_MEMBER[inv]}, ${M.spelledName(notes[0])}, in the bass: <b>${V7_LABELS[inv]}</b>.`
      + (raised.length ? ` It is written ${figure} here because the leading note, ${M.spelledName(raised[0])}, is not in the key signature.` : ""),
    audio: () => audio.chord(notes),
    meta: { key, mode },
  }, (c) => `<b>${c}</b> is figured ${SEVENTH_FIGURES[V7_LABELS.indexOf(c)]}${mode === "minor" ? ", before any signs are added" : ""}.`);
}

const api = { triadInKeyQuestion, figuresForChordsQuestion, figuredBassInKeyQuestion, figuredBassQuestion, dominant7thQuestion };

export default api;
