// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* melody-check.js - reads a melody the learner has composed from an opening.
 *
 * check(spec, model) grades a staff-editor.js or melody-editor.js answer, and returns
 * { correct, marks, message, hint, hintMarks } as staff-check.js does, with the `diagnostics`
 * behind them. `correct` means only that the melody does what the task set: it has the bars,
 * stays within the instrument, and closes in the keys asked for. Everything about its style is
 * advice, told with a melody that is correct. `spec` is
 * { home, given, bars, phrases, low, high, limits, instrument, isPlanned? }:
 *   home     the melody's own key, as { key, mode, label }
 *   given    how many events, from the start, the question wrote, or in its place
 *   own      whether the learner wrote each event
 *   phrases  in order, { last, goal }: its last bar, from 0, and the key it closes in, as
 *            { key, mode, label } with, for a key the melody moves to, `sign`, the note that
 *            shows the move, `signs`, every note that would, and `certain`, whether the
 *            move can't be heard without one. A phrase
 *            with no goal may close on any note
 *   low, high  the lowest and highest places on the stave to write on
 *   players  the instruments to choose from, each { instrument, low, high, limits }. The learner's
 *            choice is model.plan.player
 *   limits   the lowest and highest notes the instrument has
 *   isPlanned  whether the learner also planned it: model.plan is then { peak, middle, speed, start,
 *            second, third }, each "" where nothing was chosen
 *
 * Faults are told in stages: the bars, then what is written, then the keys.
 *
 * Default export: the module's API object.
 *   check(spec, model)
 *   diagnose(spec, model)   the faults of a melody whose bars are right, as { rule, level, stage, at, text }
 *   everything(spec, model)  { spec, wrong, keys, style }: the same faults at every stage at once, for a
 *                           melody that may be unfinished, and the spec with the instrument it is read for.
 *                           A phrase that does not close has the `bar` it should close in
 *   readLine(spec, model)   the notes as they sound, ties joined
 *   written(spec, line)     the faults of what is written, as such a line
 *   barsFault(spec, model)  what is wrong with its bars, as a check's result, or null
 *   places(model)           each event's { bar, start, ticks }, with bars numbered from 0
 *   placesOf(numbers, word?)  "bars 1 and 2", from numbers that start at 0
 *   GROUPING                what to say of a rhythm that hides the beat
 *   strayedLeading(line, tonic)  see below
 *   awkwardLeap(from, to)   what makes a leap hard to sing, "a leap of a major 7th", or ""
 */
import M from "./music.js";
import RM from "./rhythm-model.js";

const midi = M.spelledToMidi;
const { sameName, soundsAs, nameWithSign } = M;
const name = (n) => M.spelledName(n);
const lastOf = (list) => list[list.length - 1];
const semitones = (a, b) => Math.abs(midi(b) - midi(a));
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

const OCTAVE = 12;
const WHOLE_TONE = 2;

function awkwardLeap(from, to) {
  const size = semitones(from, to);
  if (size <= WHOLE_TONE) return "";
  if (size > OCTAVE) return "a leap of more than an octave";
  const { name: interval, number, quality } = M.interval(...M.byPitch([from, to]));
  return number === 7 || !/^(perfect|major|minor)$/.test(quality) ? `a leap of ${M.aOrAn(interval)} ${interval}` : "";
}

// --- Reading the melody -----------------------------------------------------------

// Each event's bar, from 0, and its start in ticks from the bar line. They are counted from the
// bar lines written, as a semibreve rest fills a bar of any length.
function places(model) {
  const spans = RM.spans(model);
  let bar = 0;
  let begins = 0;
  return model.events.map((_, i) => {
    if (i && model.barlines.includes(i - 1)) { bar += 1; begins = spans[i][0]; }
    return { bar, start: spans[i][0] - begins, ticks: spans[i][1] - spans[i][0] };
  });
}

// Each note as it sounds, ties joined: { note, notes, meant, at, bar, until, start, ticks, after }, with
// `notes` the whole chord it is in, of which `note` is the first, or the highest or lowest if `spec.edge` is
// "top" or "bottom", `meant` the note as its key spells it, `at` its first event, `until` the bar it is held into,
// and `after` the note before it, if no rest comes between.
function readLine(spec, model) {
  const line = [];
  places(model).forEach(({ bar, start, ticks }, i) => {
    const { rest, notes } = model.events[i];
    const before = model.events[i - 1];
    if (rest) return;
    if (before && before.tie) { Object.assign(lastOf(line), { ticks: lastOf(line).ticks + ticks, until: bar }); return; }
    const note = !spec.edge ? notes[0] : spec.edge === "top" ? lastOf(M.byPitch(notes)) : M.byPitch(notes)[0];
    line.push({ note, notes, meant: inKeySpelling(note, keysAt(spec, bar)), at: i, bar, until: bar, start, ticks, after: before && !before.rest ? lastOf(line) : null });
  });
  return line;
}

