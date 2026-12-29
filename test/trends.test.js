// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, it, expect } from "vitest";

const { trends, state, storage, analytics, topics, content } = globalThis.MTT;

const at = (y, m, d, h = 12) => new Date(y, m - 1, d, h).getTime();
const NOW = at(2026, 3, 18); // a Wednesday
const WEEK = "2026-03-16";
const weeksAgo = (n) => trends.weekStart(NOW, -n) + 3600000;
const KEY = "written-3";
const tally = (answers, earned, secureBefore = 0, secure = secureBefore) => ({ answers, evidence: answers, earned, secureBefore, secure });
const weeksOf = (byAge) => Object.fromEntries(Object.entries(byAge)
  .map(([ago, t]) => [globalThis.MTT.srs.dayKey(trends.weekStart(NOW, -ago)), { [KEY]: t }]));

const gradeOf = trends.gradeFinder(content);
const allObjectives = topics.CURRICULA.flatMap(({ id }) => topics.list(content, { curriculum: id })
  .flatMap((t) => t.objectives.map((o) => ({ id: o.id, key: trends.gradeKey(id, t.grade) }))));
const create = (opts) => state.create({ storage: { getItem: () => null, setItem() {}, removeItem() {} }, now: () => NOW, gradeOf, ...opts });

/** The grade's skill counts, as Progress shows them. */
function countsOf(store, key) {
  const objectives = allObjectives.filter((o) => o.key === key);
  return analytics.skillCounts(store.srsMap(), objectives, NOW);
}

describe("weekly results - weeks", () => {
  it("start on Monday, in local time, whatever the clocks do", () => {
    expect(new Date(trends.weekStart(at(2026, 3, 16, 0)))).toEqual(new Date(2026, 2, 16));
    expect(new Date(trends.weekStart(at(2026, 3, 22, 23)))).toEqual(new Date(2026, 2, 16));
    for (let n = 0; n < 60; n++) {
      const start = new Date(trends.weekStart(NOW, -n));
      expect([start.getDay(), start.getHours()]).toEqual([1, 0]);
    }
  });
});

describe("weekly results - recording", () => {
  it("counts an answer to every practisable skill, in the skill's own grade", () => {
    const store = create();
    allObjectives.forEach(({ id }) => store.recordAnswer(id, { correct: true, now: NOW }));
    const expected = {};
    allObjectives.forEach(({ key }) => { expected[key] = (expected[key] || 0) + 1; });
    const recorded = Object.entries(store.get().weeklyResults[WEEK]).map(([key, t]) => [key, t.answers]);
    expect(Object.fromEntries(recorded)).toEqual(expected);
  });

  it("agrees with the overall accuracy, partial and uncertain answers included", () => {
    const store = create();
    const { id, key } = allObjectives[0];
    [{ correct: true }, { correct: false }, { correct: true, assisted: true }, { correct: true, quality: 0.7 }, { correct: true, confidence: 0.5 }]
      .forEach((result) => store.recordAnswer(id, { ...result, now: NOW }));
    const { evidence, earned } = store.get().weeklyResults[WEEK][key];
    expect(earned / evidence).toBeCloseTo(analytics.overall(store.srsMap()).accuracy, 6);
  });

  it("gives the number of skills secure at the end of each week, as it was then", () => {
    let now = weeksAgo(6);
    const store = create({ now: () => now });
    const key = "written-2";
    const skills = allObjectives.filter((o) => o.key === key).slice(0, 5);
    const then = [];
    // Skills become secure in turn, and the first slips in the middle.
    [[0, 1], [0, 1, 2], [], [3], [0], [0, 4], [4]].forEach((asked, i) => {
      now = weeksAgo(6 - i);
      asked.forEach((s) => {
        for (let n = 0; n < 4; n++) store.recordAnswer(skills[s].id, { correct: i !== 4, now });
      });
      then.push(countsOf(store, key).secure);
    });
    expect(new Set(then).size).toBeGreaterThan(2);
    const series = trends.series(store.get().weeklyResults, key, NOW);
    expect(series.slice(-7).map((week) => week.secure)).toEqual(then);
    expect(series[5].secureBefore).toBe(0);
    expect(series.slice(0, -7).every((week) => week.secure === null && week.accuracy === null)).toBe(true);
  });

  it("counts a level check's skills but not its accuracy, which leaves out some right answers", () => {
    const store = create();
    const { id, key } = allObjectives[0];
    for (let n = 0; n < 2; n++) store.recordAnswer(id, { correct: true, levelCheck: true });
    expect(store.get().weeklyResults[WEEK][key]).toEqual({ ...tally(0, 0, 0, 1) });
    expect(trends.series(store.get().weeklyResults, key, NOW).at(-1)).toMatchObject({ recorded: true, accuracy: null, secure: 1 });
  });

  it("recovers from a clock that ran far ahead", () => {
    let now = weeksAgo(1);
    const store = create({ now: () => now });
    const { id } = allObjectives[0];
    store.recordAnswer(id, { correct: true });
    for (let n = 30; n < 30 + trends.WEEKS; n++) { now = weeksAgo(-n); store.recordAnswer(id, { correct: true }); }
    now = NOW;
    store.recordAnswer(id, { correct: true });
    expect(Object.keys(store.get().weeklyResults)).toEqual([WEEK]);
  });

  it("keeps a bounded number of weeks", () => {
    let now = weeksAgo(20);
    const store = create({ now: () => now });
    for (let n = 20; n >= 0; n--) { now = weeksAgo(n); store.recordAnswer(allObjectives[0].id, { correct: true }); }
    expect(Object.keys(store.get().weeklyResults)).toHaveLength(trends.WEEKS);
    expect(store.get().weeklyResults[WEEK]).toBeTruthy();
  });

  it("follows the rest of the progress through a backup and a reset", () => {
    const store = create();
    store.recordAnswer(allObjectives[0].id, { correct: true });
    const saved = store.get().weeklyResults;
    const backup = storage.importJSON(store.exportJSON());
    store.reset();
    expect(store.get().weeklyResults).toEqual({});
    store.restore(backup.state);
    expect(store.get().weeklyResults).toEqual(saved);
  });

  it("drops anything unusable from a file", () => {
    const good = tally(2, 1);
    expect(trends.normalize({
      [WEEK]: { "written-3": good, "written-9": good, "<b>-1": good, "aural-0": { ...good, answers: "3" }, "aural-1": { ...good, earned: 9 }, "aural-2": { ...good, secure: "x" } },
      "<img>": { "written-3": good }, "2026-03-09": null, "2026-03-02": {},
    })).toEqual({ [WEEK]: { "written-3": good, "aural-1": { ...good, earned: 2 } } });
    [null, [], "x", 3].forEach((bad) => expect(trends.normalize(bad)).toEqual({}));
  });
});

