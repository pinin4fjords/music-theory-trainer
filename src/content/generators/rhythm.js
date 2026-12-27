/* content/generators/rhythm.js - question generators for the rhythm strand:
 * note values, dots, tuplets, time signatures, metre and bar completion.
 *
 * A generator takes the seeded rng and returns a fresh Question (see
 * core/validate.js); content/curriculum.js wires it to its topics.
 */
import M from "../../music.js";
import N from "../../notation.js";
import curriculum from "../../core/curriculum-manifest.js";
import RM from "../../rhythm-model.js";
import helpers from "../helpers.js";
import gradeScope from "../grade-scope.js";
import rhythmBuild from "./rhythm-build.js";
import timeSignaturesData from "../data/time-signatures.js";

const { pick, itemFromSet, pickByAnswer, choices, crossed, crossedChoices, tieredChoices, taggedChoices, tagsOn, withNotes, staffBlock, asked, a11y, cap } = helpers;
const { pickInScope } = gradeScope;
const { TIMES, IRREGULAR_TIMES } = timeSignaturesData;
const { WRITTEN_SCOPE: SCOPE, TUPLET_VALUES } = curriculum;

// Lengths by value name, longest first.
const LENGTH = Object.fromEntries(Object.keys(RM.VALUE_NAME).sort((a, b) => RM.valueTicks(b, 0) - RM.valueTicks(a, 0))
  .map((duration) => [RM.VALUE_NAME[duration], RM.valueTicks(duration, 0)]));
const lengthOf = (() => {
  const ticks = new Map(Object.keys(RM.VALUE_NAME)
    .flatMap((duration) => [0, 1, 2].map((dots) => [RM.valueName({ duration, dots }), RM.valueTicks(duration, dots)])));
  return (name) => ticks.get(name);
})();
function nameOfLength(ticks) {
  const value = RM.valueOfTicks(ticks);
  return value && RM.valueName(value);
}

const FRACTION = { 0: "", 0.25: "¼", 0.5: "½", 0.75: "¾" };
// "3", "1½" or "½"; null for a count that is no whole number of quarters.
function mixed(count) {
  const part = FRACTION[count % 1];
  return part === undefined ? null : `${Math.floor(count) || (part ? "" : 0)}${part}`;
}
const plural = (count, noun) => `${mixed(count)} ${noun}${count > 1 ? "s" : ""}`;

// How long a value picked by name lasts, counted in `unit`s.
function valueNote(name, unit) {
  if (name === unit) return `A <b>${name}</b> is only one of them.`;
  const count = lengthOf(name) / LENGTH[unit];
  return count < 1 ? `A <b>${name}</b> is shorter than a single ${unit}.`
    : mixed(count) && `A <b>${name}</b> lasts as long as ${plural(count, unit)}.`;
}
// What a picked count of `unit`s adds up to, beside the value asked about, which is
// called `called`.
function countNote(count, unit, whole, called = `a ${whole}`) {
  const ticks = count * LENGTH[unit];
  const name = nameOfLength(ticks);
  return `${count} ${unit}${count > 1 ? "s" : ""} ${count > 1 ? "last" : "lasts"} `
    + (name ? `as long as a <b>${name}</b>.` : `${ticks > lengthOf(whole) ? "longer" : "less time"} than ${called}.`);
}

const REST_SHARE = 0.35;
/** @type {[string, string, number][]} */
const VALUE_PAIRS = [
  ["semibreve", "minims", 2], ["minim", "crotchets", 2], ["crotchet", "quavers", 2], ["quaver", "semiquavers", 2],
  ["semibreve", "crotchets", 4], ["minim", "quavers", 4], ["crotchet", "semiquavers", 4],
  ["semibreve", "quavers", 8], ["minim", "semiquavers", 8], ["semibreve", "semiquavers", 16],
];
// The shorter end of the tree (demisemiquaver) and the longer (breve), used by
// the grades that introduce them. Counts stop at 16: the written paper asks
// how many crotchets make a breve, not how many semiquavers.
const VALUE_PAIRS_DEMI = [
  ["semiquaver", "demisemiquavers", 2], ["dotted semiquaver", "demisemiquavers", 3], ["quaver", "demisemiquavers", 4],
  ["dotted quaver", "demisemiquavers", 6], ["crotchet", "demisemiquavers", 8], ["minim", "demisemiquavers", 16],
];
const VALUE_PAIRS_BREVE = [
  ["breve", "semibreves", 2], ["breve", "minims", 4], ["breve", "crotchets", 8], ["breve", "quavers", 16],
];
/** How many of one note value fill another, as a subject for meta.about. */
const valueFact = (long, short) => `${short}s in a ${long}`;

