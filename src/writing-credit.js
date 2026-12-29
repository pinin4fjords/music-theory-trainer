// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* writing-credit.js - part marks in a mock paper for a longer piece of writing, which has
 * many good answers: chords in four parts, chords for a melody, a melody, or lines over a
 * given harmony.
 *
 * covers(task) says whether a build task is one of these.
 * assess(task, model) reads the editor's snapshot() and returns { share, lost, advice }:
 *   share   how much of the marks it earns, from 0 to 1
 *   lost    what cost marks, in sentences
 *   advice  what else could be better, which costs nothing
 *
 * Chords lose the share of the fewest notes, or chords chosen, that have to change to leave no
 * fault, so one that upsets its neighbours costs no more than itself, and a gap no less than a mistake.
 * In four parts some of the marks are for the moves, as a row of sound chords that all move in parallel has
 * few wrong notes. A move is earned if both its chords are complete and nothing is wrong in them or between them.
 * Music is marked by the bar. A bar earns nothing if it is as the question left it, does not
 * add up, is silent or out of reach, or has a fault that the checker of its task calls an error.
 * Weaknesses of craft (CRAFT) then take a little off the whole. Matters of taste are only advice.
 *
 * Default export: the module's API object. It has CRAFT and THINNESS too, the rules of the weaknesses that cost marks.
 */
import M from "./music.js";
import RM from "./rhythm-model.js";
import partCheck from "./part-check.js";
import harmonyCheck from "./harmony-check.js";
import melodyCheck from "./melody-check.js";
import scoreCheck from "./score-check.js";

const range = (n) => Array.from({ length: n }, (_, i) => i);
const isError = ({ level }) => level === "error";
const { placesOf } = melodyCheck;
const say = (list) => [...new Set(list)];
const sum = (list) => list.reduce((a, b) => a + b, 0);

// --- Chords -----------------------------------------------------------------------

// The places, of those the learner filled, to clear for `faultsOf(cleared)` to find nothing. Each in
// turn is the one that leaves fewest faults, then the lightest.
function toMend(places, faultsOf, weightOf = (_) => 1) {
  const cleared = [];
  let left = faultsOf(cleared).length;
  while (left && cleared.length < places.length) {
    const best = places.filter((p) => !cleared.includes(p))
      .map((place) => ({ place, left: faultsOf([...cleared, place]).length }))
      .reduce((a, b) => (b.left < a.left || (b.left === a.left && weightOf(b.place) < weightOf(a.place)) ? b : a));
    cleared.push(best.place);
    left = best.left;
  }
  return cleared;
}

const sentence = (check) => (d) => `${check.explain(d)}.`;

// The share of the marks for moving from chord to chord. With less, one shape moved in parallel often passes.
const FOR_MOVES = 0.5;

function assessParts({ check: spec }, { chords, style }) {
  const faultsIn = (written) => partCheck.diagnose(spec, { chords: written, style });
  const found = faultsIn(chords);
  const own = chords.flatMap((notes, at) => (at < spec.given ? [] : notes.flatMap((n, part) => (part ? [{ at, part, n }] : []))));
  const filled = own.filter(({ n }) => n);
  const without = (cleared) => chords.map((notes, i) => notes.map((n, k) => (cleared.some(({ at, part }) => at === i && part === k) ? null : n)));
  const wrong = toMend(filled, (cleared) => faultsIn(without(cleared)).filter(isError));
  const unfinished = say(own.filter(({ n }) => !n).map(({ at }) => at));
  const forNotes = (filled.length - wrong.length) / own.length;
  const errors = found.filter(isError);
  const isSound = (at) => !chords[at].includes(null) && !errors.some((d) => d.at.every((i) => i === at));
  const moves = range(chords.length).filter((at) => at && at >= spec.given);
  const sound = moves.filter((at) => isSound(at - 1) && isSound(at) && !errors.some((d) => d.at.length > 1 && d.at[1] === at));
  return {
    share: moves.length ? (1 - FOR_MOVES) * forNotes + FOR_MOVES * sound.length / moves.length : forNotes,
    lost: [...(unfinished.length ? [`There are notes still to write in ${placesOf(unfinished, "chord")}.`] : []), ...say(errors.map(sentence(partCheck)))],
    advice: say(found.filter((d) => !isError(d)).map(sentence(partCheck))),
  };
}

