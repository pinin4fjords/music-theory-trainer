// A note printed to be read is not also named in the question, or the learner need
// not read it; and what a grade names or writes comes in every clef it reads.
import { describe, it, expect } from "vitest";
import questionScope from "../src/core/question-scope.js";
import { families, ownForm } from "./choice-checks.js";

const { content, rng, music: M, notation: N, curriculum } = globalThis.MTT;
const written = content.grades.flatMap((g) => families([g]).map((f) => ({ ...f, grade: g.grade })));
const draw = (f, count, r = rng.create(`read-${f.id}`)) => Array.from({ length: count }, () => f.topic.questions.forObjective(f.id, r));

const KEY_NAME = /[A-G][♯♭]? (?:(?:natural|harmonic|melodic) )?(?:major|minor)\b/g;
const wordsOf = (q) => N.plainText(q.prompt, true).replace(KEY_NAME, "").replace(/^A (?=[a-z])|\(or the .*? keys\)/g, "").split(/[^\p{L}♯♭𝄪𝄫]+/u);
// The notes of each stave that prints one or two notes and no more, and those given on
// a stave to write on. A note without its clef can't be read, so it has to be named.
function notesToRead(q) {
  const task = q.buildTask;
  const given = task && task.editableCols ? (task.columns || []).filter((_, i) => !task.editableCols.includes(i)).flat() : [];
  const printed = questionScope.stavesOf(q).filter((stave) => !stave.hideClef).map((stave) => N.voicesOf(stave).flat(2));
  return [...printed, given].map((notes) => notes.filter((n) => n.letter)).filter((notes) => notes.length && notes.length <= 2).flat();
}

describe("notes to read are not named", () => {
  it.each(written.map((f) => [f.id, f]))("%s", (id, f) => {
    draw(f, 60).forEach((q) => {
      const words = wordsOf(q);
      const named = notesToRead(q).map((n) => M.spelledName(n)).filter((name) => words.includes(name));
      expect(named, N.plainText(q.prompt)).toEqual([]);
    });
  });
});

describe("each skill comes in every clef of its grade", () => {
  const skills = written.filter((f) => /^intervals\.|^keys\.(degree-number|scale-degree|minor-scale|scale\.chromatic)|^harmony\.tonic-triad\.construct/.test(f.id)
    && !["intervals.tone-semitone", "intervals.inversion"].includes(f.id));
  it("covers Grades 1 to 5", () => expect([...new Set(skills.map((f) => f.grade))]).toEqual([1, 2, 3, 4, 5]));
  it.each(skills.map((f) => [f.id, f]))("%s", (id, f) => {
    const { clefs } = curriculum.WRITTEN_SCOPE[f.grade];
    const r = rng.create(`clefs-${id}`);
    const seen = Array.from({ length: 200 }, () => questionScope.clefsPrinted(ownForm(() => draw(f, 1, r)[0]))).filter((printed) => printed.length);
    clefs.forEach((clef) => expect(seen.filter((printed) => printed.includes(clef)).length, clef).toBeGreaterThan(seen.length / clefs.length / 3));
  });
});

describe("intervals wider than an octave", () => {
  it("have the two names the exam uses", () => {
    expect(M.compoundName("major 10th")).toBe("compound major 3rd");
    expect(M.compoundName("perfect 15th")).toBe("compound perfect octave");
    expect(M.compoundName("minor 6th")).toBe("minor 6th");
    curriculum.WRITTEN_SCOPE[5].intervals.forEach((name) => expect(M.parseIntervalName(M.compoundName(name)), name).toEqual(M.parseIntervalName(name)));
  });

  it.each(["intervals.compound", "intervals.construct.g5"])("%s asks with both names, one to a question", (id) => {
    const wide = draw(written.find((f) => f.id === id), 200).filter((q) => q.meta.number > 8);
    const wording = (q) => (q.buildTask ? [N.plainText(q.prompt)] : q.choices.filter((c) => M.parseIntervalName(c).number > 8));
    const compound = wide.filter((q) => wording(q).every((text) => text.includes("compound")));
    const plain = wide.filter((q) => wording(q).every((text) => !text.includes("compound")));
    expect(compound.length + plain.length).toBe(wide.length);
    expect(Math.min(compound.length, plain.length)).toBeGreaterThan(wide.length / 4);
  });
});

it("marks inverting an interval as an extra and leaves it out of mock papers", () => {
  const [q] = draw(written.find((f) => f.id === "intervals.inversion"), 1);
  expect(q.prompt).toContain("Extra");
  expect(curriculum.isEnrichment("intervals.inversion")).toBe(true);
});
