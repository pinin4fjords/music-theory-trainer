// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* content/generators/rhythm-build.js - constructed rhythm drills.
 *
 * Each question hands the learner a staff editor with rhythm tools
 * (src/staff-editor.js) and grades the model it reads back with
 * src/rhythm-model.js: add the bar lines, beam the notes by the beat,
 * complete a bar, or mark the tuplets.
 *
 * Bars are composed beat by beat from patterns that each fill exactly one
 * beat (or one unit of an irregular bar), so the written beaming always
 * follows the beat and bar lines fall between patterns.
 */
import M from "../../music.js";
import RM from "../../rhythm-model.js";
import curriculum from "../../core/curriculum-manifest.js";
import buildTasks from "../build-tasks.js";
import gradeScope from "../grade-scope.js";
import helpers from "../helpers.js";

const { pick, pickByAnswer, drawUntil, indicesWhere, staffBlock } = helpers;
const { rhythmBuildQ, rhythmAudio, playModel } = buildTasks;
const { pickInScope } = gradeScope;
const { describeTicks } = RM;
const SCOPE = curriculum.WRITTEN_SCOPE;

// A pattern is a list of [duration, dots?, rest?]. BEAT_PATTERNS fill one
// beat; LONG_PATTERNS span several beats and say where they may start.
const BEAT_PATTERNS = {
  crotchet: [[["q"]], [["8"], ["8"]], [["16"], ["16"], ["16"], ["16"]], [["8"], ["16"], ["16"]], [["16"], ["16"], ["8"]], [["8", 1], ["16"]], [["q", 0, true]]],
  minim: [[["h"]], [["q"], ["q"]], [["q"], ["8"], ["8"]], [["8"], ["8"], ["q"]], [["h", 0, true]]],
  quaver: [[["8"]], [["16"], ["16"]], [["8", 0, true]]],
  "dotted crotchet": [[["q", 1]], [["q"], ["8"]], [["8"], ["8"], ["8"]], [["8", 1], ["16"], ["8"]], [["16"], ["16"], ["8"], ["8"]], [["8"], ["q"]], [["q", 1, true]]],
  "dotted quaver": [[["8", 1]], [["16"], ["16"], ["16"]], [["8"], ["16"]]],
  "dotted minim": [[["h", 1]], [["h"], ["q"]], [["q"], ["q"], ["q"]]],
};

// Beats of longer notes that also have quavers to group, for questions on beaming.
const GROUPED_PATTERNS = {
  minim: [...BEAT_PATTERNS.minim, [["8"], ["8"], ["8"], ["8"]]],
  "dotted minim": [[["h", 1]], [["q"], ["q"], ["8"], ["8"]], [["8"], ["8"], ["q"], ["q"]], [["h"], ["8"], ["8"]],
    [["8"], ["8"], ["8"], ["8"], ["q"]], [["8"], ["8"], ["8"], ["8"], ["8"], ["8"]], [["h", 1, true]]],
};

// Beats that hold the demisemiquavers and dotted semiquavers of Grade 3.
const SHORT_VALUES_FROM = 3;
const SHORT_PATTERNS = {
  crotchet: [[["8"], ["32"], ["32"], ["32"], ["32"]], [["16", 1], ["32"], ["8"]], [["8"], ["16", 1], ["32"]], [["16"], ["32"], ["32"], ["8"]]],
  quaver: [[["16", 1], ["32"]], [["16"], ["32"], ["32"]]],
  "dotted crotchet": [[["8"], ["8"], ["32"], ["32"], ["32"], ["32"]], [["16", 1], ["32"], ["8"], ["8"]], [["8"], ["16", 1], ["32"], ["8"]], [["8"], ["8"], ["16", 1], ["32"]]],
  "dotted quaver": [[["16"], ["16", 1], ["32"]], [["8"], ["32"], ["32"]]],
};

const LONG_PATTERNS = {
  crotchet: [
    { beats: 2, notes: [["h"]] }, { beats: 2, notes: [["q", 1], ["8"]] },
    { beats: 3, notes: [["h", 1]] }, { beats: 4, notes: [["w"]] },
  ],
  minim: [{ beats: 2, notes: [["w"]] }],
  quaver: [{ beats: 2, notes: [["q"]] }, { beats: 3, notes: [["q", 1]] }],
  "dotted crotchet": [{ beats: 2, notes: [["h", 1]] }],
};

const UNIT_NAME = { 1: "crotchet", 2: "minim", 0.5: "quaver", 1.5: "dotted crotchet", 0.75: "dotted quaver", 3: "dotted minim" };

function beatName(sig) {
  const m = RM.metre(sig);
  return UNIT_NAME[m.beat / RM.TICKS_PER_CROTCHET];
}

// "3 crotchet beats": a bar's beats, or `count` of them.
function beatWords(sig, count) {
  const m = RM.metre(sig);
  const n = count === undefined ? m.bar / m.beat : count;
  return `${n} ${beatName(sig)} beat${n === 1 ? "" : "s"}`;
}

const inQuaverGroups = (sig) => RM.metre(sig).quaverGroups;

// Strong beats where a long value may start: the first beat, and the middle
// of a four-beat bar.
function longStarts(beats, span) {
  const out = [0];
  if (beats === 4 && span <= 2) out.push(2);
  return out.filter((b) => b + span <= beats);
}

function pitchWalk(rng) {
  const scale = M.scale("C", "major").concat(M.scale("C", "major").map((n) => ({ ...n, octave: n.octave + 1 })));
  let at = rng.int(2, 7);
  return () => {
    at = Math.max(2, Math.min(9, at + pick(rng, [-2, -1, -1, 1, 1, 2, 0])));
    return { ...scale[at] };
  };
}

function toBeats(pattern, pitch) {
  return pattern.map(([duration, dots, rest]) => ({ note: pitch(), duration, dots: dots || 0, rest: !!rest }));
}

