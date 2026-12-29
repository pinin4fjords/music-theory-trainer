// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from "vitest";
import { allItems } from "./srs-fixtures.js";
import merger from "../src/core/merge-progress.js";

const { analytics, backlog, content, practiceItems, rng, session, srs, state, storage } = globalThis.MTT;

const NOW = new Date(2026, 5, 15, 18).getTime();
const midnight = (n) => srs.startOfDay(NOW, n);
const skillsAt = (grade, curriculum) => analytics.uniqueObjectives(session.gradeTopics(content, grade, curriculum));
const card = (lastSeen, dueAt) => ({ ...srs.defaultCard(), box: 1, seen: 3, correct: 3, evidence: 3, earned: 3, streak: 3, lastSeen, dueAt });

// `waiting` skills due since `due`, and the rest not due and last asked `asked` days ago, taken in turn.
function cards(skills, waiting, { due = 0, asked = [1] } = {}) {
  return Object.fromEntries(skills.map(({ id }, i) => [id, i < waiting
    ? card(midnight(due - 5), midnight(due)) : card(midnight(-asked[i % asked.length]) + 12 * 3600000, midnight(5))]));
}

const pools = [1, 2, 3, 4, 5, 6, 7, 8].flatMap((grade) => ["written", "aural"].map((curriculum) => ({ grade, curriculum })));

describe("backlog - now", () => {
  it.each(pools)("Grade $grade $curriculum: more than two sessions' worth due", ({ grade, curriculum }) => {
    const skills = skillsAt(grade, curriculum);
    const at = (due, length) => backlog.exists(cards(skills, due, { due: -1 }), skills, length, NOW);
    expect(at(2, 1)).toBe(false);
    expect(at(3, 1)).toBe(true);
    expect(at(skills.length, skills.length)).toBe(false);
  });

  it("leaves out skills never asked", () => {
    expect(backlog.exists({}, skillsAt(5, "written"), 5, NOW)).toBe(false);
  });
});

describe("backlog - lasting", () => {
  const steady = [1, 3, 5, 8, 10, 12];
  const skills = skillsAt(5, "written");
  const lasting = (srsMap, { length = 5, paceSince = null } = {}) => backlog.isLasting(srsMap, skills, { length, paceSince, now: NOW });

  it("counts skills that have waited two weeks of practice", () => {
    expect(lasting(cards(skills, 11, { due: -14, asked: steady }))).toBe(true);
    expect(lasting(cards(skills, 10, { due: -14, asked: steady }))).toBe(false);
    expect(lasting(cards(skills, 11, { due: -14, asked: steady }), { length: 10 })).toBe(false);
  });

  it("is not raised by reviews that came due lately, however many", () => {
    expect(lasting(cards(skills, 60, { due: -10, asked: steady }))).toBe(false);
  });

  it("waits for two weeks at the same pace", () => {
    const srsMap = cards(skills, 60, { due: -20, asked: steady });
    expect(lasting(srsMap, { paceSince: midnight(-13) })).toBe(false);
    expect(lasting(srsMap, { paceSince: midnight(-14) })).toBe(true);
  });

  it.each([["back for four days", [1, 2, 3, 4]], ["away for the last week", [8, 9, 10]], ["practising once a week", [1, 8]]])("is not raised for a learner %s", (_, asked) => {
    expect(lasting(cards(skills, 60, { due: -20, asked }))).toBe(false);
  });
});

