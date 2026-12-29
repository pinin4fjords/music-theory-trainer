// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
// What learners are told a grade covers, and doesn't, against the curriculum manifest.
import { describe, expect, it } from "vitest";
import examCoverage from "../src/content/exam-coverage.js";

const { content, curriculum } = globalThis.MTT;
const { MANIFEST, SPECIFICATION } = curriculum;
const GRADES = content.grades.map((g) => g.grade);
const unique = (list) => [...new Set(list)].sort();

describe.each(GRADES)("Grade %i coverage lists", (grade) => {
  const entries = MANIFEST.filter((entry) => entry.stage === grade);
  const practised = entries.filter((entry) => entry.implementations.length);
  const refsOf = (list) => unique(list.flatMap((entry) => entry.sourceReferences));
  const lists = examCoverage.of(grade);

  it("exist where some objective has no questions, or only some of those it needs", () => {
    if (practised.length < entries.length) expect(lists).toBeTruthy();
    if (lists) expect(lists.missing.length).toBeGreaterThan(0);
  });

  it.runIf(lists)("name every skill practised", () => {
    expect(lists.covered.flatMap((line) => line.families).sort())
      .toEqual(unique(practised.flatMap((entry) => entry.implementations.map((x) => x.objectiveId))));
  });

  it.runIf(lists)("account for every specification point, and own up to those without questions", () => {
    const points = Object.entries(SPECIFICATION).filter(([item]) => Number(item[0]) === grade)
      .flatMap(([item, names]) => names.map((name) => `${item}/${name}`));
    const asked = refsOf(practised);
    const pointsOf = (partly) => lists.missing.filter((line) => line.partly === partly).flatMap((line) => line.points).sort();
    expect(pointsOf(false)).toEqual(points.filter((point) => !asked.includes(point)).sort());
    pointsOf(true).forEach((point) => expect(asked).toContain(point));
  });
});