// One bar as a list of groups, each group a list of events that fill one
// beat, unit, or long value. Rests are kept off the first beat.
function composeBar(rng, sig, pitch, opts = {}) {
  const m = RM.metre(sig);
  const unit = beatName(sig);
  const allowRests = opts.rests !== false;
  const usable = (p, first) => (allowRests && !first) || !p.some((n) => n[2]);
  if (inQuaverGroups(sig)) {
    const units = pick(rng, RM.splits(m.num, [2, 3]));
    return units.map((size, k) => {
      const pool = size === 2 ? [[["8"], ["8"]], [["q"]]] : [[["8"], ["8"], ["8"]], [["q"], ["8"]], [["q", 1]]];
      return toBeats(pick(rng, opts.quaversOnly ? [pool[0]] : pool.filter((p) => usable(p, k === 0))), pitch);
    });
  }
  const beats = m.bar / m.beat;
  const groups = [];
  let b = 0;
  while (b < beats) {
    const longs = (LONG_PATTERNS[unit] || []).filter((p) => longStarts(beats, p.beats).includes(b) && !opts.noLong);
    if (longs.length && rng.bool(opts.longChance === undefined ? 0.3 : opts.longChance)) {
      const p = pick(rng, longs);
      groups.push(toBeats(p.notes, pitch));
      b += p.beats;
      continue;
    }
    const pool = (opts.patterns || BEAT_PATTERNS[unit]).filter((p) => usable(p, b === 0));
    groups.push(toBeats(pick(rng, pool), pitch));
    b += 1;
  }
  return groups;
}

const shortPatterns = (grade, sig) => (grade >= SHORT_VALUES_FROM && !inQuaverGroups(sig) && SHORT_PATTERNS[beatName(sig)]) || null;

// A composed bar, half the time with one beat of its grade's shortest values.
function composeGradeBar(rng, grade, sig, pitch, opts) {
  const groups = composeBar(rng, sig, pitch, opts);
  const pool = shortPatterns(grade, sig);
  const places = indicesWhere(groups, (group) => ticksOf([group]) === RM.metre(sig).beat);
  if (pool && places.length && rng.bool()) groups[pick(rng, places)] = toBeats(pick(rng, pool), pitch);
  return groups;
}

// Flattens bars of groups in `sig` into editor columns, with the bar lines and the
// beams that a correct copy shows: each group's runs of beamable notes, carried on
// into the next group where one beam covers several beats (`beamUnit`).
function flatten(bars, sig) {
  const { beat, beamUnit } = RM.metre(sig);
  const events = [];
  const barlines = [];
  const beams = [];
  bars.forEach((groups, bi) => {
    let run = [];
    let at = 0;
    const close = () => { if (run.length > 1) beams.push([run[0], run[run.length - 1]]); run = []; };
    groups.forEach((group) => {
      if (beamUnit === beat || at % beamUnit === 0) close();
      group.forEach((ev) => {
        if (RM.beamable(ev)) run.push(events.length); else close();
        events.push(ev);
      });
      at += ticksOf([group]);
    });
    close();
    if (bi < bars.length - 1) barlines.push(events.length - 1);
  });
  return { events, barlines, beams };
}

function editorFields(events) {
  return {
    columns: events.map((e) => [e.note]),
    rhythm: events.map((e) => ({ duration: e.duration, dots: e.dots, rest: e.rest })),
  };
}

function staffOf(sig, flat, extra) {
  return Object.assign({
    clef: "treble", timeSignature: sig, accidentals: "bar", endBar: "final",
    notes: flat.events.map((e) => Object.assign({}, e.note, { duration: e.duration, dots: e.dots, rest: e.rest })),
    barlines: flat.barlines, beams: flat.beams,
  }, extra || {});
}

// --- Add the bar lines ----------------------------------------------------

// The bar-line task on a composed melody; `spec` adds the question's words,
// its check and any bar lines already given.
function barlinesTask(sig, flat, spec) {
  return rhythmBuildQ(Object.assign({
    timeSignature: sig,
    ...editorFields(flat.events),
    editableCols: [],
    beams: flat.beams,
    tools: ["barline"],
    audio: rhythmAudio(flat),
    meta: { about: [`bars of ${sig}`] },
  }, spec, { explanation: spec.explanation + staffBlock(staffOf(sig, flat)) }));
}

function barlinesQuestion(rng, grade, sigs) {
  const sig = pick(rng, sigs || SCOPE[grade].timeSignatures);
  const pitch = pitchWalk(rng);
  const bars = Array.from({ length: 4 }, () => composeGradeBar(rng, grade, sig, pitch));
  return barlinesTask(sig, flatten(bars, sig), {
    prompt: `Add the <b>bar lines</b> to this melody in <b>${sig}</b>. Select a note and add a bar line after it.`,
    a11yText: `Add the bar lines to this melody in ${sig}. Select a note and add a bar line after it.`,
    check: { check: "barlines" },
    answerText: `a bar line after every ${beatWords(sig)}`,
    explanation: `<b>${sig}</b> has ${beatWords(sig)} in a bar, so a bar line follows each group of notes that adds up to that.`,
  });
}

// --- Beam the notes -------------------------------------------------------

// Engravers differ on whether quavers that set off from the middle of a beat of 3/4, 5/4 or
// 7/4 run on under one beam, and no source checked settles which beats plain quavers may be
// joined over in 5/4 and 7/4 (FACT-CHECK.md), so such a bar is not asked about.
const UNSETTLED_QUAVERS = ["5/4", "7/4"];
function beamingDisputed(sig, { events }) {
  const isUnsettled = UNSETTLED_QUAVERS.includes(sig);
  if (sig !== "3/4" && !isUnsettled) return false;
  const { beat } = RM.metre(sig);
  const spans = RM.spans({ events });
  const plain = (e) => e && e.duration === "8" && !e.dots && !e.rest;
  const startsPair = (i) => plain(events[i]) && plain(events[i + 1]);
  const onBeat = (i) => spans[i][0] % beat === 0;
  return events.some((_, i) => startsPair(i) && (onBeat(i) ? isUnsettled && startsPair(i + 2) : !RM.beamable(events[i - 1])));
}

