// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* harmony-check.js - marks the chords a learner chooses for a melody.
 *
 * check(spec, model) grades a chord-editor.js answer, and returns { correct, marks, message,
 * hint, hintMarks } as staff-check.js does, with the `diagnostics` behind them. `model.picks`
 * has a pick for each slot, null where none is made:
 *   { name, inversion, seventh, suspension? }   name is the chord's in the menu, inversion 0 to 3, and
 *          suspension, where a note is held over the bass before it falls into the chord, its figures: "4-3"
 * and `model.bass`, where the learner writes a bass of their own, the note under each slot, or null.
 * `spec` is { menu, slots, ends, given }:
 *   menu   the chords of the key, each { name, degree, notes, seventh?, sevenths?, seventhName?, positions?,
 *          chromatic? }: its notes from the root up, the 7th it may add, the inversions it may take with it and
 *          its name then if not the triad's with a 7, the positions it may take without, if not a triad's three,
 *          and whether it has notes from outside the key
 *   slots  what one chord goes with, in order: { notes, weight }. The notes are the melody's,
 *          each with its duration and dots, and a slot on a stronger beat weighs more
 *   ends   the last slot of each phrase; the melody ends with the last of all
 *   given  slots whose chord the question gave, by index
 *   bass   the bass note under each slot, where the question gives them. The learner then figures it, and each
 *          pick has that note in the bass
 *   figures  with a bass, the chords each slot can take over it, as { pick, figures }. One with a suspension
 *          has the note `held` and the note it falls `to` as well, and that fall in its figures, as "4-3"
 *   figuring  where the learner may write a bass, every chord as { pick, figures, low }, `low` being its bass note
 *
 * Any chords that break no rule are right. A fault has a level, "error" or, for what is
 * allowed but weaker, "advice". They are told in stages: slots left empty, then chords the
 * melody does not fit, then how the chords are used.
 *
 * Default export: the module's API object.
 *   check(spec, model), diagnose(spec, picks), explain(fault, here?)     chords are numbered, or if `here` is given,
 *                            told by their place from the slot of that index
 *   specFor(spec, model)     the spec to mark or play that answer by. With a bass of the learner's own, it has that
 *                            `bass` and its `figures`, and `isWritten`. diagnose() and placeBass() take this one
 *   figuresOver(spec, note)  the ones of `figuring` that can stand on a bass note
 *   labelOf(pick, menu?)     "V7b", or "V(4-3)" with a suspension. The menu gives a 7th chord its own name
 *   optionOf(spec, pick, i)  where the bass is figured, the one of slot i's `figures` that is this pick
 *   positionsOf(entry, seventh)  the inversions a chord of the menu may take, with its 7th or without
 *   notesOf(menu, pick)      the chord's notes from the bass up
 *   textOf({ figures })      figures in a line, "6 4", or "5 3" where there are none to write
 *   placeBass(spec, picks)   a bass note for each slot, in the octaves that make the best line,
 *                            null where there is no chord
 */
import M from "./music.js";
import RM from "./rhythm-model.js";
import VL from "./voice-leading.js";
import stagedMarks from "./staged-marks.js";

const midi = M.spelledToMidi;
const { steps, holds, isAugmented } = VL;
const { sameName } = M;
const { verdict, sentences, moreOf } = stagedMarks;
// How many letters up `b` is from `a`, whatever their octaves.
const lettersUp = (a, b) => (steps(a, b) % 7 + 7) % 7;
const lastOf = (list) => list[list.length - 1];
const [ROOT, FIRST, SECOND, THIRD] = [0, 1, 2, 3];
const [TONIC, SUPERTONIC, MEDIANT, SUBDOMINANT, DOMINANT, SUBMEDIANT, LEADING] = [1, 2, 3, 4, 5, 6, 7];

