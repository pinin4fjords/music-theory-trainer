/* rhythm-model.js - time values and rhythm checks for constructed answers.
 *
 * A rhythm model is the plain, serializable answer the staff editor reads
 * back (staffEditor `getModel()`):
 *   { timeSignature: "3/4",
 *     events: [{ notes: [spelled], duration: "q", dots: 0, rest: false, tie: false }],
 *     barlines: [3, 7],          a bar line after each listed event
 *     beams: [[0, 1], [4, 6]],   inclusive event ranges sharing a beam
 *     tuplets: [[2, 4, 2]] }     [first, last, notesOccupied]
 *
 * Durations are counted in ticks, TICKS_PER_CROTCHET to the crotchet, a number
 * that divides evenly by 3, 5 and 7 so tuplets and double dots stay whole.
 *
 * Each check returns { correct, marks, message, hint, hintMarks }: `marks.columns[i]`,
 * `marks.wholes[i]` (the group that starts at event i, whose notes may each be
 * right) and `marks.boundaries[i]` (the gap after event i) name what is wrong
 * there, for the editor's setMarks().
 *
 * Default export: the module's API object.
 */

const TICKS_PER_CROTCHET = 10080;
const CROTCHETS = { breve: 8, w: 4, h: 2, q: 1, 8: 0.5, 16: 0.25, 32: 0.125 };
const VALUE_NAME = {
  breve: "breve", w: "semibreve", h: "minim", q: "crotchet", 8: "quaver", 16: "semiquaver", 32: "demisemiquaver",
};

function valueTicks(duration, dots) {
  const base = CROTCHETS[duration] * TICKS_PER_CROTCHET;
  return base * (2 - 1 / 2 ** (dots || 0));
}

function valueName(ev) {
  return ["", "dotted ", "double-dotted "][ev.dots || 0] + VALUE_NAME[ev.duration] + (ev.rest ? " rest" : "");
}

function beamable(ev) { return !ev.rest && CROTCHETS[ev.duration] <= 0.5; }

// A tuplet fits `n` written notes into the time of `occupied`; VexFlow's
// default is 2, which is a triplet's.
function tupletScale(t) {
  const n = t[1] - t[0] + 1;
  return (t[2] || 2) / n;
}

// [start, end) of each event in ticks from the first.
function spans(model) {
  const scale = model.events.map(() => 1);
  (model.tuplets || []).forEach((t) => { for (let i = t[0]; i <= t[1]; i++) scale[i] = tupletScale(t); });
  let at = 0;
  return model.events.map((ev, i) => {
    const start = at;
    at += valueTicks(ev.duration, ev.dots) * scale[i];
    return [start, at];
  });
}

function metre(sig) {
  const [num, den] = sig.split("/").map(Number);
  const unit = (4 / den) * TICKS_PER_CROTCHET;
  const compound = num > 3 && num % 3 === 0;
  return { num, den, unit, bar: num * unit, beat: compound ? 3 * unit : unit, compound, quaverGroups: den === 8 && (num === 5 || num === 7) };
}

function totalTicks(model) {
  const s = spans(model);
  return s.length ? s[s.length - 1][1] : 0;
}

// The single value, plain or dotted, that lasts `ticks`, or null.
function valueOfTicks(ticks) {
  for (const duration of Object.keys(VALUE_NAME)) {
    for (let dots = 0; dots <= 2; dots++) {
      if (valueTicks(duration, dots) === ticks) return { duration, dots };
    }
  }
  return null;
}

// "a dotted crotchet", or a count of the smallest value that measures it.
function describeTicks(ticks) {
  const value = valueOfTicks(ticks);
  if (value) return "a " + valueName(value);
  for (const duration of ["8", "16", "32"]) {
    const n = ticks / valueTicks(duration, 0);
    if (Number.isInteger(n)) return `${n} ${VALUE_NAME[duration]}s`;
  }
  return "part of a beat";
}

