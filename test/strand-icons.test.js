// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, it, expect } from "vitest";
import icons from "../src/ui/icons.js";
import strands from "../src/core/strands.js";

describe("strand icons", () => {
  it("has a drawing for every strand, and none left over", () => {
    const ids = [...strands.THEORY, ...strands.AURAL].map((strand) => strand.id);
    expect(Object.keys(icons.STRAND_ICONS).sort()).toEqual(ids.sort());
    ids.forEach((id) => expect(icons.strandIconHtml(id), id).toMatch(/<(path|circle|rect)/));
  });
});
