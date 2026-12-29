// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from "vitest";
import * as fc from "fast-check";
import merger from "../src/core/merge-progress.js";
import versions from "../src/core/versions.js";

const { autoGrade, srs, storage } = globalThis.MTT;
const { merge } = merger;

const HOUR = 3600000;
const NOW = new Date(2026, 5, 15, 12).getTime();
const day = (ago) => srs.dayKey(srs.startOfDay(NOW, -ago));
const copy = (extra = {}) => storage.normalize({ stateVersion: 4, savedAt: 1, ...extra, settings: { grade: 4, gradeChosen: true, ...extra.settings } });
const answer = (card, at, correct, items) => srs.update(card, { correct, now: at, responseMs: 4000, items });

const optional = (arb) => fc.option(arb, { nil: undefined });
const card = fc.array(fc.record({ ago: fc.integer({ min: 0, max: 40 }), correct: fc.boolean(), item: fc.constantFrom("term:a", "term:b") }), { minLength: 1, maxLength: 5 })
  .map((answers) => answers.sort((x, y) => y.ago - x.ago).reduce((c, { ago, correct, item }) => answer(c, NOW - ago * HOUR, correct, [item]), undefined));
const counts = (...names) => fc.dictionary(fc.constantFrom(...names), fc.integer({ min: 1, max: 3 }));
const practised = fc.record({ ago: fc.integer({ min: 0, max: 6 }), streak: fc.integer({ min: 1, max: 30 }) })
  .map(({ ago, streak }) => ({ lastDay: day(ago), streak, bestStreak: streak, daysPracticed: streak }));
const miss = fc.record({ objectiveId: fc.constantFrom("a", "b"), prompt: fc.constantFrom("p", "q"), at: fc.integer({ min: 1, max: 3 }) });
const sitting = fc.record({ seed: fc.integer({ min: 1, max: 3 }), grade: fc.constant(2), startedAt: fc.integer({ min: 1, max: 2 }), finishedAt: fc.integer({ min: 3, max: 5 }), items: fc.constant([]) });
const progress = fc.record({
  epoch: fc.constant({ n: 1, id: "e" }),
  savedAt: fc.integer({ min: 1, max: 3 }),
  versions: counts("x", "y", "z"),
  changes: counts("setting:sound", "setting:grade", "setting:logAnswers", "note:lab"),
  srs: fc.dictionary(fc.constantFrom("a", "b"), card),
  settings: fc.record({ grade: fc.integer({ min: 1, max: 8 }), sound: fc.boolean(), logAnswers: fc.boolean() }),
  answerLog: fc.subarray(["10|2|a|100|", "11|2|b|0|", "12|2|a|50|"]),
  labNotes: fc.dictionary(fc.constant("lab"), fc.record({ prediction: fc.constantFrom("up", "down"), observation: fc.constant("") })),
  gradeHistory: fc.dictionary(fc.constantFrom("3", "4"), fc.array(fc.constantFrom(0, 1), { maxLength: 4 })),
  timedAnswers: fc.array(fc.tuple(fc.constantFrom(3, 4), fc.boolean(), fc.integer({ min: 1, max: 9 })), { maxLength: 4 }),
  gradeHistoryCleared: fc.dictionary(fc.constantFrom("3", "4"), fc.integer({ min: 1, max: 5 })),
  misses: fc.array(miss, { maxLength: 3 }),
  misconceptionLog: fc.array(fc.record({ id: fc.constantFrom("m", "n"), objectiveId: fc.constant("a"), at: fc.integer({ min: 1, max: 3 }) }), { maxLength: 3 }),
  mocks: fc.array(sitting, { maxLength: 3 }),
  taught: fc.dictionary(fc.constantFrom("s", "t"), fc.integer({ min: 1, max: 5 })),
  introsHidden: fc.uniqueArray(fc.integer({ min: 1, max: 3 })),
  totalAnswered: fc.integer({ min: 0, max: 50 }),
  answersToday: fc.integer({ min: 0, max: 9 }),
  answersTodayDay: optional(fc.constantFrom(day(0), day(1))),
  resetAt: optional(fc.integer({ min: 1, max: 3 })),
}).map(({ timedAnswers, ...state }) => timedAnswers.reduce((s, [grade, correct, at]) => ({ ...s, ...autoGrade.recordAt(s, grade, correct, at) }), state))
  .chain((state) => fc.option(practised, { nil: {} }).map((run) => copy({ ...state, ...run })));