// Asked both ways round: how many short notes fill a long one, and which long
// note a run of short ones adds up to. Wrong names and counts come from the
// same pairs, so no grade meets a value it has not learned and any choice could
// be right for another pair.
function noteValueQuestion(rng, pairs) {
  const set = pairs || VALUE_PAIRS;
  const asksName = rng.bool();
  const counts = [...new Set(set.map(([, , count]) => String(count)))];
  const slips = (count) => [String(count * 2), String(count / 2)].filter((c) => counts.includes(c));
  const answerOf = asksName ? ([b]) => b : ([, , count]) => String(count);
  const longs = [...new Set(set.map(([b]) => b))];
  const { item: [big, small, n], list } = itemFromSet(rng, set, pickByAnswer(rng, set, answerOf), answerOf, ([b, , count]) => (asksName ? choices(rng, b, longs)
    : tieredChoices(rng, String(count), [slips(count), counts])));
  const smallSingular = small.replace(/s$/, "");
  const explanation = `A ${big} lasts <b>${n} ${small}</b>. ${N.glyph(big)} = ${n} × ${N.glyph(smallSingular)}`;
  if (asksName) {
    // With one long value in the set, asking for it would always have the
    // same answer, so ask for the short one instead.
    if (set.every(([b]) => b === big)) {
      return withNotes({
        prompt: `Which note fits exactly <b>${n}</b> times into a <b>${N.signValues(big)}</b>?`,
        choices: choices(rng, smallSingular, set.map(([, s]) => s.replace(/s$/, ""))),
        answer: smallSingular,
        explanation,
        meta: { type: "noteValue", about: [valueFact(big, smallSingular)], ask: "short" },
      }, (c) => (lengthOf(c) > lengthOf(big) ? `A <b>${c}</b> is longer than a ${big}.`
        : `<b>${plural(lengthOf(big) / lengthOf(c), c)}</b> fit into a ${big}.`));
    }
    return withNotes({
      prompt: `Which single note lasts as long as <b>${n} ${N.signValues(small)}</b>?`,
      choices: list,
      answer: big,
      explanation,
      meta: { type: "noteValue", about: [valueFact(big, smallSingular)], ask: "long" },
    }, (c) => valueNote(c, smallSingular));
  }
  const distractors = tagsOn(list, String(n), slips(n).map((c) => [c, "value-halving"]));
  return withNotes({
    prompt: `How many <b>${N.signValues(small)}</b> fit in a <b>${N.signValues(big)}</b>?`,
    choices: list,
    answer: String(n),
    explanation,
    meta: { type: "noteValue", about: [valueFact(big, smallSingular)], ask: "count", n, big, small, distractors },
  }, (c) => countNote(Number(c), smallSingular, big));
}
// How long a rest lasts, from its sign alone. Each of `items` is [value, unit]; `items`
// holds other rests than the new ones, so that the sign has to be read.
function restLengthQuestion(rng, items) {
  const pool = items.map(([value, unit]) => ({ value, unit, n: lengthOf(value) / LENGTH[unit] }));
  const counts = [...new Set(pool.map((x) => String(x.n)))];
  const { item: { value, unit, n }, list } = itemFromSet(rng, pool, pickByAnswer(rng, pool, (x) => x.n), (x) => String(x.n), (x) => choices(rng, String(x.n), counts));
  const { duration, dots } = RM.valueOfTicks(lengthOf(value));
  const plain = RM.valueTicks(duration, 0) / LENGTH[unit];
  const sum = [plain, plain / 2, plain / 4].slice(0, dots + 1).join(" + ");
  const spec = { clef: "treble", notes: [{ duration: "w" }, { duration, dots, rest: true }, { duration: "w" }].map((v) => ({ ...M.spelled("B", 0, 4), ...v })) };
  return withNotes({
    ...asked(`How many <b>${N.signValues(unit + "s")}</b> last as long as this rest?`, spec),
    choices: list,
    answer: String(n),
    explanation: `This is a <b>${value} rest</b>, which lasts as long as a ${value}: <b>${plural(n, unit)}</b>.`
      + (dots ? ` Rests take dots exactly as notes do: ${sum} = ${n}.` : ""),
    meta: { type: "restValue", rest: `${value} rest` },
  }, (c) => countNote(Number(c), unit, value, "this rest"));
}
// Two notes joined by a tie, the first at least as long, and the value to count them in.
const TIED_PAIRS = [
  ["minim", "crotchet", "crotchet"], ["crotchet", "quaver", "quaver"], ["quaver", "semiquaver", "semiquaver"],
  ["minim", "minim", "crotchet"], ["crotchet", "crotchet", "quaver"],
  ["semibreve", "crotchet", "crotchet"], ["minim", "quaver", "quaver"], ["crotchet", "semiquaver", "semiquaver"],
  ["semibreve", "minim", "crotchet"], ["minim", "crotchet", "quaver"], ["crotchet", "quaver", "semiquaver"],
].map(([first, second, unit]) => ({ first, second, unit, n: (LENGTH[first] + LENGTH[second]) / LENGTH[unit] }));
function tiedLengthQuestion(rng) {
  const { first, second, unit, n } = pickByAnswer(rng, TIED_PAIRS, (x) => x.n);
  const pitch = M.spelled(pick(rng, ["G", "A", "B"]), 0, 4);
  const spec = { clef: "treble", notes: [first, second].map((value, i) => ({ ...pitch, duration: RM.valueOfTicks(LENGTH[value]).duration, tieToNext: i === 0 })) };
  const parts = [first, second].map((value) => LENGTH[value] / LENGTH[unit]);
  return withNotes({
    ...asked(`How many <b>${N.signValues(unit + "s")}</b> last as long as these two tied notes together?`, spec),
    choices: choices(rng, String(n), [...new Set(TIED_PAIRS.map((x) => String(x.n)))]),
    answer: String(n),
    explanation: `A tie joins two notes of the same pitch into one long note, so add them up: ${parts.join(" + ")} = <b>${plural(n, unit)}</b>.`,
    meta: { type: "tiedValue" },
  }, (c) => `The first note lasts ${plural(parts[0], unit)}. ${Number(c) > n ? "The second does not add that many more." : "Add on all of the second note."}`);
}
const TIME_CATS = ["simple duple", "simple triple", "simple quadruple", "compound duple", "compound triple", "compound quadruple"];
function timeClassifyQuestion(rng, grade = 3) {
  const sig = pickInScope(rng, grade, "timeSignatures");
  const t = TIMES.find((x) => x.sig === sig);
  const [kind, count] = t.cat.split(" ");
  const top = Number(t.sig.split("/")[0]);
  const tagged = [];
  if (kind === "compound") tagged.push([`simple ${count}`, "compound-grouping"]);
  else if (top % 3 === 0) tagged.push([`compound ${count}`, "compound-top-number"]);
  const list = crossedChoices(rng, [kind, count], TIME_CATS.map((c) => c.split(" ")), (parts) => parts.join(" "), () => choices(rng, t.cat, TIME_CATS));
  return withNotes({
    prompt: `How is the time signature <b>${t.sig}</b> described?`,
    choices: list,
    answer: t.cat,
    explanation: `<b>${t.sig}</b> is <b>${t.cat}</b>: ${t.why}.`,
    meta: { type: "metre", sig: t.sig, distractors: tagsOn(list, t.cat, tagged) },
  }, (c) => {
    const [kindOf, countOf] = c.split(" ");
    const beats = { duple: "two", triple: "three", quadruple: "four" }[countOf];
    return `<b>${cap(c)}</b> means ${beats} beats in a bar, each dividing into ${kindOf === "compound" ? "three" : "two"}.`;
  });
}
// A dot adds half, so each plain pair holding 2, 4 or 8 holds 3, 6 or 12 when dotted.
const DOTTED_PAIRS = VALUE_PAIRS.filter(([, , n]) => n <= 8).map(([b, s, n]) => [b, s, (n * 3) / 2]);
// Each pair as a dotted note, and as a dotted rest where Grade 2 names one.
const DOTTED_ITEMS = DOTTED_PAIRS.flatMap(([base, small, n]) => [false, true]
  .map((rest) => ({ base, small, n, rest, whole: `dotted ${base}${rest ? " rest" : ""}` }))
  .filter(({ rest, whole }) => !rest || SCOPE[2].rests.includes(whole)));