// `hint` and `hintMarks` are for a learner who will try again, so neither may
// give the answer: a message goes in as the hint only where it is safe, and the
// marks just say where to look, without those in `missing` (group -> indexes),
// whose place is the answer.
function result(marks, message, { hint = "Something is not right yet.", missing = {} } = {}) {
  const groups = Object.keys(marks);
  const correct = groups.every((g) => !Object.keys(marks[g]).length);
  const hintMarks = Object.fromEntries(groups.map((g) => [g, Object.fromEntries(Object.keys(marks[g])
    .filter((i) => !(missing[g] || []).includes(Number(i)))
    .map((i) => [i, g === "wholes" ? "look at the whole chord or group again" : "look at this again"]))]));
  return { correct, marks, message: correct ? "" : message, hint: correct ? "" : hint, hintMarks };
}

// --- Bar lines -------------------------------------------------------------

// Where bar lines belong: after every event that ends a full bar, but not
// after the last event. Music that opens with an upbeat of `upbeat` ticks
// counts its bars from the end of the upbeat.
function expectedBarlines(model, upbeat = 0) {
  const { bar } = metre(model.timeSignature);
  const s = spans(model);
  const out = [];
  s.forEach(([, end], i) => { if (i < s.length - 1 && (end - upbeat) % bar === 0) out.push(i); });
  return out;
}

function checkBarlines(model, upbeat = 0) {
  const want = new Set(expectedBarlines(model, upbeat));
  const have = new Set(model.barlines || []);
  const marks = { columns: {}, boundaries: {} };
  have.forEach((i) => { if (!want.has(i)) marks.boundaries[i] = "this bar line is in the wrong place"; });
  want.forEach((i) => { if (!have.has(i)) marks.boundaries[i] = "a bar line is missing here"; });
  const misplaced = [...have].filter((i) => !want.has(i)).length;
  const missing = [...want].filter((i) => !have.has(i));
  const parts = [];
  if (missing.length) parts.push(`${missing.length} bar line${missing.length === 1 ? " is" : "s are"} missing`);
  if (misplaced) parts.push(`${misplaced} ${misplaced === 1 ? "is" : "are"} in the wrong place`);
  const message = parts.join(" and ") + ".";
  return result(marks, message, { hint: message, missing: { boundaries: missing } });
}

// --- Bar totals ------------------------------------------------------------

// Every bar, split at the model's own bar lines, holds exactly one bar of the
// time signature. With an upbeat of `upbeat` ticks the first bar holds just
// the upbeat and the last bar the rest of a bar, so the two make one whole
// bar between them. Over-long bars mark the events that spill past the end, and
// short ones the gap after their last event, which may itself be right.
function checkBarTotals(model, upbeat = 0) {
  const { bar } = metre(model.timeSignature);
  const s = spans(model);
  const cuts = [...(model.barlines || [])].sort((a, b) => a - b).concat([s.length - 1]);
  const marks = { columns: {}, boundaries: {} };
  const notes = [];
  const hints = new Set();
  let first = 0;
  cuts.forEach((last, k) => {
    if (last < first) return;
    const start = s[first][0];
    const { rest, duration, dots } = model.events[first];
    // A semibreve rest alone in a bar lasts the bar, whatever the metre.
    const total = first === last && rest && duration === "w" && !dots ? bar : s[last][1] - start;
    const lastBar = k === cuts.length - 1;
    let want = bar;
    if (upbeat && k === 0) want = upbeat;
    else if (upbeat && lastBar) want = bar - upbeat;
    const which = upbeat && lastBar ? "the last bar" : "a bar";
    if (total > want) {
      for (let i = first; i <= last; i++) {
        if (s[i][1] - start > want) marks.columns[i] = "this goes past the end of the bar";
      }
      notes.push(`${which} is ${describeTicks(total - want)} too long`);
      hints.add(`${which} is too long`);
    } else if (total < want) {
      marks.boundaries[last] = `the bar is ${describeTicks(want - total)} short`;
      notes.push(`${which} is ${describeTicks(want - total)} short`);
      hints.add(`${which} is too short`);
    }
    first = last + 1;
  });
  if (upbeat && notes.length) notes.push("the upbeat and the last bar together make one whole bar");
  return result(marks, notes.length ? cap(notes.join("; ")) + "." : "", { hint: cap([...hints].join("; ")) + "." });
}

function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }

