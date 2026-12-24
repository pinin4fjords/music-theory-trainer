// No question may be answered without the skill it tests: by comparing the choices
// with each other (the one the wrong answers were altered from, the plainest, or
// the one that repeats itself), or from habit, by the choices that are usually
// or never right.
import { describe, it, expect } from "vitest";
import excerpts from "../src/content/aural/excerpts.js";
import helpers from "../src/content/helpers.js";
import examForms from "../src/content/exam-forms.js";
import RM from "../src/rhythm-model.js";
import { answerable, entryFor, families } from "./choice-checks.js";

const { content, rng, notation: N } = globalThis.MTT;
const plain = (s) => N.plainText(s, true).replace(/&nbsp;/g, " ");

// A choice as a list of parts: its words, or what its stave shows in order.
function partsOf(choice) {
  if (!N.isStaffHTML(choice)) return plain(choice).split(/[\s,|:-]+/).filter(Boolean);
  return N.staffSpecs(choice).flatMap((spec) => {
    const joined = RM.joinSet(spec.beams || []);
    const { notes = [], signature = [], tuplets = [], clef, timeSignature } = spec;
    return [clef, timeSignature, ...notes.map((n, i) => JSON.stringify([n, joined.has(i)])),
      ...signature.map((n) => JSON.stringify(n)), ...tuplets.map(String)];
  });
}

// How many parts to add, drop or change to turn one list into the other.
function distance(a, b) {
  let row = Array.from({ length: b.length + 1 }, (_, j) => j);
  a.forEach((x, i) => {
    const next = [i + 1];
    b.forEach((y, j) => next.push(Math.min(row[j + 1] + 1, next[j] + 1, row[j] + (x === y ? 0 : 1))));
    row = next;
  });
  return row[b.length];
}

const likeness = (parts) => parts.map((a) => -parts.reduce((sum, b) => sum + distance(a, b), 0));
const kinds = (parts) => parts.map((a) => new Set(a).size);
const size = (parts) => parts.map((a) => a.length);
const fewest = (score) => (parts, list) => score(parts, list).map((x) => -x);

// How many sharps and flats a choice shows.
const signs = (parts, list) => list.map((c) => (N.isStaffHTML(c)
  ? N.staffSpecs(c).flatMap(({ notes = [], signature = [] }) => [...notes, ...signature]).filter((n) => n.accidental).length
  : (plain(c).match(/[♯♭]/gu) || []).length));

// Adds up `count(notes, beams)` over the staves of each choice, 0 for one in words.
const onStaves = (count) => (parts, list) => list.map((c) => (!N.isStaffHTML(c) ? 0
  : N.staffSpecs(c).reduce((sum, { notes = [], beams = [] }) => sum + count(notes, beams), 0)));
// How many notes with flags a choice leaves unbeamed.
const flagged = onStaves((notes, beams) => {
  const joins = RM.joinSet(beams);
  return notes.filter((n, i) => n.duration && RM.beamable(n) && !joins.has(i) && !joins.has(i - 1)).length;
});
const joined = onStaves((notes, beams) => RM.joinSet(beams).size);
const beamed = onStaves((notes, beams) => beams.length);

// Whether a choice is a bar that fills its own time signature.
const fills = (parts, list) => list.map((c) => {
  const [spec] = N.isStaffHTML(c) ? N.staffSpecs(c) : [];
  if (!spec?.timeSignature || !spec.notes || spec.barlines?.length) return 0;
  const ticks = spec.notes.map((n) => RM.valueTicks(n.duration, n.dots || 0));
  (spec.tuplets || []).forEach(([from, to, time]) => { for (let i = from; i <= to; i++) ticks[i] *= time / (to - from + 1); });
  return Math.abs(ticks.reduce((a, b) => a + b, 0) - RM.metre(spec.timeSignature).bar) < 1e-6 ? 1 : 0;
});

// Whether a choice has its beams over the same notes as the bar the question prints.
const beamsOf = (html) => N.staffSpecs(html).map(({ beams = [] }) => beams.join(" ")).join();
const beamedAsPrinted = (parts, list, prompt) => list.map((c) => (N.isStaffHTML(c) && beamsOf(c) === beamsOf(prompt) ? 1 : 0));

