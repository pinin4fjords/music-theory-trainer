/* harmony-check.js - marks the chords a learner chooses for a melody.
 *
 * check(spec, model) grades a chord-editor.js answer, and returns { correct, marks, message,
 * hint, hintMarks } as staff-check.js does, with the `faults` behind them. `model.picks`
 * has a pick for each slot, null where none is made:
 *   { name, inversion, seventh }   name is the triad's numeral, inversion 0 to 3
 * `spec` is { menu, slots, ends, given }:
 *   menu   the triads of the key, each { name, degree, notes, seventh?, sevenths? }: its notes from the
 *          root up, the 7th it may add, and the inversions it may take with it
 *   slots  what one chord goes with, in order: { notes, weight }. The notes are the melody's,
 *          each with its duration and dots, and a slot on a stronger beat weighs more
 *   ends   the last slot of each phrase; the melody ends with the last of all
 *   given  slots whose chord the question gave, by index
 *
 * Any chords that break no rule are right. A fault has a level, "error" or, for what is
 * allowed but weaker, "advice". They are told in stages: slots left empty, then chords the
 * melody does not fit, then how the chords are used.
 *
 * Default export: the module's API object.
 *   check(spec, model), diagnose(spec, picks), explain(fault)
 *   labelOf(pick)            "V7b"
 *   notesOf(menu, pick)      the chord's notes from the bass up
 *   placeBass(spec, picks)   a bass note for each slot, in the octave that moves best,
 *                            null where there is no chord
 */
import M from "./music.js";
import RM from "./rhythm-model.js";
import VL from "./voice-leading.js";

const midi = M.spelledToMidi;
const { steps } = VL;
const sameName = (a, b) => M.spelledName(a) === M.spelledName(b);
// How many letters up `b` is from `a`, whatever their octaves.
const lettersUp = (a, b) => (steps(a, b) % 7 + 7) % 7;
const lastOf = (list) => list[list.length - 1];
const POSITION = ["", "b", "c", "d"];
const [ROOT, FIRST, SECOND, THIRD] = [0, 1, 2, 3];
const [TONIC, SUPERTONIC, SUBDOMINANT, DOMINANT, SUBMEDIANT, LEADING] = [1, 2, 4, 5, 6, 7];

const labelOf = ({ name, inversion, seventh }) => `${name}${seventh ? "7" : ""}${POSITION[inversion]}`;
const entryOf = (menu, pick) => menu.find((c) => c.name === pick.name);
function notesOf(menu, pick) {
  const { notes, seventh } = entryOf(menu, pick);
  return M.invert(pick.seventh ? [...notes, seventh] : notes, pick.inversion);
}
const chordOf = (menu, pick) => pick && { ...pick, degree: entryOf(menu, pick).degree, label: labelOf(pick), notes: notesOf(menu, pick), quality: M.triadQuality(entryOf(menu, pick).notes) };
const holds = (chord, n) => chord.notes.some((c) => sameName(c, n));

// --- The bass ----------------------------------------------------------------

const { low: LOWEST, high: HIGHEST } = VL.PARTS[0];
const MIDDLE = M.spelled("A", 0, 2);
const octavesOf = (n) => [1, 2, 3, 4].map((octave) => M.spelled(n.letter, n.accidental, octave))
  .filter((m) => midi(m) >= midi(LOWEST) && midi(m) <= midi(HIGHEST));
const PARALLEL = 100;
const AUGMENTED = 50;

// Whether the melody and bass make a 5th or octave twice in a row.
const isConsecutive = (from, to) => M.consecutives(from, to).length > 0;
const isParallel = (from, to) => isConsecutive(from, to) && (midi(to[0]) - midi(from[0])) * (midi(to[1]) - midi(from[1])) > 0;
// A bass that moves by a 4th one way could move by a 5th the other, so 5ths and octaves need
// not be parallel there. By a 2nd or 3rd they can hardly be avoided.
const FOURTH_OR_FIFTH = [3, 4];
const goesEitherWay = (from, to) => FOURTH_OR_FIFTH.includes(lettersUp(from, to));

