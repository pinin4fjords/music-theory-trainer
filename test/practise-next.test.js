import { describe, it, expect } from "vitest";

const { practiseNext, content, session, topics, srs } = globalThis.MTT;

const NOW = 1700000000000;
const LATER = NOW + 86400000 * 5;
const card = (over) => ({ ...srs.defaultCard(), seen: 8, evidence: 8, correct: 8, earned: 8, streak: 8, box: 4, lastSeen: NOW, dueAt: LATER, avgMs: 2000, ...over });
const secure = card();
const due = card({ dueAt: NOW - 1 });
const weak = card({ correct: 1, earned: 1, streak: 0, box: 1, lapses: 5 });
const weakAndDue = { ...weak, box: 0, dueAt: NOW - 1 };

const units = session.scheduleUnits(topics.list(content, { quizable: true }));
const at = (grade, n = 0, domain = "Theory") =>
  units.filter((u) => u.grade === grade && (domain === "Aural") === (u.domain === "Aural"))[n].scheduledObjectiveId;
const list = (srsMap, grade = 4, limit) => practiseNext.list({ content, srsMap, grade, now: NOW, limit });
const everything = (value) => Object.fromEntries(units.map((u) => [u.scheduledObjectiveId, value]));

describe("practise next", () => {
  it("puts weak before due at one grade, and a skill that is both first", () => {
    const [a, b, c] = [at(4, 0), at(4, 1), at(4, 2)];
    expect(list({ [a]: due, [b]: weak, [c]: weakAndDue }).slice(0, 3).map((x) => x.id)).toEqual([c, b, a]);
  });

  it("puts what is due at the learner's grade before weak skills from grades far below", () => {
    const map = { [at(1)]: weakAndDue, [at(0, 0, "Aural")]: weakAndDue, [at(4)]: due };
    expect(list(map).map((x) => x.grade)).toEqual([4, 1, 0]);
  });

  it("puts a weak skill one grade down level with a due one, the learner's own grade first", () => {
    const map = { [at(3)]: weak, [at(4)]: due, [at(3, 1)]: weakAndDue };
    expect(list(map).map((x) => x.id)).toEqual([at(3, 1), at(4), at(3)]);
  });

  it("ranks theory and aural together, and says which each is", () => {
    const got = list({ [at(4)]: due, [at(4, 0, "Aural")]: weakAndDue });
    expect(got.slice(0, 2).map((x) => [x.subject, x.due, x.weak])).toEqual([["Aural", true, true], ["Theory", true, false]]);
  });

  it("lists at most five, each skill once", () => {
    for (let grade = 1; grade <= 8; grade++) {
      const ids = list(everything(weakAndDue), grade).map((x) => x.id);
      expect(ids).toHaveLength(practiseNext.LIMIT);
      expect(new Set(ids).size).toBe(ids.length);
    }
    const all = list(everything(weakAndDue), 4, Infinity).map((x) => x.id);
    expect(new Set(all).size).toBe(all.length);
  });

  it.each([1, 2, 3, 4, 5, 6, 7, 8])("starts a new Grade %i learner on new skills of that grade, both subjects", (grade) => {
    const got = list({}, grade);
    expect(got).toHaveLength(practiseNext.STARTERS);
    got.forEach((x) => expect([x.grade, x.due, x.weak]).toEqual([grade, false, false]));
    expect(new Set(got.map((x) => x.subject))).toEqual(new Set(["Theory", "Aural"]));
    expect(got[0].id).toBe(session.orderPool(session.gradeTopics(content, grade), {}, NOW)[0].scheduledObjectiveId);
  });

  it("only tops up with new skills when little else needs doing", () => {
    expect(list({ [at(4)]: due }).map((x) => x.due)).toEqual([true, false, false]);
    expect(list({ [at(4)]: due, [at(4, 1)]: due, [at(4, 2)]: due })).toHaveLength(3);
  });

  it("is empty when every skill is secure and none is due", () => {
    expect(list(everything(secure))).toEqual([]);
  });

  it("gives a unit that drills the listed skill", () => {
    list({ [at(4)]: due }).forEach((x) => {
      expect(x.unit.scheduledObjectiveId).toBe(x.id);
      expect(typeof x.unit.questions).toBe("function");
    });
  });
});
