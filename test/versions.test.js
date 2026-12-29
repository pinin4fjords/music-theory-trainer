// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from "vitest";
import versions from "../src/core/versions.js";

const HIGHEST = 2 ** 50 - 1;
const at = (n, id) => ({ epoch: { n, id } });

describe("choosing one copy over the others", () => {
  it.each([
    ["no epoch", [{}]],
    ["ordinary epochs", [at(5, "rz"), at(3, "ra")]],
    ["the highest number", [at(HIGHEST, "zzz"), at(5, "r")]],
    ["the highest number twice", [at(HIGHEST, "b"), at(HIGHEST, "zzz"), at(HIGHEST, "")]],
    ["one below the highest", [at(HIGHEST - 1, "zzz")]],
  ])("beats copies with %s, and can be beaten in turn", (_, copies) => {
    const chosen = versions.normalize({ epoch: versions.nextEpoch(copies) });
    copies.forEach((copy) => expect(versions.compare(chosen, copy)).toBe("ahead"));
    expect(versions.compare({ epoch: versions.nextEpoch([chosen]) }, chosen)).toBe("ahead");
  });

  it("goes on counting a setting's changes at the highest count", () => {
    const changes = { "setting:sound": versions.nextChange({ "setting:sound": HIGHEST }) };
    expect(versions.normalize({ changes }).changes).toEqual(changes);
  });
});