const namesIn = ({ key, mode }) => (mode === "minor" ? ["naturalMinor", "melodicMinorAsc"] : ["major"]).flatMap((form) => M.scale(key, form)).map((n) => name(n));
// The keys a bar may be in: the one its phrase closes in, and the melody's own.
const keysAt = ({ phrases, home }, bar) => [phrases.find(({ last }) => bar <= last)?.goal, home].filter(Boolean);
function inKeySpelling(note, keys) {
  const known = new Set(keys.flatMap(namesIn));
  return known.has(name(note)) ? note : M.spellingsOf(midi(note)).find((n) => known.has(name(n))) || note;
}

// The second strong beat of a bar is halfway through four beats, or through 6/8.
const isStrong = ({ start }, { bar, beat, compound }) => start === 0 || (start === bar / 2 && (bar / beat === 4 || (compound && bar / beat === 2)));
const steps = (line) => line.flatMap((to) => (to.after ? [[to.after, to]] : []));

/** Where the last leading note of `line` leaps away from its key note, or -1. `line` has null for a rest. */
function strayedLeading(line, tonic) {
  const leading = M.transpose(tonic, 7, "major");
  const at = line.map((n) => !!n && sameName(n, leading)).lastIndexOf(true);
  const next = line[at + 1];
  if (at < 0 || !next || semitones(line[at], next) <= WHOLE_TONE) return -1;
  // It may reach the key note by way of the note on the other side.
  return line.slice(at + 1, at + 3).some((n) => n && sameName(n, tonic)) ? -1 : at;
}

// --- What the task set ------------------------------------------------------------

const error = (rule, stage, at, text, mark, hint = text) => ({ rule, level: "error", stage, at, text, mark, hint });
const advice = (rule, at, text) => ({ rule, level: "advice", stage: "style", at, text });

// How many notes, and how much of them on one pitch, make a melody not yet written.
const FEWEST_TO_JUDGE = 6;
const NEARLY_ALL = 3 / 4;

function written(spec, line) {
  const own = line.filter(({ at }) => (spec.own ? spec.own[at] : at >= spec.given)).flatMap((n) => n.notes.map((note) => ({ ...n, note })));
  if (!own.length) return [error("silent", "written", [], "You have written only rests so far.", "")];
  if (own.length === 1) return [error("one-note", "written", [], `You have written only one note, ${name(own[0].note)}. Add more to make a melody.`, "")];
  if (own.every(({ note }) => M.sameSpelling(note, own[0].note))) {
    return [error("one-note", "written", [], `Every note you have added is ${name(own[0].note)}. Move some of them to make a melody.`, "")];
  }
  const most = own.map(({ note }) => own.filter((other) => M.sameSpelling(other.note, note))).reduce((a, b) => (b.length > a.length ? b : a));
  if (own.length >= FEWEST_TO_JUDGE && most.length >= own.length * NEARLY_ALL) {
    return [error("one-note", "written", [], `Nearly every note you have added is ${name(most[0].note)}. Move more of them to make a melody.`, "")];
  }
  const [lowest, highest] = spec.limits.map(midi);
  // A piano writes B♭ as A♯, and a minor key may raise the note below, so one place past either end is let through.
  const beyond = own.filter(({ note }) => M.diatonic(note) < M.diatonic(spec.low) - 1 || M.diatonic(note) > M.diatonic(spec.high) + 1 || midi(note) < lowest || midi(note) > highest);
  const names = [...new Set(beyond.map(({ note }) => M.spelledNoteName(note)))];
  return beyond.length ? [error("range", "written", beyond.map(({ at }) => at),
    `${M.andList(names)} ${names.length === 1 ? "is" : "are"} out of reach here for the ${spec.instrument}. Keep between ${M.spelledNoteName(spec.low)} and ${M.spelledNoteName(spec.high)}.`,
    `out of reach for the ${spec.instrument}`)] : [];
}

const tonicOf = ({ key }) => M.parseSpelled(key, 4);
const triadOf = (goal) => M.chordTriad(tonicOf(goal), goal.mode);