// What a device stores after a merge.
const merged = (a, b) => storage.normalize(merge(a, b));

describe("merging two copies of the progress", () => {
  it("gives the same result whichever copy is first", () => {
    fc.assert(fc.property(progress, progress, (a, b) => { expect(merged(a, b)).toEqual(merged(b, a)); }));
  });

  it("changes nothing when either copy is merged in again", () => {
    fc.assert(fc.property(progress, progress, (a, b) => {
      const once = merged(a, b);
      expect(merged(once, once)).toEqual(once);
      [a, b].forEach((x) => expect(["ahead", "same"]).toContain(versions.compare(once, x)));
    }));
  });

  it("comes to the same skills and histories in whatever order three devices sync", () => {
    const settled = ({ srs: cards, misses, misconceptionLog, mocks, taught, introsHidden, versions: held, changes, totalAnswered }) =>
      ({ cards, misses, misconceptionLog, mocks, taught, introsHidden, held, changes, totalAnswered });
    fc.assert(fc.property(progress, progress, progress, (a, b, c) => {
      expect(settled(merged(merged(a, b), c))).toEqual(settled(merged(a, merged(b, c))));
    }));
  });

  it("keeps what each device practised", () => {
    const base = copy({ srs: { a: answer(undefined, NOW - 90 * HOUR, true, ["term:x"]) } });
    const one = { ...base, srs: { ...base.srs, b: answer(undefined, NOW, true, ["term:y"]) } };
    const two = { ...base, srs: { a: answer(base.srs.a, NOW, false, ["term:z"]) } };
    const { a, b } = merged(one, two).srs;
    expect([a, b]).toEqual([srs.normalizeCard(two.srs.a), srs.normalizeCard(one.srs.b)]);
  });

  it("lets a miss stand over another device's right answer minutes later, but not the next day's", () => {
    const missed = answer(undefined, NOW, false, ["term:x"]);
    const kept = (hours) => merged(copy({ srs: { a: missed } }), copy({ srs: { a: answer(undefined, NOW + hours * HOUR, true, ["term:x"]) } })).srs.a;
    expect(kept(0.1)).toMatchObject({ streak: 0, lastSeen: NOW });
    expect(kept(0.1).items["term:x"]).toBeLessThan(0);
    expect(kept(20)).toMatchObject({ streak: 1 });
    expect(kept(20).items["term:x"]).toBeGreaterThan(0);
  });

  it("makes one streak of days shared out between devices, however long", () => {
    const long = copy({ lastDay: day(1), streak: 40, bestStreak: 40, daysPracticed: 40 });
    const today = copy({ lastDay: day(0), streak: 1, bestStreak: 1, daysPracticed: 1 });
    expect(merged(long, today)).toMatchObject({ lastDay: day(0), streak: 41, bestStreak: 41, daysPracticed: 41 });
    const gap = copy({ lastDay: day(3), streak: 5, bestStreak: 5, daysPracticed: 5 });
    expect(merged(gap, today)).toMatchObject({ streak: 1, bestStreak: 5 });
  });

  describe("the recent results at a grade", () => {
    const practise = (state, grade, answers) => answers.reduce((s, [at, correct]) => ({ ...s, ...autoGrade.recordAt(s, grade, correct, at) }), state);
    const full = Array.from({ length: autoGrade.WINDOW }, (_, i) => [NOW - (100 - i) * HOUR, true]);
    const base = practise(copy(), 4, full);

    it("are the latest from both devices when each has a full list", () => {
      const one = practise(base, 4, [[NOW - 3 * HOUR, false], [NOW - HOUR, false]]);
      const two = practise(base, 4, [[NOW - 2 * HOUR, true]]);
      const out = merged(one, two);
      expect(out.gradeHistory[4]).toEqual([...Array(17).fill(1), 0, 1, 0]);
      expect(out.gradeHistoryTimes[4].slice(-3)).toEqual([-(NOW - 3 * HOUR), NOW - 2 * HOUR, -(NOW - HOUR)]);
    });

    it("never lose a device's latest answers to another's older ones", () => {
      const answers = fc.array(fc.tuple(fc.integer({ min: 1, max: 60 }), fc.boolean()), { maxLength: 25 });
      fc.assert(fc.property(answers, answers, (x, y) => {
        // Odd minutes on one device and even ones on the other.
        const on = (list, odd) => practise(base, 4, [...new Map(list)].sort((p, q) => p[0] - q[0]).map(([m, ok]) => [NOW + (2 * m + odd) * 60000, ok]));
        const [a, b] = [on(x, 0), on(y, 1)];
        const all = [...new Set([...a.gradeHistoryTimes[4], ...b.gradeHistoryTimes[4]])].sort((p, q) => Math.abs(p) - Math.abs(q));
        expect(merged(a, b).gradeHistoryTimes[4]).toEqual(all.slice(-autoGrade.WINDOW));
      }));
    });

    it("come after any saved without times, which are taken from the copy saved last", () => {
      const untimed = (first, savedAt) => copy({ savedAt, gradeHistory: { 4: [first, ...Array(19).fill(1 - first)] } });
      expect(merged(untimed(1, 1), untimed(0, 2)).gradeHistory[4]).toEqual(untimed(0, 2).gradeHistory[4]);
      const since = practise(untimed(1, 1), 4, [[NOW, false], [NOW + 1, false]]);
      expect(merged(since, untimed(1, 9)).gradeHistory[4]).toEqual(since.gradeHistory[4]);
    });

    it("are not counted twice when one device's version doesn't keep times", () => {
      const few = practise(copy(), 4, full.slice(0, 8));
      const older = storage.normalize({ ...few, gradeHistory: autoGrade.record(few.gradeHistory, 4, false) });
      expect(merged(older, practise(few, 4, [[NOW, true]])).gradeHistory[4]).toHaveLength(9);
      const updated = practise(older, 4, [[NOW + 1, true]]);
      expect(merged(updated, practise(few, 4, [[NOW, true]])).gradeHistory[4]).toHaveLength(10);
    });

    it("stay cleared by a change of grade, and are kept through a change to another setting", () => {
      const cleared = { ...base, ...autoGrade.clearAt(base, 4, NOW), changes: { "setting:grade": 1 } };
      expect(merged(cleared, { ...base, changes: { "setting:grade": 1 } }).gradeHistory).toEqual({});
      expect(merged(cleared, practise(base, 4, [[NOW + 1, false]])).gradeHistory[4]).toEqual([0]);
      const aural = { ...base, changes: { "setting:grade": 1 } };
      expect(merged(aural, practise(base, 4, [[NOW, false]])).gradeHistory[4].at(-1)).toBe(0);
    });

    it("are told apart when both devices' clocks are behind the last answer", () => {
      const ahead = practise(copy(), 4, [[NOW + 24 * HOUR, true]]);
      const [one, two] = [[NOW + 137, false], [NOW + 512, true]].map((answer) => practise(ahead, 4, [answer]));
      expect(merged(one, two).gradeHistory[4]).toHaveLength(3);
    });

    it("lose their times once a version that doesn't keep them has added an answer", () => {
      const older = { ...base, gradeHistory: autoGrade.record(base.gradeHistory, 4, false) };
      expect(storage.normalize(older).gradeHistoryTimes).toEqual({});
      expect(storage.normalize(base).gradeHistoryTimes).toEqual(base.gradeHistoryTimes);
    });
  });

  it("keeps the later change to a setting or note, whatever was saved last", () => {
    const quiet = copy({ savedAt: 1, settings: { sound: false, grade: 6 }, changes: { "setting:sound": 1, "setting:grade": 2, "note:lab": 3 } });
    const busy = copy({ savedAt: 9, settings: { sound: true, theme: "dark" }, labNotes: { lab: { prediction: "up", observation: "" } }, changes: { "setting:theme": 1, "note:lab": 1 } });
    const { settings, labNotes } = merged(quiet, busy);
    expect(settings).toMatchObject({ sound: false, grade: 6, theme: "dark" });
    expect(labNotes).toEqual({});
  });

  it("keeps a change of theory grade on one device and of aural grade on the other", () => {
    const theory = copy({ savedAt: 9, settings: { grade: 6, auralGrade: 4 }, changes: { "setting:grade": 3 } });
    const aural = copy({ savedAt: 1, settings: { grade: 4, auralGrade: 1 }, changes: { "setting:auralGrade": 1 } });
    expect(merged(theory, aural).settings).toMatchObject({ grade: 6, auralGrade: 1 });
  });

  it("takes an aural grade from before it had a count of its own from the copy that changed grade last", () => {
    const initial = copy({ savedAt: 1, settings: { auralInitial: true }, changes: { "setting:grade": 2 } });
    const other = copy({ savedAt: 9, changes: { "setting:grade": 1 } });
    expect(merged(initial, other).settings.auralGrade).toBe(0);
  });

  it("does not take turning down a grade suggestion for a change of grade", () => {
    const moved = copy({ settings: { grade: 5 }, changes: { "setting:grade": 1 } });
    const dismissed = copy({ savedAt: 9, settings: { gradeSuggestionDismissed: { from: 4, to: 5 } }, changes: { "setting:gradeSuggestionDismissed": 2 } });
    expect(merged(moved, dismissed).settings).toMatchObject({ grade: 5, gradeSuggestionDismissed: { from: 4, to: 5 } });
  });

  it.each([
    ["an endless streak", { lastDay: day(0), streak: 1e17 }],
    ["a day that doesn't exist", { lastDay: "2026-99-99", practiceDays: ["2026-99-99"], streak: 3 }],
    ["counts too large to go on from", { versions: { x: Number.MAX_SAFE_INTEGER }, epoch: { n: Number.MAX_SAFE_INTEGER, id: "e" }, changes: { "setting:sound": 1e300 } }],
    ["a skill named like a built-in", { srs: { toString: { seen: 1 }, a: { items: { valueOf: 5 } } } }],
  ])("copes with %s in a damaged copy", (_, damage) => {
    const good = copy({ srs: { a: answer(undefined, NOW, true, ["term:x"]) } });
    const out = merged(copy(damage), good);
    expect(out.srs.a.seen).toBe(1);
    expect(out.streak).toBeLessThan(1e6);
    expect(versions.nextEpoch([out]).n).toBeLessThan(1e6);
  });

  it("deletes the answer log everywhere once one device turns it off", () => {
    const row = "10|2|a|100|";
    const on = (extra) => copy({ savedAt: 9, settings: { logAnswers: true }, answerLog: [row], ...extra });
    const off = copy({ savedAt: 1, settings: { logAnswers: false }, changes: { "setting:logAnswers": 2 } });
    expect(merged(on({ changes: { "setting:logAnswers": 1 } }), off)).toMatchObject({ settings: { logAnswers: false }, answerLog: [] });
    expect(merged(on(), on({ answerLog: ["11|2|b|0|"] })).answerLog).toEqual([row, "11|2|b|0|"]);
  });
});

