// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
// @vitest-environment jsdom
// Mock papers for Grades 6 to 8 on screen: the longer writing and the scores.
import { afterEach, describe, expect, it, vi } from "vitest";
import audio from "../src/audio.js";
import { bootApp, button, handInMock, main, updateMockQuestions } from "./app-harness.js";
import { modelAnswer, startOf } from "./written-answers.js";

const { mock } = globalThis.MTT;
const RESUME_KEY = globalThis.MTT.quizResume.MOCK_KEY;
const GRADES = [6, 7, 8];
const sitting = () => JSON.parse(localStorage.getItem(RESUME_KEY));

let inst;
const boot = (grade, extra) => {
  inst = bootApp({ seed: `writing-${grade}`, state: { stateVersion: 4, srs: {}, settings: { grade, gradeChosen: true, sound: true }, ...extra } });
  inst.router.navigate("mock");
};
const paper = () => mock.paper(inst.ctx.content, sitting().grade, sitting().seed);
const nextUntil = (selector) => { for (let i = 0; i < 80 && !main().querySelector(selector); i++) main().querySelector(".mock-next").click(); };
const handIn = () => {
  button(/^Overview$/).click();
  handInMock();
};

// Starts a paper, and opens it again with `answer(q, i)` as the staff kept for each piece of writing.
function sitWith(grade, answer) {
  boot(grade);
  button(/^Start the paper$/).click();
  const p = paper();
  const responses = p.items.map((item, i) => {
    const staff = item.q.buildTask && answer(item.q, i);
    return staff ? mock.respondStaff(item, 1, staff) : null;
  });
  localStorage.setItem(RESUME_KEY, JSON.stringify({ ...sitting(), responses }));
  inst.router.navigate("home");
  inst.router.navigate("mock");
  button(/^Carry on$/).click();
  return p;
}
// A snapshot as an editor gives it, from one with only its notes.
const asSnapshot = (task, model) => (model.events ? { ...model, beams: [], signature: [], clef: task.clef, keySignature: task.keySignature, rhythmic: true } : model.lines
  ? { ...model, lines: model.lines.map((line, l) => ({ ...line, beams: [], signature: [], clef: task.score.lines[l].clef, keySignature: task.score.lines[l].keySignature, rhythmic: true })) } : model);

afterEach(() => { vi.restoreAllMocks(); localStorage.removeItem(RESUME_KEY); });

describe.each(GRADES)("DOM - a Grade %i mock paper", (grade) => {
  it("is set out as the exam's five questions, on paper", () => {
    boot(grade);
    const start = main().querySelector(".mock-start");
    expect(start.querySelector(".mock-rules").textContent).toMatch(/written by hand, and you can't bring paper of your own/);
    expect(start.querySelector(".mock-limits button").textContent).toBe("Exam time, 3 hours");
    expect(start.querySelector(".mock-paper-size summary").textContent).toBe(`Grade ${grade}: 5 questions, 100 marks`);
    button(/^5$/).click();
    expect(start.querySelector(".mock-rules").textContent).toMatch(/may use blank paper/);
  });

  it("shows each screen without marking, a sound button or a piano", () => {
    boot(grade);
    button(/^Start the paper$/).click();
    const { items } = paper();
    mock.screens({ items }).forEach((s) => {
      const { q } = items[s.item];
      expect(main().querySelector(q.buildTask ? ".build-panel" : ".mock-choice")).not.toBeNull();
      expect(main().querySelectorAll(".mock-part, .why-line, .self-review, .mock-remarks, .audio-btn, .build-piano, .choice.correct")).toHaveLength(0);
      main().querySelector(".mock-next").click();
    });
    expect(main().querySelector(".mock-overview")).not.toBeNull();
  });

  it("takes up written answers again, and reviews them drawn, heard and with points to judge", () => {
    const played = vi.spyOn(audio, "events").mockImplementation(() => {});
    const p = sitWith(grade, (q) => asSnapshot(q.buildTask, modelAnswer(q)));
    handIn();
    const rec = inst.store.get().mocks[0];
    const items = [...main().querySelectorAll(".mock-item")];
    expect(rec.earned).toBe(50);
    p.items.forEach((item, i) => {
      const box = items[i];
      if (item.q.extract) { expect(box.querySelector(".self-review"), item.objectiveId).not.toBeNull(); return; }
      if (!item.q.buildTask) return;
      expect(box.classList.contains("ok"), item.objectiveId).toBe(true);
      expect(box.textContent).toContain("as drawn below");
      expect(!!box.querySelector(".self-review")).toBe(!!item.q.buildTask.review);
      if (!item.q.buildTask.playAttempt) return;
      played.mockClear();
      [...box.querySelectorAll(".audio-btn")].at(-1).click();
      expect(played).toHaveBeenCalled();
    });
    // The stored paper reviews the same after a reload.
    boot(grade, inst.store.get());
    button(/^Review$/).click();
    expect([...main().querySelectorAll(".mock-item.ok")].length).toBe(p.items.filter((i) => i.q.buildTask).length);
    expect(main().textContent).not.toContain("only the answers are shown");
  });

  it("draws written answers when the paper's questions have changed", () => {
    const p = sitWith(grade, (q) => asSnapshot(q.buildTask, modelAnswer(q)));
    handIn();
    boot(grade, inst.store.get());
    updateMockQuestions();
    button(/^Review$/).click();
    expect(main().textContent).toContain("only the answers are shown");
    const items = [...main().querySelectorAll(".mock-item")];
    p.items.forEach((item, i) => { if (item.q.buildTask) expect(items[i].textContent, item.objectiveId).toContain("as drawn below"); });
  });

  it("calls an answer that earned part of its marks partly right", () => {
    const p = sitWith(grade, (q) => asSnapshot(q.buildTask, modelAnswer(q)));
    const at = p.items.findIndex((i) => i.q.buildTask);
    const saved = sitting();
    saved.responses[at].earned -= 1;
    localStorage.setItem(RESUME_KEY, JSON.stringify(saved));
    inst.router.navigate("home");
    inst.router.navigate("mock");
    button(/^Carry on$/).click();
    handIn();
    const box = main().querySelectorAll(".mock-item")[at];
    expect(box.querySelector(".mock-part").textContent).toContain("Partly right.");
    expect(box.querySelector(".mock-part").textContent).not.toMatch(/Wrong|Answer:/);
  });

  it("says what cost marks, and nothing of an answer never started", () => {
    const p = sitWith(grade, () => null);
    const first = p.items.findIndex((i) => i.q.buildTask);
    nextUntil(".build-panel");
    handIn();
    expect(main().querySelectorAll(".mock-remarks")).toHaveLength(0);
    expect(inst.store.get().mocks[0].earned).toBe(0);
    localStorage.removeItem(RESUME_KEY);
    sitWith(grade, (q, i) => (i === first ? asSnapshot(q.buildTask, startOf(q.buildTask)) : null));
    handIn();
    expect(main().querySelectorAll(".mock-item")[first].querySelector(".mock-remarks").textContent).toContain("What cost marks");
  });
});

it("DOM - says so when a paper's scores can't be loaded", () => {
  boot(7);
  vi.spyOn(mock, "paper").mockReturnValue(null);
  button(/^Start the paper$/).click();
  expect(main().querySelector(".mock-sitting")).toBeNull();
  expect(main().querySelector(".resume-box").textContent).toMatch(/Grade 7 paper can't be made.*scores could not be loaded/s);
});
