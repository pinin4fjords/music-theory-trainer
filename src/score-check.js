// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* score-check.js - reads lines of music the learner has written over a given harmony: a solo
 * over an accompaniment, two violins over a figured bass, or the hands of a keyboard piece.
 *
 * check(spec, model) grades a score-editor.js answer, and returns { correct, marks, message,
 * hint, hintMarks } as staff-check.js does, with the `diagnostics` behind them and in `found` the
 * decoration the learner wrote. Any line that keeps to the harmony is right. What is only a matter of
 * style is advice, told with an answer that is right. `spec` is
 * { check: "lines", home, bars, chords, menu?, closes?, cadence?, bass?, lines, needs?, isStrict?, style? }:
 *   chords   in order, { from, to, notes, label }: when each sounds, in ticks from the start
 *   menu     where the learner chooses the harmony, the chords there are, { notes, label, need, tends? }. The chords
 *            are then one reading of the music, and any other that explains it will do (see harmony-reading.js)
 *   closes   other chords that may take the place of the last
 *   cadence  the dominant chord to close with, { notes, label }, where the task asks for a perfect cadence
 *   bass     the given bass, as a rhythm-model.js model
 *   lines    from the top, { name, instrument, low, high, limits, isSung?, isHand? }, as melody-check.js
 *            has them. `isSung` asks for a line without awkward leaps, and `isHand` allows several notes at a
 *            time: its line is then the top of the chords if it is sung, or the bottom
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
import harmonyReading from "./harmony-reading.js";
import stagedMarks from "./staged-marks.js";

const midi = M.spelledToMidi;
const { holds, fits } = VL;
const { during } = harmonyReading;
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