const IN_TWOS = "The quavers of one beat may also be beamed in twos.";
const ALSO_BEAMED = {
  "2/4": "In 2/4, a whole bar of plain quavers may also share one beam.",
  "3/4": "In 3/4, plain quavers that fill two or three whole beats may also share one beam.",
  "4/4": "In 4/4, plain quavers that fill the first or second half of the bar may also share one beam, but a beam never crosses the middle of the bar.",
  "4/8": "In 4/8, a whole bar of plain quavers may also share one beam.",
  "5/4": "", "7/4": "",
  "2/2": IN_TWOS, "3/2": IN_TWOS, "4/2": IN_TWOS, "6/4": IN_TWOS, "9/4": IN_TWOS,
};

// What the beams of a regular metre show.
function beamRule(sig) {
  if (sig === "3/8") return "In 3/8 the bar is so short that its quavers and semiquavers usually share one beam.";
  if (sig === "4/8") return "In 4/8 a beam usually joins the notes of two quaver beats, so the beams show the two halves of the bar. " + ALSO_BEAMED[sig];
  return `Notes that share a ${beatName(sig)} beat are beamed together, and the beams let you see where each beat starts. ${ALSO_BEAMED[sig] ?? "A beam never joins two beats."}`.trim();
}

// Why the notes of `flat` are beamed as they are, on a staff, and any wider beams
// that are just as right.
function beamingWhy(sig, flat) {
  const shown = staffBlock(staffOf(sig, flat));
  if (inQuaverGroups(sig)) {
    return `In ${sig} the bar falls into unequal groups of 2 and 3 quavers, and the beams show which: notes in the same group are beamed together, and a beam never joins two groups. `
      + `Where the notes could be grouped in another order of 2s and 3s, that is right too.${shown}`;
  }
  const beams = RM.widestBeams({ timeSignature: sig, events: flat.events });
  const wider = beams.length < flat.beams.length ? `This is right too:${staffBlock(staffOf(sig, flat, { beams }))}` : "";
  return `${beamRule(sig)}${shown}${wider}`;
}

// The most notes that a line stays easy to select from with.
const MOST_BEAMED = 24;

function beamingQuestion(rng, grade, sigs) {
  const sig = pick(rng, sigs);
  const pitch = pitchWalk(rng);
  const length = beatsIn(sig) > 4 ? 1 : 2;
  const flat = drawUntil(() => flatten(Array.from({ length }, () => composeGradeBar(rng, grade, sig, pitch, { longChance: 0.1, quaversOnly: rng.bool(0.3), patterns: GROUPED_PATTERNS[beatName(sig)] })), sig),
    (drawn) => drawn.beams.length && drawn.events.length <= MOST_BEAMED && !beamingDisputed(sig, drawn));
  const unit = RM.beamedPart(sig) || (inQuaverGroups(sig) ? "group of 2 or 3 quavers" : beatName(sig) + " beat");
  const inGroups = inQuaverGroups(sig) ? ", in groups of 2 and 3 quavers" : "";
  return rhythmBuildQ({
    prompt: `Beam these notes correctly for <b>${sig}</b>${inGroups}. Select a note to beam it to the next one, or to split them.`,
    a11yText: `Beam these notes correctly for ${sig}${inGroups}. Select a note to beam it to the next one, or to split them.`,
    timeSignature: sig,
    ...editorFields(flat.events),
    editableCols: [],
    barlines: flat.barlines,
    beams: [],
    tools: ["beam"],
    check: { check: "beams" },
    answerText: `notes beamed by the ${unit}`,
    explanation: beamingWhy(sig, flat),
    audio: rhythmAudio(flat),
    meta: { about: [`beaming in ${sig}`] },
  });
}

const BEAMED_METRES = ["2/4", "3/4", "4/4", "2/2", "3/2", "4/2", "3/8", "4/8", "6/4", "9/4", "6/8", "9/8", "12/8", "6/16", "9/16", "12/16", "5/4", "7/4", "5/8", "7/8"];
// A grade's metres, weighted toward those it adds.
function gradeBeamingQuestion(rng, grade) {
  const sig = pickInScope(rng, grade, "timeSignatures", (s) => BEAMED_METRES.includes(s));
  return beamingQuestion(rng, grade, [sig]);
}

// --- Complete the bar -----------------------------------------------------

const COMPLETE_DURATIONS = ["w", "h", "q", "8", "16"];
const START_DURATIONS = COMPLETE_DURATIONS.filter((d) => d !== "w");

const ticksOf = (groups) => RM.totalTicks({ events: groups.flat() });

// The task of finishing the last bar of `bars` after its first `keep`
// groups: the written notes and one note of the wrong value to start from.
// `spec` adds the question's words and its check, and `rest` starts it from a rest. Any filling that adds up
// and shows the beats is right, so playback sounds the learner's bar rather than passing one
// composed filling off as the answer.
function completeTask(rng, sig, bars, keep, pitch, spec, { rest = false } = {}) {
  const last = bars[bars.length - 1];
  const shown = flatten(bars.slice(0, -1).concat([last.slice(0, keep)]), sig);
  const gapTicks = ticksOf(last.slice(keep));
  const wrong = START_DURATIONS.filter((d) => RM.valueTicks(d, 0) !== gapTicks);
  const start = shown.events.concat([{ note: pitch(), duration: pick(rng, wrong), dots: 0, rest }]);
  const full = flatten(bars, sig);
  return rhythmBuildQ(Object.assign({
    timeSignature: sig,
    ...editorFields(start),
    editableCols: [start.length - 1],
    beams: shown.beams,
    barlines: full.barlines,
    tools: ["duration", "dot", "rest", "insert"],
    durations: COMPLETE_DURATIONS,
    playAttempt: playModel,
  }, spec, { explanation: spec.explanation + staffBlock(staffOf(sig, full)) }));
}

