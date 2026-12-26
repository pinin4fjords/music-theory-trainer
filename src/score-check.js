/* score-check.js - reads lines of music the learner has written over a given harmony: a solo
 * over an accompaniment, two violins over a figured bass, or the hands of a keyboard piece.
 *
 * check(spec, model) grades a score-editor.js answer, and returns { correct, marks, message,
 * hint, hintMarks } as staff-check.js does, with the `diagnostics` behind them and in `found` the
 * decoration the learner wrote. Any line that keeps to the harmony is right. What is only a matter of
 * style is advice, told with an answer that is right. `spec` is
 * { check: "lines", home, bars, chords, bass?, lines, needs?, isStrict?, style? }:
 *   chords   in order, { from, to, notes, label }: when each sounds, in ticks from the start
 *   bass     the given bass, as a rhythm-model.js model
 *   lines    from the top, { name, instrument, low, high, limits, isSung? }, as melody-check.js
 *            has them. `isSung` asks for a line without awkward leaps
 *   needs    { suspensions, others }: how much decoration the task asks for
 *   isStrict  whether 5ths and octaves in a row are a fault, or only worth a remark
 *   style    "trio" for the advice that goes with a trio sonata
 *
 * Marks are { lines }, with setMarks()'s marks for each line. Faults are told in stages: the bars, what is written,
 * how it fits the harmony, then the rest.
 *
 * Default export: the module's API object.
 *   check(spec, model)
 *   diagnose(spec, model)   { diagnostics, found } at every stage at once, for lines that may be unfinished
 *   describeFound(found, opening?)
 *   SUSPENSIONS             the kinds of decoration that count as one
 */
import M from "./music.js";
import RM from "./rhythm-model.js";
import VL from "./voice-leading.js";
import melodyCheck from "./melody-check.js";
import stagedMarks from "./staged-marks.js";

const midi = M.spelledToMidi;
const { holds } = VL;
const lastOf = (list) => list[list.length - 1];
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

// --- Decoration -------------------------------------------------------------------

const [LEAP, STEP] = [2, 1];
// How a line moves between two notes: 0 for a repeat, 1 or -1 for a step, 2 or -2 for a leap.
function moveOf(a, b) {
  const [places, semitones] = [M.diatonic(b) - M.diatonic(a), midi(b) - midi(a)];
  if (semitones === 0) return 0;
  return Math.sign(semitones) * (Math.abs(semitones) <= 2 || Math.abs(places) === 1 ? STEP : LEAP);
}
const isStep = (move) => Math.abs(move) === STEP;
// A piano can't tell B♭ from A♯, so a note counts by its sound here.
const fits = (chord, note) => holds(chord, note) || chord.notes.some((n) => M.soundsAs(n, note));

const chordAt = (chords, t) => chords.find((c) => c.from <= t && c.to > t);
// A line with a note repeated over one chord as a single note, which `first` and `last` stand for.
function withoutRepeats(chords, line) {
  const list = [];
  line.forEach((n) => {
    const before = lastOf(list);
    if (n.after && midi(before.note) === midi(n.note) && chordAt(chords, before.to - 1) === chordAt(chords, n.from)) Object.assign(before, { last: n, to: n.to });
    else list.push({ note: n.note, from: n.from, to: n.to, after: n.after ? before : null, first: n, last: n });
  });
  return list;
}

// The note that two others, one of them this, circle before it comes back, as F and D do in E F D E.
function circledBy(line, i) {
  const start = [i - 1, i - 2].find((k) => {
    const [a, x, y, b] = line.slice(Math.max(k, 0), k + 4);
    return k >= 0 && b && x.after === a && y.after === x && b.after === y && M.sameSpelling(a.note, b.note)
      && isStep(moveOf(a.note, x.note)) && isStep(moveOf(y.note, b.note)) && Math.abs(moveOf(x.note, y.note)) === LEAP;
  });
  return start === undefined ? null : line[start];
}

