import { describe, expect, it } from "vitest";
import { cardStates } from "./srs-fixtures.js";

const { analytics, autoGrade, content, curriculum, rng, session, srs, topics: topicsApi } = globalThis.MTT;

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

  it("asks a skill from each strand in a grade's first two sessions", () => {
    for (const grade of [1, 2, 3, 4, 5]) {
      const strands = new Set(skillsAt(grade).map((o) => o.strand));
      const order = session.orderPool(topics.filter((t) => t.grade === grade), {}, START);
      expect(new Set(order.slice(0, 2 * session.SESSION_LEN).map((u) => u.scheduledObjective.strand)).size).toBe(strands.size);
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

  it.each([
    ["intervals.tone-semitone", "keys.scale.construct.major.g1"],
    ["rhythm.time-signature.simple.g1", "rhythm.bar-completion.construct.g1"],
    ["keys.signature.minor.g2", "keys.scale.construct.harmonic-minor.g2"],
    ["rhythm.tuplet.triplet", "rhythm.tuplet.construct.triplet"],
    ["rhythm.metre.simple-compound.g4", "rhythm.barlines.g4"],
    ["notation.clefs.four", "notation.rewrite.clef.g5"],
  ])("asks %s before %s", (earlier, later) => {
    expect(needs(later)).toContain(earlier);
  });

  const stretched = (grade, met) => session.build({
    content, settings: { grade }, rng: rng.create("groundwork"), now: START, length: 20, stretch: 0.4,
    srsMap: Object.fromEntries(met.map((id) => [id, { ...srs.defaultCard(), seen: 3, evidence: 3, correct: 3 }])),
  }).filter((x) => x.stretch).map((x) => x.q.meta.objectiveId);

  it("stretches first to skills whose groundwork at the working grade has been met", () => {
    const working = session.scheduleUnits(topics.filter((t) => t.grade === 3)).map(session.cardKey);
    const met = working.filter((_, i) => i % 2);
    stretched(3, met).forEach((id) => expect(needs(id).filter((n) => working.includes(n) && !met.includes(n)), id).toEqual([]));
  });

  it.each([1, 2, 3, 4, 5, 6, 7])("gives a Grade %i learner their full share of stretch questions, whatever they have met", (grade) => {
    expect(stretched(grade, [])).toHaveLength(8);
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

describe("rotation - weak skills", () => {
  const cases = topicsApi.CURRICULA.flatMap(({ id: curriculum }) => [1, 2, 3, 4, 5, 6, 7, 8].map((grade) => ({ curriculum, grade })));
  const LENGTH = 20;

  it.each(cases)("Grade $grade $curriculum: weak skills that are due get a second question before secure ones fill the session", ({ curriculum, grade }) => {
    const { due, secure, weakAndDue } = cardStates(START);
    const units = session.orderPool(session.gradeTopics(content, grade, curriculum), {}, START);
    const own = units.filter((u) => u.grade === grade).map(session.cardKey);
    const weak = own.slice(0, 3);
    const srsMap = Object.fromEntries(units.map((u) => {
      const id = session.cardKey(u);
      return [id, weak.includes(id) ? weakAndDue : own.includes(id) ? secure : due];
    }));
    const asked = session.build({ content, settings: { grade }, srsMap, rng: rng.create("weak"), now: START, length: LENGTH, curriculum })
      .map((x) => x.q.meta.objectiveId);
    expect(asked).toHaveLength(LENGTH);
    weak.forEach((id) => {
      expect(asked.filter((x) => x === id).length, id).toBeGreaterThanOrEqual(2);
      expect(asked.lastIndexOf(id) - asked.indexOf(id), `${id} twice running`).toBeGreaterThan(1);
    });
  });

  it("asks every due skill of the grade once before asking a weak one twice", () => {
    const { due, weakAndDue } = cardStates(START);
    const units = session.scheduleUnits(session.gradeTopics(content, 3));
    const srsMap = Object.fromEntries(units.map((u, i) => [session.cardKey(u), i % 2 ? due : weakAndDue]));
    const asked = session.build({ content, settings: { grade: 3 }, srsMap, rng: rng.create("full"), now: START, length: LENGTH })
      .map((x) => x.q.meta.objectiveId);
    expect(new Set(asked).size).toBe(LENGTH);
  });
});
