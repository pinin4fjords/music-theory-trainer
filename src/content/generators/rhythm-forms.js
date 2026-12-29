// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* content/generators/rhythm-forms.js - rhythm questions in the forms a written
 * exam sets them: bars to name the time signature of, choose between or rewrite.
 *
 * Each takes the seeded rng and a grade and draws on everything WRITTEN_SCOPE
 * gives that grade. content/exam-forms.js says which skills ask them.
 */
import RM from "../../rhythm-model.js";
import curriculum from "../../core/curriculum-manifest.js";
import helpers from "../helpers.js";
import buildTasks from "../build-tasks.js";
import gradeScope from "../grade-scope.js";
import rhythmBuild from "./rhythm-build.js";

const { drawUntil, itemFromSet, pick, pickAdded, crossedStaves, withNotes, staveChoices, asked, indicesWhere, staffBlock, a11y, aOrAn } = helpers;
const { rhythmAudio } = buildTasks;
const { pickInScope, othersInScope } = gradeScope;
const { composeBar, composeGradeBar, gradeBeat, beamingDisputed, flatten, staffOf, pitchWalk, beatWords, beatName, inQuaverGroups, BEAMED_METRES, GROUPED_PATTERNS, beamRule, partNotes, listRests } = rhythmBuild;
const SCOPE = curriculum.WRITTEN_SCOPE;

const barTicks = (sig) => RM.metre(sig).bar;
const composed = (rng, grade, sig, opts) => flatten([composeGradeBar(rng, grade, sig, pitchWalk(rng), opts)], sig);

// Whether one bar can show which of two metres it is in: by its length, or by its beams,
// as 3/4 and 6/8 differ only in how the notes group. In other metres of equal length,
// such as 3/2 and 6/4, many bars are beamed alike.
const SHOWN_BY_BEAMS = ["3/4", "6/8", "12/16"];
const beamsDiffer = (a, b) => [a, b].every((s) => SHOWN_BY_BEAMS.includes(s)) && RM.metre(a).compound !== RM.metre(b).compound;
const tellApart = (a, b) => barTicks(a) !== barTicks(b) || beamsDiffer(a, b);
const beamsRuleOut = (other, flat) => !RM.checkBeams({ timeSignature: other, events: flat.events, beams: flat.beams }).correct;

// Four time signatures that a bar can tell apart: `first`, one of the same length if
// there is one, one about as long, then any.
function signaturesWith(rng, grade, first) {
  const others = othersInScope(rng, grade, "timeSignatures", first);
  const near = others.filter((s) => barTicks(s) !== barTicks(first) && Math.abs(barTicks(s) - barTicks(first)) <= RM.TICKS_PER_CROTCHET);
  const list = [first];
  for (const s of [...others.filter((x) => barTicks(x) === barTicks(first)), ...near.slice(0, 1), ...others]) {
    if (list.length < 4 && list.every((x) => x !== s && tellApart(x, s))) list.push(s);
  }
  return rng.shuffle(list);
}

function barTimeSignatureQuestion(rng, grade) {
  const { item: sig, list } = itemFromSet(rng, SCOPE[grade].timeSignatures, pickInScope(rng, grade, "timeSignatures"), String,
    (first) => signaturesWith(rng, grade, first));
  const twin = list.find((s) => s !== sig && barTicks(s) === barTicks(sig));
  const flat = drawUntil(() => composed(rng, grade, sig), (bar) => !twin || beamsRuleOut(twin, bar));
  const spec = staffOf(sig, flat, { timeSignature: undefined });
  return withNotes({
    ...asked("This is one whole bar. Which <b>time signature</b> does it need?", spec),
    choices: list,
    answer: sig,
    explanation: `The notes and rests add up to ${beatWords(sig)}, so the bar is in <b>${sig}</b>.`
      + (twin ? ` A bar of ${twin} is just as long, but it has ${beatWords(twin)}, and the beams here do not follow them.` : ""),
    audio: rhythmAudio(flat),
    meta: { type: "metre", sig },
  }, (c) => (c === twin
    ? `A bar of <b>${c}</b> is this long, but it has ${beatWords(c)}. Look at how the notes are beamed.`
    : `A bar of <b>${c}</b> has ${beatWords(c)}. Add up the notes and rests.`));
}

