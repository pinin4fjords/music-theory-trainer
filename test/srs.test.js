// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, it, expect } from "vitest";

const { srs } = globalThis.MTT;
const DAY = srs.DAY;
// Far enough apart that every box's interval has elapsed between answers.
const GAP = 30 * DAY;

describe("answers given with help", () => {
  const answer = (over) => Object.assign({ correct: true, quality: 1, assisted: true, now: 0 }, over);

  it("earn half credit, are counted, and leave the skill where it was", () => {
    const c = srs.update(srs.defaultCard(), answer());
    expect(c).toMatchObject({ box: 0, seen: 1, assisted: 1, streak: 0, lapses: 0 });
    expect(srs.recentAccuracy(c)).toBe(0.5);
    expect(srs.update(srs.defaultCard(), answer({ quality: undefined, confidence: 0.5 }))).toMatchObject({ box: 0, lapses: 0, earned: 0.25 });
  });

  it("never make a skill good on their own", () => {
    let c = srs.defaultCard();
    for (let day = 0; day < 20; day++) c = srs.update(c, answer({ now: day * srs.DAY }));
    expect(c.box).toBe(0);
    expect(srs.recentAccuracy(c)).toBeCloseTo(0.5);
  });

  it("bring a due skill back by the next day, however well it was known", () => {
    const known = Object.assign(srs.defaultCard(), { box: 5, seen: 8, correct: 8, evidence: 8, earned: 8, lastSeen: 0, dueAt: 0 });
    const now = 20 * srs.DAY;
    expect(srs.update(known, answer({ now }))).toMatchObject({ box: 5, dueAt: srs.dueFrom(now, 1) });
    const later = Object.assign({}, known, { dueAt: now + srs.DAY * 5 });
    expect(srs.update(later, answer({ now })).dueAt).toBe(later.dueAt);
  });

  it("still count a miss as one", () => {
    expect(srs.update(srs.defaultCard(), answer({ correct: false, quality: undefined }))).toMatchObject({ lapses: 1, earned: 0 });
  });
});

describe("srs - Leitner promotion/demotion", () => {
  it("a correct answer promotes one box and schedules further out", () => {
    const c0 = srs.defaultCard();
    const c1 = srs.update(c0, { correct: true, now: 0 });
    expect(c1.box).toBe(1);
    expect(c1.seen).toBe(1);
    expect(c1.correct).toBe(1);
    expect(c1.streak).toBe(1);
    expect(c1.dueAt).toBe(srs.startOfDay(0, 1));
  });

  it("promotion caps at MAX_BOX", () => {
    let c = srs.defaultCard();
    for (let i = 0; i < 10; i++) c = srs.update(c, { correct: true, now: i * GAP });
    expect(c.box).toBe(srs.MAX_BOX);
  });

  it("a miss demotes and resets the streak", () => {
    let c = srs.defaultCard();
    c = srs.update(c, { correct: true, now: 0 });
    c = srs.update(c, { correct: true, now: GAP }); // box 2
    expect(c.box).toBe(2);
    c = srs.update(c, { correct: false, now: 2 * GAP });
    expect(c.box).toBe(1);
    expect(c.streak).toBe(0);
    expect(c.lapses).toBe(1);
  });

  it("a miss from a low box drops straight to 0 (re-enters rotation now)", () => {
    let c = srs.update(srs.defaultCard(), { correct: true, now: 0 }); // box 1
    c = srs.update(c, { correct: false, now: 1 });
    expect(c.box).toBe(0);
    expect(c.dueAt).toBe(1); // due immediately
  });

  it("update does not mutate the input card", () => {
    const c0 = srs.defaultCard();
    const snapshot = JSON.stringify(c0);
    srs.update(c0, { correct: true, now: 0 });
    expect(JSON.stringify(c0)).toBe(snapshot);
  });
});

