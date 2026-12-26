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
 * Chords earn their share one by one: in four parts a note at a time, for a melody a chord at a
 * time. Music is marked by the bar. A bar earns nothing if it is as the question left it, does not
 * add up, is silent or out of reach, or has a fault that the checker of its task calls an error.
 * Weaknesses of craft (CRAFT) then take a little off the whole. Matters of taste are only advice.
 *
 * Default export: the module's API object.
 */
import M from "./music.js";
import RM from "./rhythm-model.js";
import VL from "./voice-leading.js";
import partCheck from "./part-check.js";
import harmonyCheck from "./harmony-check.js";
import melodyCheck from "./melody-check.js";
import scoreCheck from "./score-check.js";

const range = (n) => Array.from({ length: n }, (_, i) => i);
const lastOf = (list) => list[list.length - 1];
const isError = ({ level }) => level === "error";
const listed = (word, numbers) => `${word}${numbers.length === 1 ? "" : "s"} ${M.andList(numbers.map((n) => String(n + 1)))}`;
const sum = (list) => list.reduce((a, b) => a + b, 0);

// --- Chords -----------------------------------------------------------------------

const TO_WRITE = 3; // notes in each chord, above the bass

function assessParts({ check: spec }, { chords }) {
  const found = partCheck.diagnose(spec, chords);
  const own = range(chords.length).filter((i) => i >= spec.given);
  const isMisspelt = (at, part) => found.some((d) => VL.RULES[d.rule].scope === "spelling" && d.at[0] === at && d.parts.includes(part));
  // A move to or from a wrong note is not a fault of its own.
  const faults = found.filter(isError).filter((d) => d.at.length < 2 || !d.parts.some((part) => d.at.some((at) => isMisspelt(at, part))));
  const emptyIn = (i) => chords[i].filter((n) => !n).length;
  const slips = own.map((i) => Math.min(TO_WRITE, emptyIn(i) + faults.filter(({ at }) => lastOf(at) === i).length));
  const unfinished = own.filter(emptyIn);
  return {
    share: 1 - sum(slips) / (own.length * TO_WRITE),
    lost: [unfinished.length && `There are notes still to write in ${listed("chord", unfinished)}.`, ...faults.map((d) => `${partCheck.explain(d)}.`)].filter(Boolean),
    advice: found.filter((d) => !isError(d)).map((d) => `${partCheck.explain(d)}.`),
  };
}

function assessHarmony({ check: spec }, { picks }) {
  const own = range(picks.length).filter((i) => !spec.given.includes(i));
  const found = harmonyCheck.diagnose(spec, picks).filter(({ at }) => at.some((i) => own.includes(i)));
  const empty = own.filter((i) => !picks[i]);
  const errors = found.filter(isError);
  const wrong = new Set([...empty, ...errors.filter(({ at }) => at.length === 1).map(({ at }) => at[0])]);
  // What is wrong between two chords costs one of them, unless either is already lost.
  const between = errors.filter(({ at }) => at.length > 1 && !at.some((i) => wrong.has(i)));
  between.forEach(({ at }) => wrong.add(lastOf(at)));
  return {
    share: 1 - own.filter((i) => wrong.has(i)).length / own.length,
    lost: [empty.length && `There is no chord yet at ${listed("place", empty)}.`,
      ...errors.filter((d) => d.at.length === 1 || between.includes(d)).map((d) => `${harmonyCheck.explain(d)}.`)].filter(Boolean),
    advice: found.filter((d) => !isError(d)).map((d) => `${harmonyCheck.explain(d)}.`),
  };
}

// --- Music, by the bar --------------------------------------------------------------

// Weaknesses that any reader would mark, whatever the style.
const CRAFT = ["misspelt", "misspelt-move", "grouping", "hard-leap", "leading-note", "still", "few-notes", "short-close", "no-echo", "one-rhythm", "unmarked"];
const CRAFT_COST = 0.08;
const MOST_FOR_CRAFT = 0.4;
// What can't be judged until every bar is written, or adds up.
const NEEDS_ALL_WRITTEN = ["still", "few-notes", "no-echo", "one-rhythm"];
const NEEDS_FULL_BARS = ["grouping"];

const barsOf = ({ barlines }, count) => {
  let bar = 0;
  return range(count).map((i) => {
    if (i && barlines.includes(i - 1)) bar += 1;
    return bar;
  });
};
const wordOf = ({ notes, duration, dots, rest, tie }) =>
  `${rest ? "rest" : notes.map((n) => M.spelledName(n) + n.octave).join("+")} ${duration} ${dots || 0} ${tie ? "tie" : ""}`;
function wordsByBar(events, bars) {
  const words = [];
  events.forEach((e, i) => { words[bars[i]] = `${words[bars[i]] || ""}${wordOf(e)},`; });
  return words;
}