const BEAM_TELLS = {
  "fewest flags": fewest(flagged),
  "most flags": flagged,
  "fewest notes joined": fewest(joined),
  "most notes joined": joined,
  "fewest beams": fewest(beamed),
  "most beams": beamed,
  "beamed most like the others": (parts, list) => {
    const counts = [flagged, joined, beamed].map((count) => count(parts, list));
    return list.map((_, i) => counts.reduce((sum, of) => sum + of.filter((n) => n === of[i]).length, 0));
  },
};

// Each scores the choices; a learner would pick the highest, or guess among equals.
const TELLS = {
  "most like the others": likeness,
  "least like the others": fewest(likeness),
  "fewest kinds of part": fewest(kinds),
  "most kinds of part": kinds,
  "fewest parts": fewest(size),
  "most parts": size,
  "fewest sharps and flats": fewest(signs),
  "most sharps and flats": signs,
  "as many sharps and flats as the others": (parts, list) => signs(parts, list).map((n, _, all) => all.filter((x) => x === n).length),
  ...BEAM_TELLS,
  "beamed as printed": beamedAsPrinted,
  "a bar that fills its time signature": fills,
  "both bars the same": (parts, list) => list.map((c) => {
    const bars = plain(c).replace(/^\S+:/, "").split("|").map((b) => b.trim());
    return bars.length === 2 && bars[0] === bars[1] ? 1 : 0;
  }),
};

// Questions worded alike are judged together, whatever term, key or number they ask about.
const without = (text, names) => names.reduce((rest, name) => rest.split(name).join(""), text);
const wording = (q, p) => (q.meta?.examForm || without(plain(p.prompt.replace(/<staff-|<(b|i|strong)>.*?<\/\1>/g, "")), q.meta?.about || [])
  .replace(/\([A-Z][a-z]+\.\)/, "").replace(/[A-G][♯♭]?(?![a-z])|\d+/gu, "").replace(/\ban\b/g, "a").replace(/\s+/g, " ").slice(0, 40));

// A part of an extract, by its topic, whether its answers are numbers, and whether the
// set says the music is real, since each tells a learner what to expect.
const partName = (q, p) => `${p.kind}${p.choices.every((c) => /^\d+$/.test(c)) ? " number" : ""}${q.meta.excerpt ? ", real music" : ""}`;

// What picking the choice that scores highest earns, guessing among equals.
function earned(scores, choices, answer) {
  const best = choices.filter((_, k) => scores[k] === Math.max(...scores));
  return best.includes(answer) ? 1 / best.length : 0;
}

const HABIT = "habit";
// Draws are made a batch at a time until every question an objective asks is clearly
// over or under the limit on every count, or there have been MOST_DRAWS.
const BATCH = 400;
const MOST_DRAWS = 6000;
const ENOUGH = 60;
// A shortcut wins well over half as often again as a guess. Of two choices, a guess
// is right half the time, so habit is held closer.
const limitOf = (tell, chance) => (tell === HABIT && chance === 1 / 2 ? 1.3 : 1.6) * chance;
// How far a share of `n` questions may be out by luck.
const luck = (share, n) => 2 * Math.sqrt((share * (1 - share)) / n);

// What a learner scores on `asked` questions, each { choices, answer, about }, by
// picking the choice that has most often been right when offered. Each half of the
// questions is answered from what the other half taught. A choice met too seldom to
// remember teaches nothing, nor does one that goes with one question of several,
// or is right for only one, since knowing it is knowing the answer to that question.
const MET = 1 / 20;
function habitScore(asked) {
  const several = new Set(asked.map((q) => q.about)).size > 1;
  const halves = [0, 1].map((half) => asked.filter((_, i) => i % 2 === half));
  return halves.reduce((total, taught, half) => {
    const seen = new Map();
    taught.forEach(({ choices, answer, about }) => choices.forEach((c) => {
      if (!seen.has(c)) seen.set(c, { right: 0, offered: 0, about: new Set(), rightFor: new Set() });
      const s = seen.get(c);
      s.right += Number(c === answer);
      s.offered += 1;
      s.about.add(about);
      if (c === answer) s.rightFor.add(about);
    }));
    return total + halves[1 - half].reduce((sum, { choices, answer }) => {
      const rates = choices.map((c) => {
        const s = seen.get(c);
        return !s || s.offered < MET * taught.length || (several && (s.about.size === 1 || s.rightFor.size === 1)) ? 1 / choices.length : (s.right + 1) / (s.offered + choices.length);
      });
      return sum + earned(rates, choices, answer);
    }, 0);
  }, 0);
}
// The answers most often right, to show what the habit is.
function commonest(asked) {
  const count = new Map();
  asked.forEach(({ answer }) => count.set(answer, (count.get(answer) || 0) + 1));
  return [...count].sort((x, y) => y[1] - x[1]).slice(0, 3).map(([c, n]) => `${plain(c)} ${n}`).join(", ");
}