const chordAt = (chords, t) => chords.find((c) => c.from <= t && c.to > t);
// A line with a note repeated over one chord as a single note, which `first` and `last` stand for.
function withoutRepeats(chords, line) {
  const list = [];
  line.forEach((n) => {
    const before = lastOf(list);
    if (before && n.after && midi(before.note) === midi(n.note) && chordAt(chords, before.to - 1) === chordAt(chords, n.from)) Object.assign(before, { last: n, to: n.to });
    else list.push({ note: n.note, from: n.from, to: n.to, after: (n.after && before) || null, first: n, last: n });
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

// What one of the `notes` is, if the harmony does not hold it, as { note, next, kind, chord }: `chord` is the first it
// clashes with, and `kind` is null where nothing explains it.
function readNote(chords, notes, i, metre) {
  const n = notes[i];
  const kind = kindOf(chords, notes, i, metre);
  if (kind === undefined) return null;
  let row = 1;
  for (let k = i; notes[k].after && k && row <= MOST_IN_ROW && kindOf(chords, notes, k - 1, metre) !== undefined; k -= 1) row += 1;
  return { note: n.first, next: notes[i + 1] && notes[i + 1].first, kind: row > MOST_IN_ROW ? null : kind,
    chord: chords.find((c) => during(c)(n) && !fits(c, n.note)) };
}
const SUSPENSIONS = ["suspension", "retardation"];

// How far either side of a note its own part is followed, to see how it is reached and left.
const FOLLOWED = 8;
// The note of a chord that goes on from another most smoothly: the nearest, or the lower of two.
const nearest = (notes, from) => notes.reduce((a, b) => (Math.abs(midi(b) - midi(from)) < Math.abs(midi(a) - midi(from)) ? b : a));
function partOf(line, i, note) {
  const own = [{ ...line[i], note }];
  for (let k = i; k > i - FOLLOWED && line[k].after; k -= 1) own.unshift({ ...line[k - 1], note: nearest(line[k - 1].notes, own[0].note) });
  for (let k = i + 1; k <= i + FOLLOWED && line[k] && line[k].after; k += 1) own.push({ ...line[k], note: nearest(line[k].notes, lastOf(own).note) });
  own.forEach((n, k) => { n.after = k ? own[k - 1] : null; });
  return own;
}

// The parts that the notes of a line are in, as { line, at? }. A line of single notes is one part. In chords,
// each note has its own, and `at` is the chord it is read in.
function partsOf(line) {
  if (line.every(({ notes }) => notes.length === 1)) return [{ line }];
  return line.flatMap((at, i) => M.byPitch(at.notes).map((note) => ({ at, line: partOf(line, i, note) })));
}

// Three neighbours at once are a cluster, not a chord with a note of decoration.
const isCluster = ({ notes }) => { const at = notes.map(M.diatonic); return at.some((d) => at.includes(d + 1) && at.includes(d + 2)); };
// Nor does decoration leave by leap from within a chord: that is a part breaking off.
const isLoose = (at, kind) => at.notes.length > 1 && (kind === "changing note" || isCluster(at));
const decorationOf = (chords, parts, metre) => parts.flatMap(({ line, at }) => {
  if (at && chords.filter(during(at)).every((c) => fits(c, line.find((n) => n.at === at.at).note))) return [];
  const notes = withoutRepeats(chords, line);
  if (!at) return notes.map((_, i) => readNote(chords, notes, i, metre)).filter(Boolean);
  const i = notes.findIndex(({ first }) => first.at === at.at);
  const found = i < 0 ? null : readNote(chords, notes, i, metre);
  return found ? [isLoose(at, found.kind) ? { ...found, kind: null } : found] : [];
});

// --- Reading ----------------------------------------------------------------------

function read(spec, model, options = {}) {
  const { bar } = RM.metre(model.timeSignature);
  return melodyCheck.readLine({ phrases: [], home: spec.home, ...options }, model)
    .map((n) => Object.assign(n, { from: n.bar * bar + n.start, to: n.bar * bar + n.start + n.ticks }));
}

const error = (rule, stage, line, at, text, mark) => ({ rule, level: "error", stage, line, at, text, mark });
const advice = (rule, text) => ({ rule, level: "advice", stage: "style", at: [], text });
const barOf = ({ bar }) => `bar ${bar + 1}`;

const isUnexplained = (own) => ({ note, next, kind }) => !kind && (own(note) || (!!next && own(next)));
const spelt = ({ notes }) => notes.map((n) => M.spelledName(n)).join("-");

function fitOf({ menu }, { decoration, own, where }, l) {
  return decoration.filter(isUnexplained(own)).map(({ note, chord }) => {
    const text = menu
      ? `${M.spelledName(note.note)} in ${barOf(note)}${where} makes no chord with the notes around it. The nearest is ${chord.label} (${spelt(chord)}), and nothing explains it there as decoration. Reach it and leave it by step, or choose a note of a chord that fits both hands.`
      : `${M.spelledName(note.note)} in ${barOf(note)}${where} is not in ${chord.label} (${spelt(chord)}), and nothing explains it as decoration. Reach it and leave it by step, or choose a note of the chord.`;
    return error("clash", "fit", l, [note.at], text, `does not fit ${chord.label}`);
  });
}

function closeOf(spec, { line, own, where }, l) {
  const end = lastOf(line);
  const chord = lastOf(spec.chords);
  if (!end || end.until < spec.bars - 1) return [error("no-close", "rest", l, [], `The music${where} needs a note to close on in bar ${spec.bars}.`, "")];
  const outside = end.notes.find((n) => !fits(chord, n));
  const what = outside && (end.notes.length > 1 ? `chord${where} has ${M.spelledName(outside)}, which` : `note${where}, ${M.spelledName(outside)},`);
  return own(end) && outside
    ? [error("no-close", "rest", l, [end.at], `The last ${what} is not in the final chord, ${chord.label}, so the music does not close.`, "does not close")] : [];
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

const lowestIn = (notes, stretch) => M.byPitch(notes.filter(during(stretch)).flatMap((n) => n.notes))[0];

// What is missing from the perfect cadence, if the task asks for one: "chord" where the dominant is not heard just before
// the key chord, in the last two bars, "close" where the key chord is not in root position, "bass" where only the dominant is not, or "".
function cadenceFault({ cadence, bars }, chords, lines, { bar, beat }) {
  if (!cadence) return "";
  const tonic = lastOf(chords);
  const isTonic = (c) => c.notes.every((n) => holds(tonic, n));
  const at = chords.map(isTonic).lastIndexOf(false);
  const before = chords[at];
  if (!before || before.from < (bars - 2) * bar || ![0, 1].every((i) => M.sameName(before.notes[i], cadence.notes[i]))) return "chord";
  const all = lines.flatMap(({ line }) => line);
  const heard = all.filter(during(before)).flatMap(({ notes }) => notes);
  const [root, leading, ...others] = cadence.notes.map((c) => heard.some((n) => M.soundsAs(n, c)));
  if (!leading && !(root && others.some(Boolean))) return "chord";
  // A broken chord has its bass note somewhere in it.
  const isOver = (note, ...stretches) => stretches.some((stretch) => { const low = lowestIn(all, stretch); return !!low && M.soundsAs(low, note); });
  const { from, to } = before;
  if (!isOver(tonic.notes[0], { from: to, to: tonic.to }, { from: to, to: to + beat })) return "close";
  return isOver(cadence.notes[0], before, { from: Math.max(from, to - beat), to }) ? "" : "bass";
}

function cadenceOf(spec, chords, lines, metre) {
  const fault = cadenceFault(spec, chords, lines, metre);
  if (!fault) return [];
  const { cadence, home } = spec;
  const tonic = lastOf(chords);
  const [root, leading] = cadence.notes.map((n) => M.spelledName(n));
  if (fault === "bass") return [advice("weak-cadence", `The perfect cadence would be firmer with ${cadence.label} in root position: put ${root} in the bass.`)];
  return [error("no-cadence", "rest", 0, [], fault === "close"
    ? `The last chord, ${tonic.label}, is not in root position, so the cadence does not close the music. Put ${M.spelledName(tonic.notes[0])} in the bass.`
    : `The last two bars do not make a perfect cadence yet. Go from ${cadence.label} (${spelt(cadence)}) to ${tonic.label}, and let its 3rd, ${leading}, be heard. It is the leading note of ${home.label}.`, "")];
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
const WIDEST = 16; // semitones a hand can stretch, a major 10th
const spanOf = (notes) => { const heard = notes.map(midi); return Math.max(...heard) - Math.min(...heard); };

// Whether a hand has no more than half as much in the bars the learner wrote as in the others, leaving out the last,
// where the music comes to rest.
function isSparse({ bars }, line, own) {
  const rate = (list, count) => (count ? list.length / count : 0);
  const given = line.filter((n) => !own(n));
  const givenBars = new Set(given.map(({ bar }) => bar)).size;
  const [before, mine] = [[given, givenBars], [line.filter((n) => own(n) && n.bar < bars - 1), bars - 1 - givenBars]];
  const heads = (list) => list.flatMap(({ notes }) => notes);
  return rate(mine[0], mine[1]) <= rate(before[0], before[1]) / 2 && rate(heads(mine[0]), mine[1]) <= rate(heads(before[0]), before[1]) / 2;
}

const MOSTLY = 3 / 4;
// Whether a hand mostly copies the other in another octave: the outer notes of what it plays are those of the other too.
// Two hands that share the notes of a chord in another order do not.
function isShadow(line, own, other) {
  const outer = (notes) => { const sorted = M.byPitch(notes); return [sorted[0], lastOf(sorted)]; };
  const mine = line.filter(own);
  const copied = mine.filter((n) => {
    const beside = other.line.find(during({ from: n.from, to: n.from + 1 }));
    return beside && outer(n.notes).every((a, i) => M.soundsAs(a, outer(beside.notes)[i]));
  });
  return mine.length > 0 && copied.length >= mine.length * MOSTLY;
}

function styleOf(spec, parts, model, found) {
  const list = parts.flatMap(({ line, own, where }, l) => {
    const moves = line.filter((n) => own(n) && n.after);
    const { isSung, isHand } = spec.lines[l];
    // A hand leaps where a voice can't.
    const hard = isSung && !isHand && moves.find((n) => melodyCheck.awkwardLeap(n.after.note, n.note));
    const mine = line.filter(own);
    const under = (n) => spec.chords.filter(during(n));
    const misspelt = mine.flatMap((n) => n.notes.map((note) => ({ ...n, note }))).find((n) => !under(n).some((c) => holds(c, n.note)) && under(n).some((c) => fits(c, n.note)));
    const chord = misspelt && under(misspelt).find((c) => fits(c, misspelt.note));
    const wide = isHand && mine.find(({ notes }) => spanOf(notes) > WIDEST);
    const isStuck = isSung && mine.length && lastOf(mine).bar - mine[0].bar >= BARS_TO_VARY && new Set(mine.map(({ note }) => midi(note))).size < FEWEST_PITCHES;
    return [
      misspelt && advice("misspelt", `${M.spelledName(misspelt.note)} in ${barOf(misspelt)}${where} sounds right, but in ${chord.label} it is written ${M.spelledName(chord.notes.find((n) => M.soundsAs(n, misspelt.note)))}.`),
      hard && advice("hard-leap", `${M.spelledName(hard.after.note)} to ${M.spelledName(hard.note)} in ${barOf(hard)}${where} is ${melodyCheck.awkwardLeap(hard.after.note, hard.note)}. A smaller one, or a note in between, would be smoother.`),
      wide && advice("stretch", `The chord in ${barOf(wide)}${where} is wider than a 10th, which is more than most hands can stretch. Bring its notes closer together, or play them one after another.`),
      isHand && isSparse(spec, line, own) && advice("sparse", `The music you wrote${where} has far fewer notes than its opening. Keeping its movement going would keep the style.`),
      isHand && isShadow(line, own, parts[1 - l]) && advice("shadow", `Most of what you wrote${where} doubles the other hand. A line of its own would add more.`),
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

// The spec with the one of its closing chords that the last notes are in, if any.
function withClose(spec, lines) {
  const last = lastOf(spec.chords);
  const ends = lines.flatMap(({ line }) => (line.length ? lastOf(line).notes : []));
  const close = [last, ...spec.closes].find((c) => ends.every((n) => fits(c, n))) || last;
  return { ...spec, chords: [...spec.chords.slice(0, -1), { ...last, ...close, from: last.from, to: last.to }] };
}

// Each note as harmony-reading.js takes it.
const soundingsOf = ({ line, own }) => line.flatMap((n, i) => n.notes.map((note) => {
  const goesOn = [1, 2].map((k) => line[i + k]).filter((next, k) => next && next.after === line[i + k]);
  return { note, from: n.from, to: n.to, isGiven: !own(n), leads: goesOn.some(({ notes }) => Math.abs(moveOf(note, nearest(notes, note))) <= STEP) };
}));

function diagnose(asked, model) {
  const metre = RM.metre(model.timeSignature);
  const lines = model.lines.map((written, l) => {
    const { isHand, isSung } = asked.lines[l];
    const line = read(asked, written, isHand ? { edge: isSung ? "top" : "bottom" } : {});
    return { line, parts: partsOf(line), own: (n) => written.editable[n.at], where: asked.lines.length > 1 ? ` in the ${asked.lines[l].name}` : "" };
  });
  const start = asked.closes ? withClose(asked, lines) : asked;
  const judge = (chords) => {
    const all = lines.map(({ parts, own }) => ({ own, list: decorationOf(chords, parts, metre) }));
    // A given note that is decoration on a beat was meant as a note of the chord.
    return { faults: all.flatMap(({ own, list }) => list.filter(isUnexplained(own))).length,
      given: all.flatMap(({ own, list }) => list.filter(({ note, kind }) => !own(note) && (!kind || note.from % metre.beat === 0))).length,
      isWanted: ["", "bass"].includes(cadenceFault(asked, chords, lines, metre)) };
  };
  const chords = harmonyReading.read(start, asked.menu ? lines.flatMap(soundingsOf) : [], metre, judge);
  const spec = { ...asked, chords };
  const parts = lines.map((part) => ({ ...part, decoration: decorationOf(chords, part.parts, metre) }));
  const found = parts.flatMap(({ decoration, own }) => decoration.filter(({ note, kind }) => kind && own(note)));
  const each = (fn) => parts.flatMap((part, l) => fn(spec, part, l));
  const diagnostics = [
    ...each((_, { line }, l) => melodyCheck.written({ ...spec.lines[l], own: model.lines[l].editable }, line)
      .map((d) => ({ ...d, line: l, text: spec.lines.length > 1 ? `${M.capitalise(spec.lines[l].name)}: ${d.text}` : d.text }))),
    ...each(silenceOf),
    ...each(fitOf),
    ...each(closeOf),
    ...cadenceOf(spec, chords, parts, metre),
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