const entryOf = (menu, pick) => menu.find((c) => c.name === pick.name);
function labelOf({ name, inversion, seventh, suspension }, menu = undefined) {
  const named = (seventh && menu && entryOf(menu, { name }).seventhName) || `${name}${seventh ? "7" : ""}`;
  return `${named}${M.POSITION_LETTER[inversion]}${suspension ? `(${suspension})` : ""}`;
}
function notesOf(menu, pick) {
  const { notes, seventh } = entryOf(menu, pick);
  return M.invert(pick.seventh ? [...notes, seventh] : notes, pick.inversion);
}
// Where the learner figures a bass, a chord goes by its figures first.
const samePick = (a, b) => a.name === b.name && a.inversion === b.inversion && a.seventh === b.seventh && (a.suspension || "") === (b.suspension || "");
const optionOf = (spec, pick, i) => spec.figures && spec.figures[i].find((option) => samePick(option.pick, pick));
const figuresOver = ({ figuring }, n) => (n ? figuring.filter(({ low }) => sameName(low, n)) : []);
const specFor = (spec, { bass = undefined }) => (bass ? { ...spec, bass, isWritten: true, figures: bass.map((n) => figuresOver(spec, n)) } : spec);
const TRIAD = 3;
const TRIAD_POSITIONS = [0, 1, 2];
const positionsOf = (entry, seventh) => (seventh ? entry.sevenths || [] : entry.positions || TRIAD_POSITIONS);
const FIVE_THREE = "5 3";
const textOf = ({ figures }) => (figures.length ? figures.join(" ") : FIVE_THREE);
function chordOf(menu, pick) {
  if (!pick) return pick;
  const { degree, notes, chromatic = false } = entryOf(menu, pick);
  return { ...pick, seventh: pick.seventh || notes.length > TRIAD, degree, chromatic, label: labelOf({ ...pick, suspension: undefined }, menu), notes: notesOf(menu, pick), quality: M.triadQuality(notes.slice(0, TRIAD)) };
}

const sameChord = (a, b) => !!a && !!b && a.name === b.name;

// --- The bass ----------------------------------------------------------------

const { low: LOWEST, high: HIGHEST } = VL.PARTS[0];
const MIDDLE = M.spelled("A", 0, 2);
const octavesOf = (n) => [1, 2, 3, 4].map((octave) => M.spelled(n.letter, n.accidental, octave))
  .filter((m) => midi(m) >= midi(LOWEST) && midi(m) <= midi(HIGHEST));
const PARALLEL = 100;
const AUGMENTED = 50;
const WIDE_LEAP = 50;
const WIDEST = 9;

// Whether the melody and bass make a 5th or octave twice in a row.
const isConsecutive = (from, to) => M.consecutives(from, to).length > 0;
const isParallel = (from, to) => isConsecutive(from, to) && (midi(to[0]) - midi(from[0])) * (midi(to[1]) - midi(from[1])) > 0;
// A bass that moves by a 4th one way could move by a 5th the other, so 5ths and octaves need
// not be parallel there. By a 2nd or 3rd they can hardly be avoided.
const FOURTH_OR_FIFTH = [3, 4];
const goesEitherWay = (from, to) => FOURTH_OR_FIFTH.includes(lettersUp(from, to));

function placeBass({ menu, slots, bass }, picks) {
  if (bass) return bass;
  // The best line to each octave of the latest note, as { cost, notes }.
  let lines = [{ cost: 0, notes: [] }];
  picks.forEach((pick, i) => {
    const costOf = (before, n) => {
      const move = Math.abs(midi(n) - midi(before || MIDDLE));
      if (!before) return move;
      return move + (goesEitherWay(before, n) && isParallel([before, lastOf(slots[i - 1].notes)], [n, slots[i].notes[0]]) ? PARALLEL : 0)
        + (isAugmented(before, n) ? AUGMENTED : 0) + (move > WIDEST && move !== 12 ? WIDE_LEAP : 0);
    };
    const cheapest = (list) => list.reduce((a, b) => (b.cost < a.cost ? b : a));
    lines = pick ? octavesOf(notesOf(menu, pick)[0]).map((n) => cheapest(lines.map(({ cost, notes }) => ({ cost: cost + costOf(lastOf(notes), n), notes: [...notes, n] }))))
      : [cheapest(lines)].map(({ cost, notes }) => ({ cost, notes: [...notes, null] }));
  });
  return lines.reduce((a, b) => (b.cost < a.cost ? b : a)).notes;
}

// --- The melody over each chord -------------------------------------------------

const lengthOf = (notes) => notes.reduce((sum, n) => sum + RM.valueTicks(n.duration, n.dots || 0), 0);

