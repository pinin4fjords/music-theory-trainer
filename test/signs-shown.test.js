// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
// A question about a sign prints the sign, unless that would give its answer away.
import { describe, expect, it } from "vitest";
import { families } from "./question-families.js";

const { content, notation: N, rng } = globalThis.MTT;
const DRAWS = 120;
const written = families(content.grades).map((f) => /** @type {const} */ ([f.id, f.topic]));
const draw = (id, topic) => {
  const r = rng.create("signs-shown");
  return Array.from({ length: DRAWS }, () => topic.questions.forObjective(id, r)).filter((q) => q.choices);
};
const printsSign = (html) => /music-glyph|dynamic-mark/.test(html) || N.isStaffHTML(html);
const NAMES_A_SIGN = /^(?:(?:double )?(?:sharp|flat)|natural|\w+ clef|[pmfrsz]+ \(.*\))$/;

describe("a question about signs", () => {
  it.each(written)("shows each sign it offers: %s", (id, topic) => {
    for (const q of draw(id, topic)) {
      const offersSigns = /\bWhich sign\b/.test(N.plainText(q.prompt, true));
      for (const c of q.choices) {
        if (c === "no sign" || !(offersSigns || NAMES_A_SIGN.test(N.plainText(c, true)))) continue;
        expect(printsSign(N.choiceHTML(c)), `${q.prompt}: ${c}`).toBe(true);
      }
    }
  });

  it.each(written)("does not print beside a name the sign it asks the name of: %s", (id, topic) => {
    for (const q of draw(id, topic)) {
      const ask = N.plainText(q.prompt, true);
      if (/this sign|the sign marked/.test(ask)) q.choices.forEach((c) => expect(printsSign(N.choiceHTML(c)), ask).toBe(false));
      if (q.choices.every((c) => / clef$/.test(N.plainText(c)))) N.staffSpecs(q.prompt).forEach((spec) => expect(spec.hideClef, ask).toBe(true));
    }
  });

  it("shows the sign of each ornament to choose for notes written out", () => {
    const [id, topic] = written.find(([name]) => name === "terminology.ornaments.sign");
    draw(id, topic).forEach((q) => q.choices.forEach((c) => expect(c).toContain("music-glyph-sign")));
  });
});
