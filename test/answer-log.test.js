// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, it, expect } from "vitest";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const { answerLog, state, storage, srs, trends, content } = globalThis.MTT;

const NOW = new Date(2026, 0, 10, 10).getTime();
const ID = "terminology.terms.g2";
const createOff = (now) => state.create({ storage: { getItem: () => null, setItem() {}, removeItem() {} }, now, gradeOf: trends.gradeFinder(content) });
const create = (now) => {
  const store = createOff(now);
  store.setLogAnswers(true);
  return store;
};
const rows = (store) => store.get().answerLog.map(answerLog.parse);

describe("answer log", () => {
  it("is kept only while the learner has it on", () => {
    const store = createOff(() => NOW);
    store.recordAnswer(ID, { correct: true });
    expect(store.get().answerLog).toEqual([]);
    store.setLogAnswers(true);
    store.recordAnswer(ID, { correct: true });
    expect(store.get().answerLog).toHaveLength(1);
    store.setLogAnswers(false);
    store.recordAnswer(ID, { correct: true });
    expect(store.get().answerLog).toEqual([]);
  });

  it("is dropped from saved progress that doesn't have it on", () => {
    const store = create(() => NOW);
    store.recordAnswer(ID, { correct: true });
    const { settings, ...saved } = JSON.parse(store.exportJSON());
    const { logAnswers, ...older } = settings;
    expect(logAnswers).toBe(true);
    [older, { ...older, logAnswers: false }, { ...older, logAnswers: "yes" }].forEach((kept) =>
      expect(storage.migrate({ ...saved, settings: kept }).answerLog).toEqual([]));
    expect(storage.migrate({ ...saved, settings }).answerLog).toHaveLength(1);
  });

  it("records how an answer went and how long the skill had waited", () => {
    let now = NOW;
    const store = create(() => now);
    store.chooseGrade(3);
    store.recordAnswer(ID, { correct: false, responseMs: 4200, choices: 4, items: ["term:dolce", "term:largo"], missedItems: ["term:dolce"], why: "missed", form: "meaning" });
    now += 3 * srs.DAY;
    store.recordAnswer(ID, { correct: true, quality: 0.85, assisted: true, untimed: true, confidence: 0.5 });
    const [first, second] = rows(store);
    expect(first).toEqual({ at: NOW / 1000, schedule: srs.SCHEDULE, skill: ID, score: 0, ms: 4200, choices: 4, flags: "", why: "missed", form: "meaning",
      grade: 3, box: null, since: null, late: null, items: "!term:dolce;term:largo" });
    expect(second).toMatchObject({ score: 85, ms: null, choices: null, flags: "aus", box: 0, since: 3, late: 3, items: "" });
  });

  it("marks answers from a level check", () => {
    const store = create(() => NOW);
    store.recordAnswer(ID, { correct: true, levelCheck: true });
    expect(rows(store)[0].why).toBe("check");
  });

  it("keeps the latest answers, within a size that can be saved and synced", () => {
    const log = Array.from({ length: answerLog.MAX }, (_, i) => `${i}|1|${ID}|100|`);
    const next = answerLog.add(log, { skill: "x", grade: 1, now: NOW, result: { correct: true } });
    expect(next).toHaveLength(answerLog.MAX);
    expect(answerLog.parse(next[0]).at).toBe(1);
    expect(answerLog.parse(next.at(-1)).skill).toBe("x");
  });

  it("text that looks like a separator can't shift the values", () => {
    const [row] = answerLog.add([], { skill: "a|b", grade: 1, now: NOW, result: { correct: true, form: "x|y\nz", items: ["term:p;q|r"] } });
    expect(answerLog.parse(row)).toMatchObject({ skill: "a b", form: "x y z", items: "term:p q r" });
  });

  it("survives a backup, and is cleared by a reset", () => {
    const store = create(() => NOW);
    store.recordAnswer(ID, { correct: true });
    expect(storage.importJSON(store.exportJSON()).state.answerLog).toEqual(store.get().answerLog);
    store.reset();
    expect(store.get().answerLog).toEqual([]);
  });

  it("drops what it can't read from a restored file", () => {
    const [good] = answerLog.add([], { skill: ID, grade: 1, now: NOW, result: { correct: true } });
    const normalize = (log) => storage.normalize({ settings: { logAnswers: true }, answerLog: log });
    const bad = [null, 5, {}, "", "<b>x</b>", "x|1|a|100|", `${good}${"y".repeat(2000)}`];
    expect(normalize([...bad, good]).answerLog).toEqual([good]);
    [undefined, "text", { length: 3 }].forEach((log) => expect(normalize(log).answerLog).toEqual([]));
  });

  it("the report counts only each day's first unaided answer to a skill met before", () => {
    let now = NOW;
    const store = create(() => now);
    [[0, true], [1, true], [1, false], [3, false]].forEach(([day, correct]) => {
      now = srs.startOfDay(NOW, day) + 36e6 + store.get().totalAnswered * 1000;
      store.recordAnswer(ID, { correct, why: "session" });
    });
    now = srs.startOfDay(NOW, 8);
    store.recordAnswer(ID, { correct: false, levelCheck: true });
    now = srs.startOfDay(NOW, 9);
    store.recordAnswer(ID, { correct: true, assisted: true });
    const dir = mkdtempSync(join(tmpdir(), "answer-log-"));
    try {
      const file = join(dir, "progress.json");
      writeFileSync(file, store.exportJSON());
      const run = (...args) => execFileSync(process.execPath, ["scripts/answer-log.mjs", file, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
      expect(run()).toContain("6 answers, 2 of them");
      expect(run()).toMatch(/session\s+50% right of 2/);
      expect(run("--csv").trim().split("\n")).toHaveLength(7);
    } finally {
      rmSync(dir, { recursive: true });
    }
  });
});
