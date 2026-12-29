// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from "vitest";
import { allItems } from "./srs-fixtures.js";

const { analytics, content, practiceItems, practiseNext, rng, session, srs, storage, topics } = globalThis.MTT;
const START = new Date(2026, 0, 5, 19).getTime();
const at = (day, hours = 0) => srs.startOfDay(START, day) + (19 + hours) * 3600000;

// One answer a day, from "x" for a miss and "o" for a right one.
const answered = (history, from = srs.defaultCard()) => [...history].reduce((card, mark, day) =>
  srs.update(card, { correct: mark === "o", now: at(day) }), from);
const stuckCard = () => answered("xxxxx");

describe("when a skill is stuck", () => {
  it.each(["xxxxx", "xoxxxx", "oxxxxx", "xxoxoxx", "ooooooooxxxxx"])("%s is", (history) => {
    expect(srs.isStuck(answered(history))).toBe(true);
  });

  it.each(["", "x", "xxxx", "xxxxxo", "xoxoxox", "xxxxoxooxx", "oooooxoxox"])("%s is not", (history) => {
    expect(srs.isStuck(answered(history))).toBe(false);
  });

  it("takes only the first answer of a day, so a drill neither causes nor hides it", () => {
    let card = srs.defaultCard();
    for (let i = 0; i < 20; i++) card = srs.update(card, { correct: false, now: at(0) + i * 60000 });
    expect(srs.isStuck(card)).toBe(false);

    card = stuckCard();
    for (let i = 1; i < 10; i++) card = srs.update(card, { correct: true, now: at(4) + i * 60000 });
    expect(srs.isStuck(card)).toBe(true);
    expect(srs.isStuck(srs.update(card, { correct: true, now: at(5) }))).toBe(false);
  });

  it("counts a partly right performance as the miss it is shown as", () => {
    const card = [0, 1, 2, 3, 4].reduce((c, day) => srs.update(c, { correct: false, quality: 0.6, now: at(day) }), srs.defaultCard());
    expect(srs.isStuck(card)).toBe(true);
  });

  it("does not rest for longer because the clock was once ahead", () => {
    const card = srs.update(answered("xxxx"), { correct: false, now: at(365) });
    expect(srs.isStuck(card)).toBe(true);
    expect(srs.isResting(card, at(5))).toBe(false);
  });

  it("is not ended by a partly right answer or one given with help", () => {
    for (const result of [{ correct: false, quality: 0.6 }, { correct: true, assisted: true }]) {
      const card = srs.update(stuckCard(), { ...result, now: at(6) });
      expect(srs.isStuck(card)).toBe(true);
      expect(card.dueAt).toBe(srs.startOfDay(at(8)));
    }
  });

  it("waits an extra day between tries, then goes back to the usual schedule once right", () => {
    const card = stuckCard();
    expect(card.dueAt).toBe(srs.startOfDay(at(6)));
    expect(srs.isResting(card, at(5))).toBe(true);
    expect(srs.isResting(card, at(6))).toBe(false);
    const right = srs.update(card, { correct: true, now: at(6) });
    expect(right.dueAt).toBe(srs.dueFrom(at(6), right.box));
  });

  it("starts afresh for progress saved without the record, and survives a bad one", () => {
    const old = { ...stuckCard(), recent: undefined };
    for (const card of [old, { ...old, recent: 5 }, { ...old, recent: "<b>0" }]) {
      const saved = storage.normalize({ stateVersion: 4, srs: { a: card } }).srs.a;
      expect(saved.recent).toBe("");
      expect(srs.isStuck(saved)).toBe(false);
    }
    expect(storage.normalize({ stateVersion: 4, srs: { a: stuckCard() } }).srs.a.recent).toBe("00000");
  });
});