function closeOf(phrase, notes) {
  const { goal } = phrase;
  const where = `bar ${phrase.last + 1}`;
  const end = lastOf(notes);
  const bar = phrase.last;
  if (!end || end.until < phrase.last) return [{ ...error("no-close", "keys", end ? [end.at] : [], `The phrase needs a note to close on in ${where}.`, "the phrase stops early"), bar }];
  const triad = triadOf(goal);
  if (triad.some((n) => sameName(n, end.note))) return [];
  const respelt = triad.find((n) => soundsAs(n, end.note));
  const text = respelt ? `The last note of ${where}, ${name(end.note)}, sounds right, but in ${goal.label} it is written ${name(respelt)}.`
    : `The last note of ${where}, ${name(end.note)}, is not in the tonic chord of ${goal.label}, so the melody does not close there.`;
  return [{ ...error("close", "keys", [end.at], text, `does not close in ${goal.label}`), bar }];
}

// Whether the phrase shows the key it moves to, and keeps to it.
function moveOf({ last, goal }, notes, { given, home }) {
  const { sign, signs } = goal;
  if (!sign) return [];
  const own = notes.filter(({ at }) => at >= given);
  // A minor key raises its own 6th on the way up to its raised 7th.
  const climbs = (n) => home.mode === "minor" && own.some(({ note, after }) => after === n && sameName(note, M.transpose(tonicOf(home), 7, "major")));
  const shown = own.filter((n) => signs.some((s) => sameName(s, n.note)) && !climbs(n));
  const respelt = own.find(({ note }) => soundsAs(note, sign) && !sameName(note, sign));
  if (!shown.length && respelt) {
    return [error("misspelt-move", "keys", [respelt.at], `${name(respelt.note)} in bar ${respelt.bar + 1} sounds right for the move, but in ${goal.label} it is written ${nameWithSign(sign)}.`, `written ${nameWithSign(sign)} in ${goal.label}`)];
  }
  if (!shown.length) {
    const text = `Nothing before the end of bar ${last + 1} shows the move to ${goal.label}. Use ${nameWithSign(sign)} on the way to its key note.`;
    return [goal.certain
      ? error("no-move", "keys", [], text, "", `Nothing before the end of bar ${last + 1} shows the move to ${goal.label} yet. Which note does it have that the opening key does not?`)
      : advice("faint-move", [], `The move to ${goal.label} would be clearer with ${nameWithSign(sign)} in it, as the opening key raises that note.`)];
  }
  // A minor key has both forms of its 7th, so the other one does not cancel it, and nor does
  // sliding down a semitone from the sign itself.
  const undone = goal.mode === "major" && own.find(({ at, note, after }) => at > lastOf(shown).at && note.letter === sign.letter && !(after && after.note.letter === sign.letter));
  return undone ? [advice("undone", [undone.at], `${nameWithSign(undone.note)} in bar ${undone.bar + 1} comes after ${nameWithSign(sign)}, which loosens the hold of ${goal.label} just before it closes.`)] : [];
}

// --- Style ------------------------------------------------------------------------

const placesOf = (numbers, word = "bar") => `${word}${numbers.length === 1 ? "" : "s"} ${M.andList(numbers.map((n) => String(n + 1)))}`;

function misspelling(spec, line) {
  const wrong = line.find(({ at, note, meant }) => at >= spec.given && note !== meant);
  if (!wrong) return null;
  const key = keysAt(spec, wrong.bar).find((k) => namesIn(k).includes(name(wrong.meant)));
  return advice("misspelt", [wrong.at], `${name(wrong.note)} in bar ${wrong.bar + 1} sounds right, but in ${key.label} it is written ${nameWithSign(wrong.meant)}.`);
}

// A melody that says little: with silent bars, or staying mostly on one note.
function thinness(spec, line, moves) {
  const silent = Array.from({ length: spec.bars }, (_, b) => b).filter((b) => !line.some(({ bar, until }) => bar <= b && b <= until));
  const repeats = moves.filter(([a, b]) => M.sameSpelling(a.meant, b.meant)).length;
  return [
    silent.length && advice("silent-bar", [], `There is nothing to hear in ${placesOf(silent)}. A short rest shapes a melody, but a whole bar of silence breaks it up.`),
    repeats > moves.length / 2 && advice("still", [], "Most of your notes repeat the one before. Moving by step more often, with a few leaps, would give the melody a shape."),
  ];
}

const LARGE = 4; // steps on the stave, so a 5th
const MANY = 3;

