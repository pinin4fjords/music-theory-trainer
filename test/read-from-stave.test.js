// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
// A note printed to be read is not also named in the question, or the learner need
// not read it; and what a grade names or writes comes in every clef it reads.
import { describe, it, expect } from "vitest";
import questionScope from "../src/core/question-scope.js";
import { families, isOwnForm } from "./question-families.js";

const { content, rng, music: M, notation: N, curriculum } = globalThis.MTT;
const written = content.grades.flatMap((g) => families([g]).map((f) => ({ ...f, grade: g.grade })));
const draw = (f, count, r = rng.create(`read-${f.id}`)) => Array.from({ length: count }, () => f.topic.questions.forObjective(f.id, r));

const KEY_NAME = /[A-G][♯♭]? (?:(?:natural|harmonic|melodic) )?(?:major|minor)\b/g;
const wordsOf = (q) => N.plainText(q.prompt, true).replace(KEY_NAME, "").replace(/^A (?=[a-z])|\(or the .*? keys\)/g, "").split(/[^\p{L}♯♭𝄪𝄫]+/u);
// The notes of each stave that prints one or two notes and no more, and those already on
// a stave to write on, but for one put there to be moved to the note the question names.
// A note without its clef can't be read, so it has to be named.
function notesToRead(q) {
  const { columns = [], editableCols = [], target } = q.buildTask || {};
  const wanted = Array.isArray(target) ? target.flat().map((n) => M.spelledName(n)) : [];
  const fixed = columns.filter((_, i) => !editableCols.includes(i)).flat();
  const given = fixed.length ? fixed : columns.flat().filter((n) => n.letter && !wanted.includes(M.spelledName(n)));
  const printed = questionScope.stavesOf(q).filter((stave) => !stave.hideClef).map((stave) => N.voicesOf(stave).flat(2));
  return [...printed, given].map((notes) => notes.filter((n) => n.letter)).filter((notes) => notes.length <= 2).flat();
}

describe("notes to read are not named", () => {
  // An extract prints whole melodies, whose questions point to a note by its place.
  it.each(written.filter((f) => !f.id.startsWith("analysis.")).map((f) => [f.id, f]))("%s", (id, f) => {
    draw(f, 60).forEach((q) => {
      const words = wordsOf(q);
      const named = notesToRead(q).map((n) => M.spelledName(n)).filter((name) => words.includes(name));
      expect(named, N.plainText(q.prompt)).toEqual([]);
    });
  });

  it.each(written.filter((f) => /^intervals\..*(number|quality|compound)/.test(f.id) && f.taskKind !== "construct").map((f) => [f.id, f]))("nor in a hint on a wrong answer: %s", (id, f) => {
    draw(f, 60).flatMap((q) => Object.values(q.meta.choiceNotes || {}))
      .forEach((hint) => expect(N.plainText(hint).replace(/^An? /, "")).not.toMatch(/\b[A-G](?![a-z])/));
  });
});

// Skills whose own questions leave out a clef their grade reads, and why.
const NOT_EVERY_CLEF = [
  ["rhythm.", "the pitches only carry the rhythm"],
  ["terminology.", "the sign or the instrument is what is asked, and an instrument has its own clef"],
  ["notation.clef.alto", "it teaches that clef"],
  ["notation.note.construct.alto", "it teaches that clef"],
  ["notation.transpose.melody", "the transposing instruments of the grade read the treble clef"],
  ["harmony.cadence.", "the chords under a melody are what is asked, so it keeps to the melody's clef"],
  ["harmony.dominant-seventh.construct", "an extra that looks ahead to a later grade"],
  ["analysis.", "an extract is in the clef its music or instrument is written in"],
];

describe("each skill comes in every clef of its grade", () => {
  const skills = written.filter((f) => f.grade <= 5 && !NOT_EVERY_CLEF.some(([start]) => f.id.startsWith(start)));
  it.each(skills.map((f) => [f.id, f]))("%s", (id, f) => {
    const { clefs } = curriculum.WRITTEN_SCOPE[f.grade];
    const seen = draw(f, 300).filter(isOwnForm).map(questionScope.clefsPrinted).filter((printed) => printed.length);
    if (!seen.length) return;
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
