// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* part-check.js - marks chords written in four parts, in words for the learner.
 *
 * check(spec, model) grades a part-editor.js answer. `model.chords` has each chord's
 * notes from the bass up, null where a part is empty, and `model.style` what they are written
 * for, "voices" if it is left out (voice-leading.js STYLES). `spec` is { chords, given,
 * barlines? }: the harmony of each chord (content/four-parts.js chordOf), how many chords at the
 * start the question wrote, and the chords that a bar line follows, for naming bars. Any setting that
 * breaks no rule is right. Returns { correct, marks, message, hint, hintMarks }, as
 * staff-check.js does, with the voice-leading.js `diagnostics` behind them: `marks.parts` is { "chord-part": reason } and `marks.links` the
 * [chord, part] pairs whose movement into the next chord is at fault. A right answer's
 * `message` is advice on its style, or "".
 *
 * Faults are given in stages, so that nobody has to mend a line whose notes will change:
 * empty parts, then the notes of each chord, then its layout, then the moves between chords.
 *
 * Default export: the module's API object.
 *   check(spec, model), explain(diagnostic)
 *   diagnose(spec, model)   everything wrong with what the learner wrote, at every stage
 */
import M from "./music.js";
import VL from "./voice-leading.js";
import partLayout from "./part-layout.js";
import stagedMarks from "./staged-marks.js";

const { verdict, sentences, moreOf } = stagedMarks;

const DEFAULT_STYLE = "voices";
const partName = ({ style = DEFAULT_STYLE }, i) => VL.STYLES[style].parts[i].name;
const the = (d) => `the ${M.andList(d.parts.map((i) => partName(d, i)))}`;
const all = ({ parts }) => (parts.length > 2 ? "all" : "both");

// What to say of each rule, after where it is broken, and the few words that label a
// marked note.
/** @type {Object<string, [(d: any) => string, string]>} */
const WORDS = {
  "wrong-note": [(d) => `${the(d)}'s ${M.spelledName(d.note)} is not in the chord`, "not in this chord"],
  misspelt: [(d) => `${the(d)}'s ${M.spelledName(d.note)} sounds right, but the chord needs its other name`, "right sound, wrong name"],
  "missing-note": [() => "one note of the chord is missing", "a note of the chord is missing"],
  "no-fifth": [() => "there is no 5th. That is allowed, but it sounds fuller with one", "no 5th"],
  "doubled-leading-note": [(d) => `${the(d)} ${all(d)} have the leading note, which should never be doubled`, "doubled leading note"],
  "doubled-seventh": [(d) => `${the(d)} ${all(d)} have the 7th, which should never be doubled`, "doubled 7th"],
  "doubled-third": [(d) => `${the(d)} ${all(d)} have the 3rd. Doubling the root is usually better`, "doubled 3rd"],
  "doubled-six-four": [(d) => `${the(d)} ${all(d)} have a note that should fall. In a cadential 6/4 it is better to double the bass`, "doubled note that should fall"],
  "out-of-range": [(d) => `${the(d)} is well outside its range, ${rangeOf(d)}`, "out of range"],
  "edge-of-range": [(d) => `${the(d)} goes a little past its usual range, ${rangeOf(d)}`, "past its usual range"],
  crossing: [(d) => `the ${partName(d, d.parts[1])} is below the ${partName(d, d.parts[0])}, so the parts cross`, "the parts cross"],
  spacing: [(d) => `${the(d)} are more than an octave apart`, "more than an octave apart"],
  "hand-span": [() => "the right hand's notes stretch over more than an octave", "more than an octave for one hand"],
  "parallel-fifths": [(d) => `${the(d)} make parallel (consecutive) 5ths`, "parallel 5ths"],
  "parallel-octaves": [(d) => `${the(d)} make parallel (consecutive) octaves`, "parallel octaves"],
  "unresolved-leading-note": [(d) => `${the(d)} should take the leading note up a step`, "leading note should rise"],
  "unresolved-seventh": [(d) => `${the(d)} should take the 7th down a step`, "7th should fall"],
  "unresolved-six-four": [(d) => `${the(d)} should fall a step: the 6th goes to a 5th and the 4th to a 3rd`, "should fall a step"],
  "leading-note-falls": [(d) => `${the(d)} lets the leading note fall. An inner part may, but rising is stronger`, "leading note falls"],
  "augmented-leap": [(d) => `${the(d)} moves by an augmented interval`, "augmented interval"],
  "wide-leap": [(d) => `${the(d)} leaps a long way. Smaller moves make a smoother line`, "wide leap"],
  exposed: [(d) => `${the(d)} move the same way into a 5th or octave, with a leap in the ${partName(d, 3)}. That makes it stand out`, "exposed 5th or octave"],
  overlap: [(d) => `${the(d)} overlap: one moves past where the other has just been`, "parts overlap"],
};
const rangeOf = ({ parts: [part] }) => `${M.spelledNoteName(VL.PARTS[part].low)} to ${M.spelledNoteName(VL.PARTS[part].high)}`;
const numbered = ({ bars }, at) => `chord ${at + 1}${bars ? ` (bar ${bars[at]})` : ""}`;
const where = (d) => (d.at.length > 1 ? `From ${numbered(d, d.at[0])} to ${numbered(d, d.at[1])}` : `In ${numbered(d, d.at[0])}`);
const explain = (d) => `${where(d)}, ${WORDS[d.rule][0](d)}`;

const STAGES = ["spelling", "chord", "move"];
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

function diagnose(spec, { chords: written, style = DEFAULT_STYLE }) {
  const { barlines } = spec;
  const bars = barlines && written.map((_, at) => partLayout.barOf(barlines, at));
  const isGiven = (at, part) => part === 0 || at < spec.given;
  // The learner answers for what they wrote, not for how the given notes move.
  return VL.diagnose(written.map((notes, i) => ({ notes, chord: spec.chords[i] })), { profile: VL.STYLES[style].profile })
    .map((d) => ({ ...d, style, ...(bars && { bars }) }))
    .filter((d) => (d.parts.length ? d.parts.some((part) => d.at.some((at) => !isGiven(at, part))) : d.at[0] >= spec.given));
}

function check(spec, model) {
  const written = model.chords;
  const empty = written.flatMap((notes, at) => notes.flatMap((n, part) => (n ? [] : [[at, part]])));
  if (empty.length) {
    const marks = { parts: Object.fromEntries(empty.map(([at, part]) => [key(at, part), "nothing written yet"])), links: [] };
    return verdict(false, [], marks, `${empty.length} note${empty.length === 1 ? " is" : "s are"} still to write.`);
  }
  const own = diagnose(spec, model);
  const errors = VL.errorsIn(own);
  const stage = STAGES.map((scope) => errors.filter((d) => VL.RULES[d.rule].scope === scope)).find((found) => found.length);
  if (stage) return verdict(false, own, marksOf(stage), sentences(stage, explain, MAX_NAMED) + moreOf(stage, MAX_NAMED));
  return verdict(true, own, { parts: {}, links: [] }, sentences(own, explain, MAX_ADVICE));
}

const api = { check, diagnose, explain };

export default api;
