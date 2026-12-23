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
import rhythmBuild from "./rhythm-build.js";

const { pick, pickAdded, tieredChoices, crossedChanges, crossedStaves, withNotes, staveChoices, asked, indicesWhere, staffBlock, a11y, aOrAn } = helpers;
const { pickInScope, othersInScope, rhythmAudio } = buildTasks;
const { composeBar, flatten, staffOf, pitchWalk, beatWords, isIrregular, SETTLED_BEAMING } = rhythmBuild;
const SCOPE = curriculum.WRITTEN_SCOPE;

const barTicks = (sig) => RM.metre(sig).bar;
const composed = (rng, sig, opts) => flatten([composeBar(rng, sig, pitchWalk(rng), opts)]);

// Whether the beams of a bar show that it is not in `other`, a metre of the
// same length: 3/4 and 6/8 differ only in how the notes group.
function beamsRuleOut(other, sig, flat) {
  return [other, sig].every((s) => SETTLED_BEAMING.includes(s)) && RM.metre(other).compound !== RM.metre(sig).compound
    && !RM.checkBeams({ timeSignature: other, events: flat.events, beams: flat.beams }).correct;
}

function barTimeSignatureQuestion(rng, grade) {
  const sig = pickInScope(rng, grade, "timeSignatures");
  const flat = composed(rng, sig);
  const others = othersInScope(rng, grade, "timeSignatures", sig);
  const sameLength = others.filter((s) => barTicks(s) === barTicks(sig));
  const regrouped = sameLength.filter((s) => beamsRuleOut(s, sig, flat));
  const longerOrShorter = others.filter((s) => !sameLength.includes(s));
  const near = longerOrShorter.filter((s) => Math.abs(barTicks(s) - barTicks(sig)) <= RM.TICKS_PER_CROTCHET);
  const spec = staffOf(sig, flat, { timeSignature: undefined });
  const list = tieredChoices(rng, sig, [...regrouped, ...near.slice(0, 1), ...longerOrShorter].map((s) => [s]));
  const twin = list.find((s) => regrouped.includes(s));
  return withNotes({
    ...asked("This is one whole bar. Which <b>time signature</b> does it need?", spec),
    choices: list,
    answer: sig,
    explanation: `The notes and rests add up to ${beatWords(sig)}, so the bar is in <b>${sig}</b>.`
      + (twin ? ` A bar of ${twin} is just as long, but it has ${beatWords(twin)}, and the beams here do not follow them.` : ""),
    audio: rhythmAudio(flat),
    meta: { type: "metre", sig },
  }, (c) => (regrouped.includes(c)
    ? `A bar of <b>${c}</b> is this long, but it has ${beatWords(c)}. Look at how the notes are beamed.`
    : `A bar of <b>${c}</b> has ${beatWords(c)}. Add up the notes and rests.`));
}

// How many notes of `events` that could be beamed are not.
const looseIn = (events, joins) => indicesWhere(events, (e, i) => RM.beamable(e) && !joins.has(i) && !joins.has(i - 1)).length;

// The joins with those at `places` made if absent and broken if present.
const toggled = (joins, places) => new Set([...joins].filter((i) => !places.includes(i)).concat(places.filter((i) => !joins.has(i))));

// `flat` as beamed, then `n` - 1 wrong ways to beam it, each with what is
// wrong; empty if it has too few. Two changes to the beams, each in one or two
// // places, are made singly and together. The right bar beams every note it can, so
// most sets use changes that leave no more notes on their own than it does.
function beamings(rng, sig, flat, n) {
  const { events } = flat;
  const places = indicesWhere(events, (e, i) => RM.beamable(e) && events[i + 1] && RM.beamable(events[i + 1]));
  const changes = places.flatMap((a, k) => [[a], ...places.slice(k + 1).map((b) => [a, b])]);
  const rebeamed = (places) => {
    const beams = RM.beamsFromJoins(toggled(RM.joinSet(flat.beams), places));
    const verdict = RM.checkBeams({ timeSignature: sig, events, beams });
    return verdict.correct ? null : { spec: staffOf(sig, flat, { beams }), note: verdict.message };
  };
  const loose = (joins) => looseIn(events, joins);
  const right = RM.joinSet(flat.beams);
  const full = (places) => loose(toggled(right, places)) <= loose(right);
  const shuffled = rng.shuffle(changes);
  const ordered = rng.bool(0.75) ? [...shuffled.filter(full), ...shuffled.filter((c) => !full(c))] : shuffled;
  const wrong = [];
  for (const a of ordered) {
    if (!rebeamed(a)) continue;
    const b = wrong.find((c) => !c.some((i) => a.includes(i)) && rebeamed([...a, ...c]));
    if (b) return crossedChanges(rng, a, b, (made) => (made.length ? rebeamed(made.flat()) : { spec: staffOf(sig, flat) }), n);
    wrong.push(a);
  }
  return [];
}