function placeBass({ menu, slots }, picks) {
  const placed = [];
  picks.forEach((pick, i) => {
    const before = placed[i - 1];
    const cost = (n) => {
      const move = Math.abs(midi(n) - midi(before || MIDDLE));
      if (!before) return move;
      const { quality } = M.interval(before, n);
      return move + (goesEitherWay(before, n) && isParallel([before, lastOf(slots[i - 1].notes)], [n, slots[i].notes[0]]) ? PARALLEL : 0)
        + (steps(before, n) && (!quality || quality.endsWith("augmented")) ? AUGMENTED : 0);
    };
    placed.push(pick ? octavesOf(notesOf(menu, pick)[0]).reduce((a, b) => (cost(b) < cost(a) ? b : a)) : null);
  });
  return placed;
}

// --- The melody over each chord -------------------------------------------------

const lengthOf = (notes) => notes.reduce((sum, n) => sum + RM.valueTicks(n.duration, n.dots || 0), 0);

// How a note outside the chord is explained: "plain" for one that passes or returns by step,
// a name for one that is heard as more than that, or null. `slot` is its slot's notes.
function decorationOf(chord, slot, k, before, after) {
  const n = slot[k];
  const into = before && steps(before, n);
  const out = after && steps(n, after);
  const isStep = (by) => Math.abs(by) === 1;
  if (k === 0) return isStep(out) && slot[1] && holds(chord, slot[1]) ? "leaning" : null;
  if (!isStep(into)) return null;
  if (isStep(out)) return "plain";
  if (k < slot.length - 1) return null;
  if (out === 0) return "early";
  return Math.abs(out) === 2 && into * out < 0 ? "escaping" : null;
}

function fitOf({ slots }, chords) {
  const tune = slots.flatMap(({ notes }) => notes);
  let start = 0;
  return slots.flatMap(({ notes }, i) => {
    const from = start;
    start += notes.length;
    const chord = chords[i];
    if (!chord) return [];
    const outside = notes.flatMap((n, k) => (holds(chord, n) ? [] : [{ n, why: decorationOf(chord, notes, k, tune[from + k - 1], tune[from + k + 1]) }]));
    const stray = outside.filter(({ why }) => !why).map(({ n }) => n);
    if (stray.length) return [{ rule: "outside", at: [i], notes: stray, chord }];
    if (lengthOf(outside.map(({ n }) => n)) * 2 > lengthOf(notes)) return [{ rule: "mostly-outside", at: [i], notes: outside.map(({ n }) => n), chord }];
    return outside.filter(({ why }) => why !== "plain").slice(0, 1).map(({ n, why }) => ({ rule: why, at: [i], notes: [n], chord }));
  });
}

// --- How the chords are used ------------------------------------------------------

const isTriad = (chord) => !chord.seventh;
const isCadence = (a, b) => (b.degree === DOMINANT && a.degree !== DOMINANT)
  || (b.degree === TONIC && [DOMINANT, SUBDOMINANT].includes(a.degree)) || (b.degree === SUBMEDIANT && a.degree === DOMINANT);

function cadenceAt(chords, end, isLast) {
  const [a, b] = [chords[end - 1], chords[end]];
  if (!a || !b) return [];
  const at = [end - 1, end];
  if (isLast && (b.degree !== TONIC || b.inversion !== ROOT)) return [{ rule: "no-close", at: [end], chord: b }];
  if (!isCadence(a, b)) return [{ rule: isLast ? "no-final-cadence" : "no-cadence", at, chords: [a, b] }];
  return a.inversion || b.inversion ? [{ rule: "weak-cadence", at, chords: [a, b] }] : [];
}

const [HELD, UP, DOWN] = [0, 1, 6];
const sameChord = (a, b) => !!a && !!b && a.name === b.name;
// A 6/4 whose neighbours do not explain it: before V, passing or held in the bass, or the
// same chord moving to another position.
function straySixFour(chords, bass, slots, i) {
  const chord = chords[i];
  if (!isTriad(chord) || chord.inversion !== SECOND) return [];
  const [before, after] = [chords[i - 1], chords[i + 1]];
  if (sameChord(before, chord) || sameChord(after, chord)) return [];
  if (after && chord.degree === TONIC && after.degree === DOMINANT && after.inversion === ROOT) {
    return slots[i].weight > slots[i + 1].weight ? [] : [{ rule: "weak-six-four", at: [i, i + 1], chord }];
  }
  // The question cannot be settled until the chords on both sides are chosen.
  if ((i && !before) || (i < chords.length - 1 && !after)) return [];
  const [into, out] = before && after ? [lettersUp(bass[i - 1], bass[i]), lettersUp(bass[i], bass[i + 1])] : [];
  return into === out && [HELD, UP, DOWN].includes(into) ? [] : [{ rule: "six-four", at: [i], chord }];
}

