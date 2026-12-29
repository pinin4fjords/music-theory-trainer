// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, it, expect } from "vitest";
import helpers from "../src/content/helpers.js";
import examForms from "../src/content/exam-forms.js";
import { families } from "./question-families.js";
import { BEAM_TELLS, beamed, earned, flagged, joined, testTells } from "./choice-tells.js";

const { content, rng } = globalThis.MTT;

testTells("skills");

// Drawn often enough to need no allowance for luck.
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
  const barsOf = (choice) => /aria-label="([^"]*)"/.exec(choice)[1].split("bar line")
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