// How a note outside the chord is explained: "plain" for one that passes or returns by step,
// a name for one that is heard as more than that, or null. `slot` is the notes of its slot,
// where it is the `k`th, and `isHeld` says whether the chord was already sounding.
function decorationOf(chord, slot, k, isHeld, before, after) {
  const n = slot[k];
  const into = before && steps(before, n);
  const out = after && steps(n, after);
  const isStep = (by) => Math.abs(by) === 1;
  if ((k || isHeld) && isStep(into) && isStep(out)) return "plain";
  if (k === 0) return isStep(out) && slot[1] && holds(chord, slot[1]) ? "leaning" : null;
  if (!isStep(into) || k < slot.length - 1) return null;
  if (out === 0) return "early";
  return Math.abs(out) === 2 && into * out < 0 ? "escaping" : null;
}

// Slots in one bar that keep the same chord, as lists of indexes.
function spansOf(slots, chords) {
  const spans = [];
  chords.forEach((chord, i) => {
    if (i && !slots[i].weight && sameChord(chords[i - 1], chord)) lastOf(spans).push(i);
    else spans.push([i]);
  });
  return spans;
}

// Whether the first of a slot's notes is the one its chord's figures hold over the bass.
const isHeldOver = (chord, n) => !!chord.suspension && sameName(n, chord.suspension.held);
const fallsTo = (from, to, wanted) => !!to && sameName(to, wanted) && steps(from, to) === -1;

// A suspension the figures show, against what the melody does over that bass note.
function suspensionFit(slots, chords) {
  return chords.flatMap((chord, i) => {
    if (!chord || !chord.suspension) return [];
    const [first, second] = slots[i].notes;
    const { to } = chord.suspension;
    if (isHeldOver(chord, first)) return fallsTo(first, second, to) ? [] : [{ rule: "unresolved", at: [i], chord }];
    // Over a root that is itself the resolution, as in 9-8, the octave above may sound.
    return sameName(first, to) && !sameName(to, chord.notes[0]) ? [{ rule: "resolution-sounded", at: [i], chord }] : [];
  });
}

function fitOf({ slots, figures }, chords) {
  const tune = slots.flatMap(({ notes }) => notes);
  const hasSuspensions = !!figures && figures.some((list) => list.some(({ held }) => held));
  const startOf = (i) => slots.slice(0, i).reduce((sum, { notes }) => sum + notes.length, 0);
  // The suspension that a bass note's figures leave out, whatever the chord: the melody repeats a note over
  // the new bass note, then falls a step into the chord.
  const leftOut = (i, n) => {
    const [before, to] = [tune[startOf(i) - 1], slots[i].notes[1]];
    return hasSuspensions && !!before && sameName(before, n) && midi(before) === midi(n) && steps(n, to) === -1 && { held: n, to };
  };
  // A chord from outside the key has no room for the key's own form of one of its notes.
  const clashes = (chord, n) => chord.chromatic && chord.notes.some((c) => c.letter === n.letter);
  const reasonFor = (i, k, place) => {
    const n = slots[i].notes[k];
    if (clashes(chords[i], n)) return {};
    const why = decorationOf(chords[i], slots[i].notes, k, place > 0, tune[startOf(i) + k - 1], tune[startOf(i) + k + 1]);
    const suspension = why === "leaning" && k === 0 && leftOut(i, n);
    return suspension ? { why: "unfigured", suspension } : { why };
  };
  return spansOf(slots, chords).filter(([i]) => chords[i]).flatMap((span) => {
    const outside = span.flatMap((i, place) => slots[i].notes.flatMap((n, k) => (holds(chords[i], n) || (k === 0 && isHeldOver(chords[i], n)) ? []
      : [{ i, n, ...reasonFor(i, k, place) }])));
    const faults = (list, ruleOf) => [...new Set(list.map(({ i }) => i))].map((i) => {
      const here = list.filter((o) => o.i === i);
      return { rule: ruleOf(here[0]), at: [i], notes: here.map(({ n }) => n), chord: chords[i], ...(here[0].suspension && { suspension: here[0].suspension }) };
    });
    const stray = outside.filter(({ why }) => !why);
    if (stray.length) return faults(stray, () => "outside");
    const unfigured = outside.filter(({ why }) => why === "unfigured");
    if (unfigured.length) return faults(unfigured, () => "unfigured");
    if (lengthOf(outside.map(({ n }) => n)) * 2 > lengthOf(span.flatMap((i) => slots[i].notes))) return faults(outside, () => "mostly-outside");
    return faults(outside.filter(({ why }) => why !== "plain"), ({ why }) => why);
  });
}

// --- How the chords are used ------------------------------------------------------

