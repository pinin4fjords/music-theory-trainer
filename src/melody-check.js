/* melody-check.js - reads a melody the learner has composed from an opening.
 *
 * check(spec, model) grades a staff-editor.js or melody-editor.js answer, and returns
 * { correct, marks, message, hint, hintMarks } as staff-check.js does, with the `diagnostics`
 * behind them. `correct` means only that the melody does what the task set: it has the bars,
 * stays within the instrument, and closes in the keys asked for. Everything about its style is
 * advice, told with a melody that is correct. `spec` is
 * { given, bars, phrases, low, high, instrument, plan? }:
 *   given    how many events, from the start, the question wrote
 *   phrases  in order, { last, goal }: its last bar, from 0, and the key it closes in, as
 *            { key, mode, label } with, for a key the melody moves to, `sign`, the note that
 *            shows the move, `signs`, every note that would, and `certain`, whether the
 *            move can't be heard without one. A phrase
 *            with no goal may close on any note
 *   low, high  the instrument's lowest and highest notes here
 *   plan     whether the learner also planned it: model.plan is then { peak, middle, speed, start,
 *            second }, each "" where nothing was chosen
 *
 * Faults are told in stages: the bars, then what is written, then the keys.
 *
 * Default export: the module's API object.
 *   check(spec, model)
 *   diagnose(spec, model)   the faults of a melody whose bars are right, as { rule, level, stage, at, text }
 *   awkwardLeap(from, to)   what makes a leap hard to sing, "a leap of a major 7th", or ""
 */
import M from "./music.js";
import RM from "./rhythm-model.js";

const midi = M.spelledToMidi;
const name = (n) => M.spelledName(n);
const sameName = (a, b) => a.letter === b.letter && a.accidental === b.accidental;
const lastOf = (list) => list[list.length - 1];
const semitones = (a, b) => Math.abs(midi(b) - midi(a));
const soundsAs = (a, b) => semitones(a, b) % OCTAVE === 0;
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

// Each note as it sounds, ties joined: { note, at, bar, until, start, ticks }, with `at` its first
// event, `until` the bar it is held into, and `start` in ticks from its bar line. `after` is the note before it, if no rest comes between.
function readLine(model) {
  const { bar } = RM.metre(model.timeSignature);
  const spans = RM.spans(model);
  const line = [];
  model.events.forEach((event, i) => {
    const before = model.events[i - 1];
    const [from, to] = spans[i];
    if (event.rest) return;
    const here = Math.floor(from / bar);
    if (before && before.tie) { Object.assign(lastOf(line), { ticks: lastOf(line).ticks + to - from, until: here }); return; }
    line.push({ note: event.notes[0], at: i, bar: here, until: here, start: from % bar, ticks: to - from, after: before && !before.rest ? lastOf(line) : null });
  });
  return line;
}

const isStrong = ({ start }, { bar, beat }) => start === 0 || (bar / beat % 2 === 0 && bar / beat > 1 && start === bar / 2);
const steps = (line) => line.flatMap((to) => (to.after ? [[to.after, to]] : []));

const rhythmOf = (model, bar) => {
  const { bar: length } = RM.metre(model.timeSignature);
  return RM.spans(model).flatMap(([from], i) => (Math.floor(from / length) === bar ? [RM.valueName(model.events[i])] : [])).join();
};

// --- What the task set ------------------------------------------------------------

const error = (rule, stage, at, text, mark, hint = text) => ({ rule, level: "error", stage, at, text, mark, hint });
const advice = (rule, at, text) => ({ rule, level: "advice", stage: "style", at, text });

function written(spec, line) {
  const own = line.filter(({ at }) => at >= spec.given);
  if (!own.length) return [error("silent", "written", [], "You have written only rests so far.", "")];
  if (own.length > 1 && own.every(({ note }) => M.sameSpelling(note, own[0].note))) {
    return [error("one-note", "written", [], `Every note you have added is ${name(own[0].note)}. Move some of them to make a melody.`, "")];
  }
  const beyond = own.filter(({ note }) => midi(note) < midi(spec.low) || midi(note) > midi(spec.high));
  return beyond.length ? [error("range", "written", beyond.map(({ at }) => at),
    `${M.andList([...new Set(beyond.map(({ note }) => M.spelledNoteName(note)))])} ${beyond.length === 1 ? "is" : "are"} out of reach here for the ${spec.instrument}. Keep between ${M.spelledNoteName(spec.low)} and ${M.spelledNoteName(spec.high)}.`,
    `out of reach for the ${spec.instrument}`)] : [];
}

const tonicOf = ({ key }) => M.parseSpelled(key, 4);
const triadOf = (goal) => M.chordTriad(tonicOf(goal), goal.mode);