function kindOf(chords, line, i, metre) {
  const { note, from, to, after, first } = line[i];
  const under = chords.filter((c) => c.from < to && c.to > from);
  if (!under.length || under.every((c) => fits(c, note))) return undefined;
  const following = (n, k) => (n && line[k] && line[k].after === n ? line[k] : null);
  const next = following(line[i], i + 1);
  const later = following(next, i + 2);
  const at = (n) => chordAt(chords, n.from);
  // A note in a bar too many has no chord under it.
  const isInChord = (n) => !!n && !!at(n) && fits(at(n), n.note);
  const into = after ? moveOf(after.note, note) : null;
  const out = next ? moveOf(note, next.note) : null;
  const resolves = isStep(out) && isInChord(next);
  const heldFrom = () => {
    // Another note may come first, as D or A does between C and B over G major.
    const isDecorated = later && isInChord(later) && at(later) === lastOf(under) && moveOf(note, later.note) === -STEP;
    if (isDecorated) return "suspension";
    return resolves ? (out < 0 ? "suspension" : "retardation") : null;
  };
  if (fits(under[0], note)) return heldFrom();
  if (under.length > 1) return fits(under[1], note) ? "anticipation" : null;
  if (from === under[0].from && into === 0 && isInChord(after)) return heldFrom();
  const circled = circledBy(line, i);
  if (isInChord(circled)) return "auxiliary note";
  if (isStep(into) && isStep(out)) return M.sameSpelling(after.note, next.note) || into !== out ? "auxiliary note" : melodyCheck.isStrong(first, metre) ? "accented passing note" : "passing note";
  if (out === 0 && isInChord(next)) return "anticipation";
  if (resolves && into !== 0) return first.start % metre.beat === 0 && (!after || fits(chordAt(chords, after.to - 1), after.note)) ? "appoggiatura" : "decorating note";
  // Left by leap the other way, or the same way with a step back.
  const turnsBack = later && isStep(moveOf(next.note, later.note)) && moveOf(next.note, later.note) * into < 0;
  if (isStep(into) && isInChord(next) && (into * out < 0 || turnsBack)) return "changing note";
  return null;
}

// More notes in a row than this outside the harmony leave it behind, even by step.
const MOST_IN_ROW = 3;

// What each note is that the harmony does not hold, as { note, next, kind, chord }: `chord` is the first it clashes with, and
// `kind` is null where nothing explains it.
function readDecoration(chords, line, metre) {
  const notes = withoutRepeats(chords, line);
  let row = 0;
  return notes.flatMap((n, i) => {
    const kind = kindOf(chords, notes, i, metre);
    row = kind === undefined ? 0 : n.after ? row + 1 : 1;
    return kind === undefined ? [] : [{ note: n.first, next: notes[i + 1] && notes[i + 1].first, kind: row > MOST_IN_ROW ? null : kind,
      chord: chords.find((c) => c.from < n.to && c.to > n.from && !fits(c, n.note)) }];
  });
}
const SUSPENSIONS = ["suspension", "retardation"];

// --- Reading ----------------------------------------------------------------------

function read(spec, model, options = {}) {
  const { bar } = RM.metre(model.timeSignature);
  return melodyCheck.readLine({ phrases: [], home: spec.home, ...options }, model)
    .map((n) => Object.assign(n, { from: n.bar * bar + n.start, to: n.bar * bar + n.start + n.ticks }));
}

const error = (rule, stage, line, at, text, mark) => ({ rule, level: "error", stage, line, at, text, mark });
const advice = (rule, text) => ({ rule, level: "advice", stage: "style", at: [], text });
const barOf = ({ bar }) => `bar ${bar + 1}`;

function fitOf(_, { decoration, own, where }, l) {
  return decoration.filter(({ note, next, kind }) => !kind && (own(note) || (next && own(next)))).map(({ note, chord }) => {
    const text = `${M.spelledName(note.note)} in ${barOf(note)}${where} is not in ${chord.label} (${chord.notes.map((n) => M.spelledName(n)).join("-")}), and nothing explains it as decoration. Reach it and leave it by step, or choose a note of the chord.`;
    return error("clash", "fit", l, [note.at], text, `does not fit ${chord.label}`);
  });
}

function closeOf(spec, { line, own, where }, l) {
  const end = lastOf(line);
  const chord = lastOf(spec.chords);
  if (!end || end.until < spec.bars - 1) return [error("no-close", "rest", l, [], `The music${where} needs a note to close on in bar ${spec.bars}.`, "")];
  return own(end) && !fits(chord, end.note)
    ? [error("no-close", "rest", l, [end.at], `The last note${where}, ${M.spelledName(end.note)}, is not in the final chord, ${chord.label}, so the music does not close.`, "does not close")] : [];
}

// Bars with nothing in them, a fault where they are most of what there was to write.
function silenceOf(spec, { line, own, where }, l) {
  const bars = Array.from({ length: spec.bars }, (_, b) => b);
  const sounds = (list, b) => list.some(({ bar, until }) => bar <= b && b <= until);
  const silent = bars.filter((b) => !sounds(line, b));
  const toWrite = bars.filter((b) => !sounds(line.filter((n) => !own(n)), b));
  if (!silent.length) return [];
  const text = `There is nothing to hear${where} in ${melodyCheck.placesOf(silent)}.`;
  return [silent.length > toWrite.length / 2 ? error("silent", "written", l, [], `${text} Write something in more of them.`, "") : advice("silent-bar", text)];
}

