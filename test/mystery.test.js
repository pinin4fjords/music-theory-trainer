import { describe, it, expect } from "vitest";
import mystery from "../src/core/mystery.js";
import excerpts from "../src/content/aural/excerpts.js";

const all = excerpts.matching("period");
const dayAt = (i) => new Date(Date.UTC(2026, 11, 25 + i)).toISOString().slice(0, 10);
const pieces = Array.from({ length: 120 }, (_, i) => mystery.pieceFor(dayAt(i), all));

describe("the daily mystery piece", () => {
  it("is the same all day, and for everyone", () => {
    expect(mystery.pieceFor("2026-12-25", all)).toBe(pieces[0]);
    expect(mystery.pieceFor("2026-12-25", all.slice())).toBe(pieces[0]);
  });

  it("changes every day without coming back for four months", () => {
    expect(new Set(pieces.map((p) => p.id)).size).toBe(pieces.length);
  });

  it("draws equally on every period", () => {
    for (const period of mystery.PERIODS) expect(pieces.filter((p) => p.facts.period.name === period).length).toBe(30);
  });

  it("has clues that are true and never name the period or composer", () => {
    for (const piece of pieces) {
      const clues = mystery.clues(piece);
      expect(clues.length, piece.id).toBeGreaterThanOrEqual(2);
      expect(clues.at(-1)).toBe(`The composer was born in ${piece.lifespan.split("-")[0]}.`);
      expect(clues.join(" ")).not.toMatch(/undefined|NaN/);
      expect(clues.join(" ")).not.toContain(piece.facts.period.name);
      expect(clues.join(" ")).not.toContain(piece.composer);
      if (piece.facts.tonality) expect(clues[0]).toContain(piece.facts.tonality);
    }
  });
});