// Every set of one to `most` of `places`.
function placeSets(places, most) {
  if (!most) return [];
  return places.flatMap((at, k) => [[at], ...placeSets(places.slice(k + 1), most - 1).map((rest) => [at, ...rest])]);
}

// The items in just one of two lists.
const inOne = (a, b) => [...a.filter((x) => !b.includes(x)), ...b.filter((x) => !a.includes(x))];

// Quavers may be joined over the beats of 3/4, and no source checked rules it out
// over the groups of an irregular metre, so a bar with no other fault is not offered
// as wrong (FACT-CHECK.md). Notes left unbeamed are marked but, as they give the
// answer, not hinted at.
const isDisputed = (sig, events, beams, { marks, hintMarks }) => ((sig === "3/4" || inQuaverGroups(sig))
  && Object.keys(marks.boundaries).length === Object.keys(hintMarks.boundaries).length
  && events.every((e) => !RM.beamable(e) || e.duration === "8"))
  || keepsQuaverBeats(sig, events, beams);

// Beams in 3/8 and 4/8 that each cover whole beats show them, whatever is usual.
function keepsQuaverBeats(sig, events, beams) {
  const { beat, beamUnit } = RM.metre(sig);
  const spans = RM.spans({ events });
  return beamUnit > beat && beams.every(([a, b]) => spans[a][0] % beat === 0 && spans[b][1] % beat === 0);
}

const MOST_MOVED = 3;

// `flat` as beamed, then two wrong ways to beam it, each with what is wrong; empty
// if no two hide it. One has the same counts as the right bar, and the right bar is
// not the one most like both. Correct beaming joins every note it can, so in half
// the sets the other leaves no more notes on their own.
function beamings(rng, sig, flat) {
  const { events } = flat;
  const right = [...RM.joinSet(flat.beams)];
  const counts = RM.beamCounts(events, flat.beams);
  const places = indicesWhere(events, (e, i) => RM.beamable(e) && events[i + 1] && RM.beamable(events[i + 1]));
  const allowed = RM.beamOptions({ timeSignature: sig, events });
  const wrong = rng.shuffle(placeSets(places, MOST_MOVED)).flatMap((moved) => {
    const beams = RM.beamsFromJoins(inOne(right, moved));
    const verdict = RM.checkBeams({ timeSignature: sig, events, beams }, allowed);
    return verdict.correct || isDisputed(sig, events, beams, verdict) ? [] : [{ moved, beams, counts: RM.beamCounts(events, beams), note: verdict.message }];
  });
  const twins = wrong.filter((w) => RM.sameBeamCounts(w.counts, counts));
  const partners = rng.bool() ? wrong.filter((w) => w.counts.loose <= counts.loose) : wrong;
  for (const twin of twins) {
    const other = partners.find((w) => w !== twin && inOne(twin.moved, w.moved).length <= Math.max(twin.moved.length, w.moved.length));
    if (other) return [{ spec: staffOf(sig, flat) }, ...[twin, other].map(({ beams, note }) => ({ spec: staffOf(sig, flat, { beams }), note }))];
  }
  return [];
}

// The most notes that three choices of bar stay readable with.
const MOST_GROUPED = 14;

// A bar of 3/8 takes one beam, so the bar with the fewest beams would always be right.
const CHOOSABLE_BEAMING = BEAMED_METRES.filter((sig) => sig !== "3/8");

