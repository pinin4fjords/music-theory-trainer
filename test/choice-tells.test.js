// No question may be answered by comparing the choices with each other: the
// one the wrong answers were altered from, the plainest, or the one that
// repeats itself.
import { describe, it, expect } from "vitest";
import excerpts from "../src/content/aural/excerpts.js";
import helpers from "../src/content/helpers.js";
import { answerable, families } from "./choice-checks.js";

const { content, rng, notation: N } = globalThis.MTT;
const plain = (s) => N.plainText(s, true).replace(/&nbsp;/g, " ");

// A choice as a list of parts: its words, or what its stave shows in order.
function partsOf(choice) {
  if (!N.isStaffHTML(choice)) return plain(choice).split(/[\s,|:-]+/).filter(Boolean);
  return N.staffSpecs(choice).flatMap((spec) => {
    const joined = new Set((spec.beams || []).flatMap(([a, b]) => Array.from({ length: b - a }, (_, i) => a + i)));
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

// Each scores the choices; a learner would pick the highest.
const TELLS = {
  "most like the others": (parts) => parts.map((a) => -parts.reduce((sum, b) => sum + distance(a, b), 0)),
  "fewest kinds of part": (parts) => parts.map((a) => -new Set(a).size),
  "both bars the same": (parts, list) => list.map((c) => {
    const bars = plain(c).replace(/^\S+:/, "").split("|").map((b) => b.trim());
    return bars.length === 2 && bars[0] === bars[1] ? 1 : 0;
  }),
};

// Questions worded alike are judged together, whatever term, key or number they ask about.
const wording = (q, p) => (q.meta?.examForm || plain(p.prompt.replace(/<staff-|<(b|i|strong)>.*?<\/\1>/g, ""))
  .replace(/[A-G][♯♭]?(?![a-z])|\d+/gu, "").slice(0, 40));

const DRAWS = 400;
const isShortcut = ({ right, asked }) => asked >= 20 && right / asked > 0.7;

describe("a choice that stands out from the others", async () => {
  await excerpts.load();
  it.each(families(content.grades.concat(content.auralGrades)).map((f) => [f.id, f.topic]))("is not reliably the answer: %s", (id, topic) => {
    const r = rng.create("choice-tells");
    const tallies = {};
    for (let i = 0; i < DRAWS; i++) {
      const q = topic.questions.forObjective(id, r);
      for (const p of answerable(q)) {
        if (!p.choices || p.choices.length < 3) continue;
        const parts = p.choices.map(partsOf);
        for (const [tell, score] of Object.entries(TELLS)) {
          const scores = score(parts, p.choices);
          const best = p.choices.filter((_, k) => scores[k] === Math.max(...scores));
          if (best.length > 1) continue;
          const seen = (tallies[`${tell}: ${wording(q, p)}`] ||= { right: 0, asked: 0, example: p.choices.map(plain).join(" / ") });
          seen.asked++;
          if (best[0] === p.answer) seen.right++;
        }
      }
    }
    expect(Object.entries(tallies).filter(([, seen]) => isShortcut(seen))).toEqual([]);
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