// Every length in whole beats that can be missing from the end of a Grade 1 bar.
const BAR_GAPS = SCOPE[1].timeSignatures.flatMap((sig) => {
  const { bar, beat } = RM.metre(sig);
  return Array.from({ length: bar / beat - 1 }, (_, i) => ({ sig, gapTicks: (i + 1) * beat }));
});

function completeBarQuestion(rng) {
  const { sig, gapTicks } = pickByAnswer(rng, BAR_GAPS, (g) => g.gapTicks);
  const pitch = pitchWalk(rng);
  const m = RM.metre(sig);
  const { groups, keep } = drawUntil(() => {
    const bar = composeBar(rng, sig, pitch, { rests: false });
    return { groups: bar, keep: bar.findIndex((_, i) => ticksOf(bar.slice(i)) === gapTicks) };
  }, (drawn) => drawn.keep >= 0);
  const missing = groups.slice(keep).flat();
  const beats = (t) => t / RM.TICKS_PER_CROTCHET;
  return completeTask(rng, sig, [groups], keep, pitch, {
    prompt: `Complete this bar of <b>${sig}</b> by adding notes or rests after the written ones. Change the value of the last note, and add more notes if you need them.`,
    a11yText: `Complete this bar of ${sig} by adding notes or rests after the written ones. Change the value of the last note, and add more if needed.`,
    check: { check: "bar-total" },
    answerText: `${beats(gapTicks)} crotchet beat${beats(gapTicks) === 1 ? "" : "s"} more, for example ${missing.map(RM.valueName).join(", ")}`,
    explanation: `<b>${sig}</b> holds ${beats(m.bar)} crotchet beats. The written notes fill ${beats(m.bar - gapTicks)}, so ${beats(gapTicks)} more ${beats(gapTicks) === 1 ? "is" : "are"} needed. One way:`,
  });
}

const sounded = (unit) => BEAT_PATTERNS[unit].filter((p) => !p.some((n) => n[2]));
/** Notes that fill one beat of `sig`. */
const soundedBeat = (rng, sig, pitch) => toBeats(pick(rng, sounded(beatName(sig))), pitch);

/** The same, half the time in the shortest values a grade has. */
function gradeBeat(rng, grade, sig, pitch) {
  const pool = shortPatterns(grade, sig);
  return pool && rng.bool() ? toBeats(pick(rng, pool), pitch) : soundedBeat(rng, sig, pitch);
}

/** Notes of one part of a beat each, from tick `from` to `to` of a bar. */
function partNotes(sig, from, to, pitch) {
  const part = RM.partOfBeat(RM.metre(sig));
  return Array.from({ length: (to - from) / part }, () => ({ note: pitch(), ...valueOf(part), rest: false }));
}

// "a quaver rest, then two crotchet rests"
function listRests(rests) {
  const runs = [];
  rests.map((r) => RM.valueName(r)).forEach((name) => {
    if (runs.length && runs[runs.length - 1].name === name) runs[runs.length - 1].count++; else runs.push({ name, count: 1 });
  });
  return runs.map(({ name, count }) => (count === 1 ? `a ${name}` : `${["", "", "two", "three"][count] || count} ${name}s`)).join(", then ");
}

// A bar whose notes stop partway, to finish with rests alone, in a metre the grade adds.
function completeRestsQuestion(rng, grade) {
  const sig = pick(rng, SCOPE[grade].added.timeSignatures);
  const m = RM.metre(sig);
  const part = RM.partOfBeat(m);
  const from = part * rng.int(1, m.bar / part - 1);
  const pitch = pitchWalk(rng);
  const onBeat = from - (from % m.beat);
  const notes = Array.from({ length: onBeat / m.beat }, () => gradeBeat(rng, grade, sig, pitch));
  if (from > onBeat) notes.push(partNotes(sig, onBeat, from, pitch));
  const answer = RM.clearRests(sig, from).map((value) => ({ ...value, rest: true }));
  const bar = [...notes, ...answer.map((r) => [{ note: pitch(), ...r }])];
  const ask = (metre) => `The music in this bar of ${metre} stops before the end. Fill the rest of the bar with rests that show where each beat starts. Change the value of the last rest, and add more rests if you need them.`;
  return completeTask(rng, sig, [bar], notes.length, pitch, {
    prompt: ask(`<b>${sig}</b>`),
    a11yText: ask(sig),
    tools: ["duration", "dot", "insert"],
    check: { check: "bar-total", whole: true },
    answerText: listRests(answer),
    explanation: `A bar of <b>${sig}</b> has ${beatWords(sig)}. `
      + (from > onBeat ? "Finish the beat the notes stop in first. Then give " : "Give ")
      + `each silent beat ${m.compound ? "one dotted rest, or a rest for two thirds of the beat and then one for the last third" : "one rest"}.${!m.compound && m.bar / m.beat === 4 && from <= m.bar / 2 ? " One rest may cover beats 3 and 4, as they make half the bar." : ""} Here that is ${listRests(answer)}.`,
  }, { rest: true });
}

// --- Upbeats ---------------------------------------------------------------

// The single value lasting `ticks`.
function valueOf(ticks) {
  const value = RM.valueOfTicks(ticks);
  if (!value) throw new Error("No single value lasts " + ticks + " ticks");
  return value;
}

