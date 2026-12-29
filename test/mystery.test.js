// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, it, expect } from "vitest";
import auralData from "../src/content/aural/data.js";
import mystery from "../src/content/mystery.js";
import excerpts from "../src/content/aural/excerpts.js";

const all = excerpts.matching("period");
const dayAt = (i) => new Date(Date.UTC(2026, 11, 25 + i)).toISOString().slice(0, 10);
const pieces = Array.from({ length: 80 }, (_, i) => mystery.pieceFor(dayAt(i), all));

describe("the daily mystery piece", () => {
  it("is the same all day, and for everyone", () => {
    expect(mystery.pieceFor("2026-12-25", all)).toBe(pieces[0]);
    expect(mystery.pieceFor("2026-12-25", all.slice())).toBe(pieces[0]);
  });

  it("brings a different work every day for eighty days", () => {
    expect(new Set(pieces.map((p) => `${p.composer} ${p.work}`)).size).toBe(pieces.length);
  });

  it("draws equally on every period", () => {
    for (const period of auralData.PERIODS) expect(pieces.filter((p) => p.facts.period.name === period).length).toBe(20);
  });

  it("lasts long enough to judge, in more than one part", () => {
    for (const piece of pieces) {
      const events = excerpts.events(piece);
      const beats = Math.max(...events.map((e) => e.at + e.beats)) / piece.beatUnit;
      expect(beats * 60 / piece.tempo.bpm, piece.id).toBeGreaterThanOrEqual(6);
      expect(new Set(events.map((e) => e.voice)).size, piece.id).toBeGreaterThan(1);
    }
  });

  it("has clues that are true and never name the period or composer", () => {
    for (const piece of pieces) {
      const clues = mystery.clues(piece);
      expect(clues.length, piece.id).toBeGreaterThanOrEqual(2);
      expect(clues.at(-1)).toBe(`The composer lived from ${piece.lifespan.split("-").join(" to ")}.`);
      expect(clues.join(" ")).not.toMatch(/undefined|NaN/);
      expect(clues.join(" ")).not.toContain(piece.facts.period.name);
      expect(clues.join(" ")).not.toContain(piece.composer);
    }
  });
});
