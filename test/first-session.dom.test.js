// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
// @vitest-environment jsdom
// What a learner with nothing answered yet is led to, on Home, in a session and
// after a level check.
import { beforeEach, describe, expect, it } from "vitest";
import { bootApp, buttonByText, finishSession, main } from "./app-harness.js";
import teach from "../src/core/teach.js";

const { srs, content } = globalThis.MTT;
const state = (over = {}) => ({ stateVersion: 4, srs: {}, settings: { grade: 1, gradeChosen: true, sound: false }, ...over });
const before = (a, b) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
const card = (correct) => ({ ...srs.defaultCard(), seen: 3, evidence: 3, correct });

describe("Home", () => {
  const intro = () => main().querySelector(".grade-intro");
  const start = () => main().querySelector(".start-card");
  const theory = () => buttonByText(/^Practise theory$/);

  it("leads with the grade intro until a theory skill of the grade has been answered correctly", () => {
    bootApp({ state: state() });
    expect(before(intro(), start())).toBe(true);
    expect(theory().classList.contains("ghost")).toBe(true);

    for (const id of ["notation.note.read", "aural-rhythm.pulse.perform.g1", "keys.signature.major.g2"]) {
      bootApp({ state: state({ srs: { [id]: card(id === "notation.note.read" ? 0 : 1) } }) });
      expect(before(intro(), start()), id).toBe(true);
    }
  });

  it("leads with practice after that, or once the intro is hidden", () => {
    bootApp({ state: state({ srs: { "notation.note.read": card(1) } }) });
    expect(before(start(), intro())).toBe(true);
    expect(theory().classList.contains("ghost")).toBe(false);

    bootApp({ state: state({ introsHidden: [1] }) });
    expect(intro()).toBeNull();
    expect(theory().classList.contains("ghost")).toBe(false);
  });
});

describe("the end of a session", () => {
  function finish(inst) {
    inst.router.navigate("quiz");
    finishSession();
    const { score } = /(?<score>[\d.]+)/.exec(main().querySelector(".finish-score").textContent).groups;
    expect(Number(score)).toBeLessThan(5);
  }

  it("offers the intro after a poor theory session, unless it is finished", () => {
    finish(bootApp({ state: state(), seed: "poor" }));
    const intro = main().querySelector(".grade-intro");
    expect(intro).toBeTruthy();
    expect(before(main().querySelector(".finish-card"), intro)).toBe(true);

    const taught = Object.fromEntries(teach.chapters(content, 1).flatMap((c) => c.steps.flatMap((s) => s.covers)).map((id) => [id, 1]));
    finish(bootApp({ state: state({ taught }), seed: "poor" }));
    expect(main().querySelector(".grade-intro")).toBeNull();
  });
});

describe("a level check with nothing met yet", () => {
  it("leads to the intro, and sets the grade", () => {
    const inst = bootApp({ state: state({ settings: { grade: 3, gradeChosen: true, sound: false } }) });
    inst.router.navigate("placement");
    for (let guard = 0; guard < 40 && !main().querySelector(".placement-result"); guard++) {
      main().querySelector(".placement-skip").click();
      buttonByText(/^Next$/).click();
    }
    expect(buttonByText(/^Start at Grade 1$/).classList.contains("ghost")).toBe(true);
    buttonByText(/^Teach me Grade 1$/).click();
    expect(inst.router.getCurrent()).toBe("teach");
    expect(inst.store.settings().grade).toBe(1);
  });
});

describe("the lesson beside a new skill", () => {
  let inst;
  const topic = () => inst.ctx.topics.find(content, "g1-triad");
  beforeEach(() => {
    inst = bootApp({ state: state(), seed: "lesson" });
    inst.router.navigate("quiz", { single: topic() });
    main().querySelector(".new-topic-actions .dig-deeper").click();
  });
  const modal = () => document.querySelector(".explainer-modal-overlay");

  it("is the topic's own, read over the question", () => {
    expect(modal().getAttribute("aria-label")).toBe("Lesson");
    expect(modal().querySelector("h2").textContent).toBe(topic().title);
    expect(modal().querySelector(".lesson-examples")).toBeTruthy();
    expect(inst.router.getCurrent()).toBe("quiz");
  });

  it("ends with the explainer, which gives focus back to the question's link", () => {
    modal().querySelector(".dig-deeper").click();
    expect(document.querySelectorAll(".explainer-modal-overlay")).toHaveLength(1);
    expect(modal().getAttribute("aria-label")).toBe("Explainer");
    document.querySelector(".explainer-modal-close").click();
    expect(modal()).toBeNull();
    expect(document.activeElement).toBe(main().querySelector(".new-topic-actions .dig-deeper"));
  });
});