// The notes before the first strong beat: the closing beats of a bar, or in
// compound time a single quaver leading into the first beat.
function composeUpbeat(rng, sig, pitch) {
  const m = RM.metre(sig);
  if (m.compound && rng.bool()) return [toBeats([["8"]], pitch)];
  const count = rng.int(1, m.bar / m.beat - 1);
  return Array.from({ length: count }, () => soundedBeat(rng, sig, pitch));
}

// The closing bar: what the upbeat leaves of a bar, so that the two make one
// whole bar. It ends on a held note.
function composeEnding(rng, sig, pitch, upbeat) {
  const m = RM.metre(sig);
  const unit = beatName(sig);
  const left = m.bar - upbeat;
  const beats = Math.floor(left / m.beat);
  const part = left - beats * m.beat;
  const groups = Array.from({ length: beats - 1 }, () => soundedBeat(rng, sig, pitch));
  if (!part) return groups.concat([toBeats(BEAT_PATTERNS[unit][0], pitch)]);
  const held = valueOf(part);
  return groups.concat([soundedBeat(rng, sig, pitch), toBeats([[held.duration, held.dots]], pitch)]);
}

// An upbeat, `fullBars` complete bars and the closing bar, in a metre of
// Grade 3, weighted toward the compound metres it adds.
function upbeatMelody(rng, fullBars) {
  const sig = pickInScope(rng, 3, "timeSignatures");
  const pitch = pitchWalk(rng);
  const upbeat = composeUpbeat(rng, sig, pitch);
  const ticks = ticksOf(upbeat);
  const middle = Array.from({ length: fullBars }, () => composeGradeBar(rng, 3, sig, pitch));
  return { sig, pitch, ticks, bars: [upbeat, ...middle, composeEnding(rng, sig, pitch, ticks)] };
}

function upbeatWords(sig, ticks) {
  const beats = ticks / RM.metre(sig).beat;
  return Number.isInteger(beats) ? beatWords(sig, beats) : describeTicks(ticks);
}

const UPBEAT_WHY = "Bar lines mark the strong beats, not where the music happens to start, so notes before the first strong beat stand on their own as an incomplete bar.";

function upbeatBarlinesQuestion(rng) {
  const { sig, ticks, bars } = upbeatMelody(rng, 3);
  const flat = flatten(bars, sig);
  return barlinesTask(sig, flat, {
    prompt: `This melody in <b>${sig}</b> begins with an <b>upbeat</b>, and its first bar line is given. Add the other <b>bar lines</b>. Select a note and add a bar line after it.`,
    a11yText: `This melody in ${sig} begins with an upbeat, and its first bar line is given. Add the other bar lines. Select a note and add a bar line after it.`,
    barlines: [flat.barlines[0]],
    check: { check: "barlines", upbeat: ticks },
    answerText: `a bar line after every ${beatWords(sig)}, counted from the first bar line`,
    explanation: `${UPBEAT_WHY} Here the upbeat lasts ${upbeatWords(sig, ticks)}. From the first bar line on, each bar of <b>${sig}</b> holds ${beatWords(sig)}. The last bar is left short by the length of the upbeat, so the two together make one whole bar.`,
  });
}

// The closing bar of an upbeat melody to finish: as long as a bar less the
// upbeat. Some or none of its notes are written.
function upbeatCompleteQuestion(rng) {
  const { sig, ticks, bars, pitch } = upbeatMelody(rng, 1);
  const ending = bars[bars.length - 1];
  const keep = rng.int(0, ending.length - 1);
  const gapTicks = ticksOf(ending.slice(keep));
  const closing = RM.metre(sig).bar - ticks;
  return completeTask(rng, sig, bars, keep, pitch, {
    prompt: `This melody in <b>${sig}</b> begins with an <b>upbeat</b>. Complete the <b>last bar</b> by adding notes or rests after the written ones. Change the value of the last note, and add more notes if you need them.`,
    a11yText: `This melody in ${sig} begins with an upbeat. Complete the last bar by adding notes or rests after the written ones. Change the value of the last note, and add more if needed.`,
    check: { check: "bar-total", upbeat: ticks },
    answerText: `${describeTicks(gapTicks)} more, for example ${ending.slice(keep).flat().map(RM.valueName).join(", ")}`,
    explanation: `${UPBEAT_WHY} The upbeat lasts ${upbeatWords(sig, ticks)}, so the last bar holds the rest of a bar of <b>${sig}</b>, ${describeTicks(closing)}, and the two make one whole bar between them. `
      + (keep ? `The written notes fill ${describeTicks(closing - gapTicks)} of it, leaving ${describeTicks(gapTicks)}. ` : "")
      + "One way:",
  });
}

// --- Whole-bar rests --------------------------------------------------------

// A whole-bar rest sounds for its bar, not for a semibreve.
function barSounding(flat, sig) {
  const bar = valueOf(RM.metre(sig).bar);
  return { events: flat.events.map((e) => (e.wholeBar ? Object.assign({}, e, bar) : e)) };
}

// A few bars with one silent bar, which holds a semibreve rest. Never the
// first bar, so the melody has started before the silence.
function wholeBarRestMelody(rng, sig, barCount) {
  const pitch = pitchWalk(rng);
  const silent = rng.int(1, barCount - 1);
  const bars = Array.from({ length: barCount }, (_, i) => (i === silent
    ? [[{ note: pitch(), duration: "w", dots: 0, rest: true, wholeBar: true }]]
    : composeBar(rng, sig, pitch, { rests: false })));
  const flat = flatten(bars, sig);
  return { flat, silent, col: flat.events.findIndex((e) => e.wholeBar), audio: rhythmAudio(barSounding(flat, sig)) };
}

const WHOLE_BAR_REST_WHY = "One sign that always means a whole bar's silence is quicker to read than rests that add up to the bar, so a silent bar takes a semibreve rest in nearly every time signature, even where the bar is shorter than a semibreve.";