function groupingQuestion(rng, grade) {
  const sig = pickInScope(rng, grade, "timeSignatures", (s) => CHOOSABLE_BEAMING.includes(s));
  const { flat, options } = drawUntil(() => {
    const bar = composed(rng, grade, sig, { longChance: 0.1, patterns: GROUPED_PATTERNS[beatName(sig)] });
    return { flat: bar, options: bar.beams.length && !beamingDisputed(sig, bar) && bar.events.length <= MOST_GROUPED ? beamings(rng, sig, bar) : [] };
  }, (drawn) => drawn.options.length > 0, 1000);
  return staveChoices(rng, {
    prompt: `Which bar of <b>${sig}</b> has its notes grouped correctly?`,
    explanation: (inQuaverGroups(sig) ? `A bar of ${sig} divides into groups of two and three quavers. Notes in the same group are beamed together, and the beams let you see where each group starts.`
      : `A bar of ${sig} has ${beatWords(sig)}. ${beamRule(sig)}`)
      + staffBlock(staffOf(sig, flat)),
    audio: rhythmAudio(flat),
    meta: { sig, about: [`beaming in ${sig}`] },
  }, options);
}

const BY_LENGTH = ["breve", "w", "h", "q", "8", "16", "32"];
const REST_VERDICTS = {
  right: "it is correct",
  long: "it is too long for the bar",
  short: "it is too short for the bar",
  hidden: "it is the right length, but it hides a beat",
};
// The grouping of rests starts at Grade 2. Grade 1 judges only their length.
const judgesGrouping = (grade) => grade > 1;
const restVerdicts = (grade) => Object.keys(REST_VERDICTS).filter((verdict) => verdict !== "hidden" || judgesGrouping(grade));
// The next plain value longer than `ev`, and the next shorter.
function neighbours(ev) {
  const at = BY_LENGTH.indexOf(ev.duration);
  return {
    long: { duration: BY_LENGTH[at - 1], dots: 0 },
    short: { duration: ev.dots ? ev.duration : BY_LENGTH[at + 1], dots: 0 },
  };
}

const knowsRest = (grade, v) => !!(v && v.duration) && SCOPE[grade].rests.includes(RM.valueName({ ...v, rest: true }));

// Every way to mark one rest of a silence of up to two beats, under the
// sign of the marked rest and then the verdict on it: { from, to, rests, shown, at }, where
// `rests` shows the beats and `shown[at]` is marked. A sign with only one possible verdict
// would give itself away, so it is left out.
const restCases = new Map();
function restCasesIn(grade, sig) {
  const id = `${grade}|${sig}`;
  if (restCases.has(id)) return restCases.get(id);
  const m = RM.metre(sig);
  const part = RM.partOfBeat(m);
  const bySign = {};
  const add = (verdict, silence, shown, at) => {
    if (!knowsRest(grade, shown[at]) || !restVerdicts(grade).includes(verdict)) return;
    const verdicts = (bySign[RM.valueName(shown[at])] ||= {});
    (verdicts[verdict] ||= []).push({ ...silence, shown, at });
  };
  const marked = (silence) => silence.rests.forEach((rest, at) => {
    add("right", silence, silence.rests, at);
    ["long", "short"].forEach((fault) => add(fault, silence, silence.rests.map((r, i) => (i === at ? neighbours(r)[fault] : r)), at));
  });
  // Up to one group of quavers.
  if (m.quaverGroups) [1, 2, 3].forEach((quavers) => marked({ rests: [RM.valueOfTicks(quavers * m.unit)] }));
  else for (let from = part; from < m.bar; from += part) {
    for (let to = from + part; to <= Math.min(m.bar, from + 2 * m.beat); to += part) {
      const rests = RM.clearRests(sig, from, to);
      if (!rests.every((r) => knowsRest(grade, r))) continue;
      const silence = { from, to, rests };
      marked(silence);
      if (RM.restFault(sig, from, to)) add("hidden", silence, [RM.valueOfTicks(to - from)], 0);
    }
  }
  const signs = Object.values(bySign).filter((verdicts) => Object.keys(verdicts).length > 1);
  restCases.set(id, signs);
  return signs;
}

