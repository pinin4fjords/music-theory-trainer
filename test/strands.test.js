// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, it, expect } from "vitest";

const { strands, content, analytics, topics } = globalThis.MTT;

describe("strands", () => {
  it.each([["written", strands.THEORY, content.grades], ["aural", strands.AURAL, content.auralGrades]])(
    "counts every practisable %s skill in exactly one strand", (_, list, grades) => {
      for (const { grade, topics } of grades) {
        const { all, strands: rows } = strands.progress(list, {}, topics, 0);
        const skills = analytics.uniqueObjectives(topics);
        expect(all.total, `grade ${grade}`).toBe(skills.length);
        expect(rows.reduce((sum, row) => sum + row.counts.total, 0), `grade ${grade}`).toBe(skills.length);
        for (const topic of topics) {
          for (const id of strands.ofTopic(topic)) expect(list.map((s) => s.id), topic.id).toContain(id);
        }
      }
    });

  it("needs sound for every aural question and no written one", () => {
    for (const [curriculum, expected] of [["written", false], ["aural", true]]) {
      const skills = analytics.uniqueObjectives(topics.list(content, { curriculum }));
      expect(skills.length).toBeGreaterThan(30);
      skills.forEach(({ id, strand }) => expect(strands.needsSound({ meta: { strand } }), id).toBe(expected));
    }
  });

  it("places a listening skill by what it tests, whatever its topic", () => {
    const skills = analytics.uniqueObjectives(content.auralGrades.flatMap((g) => g.topics));
    const tonality = skills.filter((skill) => skill.id.includes("tonality"));
    expect(tonality.length).toBeGreaterThan(3);
    tonality.forEach((skill) => expect(strands.ofObjective(skill), skill.id).toBe("harmony-tonality"));
  });
});
