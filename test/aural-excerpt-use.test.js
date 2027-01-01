// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, it, expect, vi } from "vitest";
import excerpts from "../src/content/aural/excerpts.js";
import stimulus from "../src/content/aural/stimulus.js";
import harmony from "../src/content/aural/generators/harmony.js";
import rhythm from "../src/content/aural/generators/rhythm.js";
import features from "../src/content/aural/generators/features.js";

const { rng } = globalThis.MTT;

const excerptOf = (q) => ["cadence", "metre", "dynamics"].flatMap((use) => excerpts.matching(use))
  .find((e) => e.id === q.meta.stimulus.excerptId);

function realDraws(gen, seed, n) {
  const r = rng.create(seed);
  const out = [];
  for (let i = 0; i < n; i++) {
    const q = gen(r);
    if (q.meta.stimulus.source === "excerpt") out.push(q);
  }
  return out;
}

describe("real cadences keep to the exam's chords", () => {
  it("plays only root-position cadences at Grades 6 and 7", () => {
    for (const [gen, seed] of [[harmony.g6CadenceQuestion, "g6"], [harmony.g7CadenceQuestion, "g7"]]) {
      const real = realDraws(gen, `cadence-${seed}`, 300);
      expect(real.length).toBeGreaterThan(30);
      for (const q of real) for (const c of excerptOf(q).facts.cadence.chords) expect(c.inversion, q.meta.stimulus.excerptId).toBe(0);
    }
  });

  it("composes the mock's cadence where the chords are named too, so that any cadence can close it", () => {
    for (const [gen, seed, types] of [[harmony.g7CadenceAndChords, "g7", 3], [harmony.g8CadenceAndChords, "g8", 4]]) {
      const r = rng.create(`mock-cadence-${seed}`);
      const closes = {};
      for (let i = 0; i < 300; i++) {
        const { cadence } = gen(r);
        expect(cadence.meta.stimulus.source).toBe("generated");
        const type = cadence.answer.split(" ")[0];
        closes[type] = (closes[type] || 0) + 1;
      }
      expect(Object.keys(closes)).toHaveLength(types);
      Object.values(closes).forEach((n) => expect(n).toBeGreaterThan(30));
    }
  });
});

describe("composed cadences at Grade 8", () => {
  it("sometimes have one of their two chords in first inversion, whichever cadence it is", () => {
    const r = rng.create("cadence-inverted");
    const inverted = {};
    let total = 0;
    const phrase = vi.spyOn(stimulus, "phrase");
    for (let i = 0; i < 400; i++) {
      phrase.mockClear();
      const q = harmony.g8CadenceQuestion(r);
      if (q.meta.stimulus.source !== "generated") continue;
      const { plan } = phrase.mock.calls[0][1];
      const turned = plan.filter((chord) => chord.inversion);
      expect(turned.length).toBeLessThanOrEqual(1);
      turned.forEach((chord) => expect([1, 2, 5]).toContain(chord.degree));
      total += 1;
      if (plan.slice(2).some((chord) => chord.inversion)) inverted[q.answer.split(" ")[0]] = true;
    }
    phrase.mockRestore();
    expect(total).toBeGreaterThan(80);
    expect(Object.keys(inverted).sort()).toEqual(["Imperfect", "Interrupted", "Perfect", "Plagal"]);
  });
});

describe("the pulse test", () => {
  it("is sometimes tapped to real music, at a tappable steady beat covering the whole excerpt", () => {
    const r = rng.create("pulse-real");
    let real = 0;
    for (let i = 0; i < 300; i++) {
      const q = rhythm.g3PulseTapQuestion(r);
      expect(q.micTask.beatMs).toBeGreaterThanOrEqual(500);
      expect(q.micTask.beatMs).toBeLessThanOrEqual(1000);
      if (q.meta.stimulus.source !== "excerpt") continue;
      real += 1;
      const ex = excerptOf(q);
      expect(q.micTask.beatsPerBar).toBe(ex.beatsPerBar);
      expect(q.micTask.totalBeats).toBe(ex.beatsPerBar * excerpts.bars(ex));
    }
    expect(real).toBeGreaterThan(30);
  });
});

describe("choosing an excerpt by its answer", () => {
  it("leaves out an answer heard in only one piece, however many excerpts it has", () => {
    const ex = (answer, file) => ({ answer, provenance: { file } });
    const pool = [
      ...Array.from({ length: 6 }, () => ex("one piece", "a")),
      ex("three pieces", "b"), ex("three pieces", "c"), ex("three pieces", "d"),
      ex("also three", "e"), ex("also three", "f"), ex("also three", "g"),
    ];
    const r = rng.create("by-piece");
    for (let i = 0; i < 200; i++) expect(stimulus.pickByAnswer(r, pool, (e) => e.answer).answer).not.toBe("one piece");
  });
});

describe("sudden and gradual changes of loudness", () => {
  it("are asked of real music, answered by the excerpt's marks", () => {
    const answers = { Sudden: 0, Gradual: 0 };
    for (const q of realDraws(features.dynamicsQuestion(2), "manner-real", 400)) {
      if (!/sudden/.test(q.prompt)) continue;
      expect(q.answer).toBe(excerptOf(q).facts.dynamics.change === "sudden" ? "Sudden" : "Gradual");
      answers[q.answer] += 1;
    }
    expect(answers.Sudden).toBeGreaterThan(5);
    expect(answers.Gradual).toBeGreaterThan(5);
  });
});

describe("structure from real music", () => {
  it("names the form a real passage has, at Grades 6 and 7", () => {
    for (const grade of [6, 7]) {
      const answers = new Set();
      for (const q of realDraws(features.structureQuestion(grade), `structure-${grade}`, 300)) {
        const ex = excerpts.matching("structure").find((e) => e.id === q.meta.stimulus.excerptId);
        expect(q.answer.startsWith(ex.facts.structure.form + " "), ex.id).toBe(true);
        answers.add(q.answer);
      }
      expect(answers.size, `Grade ${grade}`).toBeGreaterThanOrEqual(2);
    }
  });
});

describe("pairs of features from one real piece", () => {
  // Each pair a grade's features test asks, which real music should be able to carry.
  const PAIRS = [
    [2, ["dynamics", "tempo"]], [2, ["articulation", "tempo"]], [3, ["articulation", "tonality"]], [3, ["dynamics", "tonality"]],
    [4, ["articulation", "character"]], [4, ["tempo", "character"]], [5, ["tempo", "style"]], [6, ["texture", "dynamics"]],
    [6, ["texture", "tempo"]], [7, ["style", "structure"]],
  ];
  it.each(PAIRS)("Grade %i: %j", (grade, pair) => {
    const r = rng.create(`pair-${grade}-${pair.join("-")}`);
    let real = 0;
    for (let i = 0; i < 200; i++) {
      const p = features.piece(r, grade, pair, ["2/4", "3/4", "4/4"]);
      if (!p || p.stim.source.kind !== "excerpt") continue;
      real += 1;
      for (const f of pair) {
        const q = features.ask(r, p, f);
        expect(q.choices).toContain(q.answer);
      }
    }
    // How often depends on how many pieces give each answer.
    expect(real).toBeGreaterThan(3);
  });
});