// A bar of notes but for the silence from `from` to `to`, and sometimes one more silent
// beat, as a function of the rests that fill the silence; `before` is how many events
// come first.
function barAround(rng, grade, sig, { from, to }) {
  const { bar, beat } = RM.metre(sig);
  const pitch = pitchWalk(rng);
  const down = from - (from % beat);
  const up = Math.ceil(to / beat) * beat;
  const silent = RM.valueOfTicks(beat);
  const free = Array.from({ length: bar / beat - 1 }, (_, k) => (k + 1) * beat).filter((at) => at < down || at >= up);
  const extra = free.length && knowsRest(grade, silent) && rng.bool() ? pick(rng, free) : null;
  const restOf = (value) => [{ note: pitch(), ...value, rest: true }];
  const beats = (a, b) => Array.from({ length: (b - a) / beat }, (_, k) => (a + k * beat === extra ? restOf(silent) : gradeBeat(rng, grade, sig, pitch)));
  const before = [...beats(0, down), partNotes(sig, down, from, pitch)];
  const after = [partNotes(sig, to, up, pitch), ...beats(up, bar)];
  return { before: before.flat().length, fill: (rests) => flatten([[...before, ...rests.map(restOf), ...after]], sig) };
}

// The same for a bar of 5/8 or 7/8, where the silence takes the place of one note after
// the first group.
function barInGroups(rng, sig, { rests }) {
  const [gap] = rests;
  const { flat, places } = drawUntil(() => {
    const groups = composeBar(rng, sig, pitchWalk(rng), { rests: false });
    const events = groups.flat();
    return { flat: groups, places: indicesWhere(events, (e, i) => i >= groups[0].length && ticksOf(e) === ticksOf(gap)) };
  }, (drawn) => drawn.places.length > 0);
  const before = pick(rng, places);
  const fill = ([rest]) => { let i = 0; return flatten([flat.map((group) => group.map((e) => (i++ === before ? { ...e, ...rest, rest: true } : e)))], sig); };
  return { before, fill };
}

// { verdict, right, shown, at }: a bar with the rest at `at` to judge, and as it should be.
function restToJudge(rng, grade, sig) {
  const verdicts = pick(rng, restCasesIn(grade, sig));
  const verdict = pick(rng, Object.keys(verdicts));
  const silence = pick(rng, verdicts[verdict]);
  const bar = inQuaverGroups(sig) ? barInGroups(rng, sig, silence) : barAround(rng, grade, sig, silence);
  return { verdict, silence, right: bar.fill(silence.rests), shown: bar.fill(silence.shown), at: bar.before + silence.at };
}

function restQuestion(rng, grade) {
  const sig = pickInScope(rng, grade, "timeSignatures", (s) => restCasesIn(grade, s).length > 0);
  const { verdict, silence, right, shown, at } = restToJudge(rng, grade, sig);
  const spec = staffOf(sig, shown);
  spec.notes[at].mark = true;
  const rest = shown.events[at];
  const value = RM.valueName(rest);
  const grouped = !inQuaverGroups(sig) && ticksOf(rest) > RM.metre(sig).beat
    ? ", and one rest may cover half of a bar of four beats" : ", and the rest does not hide where a beat starts";
  const why = {
    right: () => `The bar adds up to ${beatWords(sig)}${judgesGrouping(grade) ? grouped : ""}.`,
    long: () => `With ${aOrAn(value)} ${value} the bar would be longer than ${beatWords(sig)}.`,
    short: () => `With ${aOrAn(value)} ${value} the bar would be shorter than ${beatWords(sig)}.`,
    hidden: () => `The bar adds up, but ${RM.restFault(sig, silence.from, silence.to)}. Write ${listRests(silence.rests.map((r) => ({ ...r, rest: true })))}.`,
  }[verdict]();
  const ask = `Look at the rest marked * in this bar of <b>${sig}</b>. Is it right?`;
  return withNotes({
    prompt: ask + staffBlock(spec),
    a11yText: a11y(`Look at the marked rest in this bar of ${sig}. Is it right?`, spec),
    choices: restVerdicts(grade).map((v) => REST_VERDICTS[v]),
    answer: REST_VERDICTS[verdict],
    explanation: why + (verdict === "right" ? "" : " Corrected:" + staffBlock(staffOf(sig, right))),
    audio: rhythmAudio(right),
    meta: { sig },
  }, (c) => (judgesGrouping(grade) && (c === REST_VERDICTS.right || c === REST_VERDICTS.hidden)
    ? "Add up the bar first, then ask whether you can see where each beat starts."
    : `Add up the whole bar. It should come to ${beatWords(sig)}.`));
}