const isTriad = (chord) => !chord.seventh;
const isCadence = (a, b) => (b.degree === DOMINANT && a.degree !== DOMINANT)
  || (b.degree === TONIC && [DOMINANT, SUBDOMINANT].includes(a.degree)) || (b.degree === SUBMEDIANT && a.degree === DOMINANT);

function cadenceAt(chords, end, isLast) {
  const b = chords[end];
  // The cadence may arrive a chord early and stay.
  const from = sameChord(chords[end - 1], b) && end > 1 ? end - 2 : end - 1;
  const a = chords[from];
  if (!a || !b || !chords[end - 1]) return [];
  const at = [from, end];
  if (isLast && (b.degree !== TONIC || b.inversion !== ROOT)) return [{ rule: "no-close", at: [end], chord: b }];
  if (!isCadence(a, b) || (isTriad(b) && b.inversion === SECOND)) return [{ rule: isLast ? "no-final-cadence" : "no-cadence", at, chords: [a, b] }];
  return a.inversion || b.inversion ? [{ rule: "weak-cadence", at, chords: [a, b] }] : [];
}

const [HELD, UP, DOWN] = [0, 1, 6];
const LEAP = 2;
// How the bass moves, in letters up. Where the learner wrote its octaves, a 7th or a 9th is no step.
function moveOf(from, to, isWritten) {
  const up = lettersUp(from, to);
  return isWritten && up !== HELD && Math.abs(steps(from, to)) !== 1 ? LEAP : up;
}
// A 6/4 whose neighbours do not explain it: before V, passing or held in the bass, or the
// same chord moving to another position.
function straySixFour({ slots, isWritten }, chords, bass, i) {
  const chord = chords[i];
  if (!isTriad(chord) || chord.inversion !== SECOND) return [];
  const [before, after] = [chords[i - 1], chords[i + 1]];
  if (after && chord.degree === TONIC && after.degree === DOMINANT && after.inversion === ROOT) {
    return slots[i].weight > slots[i + 1].weight ? [] : [{ rule: "weak-six-four", at: [i, i + 1], chord }];
  }
  // The question cannot be settled until the chords on both sides are chosen.
  if ((i && !before) || (i < chords.length - 1 && !after)) return [];
  const stray = [{ rule: "six-four", at: [i], chord }];
  if (!before || !after) return stray;
  const moves = [moveOf(bass[i - 1], bass[i], isWritten), moveOf(bass[i], bass[i + 1], isWritten)];
  const isSame = [sameChord(before, chord), sameChord(after, chord)];
  const isSmooth = moves.every((move, side) => isSame[side] || [HELD, UP, DOWN].includes(move));
  return isSmooth && (isSame.includes(true) || moves[0] === moves[1]) ? [] : stray;
}

const [SEVENTH, OCTAVE] = [6, 7]; // in steps
const isNeapolitan = (chord) => chord.chromatic && chord.degree === SUPERTONIC;
// The dominant, a chord on the leading note, or the 6/4 that comes before the dominant at a cadence.
const leadsHome = (chord) => [DOMINANT, LEADING].includes(chord.degree) || (chord.degree === TONIC && chord.inversion === SECOND);

// A chord that wants the tonic, going to one that comes before it.
function goesBack(a, b) {
  if (a.degree === DOMINANT) return [SUPERTONIC, MEDIANT, SUBDOMINANT].includes(b.degree);
  return a.degree === LEADING && a.quality === "diminished" && [SUPERTONIC, SUBDOMINANT].includes(b.degree);
}

function between({ slots, isWritten }, chords, bass, i) {
  const [a, b] = [chords[i], chords[i + 1]];
  if (!a || !b) return [];
  const at = [i, i + 1];
  const found = [];
  const [from, to] = [lastOf(slots[i].notes), slots[i + 1].notes[0]];
  const [here, next] = [[bass[i], from], [bass[i + 1], to]];
  // A 4th or 5th may be allowed in contrary motion. Where the learner wrote the octaves, which way it goes is known.
  const isAllowed = goesEitherWay(bass[i], bass[i + 1]) && !(isWritten && isParallel(here, next));
  if (isConsecutive(here, next) && !sameName(bass[i], bass[i + 1])) found.push({ rule: isAllowed ? "contrary-parallels" : "parallels", at, isContrary: isWritten && !isParallel(here, next), interval: (midi(from) - midi(bass[i])) % 12 ? "5ths" : "octaves" });
  if (a.seventh && a.inversion === THIRD) {
    const [top] = a.notes;
    if (![HELD, DOWN].includes(moveOf(bass[i], bass[i + 1], isWritten))) found.push({ rule: sameChord(a, b) ? "bass-seventh-passed" : "bass-seventh", at, chord: a, note: top });
  }
  if (goesBack(a, b)) found.push({ rule: "backwards", at, chords: [a, b] });
  if (isNeapolitan(a) && !sameChord(a, b) && !leadsHome(b)) found.push({ rule: "neapolitan-on", at, chords: [a, b] });
  return found;
}