// What each place is worth. Those that one plain answer throughout gets wrong, be it the tonic chord or a bass
// without figures, are worth enough for that answer to earn PLAIN_EARNS, just short of a pass.
const PLAIN_EARNS = 0.65;
function weightsOf(spec, start, own, faultsIn) {
  const plain = start.map((pick, i) => pick || (spec.figures ? spec.figures[i][0].pick : { name: spec.menu[0].name, inversion: 0, seventh: false }));
  // Where changing either of two places would do, both are hard.
  const hard = [];
  let mended = own;
  for (let more = own; more.length;) {
    mended = toMend(own, faultsIn(plain), (i) => (hard.includes(i) ? 2 : 1));
    more = mended.filter((i) => !hard.includes(i));
    hard.push(...more);
  }
  const easy = own.length - hard.length;
  const costs = 1 - PLAIN_EARNS;
  const weight = Math.max(1, costs * easy / Math.max(costs, mended.length - costs * hard.length));
  return (i) => (hard.includes(i) ? weight : 1);
}

function assessHarmony({ check: asked, harmony }, model) {
  const { picks } = model;
  const spec = harmonyCheck.specFor(asked, model);
  const own = range(picks.length).filter((i) => !spec.given.includes(i));
  const about = (list, by = spec) => harmonyCheck.diagnose(by, list).filter(({ at }) => at.some((i) => own.includes(i)));
  const faultsIn = (list, by = spec) => (cleared) => about(list.map((p, i) => (cleared.includes(i) ? null : p)), by).filter(isError);
  // A place is worth the same whichever way the question is answered.
  const weightOf = weightsOf(asked, harmony.picks, own, (plain) => faultsIn(plain, asked));
  const empty = own.filter((i) => !picks[i]);
  const wrong = toMend(own.filter((i) => picks[i]), faultsIn(picks), weightOf);
  const found = about(picks);
  const worth = (list) => sum(list.map(weightOf));
  return {
    share: (worth(own) - worth(empty) - worth(wrong)) / worth(own),
    lost: [...(empty.length ? [`There is no ${spec.isWritten ? "bass note with figures" : "chord"} yet at ${placesOf(empty, "place")}.`] : []), ...say(found.filter(isError).map(sentence(harmonyCheck)))],
    advice: say(found.filter((d) => !isError(d)).map(sentence(harmonyCheck))),
  };
}

// --- Music, by the bar --------------------------------------------------------------

// Weaknesses that any reader would mark, whatever the style.
const CRAFT = ["misspelt", "misspelt-move", "grouping", "hard-leap", "leading-note", "still", "few-notes", "short-close", "no-echo", "one-rhythm", "unmarked"];
const CRAFT_COST = 0.08;
const MOST_FOR_CRAFT = 0.4;
// What can be judged before every bar is written, wherever it is. Anything else with no place of its own has to wait.
const ANY_TIME = ["misspelt", "misspelt-move", "unmarked", "grouping"];
const NEEDS_FULL_BARS = ["grouping"];
// What shows that a hand of a keyboard piece was hardly written.
const THINNESS = ["sparse", "shadow"];
// The share left to such a hand, to a tune of one or two notes, or to one of little more than a note to a bar.
const THIN = 0.6;
const FEWEST_PITCHES = 3;
const FEWEST_NOTES = 1.5; // to a bar

const barsOf = (model) => melodyCheck.places(model).map(({ bar }) => bar);
const wordOf = ({ notes, duration, dots, rest, tie }) =>
  `${rest ? "rest" : notes.map(M.spelledNoteName).join("+")} ${duration} ${dots || 0} ${tie ? "tie" : ""}`;
function wordsByBar(events, bars) {
  const words = [];
  events.forEach((e, i) => { words[bars[i]] = `${words[bars[i]] || ""}${wordOf(e)},`; });
  return words;
}