// One bar whose only open question is the value of the event at `col`: the
// bar's total is graded, and any shortfall or excess is marked on that event.
function checkGap(model, col) {
  const over = totalTicks(model) - metre(model.timeSignature).bar;
  const marks = { columns: {}, boundaries: {} };
  if (over) marks.columns[col] = `the bar is ${describeTicks(Math.abs(over))} ${over > 0 ? "too long" : "short"}`;
  return result(marks, over ? cap(marks.columns[col]) + "." : "", { hint: `The bar is too ${over > 0 ? "long" : "short"}.` });
}

// A bar of silence takes a semibreve rest whatever the time signature, so
// the event at `col` is graded by its sign, not by how long it lasts.
function checkWholeBarRest(model, col) {
  const ev = model.events[col];
  const marks = { columns: {}, boundaries: {} };
  if (!ev.rest) marks.columns[col] = "this bar is silent, so it takes a rest";
  else if (ev.duration !== "w" || ev.dots) marks.columns[col] = "a whole bar of silence takes a semibreve rest in any time signature";
  return result(marks, cap(marks.columns[col] || "") + ".",
    { hint: ev.rest ? "A silent bar always takes the same rest, whatever the time signature." : "This bar is silent." });
}

// --- Beaming ---------------------------------------------------------------

// The runs of beats, [first, how many], that one beam may cover when they are all
// plain quavers (FACT-CHECK.md). In 4/4 none crosses the middle of the bar.
const JOINED_BEATS = { "2/4": [[0, 2]], "3/4": [[0, 2], [1, 2], [0, 3]], "4/4": [[0, 2], [2, 2]] };

// Whether every note keeps inside one unit of a layout, or fills whole ones.
function fitsLayout(layout, barEvents) {
  const edges = [0];
  layout.forEach((unit) => edges.push(edges[edges.length - 1] + unit));
  return barEvents.every(({ start, end }) => !edges.some((x) => start < x && x < end) || (edges.includes(start) && edges.includes(end)));
}

// The ways a bar may be divided into beam units, each a list of unit lengths in
// ticks. The first is by the beat; the others join the runs in JOINED_BEATS. An
// irregular bar falls into any mix of 2s and 3s that its notes fit.
// `barEvents` start from the bar line.
function unitLayouts(sig, barEvents) {
  const m = metre(sig);
  if (m.quaverGroups) {
    const all = compositions(m.num).map((parts) => parts.map((p) => p * m.unit));
    const fitting = all.filter((layout) => fitsLayout(layout, barEvents));
    return fitting.length ? fitting : all;
  }
  const quaver = valueTicks("8", 0);
  const allQuavers = ([first, count]) => {
    const from = first * m.beat;
    const inside = barEvents.filter((e) => e.start >= from && e.start < from + count * m.beat);
    return inside.length === count * m.beat / quaver && inside.every((e) => !e.ev.rest && e.ev.duration === "8" && !e.ev.dots);
  };
  const joined = (JOINED_BEATS[sig] || []).filter(allQuavers);
  const beats = m.bar / m.beat;
  const from = (beat) => (beat === beats ? [[]]
    : [1, ...joined.filter(([first]) => first === beat).map(([, count]) => count)]
      .flatMap((count) => from(beat + count).map((rest) => [count * m.beat, ...rest])));
  return from(0);
}

// Ordered splits of n quavers into groups of 2 and 3.
function compositions(n) {
  if (n === 0) return [[]];
  const out = [];
  [2, 3].forEach((p) => { if (p <= n) compositions(n - p).forEach((rest) => out.push([p].concat(rest))); });
  return out;
}

// The joins (event i beamed to i + 1) a unit layout asks for: neighbouring
// beamable events that start and end inside the same unit.
function joinsFor(layout, barEvents) {
  const unitOf = (tick) => {
    let at = 0;
    for (let u = 0; u < layout.length; u++) {
      if (tick < at + layout[u]) return u;
      at += layout[u];
    }
    return layout.length;
  };
  const joins = new Set();
  barEvents.forEach((e, k) => {
    const next = barEvents[k + 1];
    if (!next || !beamable(e.ev) || !beamable(next.ev)) return;
    if (unitOf(e.start) === unitOf(next.start) && unitOf(e.end - 1) === unitOf(e.start)) joins.add(e.i);
  });
  return joins;
}

