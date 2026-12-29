// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, it, expect } from "vitest";
import { cardStates } from "./srs-fixtures.js";

const { practiseNext, analytics, content, session, topics, srs } = globalThis.MTT;

const NOW = 1700000000000;
const DAY = srs.DAY;
const { secure, due, weak, weakAndDue } = cardStates(NOW);
const GRADES = [1, 2, 3, 4, 5, 6, 7, 8];

const unitsOf = (curriculum) => session.scheduleUnits(topics.list(content, { curriculum }));
const units = [...unitsOf("written"), ...unitsOf("aural")];
const at = (grade, n = 0, domain = "Theory") =>
  unitsOf(domain === "Aural" ? "aural" : "written").filter((u) => u.grade === grade)[n].scheduledObjectiveId;
const list = (srsMap, grade = 4) => practiseNext.list({ content, srsMap, grade, now: NOW });
const cards = (value, keep = () => true) =>
  Object.fromEntries(units.filter(keep).map((u) => [u.scheduledObjectiveId, value]));

describe("practise next", () => {
  it("at one grade puts due before weak, and a skill that is both first", () => {
    const [a, b, c] = [at(4, 0), at(4, 1), at(4, 2)];
    expect(list({ [a]: weak, [b]: due, [c]: weakAndDue }).map((x) => x.id)).toEqual([c, b, a]);
  });

  it("puts what is due at the learner's grade before weak skills from grades far below", () => {
    const map = { [at(1)]: weakAndDue, [at(0, 0, "Aural")]: weakAndDue, [at(4)]: due };
    expect(list(map).filter((x) => x.attempted).map((x) => x.grade)).toEqual([4, 1, 0]);
  });

  it("does not let skills drilled well today hide what is due", () => {
    let drilled = srs.defaultCard();
    for (const [correct, now] of [[false, NOW - 3 * DAY], [false, NOW - 3 * DAY], ...Array(10).fill([true, NOW])]) {
      drilled = srs.update(drilled, { correct, now });
    }
    const map = Object.fromEntries([0, 1, 2, 3, 4].map((n) => [at(4, n), drilled]));
    const waiting = [at(4, 5), at(4, 6)];
    waiting.forEach((id) => { map[id] = due; });
    expect(list(map).slice(0, 2).map((x) => x.id)).toEqual(waiting);
  });

  it("ranks theory and aural together, and says which each is", () => {
    const got = list({ [at(4)]: due, [at(4, 0, "Aural")]: weakAndDue });
    expect(got.slice(0, 2).map((x) => [x.subject, x.due, x.weak])).toEqual([["Aural", true, true], ["Theory", true, false]]);
  });

  it.each(GRADES)("with everything due at Grade %i, lists five different skills of that grade", (grade) => {
    const got = list(cards(weakAndDue), grade);
    expect(new Set(got.map((x) => x.id)).size).toBe(practiseNext.LIMIT);
    got.forEach((x) => expect(x.grade).toBe(grade));
  });

  it.each([[1, 5], [4, 8], [8, 1], [2, 3]])("keeps places for the new grade after a move from %i to %i", (from, to) => {
    const got = list(cards(due, (u) => u.grade === from), to);
    expect(got.filter((x) => x.grade === to).length).toBeGreaterThanOrEqual(practiseNext.OWN_PLACES);
    got.forEach((x) => expect(x.grade).toBeLessThanOrEqual(to + 1));
    expect(got).toHaveLength(from < to ? practiseNext.LIMIT : practiseNext.OWN_PLACES);
  });

  it("gives every place to other grades' reviews once the learner's own grade is secure", () => {
    const map = { ...cards(due, (u) => u.grade === 3), ...cards(secure, (u) => u.grade === 4) };
    expect(list(map).map((x) => x.grade)).toEqual([3, 3, 3, 3, 3]);
  });

  it.each(GRADES)("starts a new Grade %i learner on new skills of that grade, both subjects", (grade) => {
    const got = list({}, grade);
    expect(got).toHaveLength(practiseNext.OWN_PLACES);
    got.forEach((x) => expect([x.grade, x.attempted]).toEqual([grade, false]));
    expect(new Set(got.map((x) => x.subject))).toEqual(new Set(["Theory", "Aural"]));
    expect(got[0].id).toBe(session.orderPool(session.gradeTopics(content, grade), {}, NOW)[0].scheduledObjectiveId);
  });

  it("ranks aural skills by the aural grade when it is Initial Grade", () => {
    const from = (srsMap) => practiseNext.list({ content, srsMap, grade: 4, auralGrade: 0, now: NOW });
    expect(new Set(from({}).map((x) => `${x.subject} ${x.grade}`))).toEqual(new Set(["Theory 4", "Aural 0"]));
    const got = from({ [at(4)]: due, [at(0, 0, "Aural")]: weakAndDue, [at(4, 0, "Aural")]: weakAndDue });
    expect(got[0].id).toBe(at(0, 0, "Aural"));
    expect(got.map((x) => x.id)).not.toContain(at(4, 0, "Aural"));
  });

  it("is empty when every skill is secure and none is due", () => {
    expect(list(cards(secure))).toEqual([]);
  });

  it("gives a unit that drills the listed skill", () => {
    list({ [at(4)]: due }).forEach((x) => {
      expect(x.unit.scheduledObjectiveId).toBe(x.id);
      expect(typeof x.unit.questions).toBe("function");
    });
  });
});

