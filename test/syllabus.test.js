// The syllabus tables name skills, objectives and specification points by text, which the type
// check can't follow.
import { describe, expect, it } from "vitest";
import { families } from "./choice-checks.js";
import OBJECTIVES from "../src/syllabus/objectives.js";
import SPECIFICATION from "../src/syllabus/specification.js";
import skills from "../src/syllabus/skills.js";

const { content, curriculum } = globalThis.MTT;
const { ENRICHMENT_FAMILIES, FIRST_TAUGHT, FORM_SKILLS, ABOUT_ADDED, CARRIES_ON } = skills;

const practised = families([...content.grades, ...content.auralGrades]).map((family) => family.id);
const opening = content.grades.flatMap((group) => (group.opening ? group.opening.steps : [])).map((step) => step.objectiveId);
const known = new Set([...practised, ...opening]);
const stems = new Set([...known].map((id) => id.replace(/\.g\d$/, "")));
const unknown = (ids) => ids.filter((id) => !known.has(id));

describe("the syllabus tables", () => {
  it.each([
    ["ENRICHMENT_FAMILIES", ENRICHMENT_FAMILIES],
    ["FIRST_TAUGHT", Object.keys(FIRST_TAUGHT)],
    ["ABOUT_ADDED", Object.keys(ABOUT_ADDED)],
    ["CARRIES_ON", Object.entries(CARRIES_ON).flat(2)],
    ["the objectives", OBJECTIVES.flatMap((entry) => Object.keys(entry.implementations))],
  ])("name only real skills in %s", (_, ids) => {
    expect(unknown(ids)).toEqual([]);
  });

  it("name a real skill for each exam form", () => {
    expect(Object.values(FORM_SKILLS).filter((stem) => !stems.has(stem))).toEqual([]);
  });

  it("cite only points the specification has, and only objectives that exist", () => {
    const points = new Set(Object.entries(SPECIFICATION).flatMap(([item, names]) => names.map((name) => `${item}/${name}`)));
    const objectives = new Set(OBJECTIVES.map((entry) => entry.id));
    expect(OBJECTIVES.flatMap((entry) => entry.sourceReferences).filter((ref) => !points.has(ref))).toEqual([]);
    expect(OBJECTIVES.flatMap((entry) => entry.prerequisiteIds || []).filter((id) => !objectives.has(id))).toEqual([]);
  });

  it("write out every value a skill is the first to teach", () => {
    Object.entries(curriculum.FIRST_TAUGHT).forEach(([id, taught]) => Object.entries(taught).forEach(([fact, values]) => {
      expect(values === "all" || (Array.isArray(values) && values.length > 0), `${id}: ${fact}`).toBe(true);
    }));
  });
});