function shapeOf(moves) {
  const hard = moves.find(([a, b]) => awkwardLeap(a.meant, b.meant));
  const onwards = moves.find(([a, b], i) => {
    const next = moves[i + 1];
    if (!next || next[0] !== b || semitones(a.meant, b.meant) > OCTAVE) return false;
    const [first, second] = [M.diatonic(b.meant) - M.diatonic(a.meant), M.diatonic(next[1].meant) - M.diatonic(b.meant)];
    return Math.abs(first) >= LARGE && first * second > 0;
  });
  return [
    hard && advice("hard-leap", [hard[1].at], `${name(hard[0].meant)} to ${name(hard[1].meant)} in bar ${hard[1].bar + 1} is ${awkwardLeap(hard[0].meant, hard[1].meant)}, which is hard to sing. A smaller one, or a note in between, would be smoother.`),
    onwards && advice("no-turn", [onwards[1].at], `After the wide leap from ${name(onwards[0].meant)} to ${name(onwards[1].meant)} in bar ${onwards[1].bar + 1}, the melody goes on the same way. Turning back after a wide leap balances it.`),
  ];
}

function endOf({ last, goal }, notes, sig, given) {
  const end = lastOf(notes);
  if (!end) return [];
  const metre = RM.metre(sig);
  const tonic = tonicOf(goal);
  const own = notes.filter(({ at }) => at >= given);
  const sung = own.flatMap((n, i) => (i && !n.after ? [null, n] : [n]));
  const strayed = sung[strayedLeading(sung.map((n) => n && n.meant), tonic)];
  const where = `Bar ${last + 1}`;
  return [
    !sameName(end.note, tonic) && advice("gentle-close", [end.at], `${where} closes on ${name(end.note)}, which is in the tonic chord. The key note, ${name(tonic)}, would be firmer.`),
    end.ticks < metre.beat && advice("short-close", [end.at], `${where} closes on a short note. A longer one gives the phrase time to settle.`),
    !isStrong(end, metre) && advice("weak-close", [end.at], `The last note of ${where.toLowerCase()} starts on a weaker beat. On a strong one it would sound more final.`),
    strayed && advice("leading-note", [strayed.at], `${name(strayed.meant)} in bar ${strayed.bar + 1} is the leading note of ${goal.label}, which wants to rise to ${name(tonic)}. Here it leaps away.`),
  ];
}

// Whether the melody is back in its own key after the move to another.
function returnOf(spec, line) {
  const { home, phrases: [first, second] } = spec;
  if (!second || !first.goal || !first.goal.sign || home.mode !== "major") return null;
  const { sign, label } = first.goal;
  const later = line.filter(({ bar, note }) => bar > first.last && note.letter === sign.letter);
  if (later.length && !sameName(lastOf(later).note, sign)) return null;
  const own = nameWithSign(M.stepInKey(sign, 0, M.keySignature(home.key, home.mode)));
  return advice("not-back", later.length ? [lastOf(later).at] : [], later.length
    ? `The last ${sign.letter} is ${nameWithSign(sign)}, which belongs to ${label}. ${own} after it would show that the music is home again.`
    : `Nothing in the second phrase shows that ${label} is over. ${own} would make the return clear.`);
}

function peakAdvice(planned, line) {
  const highest = Math.max(...line.map(({ note }) => midi(note)));
  const peaks = [...new Set(line.filter(({ note }) => midi(note) === highest).map(({ bar }) => bar))];
  return [
    planned && !peaks.includes(Number(planned) - 1) && advice("off-plan", [], `You planned the highest note for bar ${planned}, but it is in ${placesOf(peaks)}. Which do you prefer?`),
    peaks.length >= MANY && advice("many-peaks", [], `The melody reaches its highest note in ${placesOf(peaks)}. Kept for one of them, it would make a clearer high point.`),
    !planned && peaks.every((b) => b < 2) && advice("early-peak", [], "The highest note is in the opening. Going past it later would give the melody somewhere to go."),
  ];
}

// How the first phrase comes to rest, where the question leaves that open.
function middleAdvice(spec, planned, line) {
  const { last, goal } = spec.phrases[0];
  const end = line.filter(({ bar }) => bar <= last).pop();
  if (goal || !end || end.until < last) return [];
  const where = `ar ${last + 1}`;
  const isClosed = sameName(end.meant, tonicOf(spec.home));
  if (!isClosed) return [planned === "closed" && advice("ajar", [end.at], `You planned to close b${where} on the key note, but it ends on ${name(end.note)}.`)];
  return [
    planned === "open" && advice("shut", [end.at], `You planned to leave b${where} open, but it closes on the key note.`),
    !planned && advice("early-close", [end.at], `B${where} already closes on the key note. Pausing on another note there would leave more for the second phrase to do.`),
  ];
}

