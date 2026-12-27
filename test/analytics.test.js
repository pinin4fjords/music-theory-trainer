import { describe, it, expect } from "vitest";
import curriculum from "../src/core/curriculum-manifest.js";
import { masteredCard, masterUpTo as masterTopicsUpTo } from "./srs-fixtures.js";

const { analytics, session, content, srs } = globalThis.MTT;

const topics = session.quizableTopics(content);

function shakyCard() {
  let c = srs.defaultCard();
  for (let i = 0; i < 6; i++) c = srs.update(c, { correct: i % 2 === 0, now: i * 30 * srs.DAY });
  return c;
}

const masterUpTo = (upto) => masterTopicsUpTo(topics, upto);

describe("analytics - estimated level", () => {
  it("asks for theory answers with no data", () => {
    const est = analytics.estimatedLevel({}, topics);
    expect(est.level).toBeNull();
    expect(est.label).toBe("No theory answers yet");
  });

  it("estimates the highest fully-demonstrated grade", () => {
    const est = analytics.estimatedLevel(masterUpTo(3), topics);
    expect(est.level).toBe(3);
    expect(est.label).toBe("Solid through Grade 3");
  });

  it("notes the grade currently being worked on", () => {
    const map = masterUpTo(2);
    // Start (shakily) on grade 3 without mastering it.
    const topic = topics.find((candidate) => candidate.grade === 3);
    topic.objectives.forEach((objective) => { map[objective.id] = shakyCard(); });
    const est = analytics.estimatedLevel(map, topics);
    expect(est.level).toBe(2);
    expect(est.detail).toContain("You've started Grade 3.");
  });

  it("does not promote past a grade that isn't really mastered", () => {
    // Master grade 1, but only shakily touch grade 2.
    const map = masterUpTo(1);
    analytics.uniqueObjectives(topics).filter((objective) => objective.grade === 2)
      .forEach((objective) => { map[objective.id] = shakyCard(); });
    const est = analytics.estimatedLevel(map, topics);
    expect(est.level).toBe(1);
  });

  it("says how many of the counted objectives have no writing drill yet", () => {
    const real = globalThis.MTT.curriculum.MANIFEST;
    const counted = real.filter((e) => e.stage <= 3 && e.status === "implemented" && e.implementations.length);
    const marked = new Set(counted.slice(0, 2).map((e) => e.id));
    const manifest = real.map((e) => (marked.has(e.id) ? Object.assign({}, e, { status: "partial" }) : e));
    const est = analytics.estimatedLevel(masterUpTo(3), topics, manifest);
    expect(est.level).toBe(3);
    expect(est.detail).toContain("2 of the objectives counted have no writing drill yet.");
    expect(analytics.estimatedLevel(masterUpTo(3), topics).detail).not.toContain("no writing drill");
  });

  it("a little weak practice reads as no grade solid yet", () => {
    const map = {};
    const topic = topics.find((candidate) => candidate.grade === 1);
    topic.objectives.forEach((objective) => { map[objective.id] = shakyCard(); });
    const est = analytics.estimatedLevel(map, topics);
    expect(est.level).toBe(0);
    expect(est.label).toBe("No grade solid yet");
  });
});

describe("analytics - grade coverage threshold", () => {
  // Five synthetic topics in one grade so coverage fractions land on clean
  // percentages (60% vs 80%), independent of how many real topics a grade has.
  function fiveTopics(grade) {
    return ["a", "b", "c", "d", "e"].map((id) => ({ id: `t-${id}`, title: id, grade }));
  }
  const manifest = fiveTopics(1).map((t) => ({
    id: t.id, stage: 1, implementations: [{ objectiveId: t.id, taskForm: "recognise" }],
  }));

  it("does not certify a grade at 60% coverage even with perfect mastery on what was seen", () => {
    const grade1 = fiveTopics(1);
    const map = {};
    grade1.slice(0, 3).forEach((t) => { map[t.id] = masteredCard(); }); // 3/5 = 60%
    const est = analytics.estimatedLevel(map, grade1, manifest);
    expect(est.level).toBe(0);
  });

  it("certifies a grade at 80% coverage with strong mastery", () => {
    const grade1 = fiveTopics(1);
    const map = {};
    grade1.slice(0, 4).forEach((t) => { map[t.id] = masteredCard(); }); // 4/5 = 80%
    const est = analytics.estimatedLevel(map, grade1, manifest);
    expect(est.level).toBe(1);
  });

  it("lowers the level when most of a grade's skills slide, however good their record", () => {
    const grade1 = fiveTopics(1);
    const slide = (card) => [400, 430, 460].reduce((c, day) => srs.update(c, { correct: false, now: day * srs.DAY }), card);
    const long = Array.from({ length: 40 }).reduce((c, _, i) => srs.update(c, { correct: true, now: i * 10 * srs.DAY }), srs.defaultCard());
    const level = (card) => analytics.estimatedLevel(Object.fromEntries(grade1.map((t) => [t.id, card])), grade1, manifest).level;
    expect(level(long)).toBe(1);
    expect(level(slide(long))).toBe(0);
  });

  it("does not count an objective as covered after one observation", () => {
    const grade1 = fiveTopics(1);
    const map = {};
    grade1.forEach((t) => { map[t.id] = srs.update(srs.defaultCard(), { correct: true, now: 0 }); });
    const g1 = analytics.manifestGrades(map, grade1, manifest)[1];
    expect(g1.attempted).toBe(5);
    expect(g1.secure).toBe(0);
    expect(analytics.estimatedLevel(map, grade1, manifest).level).toBe(0);
  });
});