// Runs of beamable events inside one beat of `timeSignature`.
function beamsIn(evs, timeSignature) {
  const { beat } = metre(timeSignature);
  const beams = [];
  let run = [];
  let runBeat = -1;
  let at = 0;
  const close = () => { if (run.length > 1) beams.push([run[0], run[run.length - 1]]); run = []; };
  evs.forEach((e, k) => {
    const end = at + valueTicks(e.duration, e.dots);
    const b = Math.floor(at / beat);
    at = end;
    if (!beamable(e) || b !== Math.floor((end - 1) / beat)) return close();
    if (b !== runBeat) close();
    runBeat = b;
    run.push(k);
  });
  close();
  return beams;
}

function joinSet(beams) {
  const out = new Set();
  (beams || []).forEach(([a, b]) => { for (let i = a; i < b; i++) out.add(i); });
  return out;
}

// The inverse of joinSet: [first, last] beams from the events joined to the next.
/** @param {Iterable<number>} joins */
function beamsFromJoins(joins) {
  const beams = [];
  [...joins].sort((a, b) => a - b).forEach((i) => {
    const last = beams[beams.length - 1];
    if (last && last[1] === i) last[1] = i + 1; else beams.push([i, i + 1]);
  });
  return beams;
}

// What can be counted in a bar without working out its beats: notes left on their
// own that could be beamed, notes joined to the next, and beams.
function beamCounts(events, beams) {
  const joins = joinSet(beams);
  const loose = events.filter((e, i) => beamable(e) && !joins.has(i) && !joins.has(i - 1)).length;
  return { loose, joined: joins.size, beams: beams.length };
}
const sameBeamCounts = (a, b) => a.loose === b.loose && a.joined === b.joined && a.beams === b.beams;

// `evs` with the values of the notes from `a` up to `b` and from `b` up to `c`
// changing places, where `swap` is [a, b, c]. Pitches and rests stay where they are.
/** @param {number[]} swap */
function swapValues(evs, swap) {
  const [a, b, c] = swap;
  const from = [...evs.slice(0, a), ...evs.slice(b, c), ...evs.slice(a, b), ...evs.slice(c)];
  return evs.map((e, i) => ({ ...e, duration: from[i].duration, dots: from[i].dots }));
}

// The swaps of neighbouring values, or runs of up to `MOST_SWAPPED`, that change the
// rhythm but not how much of the bar is beamed, which would mark it as altered.
const MOST_SWAPPED = 3;
function evenSwaps(evs, timeSignature) {
  const counts = (list) => beamCounts(list, beamsIn(list, timeSignature));
  const values = (list) => list.map((e) => `${e.duration}.${e.dots || 0}`).join();
  const own = counts(evs);
  const out = [];
  for (let b = 1; b < evs.length; b++) {
    for (let a = Math.max(0, b - MOST_SWAPPED); a < b; a++) {
      for (let c = b + 1; c <= Math.min(evs.length, b + MOST_SWAPPED); c++) {
        const swapped = swapValues(evs, [a, b, c]);
        if (values(swapped) !== values(evs) && sameBeamCounts(counts(swapped), own)) out.push([a, b, c]);
      }
    }
  }
  return out;
}

// For each bar, the joins of every way its notes may be beamed, by the beat first.
function beamOptions(model) {
  const { bar } = metre(model.timeSignature);
  const bars = [];
  spans(model).forEach(([start, end], i) => {
    const k = Math.floor(start / bar);
    (bars[k] = bars[k] || []).push({ ev: model.events[i], i, start: start - k * bar, end: end - k * bar });
  });
  return bars.filter(Boolean).map((barEvents) => ({
    ids: barEvents.map((e) => e.i),
    options: unitLayouts(model.timeSignature, barEvents).map((layout) => joinsFor(layout, barEvents)),
  }));
}

// The beams that join the most notes in each bar, as [first, last] events.
function widestBeams(model) {
  return beamOptions(model).flatMap(({ options }) => beamsFromJoins(options.reduce((a, b) => (b.size > a.size ? b : a))));
}

