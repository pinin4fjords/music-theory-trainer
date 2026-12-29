// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, it, expect } from "vitest";

const { content, topics } = globalThis.MTT;

describe("topics - one enumeration across both curricula", () => {
  it("lists written topics, then aural, each with its grade", () => {
    const all = topics.list(content);
    const written = content.grades.flatMap((g) => g.topics);
    const aural = content.auralGrades.flatMap((g) => g.topics);
    expect(all.map((t) => t.id)).toEqual(written.concat(aural).map((t) => t.id));
    expect(all.every((t) => Number.isInteger(t.grade))).toBe(true);
  });

  it("keeps one curriculum on request", () => {
    const ids = (curriculum) => topics.list(content, { curriculum }).map((t) => t.id);
    expect(ids("written")).toEqual(content.grades.flatMap((g) => g.topics.map((t) => t.id)));
    expect(ids("aural")).toEqual(content.auralGrades.flatMap((g) => g.topics.map((t) => t.id)));
  });

  it("finds a topic in either curriculum by id, and says which", () => {
    expect(topics.find(content, "g1-notes").grade).toBe(1);
    expect(topics.locate(content, "g8-aural-cadence")).toMatchObject({ curriculum: "aural", topic: { grade: 8 } });
    expect(topics.find(content, "no-such-topic")).toBe(null);
  });

  it("reads content that has no aural tree", () => {
    const own = { grades: [{ grade: 2, topics: [{ id: "x", title: "X", questions: () => ({}) }] }] };
    expect(topics.list(own)).toMatchObject([{ id: "x", grade: 2 }]);
    expect(topics.gradeGroups(own)).toEqual(own.grades);
  });
});
