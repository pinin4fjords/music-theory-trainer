// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from "vitest";
import streakNotes from "../src/ui/streak-notes.js";

describe("a streak in notes", () => {
  it.each([
    [1, [[1]]], [2, [[1, 1]]], [3, [[2, 1]]], [4, [[2, 1, 1]]], [5, [[4, 1]]], [6, [[4, 1, 1]]], [7, [[4, 2, 1]]],
    [8, [[4, 2, 1, 1]]], [9, [[8], [1]]], [32, [[8], [8], [8], [4, 2, 1, 1]]],
  ])("day %i", (days, bars) => {
    expect(streakNotes.bars(days)).toEqual({ number: 1, bars });
  });

  it("adds up to the days, counting the bars before those shown", () => {
    for (let days = 1; days <= 400; days++) {
      const { number, bars } = streakNotes.bars(days);
      expect((number - 1) * 8 + bars.flat().reduce((a, b) => a + b)).toBe(days);
      expect(bars.length).toBeLessThanOrEqual(4);
    }
  });
});