const G2_ADDED_VALUES = [...SCOPE[2].added.noteValues, ...SCOPE[2].added.rests];
const G2_DOTTED_ADDED = DOTTED_ITEMS.filter(({ whole }) => G2_ADDED_VALUES.includes(whole));
// Half the time a dotted value beside others with the same dots, so that dots
// alone don't point to it; otherwise beside one other, and both with `fewer`.
function dottedChoices(rng, dots, fewer, plain, pool) {
  if (rng.bool()) return choices(rng, dots + plain, pool.map((v) => dots + v));
  const other = pick(rng, pool.filter((v) => v !== plain));
  return rng.shuffle(crossed(rng, (swap, drop) => (drop ? fewer : dots) + (swap ? other : plain)));
}
function dottedPairQuestion(rng) {
  // Grade 2 adds a single dotted note, so the additions are mostly met in the counts.
  const asksName = rng.bool(1 / 3);
  const counted = rng.bool(0.65) ? G2_DOTTED_ADDED : DOTTED_ITEMS;
  const counts = DOTTED_PAIRS.map(([, , count]) => String(count));
  const slipsOf = ({ n: count }) => [[String((count * 2) / 3), "dot-ignored"], [String((count * 4) / 3), "dot-doubles"]];
  const { item, list: countList } = itemFromSet(rng, counted, pickByAnswer(rng, counted, (x) => x.n), (x) => String(x.n),
    (x) => tieredChoices(rng, String(x.n), [[pick(rng, slipsOf(x))[0]], counts]));
  const { base, small, n, rest, whole } = asksName ? pickByAnswer(rng, DOTTED_ITEMS.filter((x) => !x.rest), (x) => x.base) : item;
  const plainValue = rest ? `${base} rest` : base;
  const explanation = `A ${plainValue} lasts ${(n * 2) / 3} ${small}, and the dot adds half as much again (${n / 3} more), so a ${whole} lasts <b>${n} ${small}</b>.`
    + (rest ? " Rests take dots exactly as notes do." : "");
  const plain = (n * 2) / 3;
  if (asksName) {
    const answer = `dotted ${base}`;
    const list = dottedChoices(rng, "dotted ", "", base, [...new Set(DOTTED_PAIRS.map(([b]) => b))]);
    return withNotes({
      prompt: `Which note lasts as long as <b>${n} ${N.signValues(small)}</b>?`,
      choices: list,
      answer,
      explanation,
      meta: { type: "dotted", about: [valueFact(whole, small.replace(/s$/, ""))], ask: "name", base, plain, value: whole, distractors: tagsOn(list, answer, [[base, "dot-ignored"]]) },
    }, (c) => valueNote(c, small.replace(/s$/, "")));
  }
  const distractors = tagsOn(countList, String(n), slipsOf(item));
  return withNotes({
    prompt: `How many <b>${N.signValues(small)}</b> fill a <b>${N.signValues(whole)}</b>?`,
    choices: countList,
    answer: String(n),
    explanation,
    meta: { type: "dotted", about: [valueFact(whole, small.replace(/s$/, ""))], ask: "count", plain, value: whole, distractors },
  }, (c) => countNote(Number(c), small.replace(/s$/, ""), whole.replace(" rest", "")));
}
// A double dot adds half and then a quarter, so a count comes out whole only in
// a unit a quarter of the note or shorter, and the paper goes no shorter than
// an eighth. That makes 7 or 14 units, so a count is asked of single-dotted
// notes too, which make 6 or 12: the number of dots has to be read.
const DOUBLE_DOTTED = SCOPE[4].noteValues.filter((v) => v.startsWith("double-dotted ")).map((v) => v.split(" ")[1]);
const DOUBLE_DOT_UNITS = DOUBLE_DOTTED.flatMap((name) => Object.keys(LENGTH)
  .filter((unit) => [4, 8].includes(LENGTH[name] / LENGTH[unit])).map((unit) => [name, unit]));