function wholeBarRestBuildQuestion(rng) {
  const sig = pick(rng, SCOPE[1].timeSignatures);
  const { flat, silent, col, audio } = wholeBarRestMelody(rng, sig, 3);
  const start = flat.events.map((e, i) => (i === col ? Object.assign({}, e, { duration: pick(rng, ["h", "q"]) }) : e));
  const beats = RM.metre(sig).bar / RM.TICKS_PER_CROTCHET;
  return rhythmBuildQ({
    prompt: `Bar ${silent + 1} of this melody in <b>${sig}</b> is silent. Give the selected rest the value that shows a whole bar of silence.`,
    a11yText: `Bar ${silent + 1} of this melody in ${sig} is silent. Give the selected rest the value that shows a whole bar of silence.`,
    timeSignature: sig,
    ...editorFields(start),
    editableCols: [col],
    beams: flat.beams,
    barlines: flat.barlines,
    tools: ["duration", "dot"],
    durations: ["w", "h", "q", "8"],
    check: { check: "whole-bar-rest", col },
    answerText: "a semibreve rest",
    explanation: `${WHOLE_BAR_REST_WHY} Here it lasts the ${beats} crotchet beats of a bar of ${sig}.`
      + staffBlock(staffOf(sig, flat)),
    audio,
    meta: { about: ["whole-bar rest"] },
  });
}

// --- Fill a gap with one note --------------------------------------------

// Groups that each span whole beats of `unit`; `gaps` lists which events may
// be the one left wrong.
const GAP_FEATURES = {
  3: [
    { unit: "q", notes: [["8"], ["16", 1], ["32"]], gaps: [0, 1, 2] },
    { unit: "q", notes: [["16", 1], ["32"], ["8"]], gaps: [0, 1, 2] },
    { unit: "q", notes: [["32"], ["32"], ["16"], ["8"]], gaps: [0, 1, 2, 3] },
    { unit: "q", notes: [["8", 1], ["32"], ["32"]], gaps: [0, 1, 2] },
    { unit: "q", notes: [["16"], ["32"], ["32"], ["8"]], gaps: [0, 1, 2, 3] },
    { unit: "q", notes: [["8", 1], ["32", 0, true], ["32"]], gaps: [1] },
    { unit: "q", notes: [["16", 1], ["32", 0, true], ["8"]], gaps: [1] },
    { unit: "q", notes: [["8"], ["16", 1, true], ["32"]], gaps: [1] },
    { unit: "q", notes: [["16", 1, true], ["32"], ["8"]], gaps: [0] },
    { unit: "q.", notes: [["16", 1], ["32"], ["8"], ["8"]], gaps: [0, 1] },
    { unit: "q.", notes: [["8"], ["16", 1], ["32"], ["8"]], gaps: [1, 2] },
    { unit: "q.", notes: [["8"], ["8", 1], ["32"], ["32"]], gaps: [1, 2, 3] },
    { unit: "q.", notes: [["16"], ["32"], ["32"], ["8"], ["8"]], gaps: [1, 2] },
    { unit: "q.", notes: [["8", 1], ["32", 0, true], ["32"], ["8"]], gaps: [1] },
    { unit: "q.", notes: [["16", 1, true], ["32"], ["8"], ["8"]], gaps: [0] },
  ],
  4: [
    { unit: "q", notes: [["8", 2], ["32"]], gaps: [0] },
    { unit: "q", notes: [["q", 2], ["16"]], gaps: [0] },
    { unit: "q", notes: [["h", 2], ["8"]], gaps: [0] },
    { unit: "h", notes: [["q", 2], ["16"]], gaps: [0] },
    { unit: "h", notes: [["h", 2], ["8"]], gaps: [0] },
    { unit: "h", notes: [["w", 2], ["q"]], gaps: [0] },
    { unit: "h", notes: [["breve"]], gaps: [0] },
    { unit: "q", notes: [["8", 2, true], ["32"]], gaps: [0] },
    { unit: "h", notes: [["q", 2, true], ["16"]], gaps: [0] },
    { unit: "h", notes: [["8", 2, true], ["32"], ["q"]], gaps: [0] },
    { unit: "q", notes: [["8", 1, true], ["16"]], gaps: [0] },
    { unit: "h", notes: [["q", 1, true], ["8"]], gaps: [0] },
  ],
};
const GAP_SIGS = { q: ["2/4", "3/4", "4/4"], h: ["2/2", "3/2", "4/2"], "q.": ["6/8", "9/8", "12/8"] };
const GAP_DURATIONS = { 3: ["w", "h", "q", "8", "16", "32"] };
GAP_DURATIONS[4] = ["breve", ...GAP_DURATIONS[3]];

const spanBeats = (f) => f.notes.reduce((t, [d, dots]) => t + RM.valueTicks(d, dots || 0), 0) / RM.valueTicks(f.unit[0], f.unit.length - 1);
const beatsIn = (sig) => { const m = RM.metre(sig); return m.bar / m.beat; };

const VALUE_FACT = {
  demisemiquaver: "A demisemiquaver is half a semiquaver: eight of them make a crotchet.",
  "demisemiquaver rest": "A demisemiquaver rest lasts as long as a demisemiquaver: an eighth of a crotchet.",
  "dotted semiquaver": "A dot adds half the note's value again, so a dotted semiquaver lasts three demisemiquavers.",
  "dotted quaver rest": "Rests take dots exactly as notes do, so a dotted quaver rest lasts three semiquavers.",
  "dotted crotchet rest": "Rests take dots exactly as notes do, so a dotted crotchet rest lasts three quavers.",
  "dotted semiquaver rest": "Rests take dots exactly as notes do, so a dotted semiquaver rest lasts three demisemiquavers.",
  quaver: "A quaver lasts four demisemiquavers.",
  semiquaver: "A semiquaver lasts two demisemiquavers.",
  "dotted quaver": "A dot adds half the note's value again, so a dotted quaver lasts six demisemiquavers.",
  breve: "A breve lasts two semibreves, so it fills a whole bar of 4/2 on its own.",
};
const EIGHTHS = ["", "⅛", "¼", "⅜", "½", "⅝", "¾", "⅞"];

