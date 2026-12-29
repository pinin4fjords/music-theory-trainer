// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from "vitest";
import { bootApp, buttonByText, chooseInHeader, fakeStore } from "./app-harness.js";

const { content, quizResume, state, storage, trends } = globalThis.MTT;
const NOW = 1700000000000;

const text = (selector) => document.querySelector(selector).textContent;
const boot = (settings, rest = {}) => bootApp({
  seed: "initial", now: () => NOW,
  state: { stateVersion: 4, srs: {}, ...rest, settings: { grade: 3, gradeChosen: true, sound: false, autoGrade: false, ...settings } },
});
const saved = () => quizResume.load(null, NOW);

afterEach(() => { vi.restoreAllMocks(); });

describe("DOM - Initial Grade", () => {
  it("can be chosen on the first visit, and Home then leads with its aural practice", () => {
    const inst = boot({ gradeChosen: false, grade: 4 });
    buttonByText(/^Start at Initial Grade$/).click();
    expect(inst.store.gradeFor("aural")).toBe(0);
    expect(inst.store.gradeFor("written")).toBe(1);
    expect(text('[data-practice="aural"]')).toMatch(/Initial Grade/);
    expect(buttonByText(/^Practise aural$/).classList.contains("ghost")).toBe(false);
    expect(buttonByText(/^Practise theory$/).classList.contains("ghost")).toBe(true);
    inst.store.hideIntro(1);
    inst.router.refresh();
    expect(buttonByText(/^Practise aural$/).classList.contains("ghost")).toBe(false);
    buttonByText(/^Practise aural$/).click();
    expect(saved()).toMatchObject({ curriculum: "aural", label: "Initial Grade aural", settings: { grade: 0 } });
    expect(text(".topic-label")).toMatch(/^Initial Grade/);
  });

  it("has a named tab, and a session open to a learner whose aural grade is another", () => {
    const inst = boot();
    inst.router.navigate("aural");
    const tab = document.querySelector('[data-curriculum-grade="0"]');
    expect(tab.textContent).toBe("Initial");
    expect(document.querySelector(".initial-card")).toBeNull();
    tab.click();
    buttonByText(/^Practise Initial Grade$/).click();
    expect(saved().settings.grade).toBe(0);
    expect(inst.store.gradeFor("aural")).toBe(3);
  });

  it("can be made the aural grade and put back, leaving the theory grade alone", () => {
    const inst = boot();
    inst.router.navigate("aural");
    document.querySelector('[data-curriculum-grade="0"]').click();
    buttonByText(/^Make this my aural grade$/).click();
    expect([inst.store.gradeFor("aural"), inst.store.gradeFor("written")]).toEqual([0, 3]);
    expect(text('[data-curriculum-grade="0"]')).toBe("InitialYour grade");
    inst.router.navigate("aural-test");
    expect(text('.mock-grades [aria-pressed="true"]')).toBe("Initial");
    inst.router.navigate("progress");
    expect(text(".level-card")).toMatch(/Aural practice\s*Initial Grade/);
    inst.router.navigate("aural");
    expect(document.getElementById("aural-grade-select").selectedOptions[0].textContent).toBe("Initial");
    chooseInHeader(3, "aural-grade-select");
    expect(inst.store.gradeFor("aural")).toBe(3);
  });

  it("carries on at Initial Grade after a break", () => {
    const inst = boot();
    inst.router.navigate("quiz", { curriculum: "aural", initial: true });
    const question = text(".quiz-prompt");
    inst.router.navigate("home");
    buttonByText(/^Resume$/).click();
    expect(text(".quiz-prompt")).toBe(question);
    expect(saved().settings.grade).toBe(0);
  });

  it("is not interrupted by a change of theory grade, as other sessions are", () => {
    const inst = boot({ auralGrade: 0 });
    const ask = vi.spyOn(window, "confirm").mockReturnValue(true);
    inst.router.navigate("quiz", { curriculum: "aural" });
    const view = document.querySelector("#main .view");
    chooseInHeader(5);
    expect(ask).not.toHaveBeenCalled();
    expect(document.querySelector("#main .view")).toBe(view);
    expect(inst.store.gradeFor("written")).toBe(5);
    inst.router.navigate("quiz", { curriculum: "written" });
    chooseInHeader(2);
    expect(ask).toHaveBeenCalled();
  });

  it("does not claim a session begun at another grade before the aural grade changed", () => {
    const inst = boot();
    const ask = vi.spyOn(window, "confirm").mockReturnValue(false);
    inst.router.navigate("quiz", { curriculum: "aural" });
    inst.router.navigate("home");
    inst.store.setSetting("auralGrade", 0);
    inst.router.refresh();
    buttonByText(/^Resume$/).click();
    expect(saved().settings.grade).toBe(3);
    chooseInHeader(5);
    expect(ask).not.toHaveBeenCalled();
    chooseInHeader(5, "aural-grade-select");
    expect(ask).toHaveBeenCalled();
    expect(inst.store.gradeFor("aural")).toBe(0);
  });

  it("names the grade of a missed question on Progress", () => {
    const objective = content.auralGrades[0].topics[0].objectives[0];
    const store = state.create({ storage: fakeStore({}), now: () => NOW, gradeOf: trends.gradeFinder(content) });
    store.recordAnswer(objective.id, { correct: false });
    store.recordMiss({ topicId: content.auralGrades[0].topics[0].id, objectiveId: objective.id, topicTitle: "Pulse", grade: 0 });
    const kept = storage.normalize(JSON.parse(store.exportJSON()));
    boot({}, { srs: kept.srs, misses: kept.misses, totalAnswered: 1 }).router.navigate("progress");
    expect(text(".misses-card .miss-row-head")).toBe("Initial Grade · Pulse");
  });
});
