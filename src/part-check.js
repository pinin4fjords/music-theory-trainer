/* part-check.js - marks chords written in four parts, in words for the learner.
 *
 * check(spec, model) grades a part-editor.js answer. `model.chords` has each chord's
 * notes from the bass up, null where a part is empty. `spec` is { chords, given,
 * profile? }: the harmony of each chord (content/four-parts.js chordOf), how many chords
 * at the start the question wrote, and a voice-leading.js profile. Any setting that
 * breaks no rule is right. Returns { correct, marks, message, hint, hintMarks }, as
 * staff-check.js does: `marks.parts` is { "chord-part": reason } and `marks.links` the
 * [chord, part] pairs whose movement into the next chord is at fault. A right answer's
 * `message` is advice on its style, or "".
 *
 * Faults are given in stages, so that nobody has to mend a line whose notes will change:
 * empty parts, then the notes of each chord, then its layout, then the moves between chords.
 *
 * Default export: the module's API object.
 *   check(spec, model), explain(diagnostic)
 */
import M from "./music.js";
import VL from "./voice-leading.js";

const partName = (i) => VL.PARTS[i].name;
const partNames = (parts) => M.andList(parts.map(partName));
const nameOf = (n) => M.spelledName(n);

// What to say of each rule: the sentence, given the parts and chords at fault, and the
// few words that label a marked note.
const place = ({ at }) => `chord ${at[0] + 1}`;
const move = ({ at }) => `from chord ${at[0] + 1} to chord ${at[1] + 1}`;
const the = (d) => `the ${partNames(d.parts)}`;
/** @type {Object<string, [(d: any) => string, string]>} */
const WORDS = {
  "wrong-note": [(d) => `In ${place(d)}, the ${partNames(d.parts)}'s ${nameOf(d.note)} is not in the chord`, "not in this chord"],
  misspelt: [(d) => `In ${place(d)}, the ${partNames(d.parts)}'s ${nameOf(d.note)} sounds right, but the chord needs its other name`, "right sound, wrong name"],
  "missing-note": [(d) => `In ${place(d)}, one note of the chord is missing`, "a note of the chord is missing"],
  "no-fifth": [(d) => `${M.capitalise(place(d))} has no 5th. That is allowed, but it sounds fuller with one`, "no 5th"],
  "doubled-leading-note": [(d) => `In ${place(d)}, ${the(d)} both have the leading note, which should never be doubled`, "doubled leading note"],
  "doubled-seventh": [(d) => `In ${place(d)}, ${the(d)} both have the 7th, which should never be doubled`, "doubled 7th"],
  "doubled-third": [(d) => `In ${place(d)}, ${the(d)} double a major 3rd. Doubling the root is usually better`, "doubled 3rd"],
  "out-of-range": [(d) => `In ${place(d)}, ${the(d)} is outside its range, ${nameOf(VL.PARTS[d.parts[0]].low)}${VL.PARTS[d.parts[0]].low.octave} to ${nameOf(VL.PARTS[d.parts[0]].high)}${VL.PARTS[d.parts[0]].high.octave}`, "out of range"],
  crossing: [(d) => `In ${place(d)}, the ${partName(d.parts[1])} is below the ${partName(d.parts[0])}`, "the parts cross"],
  spacing: [(d) => `In ${place(d)}, ${the(d)} are more than an octave apart`, "more than an octave apart"],
  "parallel-fifths": [(d) => `${M.capitalise(move(d))}, ${the(d)} make parallel 5ths`, "parallel 5ths"],
  "parallel-octaves": [(d) => `${M.capitalise(move(d))}, ${the(d)} make parallel octaves`, "parallel octaves"],
  "unresolved-leading-note": [(d) => `${M.capitalise(move(d))}, ${the(d)} should take the leading note up a step`, "leading note should rise"],
  "unresolved-seventh": [(d) => `${M.capitalise(move(d))}, ${the(d)} should take the 7th down a step`, "7th should fall"],
  "unresolved-six-four": [(d) => `${M.capitalise(move(d))}, ${the(d)} should fall a step: the 6th goes to a 5th and the 4th to a 3rd`, "should fall a step"],
  "leading-note-falls": [(d) => `${M.capitalise(move(d))}, ${the(d)} lets the leading note fall. An inner part may, but rising is stronger`, "leading note falls"],
  "augmented-leap": [(d) => `${M.capitalise(move(d))}, ${the(d)} moves by an augmented interval`, "augmented interval"],
  "wide-leap": [(d) => `${M.capitalise(move(d))}, ${the(d)} leaps a long way. Smaller moves are easier to sing`, "wide leap"],
  exposed: [(d) => `${M.capitalise(move(d))}, ${the(d)} leap the same way into a 5th or octave, which makes it stand out`, "exposed 5th or octave"],
  overlap: [(d) => `${M.capitalise(move(d))}, ${the(d)} overlap: one moves past where the other has just been`, "parts overlap"],
};
const explain = (d) => WORDS[d.rule][0](d);

const MOVES = Object.keys(WORDS).slice(Object.keys(WORDS).indexOf("parallel-fifths"));
const STAGES = [VL.INVARIANT, null, MOVES];
const inStage = (rules) => (d) => (rules ? rules.includes(d.rule) : !STAGES.some((x) => x && x.includes(d.rule)));
const MAX_NAMED = 3;
const MAX_ADVICE = 2;

const key = (at, part) => `${at}-${part}`;

function marksOf(faults) {
  const marks = { parts: {}, links: [] };
  faults.forEach((d) => {
    const parts = d.parts.length ? d.parts : VL.PARTS.map((_, i) => i).slice(1);
    d.at.forEach((at) => parts.forEach((part) => { marks.parts[key(at, part)] = WORDS[d.rule][1]; }));
    if (d.at.length > 1) d.parts.forEach((part) => marks.links.push([d.at[0], part]));
  });
  return marks;
}

const verdict = (correct, marks, message) => ({ correct, marks, message, hint: correct ? "" : message, hintMarks: marks });
const sentences = (list, max) => {
  const more = list.length - max;
  return list.slice(0, max).map(explain).join(". ") + (list.length ? "." : "") + (more > 0 ? ` There ${more === 1 ? "is 1 more" : `are ${more} more`} to find.` : "");
};

function check(spec, model) {
  const written = model.chords;
  const empty = written.flatMap((notes, at) => notes.flatMap((n, part) => (n ? [] : [[at, part]])));
  if (empty.length) {
    const marks = { parts: Object.fromEntries(empty.map(([at, part]) => [key(at, part), "nothing written yet"])), links: [] };
    return verdict(false, marks, `${empty.length} note${empty.length === 1 ? " is" : "s are"} still to write.`);
  }
  const isGiven = (at, part) => part === 0 || at < spec.given;
  // The learner answers for what they wrote, not for how the given notes move.
  const own = VL.diagnose(written.map((notes, i) => ({ notes, chord: spec.chords[i] })), { profile: spec.profile })
    .filter((d) => (d.parts.length ? d.parts.some((part) => d.at.some((at) => !isGiven(at, part))) : d.at[0] >= spec.given));
  const errors = VL.errorsIn(own);
  const stage = STAGES.map((rules) => errors.filter(inStage(rules))).find((found) => found.length);
  if (stage) return verdict(false, marksOf(stage), sentences(stage, MAX_NAMED));
  return verdict(true, { parts: {}, links: [] }, sentences(own.slice(0, MAX_ADVICE), MAX_ADVICE));
}

const api = { check, explain };

export default api;