function groupingQuestion(rng, grade) {
  let sig, flat, options;
  do {
    sig = pickInScope(rng, grade, "timeSignatures", (s) => SETTLED_BEAMING.includes(s));
    flat = composed(rng, sig, { longChance: 0.1 });
    options = beamings(rng, sig, flat, 3);
  } while (!flat.beams.length || options.length < 3);
  return staveChoices(rng, {
    prompt: `Which bar of <b>${sig}</b> has its notes grouped correctly?`,
    explanation: `A bar of ${sig} has ${beatWords(sig)}. Notes that share a beat are beamed together, and the beams let you see where each beat starts.`
      + staffBlock(staffOf(sig, flat)),
    audio: rhythmAudio(flat),
    meta: { sig },
  }, options);
}

const BY_LENGTH = ["breve", "w", "h", "q", "8", "16", "32"];
const REST_VERDICTS = {
  right: "it is correct",
  long: "it is too long for the bar",
  short: "it is too short for the bar",
  hidden: "it is the right length, but it hides a beat",
};
// The next plain value longer than `ev`, and the next shorter.
function neighbours(ev) {
  const at = BY_LENGTH.indexOf(ev.duration);
  return {
    long: { duration: BY_LENGTH[at - 1], dots: 0 },
    short: { duration: ev.dots ? ev.duration : BY_LENGTH[at + 1], dots: 0 },
  };
}
// Metres in which one minim rest should not cover beats 2 and 3. Writers
// differ on a minim rest that opens a bar of 3/4, so none is asked about.
const HIDDEN_BEATS = { "3/4": "in 3/4 a rest that starts on beat 2 should not run on over beat 3", "4/4": "in 4/4 a rest should not run across the middle of the bar" };

// A bar that may have rests, silencing one whole beat (or group of quavers in
// an irregular metre) after the first where its patterns gave it none.
function barWithRest(rng, sig, rests) {
  const groups = composeBar(rng, sig, pitchWalk(rng));
  const longest = isIrregular(sig) ? 1.5 * RM.TICKS_PER_CROTCHET : RM.metre(sig).beat;
  const silent = (g) => ({ ...g[0], rest: true });
  const able = indicesWhere(groups, (g, i) => i > 0 && g.length === 1 && ticksOf(g[0]) <= longest
    && rests.includes(RM.valueName(silent(g))));
  if (able.length && !groups.flat().some((e) => e.rest)) { const i = pick(rng, able); groups[i] = [silent(groups[i])]; }
  return flatten([groups]);
}

function restQuestion(rng, grade) {
  const fault = pick(rng, Object.keys(REST_VERDICTS));
  let sig, right, at, shown;
  if (fault === "hidden") {
    sig = pick(rng, Object.keys(HIDDEN_BEATS));
    const groups = composeBar(rng, sig, pitchWalk(rng), { rests: false, noLong: true });
    const rest = { ...groups[1][0], duration: "q", dots: 0, rest: true };
    const bar = (rests) => flatten([[groups[0], ...rests, ...groups.slice(3)]]);
    right = bar([[rest], [rest]]);
    shown = bar([[{ ...rest, duration: "h" }]]);
    at = shown.events.findIndex((e) => e.rest);
  } else {
    sig = pickInScope(rng, grade, "timeSignatures");
    do right = barWithRest(rng, sig, SCOPE[grade].rests); while (!right.events.some((e) => e.rest));
    at = pick(rng, indicesWhere(right.events, (e) => e.rest));
    const events = right.events.map((e, i) => (i === at && fault !== "right" ? { ...e, ...neighbours(e)[fault] } : e));
    shown = { ...right, events };
  }
  const spec = staffOf(sig, shown);
  spec.notes[at].mark = true;
  const value = RM.valueName(shown.events[at]);
  const why = {
    right: `The bar adds up to ${beatWords(sig)}, and the rest leaves every beat clear.`,
    long: `With ${aOrAn(value)} ${value} the bar would be longer than ${beatWords(sig)}.`,
    short: `With ${aOrAn(value)} ${value} the bar would be shorter than ${beatWords(sig)}.`,
    hidden: `The bar adds up, but ${HIDDEN_BEATS[sig]}, so write two crotchet rests.`,
  }[fault];
  const ask = `Look at the rest marked * in this bar of <b>${sig}</b>. Is it right?`;
  return withNotes({
    prompt: ask + staffBlock(spec),
    a11yText: a11y(`Look at the marked rest in this bar of ${sig}. Is it right?`, spec),
    choices: Object.values(REST_VERDICTS),
    answer: REST_VERDICTS[fault],
    explanation: why + (fault === "right" ? "" : " Corrected:" + staffBlock(staffOf(sig, right))),
    audio: rhythmAudio(right),
    meta: { sig },
  }, (c) => {
    if (c === REST_VERDICTS.hidden) return "Add up the bar first, then ask whether you can see where each beat starts.";
    if (c === REST_VERDICTS.right && fault === "hidden") return "The bar adds up, but look at which beats this one rest covers.";
    return `Add up the whole bar. It should come to ${beatWords(sig)}.`;
  });
}

