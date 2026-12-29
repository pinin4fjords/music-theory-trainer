// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, it, expect } from "vitest";
import content from "../src/content/index.js";
import strands from "../src/core/strands.js";
import pictureIcons from "../src/ui/picture-icons.js";

const grades = [...content.grades, ...content.auralGrades];
// Topics about the same thing under different names, which may share a drawing.
const SAME = [
  ["keys", "key-signatures", "key-id"], ["intervals", "quality"], ["chords", "cadences"], ["melody", "passage"],
  ["aural-feature", "aural-features", "aural-tempo"], ["aural-chords", "aural-seventh-chords"],
];
function subject(id) {
  const name = id.replace(/^g\d-/, "");
  return (SAME.find((names) => names.includes(name)) || [name])[0];
}
const topicIds = grades.flatMap((g) => g.topics.map((t) => t.id));

describe("picture icons", () => {
  it("has a drawing for every topic, none of them shared within a grade", () => {
    topicIds.forEach((id) => expect(pictureIcons.names(), id).toContain(pictureIcons.nameFor(id)));
    grades.forEach((g) => {
      const names = g.topics.map((t) => pictureIcons.nameFor(t.id));
      expect(names).toEqual([...new Set(names)]);
    });
  });

  it("shares a drawing between grades only for the same subject, as a search lists them together", () => {
    [content.grades, content.auralGrades].forEach((curriculum) => {
      const subjects = {};
      curriculum.flatMap((g) => g.topics).forEach(({ id }) => {
        (subjects[pictureIcons.nameFor(id)] ||= new Set()).add(subject(id));
      });
      Object.entries(subjects).forEach(([name, set]) => expect([...set], name).toHaveLength(1));
    });
  });

  it("has a drawing for every strand, none of them shared", () => {
    const ids = [...strands.THEORY, ...strands.AURAL].map((strand) => strand.id);
    expect(Object.keys(pictureIcons.STRANDS).sort()).toEqual(ids.sort());
    const names = Object.values(pictureIcons.STRANDS);
    expect(names).toEqual([...new Set(names)]);
    names.forEach((name) => expect(pictureIcons.names()).toContain(name));
  });

  it("draws nothing broken, and nothing that is never shown", () => {
    const used = new Set([...topicIds.map(pictureIcons.nameFor), ...Object.values(pictureIcons.STRANDS), "paper", "ear"]);
    expect(pictureIcons.names().filter((name) => !used.has(name))).toEqual([]);
    pictureIcons.names().forEach((name) => {
      const svg = pictureIcons.html(name);
      expect(svg, name).toContain('aria-hidden="true"');
      expect(svg, name).not.toMatch(/NaN|undefined/);
    });
  });
});
