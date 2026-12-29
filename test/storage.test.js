// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, it, expect } from "vitest";
import mergeProgress from "../src/core/merge-progress.js";
import { memoryStore } from "./memory-store.js";

const { storage, srs } = globalThis.MTT;

const card = { ...srs.defaultCard(), box: 3, seen: 4, correct: 3, evidence: 4, earned: 3 };
const progress = {
  stateVersion: 4,
  srs: { "notation.note.read": card },
  legacyTopicSrs: { "g1-notes": card },
  streak: 5, bestStreak: 7, daysPracticed: 9, totalAnswered: 42,
  settings: { sound: false, grade: 2 },
};

describe("storage - migration", () => {
  it("keeps what is saved in the current version, and fills in what it lacks", () => {
    const s = storage.migrate(progress);
    expect(s).toMatchObject({ stateVersion: storage.CURRENT_VERSION, streak: 5, bestStreak: 7, daysPracticed: 9, totalAnswered: 42 });
    expect(s.settings).toMatchObject({ grade: 2, sound: false, sessionLength: 10 });
    expect(s.legacyTopicSrs).toEqual({ "g1-notes": card });
    expect(storage.migrate(s)).toEqual(s);
  });

  it("runs each step from the version a copy was saved in up to the current one", () => {
    const steps = {
      4: ({ score, ...rest }) => ({ ...rest, points: score * 10 }),
      5: (old) => ({ ...old, points: [old.points] }),
      6: () => { throw new Error("a step past the current version"); },
    };
    const from = (data) => storage.upgrade(data, steps, 6);
    expect(from({ stateVersion: 4, score: 3, savedAt: 9 })).toEqual({ stateVersion: 6, points: [30], savedAt: 9 });
    expect(from({ stateVersion: 5, points: 7 })).toEqual({ stateVersion: 6, points: [7] });
    expect(from({ stateVersion: 6, points: [7] })).toEqual({ stateVersion: 6, points: [7] });
  });

  it("can bring every version from the oldest it accepts up to the current one", () => {
    for (let stateVersion = storage.OLDEST_VERSION; stateVersion <= storage.CURRENT_VERSION; stateVersion++) {
      expect(storage.upgrade({ stateVersion, srs: {} }).stateVersion).toBe(storage.CURRENT_VERSION);
    }
  });
});

describe("storage - load / save / corruption", () => {
  it("round-trips through a store", () => {
    const store = memoryStore();
    const s = storage.migrate(progress);
    expect(storage.save(s, store)).toBe(true);
    expect(storage.migrate(storage.readRaw(store))).toEqual(s);
  });

  it("falls back to defaults on corrupt JSON", () => {
    const store = memoryStore();
    store.setItem(storage.KEY, "{not valid json");
    expect(storage.readRaw(store)).toBeNull();
    expect(globalThis.MTT.state.create({ storage: store }).get().streak).toBe(0);
  });

  it("reads nothing when no storage is available", () => {
    expect(storage.readRaw({ getItem: () => { throw new Error("nope"); } })).toBeNull();
  });

  it("probe reports whether a store works", () => {
    expect(storage.probe(memoryStore())).toBe(true);
    expect(storage.probe({ setItem: () => { throw new Error("blocked"); } })).toBe(false);
  });
});