function markingsOf(plan, hasPlayers, hasThird) {
  const missing = [plan.player || !hasPlayers ? "" : "an instrument", plan.speed ? "" : "a speed", plan.start && plan.second && (plan.third || !hasThird) ? "" : "how loud each phrase starts"].filter(Boolean);
  return missing.length ? advice("unmarked", [], `You have not chosen ${M.andList(missing)}. A player would want to know.`) : null;
}

const GROUPING = "A note or rest hides where a beat starts. Split it at the beat, so that the rhythm is easier to read.";
const BARS_TO_ECHO = 4;

function rhythmAdvice(spec, model, line) {
  const opening = line.filter(({ at }) => at < spec.given).pop().bar + 1;
  const bars = Array(spec.bars).fill("");
  places(model).forEach(({ bar }, i) => { bars[bar] += `${RM.valueName(model.events[i])},`; });
  const echoes = bars.slice(opening).some((r) => bars.slice(0, opening).includes(r));
  return [
    !RM.checkGrouping(model).correct && advice("grouping", [], GROUPING),
    spec.bars - opening >= BARS_TO_ECHO && !echoes && advice("no-echo", [], "None of your bars has a rhythm from the opening. Bringing one back would help it to sound like one melody."),
  ];
}

// The notes that start in each phrase with a key to close in.
const phrasesOf = (spec, line) => spec.phrases.map((phrase, p) => {
  const from = p ? spec.phrases[p - 1].last + 1 : 0;
  return { phrase, notes: line.filter(({ bar }) => bar >= from && bar <= phrase.last) };
}).filter(({ phrase }) => phrase.goal);

function everything(asked, model) {
  const line = readLine(asked, model);
  const { players = [] } = asked;
  // Until an instrument is chosen, any that can play the melody will do.
  const chosen = players.find(({ instrument }) => instrument === (model.plan || {}).player)
    || players.find((p) => !written({ ...asked, ...p }, line).some(({ rule }) => rule === "range"));
  const spec = { ...asked, ...chosen };
  const phrases = phrasesOf(spec, line);
  const keys = phrases.flatMap(({ phrase, notes }) => [...closeOf(phrase, notes), ...moveOf(phrase, notes, spec)]);
  const plan = spec.isPlanned && (model.plan || {});
  const moves = steps(line).filter(([, to]) => to.at >= spec.given);
  const style = [
    misspelling(spec, line),
    ...thinness(spec, line, moves),
    ...keys.filter(({ level }) => level === "advice"),
    ...(plan ? [...peakAdvice(plan.peak, line), ...middleAdvice(spec, plan.middle, line)] : []),
    ...phrases.flatMap(({ phrase, notes }) => endOf(phrase, notes, model.timeSignature, spec.given)),
    returnOf(spec, line),
    ...shapeOf(moves),
    ...rhythmAdvice(spec, model, line),
    plan && markingsOf(plan, !!spec.players, spec.phrases.length > 2),
  ].filter(Boolean);
  return { spec, wrong: written(spec, line), keys: keys.filter(({ level }) => level === "error"), style };
}

function diagnose(asked, model) {
  const { wrong, keys, style } = everything(asked, model);
  return [wrong, keys].find((errors) => errors.length) || style;
}

// --- Marking ----------------------------------------------------------------------

const MOST_ADVICE = 3;

function barsFault(spec, model) {
  const totals = RM.checkBarTotals(model);
  if (!totals.correct) return totals;
  const have = model.barlines.length + 1;
  if (have === spec.bars) return null;
  const text = `The melody has ${plural(have, "bar")} and needs ${spec.bars}. ${have > spec.bars ? "Take out a bar of notes, with its bar line." : "Add a bar of notes, with a bar line before it."}`;
  return { ...totals, correct: false, message: text, hint: text };
}

function check(spec, model) {
  const bars = barsFault(spec, model);
  if (bars) return { ...bars, diagnostics: [] };
  const diagnostics = diagnose(spec, model);
  const errors = diagnostics.filter(({ level }) => level === "error");
  const columns = Object.fromEntries(errors.flatMap(({ at, mark }) => at.map((i) => [i, mark])));
  const say = (list, field) => list.map((d) => d[field]).join(" ");
  if (!errors.length) return { ...RM.result({ columns: {} }, ""), diagnostics, message: say(diagnostics.slice(0, MOST_ADVICE), "text") };
  return { ...RM.result({ columns }, say(errors, "text")), correct: false, diagnostics, message: say(errors, "text"), hint: say(errors, "hint") };
}

const api = { GROUPING, isStrong, places, placesOf, readLine, written, barsFault, check, diagnose, everything, awkwardLeap, strayedLeading };

export default api;
