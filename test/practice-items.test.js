// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from "vitest";

const { content, itemMemory, practiceItems, rng, srs, storage, topics } = globalThis.MTT;

const skills = topics.list(content)
  .flatMap((topic) => topic.objectives.map(({ id }) => ({ id, draw: (seed) => topic.questions.forObjective(id, rng.create(seed)) })));
const TERMS = "terminology.terms.g3";
const NOW = new Date(2026, 0, 5, 19).getTime();
const DAY = srs.DAY;
const answer = (card, items, correct, now, more = {}) => srs.update(card, { correct, items, now, ...more });

describe("practice items - every skill says what its questions are on", () => {
  it.each(skills)("$id labels each question with items it lists", ({ id, draw }) => {
    const listed = practiceItems.listFor(id);
    expect(listed.length, "run scripts/list-practice-items.mjs").toBeGreaterThan(0);
    for (let i = 0; i < 25; i++) {
      const q = draw(`label-${i}`);
      const labels = practiceItems.of(q);
      expect(labels, q.prompt).not.toEqual([]);
      labels.forEach((label) => {
        expect(label).not.toMatch(/undefined|null|NaN|:$/);
        expect(listed, "run scripts/list-practice-items.mjs").toContain(label);
      });
    }
  });

  it("lists only skills that can be practised", () => {
    const ids = new Set(skills.map(({ id }) => id));
    const stems = new Set([...ids].map((id) => id.replace(/\.g\d+$/, "")));
    expect(Object.keys(practiceItems.SKILLS).filter((stem) => !stems.has(stem))).toEqual([]);
  });

  it("takes a set on an extract as missed only where it went wrong", () => {
    const q = skills.find(({ id }) => id === "analysis.extract.g4").draw("set");
    const { parts } = q.extract;
    const given = parts.map((part, i) => (i ? part.answer : "wrong"));
    expect(practiceItems.missedIn(q, given)).toEqual([`part:${parts[0].kind}`]);
    const card = srs.update(undefined, { correct: true, quality: 0.9, now: NOW, items: practiceItems.of(q), missedItems: practiceItems.missedIn(q, given) });
    expect(card.items[`part:${parts[0].kind}`]).toBeLessThan(0);
    expect(practiceItems.missedIn(q, undefined)).toBeUndefined();
  });
});

describe("item memory", () => {
  it("remembers when each item was asked and whether it was missed", () => {
    let card = answer(undefined, ["term:adagio"], true, NOW);
    card = answer(card, ["term:largo"], false, NOW);
    const progress = itemMemory.progress({ [TERMS]: card }, TERMS);
    expect(progress).toMatchObject({ met: 2, total: practiceItems.listFor(TERMS).length, missed: ["term:largo"] });
    expect(itemMemory.missedSince({ [TERMS]: card }, TERMS)).toBe(NOW);
    card = answer(card, ["term:largo"], true, NOW + DAY);
    expect(itemMemory.progress({ [TERMS]: card }, TERMS).missed).toEqual([]);
  });

  it("counts an item met at another grade, by its latest answer", () => {
    const map = {
      "terminology.terms.g2": answer(undefined, ["term:adagio"], false, NOW),
      [TERMS]: answer(undefined, ["term:adagio"], true, NOW + DAY),
    };
    expect(itemMemory.progress(map, TERMS)).toMatchObject({ met: 1, missed: [] });
    expect(itemMemory.progress(map, "terminology.terms.g4").met).toBe(1);
  });

  it("counts a right answer given with help as met, not missed", () => {
    const card = answer(undefined, ["term:adagio"], true, NOW, { quality: 1, assisted: true });
    expect(itemMemory.progress({ [TERMS]: card }, TERMS)).toMatchObject({ met: 1, missed: [] });
  });

  it("carries what was met on to the same skill under another name", () => {
    const map = { "keys.signature.minor.g3": answer(undefined, ["key:C minor"], true, NOW) };
    expect(itemMemory.progress(map, "keys.signature.g4").met).toBe(1);
    expect(itemMemory.progress(map, "harmony.tonic-triad.identify.g3").met).toBe(0);
  });

  it("asks four different cases, last answered right, of a skill that applies a rule", () => {
    const id = "keys.signature.minor.g3";
    const [a, b, c, d] = practiceItems.listFor(id);
    const items = itemMemory.note({}, [a, b, c, d], [d], NOW);
    const map = { [id]: { ...srs.defaultCard(), items } };
    expect(itemMemory.isCovered(map, id)).toBe(false);
    items[d] = items[c];
    expect(itemMemory.isCovered(map, id)).toBe(true);
  });

  it("holds a list to learn back from secure until half its items are right", () => {
    const listed = practiceItems.listFor(TERMS);
    const half = Math.ceil(listed.length / 2);
    const meet = (n) => ({ [TERMS]: listed.slice(0, n).reduce((card, label, i) => answer(card, [label], true, NOW + i * DAY), undefined) });
    expect(itemMemory.isCovered(meet(half - 1), TERMS)).toBe(false);
    expect(itemMemory.isCovered(meet(half), TERMS)).toBe(true);
  });

  it("keeps a rule secure that was so before its items were recorded, but not a list", () => {
    const RULE = "keys.signature.major.g3";
    const old = { ...srs.defaultCard(), box: 3, seen: 4, correct: 4, evidence: 4, earned: 4 };
    delete old.items;
    const before = storage.normalize({ ...storage.defaultState(), srs: { [TERMS]: old, [RULE]: old } }).srs;
    expect([RULE, TERMS].map((id) => itemMemory.isCovered(before, id))).toEqual([true, false]);
    const after = { [TERMS]: answer(before[TERMS], ["term:adagio"], true, NOW), [RULE]: answer(before[RULE], ["key:D major"], true, NOW) };
    expect([RULE, TERMS].map((id) => itemMemory.isCovered(after, id))).toEqual([true, false]);
    expect(itemMemory.summary(after, TERMS)).toBe(`1 of ${practiceItems.listFor(TERMS).length} terms`);
  });

  it("drops stored items that aren't whole numbers", () => {
    expect(itemMemory.normalize({ a: 5, b: "5", c: null, d: 1.5, e: -7, f: 0 })).toEqual({ a: 5, e: -7 });
    [null, [1], "x", 4].forEach((junk) => expect(itemMemory.normalize(junk)).toEqual({}));
  });

  it("stays small enough to sync with every item of every grade met", () => {
    const items = skills.map(({ id }) => [id, { items: itemMemory.note({}, practiceItems.listFor(id), [], NOW) }]);
    expect(JSON.stringify(Object.fromEntries(items)).length).toBeLessThan(200000);
  });
});