// What only a bass with its own octaves can do.
function lineOf({ slots, isWritten }, chords, bass, i) {
  if (!isWritten || !chords[i]) return [];
  const [n, next] = [bass[i], chords[i + 1] && bass[i + 1]];
  /** @type {object[]} */
  const found = slots[i].notes.some((above) => midi(above) < midi(n)) ? [{ rule: "bass-crosses", at: [i], note: n }] : [];
  if (!next) return found;
  const size = Math.abs(steps(n, next));
  if (isAugmented(n, next)) found.push({ rule: "bass-augmented", at: [i, i + 1], notes: [n, next] });
  else if (size === SEVENTH || size > OCTAVE) found.push({ rule: "bass-leap", at: [i, i + 1], notes: [n, next] });
  return found;
}

// A note the figures hold over the bass in a part other than the melody has to be in the chord before.
function unprepared(chords, slots, i) {
  const [chord, before] = [chords[i], chords[i - 1]];
  if (!chord.suspension || isHeldOver(chord, slots[i].notes[0]) || (i && !before)) return [];
  return before && holds(before, chord.suspension.held) ? [] : [{ rule: "unprepared", at: [i], chord, before }];
}

function useOf(spec, chords, bass) {
  const { slots, ends } = spec;
  return [
    ...ends.flatMap((end) => cadenceAt(chords, end, end === slots.length - 1)),
    ...chords.flatMap((chord, i) => {
      if (!chord) return [];
      /** @type {object[]} */
      const found = straySixFour(spec, chords, bass, i);
      const isRootDiminished = chord.quality === "diminished" && chord.inversion === ROOT;
      const isBareDiminished = isTriad(chord) && isRootDiminished;
      const leadingInBass = (chord.degree === LEADING && isRootDiminished) || (chord.degree === DOMINANT && chord.inversion === FIRST);
      if (leadingInBass && slots[i].notes.some((n) => sameName(n, chord.notes[0]))) found.push({ rule: "doubled-leading-note", at: [i], chord });
      else if (isBareDiminished) found.push({ rule: "bare-diminished", at: [i], chord });
      return found.concat(unprepared(chords, slots, i), between(spec, chords, bass, i), lineOf(spec, chords, bass, i));
    }),
  ];
}

// --- In words -------------------------------------------------------------------