// Only a semibreve is four or eight crotchets, so a count of crotchets could only be 6 or 7.
const COUNTED_UNITS = DOUBLE_DOT_UNITS.filter(([, unit]) => unit !== "crotchet");
const DOTTED_RESTS = COUNTED_UNITS.filter(([name]) => name !== "semibreve")
  .flatMap(([name, unit]) => ["dotted", "double-dotted"].map((dots) => [`${dots} ${name}`, unit]));
function dottedValueQuestion(rng) {
  if (rng.bool(REST_SHARE)) return restLengthQuestion(rng, DOTTED_RESTS);
  const asksName = rng.bool();
  const [name, unit] = asksName ? pickByAnswer(rng, DOUBLE_DOT_UNITS, ([value]) => value) : pick(rng, COUNTED_UNITS);
  const base = LENGTH[name] / LENGTH[unit];
  const oneDot = base + base / 2;
  const dd = oneDot + base / 4;
  const doubleWhy = `A ${name} is ${base} ${unit}s. The first dot adds half (${base / 2}), the second dot adds half again (${base / 4}): ${base} + ${base / 2} + ${base / 4} = <b>${dd}</b>.`;
  // Fewer dots are sometimes right, or they would show that a choice is wrong.
  const single = rng.bool(asksName ? 0.25 : 0.5);
  const total = single ? oneDot : dd;
  const explanation = !single ? doubleWhy : `A ${name} is ${base} ${unit}s, and one dot adds half (${base / 2}): ${base} + ${base / 2} = <b>${oneDot}</b>. A second dot would add ${base / 4} more.`;
  if (asksName) {
    const [dots, others] = single ? ["dotted ", ["double-dotted "]] : ["double-dotted ", ["", "dotted "]];
    const answer = dots + name;
    const list = dottedChoices(rng, dots, pick(rng, others), name, DOUBLE_DOTTED);
    return withNotes({
      prompt: `Which note lasts as long as <b>${total} ${N.signValues(unit + "s")}</b>?`,
      choices: list,
      answer,
      meta: { about: [valueFact(answer, unit)], ...(single ? { type: "dotted", base: name, plain: base } : { type: "doubleDotted", plain: name }), ask: "name", distractors: tagsOn(list, answer, [[name, "dot-ignored"]]) },
      explanation,
    }, (c) => valueNote(c, unit));
  }
  const whole = `${single ? "" : "double-"}dotted ${name}`;
  const answer = String(total);
  const slips = [[String(oneDot), "double-dot-one-dot"], [String(base * 2), "double-dot-halves"]];
  const counts = ["6", "7", "12", "14"];
  // Now and then the slip of adding half for each dot takes the place of a count that could be right.
  const list = tieredChoices(rng, answer, [[String(oneDot), String(dd)], rng.bool(0.25) ? [slips[1][0]] : [], counts]);
  return withNotes({
    prompt: `A <b>${N.signValues(whole)}</b> lasts how many ${N.signValues(unit + "s")}?`,
    choices: list,
    answer,
    meta: single ? { type: "dotted", ask: "count", plain: base }
      : { type: "doubleDotted", plain: base, distractors: tagsOn(list, answer, slips) },
    explanation,
  }, (c) => countNote(Number(c), unit, whole));
}
const TUPLETS = {
  triplet: {
    played: 3, normal: 2,
    a: "3 notes in the time of 2", d: {
      "2 notes in the time of 3": "A triplet is named for how many notes it has.",
      "3 notes in the time of 4": "Three quavers in the time of four would fill two crotchet beats. A quaver triplet fills one.",
      "3 notes in the time of 1": "Three quavers in the time of one would fill half a crotchet beat. A quaver triplet fills a whole one.",
    },
    why: "it fits three equal notes into the time of two, so it appears in simple time",
    values: TUPLET_VALUES[2].triplet,
  },
  duplet: {
    played: 2, normal: 3,
    a: "2 notes in the time of 3", d: {
      "3 notes in the time of 2": "A duplet is named for how many notes it has.",
      "2 notes in the time of 4": "Two quavers in the time of four would last longer than one dotted-crotchet beat. A quaver duplet fills exactly one.",
      "3 notes in the time of 4": "A duplet is named for how many notes it has.",
    },
    why: "it spreads two equal notes over a space that normally holds three, so it appears in compound time",
    values: TUPLET_VALUES[4].duplet,
  },
};
// Every { value, groups, target } in which one, two or four tuplets of a value
// fill a single note no longer than a dotted semibreve.
const tupletFills = ({ values, normal }) => values
  .flatMap((value) => [1, 2, 4].map((groups) => ({ value, groups, ticks: groups * normal * LENGTH[value] })))
  .filter(({ ticks }) => ticks <= lengthOf("dotted semibreve") && nameOfLength(ticks))
  .map(({ value, groups, ticks }) => ({ value, groups, target: nameOfLength(ticks) }));