// One line of music, before its notes are judged. `own` are the learner's bars, `lost` those of them that earn
// nothing, for the reasons in `why`, `silent` those with nothing in them, and `extra` how many bars are too many.
// `notes` are those the learner wrote, and `isPlaceholder(event)` is true of what the question left to be replaced.
// `asked` is the line as the question sets it out, `isRewrite` whether that is an answer too.
function readBars(asked, model, { home, reach, bars, isRewrite = false }) {
  const events = asked.columns.map((notes, i) => ({ notes, ...asked.rhythm[i] }));
  const startBars = barsOf({ ...asked, events });
  const own = [...new Set(asked.editableCols.map((i) => startBars[i]))];
  const start = wordsByBar(events, startBars);
  const at = barsOf(model);
  const have = wordsByBar(model.events, at);
  const line = melodyCheck.readLine({ phrases: [], home }, model);
  const { marks } = RM.checkBarTotals(model);
  const extra = Math.max(0, have.length - bars);
  const isOwn = (i) => model.editable[i];
  const isAsLeft = (b) => have[b] === start[b];
  // One bar like the placeholder may be meant, if the learner went on to write the next.
  const isMeant = (b) => own.includes(b + 1) && !isAsLeft(b + 1) && !(own.includes(b - 1) && isAsLeft(b - 1));
  const unwritten = isRewrite ? [] : own.filter((b) => isAsLeft(b) && !isMeant(b));
  const isWritten = (i) => isOwn(i) && !unwritten.includes(at[i]);
  const absent = own.filter((b) => !have[b]);
  const uneven = [...new Set([...Object.keys(marks.columns), ...Object.keys(marks.boundaries)].map((i) => at[Number(i)]))].sort((a, b) => a - b);
  const silent = own.filter((b) => have[b] && !line.some(({ bar, until }) => bar <= b && b <= until));
  const wrong = unwritten.length === own.length ? [] : melodyCheck.written({ ...reach, own: model.events.map((_, i) => isWritten(i)) }, line);
  const isNothing = wrong.some(({ rule }) => rule !== "range");
  const outside = wrong.flatMap((d) => d.at.map((i) => at[i]));
  return {
    own, silent, extra, notes: line.filter((n) => isWritten(n.at)), isPlaceholder: (i) => unwritten.includes(at[i]), barAt: (i) => at[i], isAllWritten: !unwritten.length && !absent.length, isEven: !uneven.length,
    lost: new Set(isNothing ? own : [...unwritten, ...absent, ...uneven, ...outside].filter((b) => own.includes(b))),
    why: [
      unwritten.length && `${M.capitalise(placesOf(unwritten))} ${unwritten.length > 1 ? "are" : "is"} as the question left ${unwritten.length > 1 ? "them" : "it"}.`,
      absent.length && `${M.capitalise(placesOf(absent))} ${absent.length > 1 ? "are" : "is"} missing.`,
      extra && `There ${extra > 1 ? `are ${extra} bars` : "is a bar"} too many.`,
      uneven.length && `The notes in ${placesOf(uneven)} do not add up to a whole bar.`,
      ...wrong.map(({ text }) => text),
    ].filter(Boolean),
  };
}

// Counts `bars` of a line as lost for being silent, and says so of any that were not lost already.
function loseSilent(line, bars) {
  const silent = bars.filter((b) => !line.lost.has(b)).sort((a, b) => a - b);
  silent.forEach((b) => line.lost.add(b));
  return silent.length ? [`There is nothing to hear in ${placesOf(silent)}.`] : [];
}

// The marks for lines of music already read, given what else is wrong with them.
function markBars(lines, { alsoLost = 0, most = 1, lost, remarks }) {
  const units = sum(lines.map(({ own }) => own.length));
  const missed = sum(lines.map((l) => l.lost.size + l.extra)) + alsoLost;
  const isAllWritten = lines.every((l) => l.isAllWritten);
  // A leap to or from a note that is only a placeholder is not the learner's.
  const isTheirs = (at) => at.every((i) => ![i - 1, i, i + 1].some(lines[0].isPlaceholder));
  const counts = ({ rule, at }) => CRAFT.includes(rule)
    && (isAllWritten || ANY_TIME.includes(rule) || (at.length > 0 && isTheirs(at)))
    && (!NEEDS_FULL_BARS.includes(rule) || lines.every((l) => l.isEven));
  const craft = remarks.filter(counts);
  const rules = new Set(craft.map(({ rule }) => rule));
  const textsOf = (list) => say(list.map(({ text }) => text));
  return {
    share: most * Math.max(0, 1 - missed / units) * (1 - Math.min(MOST_FOR_CRAFT, rules.size * CRAFT_COST)),
    lost: [...lost, ...textsOf(craft)],
    advice: textsOf(remarks.filter(({ rule }) => !CRAFT.includes(rule) && rule !== "silent-bar")),
  };
}

