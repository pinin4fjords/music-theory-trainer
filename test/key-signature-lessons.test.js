// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
// What Learn draws of each key signature, what is said about how its signs lie on
// the staff, and telling a key from its relative.
import { describe, expect, it } from "vitest";
import examForms from "../src/content/exam-forms.js";
import gradeScope from "../src/content/grade-scope.js";
import helpers from "../src/content/helpers.js";
import teach from "../src/core/teach.js";

const { content, curriculum, music: M, notation: N, rng } = globalThis.MTT;
const { WRITTEN_SCOPE } = curriculum;

const countsIn = (grade) => new Set(gradeScope.gradeKeys(grade).map((k) => M.keySignature(k.key, k.mode).count));
const lessonStaves = (grade) => teach.chapters(content, grade)
  .flatMap((c) => c.steps).flatMap((s) => (s.lesson && s.lesson.examples) || []).filter(({ spec }) => spec).flatMap(({ caption, spec }) => (spec.staves || [spec]).map((stave) => ({ caption, stave })));

describe("each grade's lessons on keys", () => {
  it.each([1, 2, 3, 4, 5, 6])("draw Grade %i's new signatures in every clef it reads", (grade) => {
    const known = grade > 1 ? countsIn(grade - 1) : new Set([0]);
    const fresh = [...countsIn(grade)].filter((count) => !known.has(count));
    const drawn = lessonStaves(grade).filter(({ stave }) => stave.keySignature);
    for (const count of fresh) {
      const here = drawn.filter(({ stave }) => stave.keySignature.count === count);
      expect(new Set(here.map(({ stave }) => stave.clef)), `${count} signs`).toEqual(new Set(WRITTEN_SCOPE[grade].clefs));
      const signs = helpers.sigOrder(here[0].stave.keySignature);
      expect(here.some(({ caption }) => N.plainText(caption).replace(" and", "").includes(signs)), signs).toBe(true);
    }
  });
});

describe("how the signs of a signature lie on the staff", () => {
  const SEVEN = { sharp: M.keySignature("C#", "major"), flat: M.keySignature("Cb", "major") };
  const moves = (type, clef) => N.keySignatureNotes(SEVEN[type], clef).map(M.diatonic).map((d, i, all) => d - all[i - 1]).slice(1);
  const UP_4TH = 3, UP_5TH = 4, DOWN_4TH = -3, DOWN_5TH = -4;

  it("is the same zigzag in every clef but for sharps in the tenor", () => {
    for (const clef of ["treble", "alto", "bass"]) expect(moves("sharp", clef), clef).toEqual([DOWN_4TH, UP_5TH, DOWN_4TH, DOWN_4TH, UP_5TH, DOWN_4TH]);
    for (const clef of ["treble", "alto", "tenor", "bass"]) expect(moves("flat", clef), clef).toEqual([UP_4TH, DOWN_5TH, UP_4TH, DOWN_5TH, UP_4TH, DOWN_5TH]);
    expect(moves("sharp", "tenor")).toEqual([UP_5TH, DOWN_4TH, UP_5TH, DOWN_4TH, UP_5TH, DOWN_4TH]);
    expect(M.diatonic(N.keySignatureNotes(SEVEN.sharp, "tenor")[0])).toBe(N.middleLine("tenor") - 2);
  });

  it("is explained for the clef and the signs of the question", () => {
    const topic = content.grades.flatMap((g) => g.topics).find((t) => t.id === "g5-key-id");
    const r = rng.create("patterns");
    const seen = new Set();
    for (let i = 0; i < 200; i++) {
      const q = topic.questions.forObjective("keys.signature.construct.g5", r);
      const { clef, check } = q.buildTask;
      const type = check.target[0].accidental > 0 ? "sharp" : "flat";
      if (check.target.length === 1) { expect(check.pattern).toBe(""); continue; }
      seen.add(`${clef} ${type}`);
      expect(q.explanation).toContain(check.pattern);
      expect(/start low/.test(check.pattern), `${clef} ${type}`).toBe(clef === "tenor" && type === "sharp");
      expect(/^Flats/.test(check.pattern)).toBe(type === "flat");
    }
    expect(seen.size).toBe(8);
  });
});

describe("a melody's key or its relative", () => {
  const cases = Object.entries(examForms.FORMS).filter(([, forms]) => forms["relative-key"]).map(([id, forms]) => [id, forms["relative-key"]]);
  const parse = (label) => { const [tonic, mode] = label.split(" "); return { key: M.spelledName(M.parseSpelled(tonic), { unicode: false }), mode }; };

  it.each(cases)("offers both, and only the notes tell them apart: %s", (id, draw) => {
    const r = rng.create(id);
    const DRAWS = 400;
    let major = 0, shareKeyNote = 0;
    for (let i = 0; i < DRAWS; i++) {
      const q = draw(r);
      const [{ keySignature, notes }] = N.staffSpecs(q.prompt);
      const fitting = q.choices.map(parse).filter(({ key, mode }) => M.keySignature(key, mode).count === keySignature.count);
      expect(fitting.map((k) => k.mode).sort()).toEqual(["major", "minor"]);
      const answer = parse(q.answer);
      if (new Set(q.choices.map((c) => c.split(" ")[0])).size < 4) shareKeyNote++;
      const minor = fitting.find((k) => k.mode === "minor");
      const raised = M.keyScale(minor.key, "minor")[6];
      const sevenths = notes.filter((n) => n.letter === raised.letter);
      expect(sevenths.length).toBeGreaterThan(0);
      expect(sevenths.every((n) => (n.accidental === raised.accidental) === (answer.mode === "minor"))).toBe(true);
      expect(M.spelledName(notes.at(-1), { unicode: false })).toBe(answer.key);
      if (answer.mode === "major") major++;
    }
    expect(major / DRAWS).toBeGreaterThan(0.4);
    expect(major / DRAWS).toBeLessThan(0.6);
    // Grade 2 has no two pairs of relatives with a key note in common.
    expect(shareKeyNote / DRAWS).toBeGreaterThanOrEqual(id.endsWith(".g2") ? 0 : 0.9);
  });
});