const TUPLET_FILLS = Object.fromEntries(Object.entries(TUPLETS).map(([kind, t]) => [kind, tupletFills(t)]));
const DEMI_TRIPLETS = tupletFills({ ...TUPLETS.triplet, values: TUPLET_VALUES[3].triplet });
const GROUPS_WORD = { 2: "Two", 4: "Four" };
// `groups` tuplets of the named value on one line, beamed where it beams.
function tupletSpec(value, played, normal, groups = 1) {
  const duration = Object.keys(RM.VALUE_NAME).find((d) => RM.VALUE_NAME[d] === value);
  const spans = Array.from({ length: groups }, (_, g) => [g * played, (g + 1) * played - 1]);
  return {
    clef: "treble", tuplets: spans.map(([a, b]) => [a, b, normal]),
    beams: RM.beamable({ duration }) ? spans : [],
    notes: Array.from({ length: groups * played }, () => ({ letter: "A", accidental: 0, octave: 4, duration })),
  };
}
const SPAN_NAMES = ["semibreve", "minim", "crotchet", "quaver", "dotted minim", "dotted crotchet", "dotted quaver"];
function tupletQuestion(rng, kind) {
  const t = TUPLETS[kind];
  const form = rng.int(0, 2);
  if (form === 0) {
    return withNotes({
      prompt: `What does <b>a ${kind}</b> mean?`,
      choices: choices(rng, t.a, Object.keys(t.d)),
      answer: t.a,
      explanation: `A ${kind} means <b>${t.a}</b> - ${t.why}.`,
    }, (c) => t.d[c]);
  }
  if (form === 2) return tupletCountQuestion(rng, kind, TUPLET_FILLS[kind]);
  const fill = pickByAnswer(rng, TUPLET_FILLS[kind].filter((x) => x.groups <= 2 && SPAN_NAMES.includes(x.target)), (x) => x.value);
  const { value: v, groups, target } = fill;
  const group = groups > 1 ? `Two ${kind}s of ${v}s, one after the other,` : `A ${kind} of ${t.played} ${v}s`;
  const ask = `${group} last${groups > 1 ? "" : "s"} as long as which single note?`;
  const spec = tupletSpec(v, t.played, t.normal, groups);
  return withNotes({
    prompt: ask + staffBlock(spec),
    a11yText: a11y(ask, spec),
    choices: choices(rng, target, SPAN_NAMES.filter((n) => n !== v)),
    answer: target,
    explanation: tupletFillWhy(kind, fill),
    meta: { about: [`${kind} of ${v}s`] },
  }, (c) => valueNote(c, v));
}
function tupletFillWhy(kind, { value, groups, target }) {
  const { played, normal } = TUPLETS[kind];
  return `A ${kind} plays <b>${played}</b> ${value}s in the time of <b>${normal}</b> ordinary ones, which together make a <b>${nameOfLength(normal * LENGTH[value])}</b>.`
    + (groups > 1 ? ` ${GROUPS_WORD[groups]} groups make a <b>${target}</b>.` : "");
}
// How many notes of a tuplet fill a longer note, for one of `fills`.
function tupletCountQuestion(rng, kind, fills) {
  const t = TUPLETS[kind];
  const fill = pickByAnswer(rng, fills, (x) => x.groups);
  const { value: v, groups, target } = fill;
  const n = String(t.played * groups);
  // The count without the tuplet, for one, two or four groups. It is drawn whatever the
  // answer, as the right number of groups would show which count is right.
  const plainCount = String(t.normal * pick(rng, [1, 2, 4]));
  return withNotes({
    prompt: `How many ${kind} <b>${N.signValues(v + "s")}</b> fill a <b>${N.signValues(target)}</b>?`,
    choices: rng.shuffle([...[1, 2, 4].map((k) => String(t.played * k)), plainCount]),
    answer: n,
    explanation: tupletFillWhy(kind, fill),
    meta: { about: [`${kind} of ${v}s`] },
  }, (c) => {
    const picked = Number(c);
    if (picked % t.played) return `${cap(kind)}s come in whole groups, and ${c} does not make a whole number of them.`;
    const made = picked / t.played;
    const name = nameOfLength(made * t.normal * LENGTH[v]);
    return `${c} of them make ${plural(made, kind)}, ${name ? `lasting as long as a <b>${name}</b>` : `which is too many for a ${target}`}.`;
  });
}
// Grade 4 also drills the breve (the longest common value) by value.
const BREVE_RESTS = ["breve", "semibreve", "minim"].flatMap((value) => ["minim", "crotchet", "quaver"]
  .filter((unit) => unit !== value).map((unit) => [value, unit]));
function breveValueQuestion(rng) {
  return rng.bool(REST_SHARE) ? restLengthQuestion(rng, BREVE_RESTS) : noteValueQuestion(rng, VALUE_PAIRS_BREVE);
}
const BASIC_RESTS = VALUE_PAIRS.map(([value, unit]) => [value, unit.replace(/s$/, "")]);
function basicValueQuestion(rng) {
  const r = rng.next();
  if (r < 0.2) return tiedLengthQuestion(rng);
  return r < 0.4 ? restLengthQuestion(rng, BASIC_RESTS) : noteValueQuestion(rng);
}
const DEMI_RESTS = VALUE_PAIRS_DEMI.map(([value]) => [value, "demisemiquaver"]);
function demisemiquaverValueQuestion(rng) {
  if (rng.bool(0.15)) return tupletCountQuestion(rng, "triplet", DEMI_TRIPLETS);
  return rng.bool(REST_SHARE) ? restLengthQuestion(rng, DEMI_RESTS) : noteValueQuestion(rng, VALUE_PAIRS_DEMI);
}