// Questions whose answers the syllabus or the music makes few or uneven, by the start
// of the topic and of the wording, with the most that a shortcut may score.
const FEW_ANSWERS = [
  ["keys.", "signature-choice", 0.65, "the skill is also how a signature is written, and one badly written is never right"],
  ["rhythm.metre.", "simple-compound", 0.55, "the skill is to split each beat as the printed bar does and to fill the new one, and a slip in either is wrong for only one of the two"],
  ["rhythm.metre.irregular", "Which of these is a", 1, "the skill is knowing which time signatures are irregular"],
  ["analysis.extract.g5", "highest number, real music", 0.55, "few real pieces fit the grade, so the same bars come round again"],
  ["terminology.instruments-voices", "Which of these is a instrument", 1, "the skill is knowing which instruments transpose"],
  ["terminology.instruments-voices", "Which of these instruments regularly", 1, "the skill is knowing which instruments use the tenor clef"],
  ["terminology.instruments-voices", "Which of these instruments normally", 1, "the skill is knowing which instruments read two staves"],
  ["terminology.instruments.passage", "This passage is for the . The is a", 0.65, "the skill is knowing which of a family sound highest and lowest, so the rest are never right"],
  ["aural-features.describe-multiple.g8", "Texture", 0.8, "most of the music has a melody with chords"],
];
const allowed = (id, name) => (entryFor(FEW_ANSWERS, id, name) || [])[2];

// What each shortcut scores on a group of questions worded alike, with its limit.
function scoresOf(id, name, { asked, chance, won }) {
  return Object.entries({ ...won, [HABIT]: habitScore(asked) }).map(([tell, n]) => {
    const share = n / asked.length;
    return { tell, share, limit: allowed(id, name) || limitOf(tell, chance / asked.length), margin: luck(share, asked.length) };
  });
}
const isOver = ({ share, limit, margin }) => share > limit + margin;
const isClear = ({ share, limit, margin }) => Math.abs(share - limit) > margin;
// A question with one possible answer is a fact to learn, whatever is beside it.
const hasAnswers = ({ asked }) => new Set(asked.map((q) => q.answer)).size > 1;

function addDraw(groups, q) {
  for (const p of answerable(q)) {
    if (!p.choices) continue;
    const group = (groups[p.kind ? partName(q, p) : wording(q, p)] ||= { asked: [], chance: 0, won: {}, example: p.choices.map(plain).join(" / ") });
    group.asked.push({ choices: p.choices, answer: p.answer, about: plain(p.prompt.split('<div class="staff-wrap">')[0]) });
    group.chance += 1 / p.choices.length;
    if (p.choices.length < 3) continue;
    const parts = p.choices.map(partsOf);
    for (const [tell, score] of Object.entries(TELLS)) {
      group.won[tell] = (group.won[tell] || 0) + earned(score(parts, p.choices, p.prompt), p.choices, p.answer);
    }
  }
}