// 5ths or octaves in a row between two lines, the lower one first, as the notes they arrive on.
function inRow(lower, upper) {
  const times = [...new Set([...lower, ...upper].map(({ from }) => from))].sort((a, b) => a - b);
  const at = (line, t) => line.find((n) => n.from <= t && n.to > t);
  const pairs = times.map((t) => [at(lower, t), at(upper, t)]);
  return pairs.slice(1).flatMap((to, i) => {
    const from = pairs[i];
    if (![...from, ...to].every(Boolean) || to.some((n, k) => n.after !== from[k])) return [];
    const [before, now] = [from, to].map((pair) => pair.map(({ note }) => note));
    if (!M.consecutives(before, now).length) return [];
    const isParallel = (midi(now[0]) - midi(before[0])) * (midi(now[1]) - midi(before[1])) > 0;
    return [{ from, to, isParallel, interval: (midi(now[1]) - midi(now[0])) % 12 ? "5ths" : midi(now[1]) === midi(now[0]) ? "unisons" : "octaves" }];
  });
}

function parallelsOf(spec, parts) {
  const names = [...spec.lines.map(({ name }) => name), "bass"];
  const all = parts.concat(spec.bass ? [{ line: read(spec, spec.bass), own: () => false }] : []);
  return all.flatMap((upper, u) => all.slice(u + 1).flatMap((lower, k) => inRow(lower.line, upper.line)
    .filter(({ from, to }) => [from, to].some((pair) => lower.own(pair[0]) || upper.own(pair[1])))
    .map(({ to, isParallel, interval }) => {
      const where = `between the ${names[u]} and the ${names[u + 1 + k]}, arriving in ${barOf(to[1])}`;
      if (!spec.isStrict || !isParallel) return advice("parallels", `There are ${interval} in a row ${where}. Moving one part another way would keep the two more independent.`);
      return error("parallels", "rest", u, [to[1].at], `There are parallel (consecutive) ${interval} ${where}. Move one of the parts another way.`, `parallel ${interval}`);
    })));
}

function needsOf({ needs }, found) {
  if (!needs) return [];
  const suspensions = found.filter(({ kind }) => SUSPENSIONS.includes(kind)).length;
  const others = found.length - suspensions;
  const short = [
    suspensions < needs.suspensions && `${plural(needs.suspensions, "suspension")} (you have ${suspensions})`,
    others < needs.others && `${plural(needs.others, "other decorating note")} (you have ${others})`,
  ].filter(Boolean);
  return short.length ? [error("too-plain", "rest", 0, [], `The passage needs at least ${M.andList(short)}.`, "")] : [];
}

// --- Style ------------------------------------------------------------------------

const rhythmOf = ({ line, own }) => line.filter(own).map(({ from, ticks }) => `${from}:${ticks}`).join();

const FEWEST_PITCHES = 3;
const BARS_TO_VARY = 4;

function styleOf(spec, parts, model, found) {
  const list = parts.flatMap(({ line, own, where }, l) => {
    const moves = line.filter((n) => own(n) && n.after);
    const hard = spec.lines[l].isSung && moves.find((n) => melodyCheck.awkwardLeap(n.after.note, n.note));
    const misspelt = line.find((n) => own(n) && !spec.chords.some((c) => c.from < n.to && c.to > n.from && holds(c, n.note)) && spec.chords.some((c) => c.from < n.to && c.to > n.from && fits(c, n.note)));
    const chord = misspelt && spec.chords.find((c) => c.from < misspelt.to && c.to > misspelt.from && fits(c, misspelt.note));
    const mine = line.filter(own);
    const isStuck = spec.lines[l].isSung && mine.length && lastOf(mine).bar - mine[0].bar >= BARS_TO_VARY && new Set(mine.map(({ note }) => midi(note))).size < FEWEST_PITCHES;
    return [
      misspelt && advice("misspelt", `${M.spelledName(misspelt.note)} in ${barOf(misspelt)}${where} sounds right, but in ${chord.label} it is written ${M.spelledName(chord.notes.find((n) => M.soundsAs(n, misspelt.note)))}.`),
      hard && advice("hard-leap", `${M.spelledName(hard.after.note)} to ${M.spelledName(hard.note)} in ${barOf(hard)}${where} is ${melodyCheck.awkwardLeap(hard.after.note, hard.note)}. A smaller one, or a note in between, would be smoother.`),
      isStuck && advice("few-notes", `The music you wrote${where} keeps to two notes. A line that travels further would be more interesting.`),
      !RM.checkGrouping(model.lines[l]).correct && advice("grouping", melodyCheck.GROUPING),
    ];
  });
  if (spec.style === "trio") {
    if (rhythmOf(parts[0]) === rhythmOf(parts[1])) list.push(advice("one-rhythm", "The two violins move in the same rhythm throughout. Letting one move while the other holds would make them sound like a conversation."));
    if (!found.some(({ kind }) => SUSPENSIONS.includes(kind))) list.push(advice("no-suspension", "There is no suspension yet. One violin holding a note while the other moves on is typical of this style."));
  }
  return list.filter(Boolean);
}