function assessMelody(task, model) {
  const { spec, keys, style } = melodyCheck.everything(task.check, model);
  const line = readBars(task, model, { home: spec.home, reach: spec, bars: spec.bars });
  const why = [...line.why, ...loseSilent(line, line.silent)];
  const isSpelling = ({ rule }) => rule === "misspelt-move";
  let moves = 0;
  keys.filter((d) => !isSpelling(d)).forEach(({ bar, text }) => {
    if (bar !== undefined && line.lost.has(bar)) return;
    if (bar !== undefined) line.lost.add(bar); else moves += 1;
    why.push(text);
  });
  const { notes } = line;
  const isThin = notes.length > 0 && (new Set(notes.map(({ note }) => M.spelledToMidi(note))).size < FEWEST_PITCHES
    || notes.length < FEWEST_NOTES * new Set(notes.map(({ bar }) => bar)).size);
  if (isThin) why.push("There is too little here to make a melody: it needs more notes, and more than two different ones.");
  return markBars([line], { alsoLost: moves, most: isThin ? THIN : 1, lost: why, remarks: [...keys.filter(isSpelling), ...style] });
}

function assessLines(task, model) {
  const { check: spec } = task;
  const { needs } = spec;
  const { diagnostics, found } = scoreCheck.diagnose(spec, model);
  const inLine = (l) => (text) => (spec.lines.length > 1 ? `${M.capitalise(spec.lines[l].name)}: ${text}` : text);
  const lines = spec.lines.map((reach, l) => readBars(task.score.lines[l], model.lines[l], { home: spec.home, reach, bars: spec.bars, isRewrite: !!needs }));
  const why = lines.flatMap((line, l) => line.why.map(inLine(l)));
  // One part may rest for a bar while another plays.
  lines.forEach((line, l) => {
    const alone = line.silent.filter((b) => lines.every((other) => other === line || !other.own.includes(b) || other.silent.includes(b)));
    const spare = line.silent.filter((b) => !alone.includes(b)).slice(1);
    why.push(...loseSilent(line, [...alone, ...spare]).map(inLine(l)));
  });
  diagnostics.filter((d) => isError(d) && ["clash", "no-close", "parallels"].includes(d.rule)).forEach(({ at, line: l, text }) => {
    const bar = at.length ? lines[l].barAt(at[0]) : spec.bars - 1;
    // Two lines share the blame for parallels, so it goes to one the learner wrote there.
    const line = [lines[l], ...lines].find(({ own }) => own.includes(bar)) || lines[l];
    const place = line.own.find((b) => b >= bar);
    if (place === undefined || line.lost.has(place)) return;
    line.lost.add(place);
    why.push(text);
  });
  // Every line makes the cadence, or fails to.
  diagnostics.filter(({ rule }) => rule === "no-cadence").forEach(({ text }) => {
    lines.forEach(({ lost }) => lost.add(spec.bars - 1));
    why.push(text);
  });
  const suspensions = found.filter(({ kind }) => scoreCheck.SUSPENSIONS.includes(kind)).length;
  const most = needs ? (Math.min(suspensions, needs.suspensions) + Math.min(found.length - suspensions, needs.others)) / (needs.suspensions + needs.others) : diagnostics.some(({ rule }) => THINNESS.includes(rule)) ? THIN : 1;
  const plain = diagnostics.filter(({ rule }) => rule === "too-plain").map(({ text }) => text);
  // How far a rewritten line travels is not the learner's choice.
  const thin = diagnostics.filter(({ rule }) => THINNESS.includes(rule)).map(({ text }) => text);
  return markBars(lines, { most, lost: [...plain, ...thin, ...why], remarks: diagnostics.filter((d) => !isError(d) && !THINNESS.includes(d.rule) && !(needs && d.rule === "few-notes")) });
}

// ----------------------------------------------------------------------------------

const KINDS = { parts: assessParts, harmony: assessHarmony, melody: assessMelody, lines: assessLines };

const covers = (task) => !!task.check && !!KINDS[task.check.check];
const assess = (task, model) => KINDS[task.check.check](task, model);

const api = { CRAFT, THINNESS, covers, assess };

export default api;