// Grade 1: a time signature is two stacked numbers, not a fraction. The top
// counts the beats in a bar; the bottom names the beat (by how many fit a
// semibreve: 2 = minim, 4 = crotchet, 8 = quaver).
const SIMPLE_BEAT_UNIT = { 2: M.BEAT_UNIT[2], 4: M.BEAT_UNIT[4], 8: M.BEAT_UNIT[8] };
// Time-signature choices led by the answer the other number would give.
function timesigChoices(rng, sig, ask, answer, pool) {
  const [top, bottom] = sig.split("/").map(Number);
  const swapped = ask === "beats" ? String(bottom) : M.BEAT_UNIT[top];
  const tagged = top !== bottom && pool.includes(swapped) ? [[swapped, "timesig-top-bottom"]] : [];
  const { choices: list, distractors } = taggedChoices(rng, answer, tagged, pool);
  return { choices: list, answer, meta: { type: "timesig", sig, ask, distractors } };
}

const beatsNote = (beats, bottom) => `A bar of ${beats} of these beats would be written <b>${beats}/${bottom}</b>.`;
const unitNote = (unit) => `A <b>${unit}</b> beat is shown by a bottom number of ${LENGTH.semibreve / LENGTH[unit]}.`;

function simpleTimeQuestion(rng, grade = 1) {
  const asksBeats = rng.bool();
  const sig = pickByAnswer(rng, SCOPE[grade].timeSignatures, (s) => s.split("/")[asksBeats ? 0 : 1]);
  const [top, bottom] = sig.split("/").map(Number);
  if (asksBeats) {
    return withNotes({
      prompt: `How many beats are in each bar of <b>${sig}</b>?`,
      ...timesigChoices(rng, sig, "beats", String(top), ["2", "3", "4", "6"]),
      explanation: `A time signature is two numbers stacked, not a fraction. The <b>top</b> number counts the beats in a bar and the <b>bottom</b> names the beat, so <b>${sig}</b> has <b>${top}</b> beats per bar. The bar-line falls after every ${top} beats.`,
    }, (c) => beatsNote(c, bottom));
  }
  const unit = SIMPLE_BEAT_UNIT[bottom];
  const mapStr = Object.entries(SIMPLE_BEAT_UNIT)
    .map(([b, u]) => (Number(b) === bottom ? `<b>${b} = ${u}</b>` : `${b} = ${u}`))
    .join(", ");
  return withNotes({
    prompt: `In <b>${sig}</b>, which note value gets one beat?`,
    ...timesigChoices(rng, sig, "unit", unit, ["crotchet", "minim", "quaver", "semibreve"]),
    explanation: `The bottom number names the beat by how many fill a semibreve: ${mapStr}. So in <b>${sig}</b> the beat is a <b>${unit}</b>. (The bottom is a power of two because every note value is reached by halving the semibreve.)`,
  }, unitNote);
}

// Grade 1 bar completion: a notated bar with one value missing. Lengths are
// in quavers. A gap sits only where that value is idiomatic: a minim on beat
// 1 or 3 of 4/4 (beat 1 or 2 of 3/4, notes only), a crotchet on any beat, a
// quaver sharing its beat with a written quaver, a dotted minim on beat 1 of 4/4.
const BAR_VALUES = {
  "dotted minim": { len: 6, duration: "h", dots: 1 },
  minim: { len: 4, duration: "h" },
  crotchet: { len: 2, duration: "q" },
  quaver: { len: 1, duration: "8" },
};
const BAR_PITCHES = M.scale("C", "major");

function minimFits(barLen, p) { return barLen === 8 ? p % 4 === 0 : p === 0 || p === 2; }

function barCompletionQuestion(rng) {
  const isRest = rng.bool();
  const pool = ["crotchet", "quaver", "minim", ...(isRest ? [] : ["dotted minim"])];
  const value = pick(rng, pool);
  const long = value === "dotted minim" || (value === "minim" && isRest);
  const shortest = long ? 8 : value === "minim" ? 6 : 4;
  const sig = pick(rng, SCOPE[1].timeSignatures.filter((s) => Number(s.split("/")[0]) * 2 >= shortest));
  const barLen = Number(sig.split("/")[0]) * 2;
  const gapLen = BAR_VALUES[value].len;

  let gapAt;
  if (value === "minim") gapAt = pick(rng, [0, 2, 4].filter((p) => p + 4 <= barLen && minimFits(barLen, p)));
  else if (value === "dotted minim") gapAt = 0;
  else if (value === "crotchet") gapAt = 2 * rng.int(0, barLen / 2 - 1);
  else gapAt = rng.int(0, barLen - 1);

  const pitch = () => Object.assign({}, pick(rng, BAR_PITCHES));
  const note = (name) => Object.assign(pitch(), { duration: BAR_VALUES[name].duration, dots: BAR_VALUES[name].dots || 0 });
  const columns = [];
  const beams = [];
  function fill(from, to) {
    let p = from;
    while (p < to) {
      const options = ["crotchet", "quavers"];
      if (p + 4 <= to && minimFits(barLen, p)) options.push("minim");
      if (p === 0 && barLen === 8 && to - p >= 6) options.push("dotted minim");
      const choice = pick(rng, options);
      if (choice === "quavers") {
        beams.push([columns.length, columns.length + 1]);
        columns.push(note("quaver"), note("quaver"));
        p += 2;
      } else {
        columns.push(note(choice));
        p += BAR_VALUES[choice].len;
      }
    }
  }
  const gap = { gap: true, duration: BAR_VALUES[value].duration, dots: BAR_VALUES[value].dots || 0 };
  if (value === "quaver") {
    const beat = gapAt - (gapAt % 2);
    fill(0, beat);
    if (gapAt % 2) columns.push(note("quaver"), gap); else columns.push(gap, note("quaver"));
    fill(beat + 2, barLen);
  } else {
    fill(0, gapAt);
    columns.push(gap);
    fill(gapAt + gapLen, barLen);
  }

  const kind = isRest ? "rest" : "note";
  const label = (name) => (isRest ? name + " rest" : name);
  const answer = label(value);
  const spec = { clef: "treble", timeSignature: sig, beams, notes: columns };
  const filledAt = columns.findIndex((c) => c.gap);
  const filled = columns.slice();
  filled[filledAt] = isRest ? { rest: true, duration: gap.duration } : Object.assign(pitch(), { duration: gap.duration, dots: gap.dots });
  const beats = (len) => (len === 1 ? "half a beat" : `${len / 2} beat${len === 2 ? "" : "s"}`);
  return withNotes({
    prompt: `Which single <b>${kind}</b> completes this bar of <b>${sig}</b>?` + staffBlock(spec),
    a11yText: a11y(`Which single ${kind} completes this bar of ${sig}?`, spec),
    choices: choices(rng, answer, pool.map(label)),
    answer,
    explanation: `<b>${sig}</b> holds ${barLen / 2} crotchet beats. The written values fill ${beats(barLen - gapLen)}, so the gap is ${beats(gapLen)}: a <b>${answer}</b>.`
      + staffBlock(Object.assign({}, spec, { notes: filled, beams: RM.beamsIn(filled, sig) })),
  }, (c) => {
    const total = (barLen - gapLen + BAR_VALUES[c.replace(" rest", "")].len) / 2;
    return `A <b>${c}</b> would make the bar add up to ${plural(total, "beat")}.`;
  });
}

