// @vitest-environment jsdom
import { describe, it, expect } from "vitest";
import teach from "../src/core/teach.js";
import { bootApp, buttonByText, giveUp } from "./app-harness.js";

const main = () => document.getElementById("main");
const press = (re) => buttonByText(re).click();
const title = () => main().querySelector("h1").textContent;
const seenGrade = (state) => ({ stateVersion: 3, srs: {}, settings: { grade: 4, gradeChosen: true, sound: false }, ...state });
const taughtAll = (grade) => Object.fromEntries(teach.chapters(globalThis.MTT.content, grade).flatMap((c) => c.steps.flatMap((s) => s.covers)).map((id) => [id, 1]));
const answer = () => {
  main().querySelector(".choice:not(:disabled), .idk-btn:not(:disabled)").click();
  giveUp();
};

describe("a grade intro", () => {
  it("starts from Home, teaches, then asks with the lesson folded away, and scores nothing", () => {
    const { store } = bootApp({ seed: "teach" });
    const before = JSON.stringify([store.get().srs, store.get().totalAnswered, store.get().gradeHistory, store.get().misses]);
    press(/^Start$/);
    expect(title()).toBe("Grade 4: what's new");
    expect(main().querySelectorAll(".teach-chapter")).toHaveLength(12);
    press(/^Start: /);
    expect(main().querySelector(".teach-point")).toBeTruthy();
    expect(document.activeElement).toBe(main().querySelector("h1"));
    press(/^Try a question$/);
    expect(main().querySelector(".teach-point")).toBeNull();
    answer();
    expect(main().querySelector(".reveal")).toBeTruthy();
    expect(main().textContent).not.toMatch(/counts as a miss/);
    press(/^Finish the chapter$/);
    expect(title()).toBe("Chapter done");
    expect(JSON.stringify([store.get().srs, store.get().totalAnswered, store.get().gradeHistory, store.get().misses])).toBe(before);
    expect(Object.keys(store.get().taught)).toEqual(["keys.scale-degree.names"]);
  });

  it("puts a hint with the question, above the button that skips it", () => {
    const inst = bootApp({ state: seenGrade() });
    inst.router.navigate("teach", "g4-degree-names");
    press(/^Try a question$/);
    for (let k = 0; k < 20 && !main().querySelector(".retry-hint"); k++) {
      main().querySelector(".choice:not(:disabled)").click();
      const another = buttonByText(/^Another question$/);
      if (another) another.click();
    }
    const skip = buttonByText(/^Skip this question$/);
    expect(main().querySelector(".retry-hint").compareDocumentPosition(skip) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("picks a chapter up where it was left", () => {
    const inst = bootApp({ state: seenGrade({ taught: { "notation.clef.alto": 1 } }) });
    inst.router.navigate("teach", "g4-alto-clef");
    expect(title()).toBe("Place notes in the alto clef");
    press(/^Previous step$/);
    expect(title()).toBe("Read the alto clef");
  });

  it("goes on to the next chapter, or can stop", () => {
    const inst = bootApp({ state: seenGrade() });
    inst.router.navigate("teach", "g4-degree-names");
    press(/^Skip the question$/);
    press(/^Next chapter: /);
    expect(inst.router.getParam()).toBe("g4-intervals");
  });

  it("offers another grade without switching to it", () => {
    const taught = taughtAll(1);
    const inst = bootApp({ state: seenGrade({ taught }) });
    inst.router.navigate("teach", "grade-1");
    expect(title()).toBe("Grade 1: intro done");
    expect(inst.store.settings().grade).toBe(4);
    press(/^Make Grade 1 my grade/);
    expect(inst.store.settings().grade).toBe(1);
  });

  it.each([1, 2, 3, 4, 5, 6, 7, 8])("says what Grade %i leaves out, if anything", (grade) => {
    const inPart = grade > 5;
    const headings = () => [...main().querySelectorAll(".grade-coverage .card-title")].map((h) => h.textContent);
    const both = inPart ? ["Covered here", "Not covered yet"] : [];
    const taught = taughtAll(grade);

    const inst = bootApp({ state: seenGrade({ settings: { grade, gradeChosen: true, sound: false } }) });
    expect(/The intro lists what isn't covered yet/.test(main().querySelector(".grade-intro").textContent)).toBe(inPart);
    expect(headings()).toEqual([]);
    inst.router.navigate("learn");
    expect(headings()).toEqual(both);

    const done = bootApp({ state: seenGrade({ taught }) });
    done.router.navigate("teach", `grade-${grade}`);
    expect(title()).toBe(`Grade ${grade}: intro done`);
    expect(headings()).toEqual(both);
  });

  it("does not say a chapter without questions was covered", () => {
    const inst = bootApp({ state: seenGrade() });
    inst.router.navigate("teach", "g6-harmony-write");
    press(/^Next$/);
    expect(title()).toBe("Chapter done");
    expect(main().textContent).toMatch(/no practice for it here yet/);
    expect(main().textContent).not.toMatch(/You've covered/);
  });

  it("can be hidden from Home and stays in Learn", () => {
    const inst = bootApp({ state: seenGrade() });
    press(/^Hide$/);
    inst.router.navigate("home", undefined, { force: true });
    expect(main().querySelector(".grade-intro")).toBeNull();
    inst.router.navigate("learn");
    expect(main().querySelector(".grade-intro")).toBeTruthy();
    main().querySelector('[data-curriculum-grade="6"]').click();
    expect(main().querySelector(".grade-intro button").getAttribute("aria-label")).toBe("Start the Grade 6 intro");
  });

  it("gives a reading step to a topic with no questions", () => {
    const inst = bootApp({ state: seenGrade() });
    inst.router.navigate("teach", "g6-harmony-write");
    expect(buttonByText(/^Try a question$/)).toBeUndefined();
    press(/^Next$/);
    expect(title()).toMatch(/^Chapter done/);
  });
});

describe("a skill already taught", () => {
  it("is not introduced again in practice", () => {
    const ask = (state) => {
      const inst = bootApp({ seed: "x", state: seenGrade(state) });
      const topic = inst.ctx.topics.find(inst.ctx.content, "g4-alto-clef");
      inst.router.navigate("quiz", { single: inst.ctx.session.objectiveUnit(topic, "notation.clef.alto") });
      return main().querySelector(".micro-lesson");
    };
    expect(ask({}).textContent).toMatch(/Teach me step by step/);
    expect(ask({ taught: { "notation.clef.alto": 1 } })).toBeNull();
  });
});