describe("analytics - level capped by curriculum coverage", () => {
  const grade1 = [{ id: "t-a", title: "a", grade: 1 }, { id: "t-b", title: "b", grade: 1 }];

  it("caps the badge at the highest grade the app can assess", () => {
    const est = analytics.estimatedLevel(masterUpTo(Infinity), topics);
    // Moves when curriculum coverage changes; update it alongside the manifest.
    expect(est.cap).toBe(8);
    expect(est.level).toBe(8);
    expect(est.label).toBe("Solid through Grade 8");
    expect(est.detail).toContain("the highest level this app can currently assess");
  });

  it("reports progress above the cap without a count or a level", () => {
    const essay = { id: "essay", stage: 7, status: "open", implementations: [] };
    const est = analytics.estimatedLevel(masterUpTo(Infinity), topics, [...curriculum.MANIFEST, essay]);
    expect(est).toMatchObject({ cap: 6, level: 6 });
    expect(est.detail).toContain("You've started Grades 7 and 8.");
    expect(est.detail).not.toMatch(/\d of \d/);
  });

  it("names every grade started above the level", () => {
    const { detail } = analytics.estimatedLevel(Object.fromEntries(
      analytics.uniqueObjectives(topics).map((o) => [o.id, { ...srs.defaultCard(), box: 1, seen: 1, evidence: 1 }]),
    ), topics);
    expect(detail).toContain("You've started Grades 1, 2, 3, 4, 5, 6, 7 and 8.");
  });

  it("stops below a grade with written work the app cannot mark, however many skills it has", () => {
    const implemented = ["t-a", "t-b", "t-c", "t-d"].map((id) => ({ id, stage: 1, status: "implemented", implementations: [{ objectiveId: id, taskForm: "recognise" }] }));
    const four = implemented.map(({ id }) => ({ id, title: id, grade: 1 }));
    const essay = { id: "essay", stage: 1, status: "open", implementations: [] };
    expect(analytics.estimatedLevel({}, four, implemented).cap).toBe(1);
    expect(analytics.estimatedLevel({}, four, [...implemented, essay]).cap).toBe(0);
  });

  it("counts objectives with no questions against a grade's coverage", () => {
    const manifest = [
      { id: "a", stage: 1, implementations: [{ objectiveId: "t-a", taskForm: "recognise" }] },
      { id: "b", stage: 1, implementations: [{ objectiveId: "t-b", taskForm: "recognise" }] },
      { id: "c", stage: 1, implementations: [] },
    ];
    const map = { "t-a": masteredCard(), "t-b": masteredCard() };
    const est = analytics.estimatedLevel(map, grade1, manifest);
    expect(est.cap).toBe(0);
    expect(est.level).toBe(0);
    expect(est.detail).toContain("You've started Grade 1.");
  });

  it("needs every family of a multi-family objective before it is secure", () => {
    const manifest = [{
      id: "a", stage: 1,
      implementations: [{ objectiveId: "t-a", taskForm: "recognise" }, { objectiveId: "t-b", taskForm: "construct" }],
    }];
    const g1 = analytics.manifestGrades({ "t-a": masteredCard() }, grade1, manifest)[1];
    expect(g1.attempted).toBe(1);
    expect(g1.secure).toBe(0);
  });
});