describe("srs - guess guard on brand-new cards", () => {
  it("a sub-second correct on a new card does not graduate it on its own", () => {
    const c = srs.update(srs.defaultCard(), { correct: true, responseMs: 300, now: 0 });
    expect(c.box).toBe(0); // held: too fast to trust as knowledge
    expect(c.correct).toBe(1); // still recorded as a correct
    expect(c.streak).toBe(1);
  });

  it("an untimed answer stays out of the average, but a sub-second one is still held", () => {
    const c = srs.update(srs.defaultCard(), { correct: true, responseMs: 300, untimed: true, now: 0 });
    expect(c.box).toBe(0);
    expect(c.avgMs).toBe(null);
  });

  it("two consecutive corrects leave box 0 even when both are fast", () => {
    let c = srs.update(srs.defaultCard(), { correct: true, responseMs: 300, now: 0 });
    c = srs.update(c, { correct: true, responseMs: 300, now: 1 });
    expect(c.box).toBe(1);
    expect(c.streak).toBe(2);
  });

  it("a correct on a two-choice question needs confirming before it promotes", () => {
    let c = srs.update(srs.defaultCard(), { correct: true, choices: 2, now: 0 });
    expect(c.box).toBe(0); // a coin-flip could have landed it
    c = srs.update(c, { correct: true, choices: 2, now: 1 });
    expect(c.box).toBe(1);
  });

  it("a correct on a many-choice question promotes on the first try", () => {
    const c = srs.update(srs.defaultCard(), { correct: true, choices: 5, now: 0 });
    expect(c.box).toBe(1);
  });

  it("a plain correct with no guess signals still promotes immediately", () => {
    const c = srs.update(srs.defaultCard(), { correct: true, now: 0 });
    expect(c.box).toBe(1);
  });

  it("the guard only applies at box 0 - a fast correct higher up promotes", () => {
    let c = srs.update(srs.defaultCard(), { correct: true, now: 0 }); // box 1
    c = srs.update(c, { correct: true, responseMs: 200, choices: 2, now: GAP });
    expect(c.box).toBe(2);
  });
});

describe("srs - promotion credit", () => {
  const guess = { correct: true, choices: 2 };

  it("a guarded guess earns no credit towards a later promotion", () => {
    let c = srs.update(srs.defaultCard(), { ...guess, now: 0 });
    expect(c.promotionCredit).toBe(0);
    c = srs.update(c, { ...guess, now: 1 });
    expect(c.box).toBe(1);
    expect(c.promotionCredit).toBe(0);
    c = srs.update(c, { correct: true, confidence: 0.1, now: GAP });
    expect(c.box).toBe(1);
    expect(c.promotionCredit).toBeCloseTo(0.1);
  });

  it("half-confidence answers promote on every second due review", () => {
    let c = srs.defaultCard();
    const boxes = [];
    for (let i = 0; i < 4; i++) {
      c = srs.update(c, { correct: true, confidence: 0.5, now: i * GAP });
      boxes.push(c.box);
    }
    expect(boxes).toEqual([0, 1, 1, 2]);
  });

  it("a stored card holding a whole spare credit does not promote early", () => {
    const stored = { ...srs.defaultCard(), box: 1, seen: 2, correct: 2, promotionCredit: 1, dueAt: 0 };
    expect(srs.update(stored, { correct: true, confidence: 0.1, now: GAP }).box).toBe(1);
  });
});

describe("srs - graded quality", () => {
  it("a near-perfect take promotes like a clean correct", () => {
    const c = srs.update(srs.defaultCard(), { quality: 0.8, now: 0 });
    expect(c.box).toBe(1);
    expect(c.correct).toBe(1);
    expect(c.streak).toBe(1);
  });

  it("a near miss holds the box without counting as a lapse", () => {
    let c = srs.defaultCard();
    for (let i = 0; i < 2; i++) c = srs.update(c, { correct: true, now: i * GAP }); // box 2
    const held = srs.update(c, { quality: 0.6, now: 3 * GAP });
    expect(held.box).toBe(2); // unchanged
    expect(held.lapses).toBe(0);
    expect(held.correct).toBe(c.correct); // not credited as a clean success
    expect(held.streak).toBe(0);
  });

  it("a poor take demotes like an outright miss", () => {
    let c = srs.defaultCard();
    for (let i = 0; i < 2; i++) c = srs.update(c, { correct: true, now: i * GAP }); // box 2
    const missed = srs.update(c, { quality: 0.2, now: 3 * GAP });
    expect(missed.box).toBe(1);
    expect(missed.lapses).toBe(1);
    expect(missed.streak).toBe(0);
  });

  it("a graded 4-of-5 take records differently from an empty take", () => {
    const good = srs.update(srs.defaultCard(), { quality: 0.8, responseMs: 4000, now: 0 });
    const empty = srs.update(srs.defaultCard(), { quality: 0, responseMs: 4000, now: 0 });
    expect(good.box).toBeGreaterThan(empty.box);
    expect(good.correct).toBe(1);
    expect(empty.correct).toBe(0);
    expect(empty.lapses).toBe(1);
  });
});

