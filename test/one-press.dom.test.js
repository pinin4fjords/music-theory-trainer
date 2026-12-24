// @vitest-environment jsdom
import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import SC from "../src/staff-check.js";
import { families } from "./choice-checks.js";

const { rng, content, music: M, notation: N, staffEditor: SE } = globalThis.MTT;
const SAMPLES = 60;
const MAX_PRESSES = 3;
const MAX_SHARE = 0.6;
const BUILDS = families(content.grades).flatMap(({ id, topic }) => {
  const r = rng.create("press-" + id);
  const tasks = Array.from({ length: SAMPLES }, () => topic.questions.forObjective(id, r).buildTask).filter(Boolean);
  return tasks.length ? [{ id, tasks }] : [];
});

// A silent bar takes a semibreve rest in every metre, so the one answer is the rule being learnt.
const ALWAYS_THE_ANSWER = { "rhythm.whole-bar-rest.construct.g1": /^Make it a semibreve/ };

const solved = (task, ed) => (task.check ? SC.check(task.check, ed.getModel()).correct : SE.grade(ed.getNotes(), task.target, task));

// Every way to answer without reading the question: one control pressed a few times,
// or the piano made to spell the note it starts on.
function habits(task) {
  const labels = [...SE.create(task).el.querySelectorAll(".staff-editor-btn")].map((b) => b.getAttribute("aria-label"));
  const found = labels.flatMap((label, i) => {
    const ed = SE.create(task);
    return Array.from({ length: MAX_PRESSES }, (_, n) => {
      ed.el.querySelectorAll(".staff-editor-btn")[i].click();
      return solved(task, ed) ? [`${label} x${n + 1}`] : [];
    }).flat();
  });
  const at = task.editableCols ? task.editableCols[0] : 0;
  if (task.piano !== false && task.columns[at]) {
    const ed = SE.create(task);
    const midi = M.spelledToMidi(task.columns[at][0]);
    ed.play([midi + 2]);
    ed.play([midi]);
    if (solved(task, ed)) found.push("the same piano key again");
  }
  return found;
}

describe("answers built on the staff", () => {
  // The answers are read from the model, and drawing each press is slow.
  beforeAll(() => {
    vi.spyOn(N, "isReady").mockReturnValue(false);
    vi.spyOn(N, "load").mockReturnValue(new Promise(() => {}));
  });
  afterAll(() => vi.restoreAllMocks());

  it.each(BUILDS)("$id is not answered by the same presses every time", ({ id, tasks }) => {
    const counts = {};
    tasks.flatMap(habits).forEach((habit) => { counts[habit] = (counts[habit] || 0) + 1; });
    const always = Object.entries(counts)
      .filter(([habit, n]) => n > tasks.length * MAX_SHARE && !(ALWAYS_THE_ANSWER[id] && ALWAYS_THE_ANSWER[id].test(habit)));
    expect(always).toEqual([]);
  });
});