const parseValue = (name) => BY_LENGTH.flatMap((duration) => [0, 1, 2].map((dots) => ({ duration, dots })))
  .find((v) => RM.valueName(v) === name);
const ticksOf = (v) => RM.valueTicks(v.duration, v.dots);

// `values` with the one at `i` and the next changing places.
const swapNext = (values, i) => values.map((v, k) => (k === i ? values[i + 1] : k === i + 1 ? values[i] : v));

// Four note values in order of length.
function valueOrderQuestion(rng, grade) {
  const { noteValues, added } = SCOPE[grade];
  const first = pickAdded(rng, noteValues, added.noteValues);
  const names = [first, ...rng.shuffle(noteValues.filter((v) => v !== first)).slice(0, 3)];
  const up = rng.bool();
  const ordered = names.map(parseValue).sort((a, b) => (up ? 1 : -1) * (ticksOf(a) - ticksOf(b)));
  const swapped = (i) => ({ change: (values) => swapNext(values, i), note: `Compare the ${helpers.ORDINALS[i]} and ${helpers.ORDINALS[i + 1]} notes: a <b>${RM.valueName(ordered[i + 1])}</b> is not ${up ? "shorter" : "longer"} than a <b>${RM.valueName(ordered[i])}</b>.` });
  const [from, to] = up ? ["shortest", "longest"] : ["longest", "shortest"];
  const spec = (values) => ({
    notes: values.map((v) => ({ letter: "B", accidental: 0, octave: 4, ...v })),
    label: values.map(RM.valueName).join(", "),
  });
  return staveChoices(rng, {
    prompt: `Which of these runs from the <b>${from}</b> note value to the <b>${to}</b>?`,
    explanation: `From ${from} to ${to}: <b>${ordered.map(RM.valueName).join(", ")}</b>. Each plain value lasts half as long as the next one up, and a dot adds half as much again.`,
    meta: { value: first },
  }, crossedStaves(rng, [[swapped(0)], [swapped(2)]], ordered, spec));
}

const scaledSig = (sig, factor) => { const [n, d] = sig.split("/").map(Number); return `${n}/${d / factor}`; };
const scaledValue = (ev, factor) => { const v = RM.valueOfTicks(ticksOf(ev) * factor); return v && { ...ev, ...v }; };

// The longest bar, in crotchets, and the most notes that four choices of bar
// stay readable with.
const REWRITE_CROTCHETS = 6;
const REWRITE_NOTES = 9;
// A bar as short as 3/8 has no room for two swaps, however often one is drawn.
const TRIES_FOR_TWO_SWAPS = 100;

