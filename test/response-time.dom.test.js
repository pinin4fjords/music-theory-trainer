// @vitest-environment jsdom
// An answer's response time covers only the time its question was there to be
// worked on, so that the schedule does not take anything else for hesitation.
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { answerCurrent, bootApp, buttonByText } from "./app-harness.js";

const { srs, storage } = globalThis.MTT;

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const ID = "test.timed";
const MET = Object.assign(srs.defaultCard(), { box: 1, seen: 1, correct: 1, evidence: 1, earned: 1 });

let clock;
let visibility;
beforeEach(() => {
  clock = new Date(2026, 0, 5, 12).getTime();
  visibility = vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
});
afterEach(() => vi.restoreAllMocks());

const pass = (ms) => { clock += ms; };
const show = (state) => {
  visibility.mockReturnValue(state);
  document.dispatchEvent(new Event("visibilitychange"));
};
const boot = (srsMap = {}) => {
  const inst = bootApp({
    seed: "timed",
    now: () => clock,
    state: { stateVersion: storage.CURRENT_VERSION, srs: srsMap, settings: { grade: 4, gradeChosen: true, sound: false } },
  });
  vi.spyOn(inst.store, "recordAnswer");
  return inst;
};
const recorded = (inst) => inst.store.recordAnswer.mock.calls.at(-1)[1].responseMs;

const question = () => ({
  prompt: "Pick one.",
  choices: ["one", "two", "three"],
  answer: "one",
  meta: { objectiveId: ID, taskKind: "recognise", strand: "notation", difficulty: 1 },
});
const explained = (inst) => inst.ctx.content.grades.flatMap((g) => g.topics).find((t) => t.explainer && t.questions);
const ask = (inst, extra) => inst.router.navigate("quiz",
  { single: Object.assign({ id: "timed", grade: 1, title: "Timed", questions: question }, extra) });

describe("the time recorded for an answer in practice", () => {
  it("counts the time spent on the question", () => {
    const inst = boot({ [ID]: MET });
    ask(inst);
    pass(5 * SECOND);
    answerCurrent();
    expect(recorded(inst)).toBe(5 * SECOND);
    expect(inst.store.cardFor(ID).avgMs).toBe(5 * SECOND);
  });

  it("leaves out the time a lesson was open over it", () => {
    const inst = boot();
    ask(inst, { explainer: explained(inst).explainer });
    pass(2 * SECOND);
    document.querySelector("#main .dig-deeper").click();
    pass(MINUTE);
    document.querySelector(".explainer-modal-close").click();
    pass(3 * SECOND);
    answerCurrent();
    expect(recorded(inst)).toBe(5 * SECOND);
  });

  it("leaves out the time the app was in the background, with or without a lesson open", () => {
    const inst = boot();
    ask(inst, { explainer: explained(inst).explainer });
    pass(2 * SECOND);
    show("hidden");
    pass(MINUTE);
    show("visible");
    pass(SECOND);
    document.querySelector("#main .dig-deeper").click();
    show("hidden");
    pass(MINUTE);
    show("visible");
    pass(MINUTE);
    document.querySelector(".explainer-modal-close").click();
    pass(SECOND);
    answerCurrent();
    expect(recorded(inst)).toBe(4 * SECOND);
  });

  it("leaves out the time taken to turn down a change of grade", () => {
    const inst = boot({ [ID]: MET });
    ask(inst);
    pass(2 * SECOND);
    vi.stubGlobal("confirm", () => { pass(MINUTE); return false; });
    const grade = document.getElementById("grade-select");
    grade.value = "2";
    grade.dispatchEvent(new Event("change"));
    vi.unstubAllGlobals();
    pass(SECOND);
    answerCurrent();
    expect(recorded(inst)).toBe(3 * SECOND);
  });
});

describe("an answer given with teaching printed above it", () => {
  const drill = (inst, topicId, objectiveId) => inst.router.navigate("quiz",
    { single: inst.ctx.session.objectiveUnit(inst.ctx.topics.find(inst.ctx.content, topicId), objectiveId) });
  const answerSlowly = () => { pass(40 * SECOND); answerCurrent(); };

  it("does not count towards the average after a short lesson, even one dismissed", () => {
    const inst = boot();
    const id = "intervals.number.g1";
    drill(inst, "g1-keys", id);
    pass(40 * SECOND);
    buttonByText(/^Dismiss$/).click();
    answerSlowly();
    expect(inst.store.cardFor(id).seen).toBe(1);
    expect(inst.store.cardFor(id).avgMs).toBe(null);
  });

  it("does not count towards the average after a note on a new topic", () => {
    const inst = boot();
    ask(inst, { why: "Because." });
    answerSlowly();
    expect(inst.store.cardFor(ID).avgMs).toBe(null);
  });

  it("does not count towards the average after a note on a new clef", () => {
    const id = "keys.signature.construct.g5";
    const inst = boot({ [id]: MET });
    drill(inst, "g5-key-id", id);
    for (let n = 0; n < 10 && !document.querySelector("#main .new-clef"); n++) {
      answerCurrent();
      [...document.querySelectorAll("#main .btn")].pop().click();
    }
    expect(document.querySelector("#main .new-clef")).toBeTruthy();
    const before = inst.store.cardFor(id).avgMs;
    answerSlowly();
    expect(inst.store.cardFor(id).avgMs).toBe(before);
  });

  it("counts when the lesson was left folded", () => {
    const inst = boot();
    inst.router.navigate("quiz");
    const folded = () => document.querySelector("#main .micro-lesson:not([open])");
    for (let n = 0; n < 9 && !folded(); n++) {
      answerCurrent();
      [...document.querySelectorAll("#main .btn")].pop().click();
    }
    expect(folded()).toBeTruthy();
    answerSlowly();
    expect(inst.store.recordAnswer.mock.calls.at(-1)[1].withLesson).toBe(false);
    expect(inst.store.cardFor(inst.store.recordAnswer.mock.calls.at(-1)[0]).avgMs).toBe(40 * SECOND);
  });
});

describe("the time recorded for an answer in the level check", () => {
  it("leaves out the time the app was in the background", () => {
    const inst = boot();
    inst.router.navigate("placement");
    for (let guard = 0; guard < 40 && !document.querySelector(".placement-result"); guard++) {
      pass(2 * SECOND);
      show("hidden");
      pass(MINUTE);
      show("visible");
      pass(SECOND);
      (document.querySelector("#main .choice") || document.querySelector("#main .placement-skip")).click();
      [...document.querySelectorAll("#main .btn")].pop().click();
    }
    const times = inst.store.recordAnswer.mock.calls.map(([, result]) => result.responseMs);
    expect(times.length).toBeGreaterThan(0);
    expect(new Set(times)).toEqual(new Set([3 * SECOND]));
  });
});
