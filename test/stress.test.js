// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from "vitest";
import lessonExamples from "../src/content/lesson-examples.js";
import stress from "../src/content/stress.js";

const quavers = (beats, count) => Array.from({ length: count }, (_, i) => stress.at(beats, i / 2));

describe("the stress of a bar", () => {
  it("follows beats of any length, bar after bar", () => {
    expect(quavers([2, 2], 5)).toEqual(["bar", "off", "beat", "off", "bar"]);
    expect(quavers([3, 2], 6)).toEqual(["bar", "off", "off", "beat", "off", "bar"]);
  });

  it("is medium on the third beat of four", () => {
    expect([0, 1, 2, 3].map((at) => stress.at([2, 2, 2, 2], at))).toEqual(["bar", "beat", "medium", "beat"]);
  });

  it("counts back to an upbeat", () => {
    expect(stress.at([2, 2, 2], -1)).toBe("beat");
  });
});

describe("the time signature lessons", () => {
  const { EXAMPLES } = lessonExamples;
  const timed = ["g1-time", "g2-time", "g3-compound", "g3-upbeat", "g3-melody", "g5-irregular"].map((id) => EXAMPLES[id][0]).concat(EXAMPLES["g3-compound"][1]);

  it.each(timed.map((x) => [x.caption, x]))("%s: sounds its beats in the bass", (_caption, { spec, sound }) => {
    const [upper, lower] = spec.staves;
    expect([upper.timeSignature, lower.clef]).toEqual([lower.timeSignature, "bass"]);
    const levels = new Set(sound.map(({ vel }) => vel));
    expect(levels.size).toBeGreaterThan(1);
  });

  it("makes 3+2 and 2+3 sound different", () => {
    const chords = EXAMPLES["g5-irregular"][0].sound.filter(({ notes }) => notes.length > 1).map(({ at }) => at);
    expect(chords).toEqual([1.5, 3.5]);
  });
});