// A bar rewritten in notes of half or twice the value.
function valueRewriteQuestion(rng, grade) {
  const scope = SCOPE[grade];
  const allowed = new Set([...scope.noteValues, ...scope.rests]);
  const usable = (ev) => ev && allowed.has(RM.valueName(ev));
  const pairs = [0.5, 2].flatMap((factor) => scope.timeSignatures
    .filter((s) => barTicks(s) <= REWRITE_CROTCHETS * RM.TICKS_PER_CROTCHET && scope.timeSignatures.includes(scaledSig(s, factor)) && !inQuaverGroups(scaledSig(s, factor)))
    .map((sig) => ({ sig, factor })));
  const { sig, factor } = pick(rng, pairs);
  const target = scaledSig(sig, factor);
  const oldMetre = [{ change: (bar) => ({ ...bar, ts: sig }), note: "The notes have changed value, so ask whether this time signature still fits them." }];
  const swapping = (swap) => [{ change: (bar) => ({ ...bar, evs: RM.swapValues(bar.evs, swap) }), note: `Check the order of the values at places ${swap[0] + 1} to ${swap[2]} against the original.` }];
  // The new values set the beams of every choice, so that only the time signature is out of place.
  const rebarred = ({ evs, ts }) => staffOf(ts, { events: evs, barlines: [], beams: RM.beamsIn(evs, target) });
  // A bar that does not fill its time signature rules itself out, so most sets have none.
  const everyBarFills = rng.bool(0.8);
  let tries = 0;
  // Two swaps that each leave the beams alone can still change them together.
  const alike = (made) => {
    const [right, ...wrong] = made.map(({ spec }) => RM.beamCounts(spec.notes, spec.beams));
    return wrong.every((counts) => RM.sameBeamCounts(counts, right));
  };
  let flat, options = [];
  while (!options.length || !alike(options)) {
    options = [];
    flat = flatten([composeBar(rng, sig, pitchWalk(rng))], sig);
    const events = flat.events.map((e) => scaledValue(e, factor));
    if (events.length < 3 || events.length > REWRITE_NOTES || !events.every(usable)) continue;
    const swaps = rng.shuffle(RM.evenSwaps(events, target).filter((swap) => RM.swapValues(events, swap).every(usable)));
    if (!swaps.length) continue;
    const [first] = swaps;
    const second = swaps.find(([from, , to]) => to <= first[0] || from >= first[2]);
    if (everyBarFills && !second && tries++ < TRIES_FOR_TWO_SWAPS) continue;
    options = crossedStaves(rng, [swapping(first), ...(second ? [swapping(second)] : []), ...(everyBarFills && second ? [] : [oldMetre])], { evs: events, ts: target }, rebarred);
  }
  const word = factor === 2 ? "twice" : "half";
  const original = staffOf(sig, flat);
  const ask = `Which bar is this one rewritten in notes of <b>${word} the value</b>?`;
  return staveChoices(rng, {
    ...asked(ask, original),
    explanation: `Every note and rest is written as the value ${factor === 2 ? "twice as long" : "half as long"}, so the beat changes too: ${sig} becomes <b>${target}</b>, with the same number of beats in the bar. Played with the new beat at the old beat's speed, it sounds the same.`,
    audio: rhythmAudio(flat),
    meta: { sig },
  }, options);
}

// Simple and compound metres with the same number of beats, and what fills
// each beat of the pair.
const TWIN_METRES = [["2/4", "6/8"], ["3/4", "9/8"], ["4/4", "12/8"], ["2/2", "6/4"], ["3/2", "9/4"], ["3/8", "9/16"], ["4/8", "12/16"]];
const BEAT_KINDS = { whole: 1, thirds: 3, halves: 2 };
const OTHER_SPLIT = { thirds: "halves", halves: "thirds" };

// One bar as `kinds` of beat, written in `sig`. `slips` names what has been
// carried over from the other metre: "dots" or "tuplets".
function writeBeats(sig, kinds, pitches, slips = []) {
  const m = RM.metre(sig);
  const compound = m.compound;
  const unit = RM.partOfBeat(m);
  const small = RM.valueOfTicks(unit);
  const events = [];
  const tuplets = [];
  kinds.forEach((kind) => {
    const first = events.length;
    const value = kind !== "whole" ? small : RM.valueOfTicks(compound === slips.includes("dots") ? 2 * unit : 3 * unit);
    for (let k = 0; k < BEAT_KINDS[kind]; k++) events.push({ note: pitches[events.length], dots: 0, rest: false, ...value });
    const last = events.length - 1;
    if (kind === "whole") return;
    const needsTuplet = (kind === "halves") === compound;
    if (needsTuplet !== slips.includes("tuplets")) tuplets.push([first, last, kind === "halves" ? 3 : 2]);
  });
  // Every kind fills one beat, whatever a slip makes its notes look like.
  const beams = RM.beamsIn(kinds.flatMap((kind) => Array.from({ length: BEAT_KINDS[kind] }, () => m.beat / BEAT_KINDS[kind])).map((ticks, i) => ({ ...events[i], ticks })), sig);
  return { events, tuplets, beams, barlines: [] };
}