const names = (list) => M.andList([...new Set(list.map((n) => M.spelledName(n)))]);
const spelt = (chord) => `${chord.figures ? `${chord.figures} (${chord.numeral}: ` : `${chord.label} (`}${chord.notes.map((n) => M.spelledName(n)).join("-")})`;
const FROM_HERE = { "-1": "the chord before", 0: "this chord", 1: "the next chord" };
function numbered({ at, here }) {
  if (here !== undefined) return M.andList(at.map((i) => FROM_HERE[i - here] || `chord ${i + 1}`));
  return `chord${at.length > 1 ? "s" : ""} ${M.andList(at.map((i) => String(i + 1)))}`;
}

// The stage a rule is told in, its level, the few words that label a marked slot, and what to say of it.
/** @type {Object<string, ["fit"|"use", "error"|"advice", string, (d: any) => string]>} */
const RULES = {
  outside: ["fit", "error", "does not fit the melody", (d) => `${numbered(d)}, ${spelt(d.chord)}, does not have the melody's ${names(d.notes)}, and nothing there explains it as decoration`],
  "mostly-outside": ["fit", "error", "does not fit the melody", (d) => `${numbered(d)}, ${spelt(d.chord)}, has too little of the melody above it: ${names(d.notes)} ${new Set(d.notes.map((n) => n.letter)).size > 1 ? "are" : "is"} not in the chord`],
  leaning: ["fit", "advice", "", (d) => `${numbered(d)}, ${d.chord.label}, makes the melody's ${names(d.notes)} a dissonance on the beat, which then moves by step into the chord. A chord with that note in it would be plainer`],
  early: ["fit", "advice", "", (d) => `${numbered(d)}, ${d.chord.label}, makes the melody's ${names(d.notes)} a note of anticipation. A chord with that note in it would be plainer`],
  escaping: ["fit", "advice", "", (d) => `${numbered(d)}, ${d.chord.label}, makes the melody's ${names(d.notes)} a changing note. A chord with that note in it would be plainer`],
  unfigured: ["fit", "error", "a suspension to figure", (d) => `${numbered(d)}: the melody holds ${M.spelledName(d.suspension.held)} over this bass note, then falls a step to ${M.spelledName(d.suspension.to)}. That is a suspension, and the figures have to show it`],
  unresolved: ["fit", "error", "the suspension does not resolve", (d) => `${numbered(d)}, figured ${d.chord.figures}: the melody has the held note, ${M.spelledName(d.chord.suspension.held)}, but does not fall a step to ${M.spelledName(d.chord.suspension.to)} over this bass note`],
  "resolution-sounded": ["fit", "error", "the melody has the note of resolution", (d) => `${numbered(d)}, figured ${d.chord.figures}: the melody already has ${M.spelledName(d.chord.suspension.to)}, the note that the held ${M.spelledName(d.chord.suspension.held)} falls to, so the two would sound together`],
  unprepared: ["use", "error", "the suspension is not prepared", (d) => `${numbered(d)}, figured ${d.chord.figures}: the held note, ${M.spelledName(d.chord.suspension.held)}, has to sound in the chord before, ${d.before ? `and ${d.before.label} does not have it` : "and there is none"}`],
  "neapolitan-on": ["use", "advice", "", (d) => `${numbered(d)}, ${d.chords[0].label} - ${d.chords[1].label}: the Neapolitan 6th usually goes on to the dominant, straight away or by way of Ic`],
  "no-close": ["use", "error", "should be the tonic in root position", (d) => `the melody ends on the key note, so it needs the tonic chord in root position under it, not ${d.chord.label}`],
  "no-final-cadence": ["use", "error", "no cadence", (d) => `the ending ${d.chords[0].label} - ${d.chords[1].label} does not close the melody. Approach the last chord from the dominant or subdominant`],
  "no-cadence": ["use", "error", "no cadence", (d) => `the phrase ends ${d.chords[0].label} - ${d.chords[1].label}, which is not a cadence`],
  "weak-cadence": ["use", "advice", "", (d) => `${numbered(d)}, ${d.chords[0].label} - ${d.chords[1].label}, make a cadence, but it is firmer with both chords in root position`],
  "six-four": ["use", "error", "a 6/4 out of place", (d) => `${numbered(d)}, ${d.chord.label}, is a 6/4 with nothing to explain it. Use one before V at a cadence, or where the bass passes by step or stays on one note`],
  "weak-six-four": ["use", "advice", "", (d) => `${numbered(d)}: the cadential 6/4 should fall on a stronger beat than the V it leads to`],
  "doubled-leading-note": ["use", "error", "doubles the leading note", (d) => `${numbered(d)}, ${d.chord.label}, puts the leading note in the bass while the melody has it too, and it should not be doubled`],
  "bare-diminished": ["use", "advice", "", (d) => `${numbered(d)}, ${d.chord.label}, is a diminished triad, which is nearly always used in first inversion`],
  parallels: ["use", "error", "parallels with the melody", (d) => `${numbered(d)} give ${d.isContrary ? "consecutive" : "parallel (consecutive)"} ${d.interval} between the bass and the melody${d.isContrary ? ", which moving in opposite directions does not hide" : ""}. Try another position of one of them, or another chord`],
  "contrary-parallels": ["use", "advice", "", (d) => `${numbered(d)} give consecutive ${d.interval} between the bass and the melody, though ${d.isContrary ? "in opposite directions" : "not in parallel if the two move in opposite directions"}. Another position would avoid them`],
  "bass-crosses": ["use", "error", "the bass is above the melody", (d) => `${numbered(d)}: the bass, ${M.spelledNoteName(d.note)}, goes above the melody. Write it an octave lower`],
  "bass-augmented": ["use", "advice", "", (d) => `${numbered(d)}: the bass moves by an augmented interval, ${d.notes.map((n) => M.spelledName(n)).join(" - ")}, which is awkward. Another position of one of them would avoid it`],
  "bass-leap": ["use", "advice", "", (d) => `${numbered(d)}: the bass leaps ${Math.abs(steps(d.notes[0], d.notes[1])) === SEVENTH ? "a 7th" : "more than an octave"}. It would be smoother with one of the notes in another octave`],
  "bass-seventh": ["use", "error", "the 7th in the bass should fall", (d) => `${numbered(d)}: ${d.chord.label} has its 7th, ${M.spelledName(d.note)}, in the bass, which should fall a step to the next chord's bass`],
  "bass-seventh-passed": ["use", "advice", "", (d) => `${numbered(d)}: ${d.chord.label} has its 7th, ${M.spelledName(d.note)}, in the bass, and leaves it without falling a step. Another part would have to take the 7th over`],
  backwards: ["use", "advice", "", (d) => `${numbered(d)}, ${d.chords[0].label} - ${d.chords[1].label}: ${d.chords[0].degree === DOMINANT ? "the dominant usually goes on to the tonic or submediant" : "the chord on the leading note usually goes on to the tonic"}, and sounds weaker moving back`],
};
const explain = (fault, here = undefined) => M.capitalise(RULES[fault.rule][3]({ ...fault, here }));

function diagnose(spec, picks) {
  const chords = picks.map((pick, i) => {
    const chord = chordOf(spec.menu, pick);
    const figured = pick && optionOf(spec, pick, i);
    return figured ? { ...chord, label: `${textOf(figured)} (${chord.label})`, figures: textOf(figured), numeral: chord.label, ...(figured.held && { suspension: figured }) } : chord;
  });
  return [...fitOf(spec, chords), ...suspensionFit(spec.slots, chords), ...useOf(spec, chords, placeBass(spec, picks))]
    .map((fault) => ({ ...fault, stage: RULES[fault.rule][0], level: RULES[fault.rule][1] }));
}

const MAX_NAMED = 2;

const counted = (n, thing, rest) => `${n} ${thing}${n === 1 ? " is" : "s are"} ${rest}.`;
// What a place without a chord still needs where the learner writes the bass: how it is marked, and told.
const TO_WRITE = { mark: "no bass note yet", rest: "still to write" };
const TO_FIGURE = { mark: "needs figures", rest: "still to figure" };
const NOT_OFFERED = { mark: "in none of the chords offered", rest: "in none of the chords offered here" };
function unwritten({ figures, bass }, empty) {
  const needs = empty.map((i) => (!bass[i] ? TO_WRITE : figures[i].length ? TO_FIGURE : NOT_OFFERED));
  const said = [TO_WRITE, TO_FIGURE, NOT_OFFERED].filter((need) => needs.includes(need))
    .map((need) => counted(needs.filter((n) => n === need).length, "bass note", need.rest));
  return verdict(false, [], { slots: Object.fromEntries(empty.map((i, k) => [i, needs[k].mark])) }, said.join(" "));
}

function check(asked, model) {
  const { picks } = model;
  const spec = specFor(asked, model);
  const empty = picks.flatMap((pick, i) => (pick ? [] : [i]));
  if (empty.length && spec.isWritten) return unwritten(spec, empty);
  if (empty.length) {
    return verdict(false, [], { slots: Object.fromEntries(empty.map((i) => [i, "no chord yet"])) },
      counted(empty.length, "chord", "still to choose"));
  }
  // The learner answers for the chords they chose, not for how the given ones go.
  const own = diagnose(spec, picks).filter(({ at }) => at.some((i) => !spec.given.includes(i)));
  const errors = own.filter(({ level }) => level === "error");
  const stage = ["fit", "use"].map((name) => errors.filter((fault) => fault.stage === name)).find((found) => found.length);
  if (!stage) return verdict(true, own, { slots: {} }, sentences(own, (fault) => explain(fault), MAX_NAMED));
  const slots = Object.fromEntries(stage.flatMap(({ rule, at }) => at.map((i) => [i, RULES[rule][2]])));
  return verdict(false, own, { slots }, sentences(stage, (fault) => explain(fault), MAX_NAMED) + moreOf(stage, MAX_NAMED));
}

const api = { check, diagnose, explain, figuresOver, specFor, labelOf, notesOf, optionOf, positionsOf, placeBass, textOf };

export default api;