// Grade 5: irregular (asymmetric) metre. A prime top number won't split into
// equal 2s or 3s, so the bar falls into unequal groups - the lopsided lilt of
// Balkan folk dance and a lot of 20th-century music.
function irregularTimeQuestion(rng) {
  const t = pick(rng, IRREGULAR_TIMES);
  if (rng.bool(2 / 3)) {
    const says = (x) => `${x.beats} ${x.unit} beats`;
    return withNotes({
      prompt: `What is in each bar of <b>${t.sig}</b>?`,
      choices: rng.shuffle(IRREGULAR_TIMES.map(says)),
      answer: says(t),
      explanation: `The top number counts the beats and the bottom number names the note value counted, so <b>${t.sig}</b> holds <b>${says(t)}</b>. Because ${t.beats} won't divide evenly into 2s or 3s, the beats clump into unequal groups (often ${t.group}) - the source of irregular metre's off-balance drive.`,
      meta: { type: "timesig", about: [`bars of ${t.sig}`], sig: t.sig },
    }, (c) => `A bar of ${c} would be written <b>${IRREGULAR_TIMES.find((x) => says(x) === c).sig}</b>.`);
  }
  return withNotes({
    prompt: `Which of these is an <b>irregular</b> (asymmetric) time signature?`,
    choices: choices(rng, t.sig, ["2/4", "3/4", "4/4", "6/8", "9/8", "12/8"]),
    answer: t.sig,
    explanation: `<b>${t.sig}</b> is irregular: its beats group unevenly (${t.group}). The others divide cleanly into twos (simple/compound duple), threes (triple) or fours. Holst put 'Mars' in five and Brubeck's 'Take Five' is in 5/4.`,
  }, (c) => `The beats of <b>${c}</b> fall into equal groups: it is ${TIMES.find((x) => x.sig === c).cat} time.`);
}

// Grade 5: irregular divisions of simple time values. Note values only halve,
// so a beat splits naturally into 2, 4 or 8. A group of 5 or 6 has no note
// value of its own; it borrows the next smaller value and is played in the
// time of four of them, with the count written over the group.
const IRREGULAR_GROUPS = SCOPE[5].added.tuplets.map((name) => ({ name, count: rhythmBuild.TUPLET_KINDS[name].notes }));
const DIVISION_VALUES = [
  { name: "semiquaver", duration: "16", whole: "crotchet", crotchets: 1 },
  { name: "quaver", duration: "8", whole: "minim", crotchets: 2 },
  { name: "demisemiquaver", duration: "32", whole: "quaver", crotchets: 0.5 },
];
const GAP_NAMES = { 1: "crotchet", 2: "minim", 3: "dotted minim" };
const DIVISION_BARS = DIVISION_VALUES.slice(0, 2).flatMap((value) => [2, 3, 4].flatMap((bar) => [0, 1]
  .map((fillers) => ({ value, bar, fillers, gap: bar - value.crotchets - fillers }))
  .filter(({ gap }) => GAP_NAMES[gap])));