describe("srs - evidence confidence", () => {
  it("weights self-reported success below a measured attempt", () => {
    const selfReported = srs.update(srs.defaultCard(), { correct: true, confidence: 0.5, now: 0 });
    const measured = srs.update(srs.defaultCard(), { correct: true, confidence: 1, now: 0 });
    expect(srs.evidence(selfReported)).toBe(0.5);
    expect(selfReported.box).toBe(0);
    expect(srs.evidence(measured)).toBe(1);
    expect(measured.box).toBe(1);
  });

  it("requires more than one full-confidence observation before evidence is confirmed", () => {
    let card = srs.update(srs.defaultCard(), { correct: true, now: 0 });
    expect(srs.isConfirmed(card)).toBe(false);
    card = srs.update(card, { correct: true, now: 1 });
    expect(srs.isConfirmed(card)).toBe(true);
  });
});

describe("srs - due logic", () => {
  it("an unscheduled card is always due", () => {
    expect(srs.isDue(srs.defaultCard(), 0)).toBe(true);
    expect(srs.isDue(null, 12345)).toBe(true);
  });

  it("a scheduled card comes due at the start of its due day", () => {
    const evening = new Date(2026, 4, 12, 19, 0).getTime();
    const c = srs.update(srs.defaultCard(), { correct: true, now: evening }); // box 1, +1 day
    expect(srs.isDue(c, new Date(2026, 4, 12, 23, 59).getTime())).toBe(false);
    expect(srs.isDue(c, new Date(2026, 4, 13, 0, 0).getTime())).toBe(true);
    expect(srs.isDue(c, new Date(2026, 4, 13, 18, 0).getTime())).toBe(true);
  });

  it("counts intervals in calendar days across a DST change", () => {
    const beforeSpringForward = new Date(2026, 2, 7, 21, 0).getTime();
    let c = srs.update(srs.defaultCard(), { correct: true, now: beforeSpringForward - GAP });
    c = srs.update(c, { correct: true, now: beforeSpringForward }); // box 2, +2 days
    expect(c.dueAt).toBe(new Date(2026, 2, 9).getTime());
    expect(new Date(c.dueAt).getHours()).toBe(0);
  });

  it("a correct answer before the card is due neither promotes nor reschedules it", () => {
    const morning = new Date(2026, 4, 12, 9, 0).getTime();
    const first = srs.update(srs.defaultCard(), { correct: true, now: morning });
    let c = first;
    for (let h = 10; h < 17; h++) {
      c = srs.update(c, { correct: true, now: new Date(2026, 4, 12, h, 0).getTime() });
    }
    expect(c.box).toBe(1);
    expect(c.dueAt).toBe(first.dueAt);
    expect(c.correct).toBe(8);
    expect(c.streak).toBe(8);
    c = srs.update(c, { correct: true, now: first.dueAt });
    expect(c.box).toBe(2);
  });

  it("a near miss before the card is due leaves its schedule alone", () => {
    let c = srs.update(srs.defaultCard(), { correct: true, now: 0 });
    c = srs.update(c, { correct: true, now: GAP }); // box 2
    const held = srs.update(c, { quality: 0.6, now: GAP + 1000 });
    expect(held.box).toBe(2);
    expect(held.dueAt).toBe(c.dueAt);
  });

  it.each([0, 1, 2, 3, 4, 5])("a miss or a partly right answer to a due card in box %i brings the skill back by the next day", (box) => {
    const now = 20 * DAY;
    [now, now + 3 * DAY].forEach((dueAt) => {
      const card = Object.assign(srs.defaultCard(), { box, seen: 8, correct: 8, evidence: 8, earned: 8, lastSeen: 0, dueAt });
      const nearMisses = dueAt === now ? [0.6, 0.79] : [];
      [undefined, 0.2, ...nearMisses].forEach((quality) => {
        expect(srs.update(card, { correct: false, quality, now }).dueAt, `quality ${quality}`).toBeLessThanOrEqual(srs.startOfDay(now, 1));
      });
    });
  });

  it.each([0, 1, 2, 3, 4, 5])("a right answer later the same day leaves a miss in box %i to be put right on another", (box) => {
    const now = new Date(2026, 0, 10, 10).getTime();
    const tomorrow = srs.startOfDay(now, 1);
    const items = ["sign:tie"];
    const known = Object.assign(srs.defaultCard(), { box, seen: 6, correct: 6, evidence: 6, earned: 6, streak: 6, lastSeen: 0, dueAt: now });
    const missed = srs.update(known, { correct: false, items, now });
    let card = missed;
    for (let i = 1; i < 6; i++) card = srs.update(card, { correct: true, items, now: now + i * 60000 });
    expect(card).toMatchObject({ box: missed.box, streak: 0, dueAt: tomorrow });
    expect(card.items["sign:tie"]).toBeLessThan(0);
    expect(srs.tier(card, tomorrow)).toBe("missed");

    const after = srs.update(card, { correct: true, items, now: tomorrow });
    expect(after).toMatchObject({ box: missed.box + 1, streak: 1 });
    expect(after.items["sign:tie"]).toBeGreaterThan(0);
  });

  it("a right answer just after midnight leaves a miss from just before it to be put right", () => {
    const midnight = new Date(2026, 0, 11).getTime();
    const items = ["sign:tie"];
    const known = Object.assign(srs.defaultCard(), { box: 5, seen: 6, correct: 6, evidence: 6, earned: 6, streak: 6, lastSeen: 0, dueAt: 0 });
    const missed = srs.update(known, { correct: false, items, now: midnight - 120000 });
    const soon = srs.update(missed, { correct: true, items, now: midnight + 120000 });
    expect(soon).toMatchObject({ box: missed.box, streak: 0, dueAt: srs.startOfDay(midnight, 1) });
    expect(soon.items["sign:tie"]).toBeLessThan(0);
  });

  describe("a skill from below the learner's grade", () => {
    const pass = (card, now, extra) => srs.update(card, { correct: true, below: true, now, ...extra });

    it("waits at least four days after a right answer if never missed", () => {
      const first = pass(srs.defaultCard(), 0);
      expect(first.box).toBe(3);
      expect(srs.update(srs.defaultCard(), { correct: true, now: 0 }).box).toBe(1);
      expect(pass(srs.update(srs.defaultCard(), { correct: true, now: 0 }), first.dueAt).box).toBe(3);
      expect(pass(first, first.dueAt).box).toBe(4);
    });

    it("climbs one box at a time once missed or answered with help", () => {
      const missed = srs.update(srs.defaultCard(), { correct: false, below: true, now: 0 });
      expect(pass(missed, missed.dueAt + DAY).box).toBe(1);
      const helped = pass(srs.defaultCard(), 0, { assisted: true });
      expect(pass(helped, helped.dueAt + DAY).box).toBe(1);
    });

    it("allows for a sung or tapped answer that passed without being perfect", () => {
      expect(pass(srs.defaultCard(), 0, { quality: 0.9 }).box).toBe(3);
    });

    it("needs a likely guess confirmed first", () => {
      const once = pass(srs.defaultCard(), 0, { choices: 2 });
      expect(once.box).toBe(0);
      expect(pass(once, 1, { choices: 2 }).box).toBe(3);
    });
  });

  it("a miss before the card is due demotes it", () => {
    let c = srs.update(srs.defaultCard(), { correct: true, now: 0 });
    c = srs.update(c, { correct: true, now: GAP }); // box 2
    c = srs.update(c, { correct: false, now: GAP + 1000 });
    expect(c.box).toBe(1);
  });

  it("response time is tracked as a rolling average and clamped", () => {
    let c = srs.update(srs.defaultCard(), { correct: true, responseMs: 2000, now: 0 });
    expect(c.avgMs).toBe(2000);
    c = srs.update(c, { correct: true, responseMs: 4000, now: GAP });
    expect(c.avgMs).toBeGreaterThan(2000);
    expect(c.avgMs).toBeLessThan(4000);
    const walked = srs.update(srs.defaultCard(), { correct: true, responseMs: 10 * 60 * 1000, now: 0 });
    expect(walked.avgMs).toBeLessThanOrEqual(60000);
  });
});