describe("analytics - curriculum topic progress", () => {
  const topic = {
    id: "broad-topic",
    title: "Broad topic",
    objectives: [
      { id: "broad.one", title: "First skill" },
      { id: "broad.two", title: "Second skill" },
    ],
  };

  it("does not treat one legacy topic card as mastery of every objective", () => {
    const progress = analytics.topicProgress({ [topic.id]: masteredCard() }, topic, 10);
    expect(progress.status).toBe("in-progress");
    expect(progress.secure).toBe(0);
  });

  it("only calls a broad topic secure when every objective is confirmed", () => {
    const progress = analytics.topicProgress({
      "broad.one": masteredCard(),
      "broad.two": masteredCard(),
    }, topic, 10);
    expect(progress.status).toBe("secure");
    expect(progress.label).toBe("2 of 2 skills secure");
  });

  it("names the specific weak objective instead of labelling the whole topic mastered", () => {
    const weak = Object.assign({}, shakyCard(), { dueAt: 1000 });
    const progress = analytics.topicProgress({
      "broad.one": masteredCard(),
      "broad.two": weak,
    }, topic, 10);
    expect(progress.status).toBe("needs-work");
    expect(progress.focus.title).toBe("Second skill");
  });

  it("surfaces due objective evidence before weakness", () => {
    const due = Object.assign({}, shakyCard(), { dueAt: 0 });
    const progress = analytics.topicProgress({ "broad.one": due }, topic, 10);
    expect(progress.status).toBe("due");
    expect(progress.due).toBe(1);
    expect(progress.focus.title).toBe("First skill");
  });

  it("counts a secure skill as secure when its review is due, and weak or barely started ones as learning", () => {
    const started = Object.assign(srs.defaultCard(), { box: 3, seen: 1, correct: 1, evidence: 1, earned: 1, dueAt: 1000 });
    const list = ["a", "b", "c", "d", "e"].map((id) => ({ id }));
    expect(analytics.skillCounts({
      a: masteredCard(),
      b: Object.assign({}, shakyCard(), { dueAt: 1000 }),
      c: started,
      d: Object.assign({}, masteredCard(), { dueAt: 0 }),
    }, list, 10)).toEqual({ secure: 2, learning: 2, unseen: 1, due: 1, total: 5 });
  });

  it("gives one objective the status its topic would get from it alone", () => {
    const [one, two] = topic.objectives;
    const status = (card) => analytics.objectiveStatus({ "broad.one": card }, one, 10);
    expect(status(undefined)).toEqual({ status: "new", label: "New" });
    expect(status(masteredCard())).toEqual({ status: "secure", label: "Secure" });
    expect(status(Object.assign({}, shakyCard(), { dueAt: 0 })).status).toBe("due");
    expect(status(Object.assign({}, shakyCard(), { dueAt: 1000 }))).toEqual({ status: "needs-work", label: "Needs work" });
    expect(analytics.objectiveStatus({ [topic.id]: masteredCard() }, two, 10).status).toBe("new");
  });
});

describe("analytics - confidence-weighted accuracy", () => {
  it("gives self-reported answers less weight in aggregate accuracy", () => {
    const measuredMiss = srs.update(srs.defaultCard(), { correct: false, now: 0 });
    const selfReportedSuccess = srs.update(srs.defaultCard(), {
      correct: true, confidence: 0.5, now: 1,
    });
    const map = { measured: measuredMiss, reported: selfReportedSuccess };

    expect(analytics.overall(map).accuracy).toBeCloseTo(1 / 3);
    expect(analytics.byGrade(map, [
      { id: "measured", title: "Measured", grade: 1 },
      { id: "reported", title: "Reported", grade: 1 },
    ])[1].accuracy).toBeCloseTo(1 / 3);
  });
});