describe("backlog - when the pace began", () => {
  function learner(lastDay) {
    let now = NOW;
    const kept = new Map([[storage.KEY, JSON.stringify({ ...storage.defaultState(), lastDay: lastDay && srs.dayKey(midnight(lastDay)), streak: 1,
      settings: { grade: 3, gradeChosen: true } })]]);
    const store = state.create({ now: () => now, storage: { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v), removeItem: (k) => kept.delete(k) } });
    return { store, later: (days) => { now = midnight(days); return now; } };
  }

  it.each([
    ["session length", (store) => store.setSetting("sessionLength", 20)],
    ["grade", (store) => store.chooseGrade(4)],
    ["grade, automatically", (store) => store.applyGradeChange({ direction: "up", from: 3, to: 4 })],
    ["grade, undone", (store) => store.undoGradeChange({ direction: "up", from: 3, to: 4 })],
    ["aural grade", (store) => store.setSetting("auralInitial", true)],
  ])("starts again with a change of %s", (_, change) => {
    const { store } = learner(-1);
    store.setSetting("sound", false);
    store.chooseGrade(3);
    expect(store.get().paceSince).toBeNull();
    change(store);
    expect(store.get().paceSince).toBe(NOW);
  });

  it("starts again after a week without practice, but not after a few missed days", () => {
    const missed = learner(-6), away = learner(-7);
    missed.store.recordSessionDay(NOW);
    away.store.recordSessionDay(NOW);
    expect(missed.store.get().paceSince).toBeNull();
    expect(away.store.get().paceSince).toBe(NOW);
  });

  it("is the later of two devices'", () => {
    const at = (paceSince) => storage.normalize({ ...storage.defaultState(), paceSince });
    expect(merger.merge(at(5), at(9)).paceSince).toBe(9);
    expect(merger.merge(at(null), at(null)).paceSince).toBeNull();
    expect(at("x").paceSince).toBeNull();
  });
});

describe("a session with a backlog", () => {
  // Skills with items left that were asked long ago and aren't due, which is when practice asks for new ones.
  function early(grade, curriculum, length, waiting) {
    const skills = skillsAt(grade, curriculum);
    const withLists = skills.filter(({ id }) => practiceItems.listFor(id));
    const rest = skills.filter(({ id }) => !practiceItems.listFor(id));
    const srsMap = cards(rest.concat(withLists), waiting, { due: -3, asked: [12] });
    // With what there is to memorise known, only the places for new items are left.
    withLists.filter(({ id }) => practiceItems.isMemorised(id)).forEach(({ id }) => { srsMap[id].items = allItems(id); });
    return session.build({ content, settings: { grade }, srsMap, rng: rng.create("s"), now: NOW, length, curriculum })
      .filter(({ topic }) => !srs.isDue(srsMap[session.cardKey(topic)], NOW)).length;
  }

  it.each([[3, "written"], [5, "written"], [8, "aural"]])("Grade %i %s: all but one place goes to reviews", (grade, curriculum) => {
    expect(early(grade, curriculum, 10, 21)).toBe(1);
    expect(early(grade, curriculum, 10, 20)).toBe(3);
  });

  // Every skill due, or none and all asked earlier today.
  it.each([1, 2, 3, 4, 5, 6, 7, 8].flatMap((grade) => [[grade, "with a backlog", true], [grade, "in a second session of the day", false]]))("Grade %i keeps places for lists less than half known, %s", (grade, _, isDue) => {
    const skills = skillsAt(grade, "written");
    const lists = skills.filter(({ id }) => practiceItems.isMemorised(id));
    const asked = (length, known) => {
      const srsMap = cards(skills, isDue ? skills.length : 0, { due: -3, asked: [0] });
      if (known) lists.forEach(({ id }) => { srsMap[id].items = allItems(id); });
      return session.build({ content, settings: { grade }, srsMap, rng: rng.create("s"), now: NOW, length })
        .filter(({ topic, learning }) => learning && topic.aim).map(({ q }) => `${q.meta.objectiveId} ${practiceItems.of(q)[0]}`);
    };
    [[5, 1], [10, 2], [20, 3]].forEach(([length, places]) => {
      const items = asked(length, false);
      expect(items.length).toBeGreaterThanOrEqual(places);
      expect(new Set(items).size).toBe(items.length);
      expect(asked(length, true)).toEqual([]);
    });
  });
});
