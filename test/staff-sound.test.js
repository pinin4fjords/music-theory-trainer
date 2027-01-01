// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from "vitest";
import staffSound from "../src/staff-sound.js";
import M from "../src/music.js";

const note = (letter, duration, octave = 4) => ({ ...M.spelled(letter, 0, octave), duration });
const rest = (duration) => ({ ...note("B", duration), rest: true });
const timing = (spec) => staffSound.soundOf(spec).map(({ at, beats }) => [at, beats]);

describe("staff sound", () => {
  it.each([["C", 4], ["C|", 4], ["4/4", 4], ["3/4", 3]])("a whole-bar rest under %s lasts the bar", (timeSignature, bar) => {
    expect(timing({ timeSignature, barlines: [0], notes: [rest("w"), note("C", "q")] })).toEqual([[bar, 1]]);
  });

  it("squeezes a lower voice's tuplet, and leaves the first voice's to the first voice", () => {
    const triplet = ["C", "D", "E"].map((letter) => note(letter, "8"));
    const third = expect.closeTo(1 / 3);
    const squeezed = [[0, third], [third, third], [expect.closeTo(2 / 3), third], [1, 1]];
    const plain = [[0, 1], [1, 1]];
    const voices = [[note("G", "q"), note("G", "q")], [...triplet, note("C", "q")]];
    expect(timing({ voices, barlines: [], lower: [{ barlines: [], tuplets: [[0, 2, 2]] }] })).toEqual([...plain, ...squeezed]);
    expect(timing({ voices: [voices[1], voices[0]], barlines: [], tuplets: [[0, 2, 2]], lower: [{ barlines: [] }] })).toEqual([...squeezed, ...plain]);
  });

  it("cuts staccato notes short, less so within a slur, and leaves the rest whole", () => {
    const signed = (articulation) => ({ ...note("C", "q"), articulation });
    const notes = [note("C", "q"), signed("staccato"), signed(["accent", "staccato"]), signed("staccatissimo"), signed("tenuto"), signed("staccato"), signed("staccato")];
    const sounding = staffSound.soundOf({ notes, slurs: [[5, 6]] }).map((e) => e.sound);
    expect(sounding).toEqual([undefined, 0.4, 0.4, 0.25, undefined, 0.7, 0.7]);
  });

  it("joins every note of a slur to the next, and not the last", () => {
    const notes = ["C", "D", "E", "F"].map((letter) => note(letter, "q"));
    expect(staffSound.soundOf({ notes, slurs: [[0, 2]] }).map((e) => e.sound)).toEqual([1, 1, undefined, undefined]);
    expect(staffSound.soundOf({ notes, slurs: [[2, null]] }).map((e) => e.sound)).toEqual([undefined, undefined, 1, 1]);
  });

  it("finds a lower voice's whole-bar rest by that voice's bar lines", () => {
    const voices = [["C", "D", "E", "F"].map((letter) => note(letter, "q", 5)), [rest("w"), note("C", "q")]];
    expect(timing({ timeSignature: "3/4", voices, barlines: [2], lower: [{ barlines: [0] }] }).pop()).toEqual([3, 1]);
  });
});