function crotchetsText(ticks) {
  const x = ticks / RM.TICKS_PER_CROTCHET;
  const whole = Math.floor(x);
  const part = EIGHTHS[Math.round((x - whole) * 8)];
  if (!whole) return `${part} of a crotchet`;
  return `${whole}${part} crotchet${x === 1 ? "" : "s"}`;
}

// A plain value near the answer's, so that no fixed change to it is always
// right. One beamed as the answer is keeps the written beams valid.
function startValue(rng, answer, durations) {
  const at = durations.indexOf(answer.duration);
  const beamed = (duration) => RM.beamable({ duration });
  const near = durations.filter((d, i) => Math.abs(i - at) <= 2 && beamed(d) === beamed(answer.duration)
    && (answer.dots || d !== answer.duration));
  return { duration: pick(rng, near), dots: 0 };
}

// The gaps of a grade's features, under the value each asks for. Values met in
// earlier grades count as one, so that most questions ask for a new one.
const GAPS = Object.fromEntries(Object.entries(GAP_FEATURES).map(([grade, features]) => [grade, features.flatMap((feature) => feature.gaps.map((at) => {
  const [duration, dots = 0, rest] = feature.notes[at];
  const value = RM.valueName({ duration, dots, rest });
  const { noteValues, rests } = SCOPE[grade].added;
  return { feature, at, value: noteValues.concat(rests).includes(value) ? value : "earlier" };
}))]));

// A bar with one value left wrong. Only that value can change and the number
// of events is fixed, so the one value that fills the bar is the answer.
function fillGapQuestion(rng, grade) {
  const { feature, at } = pickByAnswer(rng, GAPS[grade], (g) => g.value);
  const span = spanBeats(feature);
  const sig = pick(rng, GAP_SIGS[feature.unit].filter((s) => beatsIn(s) >= span));
  const start = span > 1 ? pick(rng, longStarts(beatsIn(sig), span)) : rng.int(0, beatsIn(sig) - 1);
  const pitch = pitchWalk(rng);
  const groups = composeBar(rng, sig, pitch, { noLong: true });
  groups.splice(start, span, toBeats(feature.notes, pitch));
  const gap = groups.slice(0, start).flat().length + at;
  const full = flatten([groups], sig);
  const answer = full.events[gap];
  const durations = GAP_DURATIONS[grade];
  const startEvents = full.events.map((e, i) => (i === gap ? Object.assign({}, e, startValue(rng, answer, durations)) : e));
  const name = RM.valueName(answer);
  const thing = answer.rest ? "rest" : "note";
  const bar = RM.metre(sig).bar;
  const length = RM.valueTicks(answer.duration, answer.dots);
  const plain = RM.valueName({ duration: answer.duration });
  const fact = answer.dots === 2
    ? `A second dot adds half of what the first dot added, so a ${name} lasts a ${plain}, plus half a ${plain}, plus a quarter of a ${plain}: ${crotchetsText(length)}.`
    : VALUE_FACT[name];
  return rhythmBuildQ({
    prompt: `One ${thing} in this bar of <b>${sig}</b> has the wrong value. Give the selected ${thing} the value that makes the bar exactly full: set the value with the buttons or keys, and add dots with the dot button or the . key.`,
    a11yText: `One ${thing} in this bar of ${sig} has the wrong value. Give the selected ${thing} the value that makes the bar exactly full.`,
    timeSignature: sig,
    ...editorFields(startEvents),
    editableCols: [gap],
    beams: full.beams,
    barlines: [],
    tools: ["duration", "dot"],
    durations,
    maxDots: grade >= 4 ? 2 : 1,
    check: { check: "gap", col: gap },
    answerText: `a ${name}`,
    explanation: (length === bar
      ? `A bar of ${sig} holds ${crotchetsText(bar)} and this ${thing} is the only one, so it must last all of them: one <b>${name}</b>. ${fact}`
      : `A bar of ${sig} holds ${crotchetsText(bar)}. Everything else fills ${crotchetsText(bar - length)}, leaving ${crotchetsText(length)}: exactly one <b>${name}</b>. ${fact}`)
      + staffBlock(staffOf(sig, full)),
    audio: rhythmAudio(full),
    meta: { gapValue: name },
  });
}

// --- Mark the tuplets -----------------------------------------------------

// Each kind fits `notes` equal values into the time of `occupied`. `values` lists the
// metres each may be marked in, and `gap` says what is wrong with a bar until it is.
const SIMPLE_CROTCHET = ["2/4", "3/4", "4/4"];
const TUPLET_KINDS = {
  triplet: { notes: 3, occupied: 2, name: "triplet", gap: "too many notes",
    values: { 16: SIMPLE_CROTCHET, 8: SIMPLE_CROTCHET, q: ["3/4", "4/4", "2/2", "3/2"], h: ["4/4", "2/2", "3/2", "4/2"] } },
  duplet: { notes: 2, occupied: 3, name: "duplet", gap: "too few notes", values: { 16: ["6/16", "9/16", "12/16"], 8: ["6/8", "9/8", "12/8"], q: ["6/4", "9/4"] } },
  quintuplet: { notes: 5, occupied: 4, name: "quintuplet", gap: "too many notes", values: { 16: SIMPLE_CROTCHET, 8: ["4/4", "2/2", "3/2"] } },
  sextuplet: { notes: 6, occupied: 4, name: "sextuplet", gap: "too many notes", values: { 16: SIMPLE_CROTCHET, 8: ["4/4", "2/2", "3/2"] } },
};
const TRIPLET_REST = 0.4;

