import { describe, expect, it } from "vitest";

const { content, itemMemory, practiceItems, rng, session, srs } = globalThis.MTT;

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

const idsAt = (grade) => session.scheduleUnits(session.gradeTopics(content, grade)).filter((t) => t.grade === grade).map(session.cardKey);

describe("item coverage - a learner practising daily", () => {
  const cases = [
    [1, 10, 12], [2, 10, 13], [3, 10, 17], [4, 10, 22], [5, 10, 28],
    [1, 20, 8], [2, 20, 8], [3, 20, 12], [4, 20, 14], [5, 20, 17],
  ].map(([grade, length, weeks]) => ({ grade, length, weeks }));

  it.each(cases)("Grade $grade, $length a day: meets the grade's items in $weeks weeks, and misses come back", ({ grade, length, weeks }) => {
    const { srsMap, waits, mostShare, counts } = practise({ grade, weeks, length });
    const ids = idsAt(grade);
    const progress = ids.map((id) => itemMemory.progress(srsMap, id));
    const total = progress.reduce((n, p) => n + p.total, 0);
    const met = progress.reduce((n, p) => n + p.met, 0);
    expect(met / total).toBeGreaterThanOrEqual(0.97);
    expect(itemMemory.progress(srsMap, `terminology.terms.g${grade}`).unmet).toEqual([]);
    expect(waits[Math.floor(waits.length / 2)]).toBeLessThanOrEqual(3);
    expect(waits[Math.floor(waits.length * 0.9)]).toBeLessThanOrEqual(7);
    expect(mostShare).toBeLessThanOrEqual(0.4);
    // Secure skills are reviewed ever less often, but the long lists crowd none of them out.
    ids.forEach((id) => expect(counts[id] || 0, id).toBeGreaterThanOrEqual(weeks / 3));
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

  it("drills the items missed, then those never asked", () => {
    const id = "terminology.terms.g3";
    const labels = practiceItems.listFor(id);
    const items = itemMemory.note(itemMemory.note({}, labels.slice(0, 40), [], START), labels.slice(0, 2), labels.slice(0, 2), START);
    const unit = session.scheduleUnits(session.gradeTopics(content, 3)).filter((t) => session.cardKey(t) === id);
    const asked = session.buildSingle(unit, rng.create("drill"), 10, { [id]: { ...srs.defaultCard(), items } }).map(({ q }) => practiceItems.of(q)[0]);
    expect(asked.slice(0, 2).sort()).toEqual(labels.slice(0, 2));
    expect(asked.slice(2).filter((label) => labels.indexOf(label) < 40)).toEqual([]);
  });
});
