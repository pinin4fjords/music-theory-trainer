import { describe, expect, it } from "vitest";

const { analytics, backlog, content, session, srs } = globalThis.MTT;

const NOW = new Date(2026, 5, 15, 18).getTime();
const day = (n) => srs.startOfDay(NOW, n) + 12 * 3600000;
const skillsAt = (grade, curriculum) => analytics.uniqueObjectives(session.gradeTopics(content, grade, curriculum));
const card = (lastSeen, dueAt) => ({ ...srs.defaultCard(), box: 1, seen: 3, correct: 3, evidence: 3, earned: 3, streak: 3, lastSeen, dueAt });

// `waiting` skills last asked `asked` days ago (taken in turn) and due since `due`, with the rest not due.
function cards(skills, waiting, { due = 0, asked = [1] } = {}) {
  return Object.fromEntries(skills.map(({ id }, i) => [id, i < waiting ? card(day(-30), srs.startOfDay(NOW, due)) : card(day(-asked[i % asked.length]), srs.startOfDay(NOW, 5))]));
}

const pools = [1, 2, 3, 4, 5, 6, 7, 8].flatMap((grade) => ["written", "aural"].map((curriculum) => ({ grade, curriculum })));

describe("backlog - now", () => {
  it.each(pools)("Grade $grade $curriculum: more than two sessions' worth due", ({ grade, curriculum }) => {
    const skills = skillsAt(grade, curriculum);
    const at = (due, length) => backlog.exists({ content, srsMap: cards(skills, due, { due: -1 }), grade, curriculum, length, now: NOW });
    expect(at(2, 1)).toBe(false);
    expect(at(3, 1)).toBe(true);
    expect(at(skills.length, skills.length)).toBe(false);
  });

  it("leaves out skills never asked", () => {
    expect(backlog.exists({ content, srsMap: {}, grade: 5, curriculum: "written", length: 5, now: NOW })).toBe(false);
  });
});

describe("backlog - lasting", () => {
  const steady = [1, 3, 5, 8, 10, 12];
  const lasting = (srsMap, { grade = 5, length = 5 } = {}) => backlog.isLasting({ content, srsMap, gradeFor: () => grade, length, now: NOW });

  it.each(["written", "aural"])("counts %s skills that have waited two weeks of practice", (curriculum) => {
    const skills = skillsAt(5, curriculum);
    expect(lasting(cards(skills, 11, { due: -14, asked: steady }))).toBe(true);
    expect(lasting(cards(skills, 10, { due: -14, asked: steady }))).toBe(false);
    expect(lasting(cards(skills, 11, { due: -14, asked: steady }), { length: 10 })).toBe(false);
  });

  it("is not raised by reviews that came due lately, however many", () => {
    expect(lasting(cards(skillsAt(5, "written"), 60, { due: -10, asked: steady }))).toBe(false);
  });

  it.each([["just back from a break", [1, 2, 3, 4]], ["away for the last week", [8, 9, 10]], ["practising once a week", [1, 8]]])("is not raised for a learner %s", (_, asked) => {
    expect(lasting(cards(skillsAt(5, "written"), 60, { due: -20, asked }))).toBe(false);
  });
});