describe("srs - recent accuracy", () => {
  const answers = (card, n, result) => Array.from({ length: n }).reduce((c, _, i) => srs.update(c, { now: i * 30 * DAY, ...result }), card);

  it("weighs each answer 0.8 times the one after it, however many came before", () => {
    const once = srs.update(srs.update(srs.defaultCard(), { correct: false, now: 0 }), { correct: true, now: DAY });
    expect(srs.recentAccuracy(once)).toBeCloseTo(1 / 1.8);
    const late = srs.update(answers(srs.defaultCard(), 40, { correct: true }), { correct: false, now: 2000 * DAY });
    expect(srs.recentAccuracy(late)).toBeCloseTo(0.8, 3);
  });

  it("is exact for a skill never missed, and unknown for one never asked", () => {
    expect(srs.recentAccuracy(answers(srs.defaultCard(), 30, { correct: true, confidence: 0.5 }))).toBe(1);
    expect(srs.recentAccuracy(srs.defaultCard())).toBeNull();
    expect(srs.recentAccuracy(undefined)).toBeNull();
  });

  it("counts partial credit and help as the lifetime figure does, and an unsure answer for less", () => {
    const known = answers(srs.defaultCard(), 40, { correct: true });
    const drop = (result) => 1 - srs.recentAccuracy(srs.update(known, { now: 2000 * DAY, ...result }));
    expect(drop({ correct: true, quality: 0.6 })).toBeCloseTo(0.4 * 0.2, 3);
    expect(drop({ correct: true, assisted: true })).toBeCloseTo(0.5 * 0.2, 3);
    expect(drop({ correct: false, confidence: 0.5 })).toBeCloseTo(0.1, 1);
    expect(drop({ correct: false, confidence: 0 })).toBe(0);
  });

  it("starts a saved card from its lifetime accuracy, worth five answers at most", () => {
    const saved = { ...answers(srs.defaultCard(), 40, { correct: true }), recentEvidence: undefined, recentEarned: undefined, recentAsOf: undefined };
    const old = srs.normalizeCard({ ...saved, earned: 10 });
    expect(old.recentEvidence).toBeCloseTo(5);
    expect(srs.recentAccuracy(old)).toBeCloseTo(0.25);
    expect(srs.normalizeCard({ ...saved, evidence: 2, earned: 1 })).toMatchObject({ recentEvidence: 2, recentEarned: 1 });
  });

  it("starts again from the totals once an older copy of the app has added to them alone", () => {
    const known = answers(srs.defaultCard(), 20, { correct: true });
    const { recentEvidence, recentEarned, recentAsOf } = known;
    const slid = { ...answers(known, 5, { correct: false }), recentEvidence, recentEarned, recentAsOf };
    expect(srs.recentAccuracy(slid)).toBeCloseTo(0.8);
    expect(srs.recentAccuracy(JSON.parse(JSON.stringify(known)))).toBe(1);
  });
});

