// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, it, expect } from "vitest";
import curriculum from "../src/core/curriculum-manifest.js";
import gradeSummary from "../src/content/grade-summary.js";
import referenceGrades from "../src/content/reference-grades.js";
import foreignNames from "../src/content/data/foreign-names.js";
import reference from "../src/content/reference.js";
import { families } from "./question-families.js";
import content from "../src/content/index.js";
import rng from "../src/core/rng.js";

const pointsOf = (grade) => Object.entries(curriculum.SPECIFICATION)
  .filter(([item]) => item.startsWith(`${grade}.`)).flatMap(([item, points]) => points.map((point) => `${item}/${point}`));

describe("the summary of a grade", () => {
  it.each([1, 2, 3, 4, 5])("Grade %i covers every point of its specification once", (grade) => {
    expect(gradeSummary.theory(grade).flatMap((t) => t.points).sort()).toEqual(pointsOf(grade).sort());
  });

  it.each([1, 2, 3, 4, 5, 6, 7, 8])("Grade %i names its aural tests and their features", (grade) => {
    const tests = gradeSummary.aural(grade);
    expect(tests.map((t) => t.id)).toEqual(["A", "B", "C", "D"].slice(0, tests.length));
    tests.filter((t) => /features/i.test(t.title)).forEach((t) => expect(t.features.length).toBeGreaterThan(1));
  });
});

describe("grades on the Reference page", () => {
  const gradesOf = (id, key) => referenceGrades.of(id, key).map((g) => g.grade);

  it.each(reference.reference.map((s) => [s.id, s]))("every entry of %s has a grade or is background", (id, section) => {
    referenceGrades.keysOf(section).forEach((key) => {
      const grades = referenceGrades.of(id, key);
      expect(grades, key).toBeDefined();
      grades.forEach((g) => expect([1, 2, 3, 4, 5, 6, 7, 8], key).toContain(g.grade));
    });
  });

  it("an entry nobody has graded is told apart from background", () => {
    expect(referenceGrades.of("scales", "Dorian")).toEqual([]);
    expect(referenceGrades.of("scales", "Whole tone")).toBeUndefined();
    expect(referenceGrades.of("tempo", "Not a term")).toBeUndefined();
    expect(referenceGrades.of("figured", "5/4")).toBeUndefined();
    expect(referenceGrades.of("transposing", "trumpet in D")).toBeUndefined();
  });

  it("follows the specification", () => {
    [["keys", "D major", [1, 3]], ["keys", "E major", [3]], ["clefs", "Tenor (C)", [5]], ["intervals", "Minor 2nd", [4]], ["intervals", "Minor 3rd", [2, 3]], ["degrees", "1", [1, 4]],
      ["time", "6/8", [3]], ["values", "Dotted note", [1]], ["cadences", "interrupted cadence", [6]], ["tuplets", "Quadruplet", []],
      ["chromatic", "German 6th", [8]], ["french", "Lent", [4]], ["instrument-names", "bass clarinet", [8]],
    ].forEach(([id, key, grades]) => expect(gradesOf(id, key), key).toEqual(grades));
  });
});

describe("foreign instrument names", () => {
  it.each([7, 8])("Grade %i offers a bass clarinet or double bassoon only beside the plain one", (grade) => {
    const id = `terminology.instrument-names.g${grade}`;
    const { topic } = families(content.grades).find((f) => f.id === id);
    const nameOf = (choice) => foreignNames.INSTRUMENT_NAMES.find((i) => [i.name, i.Italian, i.French, i.German].includes(choice)).name;
    let offered = 0;
    for (let i = 0; i < 300; i++) {
      const names = topic.questions.forObjective(id, rng.create(`kinds-${i}`)).choices.map(nameOf);
      [["bass clarinet", "clarinet"], ["double bassoon", "bassoon"]].filter(([kind]) => names.includes(kind)).forEach(([, plain]) => {
        offered++;
        expect(names).toContain(plain);
      });
    }
    expect(offered).toBeGreaterThan(20);
  });

  it.each([6, 7, 8])("Grade %i asks for none that a later grade adds", (grade) => {
    const id = `terminology.instrument-names.g${grade}`;
    const { topic } = families(content.grades).find((f) => f.id === id);
    const later = foreignNames.INSTRUMENT_NAMES.filter((i) => i.lvl > grade);
    for (let i = 0; i < 300; i++) {
      const q = topic.questions.forObjective(id, rng.create(`names-${i}`));
      later.forEach((x) => [x.name, x.Italian, x.French, x.German].forEach((name) => expect(q.choices).not.toContain(name)));
    }
  });
});