// --- Marking ----------------------------------------------------------------------

const MOST_ADVICE = 3;
const MOST_FAULTS = 2;
const STAGES = ["written", "fit", "rest"];

/** The decoration in `found`, in a sentence, or "" if there is none. */
function describeFound(found, opening = "Your decoration:") {
  if (!found.length) return "";
  const kinds = [...new Set(found.map(({ kind }) => kind))];
  const list = kinds.map((kind) => {
    const bars = [...new Set(found.filter((f) => f.kind === kind).map(({ note }) => note.bar + 1))];
    return `${plural(found.filter((f) => f.kind === kind).length, kind)} (bar${bars.length > 1 ? "s" : ""} ${M.andList(bars.map(String))})`;
  });
  return `${opening} ${M.andList(list)}.`;
}

const blank = (spec) => spec.lines.map(() => ({ columns: {} }));

function diagnose(spec, model) {
  const metre = RM.metre(model.timeSignature);
  const parts = model.lines.map((written, l) => {
    const line = read(spec, written);
    return { line, own: (n) => written.editable[n.at], decoration: readDecoration(spec.chords, line, metre), where: spec.lines.length > 1 ? ` in the ${spec.lines[l].name}` : "" };
  });
  const found = parts.flatMap(({ decoration, own }) => decoration.filter(({ note, kind }) => kind && own(note)));
  const each = (fn) => parts.flatMap((part, l) => fn(spec, part, l));
  const diagnostics = [
    ...each((_, { line }, l) => melodyCheck.written({ ...spec.lines[l], own: model.lines[l].editable }, line)
      .map((d) => ({ ...d, line: l, text: spec.lines.length > 1 ? `${M.capitalise(spec.lines[l].name)}: ${d.text}` : d.text }))),
    ...each(silenceOf),
    ...each(fitOf),
    ...each(closeOf),
    ...needsOf(spec, found),
    ...parallelsOf(spec, parts),
    ...styleOf(spec, parts, model, found),
  ];
  return { diagnostics, found };
}

function check(spec, model) {
  const short = model.lines.map((line) => melodyCheck.barsFault(spec, line));
  const at = short.findIndex(Boolean);
  if (at >= 0) {
    const only = (key) => ({ lines: blank(spec).map((none, l) => (l === at ? short[at][key] : none)) });
    const say = (text) => (spec.lines.length > 1 ? `${M.capitalise(spec.lines[at].name)}: ${text}` : text);
    return { correct: false, marks: only("marks"), hintMarks: only("hintMarks"), message: say(short[at].message), hint: say(short[at].hint), diagnostics: [], found: [] };
  }
  const { diagnostics, found } = diagnose(spec, model);
  const errors = diagnostics.filter(({ level }) => level === "error");
  const stage = STAGES.map((name) => errors.filter((d) => d.stage === name)).find((list) => list.length);
  if (!stage) {
    const remarks = diagnostics.slice(0, MOST_ADVICE).map(({ text }) => text);
    return { correct: true, marks: { lines: blank(spec) }, hintMarks: { lines: blank(spec) }, message: [describeFound(found), ...remarks].filter(Boolean).join(" "), hint: "", diagnostics, found };
  }
  const marks = { lines: blank(spec).map((_, l) => ({ columns: Object.fromEntries(stage.filter((d) => d.line === l).flatMap((d) => d.at.map((i) => [i, d.mark]))) })) };
  const message = stage.slice(0, MOST_FAULTS).map(({ text }) => text).join(" ") + stagedMarks.moreOf(stage, MOST_FAULTS);
  return { correct: false, marks, hintMarks: marks, message, hint: message, diagnostics, found };
}

const api = { SUSPENSIONS, check, diagnose, describeFound };

export default api;