describe("weekly results - series and comparison", () => {
  it("is null without answers in the window, and leaves gaps in weeks off", () => {
    expect(trends.series({}, KEY, NOW)).toBeNull();
    expect(trends.series(weeksOf({ 12: tally(5, 5) }), KEY, NOW)).toBeNull();
    const list = trends.series(weeksOf({ 2: tally(4, 1, 1, 2), 0: tally(2, 2, 2, 4) }), KEY, NOW);
    expect(list).toHaveLength(trends.WEEKS);
    expect(list.slice(-3).map((w) => [w.accuracy, w.secure])).toEqual([[0.25, 2], [null, 2], [1, 4]]);
  });

  const directionOf = (byAge) => trends.compare(trends.series(weeksOf(byAge), KEY, NOW)).direction;

  it("does not call one poor week a decline", () => {
    expect(directionOf({ 5: tally(40, 32), 3: tally(20, 17), 2: tally(20, 17), 1: tally(20, 17), 0: tally(10, 4) })).toBe("same");
  });

  it("tells a lasting change from too little to go on", () => {
    expect(directionOf({ 5: tally(40, 20), 1: tally(40, 34) })).toBe("up");
    expect(directionOf({ 5: tally(40, 34), 1: tally(40, 20) })).toBe("down");
    expect(directionOf({ 5: tally(40, 20), 1: tally(19, 19) })).toBeNull();
    expect(directionOf({ 1: tally(40, 34) })).toBeNull();
  });
});

describe("recordAnswer - skills from below the working grade", () => {
  const boxAfter = (settings, key) => {
    const store = create();
    if (settings.grade) store.chooseGrade(settings.grade);
    if (settings.auralGrade != null) store.setSetting("auralGrade", settings.auralGrade);
    const { id } = allObjectives.find((o) => o.key === key);
    store.recordAnswer(id, { correct: true, now: NOW });
    return store.cardFor(id).box;
  };

  it.each([
    ["theory below the learner's grade", { grade: 3 }, "written-2", 3],
    ["theory at the learner's grade", { grade: 3 }, "written-3", 1],
    ["theory above the learner's grade", { grade: 3 }, "written-4", 1],
    ["aural below the learner's grade", { grade: 3 }, "aural-2", 3],
    ["aural when working at Initial Grade", { grade: 3, auralGrade: 0 }, "aural-2", 1],
    ["aural below the theory grade but at the aural one", { grade: 5, auralGrade: 2 }, "aural-2", 1],
    ["theory above the theory grade but below the aural one", { grade: 1, auralGrade: 5 }, "written-2", 1],
  ])("%s", (_name, settings, key, box) => {
    expect(boxAfter(settings, key)).toBe(box);
  });

  it("no grade is below the learner's until they have chosen one", () => {
    expect(boxAfter({}, "written-1")).toBe(1);
  });

  it("the boxes skipped count towards the level only once a later review is right", () => {
    let now = NOW;
    const store = create({ now: () => now });
    store.chooseGrade(4);
    const ids = allObjectives.filter((o) => o.key === "written-1").map((o) => o.id);
    const answerAll = (times) => ids.forEach((id) => {
      for (let i = 0; i < times; i++) store.recordAnswer(id, { correct: true, now: now += 1000 });
    });
    const level = () => analytics.estimatedLevel(store.srsMap()).level;
    answerAll(4);
    expect(ids.every((id) => store.cardFor(id).box === 3)).toBe(true);
    expect(level()).toBe(0);
    now = globalThis.MTT.srs.startOfDay(now, 4);
    answerAll(1);
    expect(level()).toBe(1);
  });
});
