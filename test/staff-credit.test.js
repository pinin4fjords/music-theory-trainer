// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, it, expect } from "vitest";
import credit from "../src/staff-credit.js";
import staffCheck from "../src/staff-check.js";
import RM from "../src/rhythm-model.js";
import { families } from "./question-families.js";

const { rng, music: M, content } = globalThis.MTT;
const SAMPLES = 40;

const ENDS_AT = 5; // above it, papers ask for longer writing (writing-credit.js)
const written = families(content.grades.filter((g) => g.grade <= ENDS_AT)).filter((f) => /construct|rewrite|barlines|beaming|transpose|complete/.test(f.id));
const asking = (id) => { const { topic } = written.find((f) => f.id === id); return (r) => topic.questions.forObjective(id, r); };

const longer = written.flatMap(({ id }) => {
  const ask = asking(id);
  const r = rng.create(id);
  const first = ask(r).buildTask;
  return first && credit.inParts(first) ? [[id, [first, ...Array.from({ length: SAMPLES }, () => ask(r).buildTask)]]] : [];
});

const withNotes = (model, at, notes) => ({ ...model, events: model.events.map((e, i) => (i === at ? { ...e, notes } : e)) });

/** The task's staff with everything right. */
function solved(task) {
  const start = credit.startModel(task);
  const { check, target } = task.check;
  if (check === "chord") return withNotes(start, 0, target);
  if (check === "barlines") return { ...start, barlines: RM.expectedBarlines(start, task.check.upbeat) };
  if (check === "beams") return { ...start, beams: RM.beamOptions(start).flatMap(({ options }) => RM.beamsFromJoins(options.reduce((a, b) => (b.size < a.size ? b : a)))) };
  return (target || task.target).reduce((m, n, i) => withNotes(m, i, [n]), start);
}

/** `model` with one thing in it wrong. */
function slipped(task, model) {
  const { check } = task.check;
  const wrong = (n) => ({ ...n, letter: M.LETTERS[(M.LETTERS.indexOf(n.letter) + 1) % 7] });
  if (check === "chord") return withNotes(model, 0, model.events[0].notes.map((n, i) => (i ? n : { ...n, accidental: n.accidental ? 0 : 1 })));
  if (check === "barlines") return { ...model, barlines: model.barlines.slice(1) };
  if (check === "beams") return { ...model, beams: model.beams.slice(1) };
  const at = task.editableCols.at(-1);
  return withNotes(model, at, model.events[at].notes.map(wrong));
}

describe("part marks for a staff answer", () => {
  it("are given for melodies, scales, chords, bar lines and beams", () => {
    expect(new Set(longer.map(([, tasks]) => tasks[0].check.check))).toEqual(new Set(["notes", "chromatic", "chord", "barlines", "beams"]));
  });

  it("are not given for one thing to write", () => {
    const asked = (id) => asking(id)(rng.create(1)).buildTask;
    ["notation.note.construct", "intervals.number.construct.g1", "rhythm.bar-completion.construct.g1", "keys.signature.construct.g3"]
      .forEach((id) => expect(credit.inParts(asked(id)), id).toBe(false));
  });

  it.each(longer)("%s: all for the right answer, none for what the question gave, and part for one slip", (id, tasks) => {
    tasks.forEach((task) => {
      expect(credit.inParts(task), "every question of an objective is of one kind").toBe(true);
      const right = solved(task);
      expect(staffCheck.check(task.check, right).correct).toBe(true);
      expect(credit.share(task, right)).toBe(1);
      expect(credit.share(task, credit.startModel(task))).toBe(0);
      const slip = slipped(task, right);
      if (credit.parts(task) < 2 || staffCheck.check(task.check, slip).correct) return;
      expect(credit.share(task, slip)).toBeCloseTo(1 - 1 / credit.parts(task), 9);
    });
  });

  it("are lost for bar lines put everywhere", () => {
    longer.filter(([, tasks]) => tasks[0].check.check === "barlines").forEach(([id, tasks]) => {
      const shares = tasks.map((task) => credit.share(task, { ...credit.startModel(task), barlines: task.columns.slice(1).map((_, i) => i) }));
      expect(shares.reduce((a, b) => a + b, 0) / shares.length, id).toBeLessThan(0.1);
    });
  });

  it("carry on from a miscounted bar", () => {
    longer.filter(([, tasks]) => tasks[0].check.check === "barlines").forEach(([id, tasks]) => tasks.forEach((task) => {
      const start = credit.startModel(task);
      const { bar } = RM.metre(start.timeSignature);
      const ends = RM.spans(start).map(([, end]) => end).slice(0, -1);
      const first = RM.expectedBarlines(start, task.check.upbeat).find((i) => !start.barlines.includes(i));
      const barlines = [...start.barlines, first - 1];
      while (ends.includes(ends[barlines.at(-1)] + bar)) barlines.push(ends.indexOf(ends[barlines.at(-1)] + bar));
      if (barlines.length === RM.expectedBarlines(start, task.check.upbeat).length) {
        expect(credit.share(task, { ...start, barlines }), id).toBeCloseTo(1 - 1 / credit.parts(task), 9);
      }
    }));
  });

  it("are not earned by a short run over and over in a chromatic scale", () => {
    const [, tasks] = longer.find(([id]) => id === "keys.scale.chromatic.construct");
    tasks.forEach((task) => {
      const right = solved(task);
      const looped = { ...right, events: right.events.map((e, i) => right.events[i % 4]) };
      expect(credit.share(task, looped)).toBeLessThan(0.3);
    });
  });

  it("are not earned by a beam that joins two groups", () => {
    longer.filter(([id]) => id.startsWith("rhythm.beaming")).forEach(([id, tasks]) => {
      const shares = tasks.flatMap((task) => {
        const { beams, ...rest } = solved(task);
        const at = beams.findIndex((b, i) => i && b[0] === beams[i - 1][1] + 1);
        if (at < 0 || credit.parts(task) < 2) return [];
        const joined = [...beams.slice(0, at - 1), [beams[at - 1][0], beams[at][1]], ...beams.slice(at + 1)];
        const model = { ...rest, beams: joined };
        return staffCheck.check(task.check, model).correct ? [] : [credit.share(task, model) - (1 - 2 / credit.parts(task))];
      });
      shares.forEach((d) => expect(d, id).toBeLessThan(1e-9));
    });
  });

  it("count a bar line one note out as one slip", () => {
    longer.filter(([, tasks]) => tasks[0].check.check === "barlines").forEach(([id, tasks]) => tasks.forEach((task) => {
      const { barlines, ...rest } = solved(task);
      const model = { ...rest, barlines: [...barlines.slice(0, -1), barlines.at(-1) - 1] };
      expect(credit.share(task, model), id).toBeCloseTo(1 - 1 / credit.parts(task), 9);
    }));
  });

  it("are kept for the right notes of a chord in the wrong order, but not all of them", () => {
    const [, tasks] = longer.find(([id]) => id === "harmony.chord.construct-inversion");
    const task = tasks.find((t) => credit.parts(t) === 3 && !t.check.anyOrder);
    const [low, ...rest] = task.check.target;
    const model = withNotes(credit.startModel(task), 0, [...rest, { ...low, octave: low.octave + 1 }]);
    expect(credit.share(task, model)).toBeCloseTo(2 / 3, 9);
  });
});
