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
  ...BEAM_TELLS,
  "a bar that fills its time signature": fills,
  "both bars the same": (parts, list) => list.map((c) => {
    const bars = plain(c).replace(/^\S+:/, "").split("|").map((b) => b.trim());
    return bars.length === 2 && bars[0] === bars[1] ? 1 : 0;
  }),
};

// Questions worded alike are judged together, whatever term, key or number they ask about.
const wording = (q, p) => (q.meta?.examForm || plain(p.prompt.replace(/<staff-|<(b|i|strong)>.*?<\/\1>/g, ""))
  .replace(/[A-G][♯♭]?(?![a-z])|\d+/gu, "").replace(/\ban\b/g, "a").slice(0, 40));

// A part of an extract, by its topic, whether its answers are numbers, and whether the
// set says the music is real, since each tells a learner what to expect.
const partName = (q, p) => `${p.kind}${p.choices.every((c) => /^\d+$/.test(c)) ? " number" : ""}${q.meta.excerpt ? ", real music" : ""}`;

// What picking the choice that scores highest earns, guessing among equals.
function earned(scores, choices, answer) {
  const best = choices.filter((_, k) => scores[k] === Math.max(...scores));
  return best.includes(answer) ? 1 / best.length : 0;
}

const DRAWS = 800;
// An extract asks many kinds of question, so each draw says less about any one.
const isExtract = (id) => id.startsWith("analysis.extract");
const drawsOf = (id) => (isExtract(id) ? 3 * DRAWS : DRAWS);
const ENOUGH = 60;
// A tell that wins well over half as often again as a guess is a shortcut. The
// margin allows for luck in a small sample.
const beats = (factor) => (won, chance) => won > factor * chance + 2.5 * Math.sqrt(chance);
const isShortcut = beats(1.6);
// Wrong choices in an extract are right on other extracts, so habit hardly helps.
const isUneven = beats(1.3);
// Of two choices, a guess is right half the time, so the margin is smaller.
const isHabit = (won, chance, asked) => (chance === asked / 2 ? won > 1.3 * chance + 1.25 * Math.sqrt(chance) : isShortcut(won, chance));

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
// of the topic and of the wording, with the most that habit may score.
const FEW_ANSWERS = [
  ["keys.", "signature-choice", 0.65, "the skill is also how a signature is written, and one badly written is never right"],
  ["rhythm.metre.irregular", "Which of these is a", 1, "the skill is knowing which time signatures are irregular"],
  ["analysis.extract.g5", "highest number, real music", 0.55, "few real pieces fit the grade, so the same bars come round again"],
  ["terminology.instruments-voices", "Which of these is a instrument", 1, "the skill is knowing which instruments transpose"],
  ["aural-features.describe-multiple.g8", "Texture", 0.75, "most of the music has a melody with chords"],
];
const allowed = (id, name) => (entryFor(FEW_ANSWERS, id, name) || [])[2];

describe("a choice that gives itself away", async () => {
  await excerpts.load();
  const cases = families(content.grades.concat(content.auralGrades));
  it.each(cases.map((f) => [f.id, f.topic]))("is not reliably the answer: %s", (id, topic) => {
    const r = rng.create("choice-tells");
    const groups = {};
    for (let i = 0; i < drawsOf(id); i++) {
      const q = topic.questions.forObjective(id, r);
      for (const p of answerable(q)) {
        if (!p.choices) continue;
        const group = (groups[p.kind ? partName(q, p) : wording(q, p)] ||= { asked: [], chance: 0, won: {}, example: p.choices.map(plain).join(" / ") });
        group.asked.push({ choices: p.choices, answer: p.answer, about: plain(p.prompt.split('<div class="staff-wrap">')[0]) });
        group.chance += 1 / p.choices.length;
        if (p.choices.length < 3) continue;
        const parts = p.choices.map(partsOf);
        for (const [tell, score] of Object.entries(TELLS)) {
          group.won[tell] = (group.won[tell] || 0) + earned(score(parts, p.choices), p.choices, p.answer);
        }
      }
    }
    const shortcuts = Object.entries(groups).flatMap(([name, { asked, chance, won, example }]) => {
      // A question with one possible answer is a fact to learn, whatever is beside it.
      if (asked.length < ENOUGH || new Set(asked.map((q) => q.answer)).size < 2) return [];
      const most = allowed(id, name);
      const over = (limit) => ([, n]) => (most ? n > most * asked.length : limit(n, chance, asked.length));
      const found = [...Object.entries(won).filter(over(isShortcut)),
        ...[[`habit (${commonest(asked)})`, habitScore(asked)]].filter(over(isExtract(id) ? isUneven : isHabit))];
      const percent = (n) => `${Math.round((100 * n) / asked.length)}%`;
      return found.map(([tell, n]) => `${tell}: ${name}: ${percent(n)} of ${asked.length}, by chance ${percent(chance)}: ${example}`);
    });
    expect(shortcuts).toEqual([]);
  });
});

// Asked often enough here to need no margin for luck.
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