describe("a choice that gives itself away", { timeout: 120000 }, async () => {
  await excerpts.load();
  const cases = families(content.grades.concat(content.auralGrades));
  it.each(cases.map((f) => [f.id, f.topic]))("is not reliably the answer: %s", (id, topic) => {
    const r = rng.create("choice-tells");
    const groups = {};
    let unclear = true;
    for (let drawn = 0; unclear && drawn < MOST_DRAWS; drawn += BATCH) {
      for (let i = 0; i < BATCH; i++) addDraw(groups, topic.questions.forObjective(id, r));
      unclear = Object.entries(groups).some(([name, g]) => hasAnswers(g) && (g.asked.length < ENOUGH || !scoresOf(id, name, g).every(isClear)));
    }
    const shortcuts = Object.entries(groups).filter(([, g]) => hasAnswers(g) && g.asked.length >= ENOUGH).flatMap(([name, g]) => {
      const percent = (share) => `${Math.round(100 * share)}%`;
      return scoresOf(id, name, g).filter(isOver).map(({ tell, share }) => `${tell === HABIT ? `${HABIT} (${commonest(g.asked)})` : tell}: ${name}: `
        + `${percent(share)} of ${g.asked.length}, by chance ${percent(g.chance / g.asked.length)}: ${g.example}`);
    });
    expect(shortcuts).toEqual([]);
  });
});

// Drawn often enough for a flat limit.
describe("a bar chosen by its rhythm", () => {
  const cases = Object.entries(examForms.FORMS).flatMap(([id, forms]) => ["grouping", "value-rewrite", "simple-compound"]
    .filter((form) => forms[form]).map((form) => [form, id, forms[form]]));
  it.each(cases)("is not given away by how much of it is beamed: %s in %s", (form, id, draw) => {
    const r = rng.create(id);
    const won = {};
    let chance = 0;
    for (let i = 0; i < 1000; i++) {
      const { choices, answer } = draw(r);
      chance += 1 / choices.length;
      for (const [tell, score] of Object.entries(BEAM_TELLS)) {
        won[tell] = (won[tell] || 0) + earned(score(null, choices), choices, answer);
      }
    }
    expect(Object.entries(won).filter(([, n]) => n > 1.6 * chance)).toEqual([]);
  });
});

describe("a bar rewritten in other values", () => {
  const cases = Object.entries(examForms.FORMS).flatMap(([id, forms]) => (forms["value-rewrite"] ? [[id, forms["value-rewrite"]]] : []));
  it.each(cases)("is beamed as much as every other choice: %s", (id, draw) => {
    const r = rng.create(id);
    for (let i = 0; i < 300; i++) {
      const { choices, prompt } = draw(r);
      [flagged, joined, beamed].forEach((count) => expect(new Set(count(null, choices)).size, prompt).toBe(1));
    }
  });
});

describe("a clap-back rhythm chosen from its notation", () => {
  const LENGTH = { minim: 2, "dotted crotchet": 1.5, crotchet: 1, quaver: 0.5 };
  const barsOf = (choice) => plain(choice).replace(/^\S+:/, "").split("|")
    .map((bar) => bar.match(/dotted crotchet|minim|crotchet|quaver/g).map((name) => LENGTH[name]));

  it.each([4, 5, 6, 7])("Grade %i offers three different rhythms that fill their bars", (grade) => {
    const id = `aural-rhythm.clap-metre.perform.g${grade}`;
    const { topic } = families(content.auralGrades).find((f) => f.id === id);
    const r = rng.create(id);
    for (let i = 0; i < 300; i++) {
      const q = topic.questions.forObjective(id, r);
      const bars = q.choices.map(barsOf);
      expect(new Set(bars.map(String)).size).toBe(3);
      const beats = q.micTask.metre === "6/8" ? 3 : Number(q.micTask.metre[0]);
      bars.flat().forEach((bar) => expect(bar.reduce((a, b) => a + b), q.choices.join(" ")).toBe(beats));
    }
  });
});

describe("choices built from two changes", () => {
  it("gives every choice the same likeness to the rest", () => {
    const r = rng.create("crossed");
    const pool = ["a", "b", "c"].flatMap((x) => [1, 2, 3].map((y) => [x, y]));
    for (let i = 0; i < 50; i++) {
      const list = helpers.crossedPairs(r, ["b", 2], pool);
      expect(list[0]).toEqual(["b", 2]);
      expect(new Set(list.map(String)).size).toBe(4);
      const likeness = list.map(([x, y]) => list.filter(([p, q]) => p === x || q === y).length);
      expect(likeness).toEqual([3, 3, 3, 3]);
    }
    expect(helpers.crossedPairs(r, ["b", 2], [["b", 1], ["b", 2], ["a", 2]])).toBeNull();
  });
});
