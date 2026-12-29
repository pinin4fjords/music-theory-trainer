// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from "vitest";
import melodyLines from "../src/content/melody-lines.js";
import RM from "../src/rhythm-model.js";

const { rng } = globalThis.MTT;

describe("rhythms for a melody and for a second part", () => {
  it.each(Object.keys(melodyLines.METRES))("fill each bar of %s and show its beats", (timeSignature) => {
    const r = rng.create(timeSignature);
    for (let n = 0; n < 200; n++) {
      const first = [0, 4].flatMap((from) => melodyLines.plan(r, timeSignature, from));
      [first, melodyLines.otherRhythms(r, timeSignature, first)].forEach((slots) => {
        const events = slots.flatMap(({ rhythm }) => rhythm.map((value) => ({ ...value, notes: [] })));
        const model = { timeSignature, events, barlines: RM.expectedBarlines({ timeSignature, events }), tuplets: [] };
        expect(RM.checkBarTotals(model).message).toBe("");
        expect(RM.checkGrouping(model).message).toBe("");
      });
    }
  });
});