describe("analytics - grade suggestion", () => {
  function failedCard() {
    let c = srs.defaultCard();
    for (let i = 0; i < 4; i++) c = srs.update(c, { correct: false, now: i * 30 * srs.DAY });
    return c;
  }
  function slidCard() {
    return Array.from({ length: 24 }).reduce((c, _, i) => srs.update(c, { correct: i < 20, now: i * 30 * srs.DAY }), srs.defaultCard());
  }
  // Every objective at `grade` with `card`, by default one answered wrong repeatedly, on top of `base`.
  function failingAt(grade, base = {}, card = failedCard()) {
    const map = Object.assign({}, base);
    analytics.uniqueObjectives(topics).forEach((objective) => {
      if (objective.grade === grade) map[objective.id] = card;
    });
    return map;
  }

  it("suggests nothing with no data", () => {
    expect(analytics.gradeSuggestion({}, topics, 4)).toBeNull();
  });

  it("suggests the next grade once the working grade is demonstrated", () => {
    const s = analytics.gradeSuggestion(masterUpTo(4), topics, 4);
    expect(s).toMatchObject({ direction: "up", from: 4, grade: 5 });
    expect(s.reason).toMatch(/solid through Grade 4/);
  });

  it("jumps to the grade after the estimate, not just one step", () => {
    expect(analytics.gradeSuggestion(masterUpTo(3), topics, 1)).toMatchObject({ direction: "up", grade: 4 });
  });

  it.each([1, 2, 3, 4, 5, 6, 7])("waits for half of Grade %i's terms, whatever else is solid", (grade) => {
    const map = masterUpTo(grade);
    // Grades share what they remember of terms.
    Object.keys(map).filter((id) => id.startsWith("terminology.terms.")).forEach((id) => { map[id] = { ...map[id], items: {} }; });
    expect(analytics.gradeSuggestion(masterUpTo(grade), topics, grade)).toMatchObject({ direction: "up", grade: grade + 1 });
    expect(analytics.gradeSuggestion(map, topics, grade)).toBeNull();
  });

  it("suggests nothing above the top grade", () => {
    const all = masterUpTo(Infinity);
    expect(analytics.gradeSuggestion(all, topics, 7)).toMatchObject({ direction: "up", grade: 8 });
    expect(analytics.gradeSuggestion(all, topics, 8)).toBeNull();
  });

  it("stays quiet while the working grade is still being learnt", () => {
    expect(analytics.gradeSuggestion(masterUpTo(3), topics, 4)).toBeNull();
  });

  it("suggests one grade down when the working grade is going badly and the one below is not secure", () => {
    const map = failingAt(5);
    const s = analytics.gradeSuggestion(map, topics, 5);
    expect(s).toMatchObject({ direction: "down", from: 5, grade: 4 });
    expect(s.reason).toMatch(/Grade 4 isn't secure/);
  });

  it("does not suggest stepping down when the grade below is secure", () => {
    expect(analytics.gradeSuggestion(failingAt(4, masterUpTo(3)), topics, 4)).toBeNull();
  });

  it("does not suggest stepping down for early misses since put right", () => {
    const map = failingAt(5, {}, [4, 5, 6].reduce((c, i) => srs.update(c, { correct: true, now: i * 30 * srs.DAY }), failedCard()));
    expect(analytics.overall(map).accuracy).toBeLessThan(analytics.STRUGGLE_ACCURACY);
    expect(analytics.gradeSuggestion(map, topics, 5)).toBeNull();
  });

  it("suggests stepping down after a run of misses, whatever the record before it", () => {
    const map = failingAt(5, {}, slidCard());
    expect(analytics.overall(map).accuracy).toBeGreaterThan(0.8);
    expect(analytics.gradeSuggestion(map, topics, 5)).toMatchObject({ direction: "down", grade: 4 });
  });

  it("does not suggest stepping down for one skill, however often it was asked", () => {
    const { id } = analytics.uniqueObjectives(topics).find((objective) => objective.grade === 5);
    expect(analytics.gradeSuggestion({ [id]: slidCard() }, topics, 5)).toBeNull();
  });

  it("does not suggest stepping down on thin evidence", () => {
    const map = {};
    const g5 = analytics.uniqueObjectives(topics).filter((objective) => objective.grade === 5);
    let c = srs.defaultCard();
    c = srs.update(c, { correct: false, now: 0 });
    map[g5[0].id] = c;
    expect(analytics.byGrade(map, topics)[5].evidence).toBeLessThan(analytics.STRUGGLE_MIN_EVIDENCE);
    expect(analytics.gradeSuggestion(map, topics, 5)).toBeNull();
  });

  it("leaves enrichment out of a grade's accuracy", () => {
    const map = Object.fromEntries(globalThis.MTT.curriculum.ENRICHMENT_FAMILIES.map((id) => [id, failedCard()]));
    expect(analytics.byGrade(map, topics)).toEqual({});
  });

  it("never suggests below Grade 1", () => {
    expect(analytics.gradeSuggestion(failingAt(1), topics, 1)).toBeNull();
  });
});