const parseValue = (name) => BY_LENGTH.flatMap((duration) => [0, 1, 2].map((dots) => ({ duration, dots })))
  .find((v) => RM.valueName(v) === name);
const ticksOf = (v) => RM.valueTicks(v.duration, v.dots);

// Four note values in order of length.
// `values` with the one at `i` and the next changing places.
const swapNext = (values, i) => values.map((v, k) => (k === i ? values[i + 1] : k === i + 1 ? values[i] : v));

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

// A bar rewritten in notes of half or twice the value.
function valueRewriteQuestion(rng, grade) {
  const scope = SCOPE[grade];
  const allowed = new Set([...scope.noteValues, ...scope.rests]);
  const usable = (ev) => ev && allowed.has(RM.valueName(ev));
  const pairs = [0.5, 2].flatMap((factor) => scope.timeSignatures
    .filter((s) => barTicks(s) <= REWRITE_CROTCHETS * RM.TICKS_PER_CROTCHET && scope.timeSignatures.includes(scaledSig(s, factor)))
    .map((sig) => ({ sig, factor })));
  const { sig, factor } = pick(rng, pairs);
  const target = scaledSig(sig, factor);
  // The events keep their pitches and rests when the values at i and i + 1 change places.
  const swapAt = (evs, i) => swapNext(evs.map(({ duration, dots }) => ({ duration, dots })), i).map((v, k) => ({ ...evs[k], ...v }));
  let flat, events, swaps;
  do {
    flat = composed(rng, sig);
    events = flat.events.map((e) => scaledValue(e, factor));
    swaps = events.every(usable) ? indicesWhere(events, (e, i) => events[i + 1] && ticksOf(e) !== ticksOf(events[i + 1]) && swapAt(events, i).every(usable)) : [];
  } while (flat.events.length < 3 || flat.events.length > REWRITE_NOTES || !swaps.length);
  // A swap can leave a note with no neighbour to be beamed to, which would mark
  // the bar as altered, so most sets use swaps that leave no more than there were.
  const loose = (evs) => looseIn(evs, RM.joinSet(RM.beamsIn(evs, target)));
  const tidy = swaps.filter((i) => loose(swapAt(events, i)) <= loose(events));
  if (tidy.length && rng.bool(0.75)) swaps = tidy;
  const first = pick(rng, swaps);
  const apart = swaps.filter((i) => Math.abs(i - first) > 1);
  const swap = (i) => [{ change: (bar) => ({ ...bar, evs: swapAt(bar.evs, i) }), note: `Check the order of the values at places ${i + 1} and ${i + 2} against the original.` }];
  const oldMetre = [{ change: (bar) => ({ ...bar, ts: sig }), note: "The notes have changed value, so ask whether this time signature still fits them." }];
  // A bar that does not fill its time signature rules itself out, so where two swaps fit, half the sets have none.
  const axes = [swap(first), ...(apart.length ? [swap(pick(rng, apart))] : []), ...(apart.length && rng.bool() ? [] : [oldMetre])];
  const word = factor === 2 ? "twice" : "half";
  const original = staffOf(sig, flat);
  const ask = `Which bar is this one rewritten in notes of <b>${word} the value</b>?`;
  return staveChoices(rng, {
    ...asked(ask, original),
    explanation: `Every note and rest is written as the value ${factor === 2 ? "twice as long" : "half as long"}, so the beat changes too: ${sig} becomes <b>${target}</b>, with the same number of beats in the bar. Played with the new beat at the old beat's speed, it sounds the same.`,
    audio: rhythmAudio(flat),
    meta: { sig },
  }, crossedStaves(rng, axes, { evs: events, ts: target }, ({ evs, ts }) => staffOf(ts, { events: evs, barlines: [], beams: RM.beamsIn(evs, ts) })));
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
  const unit = compound ? m.unit : m.beat / 2;
  const small = RM.valueOfTicks(unit);
  const events = [];
  const tuplets = [];
  const beams = [];
  kinds.forEach((kind) => {
    const first = events.length;
    const value = kind !== "whole" ? small : RM.valueOfTicks(compound === slips.includes("dots") ? 2 * unit : 3 * unit);
    for (let k = 0; k < BEAT_KINDS[kind]; k++) events.push({ note: pitches[events.length], dots: 0, rest: false, ...value });
    const last = events.length - 1;
    if (kind === "whole") return;
    if (RM.beamable(events[first])) beams.push([first, last]);
    const needsTuplet = (kind === "halves") === compound;
    if (needsTuplet !== slips.includes("tuplets")) tuplets.push([first, last, kind === "halves" ? 3 : 2]);
  });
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

const api = { barTimeSignatureQuestion, groupingQuestion, restQuestion, valueOrderQuestion, valueRewriteQuestion, simpleCompoundQuestion };

export default api;
