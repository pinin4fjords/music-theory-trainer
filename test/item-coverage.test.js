// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from "vitest";

const { content, itemMemory, practiceItems, rng, session, srs, topics } = globalThis.MTT;

const START = new Date(2026, 0, 5, 19).getTime();

// A session a day from an empty record, each answer right four times in five.
function practise({ grade, weeks, length }) {
  const answers = rng.create(`items-${grade}-${length}`);
  const srsMap = {}, waiting = {}, waits = [], shares = [], counts = {};
  for (let day = 0; day < weeks * 7; day++) {
    const now = START + day * srs.DAY;
    const picks = session.build({ content, settings: { grade }, srsMap: { ...srsMap }, rng: rng.create(`day-${day}`), now, length });
    const today = {};
    picks.forEach(({ q }, i) => {
      const id = q.meta.objectiveId;
      const correct = answers.next() < 0.8;
      const items = practiceItems.of(q);
      today[id] = (today[id] || 0) + 1;
      counts[id] = (counts[id] || 0) + 1;
      if (id.startsWith("terminology.terms.")) { // a term can come back in a lower grade's skill
        items.forEach((label) => {
          if (label in waiting) waits.push(day - waiting[label]);
          delete waiting[label];
          if (!correct) waiting[label] = day;
        });
      }
      srsMap[id] = srs.update(srsMap[id], { correct, items, responseMs: 4000, now: now + i * 60000 });
    });
    shares.push(Math.max(...Object.values(today)) / length);
  }
  Object.values(waiting).forEach((day) => waits.push(weeks * 7 - 1 - day));
  return { srsMap, waits: waits.sort((a, b) => a - b), mostShare: Math.max(...shares), counts };
}

// Each case's learner, practised once for all the tests that look at it.
const learners = new Map();
function learnerFor(c) {
  if (!learners.has(c)) learners.set(c, practise(c));
  return learners.get(c);
}

/** The wait that `share` of the sorted `waits` are within. */
const within = (waits, share) => waits[Math.floor(waits.length * share)];

const idsAt = (grade) => session.scheduleUnits(session.gradeTopics(content, grade)).filter((t) => t.grade === grade).map(session.cardKey);

