// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
// Music heard once can be followed: how fast it goes, how long it lasts, and how its notes are
// joined or detached.
import { afterEach, describe, expect, it, vi } from "vitest";
import excerpts from "../src/content/aural/excerpts.js";
import auralHelpers from "../src/content/aural/helpers.js";
import performance from "../src/content/aural/performance.js";
import stimulus from "../src/content/aural/stimulus.js";

const { audio, content, rng } = globalThis.MTT;
await excerpts.load();

const objectives = content.auralGrades.flatMap((g) => g.topics).flatMap((t) => t.objectives.map((o) => [o.id, t]));
const MUSIC = objectives.filter(([id]) => /^aural-(features|harmony\.(cadence\.|modulation)|rhythm\.(pulse|metre))/.test(id));

afterEach(() => vi.restoreAllMocks());

describe("the music of every listening question", () => {
  it.each(MUSIC)("%s: can be followed", (id, topic) => {
    const events = vi.spyOn(audio, "events").mockImplementation(() => {});
    for (let i = 0; i < 60; i++) {
      const q = topic.questions.forObjective(id, rng.create(`pace-${i}`));
      events.mockClear();
      (q.audio || q.micTask.playFn)();
      const [list] = events.mock.calls[0];
      const seconds = performance.end(list);
      const where = `${i}: ${q.meta.stimulus.excerptId || "composed"}`;
      expect(seconds, where).toBeGreaterThanOrEqual(3.49);
      expect(new Set(list.map((e) => e.at)).size / seconds, where).toBeLessThanOrEqual(8.5);
    }
  });
});

describe("a real piece", () => {
  const DRAWS = 600;
  const MOST = 0.035;
  it.each(objectives.filter(([id]) => /^aural-(features|harmony\.(cadence\.|modulation)|rhythm\.(pulse|metre))/.test(id)))("%s: does not come round often enough to be known by", (id, topic) => {
    const heard = {};
    for (let i = 0; i < DRAWS; i++) {
      const { excerptId } = topic.questions.forObjective(id, rng.create(`round-${i}`)).meta.stimulus;
      if (excerptId) heard[excerpts.byId(excerptId).provenance.file] = (heard[excerpts.byId(excerptId).provenance.file] || 0) + 1;
    }
    expect(Math.max(0, ...Object.values(heard)) / DRAWS).toBeLessThanOrEqual(MOST);
  });
});

describe("the speed of a performance", () => {
  const note = { at: 0, beats: 6, notes: [60] };

  it("is in crotchets a minute, in simple and compound time alike", () => {
    const length = (score) => performance.end(performance.render({ ...score, events: [note] }, { tempo: { bpm: 90 } }));
    expect(length({ beatsPerBar: 2, beatUnit: 1.5 })).toBeCloseTo(4);
    expect(length({ beatsPerBar: 3, beatUnit: 1 })).toBeCloseTo(4);
  });

  it("is never faster than the score's own", () => {
    for (const ex of excerpts.matching("metre")) {
      expect(excerpts.speed(ex), ex.id).toBeLessThanOrEqual(ex.tempo.bpm);
      expect(excerpts.speed(ex, true), ex.id).toBeLessThanOrEqual(excerpts.speed(ex));
    }
  });
});

describe("staccato", () => {
  it("holds a long note, so that the music does not stop under it", () => {
    const [held] = performance.render({ beatsPerBar: 4, events: [{ at: 0, beats: 4, notes: [60] }] }, { tempo: { bpm: 60 }, articulation: "staccato" });
    expect(held.beats * held.sound).toBeGreaterThan(2);
  });

  it("leaves a silence after every note, in the accompaniment as in the tune", () => {
    for (let i = 0; i < 20; i++) {
      const { score } = stimulus.phrase(rng.create(`staccato-${i}`), {});
      for (const e of performance.render(score, { tempo: { bpm: 80 }, articulation: "staccato" })) {
        expect(e.sound).toBeLessThanOrEqual(0.6);
        if (e.beats < 1) expect(e.beats * e.sound).toBeLessThanOrEqual(0.2);
      }
    }
  });
});

// What a clapping task waits beyond the end of its two-bar tune.
const RESPOND_MARGIN_MS = 350;

describe("the count-in", () => {
  it.each(objectives.filter(([id]) => /clap-metre|aural-rhythm\.echo/.test(id)))("%s: gives the beat of the tune for two bars", (id, topic) => {
    for (let i = 0; i < 60; i++) {
      const { lead, micTask } = topic.questions.forObjective(id, rng.create(`count-${i}`));
      const { list, ms } = auralHelpers.leadSound(lead);
      expect(list.every((e) => e.click)).toBe(true);
      const tuneMs = micTask.autoPlayAndRespondMs - RESPOND_MARGIN_MS;
      expect(Math.abs(ms - tuneMs), `${i}: ${ms} against ${tuneMs}`).toBeLessThan(5);
    }
  });

  it("has no pitch, and keeps its place after the chord and the note", () => {
    const { list, ms } = auralHelpers.leadSound({ chord: [60, 64, 67], note: 60, beats: 8, beatSec: 0.5 });
    const [chord, start, ...count] = list;
    expect([chord.notes, start.notes]).toEqual([[60, 64, 67], [60]]);
    expect(count).toHaveLength(8);
    count.forEach((e) => expect(e).toMatchObject({ notes: [], click: true }));
    expect(count[0].vel).toBeGreaterThan(count[1].vel);
    expect(count[4].vel).toBe(count[0].vel);
    expect(count[7].at + 0.5).toBeCloseTo(ms / 1000);
  });
});
