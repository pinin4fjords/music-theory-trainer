// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { bootApp, buttonByText } from "./app-harness.js";
import { allItems } from "./srs-fixtures.js";

const { analytics, autoGrade, content, quizResume, session, srs } = globalThis.MTT;

const NOW = new Date(2026, 5, 15, 18).getTime();

// Every Grade 3 theory skill met, `waiting` of them due for three weeks, and practice on most days.
function boot({ waiting = 60, sessionLength = 5 } = {}) {
  const skills = analytics.uniqueObjectives(session.gradeTopics(content, 3, "written"));
  const cards = skills.map(({ id }, i) => {
    const asked = i < waiting ? -28 : -1 - (i % 13);
    return [id, { ...srs.defaultCard(), box: 3, seen: 4, correct: 4, evidence: 4, earned: 4, streak: 4,
      items: allItems(id), lastSeen: srs.startOfDay(NOW, asked), dueAt: srs.startOfDay(NOW, i < waiting ? -21 : 3) }];
  });
  return bootApp({
    seed: "backlog",
    now: () => NOW,
    state: {
      stateVersion: 4, srs: Object.fromEntries(cards), gradeHistory: { 3: Array(autoGrade.WINDOW).fill(1) },
      settings: { grade: 3, gradeChosen: true, sound: false, sessionLength },
    },
  });
}

const note = () => document.querySelector(".backlog-note");
const choices = () => [...note().querySelectorAll("button")].map((b) => b.textContent);

describe("next-grade questions", () => {
  const stretchOf = (inst) => {
    inst.router.navigate("quiz", { curriculum: "written" });
    return quizResume.load(inst.ctx.resumeStore, NOW).stretch;
  };

  it("are fewest while there is a backlog, and as many as ever without one", () => {
    expect(stretchOf(boot({ sessionLength: 10 }))).toBe(autoGrade.STRETCH_MIN);
    expect(stretchOf(boot({ sessionLength: 10, waiting: 20 }))).toBeCloseTo(autoGrade.STRETCH_MAX);
  });
});

describe("the note on Home", () => {
  it("offers each longer session, and gives the one chosen two weeks", () => {
    const inst = boot();
    expect(note().textContent).toContain("More theory is due for review than sessions of 5");
    expect(choices()).toEqual(["Make it 10 questions", "Make it 20 questions", "Keep 5"]);
    buttonByText(/^Make it 10/).click();
    expect(inst.store.settings().sessionLength).toBe(10);
    expect(document.getElementById("start-heading").textContent).toMatch(/^10 questions/);
    expect(note()).toBeNull();
    expect(inst.store.settings().backlogNoteHidden).toBe(false);
    expect(inst.store.get().paceSince).toBe(NOW);
  });

  it("stays away once declined", () => {
    const inst = boot();
    buttonByText(/^Keep 5$/).click();
    expect(note()).toBeNull();
    expect(inst.store.settings()).toMatchObject({ sessionLength: 5, backlogNoteHidden: true });
    inst.router.navigate("home", undefined, { force: true });
    expect(note()).toBeNull();
  });

  it("suggests a second session when there is no longer one", () => {
    boot({ sessionLength: 20 });
    expect(note().textContent).toContain("A second session on some days");
    expect(choices()).toEqual(["OK"]);
  });

  it("goes, with the old length, when the length is changed in Settings", () => {
    boot();
    const select = /** @type {HTMLSelectElement} */ (document.getElementById("session-length-select"));
    select.value = "20";
    select.dispatchEvent(new window.Event("change"));
    expect(document.getElementById("start-heading").textContent).toMatch(/^20 questions/);
    expect(note()).toBeNull();
  });

  it("is not there without a backlog", () => {
    boot({ waiting: 10 });
    expect(note()).toBeNull();
  });
});