describe("item coverage - a learner practising daily", () => {
  const cases = [
    [1, 10, 12], [2, 10, 13], [3, 10, 17], [4, 10, 22], [5, 10, 28],
    [1, 20, 8], [2, 20, 8], [3, 20, 12], [4, 20, 14], [5, 20, 17],
  ].map(([grade, length, weeks]) => ({ grade, length, weeks }));

  it.each(cases)("Grade $grade, $length a day: meets the grade's items in $weeks weeks, and misses come back", (c) => {
    const { grade, weeks } = c;
    const { srsMap, waits, mostShare, counts } = learnerFor(c);
    const ids = idsAt(grade);
    const progress = ids.map((id) => itemMemory.progress(srsMap, id));
    const total = progress.reduce((n, p) => n + p.total, 0);
    const met = progress.reduce((n, p) => n + p.met, 0);
    expect(met / total).toBeGreaterThanOrEqual(0.95);
    // One learner misses only about 50 terms, so chance moves these by several days.
    expect(within(waits, 0.5)).toBeLessThanOrEqual(10);
    expect(within(waits, 0.9)).toBeLessThanOrEqual(21);
    expect(mostShare).toBeLessThanOrEqual(0.4);
    // Secure skills are reviewed ever less often, but the long lists crowd none of them out.
    ids.forEach((id) => expect(counts[id] || 0, id).toBeGreaterThanOrEqual(weeks / 3));
  });

  it("brings most missed terms back within a week, over all the learners", () => {
    const waits = cases.flatMap((c) => learnerFor(c).waits).sort((a, b) => a - b);
    expect(within(waits, 0.5)).toBeLessThanOrEqual(7);
    expect(within(waits, 0.9)).toBeLessThanOrEqual(14);
  });

  it("rebuilds a session and a drill the same from the same record", () => {
    const { srsMap } = practise({ grade: 3, weeks: 2, length: 10 });
    const signature = (picks) => picks.map(({ q }) => session.qSig(q));
    const build = () => signature(session.build({ content, settings: { grade: 3 }, srsMap: structuredClone(srsMap), rng: rng.create("r"), now: START + 14 * srs.DAY }));
    const unit = session.scheduleUnits(session.gradeTopics(content, 3)).filter((t) => session.cardKey(t) === "terminology.terms.g3");
    const drill = () => signature(session.buildSingle(unit, rng.create("r"), 10, structuredClone(srsMap)));
    expect(build()).toEqual(build());
    expect(drill()).toEqual(drill());
  });

  // Terms are the longest lists, and a whole topic is drilled by its skills.
  it.each([["a skill", session.scheduleUnits], ["a topic", (topics) => topics]])("brings missed items back in a drill on %s", (_, unitsOf) => {
    const id = "terminology.terms.g3";
    const topic = session.gradeTopics(content, 3).filter((t) => t.objectives.some((o) => o.id === id));
    const labels = practiceItems.listFor(id);
    const missed = labels.slice(0, 5);
    const srsMap = { [id]: { ...srs.defaultCard(), items: itemMemory.note(itemMemory.note({}, labels, [], START), missed, missed, START) } };
    const back = [1, 2, 3, 4, 5, 6].map((seed) => {
      const asked = session.buildSingle(unitsOf(topic), rng.create(`drill-${seed}`), 10, srsMap).flatMap(({ q }) => practiceItems.of(q));
      return missed.filter((label) => asked.includes(label)).length;
    });
    expect(back.reduce((n, x) => n + x) / back.length).toBeGreaterThanOrEqual(4);
  });

  it.each([1, 2, 4, 5])("never repeats an item in a short drill on Grade %i signs, where one form has a single question", (grade) => {
    const unit = session.scheduleUnits(session.gradeTopics(content, grade)).filter((u) => session.cardKey(u) === `terminology.signs.g${grade}`);
    for (let seed = 0; seed < 60; seed++) {
      const keys = session.buildSingle(unit, rng.create(`signs-${seed}`), 5, {}).map(({ q }) => practiceItems.of(q).join());
      expect(new Set(keys).size, `seed ${seed}`).toBe(keys.length);
    }
  });

  it.each([1, 2, 3, 4, 5, 6, 7, 8])("never asks twice about one term in a drill or a session at Grade %i", (grade) => {
    const id = `terminology.terms.g${grade}`;
    const units = session.scheduleUnits(session.gradeTopics(content, grade));
    const srsMap = Object.fromEntries(units.map((unit) => [session.cardKey(unit), { ...srs.defaultCard(), seen: 1, correct: 1, streak: 1, evidence: 1, earned: 1, lastSeen: START, dueAt: START }]));
    const settings = { grade };
    [1, 2, 3].forEach((seed) => [
      session.buildSingle(units.filter((unit) => session.cardKey(unit) === id), rng.create(`d-${seed}`), 10, srsMap),
      session.build({ content, settings, srsMap, rng: rng.create(`s-${seed}`), now: START + srs.DAY, length: 20 }),
    ].forEach((picks) => {
      const asked = picks.filter(({ q }) => q.meta.objectiveId.startsWith("terminology.terms.")).flatMap(({ q }) => practiceItems.of(q));
      expect(asked.length).toBeGreaterThan(1);
      expect(new Set(asked).size).toBe(asked.length);
    }));
  });

  // A learner who picks whatever they last got wrong should do no better than by chance.
  it.each(["harmony.triad-respelling", "intervals.quality.g5", "harmony.figured-bass.positions", "harmony.tune-devices.g6"])("does not give away the next answer after a miss in %s", (id) => {
    const topic = topics.list(content).find((t) => t.objectives.some((o) => o.id === id));
    const unit = session.unitFor(content, { topicId: topic.id, objectiveId: id });
    let offered = 0, right = 0;
    for (let i = 0; i < 150; i++) {
      const first = topic.questions.forObjective(id, rng.create(`miss-${i}`));
      const srsMap = { [id]: srs.update(undefined, { correct: false, items: practiceItems.of(first), now: START }) };
      const [{ q }] = session.buildSingle([unit], rng.create(`next-${i}`), 1, srsMap);
      if (!q.choices || !q.choices.includes(first.answer)) continue;
      offered++;
      if (q.answer === first.answer) right++;
    }
    expect(offered).toBeGreaterThan(20);
    expect(right / offered).toBeLessThan(0.45);
  });

  it("keeps a skill's forms of question in their usual mix", () => {
    const id = "keys.signature.major.g3";
    const isMelody = (q) => /melody/.test(q.prompt);
    const unit = session.scheduleUnits(session.gradeTopics(content, 3)).find((t) => session.cardKey(t) === id);
    const items = itemMemory.note({}, practiceItems.listFor(id).filter((label) => /major/.test(label)), [], START);
    let usual = 0, chosen = 0;
    for (let i = 0; i < 150; i++) {
      if (isMelody(unit.questions.forObjective(id, rng.create(`form-${i}`)))) usual++;
      if (isMelody(session.buildSingle([unit], rng.create(`form-${i}`), 1, { [id]: { ...srs.defaultCard(), items } })[0].q)) chosen++;
    }
    expect(Math.abs(chosen - usual)).toBeLessThanOrEqual(15);
  });
});

describe("item memory - a skill shared between grades", () => {
  it("a right answer at one grade puts a miss at another right only on a later day", () => {
    const [g1, g2] = ["aural-features.articulation.g1", "aural-features.articulation.g2"];
    const items = [practiceItems.listFor(g1).find((label) => practiceItems.listFor(g2).includes(label))];
    const missed = srs.update(srs.defaultCard(), { correct: false, items, now: START });
    const after = (now) => ({ [g1]: missed, [g2]: srs.update(srs.defaultCard(), { correct: true, items, now }) });
    [g1, g2].forEach((id) => {
      expect(itemMemory.progress(after(START + 60000), id).missed, id).toEqual(items);
      expect(itemMemory.progress(after(srs.startOfDay(START, 1) + 19 * 3600000), id).missed, id).toEqual([]);
    });
  });
});