describe("what counts as needing work", () => {
  const objective = { id: "a", title: "A" };
  const label = (card) => analytics.objectiveStatus({ a: card }, objective, NOW).label;

  it("needs a miss: one right answer to a new skill is not a weakness", () => {
    expect(label(srs.update(srs.defaultCard(), { correct: true, choices: 2, now: NOW }))).toBe("Due");
    expect(label(srs.update(srs.defaultCard(), { correct: false, now: NOW }))).toBe("Due, needs work");
  });

  const isWeak = (card) => analytics.objectiveProgress({ a: card }, objective, null, NOW).weak;

  // Answers on each later day the skill is due, from `start`, until its label changes.
  function untilItChanges(start, correct) {
    let card = start, answers = 0;
    const was = isWeak(card);
    while (answers < 50 && isWeak(card) === was) {
      card = srs.update(card, { correct, now: Math.max(card.dueAt, srs.startOfDay(card.lastSeen, 1)) });
      answers++;
    }
    return { was, answers };
  }
  const after = (n, correct) => Array.from({ length: n }).reduce((card, _, i) =>
    srs.update(card, { correct, now: Math.max(card.dueAt, srs.startOfDay(NOW, i)) }), srs.defaultCard());

  it.each([5, 10, 20, 100])("ends after four right answers, however many misses came first (%i)", (misses) => {
    expect(untilItChanges(after(misses, false), true)).toEqual({ was: true, answers: 4 });
  });

  it.each([5, 10, 40, 100])("takes two misses, not one, however many right answers came first (%i)", (right) => {
    expect(untilItChanges(after(right, true), false)).toEqual({ was: false, answers: 2 });
  });

  it.each([3, 4, 5])("doesn't count one slip on a skill always answered right, from box %i up", (box) => {
    const known = { ...srs.defaultCard(), box, seen: 40, correct: 40, streak: 40, evidence: 40, earned: 40, lastSeen: NOW - srs.DAY, dueAt: NOW };
    expect(isWeak(srs.update(known, { correct: false, now: NOW }))).toBe(false);
  });

  it("goes by accuracy for evidence carried over from an old save, which has no answer count", () => {
    const carried = (earned) => ({ ...srs.defaultCard(), box: 3, evidence: 2, earned, dueAt: NOW - 1 });
    expect(label(carried(2))).toBe("Due");
    expect(label(carried(0.5))).toBe("Due, needs work");
  });
});