function simpleCompoundQuestion(rng, grade) {
  const inScope = TWIN_METRES.filter((pair) => pair.every((s) => SCOPE[grade].timeSignatures.includes(s)));
  const pair = pick(rng, inScope);
  const toCompound = rng.bool();
  const [sig, target] = toCompound ? pair : pair.slice().reverse();
  const beats = barTicks(sig) / RM.metre(sig).beat;
  const kinds = rng.shuffle(["whole", pick(rng, ["thirds", "halves"]), ...Array.from({ length: beats - 2 }, () => pick(rng, Object.keys(BEAT_KINDS)))]);
  const pitch = pitchWalk(rng);
  const pitches = Array.from({ length: 3 * beats }, pitch);
  const draw = (flat, ts) => staffOf(ts, flat, { tuplets: flat.tuplets });
  const from = writeBeats(sig, kinds, pitches);
  const wrongSig = pick(rng, SCOPE[grade].timeSignatures.filter((s) => barTicks(s) !== barTicks(target) && RM.metre(s).compound === toCompound && RM.metre(s).den === RM.metre(target).den));
  const slip = (name) => (bar) => ({ ...bar, slips: [...bar.slips, name] });
  const uneven = pick(rng, indicesWhere(kinds, (kind, i) => i + 1 < kinds.length && kind !== kinds[i + 1]));
  const split = pick(rng, indicesWhere(kinds, (kind) => kind !== "whole"));
  const reordered = { change: (bar) => ({ ...bar, kinds: swapNext(bar.kinds, uneven) }), note: "Compare the order of the beats with the original." };
  const resplit = {
    change: (bar) => ({ ...bar, kinds: kinds.map((kind, i) => (i === split ? OTHER_SPLIT[kind] : kind)) }),
    note: "Count the notes in each beat against the original.",
  };
  const original = draw(from, sig);
  const [before, after] = toCompound ? ["simple", "compound"] : ["compound", "simple"];
  const ask = `This bar is in ${before} time. Which bar is it rewritten in <b>${after} time</b>, so that it sounds the same?`;
  return staveChoices(rng, {
    ...asked(ask, original),
    explanation: `Both bars have ${beats} beats, so ${sig} becomes <b>${target}</b>. ${toCompound
      ? "A beat in compound time is dotted, so a note filling a whole beat gains a dot. Three equal notes to a beat need no triplet sign, and two equal notes need a duplet."
      : "A beat in simple time is undotted, so a note filling a whole beat loses its dot. Three equal notes to a beat become a triplet, and two equal notes need no sign."}`,
    audio: rhythmAudio(from, { tuplets: from.tuplets }),
    meta: { sig },
  }, crossedStaves(rng, [
    [resplit],
    [reordered],
    [
      { change: slip("dots"), note: `Look at the notes that fill a whole beat. In ${after} time a beat is ${toCompound ? "" : "not "}a dotted note.` },
      { change: slip("tuplets"), note: `Look at the beats split into equal parts. How does ${after} time normally divide a beat?` },
      { change: (bar) => ({ ...bar, ts: wrongSig }), note: `The original has ${beats} beats in its bar. How many does ${wrongSig} have?` },
    ],
  ], { kinds, slips: [], ts: target }, (bar) => draw(writeBeats(target, bar.kinds, pitches, bar.slips), bar.ts)));
}

const api = { barTimeSignatureQuestion, CHOOSABLE_BEAMING, groupingQuestion, restQuestion, valueOrderQuestion, valueRewriteQuestion, simpleCompoundQuestion };

export default api;