// What one line of music has lost before its notes are read: { own, lost, why, isWritten(event), barAt(event) }.
// `asked` is the line as the question sets it out, `isRewrite` whether that is an answer too.
function readBars(asked, model, { home, reach, bars, isRewrite = false }) {
  const startBars = barsOf(asked, asked.columns.length);
  const own = [...new Set(asked.editableCols.map((i) => startBars[i]))];
  const start = wordsByBar(asked.columns.map((notes, i) => ({ notes, ...asked.rhythm[i] })), startBars);
  const at = barsOf(model, model.events.length);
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
    own, silent, extra, isWritten, barAt: (i) => at[i], isAllWritten: !unwritten.length && !absent.length, isEven: !uneven.length,
    lost: new Set(isNothing ? own : [...unwritten, ...absent, ...uneven, ...outside].filter((b) => own.includes(b))),
    why: [
      unwritten.length && `${M.capitalise(listed("bar", unwritten))} ${unwritten.length > 1 ? "are" : "is"} as the question left ${unwritten.length > 1 ? "them" : "it"}.`,
      absent.length && `${M.capitalise(listed("bar", absent))} ${absent.length > 1 ? "are" : "is"} missing.`,
      extra && `There ${extra > 1 ? `are ${extra} bars` : "is a bar"} too many.`,
      uneven.length && `The notes in ${listed("bar", uneven)} do not add up to a whole bar.`,
      ...wrong.map(({ text }) => text),
    ].filter(Boolean),
  };
}

const silence = (bars) => `There is nothing to hear in ${listed("bar", bars)}.`;

// The marks for lines of music already read, given what else is wrong with them.
function markBars(lines, { alsoLost = 0, most = 1, lost, remarks }) {
  const units = sum(lines.map(({ own }) => own.length));
  const missed = sum(lines.map((l) => l.lost.size + l.extra)) + alsoLost;
  const counts = ({ rule }) => CRAFT.includes(rule)
    && (!NEEDS_ALL_WRITTEN.includes(rule) || lines.every((l) => l.isAllWritten)) && (!NEEDS_FULL_BARS.includes(rule) || lines.every((l) => l.isEven));
  const craft = remarks.filter(counts);
  const rules = new Set(craft.map(({ rule }) => rule));
  const say = (list) => [...new Set(list.map(({ text }) => text))];
  return {
    share: most * Math.max(0, 1 - missed / units) * (1 - Math.min(MOST_FOR_CRAFT, rules.size * CRAFT_COST)),
    lost: [...lost, ...say(craft)],
    advice: say(remarks.filter((d) => !counts(d) && !CRAFT.includes(d.rule))),
  };
}

function assessMelody(task, model) {
  const { spec, keys, style } = melodyCheck.everything(task.check, model);
  const line = readBars(task, model, { home: spec.home, reach: spec, bars: spec.bars });
  const why = [...line.why];
  const silent = line.silent.filter((b) => !line.lost.has(b));
  silent.forEach((b) => line.lost.add(b));
  if (silent.length) why.push(silence(silent));
  let moves = 0;
  keys.forEach(({ rule, bar, text }) => {
    if (rule === "misspelt-move" || (bar !== undefined && line.lost.has(bar))) return;
    if (bar !== undefined) line.lost.add(bar); else moves += 1;
    why.push(text);
  });
  return markBars([line], { alsoLost: moves, lost: why, remarks: [...keys.filter(({ rule }) => rule === "misspelt-move"), ...style.filter(({ rule }) => rule !== "silent-bar")] });
}

function assessLines(task, model) {
  const { check: spec } = task;
  const { needs } = spec;
  const { diagnostics, found } = scoreCheck.diagnose(spec, model);
  const many = spec.lines.length > 1;
  const lines = spec.lines.map((reach, l) => readBars(task.score.lines[l], model.lines[l], { home: spec.home, reach, bars: spec.bars, isRewrite: !!spec.needs }));
  const why = lines.flatMap((line, l) => line.why.map((text) => (many ? `${M.capitalise(spec.lines[l].name)}: ${text}` : text)));
  // One part may rest for a bar while another plays.
  lines.forEach((line, l) => {
    const alone = line.silent.filter((b) => lines.every((other) => other === line || !other.own.includes(b) || other.silent.includes(b)));
    const spare = line.silent.filter((b) => !alone.includes(b)).slice(1);
    const silent = [...alone, ...spare].filter((b) => !line.lost.has(b)).sort((a, b) => a - b);
    silent.forEach((b) => line.lost.add(b));
    if (silent.length) why.push(many ? `${M.capitalise(spec.lines[l].name)}: ${silence(silent)}` : silence(silent));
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
  const suspensions = found.filter(({ kind }) => scoreCheck.SUSPENSIONS.includes(kind)).length;
  const most = needs ? (Math.min(suspensions, needs.suspensions) + Math.min(found.length - suspensions, needs.others)) / (needs.suspensions + needs.others) : 1;
  const plain = diagnostics.filter(({ rule }) => rule === "too-plain").map(({ text }) => text);
  // How far a rewritten line travels is not the learner's choice.
  return markBars(lines, { most, lost: [...plain, ...why], remarks: diagnostics.filter((d) => !isError(d) && d.rule !== "silent-bar" && !(needs && d.rule === "few-notes")) });
}

// ----------------------------------------------------------------------------------

const KINDS = { parts: assessParts, harmony: assessHarmony, melody: assessMelody, lines: assessLines };

const covers = (task) => !!task.check && !!KINDS[task.check.check];
const assess = (task, model) => KINDS[task.check.check](task, model);

const api = { covers, assess };

export default api;
