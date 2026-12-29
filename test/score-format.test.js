// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
// The notation that content/score-reading.js reads and content/score-printing.js prints.
import { describe, it, expect } from "vitest";
import N from "../src/notation.js";
import RM from "../src/rhythm-model.js";
import printing from "../src/content/score-printing.js";
import reading from "../src/content/score-reading.js";

const CROTCHET = RM.TICKS_PER_CROTCHET;
const extract = (music, more = {}) => ({ metre: "4/4", staves: [{ name: "Piano", clef: "treble", key: 0, music }], ...more });
const read = (music, more) => reading.read(extract(music, more));
const line = (music) => read(music).parts[0].line;
const heard = (music) => reading.heard(read(music)).map(({ at, ticks, midi }) => [at / CROTCHET, ticks / CROTCHET, midi]);
const stave = (music, line_ = 0) => printing.systems(read(music))[line_].staves[0];

describe("a written part", () => {
  it("keeps each tuplet in the time it fills", () => {
    const events = line("C4/8:3 D4/8:3 E4/8:3 F4/q G4/h");
    expect(events.map((e) => e.at / CROTCHET)).toEqual([0, 1 / 3, 2 / 3, 1, 2].map((x) => expect.closeTo(x, 5)));
    expect(stave("C4/8:3 D4/8:3 E4/8:3 F4/q G4/h").tuplets).toHaveLength(1);
  });

  it("holds the notes of two voices on a stave apart", () => {
    const { voices } = read("C5/h D5/h ; E4/w | F5/w").parts[0];
    expect(voices.map((v) => v.filter((e) => e.notes.length).map((e) => e.notes[0].letter))).toEqual([["C", "D", "F"], ["E"]]);
    expect(stave("C5/h D5/h ; E4/w | F5/w").voices).toHaveLength(2);
  });

  it("sounds a tied note once, and a note tied from before the passage not at all", () => {
    expect(heard("C4/h~ C4/h | =D4/h E4/h")).toEqual([[0, 4, 60], [6, 2, 64]]);
  });

  it("changes clef where the edition does, without moving the notes heard", () => {
    expect(line("C4/h clef:bass C3/h")[1].clef).toBe("bass");
    expect(heard("C4/h clef:bass C3/h").map(([, , midi]) => midi)).toEqual([60, 48]);
  });

  it("leaves grace notes out of the time", () => {
    const events = line("D4,E4&F4/q G4/h.");
    expect(events[0].graces.map((g) => g[0].letter)).toEqual(["D", "E"]);
    expect(events[1].at).toBe(CROTCHET);
  });
});

describe("a slur", () => {
  const slurs = (music) => reading.slurs(line(music));

  it("joins the notes it opens and closes on, one inside another too", () => {
    expect(slurs("C4/q( D4/q E4/q) F4/q")).toEqual([[0, 2]]);
    expect(slurs("C4/q( D4/q( E4/q) F4/q)")).toEqual([[1, 2], [0, 3]]);
    expect(slurs("C4/q( D4/q)( E4/q) F4/q")).toEqual([[0, 1], [1, 2]]);
  });

  it("is open where it comes from before the passage, or goes on after it", () => {
    expect(slurs("C4/q D4/q) E4/q F4/q(")).toEqual([[null, 1], [3, null]]);
  });

  it("carries over from one line of the score to the next", () => {
    const music = "C4/q D4/q E4/q F4/q | G4/q F4/q E4/q D4/q | C4/q D4/q E4/q F4/q | G4/q F4/q E4/q D4/q( | C4/q) D4/q E4/q F4/q | C4/w";
    const systems = printing.systems(read(music)).map(({ staves }) => staves[0]);
    const [before, after] = [systems.findIndex((s) => s.slurs.some(([, b]) => b === null)), systems.findIndex((s) => s.slurs.some(([a]) => a === null))];
    expect(before).toBeGreaterThanOrEqual(0);
    expect(after).toBe(before + 1);
    expect(N.describe(systems[before])).toContain("to the next line");
    expect(N.describe(systems[after])).toContain("from the line before");
  });

  it("is cut to the columns of a line, as a hairpin is", () => {
    expect(N.clipSpans([[3, 6, "dim"]], 2, 4)).toEqual([[1, null, "dim"]]);
    expect(N.clipSpans([[0, 2], [3, 6], [null, 1], [5, null]], 2, 4)).toEqual([[null, 0], [1, null]]);
  });
});

describe("a hairpin", () => {
  const hairpins = (music) => reading.hairpins(line(music));

  it("runs to its end, or to the next dynamic", () => {
    expect(hairpins("C4/q< D4/q E4/q| F4/q")).toEqual([[0, 2, "cresc"]]);
    expect(hairpins("C4/q> D4/q E4/q{p} F4/q")).toEqual([[0, 2, "dim"]]);
    expect(hairpins("C4/q< D4/q E4/q|> F4/q|")).toEqual([[0, 2, "cresc"], [2, 3, "dim"]]);
  });

  it("goes on past the passage, or to the next line of the score", () => {
    expect(hairpins("C4/q D4/q E4/q< F4/q")).toEqual([[2, null, "cresc"]]);
    const bars = Array.from({ length: 8 }, (_, i) => (i === 3 ? "C4/q D4/q E4/q< F4/q" : i === 4 ? "G4/q| F4/q E4/q D4/q" : "C4/q D4/q E4/q F4/q"));
    const lines = printing.systems(read(bars.join(" | "))).flatMap(({ staves }) => staves[0].hairpins);
    expect(lines).toEqual([[expect.any(Number), null, "cresc"], [null, 0, "cresc"]]);
  });
});
