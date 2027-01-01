// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* content/score-printing.js - prints music that content/score-reading.js has read.
 *
 * Default export: the module's API object.
 *   systems(score, { marked, texts, columns, perLine }) -> a StaffSpec for each line of the score
 *        (notation.js), with an asterisk over each event of `marked`. `texts` is a list of
 *        { at, text } to print over the top stave. Lines have an even number of bars or, given
 *        `columns`, as many as start notes in that many places, or `perLine` bars.
 *   placeOf(score, event, options) -> where systems() with the same options prints an event of a
 *        part's `line`, as a place (rings.js)
 *   placesPerBar(score) -> in how many places each bar has notes starting, grace notes too
 *   html(specs, label) -> the lines as one score that scrolls
 */
import M from "../music.js";
import N from "../notation.js";
import RM from "../rhythm-model.js";
import reading from "./score-reading.js";
import helpers from "./helpers.js";

const majorWith = (sharps) => Object.keys(M.MAJOR_SIGNATURES).find((key) => M.MAJOR_SIGNATURES[key] === sharps);
const BARS_PER_LINE = 4;
const MOST_COLUMNS = 20; // places where a note starts, beyond which a line is too long to read on a tablet

const range = (n) => Array.from({ length: n }, (_, i) => i);
const inBars = (line, from, to) => line.filter((e) => e.bar >= from && e.bar < to);

const placesIn = (score, from, to) => new Set(score.parts.flatMap((p) => p.voices.flatMap((v) => inBars(v, from, to).map((e) => e.at)))).size;
const gracesIn = (line, bar) => inBars(line, bar, bar + 1).reduce((n, e) => n + (e.graces || []).length, 0);
const placesPerBar = (score) => range(score.bars).map((bar) => placesIn(score, bar, bar + 1)
  + Math.max(...score.parts.flatMap((p) => p.voices.map((v) => gracesIn(v, bar)))));

function barsPerLine(score) {
  const isLong = (i) => placesIn(score, i * BARS_PER_LINE, (i + 1) * BARS_PER_LINE) > MOST_COLUMNS;
  return range(Math.ceil(score.bars / BARS_PER_LINE)).some(isLong) ? BARS_PER_LINE / 2 : BARS_PER_LINE;
}

// The bar each line starts on.
function lineStarts(score, columns, perLine) {
  if (!columns) {
    const size = perLine || barsPerLine(score);
    return range(Math.ceil(score.bars / size)).map((i) => i * size);
  }
  const starts = [0];
  let used = 0;
  placesPerBar(score).forEach((places, bar) => {
    if (used && used + places > columns) {
      starts.push(bar);
      used = 0;
    }
    used += places;
  });
  return starts;
}

const sameTuplet = (a, b) => a.bar === b.bar && !!a.tuplet && !!b.tuplet && a.tuplet.join() === b.tuplet.join();

// The tuplets of a voice, as [first, last, the time they take, the number over them], the
// last two counted in the tuplet's shortest value. Only each note's length is known, so a
// tuplet fills the beat it starts in if notes of its kind reach that far, and otherwise
// ends as soon as it can.
function tupletsOf(events, beat) {
  const out = [];
  for (let i = 0; i < events.length; i++) {
    const { tuplet, at } = events[i];
    if (!tuplet || !tuplet[1] || tuplet[0] < 2 || isTremolo(events[i])) continue;
    const beatEnd = (Math.floor(at / beat) + 1) * beat;
    let shortest = Infinity;
    let best = null;
    for (let k = i; k < events.length && (k === i || sameTuplet(events[k - 1], events[k])); k++) {
      const end = Math.round(events[k].at + events[k].ticks);
      shortest = Math.min(shortest, RM.valueTicks(events[k].duration, 0));
      const written = Math.round(((end - at) * tuplet[0]) / tuplet[1]);
      const count = written / shortest;
      const isWhole = Number.isInteger(count) && count % tuplet[0] === 0;
      if (isWhole && (!best || end <= beatEnd)) best = { last: k, count };
      if (end >= beatEnd && best) break;
    }
    if (!best) continue;
    const allSame = events.slice(i, best.last + 1).every((e) => !e.dots && e.duration === events[i].duration);
    const number = allSame ? best.count : tuplet[0];
    out.push([i, best.last, (number * tuplet[1]) / tuplet[0], number]);
    i = best.last;
  }
  return out;
}

// Two notes that take turns are each written with the length of both.
const isTremolo = (e) => !!e.tuplet && e.tuplet[0] === 2 && e.tuplet[1] === 1;