describe("storage - backup / restore", () => {
  it("keeps the mark of a skill confirmed before its items were counted through loading, merging and exporting", () => {
    const confirmed = { ...progress, versions: { a: 1 }, srs: { "notation.note.read": { ...card, confirmedBefore: true } } };
    const loaded = storage.migrate(confirmed);
    const other = storage.migrate({ ...progress, versions: { b: 1 }, srs: {} });
    const merged = storage.normalize(mergeProgress.merge(loaded, other));
    [loaded, merged, storage.importJSON(storage.exportJSON(merged)).state].forEach((s) =>
      expect(s.srs["notation.note.read"].confirmedBefore).toBe(true));
  });

  it("exports and re-imports state", () => {
    const s = storage.migrate(progress);
    expect(storage.importJSON(storage.exportJSON(s))).toEqual({ ok: true, state: s });
  });

  it.each([1, 2, 3])("refuses a backup from version %i, which is too old to read", (stateVersion) => {
    expect(storage.importJSON(JSON.stringify({ stateVersion, srs: {} }))).toEqual({ ok: false, error: storage.OLDER_VERSION_MESSAGE });
  });

  it("doesn't take another app's file for an old version of its own", () => {
    [{ stateVersion: 1 }, { srs: [] }, [1], "text", null].forEach((other) => expect(storage.isFromOlderVersion(other)).toBe(false));
    expect(storage.isFromOlderVersion({ srs: {} })).toBe(true);
  });

  it("adds empty per-lab notes to current state", () => {
    const migrated = storage.migrate({ stateVersion: 4, srs: {} });
    expect(migrated.labNotes).toEqual({});
  });

  it("rejects invalid JSON with a clear message", () => {
    const result = storage.importJSON("not json at all");
    expect(result.ok).toBe(false);
    expect(result.error).toMatch(/JSON/);
  });

  it("rejects a JSON file that isn't saved progress", () => {
    const result = storage.importJSON(JSON.stringify({ hello: "world" }));
    expect(result.ok).toBe(false);
    expect(result.error).toMatch(/saved progress/);
  });

  it("normalize repairs out-of-range settings", () => {
    const s = storage.normalize({ settings: { grade: 99, gradeChosen: "yes" } });
    expect(s.settings).toMatchObject({ grade: 4, gradeChosen: false });
  });

  it("normalize keeps a clean, bounded per-grade results history", () => {
    const long = Array(30).fill(1);
    const h = storage.normalize({ gradeHistory: { 2: [1, 0, "1", 2], 3: long, 9: [1], x: [1], 4: "1" } }).gradeHistory;
    expect(h).toEqual({ 2: [1, 0, 0, 0], 3: long.slice(-globalThis.MTT.autoGrade.WINDOW) });
    expect(storage.normalize({ gradeHistory: [1] }).gradeHistory).toEqual({});
  });

  it.each([
    ["follows the theory grade of a save without one", { grade: 6, gradeChosen: true }, 6],
    ["is Initial Grade for a save that chose it", { grade: 6, gradeChosen: true, auralInitial: true }, 0],
    ["is kept, whatever the theory grade", { grade: 6, gradeChosen: true, auralGrade: 2, auralInitial: true }, 2],
    ["is repaired when out of range", { grade: 6, gradeChosen: true, auralGrade: 9 }, 6],
    ["is not set before a grade is chosen", { grade: 4 }, null],
  ])("the aural grade %s", (_name, settings, expected) => {
    const s = storage.normalize({ settings });
    expect(s.settings.auralGrade).toBe(expected);
    expect(s.settings).not.toHaveProperty("auralInitial");
  });

  it("automatic grading defaults on and is coerced to a boolean", () => {
    expect(storage.normalize({}).settings.autoGrade).toBe(true);
    expect(storage.normalize({ settings: { autoGrade: false } }).settings.autoGrade).toBe(false);
    expect(storage.normalize({ settings: { autoGrade: "no" } }).settings.autoGrade).toBe(true);
  });

  it("normalize keeps a well-formed declined grade suggestion and drops anything else", () => {
    expect(storage.normalize({ settings: { gradeSuggestionDismissed: { from: 4, to: 5, x: 1 } } }).settings.gradeSuggestionDismissed)
      .toEqual({ from: 4, to: 5 });
    [{ from: 9, to: 1 }, { from: "4", to: 5 }, "4>5", 45, {}].forEach((bad) => {
      expect(storage.normalize({ settings: { gradeSuggestionDismissed: bad } }).settings.gradeSuggestionDismissed).toBeNull();
    });
    expect(storage.normalize({}).settings.gradeSuggestionDismissed).toBeNull();
  });
});