function between(chords, bass, slots, i) {
  const [a, b] = [chords[i], chords[i + 1]];
  if (!a || !b) return [];
  const at = [i, i + 1];
  const found = [];
  const [from, to] = [lastOf(slots[i].notes), slots[i + 1].notes[0]];
  if (isConsecutive([bass[i], from], [bass[i + 1], to])) found.push({ rule: goesEitherWay(bass[i], bass[i + 1]) ? "contrary-parallels" : "parallels", at, interval: (midi(from) - midi(bass[i])) % 12 ? "5ths" : "octaves" });
  const top = a.seventh && a.notes[(4 + THIRD - a.inversion) % 4];
  const falls = (n) => M.fromDiatonic(M.diatonic(n) - 1).letter;
  if (top && a.inversion === THIRD && ![top.letter, falls(top)].includes(b.notes[0].letter)) found.push({ rule: "bass-seventh", at, chord: a, note: top });
  if (a.degree === DOMINANT && [SUBDOMINANT, SUPERTONIC].includes(b.degree)) found.push({ rule: "backwards", at, chords: [a, b] });
  return found;
}

function useOf({ slots, ends }, chords, bass) {
  return [
    ...ends.flatMap((end) => cadenceAt(chords, end, end === slots.length - 1)),
    ...chords.flatMap((chord, i) => {
      if (!chord) return [];
      /** @type {object[]} */
      const found = straySixFour(chords, bass, slots, i);
      const isBareDiminished = isTriad(chord) && chord.quality === "diminished" && chord.inversion === ROOT;
      const leadingInBass = (chord.degree === LEADING && isBareDiminished) || (chord.degree === DOMINANT && chord.inversion === FIRST);
      if (leadingInBass && slots[i].notes.some((n) => sameName(n, chord.notes[0]))) found.push({ rule: "doubled-leading-note", at: [i], chord });
      else if (isBareDiminished) found.push({ rule: "bare-diminished", at: [i], chord });
      return found.concat(between(chords, bass, slots, i));
    }),
  ];
}

// --- In words -------------------------------------------------------------------

const names = (list) => M.andList([...new Set(list.map((n) => M.spelledName(n)))]);
const spelt = (chord) => `${chord.label} (${chord.notes.map((n) => M.spelledName(n)).join("-")})`;
const numbered = ([first, second]) => (second === undefined ? `Chord ${first + 1}` : `Chords ${first + 1} and ${second + 1}`);

