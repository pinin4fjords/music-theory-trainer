// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from "vitest";
import staffDisplay from "../src/staff-display.js";

const { bendPath } = staffDisplay;
const up = (x, y) => [x, y - x];

describe("bending a path", () => {
  it("cuts a long line into pieces that can follow a curve", () => {
    expect(bendPath("M0 10L12 10", up)).toBe("M0 10L6 4L12 -2");
  });
  it("closes a shape along a bent line", () => {
    expect(bendPath("M0 0L12 0Z", up)).toBe("M0 0L6 -6L12 -12L6 -6L0 0Z");
  });
  it("moves every point of a curve", () => {
    expect(bendPath("M0 0C1 5 2 5 3 0Q4 4 5 5", up)).toBe("M0 0C1 4 2 3 3 -3Q4 0 5 0");
  });
  it("refuses a command it cannot bend", () => {
    expect(() => bendPath("M0 0A5 5 0 0 1 10 10", up)).toThrow(/command A/);
  });
});