function closeOf(phrase, notes) {
  const { goal } = phrase;
  const where = `bar ${phrase.last + 1}`;
  const end = lastOf(notes);
  if (!end || end.until < phrase.last) return [error("no-close", "keys", end ? [end.at] : [], `The phrase needs a note to close on in ${where}.`, "the phrase stops early")];
  const triad = triadOf(goal);
  if (triad.some((n) => sameName(n, end.note))) return [];
  const respelt = triad.find((n) => soundsAs(n, end.note));
  const text = respelt ? `The last note of ${where}, ${name(end.note)}, sounds right, but in ${goal.label} it is written ${name(respelt)}.`
    : `The last note of ${where}, ${name(end.note)}, is not in the tonic chord of ${goal.label}, so the melody does not close there.`;
  return [error("close", "keys", [end.at], text, `does not close in ${goal.label}`)];
}

// Whether the phrase shows the key it moves to, and keeps to it.
function moveOf({ last, goal }, notes, given) {
  const { sign, signs } = goal;
  if (!sign) return [];
  const own = notes.filter(({ at }) => at >= given);
  const shown = own.filter(({ note }) => signs.some((s) => sameName(s, note)));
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
  const undone = goal.mode === "major" ? own.filter(({ at, note, after }) => at > lastOf(shown).at && note.letter === sign.letter && !(after && after.note.letter === sign.letter)) : [];
  return undone.length ? [error("undone", "keys", undone.map(({ at }) => at),
    `${nameWithSign(undone[0].note)} comes after ${nameWithSign(sign)} and takes the music out of ${goal.label} again before it closes.`, `not in ${goal.label}`)] : [];
}
const nameWithSign = (n) => (n.accidental ? name(n) : `${n.letter}♮`);

// --- Style ------------------------------------------------------------------------

// A melody that mostly stays on one note, however its rhythm goes.
function stillness(line, given) {
  const moves = steps(line).filter(([, to]) => to.at >= given);
  const repeats = moves.filter(([a, b]) => M.sameSpelling(a.note, b.note)).length;
  return repeats > moves.length / 2 ? advice("still", [], "Most of your notes repeat the one before. Moving by step more often, with a few leaps, would give the melody a shape.") : null;
}

const LARGE = 4; // steps on the stave, so a 5th
const MANY = 3;

function shapeOf(line, given) {
  const moves = steps(line).filter(([, to]) => to.at >= given);
  const hard = moves.find(([a, b]) => awkwardLeap(a.note, b.note));
  const onwards = moves.find(([a, b], i) => {
    const next = moves[i + 1];
    if (!next || next[0] !== b || semitones(a.note, b.note) > OCTAVE) return false;
    const [first, second] = [M.diatonic(b.note) - M.diatonic(a.note), M.diatonic(next[1].note) - M.diatonic(b.note)];
    return Math.abs(first) >= LARGE && first * second > 0;
  });
  return [
    hard && advice("hard-leap", [hard[1].at], `${name(hard[0].note)} to ${name(hard[1].note)} in bar ${hard[1].bar + 1} is ${awkwardLeap(hard[0].note, hard[1].note)}, which is hard to sing. A smaller one, or a note in between, would be smoother.`),
    onwards && advice("no-turn", [onwards[1].at], `After the wide leap from ${name(onwards[0].note)} to ${name(onwards[1].note)} in bar ${onwards[1].bar + 1}, the melody goes on the same way. Turning back after a wide leap balances it.`),
  ];
}

function endOf({ last, goal }, notes, sig) {
  const end = lastOf(notes);
  const metre = RM.metre(sig);
  const tonic = tonicOf(goal);
  const leading = M.transpose(tonic, 7, "major");
  // A leading note may reach the key note by way of the note on its other side.
  const strayed = steps(notes).filter(([a]) => sameName(a.note, leading)).slice(-1)
    .find(([a, b]) => semitones(a.note, b.note) > WHOLE_TONE && ![b, notes[notes.indexOf(b) + 1]].some((n) => n && sameName(n.note, tonic)));
  const where = `Bar ${last + 1}`;
  return [
    !sameName(end.note, tonic) && advice("gentle-close", [end.at], `${where} closes on ${name(end.note)}, which is in the tonic chord. The key note, ${name(tonic)}, would be firmer.`),
    end.ticks < metre.beat && advice("short-close", [end.at], `${where} closes on a short note. A longer one gives the phrase time to settle.`),
    !isStrong(end, metre) && advice("weak-close", [end.at], `The last note of ${where.toLowerCase()} starts on a weaker beat. On a strong one it would sound more final.`),
    strayed && advice("leading-note", [strayed[0].at], `${name(leading)} in bar ${strayed[0].bar + 1} is the leading note of ${goal.label}, which wants to rise to ${name(tonic)}. Here it leaps away.`),
  ];
}

