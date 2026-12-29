// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
// @vitest-environment jsdom
// A clef the learner has not met is introduced wherever it is printed, unless
// the question leaves it out or asks for the line it marks.
import { describe, it, expect } from "vitest";
import teach from "../src/core/teach.js";
import questionScope from "../src/core/question-scope.js";
import microLessons from "../src/content/micro-lessons.js";
import microLesson from "../src/ui/micro-lesson.js";
import { bootApp, buttonByText } from "./app-harness.js";

const { content, curriculum, notation: N, rng, topics, music: M } = globalThis.MTT;
const written = topics.list(content, { curriculum: "written" });
const everything = () => true;
const stave = (clef, extra) => N.staffHTML({ clef, notes: [], ...extra });
const state = (extra) => ({ stateVersion: 4, srs: {}, settings: { grade: 5, gradeChosen: true, sound: false }, ...extra });

describe("the clefs a question prints", () => {
  it.each([
    ["in its prompt", { prompt: stave("tenor") }, ["tenor"]],
    ["on either stave of a pair", { prompt: N.staffHTML({ staves: [{ clef: "treble", notes: [] }, { clef: "alto", notes: [] }] }) }, ["treble", "alto"]],
    ["in its choices", { prompt: "Which?", choices: [stave("alto"), stave("tenor")] }, ["alto", "tenor"]],
    ["on the staff to write on", { prompt: "Write it", buildTask: { clef: "alto" } }, ["alto"]],
    ["but not one it hides", { prompt: stave("tenor", { hideClef: true, label: "A staff" }) }, []],
  ])("%s", (_where, q, clefs) => expect(questionScope.clefsPrinted(q)).toEqual(clefs));
});

describe("clefs new to a learner", () => {
  const all = { prompt: ["treble", "alto", "tenor"].map((clef) => stave(clef)).join("") };
  const clefs = (grade, isNew) => teach.newClefs(content, all, grade, isNew).map((c) => c.clef);

  it("have an introduction, whatever grade adds them", () => {
    expect(Object.keys(microLessons.CLEFS).sort()).toEqual([...curriculum.WRITTEN_SCOPE[5].clefs].sort());
  });

  it("include those of lower grades, but treble and bass only at Grade 1", () => {
    expect(clefs(1, everything)).toEqual(["treble", "alto", "tenor"]);
    expect(clefs(6, everything)).toEqual(["alto", "tenor"]);
    expect(clefs(5, (_topic, id) => id !== "notation.clefs.four")).toEqual(["alto"]);
  });

  it("leave out those met in Grade 1's opening chapter", () => {
    expect(clefs(1, (_topic, id) => id !== "notation.opening.stave")).toEqual(["alto", "tenor"]);
  });

  it.each(written.flatMap((t) => t.objectives.map((o) => [o.id, t])))("are never named or placed for the learner by %s's note", (id, topic) => {
    const inst = bootApp({ state: state() });
    const r = rng.create(`clefs-${id}`);
    for (let i = 0; i < 30; i++) {
      const q = topic.questions.forObjective(id, r);
      const introduce = microLesson.clefIntroducer(inst.ctx, 1);
      for (const part of [q, ...(q.extract ? q.extract.parts : [])]) {
        const notes = introduce(part, id).map((n) => n.textContent);
        const target = q.buildTask && q.buildTask.target ? q.buildTask.target.flat() : [];
        const answer = N.plainText(part.answer || "");
        for (const note of notes) {
          if (target.length === 1) expect(note).not.toMatch(new RegExp(`\\b${target[0].letter}\\b`));
          if (/clef|^[A-G]$/.test(answer)) expect(note).not.toMatch(new RegExp(`\\b${answer}\\b`));
        }
      }
    }
  });
});

describe("where a new clef is introduced", () => {
  const notes = () => [...document.querySelectorAll("#main .new-clef")].map((n) => n.textContent);
  const tune = { clef: "bass", notes: [M.spelled("C", 0, 3)] };

  it("is beside the part of a set that prints it", () => {
    const inst = bootApp({ state: state() });
    const topic = topics.find(content, "g5-passage");
    const parts = [{ prompt: "Major or minor?", choices: ["major", "minor"], answer: "major" },
      { prompt: "Which matches?", choices: [stave("tenor", { label: "Stave A" }), stave("tenor", { label: "Stave B" })], answer: stave("tenor", { label: "Stave A" }) }];
    const questions = () => ({ prompt: "Read this." + N.staffHTML(tune), extract: { parts }, meta: { objectiveId: "analysis.extract.g5", taskKind: "analyse", strand: "notation", difficulty: 5 } });
    inst.router.navigate("quiz", { single: { ...topic, objectives: [], questions } });
    expect(notes()).toEqual([]);
    document.querySelector("#main .extract-part .choice").click();
    buttonByText(/^Part 2 of 2/).click();
    expect(notes()).toHaveLength(1);
    expect(document.querySelector("#main .extract-part .new-clef").textContent).toMatch(/tenor clef/);
  });

  it("includes a step of guided teaching taken out of order", () => {
    const inst = bootApp({ state: state(), seed: "clef-step" });
    inst.router.navigate("teach", "g5-key-id");
    const seen = [];
    for (let step = 0; step < 4 && !seen.length; step++) {
      buttonByText(/^Try a question$/).click();
      seen.push(...notes());
      for (let k = 0; k < 15 && !seen.length; k++) {
        inst.router.navigate("teach", "g5-key-id");
        buttonByText(/^Try a question$/).click();
        seen.push(...notes());
      }
      if (!seen.length) buttonByText(/^Skip this question$/).click();
    }
    expect(seen.join()).toMatch(/alto clef is centred/);
  });
});