const beatCount = (n) => (n === 1 ? "one beat" : n + " beats");
function irregularDivisionQuestion(rng) {
  const group = pick(rng, IRREGULAR_GROUPS);
  if (rng.bool(0.4)) {
    const value = pick(rng, DIVISION_VALUES);
    const asCount = rng.bool();
    const answer = asCount ? "4" : value.whole;
    const ask = `In simple time, a ${group.name} of ${value.name}s `
      + (asCount ? `is played in the time of how many ${value.name}s?` : "lasts as long as which single note?");
    const prompt = ask.replace(group.name, `<b>${group.name}</b>`);
    const spec = tupletSpec(value.name, group.count, 4);
    return withNotes({
      // A sextuplet's bracket is printed 6:4, which would answer the count.
      ...(asCount ? { prompt: N.signValues(prompt) } : { prompt: prompt + staffBlock(spec), a11yText: a11y(ask, spec) }),
      choices: asCount
        ? choices(rng, answer, ["2", "3", "8", ...IRREGULAR_GROUPS.map((g) => String(g.count))])
        : choices(rng, answer, ["semiquaver", "quaver", "crotchet", "minim", "semibreve"]),
      answer,
      explanation: `A ${group.name} squeezes <b>${group.count}</b> ${value.name}s into the time of <b>4</b>, so the group lasts one <b>${value.whole}</b>. Note values only halve, giving groups of 2, 4 or 8; a group of 5 or 6 fits none of those, so it borrows the next value down and the small ${group.count} over it tells the player to fit them evenly into that space.`,
      meta: { about: [`${group.name} of ${value.name}s`] },
    }, (c) => {
        if (!asCount) return valueNote(c, value.name);
        return Number(c) === group.count ? `${c} is how many are played, not how many they replace.` : countNote(Number(c), value.name, value.whole);
      });
  }
  const { value, bar, fillers, gap } = pickByAnswer(rng, DIVISION_BARS, (x) => x.gap);
  const sig = `${bar}/4`;
  const start = rng.int(2, 6);
  const dir = start > 4 ? -1 : 1;
  const tuplet = Array.from({ length: group.count }, (_, i) =>
    Object.assign(M.fromDiatonic(4 * 7 + start + dir * i), { duration: value.duration }));
  const filler = Array.from({ length: fillers }, () => ({ letter: "G", accidental: 0, octave: 4, duration: "q" }));
  const gapName = GAP_NAMES[gap];
  const gapValue = BAR_VALUES[gapName];
  const last = group.count - 1;
  const spec = {
    clef: "treble", timeSignature: sig, tuplets: [[0, last, 4]], beams: [[0, last]],
    notes: [...tuplet, ...filler, { gap: true, duration: gapValue.duration, dots: gapValue.dots || 0 }],
  };
  const used = value.crotchets + fillers;
  return withNotes({
    prompt: `Which single <b>note</b> completes this bar of <b>${sig}</b>?` + staffBlock(spec),
    a11yText: a11y(`Which single note completes this bar of ${sig}?`, spec),
    choices: choices(rng, gapName, Object.values(GAP_NAMES)),
    answer: gapName,
    explanation: `The ${group.name} plays ${group.count} ${value.name}s in the time of 4, so it lasts one ${value.whole}. That uses ${beatCount(used)} of ${bar}, leaving ${beatCount(gap)}: a <b>${gapName}</b>.`,
  }, (c) => `A <b>${c}</b> would make the bar add up to ${plural(used + lengthOf(c) / LENGTH.crotchet, "beat")}.`);
}

// --- The whole-bar rest ---------------------------------------------------

// The rests that add up to a bar, which a silent bar does not use.
const COUNTED_OUT = { "2/4": ["a minim rest", "two crotchet rests"], "3/4": ["a minim rest and a crotchet rest", "three crotchet rests"],
  "4/4": ["two minim rests", "four crotchet rests"] };

// Grade 1: which rest a silent bar takes, or how long the semibreve rest in
// a silent bar lasts.
function wholeBarRestQuestion(rng) {
  const sig = pick(rng, SCOPE[1].timeSignatures);
  const beats = RM.metre(sig).bar / RM.TICKS_PER_CROTCHET;
  const why = rhythmBuild.WHOLE_BAR_REST_WHY;
  if (rng.bool()) {
    return withNotes({
      prompt: `A whole bar of <b>${sig}</b> is silent. Which rest is written in it?`,
      choices: tieredChoices(rng, "a semibreve rest", [COUNTED_OUT[sig], ["a minim rest", "a crotchet rest"]]),
      answer: "a semibreve rest",
      explanation: why,
      meta: { type: "wholeBarRest", about: ["whole-bar rest"], ask: "sign", sig },
    }, (c) => (COUNTED_OUT[sig].includes(c) ? `${cap(c)} would add up to the bar, but a silent bar is not counted out in beats.`
      : `${cap(c)} always lasts ${/minim/.test(c) ? "two crotchet beats" : "one crotchet beat"}, so it cannot fill this bar.`));
  }
  const { flat, silent, audio } = rhythmBuild.wholeBarRestMelody(rng, sig, 2);
  const spec = rhythmBuild.staffOf(sig, flat);
  const ask = `How many crotchet beats does the rest in bar ${silent + 1} of this melody in ${sig} last?`;
  return withNotes({
    prompt: ask.replace(sig, `<b>${sig}</b>`) + staffBlock(spec),
    a11yText: a11y(ask, spec),
    choices: choices(rng, String(beats), ["1", "2", "3", "4"].filter((c) => c !== String(beats))),
    answer: String(beats),
    explanation: `${why} So the semibreve rest here lasts the whole bar: <b>${beats}</b> crotchet beats in ${sig}.`,
    audio,
    meta: { type: "wholeBarRest", about: ["whole-bar rest"], ask: "length", sig },
  }, (c) => ({ 1: "1 beat is a crotchet rest.", 4: "4 beats is what this rest lasts in 4/4. Alone in a bar, its length depends on the time signature." }[c]
    || `${c} beats would fill a bar of ${c}/4.`));
}

const api = { basicValueQuestion, wholeBarRestQuestion, noteValueQuestion, timeClassifyQuestion, dottedPairQuestion,
  dottedValueQuestion, tupletQuestion, breveValueQuestion, demisemiquaverValueQuestion, simpleTimeQuestion,
  barCompletionQuestion, irregularTimeQuestion, irregularDivisionQuestion };

export default api;