describe("practice with a skill that is never answered right", () => {
  const cases = topics.CURRICULA.flatMap(({ id: curriculum }) => [1, 2, 3, 4, 5, 6, 7, 8].map((grade) => ({ curriculum, grade })));

  it.each(cases)("$curriculum Grade $grade: is soon called stuck, then never asked two days running", ({ curriculum, grade }) => {
    const srsMap = {}, asked = [];
    let hard, stuckOn = null;
    for (let day = 0; day < 16; day++) {
      session.build({ content, settings: { grade }, srsMap: { ...srsMap }, rng: rng.create(`stuck-${day}`), now: at(day), length: 10, curriculum }).forEach(({ q, topic }, i) => {
        const id = q.meta.objectiveId;
        if (!hard && topic.grade === grade) hard = id;
        srsMap[id] = srs.update(srsMap[id], { correct: id !== hard, items: practiceItems.of(q), responseMs: 4000, now: at(day) + i * 60000 });
        if (id === hard && asked.at(-1) !== day) asked.push(day);
      });
      if (stuckOn == null && srs.isStuck(srsMap[hard])) stuckOn = day;
    }
    expect(stuckOn).toBeLessThanOrEqual(asked[0] + 7);
    const since = asked.filter((day) => day >= stuckOn);
    expect(since.length).toBeGreaterThan(2);
    since.slice(1).forEach((day, i) => expect(day - since[i], `asked on days ${asked}`).toBeGreaterThanOrEqual(2));
  });

  it("rests all it can of a small pool, taking turns", () => {
    const [a, b, ...others] = session.scheduleUnits(session.gradeTopics(content, 0, "aural")).map(session.cardKey);
    const srsMap = { [a]: stuckCard(), [b]: srs.update(stuckCard(), { correct: false, now: at(4, 1) }) };
    others.forEach((id) => { srsMap[id] = answered("ooooo"); });
    const asked = new Set(session.build({ content, settings: { grade: 0 }, srsMap, rng: rng.create("small"), now: at(5), length: 10, curriculum: "aural" }).map(({ q }) => q.meta.objectiveId));
    expect(asked).toEqual(new Set([a, ...others]));
  });

  it("leaves a stuck skill out of Practise next on its day off", () => {
    const id = "intervals.quality.identify.g4";
    const listed = (day) => practiseNext.list({ content, srsMap: { [id]: stuckCard() }, grade: 4, now: at(day) }).map((x) => x.id);
    expect(listed(5)).not.toContain(id);
    expect(listed(6)).toContain(id);
  });

  it("still fills a session when too few other skills are left", () => {
    const units = session.scheduleUnits(session.gradeTopics(content, 0, "aural"));
    const srsMap = Object.fromEntries(units.map((unit) => [session.cardKey(unit), stuckCard()]));
    expect(session.build({ content, settings: { grade: 0 }, srsMap, rng: rng.create("all"), now: at(5), length: 10, curriculum: "aural" })).toHaveLength(10);
  });
});

describe("help with a stuck skill", () => {
  const units = topics.CURRICULA.flatMap(({ id }) => session.scheduleUnits(topics.list(content, { curriculum: id })));

  it("has a lesson for every skill", () => {
    units.forEach((unit) => expect(topics.locate(content, unit.id).topic.what, unit.id).toBeTruthy());
  });

  it("does not send the learner to another stuck skill, or from choosing to writing", () => {
    units.forEach((unit) => {
      const easier = session.easierUnit(content, unit, {});
      if (!easier) return;
      const next = session.easierUnit(content, unit, { [session.cardKey(easier)]: stuckCard() });
      expect(next && session.cardKey(next), unit.scheduledObjectiveId).not.toBe(session.cardKey(easier));
      if (!session.answersOnStaff(unit)) expect(session.answersOnStaff(easier), unit.scheduledObjectiveId).toBe(false);
    });
  });

  it("offers an easier skill only where one is not secure, and never the skill itself", () => {
    const secure = answered("oooooo");
    const allSecure = Object.fromEntries(units.map(session.cardKey).map((id) => [id, { ...secure, items: allItems(id) }]));
    expect(analytics.isSecure(allSecure, session.cardKey(units[0]))).toBe(true);
    let offered = 0;
    units.forEach((unit) => {
      const easier = session.easierUnit(content, unit, {});
      if (easier) {
        offered++;
        expect(session.cardKey(easier)).not.toBe(session.cardKey(unit));
        expect(easier.grade).toBeLessThanOrEqual(unit.grade);
      }
    });
    expect(offered).toBeGreaterThan(units.length / 2);
    units.filter((unit) => unit.grade === 5).forEach((unit) => expect(session.easierUnit(content, unit, allSecure)).toBeNull());
  });
});
