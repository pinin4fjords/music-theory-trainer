import { describe, expect, it } from "vitest";

const { analytics, autoGrade, content, curriculum, rng, session, srs } = globalThis.MTT;

const START = new Date(2026, 0, 5, 19, 0).getTime();
const topics = session.quizableTopics(content);
const top = autoGrade.topGrade(topics);
const skillsAt = (grade) => analytics.uniqueObjectives(topics.filter((t) => t.grade === grade));

// One theory session a day from an empty record, each answer right with
// probability `accuracy`. `asked` lists the days each skill came up, and
// `moves` the grades left with the skills then met.
function practise({ grade, days, length, accuracy, autoMove = false }) {
  const answers = rng.create(`answers-${grade}-${length}`);
  const srsMap = {}, asked = {}, moves = [];
  let history = {};
  for (let day = 1; day <= days; day++) {
    const now = START + day * srs.DAY;
    const stretch = autoMove ? autoGrade.stretchShare(history, grade, top, autoGrade.coverage(srsMap, topics, grade)) : 0;
    session.build({ content, settings: { grade }, srsMap: { ...srsMap }, rng: rng.create(`day-${day}`), now, length, stretch })
      .forEach(({ q, topic }, i) => {
        const id = q.meta.objectiveId;
        const correct = answers.next() < accuracy;
        (asked[id] = asked[id] || []).push(day);
        srsMap[id] = srs.update(srsMap[id], { correct, responseMs: 4000, now: now + i * 60000 });
        if (!curriculum.isEnrichment(id)) history = autoGrade.record(history, topic.grade, correct);
      });
    const skills = autoGrade.coverage(srsMap, topics, grade);
    const change = autoMove && autoGrade.decide(history, grade, top, skills);
    if (change) {
      moves.push({ ...change, skills });
      grade = change.to;
    }
  }
  return { asked, moves };
}

describe("rotation - every kind of question comes round", () => {
  const cases = [1, 2, 3, 4, 5].flatMap((grade) => [5, 10, 20].map((length) => ({ grade, length })));

  it.each(cases)("Grade $grade, $length questions a day: all strands early, all skills in a month", ({ grade, length }) => {
    const { asked } = practise({ grade, days: 30, length, accuracy: 0.75 });
    const skills = skillsAt(grade);
    const firstDay = (list) => Math.min(...list.map(({ id }) => (asked[id] ? asked[id][0] : Infinity)));

    new Set(skills.map((o) => o.strand)).forEach((strand) => {
      expect(firstDay(skills.filter((o) => o.strand === strand)), strand).toBeLessThanOrEqual(Math.ceil(30 / length));
    });
    skills.forEach(({ id }) => expect((asked[id] || []).length, id).toBeGreaterThanOrEqual(length > 5 ? 2 : 1));
  });

  it.each([1, 2, 4, 5])("Grade %i signs come up within the first four ten-question sessions", (grade) => {
    const { asked } = practise({ grade, days: 4, length: 10, accuracy: 0.75 });
    expect(asked[`terminology.signs.g${grade}`]).toBeDefined();
  });

  it("asks a skill from each strand among a grade's first dozen", () => {
    for (const grade of [1, 2, 3, 4, 5]) {
      const strands = new Set(skillsAt(grade).map((o) => o.strand));
      const order = session.orderPool(topics.filter((t) => t.grade === grade), {}, START);
      expect(new Set(order.slice(0, 12).map((u) => u.scheduledObjective.strand)).size).toBe(strands.size);
    }
  });
});

describe("rotation - what a skill builds on", () => {
  const needs = curriculum.prerequisitesOf;

  it.each([1, 2, 3, 4, 5, 6, 7, 8])("Grade %i orders every new skill after those it builds on", (grade) => {
    const order = session.orderPool(topics.filter((t) => t.grade === grade), {}, START).map(session.cardKey);
    order.forEach((id, i) => expect(order.slice(i + 1).filter((later) => needs(id).includes(later)), id).toEqual([]));
  });

  it.each([5, 10, 20])("never asks a new Grade 1 skill first, over sessions of %i", (length) => {
    const { asked } = practise({ grade: 1, days: 30, length, accuracy: 0.5 });
    const order = Object.keys(asked);
    order.forEach((id, i) => needs(id).forEach((earlier) => {
      expect(order.slice(0, i), `${id} needs ${earlier}`).toContain(earlier);
    }));
  });

  it("teaches the steps of a scale before asking for one", () => {
    expect(needs("keys.scale.construct.major.g1")).toContain("intervals.tone-semitone");
  });
});

describe("rotation - moving up", () => {
  it.each([5, 10, 20])("a strong learner on %i questions a day meets every skill before leaving a grade", (length) => {
    const { moves } = practise({ grade: 1, days: 120, length, accuracy: 0.95, autoMove: true });
    const up = moves.filter((m) => m.direction === "up");
    expect(up.length).toBeGreaterThan(2);
    up.forEach((m) => expect(m.skills.met, `leaving Grade ${m.from}`).toBe(m.skills.total));
  });
});