describe("srs - priority & weakness ordering", () => {
  it("unseen topics outrank seen ones", () => {
    const unseen = srs.priority(srs.defaultCard(), 1e6);
    const seen = srs.priority(srs.update(srs.defaultCard(), { correct: true, now: 0 }), 1e6);
    expect(unseen).toBeGreaterThan(seen);
  });

  it("a lower box (weaker) outranks a higher box when both are seen", () => {
    const now = 100 * DAY;
    let weak = srs.update(srs.defaultCard(), { correct: true, now: 0 });
    weak = srs.update(weak, { correct: false, now: 1 }); // box 0
    let strong = srs.defaultCard();
    for (let i = 0; i < 4; i++) strong = srs.update(strong, { correct: true, now: i }); // box 4
    expect(srs.priority(weak, now)).toBeGreaterThan(srs.priority(strong, now));
  });

  it("at equal box, the less accurate card outranks the more accurate one", () => {
    const card = (earned, dueAt) => ({ box: 2, seen: 4, correct: earned, evidence: 4, earned, lastSeen: 0, dueAt });
    const now = 10 * DAY;
    expect(srs.priority(card(1, DAY), now)).toBeGreaterThan(srs.priority(card(3, DAY), now));
    expect(srs.priority(card(1, 20 * DAY), now)).toBeGreaterThan(srs.priority(card(3, 20 * DAY), now));
  });

  it("weakness is higher for low accuracy / low box", () => {
    let good = srs.defaultCard();
    for (let i = 0; i < 4; i++) good = srs.update(good, { correct: true, now: i });
    let bad = srs.defaultCard();
    for (let i = 0; i < 4; i++) bad = srs.update(bad, { correct: i % 2 === 0, now: i });
    expect(srs.weakness(bad)).toBeGreaterThan(srs.weakness(good));
  });
});