function checkBeams(model) {
  const m = metre(model.timeSignature);
  const s = spans(model);
  const have = joinSet(model.beams);
  const marks = { columns: {}, boundaries: {} };
  const unit = m.quaverGroups ? "group" : "beat";
  const missing = [];
  const crossing = [];
  const overMiddle = [];
  const isMiddle = (i) => model.timeSignature === "4/4" && s[i][1] % m.bar === m.bar / 2;
  beamOptions(model).forEach(({ ids, options }) => {
    const inBar = (i) => ids.includes(i) && ids.includes(i + 1);
    const mine = new Set([...have].filter(inBar));
    const diff = (want) => [...mine].filter((i) => !want.has(i)).length + [...want].filter((i) => !mine.has(i)).length;
    const best = options.reduce((a, b) => (diff(b) < diff(a) ? b : a));
    mine.forEach((i) => {
      if (best.has(i)) return;
      marks.boundaries[i] = isMiddle(i) ? "this beam crosses the middle of the bar" : `this beam joins notes from different ${unit}s`;
      (isMiddle(i) ? overMiddle : crossing).push(i);
    });
    best.forEach((i) => {
      if (!mine.has(i)) { marks.boundaries[i] = `these notes share a ${unit}, so beam them together`; missing.push(i); }
    });
  });
  have.forEach((i) => {
    if (marks.boundaries[i]) return;
    const sameBar = Math.floor(s[i][0] / m.bar) === Math.floor(s[i + 1][0] / m.bar);
    if (!sameBar) { marks.boundaries[i] = "a beam never crosses a bar line"; crossing.push(i); }
  });
  const parts = [];
  const beamsAt = (joins) => (model.beams || []).filter(([a, b]) => joins.some((i) => i >= a && i < b)).length;
  if (crossing.length) {
    const n = beamsAt(crossing);
    parts.push(`${n} beam${n === 1 ? " joins" : "s join"} notes that belong to different ${unit}s${JOINED_BEATS[model.timeSignature] ? ", which only quavers that fill whole beats may do" : ""}`);
  }
  if (overMiddle.length) {
    const n = beamsAt(overMiddle);
    parts.push(`${n} beam${n === 1 ? " crosses" : "s cross"} the middle of the bar`);
  }
  if (missing.length) parts.push(`${missing.length} pair${missing.length === 1 ? "" : "s"} of notes in the same ${unit} ${missing.length === 1 ? "is" : "are"} left unbeamed`);
  const message = parts.map((part) => `${cap(part)}.`).join(" ");
  return result(marks, message, { hint: message, missing: { boundaries: missing } });
}

// --- Tuplets ---------------------------------------------------------------

function checkTuplets(model, target) {
  const key = (t) => t[0] + "-" + t[1];
  const want = new Map(target.map((t) => [key(t), t]));
  const have = new Map((model.tuplets || []).map((t) => [key(t), t]));
  const marks = { wholes: {}, boundaries: {} };
  const missing = [];
  have.forEach((t, k) => { if (!want.has(k)) marks.wholes[t[0]] = "this group does not need a tuplet sign"; });
  want.forEach((t, k) => {
    if (have.has(k)) return;
    marks.wholes[t[0]] = "this group needs a tuplet sign";
    missing.push(t[0]);
  });
  const message = "Some notes are grouped wrongly: check which beat holds too many or too few notes.";
  return result(marks, message, { hint: message, missing: { wholes: missing } });
}

// Dispatches a build task's `rhythm` spec ({ check, ... }) against a model.
function check(spec, model) {
  if (spec.check === "barlines") return checkBarlines(model, spec.upbeat);
  if (spec.check === "bar-total") return checkBarTotals(model, spec.upbeat);
  if (spec.check === "whole-bar-rest") return checkWholeBarRest(model, spec.col);
  if (spec.check === "gap") return checkGap(model, spec.col);
  if (spec.check === "beams") return checkBeams(model);
  if (spec.check === "tuplets") return checkTuplets(model, spec.tuplets);
  throw new Error("Unknown rhythm check: " + spec.check);
}

const api = {
  TICKS_PER_CROTCHET, result, VALUE_NAME, valueTicks, valueName, valueOfTicks, describeTicks, beamable, spans, metre, totalTicks,
  expectedBarlines, checkBarlines, checkBarTotals, checkGap, checkWholeBarRest, checkBeams, checkTuplets, check, widestBeams, joinSet, beamsFromJoins, beamCounts, sameBeamCounts, swapValues, evenSwaps, beamsIn,
};

export default api;