// Every run of notes that could be marked as a tuplet of `kind`: equal values that no
// beam cuts across.
function tupletPlaces(kind, { events, beams, barlines }) {
  const joined = RM.joinSet(beams);
  const isEnd = (i) => i < 0 || i >= events.length - 1 || !RM.beamable(events[i]) || !RM.beamable(events[i + 1]) || !joined.has(i);
  return indicesWhere(events, (e, i) => {
    const last = i + kind.notes - 1;
    if (last >= events.length || barlines.some((b) => b >= i && b < last)) return false;
    const run = events.slice(i, last + 1);
    const mixed = [events[i - 1], events[last + 1]].some((x) => x && x.duration !== e.duration);
    return run.every((x) => x.duration === e.duration && !x.dots) && ((isEnd(i - 1) && isEnd(last)) || mixed);
  });
}

// Whether the tuplets of `target` are the only ones that make their bars add up: a run of
// any other value would take off the wrong length.
function marksOneWay(kind, duration, { flat, target }) {
  const barOf = (i) => flat.barlines.filter((b) => b < i).length;
  const bars = target.map(([first]) => barOf(first));
  return tupletPlaces(kind, flat).filter((i) => flat.events[i].duration === duration && bars.includes(barOf(i))).length === target.length;
}

// The groups that hold a tuplet of `duration`, and how many beats they fill. One shorter
// than a beat shares it with a plain note.
function tupletGroup(rng, kind, sig, duration, id, pitch) {
  const { beat } = RM.metre(sig);
  const occupied = kind.occupied * RM.valueTicks(duration, 0);
  const restAt = kind.name === "triplet" && rng.bool(TRIPLET_REST) ? rng.int(0, kind.notes - 1) : -1;
  const events = Array.from({ length: kind.notes }, (_, i) => ({ note: pitch(), duration, dots: 0, rest: i === restAt, tupletId: id }));
  if (occupied >= beat) return { events, beats: occupied / beat };
  const plain = { note: pitch(), ...valueOf(beat - occupied), rest: false };
  return { events: rng.bool() ? [...events, plain] : [plain, ...events], beats: 1 };
}

function drawTuplets(rng, kind, sig, duration, count) {
  const pitch = pitchWalk(rng);
  const beats = beatsIn(sig);
  const bars = Array.from({ length: 2 }, () => composeBar(rng, sig, pitch, { noLong: true }));
  const chosen = rng.shuffle([0, 1]).slice(0, count);
  chosen.forEach((bi, k) => {
    const { events, beats: span } = tupletGroup(rng, kind, sig, duration, k + 1, pitch);
    const start = span > 1 ? pick(rng, longStarts(beats, span)) : rng.int(0, beats - 1);
    bars[bi].splice(start, span, events);
  });
  const flat = flatten(bars, sig);
  const firsts = indicesWhere(flat.events, (e, i) => e.tupletId && (i === 0 || flat.events[i - 1].tupletId !== e.tupletId));
  return { flat, target: firsts.map((i) => [i, i + kind.notes - 1, kind.occupied]) };
}

function tupletBuildQuestion(rng, kindName) {
  const kind = TUPLET_KINDS[kindName];
  const duration = pick(rng, Object.keys(kind.values));
  const sig = pick(rng, kind.values[duration]);
  const count = rng.bool(0.3) ? 2 : 1;
  const { flat, target } = drawUntil(() => drawTuplets(rng, kind, sig, duration, count), (drawn) => marksOneWay(kind, duration, drawn));
  const ask = (metre) => `This melody in ${metre} has ${count === 1 ? `a bar with ${kind.gap}` : `${kind.gap} in both bars`}, until you mark ${count === 1 ? `a ${kind.name}` : `the ${kind.name}s`}. Mark ${count === 1 ? "it" : "each one"}, starting from its first note${kindName === "triplet" ? " or rest" : ""}.`;
  const value = RM.VALUE_NAME[duration];
  return rhythmBuildQ({
    prompt: ask(`<b>${sig}</b>`),
    a11yText: ask(sig),
    timeSignature: sig,
    ...editorFields(flat.events),
    editableCols: [],
    barlines: flat.barlines,
    beams: flat.beams,
    tuplets: [],
    tools: ["tuplet"],
    tuplet: { notes: kind.notes, occupied: kind.occupied },
    check: { check: "tuplets", tuplets: target },
    answerText: `${target.length} ${kind.name}${target.length === 1 ? "" : "s"}`,
    explanation: `A bar of <b>${sig}</b> has ${beatWords(sig)}. A ${kind.name} fits ${kind.notes} ${value}s into the time of ${kind.occupied}${kindName === "triplet" ? ", and a rest may take the place of any of them" : ""}, which makes the bar${count === 1 ? "" : "s"} add up.`
      + staffBlock(staffOf(sig, flat, { tuplets: target })),
    audio: rhythmAudio(flat, { tuplets: target }),
  });
}

const api = {
  TUPLET_KINDS, composeBar, flatten, beamRule, GROUPED_PATTERNS, partNotes, listRests, completeRestsQuestion, barlinesQuestion, beamingQuestion, gradeBeamingQuestion,
  completeBarQuestion, tupletBuildQuestion, fillGapQuestion, upbeatBarlinesQuestion, upbeatCompleteQuestion,
  wholeBarRestMelody, wholeBarRestBuildQuestion, WHOLE_BAR_REST_WHY, staffOf, pitchWalk, beatWords, beatName, inQuaverGroups, BEAMED_METRES, composeGradeBar, gradeBeat, beamingDisputed,
};

export default api;
