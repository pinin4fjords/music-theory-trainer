// A clef the learner has not been taught is introduced wherever it is printed,
// and never where the question leaves it out for them to work out.
import { describe, it, expect } from "vitest";
import teach from "../src/core/teach.js";
import microLessons from "../src/content/micro-lessons.js";
import micro from "../src/ui/micro-lesson.js";

const { content, curriculum, notation: N, rng, topics } = globalThis.MTT;
const written = topics.list(content, { curriculum: "written", quizable: true });
const everything = () => true;

describe("clefs new to a learner", () => {
  it("has an introduction for every clef a grade adds", () => {
    const added = Object.values(curriculum.WRITTEN_SCOPE).flatMap((scope) => (scope.added && scope.added.clefs) || []);
    expect(Object.keys(microLessons.CLEFS).sort()).toEqual([...new Set(added)].sort());
  });

  it.each(written.flatMap((t) => t.objectives.map((o) => [o.id, t])))("on %s are those its staves print", (id, topic) => {
    const r = rng.create(`clefs-${id}`);
    for (let i = 0; i < 30; i++) {
      const q = topic.questions.forObjective(id, r);
      const found = teach.newClefs(content, q, 1, everything).map((c) => c.clef);
      const staves = [q.prompt, ...(q.choices || [])].flatMap((html) => N.staffSpecs(html)).flatMap((s) => s.staves || [s]);
      const drawn = staves.filter((s) => !s.hideClef).map((s) => s.clef).concat(q.buildTask ? q.buildTask.clef : []).filter(Boolean);
      expect(found.sort()).toEqual([...new Set(drawn)].sort());
      if (q.choices && /clef/.test(N.plainText(q.answer))) {
        const C = { el: (html) => html };
        found.map((clef) => micro.clefNote({ C }, clef, q)).filter(Boolean)
          .forEach((note) => expect(N.plainText(note)).not.toContain(N.plainText(q.answer)));
      }
    }
  });

  it("leaves out clefs of lower grades and those already met", () => {
    const q = { prompt: ["treble", "alto", "tenor"].map((clef) => N.staffHTML({ clef, notes: [] })).join(""), choices: [] };
    const clefs = (grade, isNew) => teach.newClefs(content, q, grade, isNew).map((c) => c.clef);
    expect(clefs(4, everything)).toEqual(["alto", "tenor"]);
    expect(clefs(5, everything)).toEqual(["tenor"]);
    expect(clefs(4, (_topic, id) => id !== "notation.clefs.four")).toEqual(["alto"]);
  });
});