// Whether the melody is back in its own key after the move to another.
function returnOf(spec, line, home) {
  const [first, second] = spec.phrases;
  if (!second || !first.goal || !first.goal.sign || home.mode !== "major") return null;
  const { sign, label } = first.goal;
  const later = line.filter(({ bar, note }) => bar > first.last && note.letter === sign.letter);
  if (later.length && !sameName(lastOf(later).note, sign)) return null;
  const own = nameWithSign(M.stepInKey(sign, 0, M.keySignature(home.key, home.mode)));
  return advice("not-back", later.length ? [lastOf(later).at] : [], later.length
    ? `The last ${sign.letter} is ${nameWithSign(sign)}, which belongs to ${label}. ${own} after it would show that the music is home again.`
    : `Nothing in the second phrase shows that ${label} is over. ${own} would make the return clear.`);
}

const placesOf = (bars) => `bar${bars.length === 1 ? "" : "s"} ${M.andList(bars.map((b) => String(b + 1)))}`;

function planOf(spec, plan, line) {
  const highest = Math.max(...line.map(({ note }) => midi(note)));
  const peaks = [...new Set(line.filter(({ note }) => midi(note) === highest).map(({ bar }) => bar))];
  const planned = Number(plan.peak) - 1;
  const first = spec.phrases[0];
  const middle = line.filter(({ bar }) => bar <= first.last).pop();
  const isClosed = !first.goal && middle && sameName(middle.note, tonicOf(lastOf(spec.phrases).goal));
  return [
    plan.peak && !peaks.includes(planned) && advice("off-plan", [], `You planned the highest note for bar ${plan.peak}, but it is in ${placesOf(peaks)}. Change whichever you like less.`),
    peaks.length >= MANY && advice("many-peaks", [], `The melody reaches its highest note in ${placesOf(peaks)}. Kept for one of them, it would make a clearer high point.`),
    !plan.peak && peaks.every((b) => b < 2) && advice("early-peak", [], "The highest note is in the opening. Going past it later would give the melody somewhere to go."),
    plan.middle === "open" && isClosed && advice("shut", [middle.at], `You planned to leave bar ${first.last + 1} open, but it closes on the key note.`),
    plan.middle === "closed" && !first.goal && !isClosed && advice("ajar", [middle.at], `You planned to close bar ${first.last + 1} on the key note, but it ends on ${name(middle.note)}.`),
    !plan.middle && isClosed && advice("early-close", [middle.at], `Bar ${first.last + 1} already closes on the key note. Pausing on another note there would leave more for the second phrase to do.`),
  ];
}

function markingsOf(plan) {
  const missing = [plan.speed ? "" : "a speed", plan.start && plan.second ? "" : "how loud each phrase starts"].filter(Boolean);
  return missing.length ? advice("unmarked", [], `You have not chosen ${M.andList(missing)}. A player would want to know.`) : null;
}

const BARS_TO_ECHO = 4;

function rhythmAdvice(spec, model, line) {
  const { correct } = RM.checkGrouping(model);
  const opening = spec.given ? line.filter(({ at }) => at < spec.given).pop().bar + 1 : 0;
  const bars = Array.from({ length: spec.bars }, (_, b) => rhythmOf(model, b));
  const echoes = bars.slice(opening).some((r) => bars.slice(0, opening).includes(r));
  return [
    !correct && advice("grouping", [], "A note or rest hides where a beat starts. Split it at the beat, so that the rhythm is easier to read."),
    spec.bars - opening >= BARS_TO_ECHO && !echoes && advice("no-echo", [], "None of your bars has a rhythm from the opening. Bringing one back would help it to sound like one melody."),
  ];
}

const phrasesOf = (spec, line) => spec.phrases.map((phrase, p) => ({ phrase, notes: line.filter(({ bar }) => bar <= phrase.last && (p === 0 || bar > spec.phrases[p - 1].last)) }))
  .filter(({ phrase }) => phrase.goal);

function diagnose(spec, model) {
  const line = readLine(model);
  const wrong = written(spec, line);
  if (wrong.length) return wrong;
  const phrases = phrasesOf(spec, line);
  const keys = phrases.flatMap(({ phrase, notes }) => [...closeOf(phrase, notes), ...moveOf(phrase, notes, spec.given)]);
  if (keys.some(({ level }) => level === "error")) return keys;
  const style = [
    stillness(line, spec.given),
    ...(spec.plan ? planOf(spec, model.plan || {}, line) : []),
    ...phrases.flatMap(({ phrase, notes }) => endOf(phrase, notes, model.timeSignature)),
    returnOf(spec, line, lastOf(spec.phrases).goal),
    ...shapeOf(line, spec.given),
    ...rhythmAdvice(spec, model, line),
    spec.plan && markingsOf(model.plan || {}),
  ];
  return [...keys, ...style.filter(Boolean)];
}

// --- Marking ----------------------------------------------------------------------

const MOST_ADVICE = 3;

function barsFault(spec, model) {
  const totals = RM.checkBarTotals(model);
  if (!totals.correct) return totals;
  const have = model.barlines.length + 1;
  if (have === spec.bars) return null;
  const text = `The melody has ${plural(have, "bar")} and needs ${spec.bars}. Select the last note of a bar to add or remove the bar line after it.`;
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

const api = { check, diagnose, awkwardLeap };

export default api;