describe("telling which copy holds the other's changes", () => {
  const at = (held, extra) => ({ versions: held, ...extra });

  it("compares by changes, not by clocks", () => {
    expect(versions.compare(at({ a: 2 }, { savedAt: 1 }), at({ a: 1 }, { savedAt: 9 }))).toBe("ahead");
    expect(versions.compare(at({ a: 1 }), at({ a: 1, b: 1 }))).toBe("behind");
    expect(versions.compare(at({ a: 2 }), at({ a: 1, b: 1 }))).toBe("diverged");
    expect(versions.compare(at({ a: 1 }, { savedAt: 1 }), at({ a: 1 }, { savedAt: 9 }))).toBe("same");
  });

  it("puts a higher epoch ahead of any changes", () => {
    expect(versions.compare(at({ a: 1 }, { epoch: { n: 1, id: "e" } }), at({ a: 9, b: 9 }))).toBe("ahead");
  });

  it("drops the oldest run only when the app opens again, so a full list doesn't diverge on every change", () => {
    let full = {};
    for (let i = 0; i < 1005; i++) full = versions.tick(full, `run-${i}`);
    expect(Object.keys(full)).toHaveLength(1000);
    const over = { "run-0": 1, ...full };
    expect(versions.compare(at(versions.tick(over, "run-1004")), at(over))).toBe("ahead");
  });

  it("finds two copies apart when all they share is progress from before changes were counted", () => {
    expect(versions.compare(at({ saved: 5, a: 1 }), at({ saved: 6 }))).toBe("diverged");
    expect(versions.compare(at({ saved: 5, a: 1 }), at({ saved: 5 }))).toBe("ahead");
  });
});