// What spans the notes of one voice, by their places in `events`.
function marksOf(score, events, all) {
  const first = all.indexOf(events[0]);
  const inside = (spans) => N.clipSpans(spans, first, first + events.length - 1);
  const barlines = helpers.indicesWhere(events, (e, i) => i < events.length - 1 && events[i + 1].bar !== e.bar);
  const values = events.map(({ duration, dots, rest, skip, ticks }) => ({ duration, dots, rest: rest || skip, ticks }));
  const tuplets = tupletsOf(events, RM.metre(score.metre).beat);
  return {
    barlines,
    beams: RM.barBeams({ timeSignature: score.metre, events: values, barlines }),
    ...(tuplets.length ? { tuplets } : {}),
    slurs: inside(reading.slurs(all)),
    hairpins: inside(reading.hairpins(all)),
  };
}

function columnOf(e, { before, marked, text, isTimed }) {
  if (e.skip) return { gap: "blank", ticks: e.ticks, ...(isTimed && { at: e.at }), ...(e.clef && { clef: e.clef }) };
  const column = (e.notes.length ? e.notes : [M.spelled("B", 0, 4)]).map((n) => ({ ...n, duration: e.duration, dots: e.dots }));
  const [head] = column;
  if (e.rest) head.rest = true;
  ["ornament", "dynamic", "tremolo", "tremoloPair", "arpeggio", "clef"].forEach((f) => { if (e[f]) head[f] = e[f]; });
  if (e.articulations) head.articulation = e.articulations;
  if (e.graces) head.grace = { notes: e.graces };
  if (e.tie) column.forEach((n) => { n.tieToNext = true; });
  else if (e.ties) Object.assign(head, { tieToNext: true, ties: e.ties });
  const carried = e.carried || (before && before.bar < e.bar && tiedInto(before, e));
  if (carried && carried.length) head.tiedFrom = carried;
  if (isTremolo(e)) head.isHalved = true;
  if (isTimed) head.at = e.at;
  if (marked) head.mark = true;
  if (text) head.text = text;
  return column.length === 1 ? head : column;
}

// Which notes of an event are tied to it from the one before.
const tiedInto = (before, e) => helpers.indicesWhere(e.notes, (n) =>
  before.notes.some((m, k) => (before.tie || (before.ties && before.ties.includes(k))) && M.sameSpelling(m, n)));

function staveSpec(score, part, from, to, { marked = [], texts = [] }) {
  const lines = part.voices.map((all) => ({ all, events: inBars(all, from, to) }))
    .filter(({ events }, v) => !v || events.some((e) => !e.skip));
  const isTop = part === score.parts[0];
  const start = from * score.barTicks;
  const clef = part.line.reduce((now, e) => (e.clef && e.at <= start ? e.clef : now), part.clef);
  const textAt = (e, next) => (isTop ? texts.filter((t) => t.at >= e.at && t.at < next).map((t) => t.text).join(" ") : "");
  const voices = lines.map(({ all, events }, v) => events.map((e, i) => {
    const { clef: change, ...rest } = e;
    return columnOf(i || !change ? e : rest, {
      before: i ? null : all[all.indexOf(e) - 1], marked: marked.includes(e), isTimed: lines.length > 1,
      text: v ? "" : textAt(e, events[i + 1] ? events[i + 1].at : to * score.barTicks),
    });
  }));
  const [marks, ...lower] = lines.map(({ all, events }) => marksOf(score, events, all));
  return {
    name: part.instrument.label, clef,
    keySignature: part.sig ? M.keySignature(majorWith(part.sig), "major") : null,
    ...(from ? { metre: score.metre, ...(isTop && { barNumber: from + 1 }) } : { timeSignature: score.metre }),
    accidentals: "bar",
    ...marks,
    ...(to === score.bars ? { endBar: "none" } : {}),
    ...(lower.length ? { voices, lower } : { notes: voices[0] }),
  };
}

/** @param {{ marked?: any[], texts?: any[], columns?: number, perLine?: number }} [options] */
function systems(score, options = {}) {
  const starts = lineStarts(score, options.columns, options.perLine);
  const isKeyboard = score.parts.length === 2 && score.parts[0].instrument.label === score.parts[1].instrument.label;
  return starts.map((from, i) => ({
    staves: score.parts.map((p) => staveSpec(score, p, from, starts[i + 1] ?? score.bars, options)),
    ...(score.kind === "piano" || isKeyboard ? { brace: true } : {}),
  }));
}

function placeOf(score, event, options = {}) {
  const starts = lineStarts(score, options.columns, options.perLine);
  const system = starts.filter((from) => from <= event.bar).length - 1;
  const stave = score.parts.findIndex((p) => p.line.includes(event));
  const column = inBars(score.parts[stave].line, starts[system], starts[system + 1] ?? score.bars).indexOf(event);
  return [system, stave, 0, column];
}

const html = (specs, label = "Score") => `<div class="full-score" tabindex="0" role="region" aria-label="${label}">${specs.map(helpers.staffBlock).join("")}</div>`;

const api = { systems, placeOf, placesPerBar, html };

export default api;