describe("storage - untrusted progress files", () => {
  const S = globalThis.MTT.storage;
  const payload = "<img src=x onerror=alert(1)>";

  it("coerces counters and miss fields that the views interpolate", () => {
    const s = S.normalize({
      streak: payload, bestStreak: -3, daysPracticed: 2.7, totalAnswered: "12",
      lastDay: payload, misses: [{ grade: payload, prompt: 5 }, "junk"], srs: { x: { box: payload, seen: "9" } },
    });
    expect(s.streak).toBe(0);
    expect(s.bestStreak).toBe(0);
    expect(s.daysPracticed).toBe(2);
    expect(s.totalAnswered).toBe(0);
    expect(s.lastDay).toBeNull();
    expect(s.misses).toHaveLength(1);
    expect(s.misses[0].grade).toBeNull();
    expect(s.misses[0].prompt).toBe("5");
    expect(s.srs.x.box).toBe(0);
    expect(s.srs.x.seen).toBe(0);
  });

  it("caps an imported misses list at the in-app history length", () => {
    const misses = Array.from({ length: 500 }, (_, i) => ({ prompt: "q" + i }));
    const s = S.normalize({ misses });
    expect(s.misses).toHaveLength(S.MISS_LOG_MAX);
    expect(s.misses[0].prompt).toBe("q0");
  });

  it("keeps a miss's staves only as plain, bounded specs", () => {
    const spec = { clef: "treble", notes: [{ letter: "C", accidental: 0, octave: 4 }] };
    const huge = { clef: "treble", label: "x".repeat(30000) };
    const [m] = S.normalize({ misses: [{ staves: [spec, "junk", huge, spec, spec], attempt: payload }] }).misses;
    expect(m.staves).toEqual([spec, spec, spec]);
    expect(m.attempt).toBeNull();
    expect(S.normalize({ misses: [{ staves: "junk", attempt: spec }] }).misses[0]).toMatchObject({ staves: [], attempt: spec });
  });

  it("drops a miss's staves that hold a number too large to draw", () => {
    const note = (extra) => ({ clef: "treble", notes: [{ letter: "C", accidental: 0, octave: 4, ...extra }] });
    const kept = [note({ tremoloPair: 3, dots: 2 }), { ...note({ at: 322560 }), multiRest: 9, tuplets: [[0, 2]] }];
    const dropped = [note({ tremoloPair: 1e10 }), note({ tremoloPair: "1e10" }), note({ octave: 1e6 }), { ...note(), tuplets: [[0, 1e10]] }];
    kept.forEach((spec) => expect(S.normalize({ misses: [{ staves: [spec], attempt: spec }] }).misses[0]).toMatchObject({ staves: [spec], attempt: spec }));
    dropped.forEach((spec) => expect(S.normalize({ misses: [{ prompt: "q", staves: [spec], attempt: spec }] }).misses[0]).toMatchObject({ prompt: "q", staves: [], attempt: null }));
  });

  it("keeps only well-formed misconception log entries", () => {
    const s = S.normalize({ misconceptionLog: [{ id: "dot-ignored", objectiveId: 7, at: "x" }, { id: "" }, "junk", null] });
    expect(s.misconceptionLog).toEqual([{ id: "dot-ignored", objectiveId: "7", at: null }]);
    expect(S.normalize({ misconceptionLog: "junk" }).misconceptionLog).toEqual([]);
    const long = Array.from({ length: 100 }, () => ({ id: "dot-ignored" }));
    expect(S.normalize({ misconceptionLog: long }).misconceptionLog).toHaveLength(S.MISCONCEPTION_LOG_MAX);
  });

  it("drops __proto__ keys instead of replacing the state's prototype", () => {
    const r = S.importJSON('{"stateVersion":4,"srs":{},"__proto__":{"polluted":true},"settings":{"__proto__":{"polluted":true}}}');
    expect(r.ok).toBe(true);
    expect(Object.getPrototypeOf(r.state)).toBe(Object.prototype);
    expect(r.state.polluted).toBeUndefined();
    expect(r.state.settings.polluted).toBeUndefined();
  });

  it("refuses a backup written by a newer version", () => {
    const r = S.importJSON(JSON.stringify({ stateVersion: S.CURRENT_VERSION + 1, srs: {} }));
    expect(r.ok).toBe(false);
    expect(r.error).toMatch(/newer version/);
  });
});