// The stage a rule is told in, its level, the few words that label a marked slot, and what to say of it.
/** @type {Object<string, ["fit"|"use", "error"|"advice", string, (d: any) => string]>} */
const RULES = {
  outside: ["fit", "error", "does not fit the melody", (d) => `${numbered(d.at)}, ${spelt(d.chord)}, does not have the melody's ${names(d.notes)}, and nothing there explains it as decoration`],
  "mostly-outside": ["fit", "error", "does not fit the melody", (d) => `${numbered(d.at)}, ${spelt(d.chord)}, has too little of the melody above it: ${names(d.notes)} ${new Set(d.notes.map((n) => n.letter)).size > 1 ? "are" : "is"} not in the chord`],
  leaning: ["fit", "advice", "", (d) => `${numbered(d.at)}, ${d.chord.label}, makes the melody's ${names(d.notes)} a dissonance on the beat, which then moves by step into the chord. A chord with that note in it would be plainer`],
  early: ["fit", "advice", "", (d) => `${numbered(d.at)}, ${d.chord.label}, makes the melody's ${names(d.notes)} a note of anticipation. A chord with that note in it would be plainer`],
  escaping: ["fit", "advice", "", (d) => `${numbered(d.at)}, ${d.chord.label}, makes the melody's ${names(d.notes)} a changing note. A chord with that note in it would be plainer`],
  "no-close": ["use", "error", "should be the tonic in root position", (d) => `the melody ends on the key note, so it needs the tonic chord in root position under it, not ${d.chord.label}`],
  "no-final-cadence": ["use", "error", "no cadence", (d) => `${d.chords[0].label} - ${d.chords[1].label} does not close the melody. Approach the last chord from the dominant or subdominant`],
  "no-cadence": ["use", "error", "no cadence", (d) => `the phrase ends ${d.chords[0].label} - ${d.chords[1].label}, which is not a cadence`],
  "weak-cadence": ["use", "advice", "", (d) => `${numbered(d.at)}, ${d.chords[0].label} - ${d.chords[1].label}, make a cadence, but it is firmer with both chords in root position`],
  "six-four": ["use", "error", "a 6/4 out of place", (d) => `${numbered(d.at)}, ${d.chord.label}, is a 6/4 with nothing to explain it. Use one before V at a cadence, or where the bass passes by step or stays on one note`],
  "weak-six-four": ["use", "advice", "", (d) => `${numbered(d.at)}: the cadential 6/4 should fall on a stronger beat than the V it leads to`],
  "doubled-leading-note": ["use", "error", "doubles the leading note", (d) => `${numbered(d.at)}, ${d.chord.label}, puts the leading note in the bass while the melody has it too, and it should not be doubled`],
  "bare-diminished": ["use", "advice", "", (d) => `${numbered(d.at)}, ${d.chord.label}, is a diminished triad, which is nearly always used in first inversion`],
  parallels: ["use", "error", "parallels with the melody", (d) => `${numbered(d.at)} give parallel (consecutive) ${d.interval} between the bass and the melody. Try another position of one of them, or another chord`],
  "contrary-parallels": ["use", "advice", "", (d) => `${numbered(d.at)} give consecutive ${d.interval} between the bass and the melody, though not in parallel if the two move in opposite directions. Another position would avoid them`],
  "bass-seventh": ["use", "error", "the 7th in the bass should fall", (d) => `${numbered(d.at)}: ${d.chord.label} has its 7th, ${M.spelledName(d.note)}, in the bass, which should fall a step to the next chord's bass`],
  backwards: ["use", "advice", "", (d) => `${numbered(d.at)}, ${d.chords[0].label} - ${d.chords[1].label}: the dominant usually goes on to the tonic or submediant, and sounds weaker moving back`],
};
const explain = (fault) => M.capitalise(RULES[fault.rule][3](fault));

function diagnose(spec, picks) {
  const chords = picks.map((pick) => chordOf(spec.menu, pick));
  return [...fitOf(spec, chords), ...useOf(spec, chords, placeBass(spec, picks))]
    .map((fault) => ({ ...fault, stage: RULES[fault.rule][0], level: RULES[fault.rule][1] }));
}

const MAX_NAMED = 2;
const sentences = (list) => list.map((fault) => `${explain(fault)}.`).join(" ");
const moreOf = (count) => (count > 0 ? ` There ${count === 1 ? "is 1 more" : `are ${count} more`} to find.` : "");
const verdict = (correct, faults, marks, message) => ({ correct, faults, marks, message, hint: correct ? "" : message, hintMarks: marks });

function check(spec, model) {
  const { picks } = model;
  const empty = picks.flatMap((pick, i) => (pick ? [] : [i]));
  if (empty.length) {
    return verdict(false, [], { slots: Object.fromEntries(empty.map((i) => [i, "no chord yet"])) },
      `${empty.length} chord${empty.length === 1 ? " is" : "s are"} still to choose.`);
  }
  // The learner answers for the chords they chose, not for how the given ones go.
  const own = diagnose(spec, picks).filter(({ at }) => at.some((i) => !spec.given.includes(i)));
  const errors = own.filter(({ level }) => level === "error");
  const stage = ["fit", "use"].map((name) => errors.filter((fault) => fault.stage === name)).find((found) => found.length);
  if (!stage) return verdict(true, own, { slots: {} }, sentences(own.slice(0, MAX_NAMED)));
  const slots = Object.fromEntries(stage.flatMap(({ rule, at }) => at.map((i) => [i, RULES[rule][2]])));
  return verdict(false, own, { slots }, sentences(stage.slice(0, MAX_NAMED)) + moreOf(stage.length - MAX_NAMED));
}

const api = { check, diagnose, explain, labelOf, notesOf, placeBass };

export default api;
