// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
// Comments on an ending name what is there, and call only a wrong bar a mistake.
import { describe, it, expect } from "vitest";
import endingNotes from "../src/core/ending-notes.js";
import tunes from "../src/content/tunes.js";

const { music: M, rng } = globalThis.MTT;

const spell = (name) => M.parseSpelled(name.slice(0, -1), Number(name.at(-1)));

// "G4 A4 | F#4 G4:h" in 4/4 crotchets unless a value is given; "r" is a rest.
function model(text, timeSignature = "4/4") {
  const events = [];
  const barlines = [];
  text.split(" ").forEach((word) => {
    if (word === "|") { barlines.push(events.length - 1); return; }
    const [pitch, duration = "q"] = word.split(":");
    const rest = pitch === "r";
    events.push({ notes: [spell(rest ? "B4" : pitch)], duration, dots: 0, rest, tie: false });
  });
  return { timeSignature, events, barlines, beams: [], tuplets: [] };
}
const on = (text, { key = "G", mode = "major", lead = "A4" } = {}) => endingNotes.notesOn({ model: model(text), bars: 2, lead: spell(lead), key, mode });
const texts = (...args) => on(...args).map((n) => n.text).join(" ");

describe("notes on an ending", () => {
  it("praises a close through the leading note to the key note", () => {
    const notes = on("G4 A4 B4 A4 | F#4:h G4:h");
    expect(notes.map((n) => n.kind)).toEqual(["good", "good"]);
    expect(notes[1].text).toMatch(/^F♯, the leading note, rises to G\./);
  });

  it.each([
    ["the 3rd of the key chord", "G4 A4 B4 A4 | G4:h B4:h", /B, the 3rd of the key chord/],
    ["a note outside the key chord", "G4 A4 B4 A4 | G4:h A4:h", /A, which leaves the tune hanging/],
    ["a leading note that leaps away", "G4 A4 F#4 D4 | A4:h G4:h", /F♯ is the leading note.*leaps away to D/],
    ["a 7th", "G4 A4 G4 F5 | A4:h G4:h", /G to F is a leap of a minor 7th/],
    ["a jump from the opening", "G5 A4 B4 A4 | A4:h G4:h", /C to G is a leap of more than an octave/, "C4"],
  ])("offers an idea about %s, and no correction", (_name, ending, said, lead) => {
    const notes = on(ending, lead ? { lead } : {});
    expect(notes.find((n) => said.test(n.text))?.kind).toBe("idea");
    expect(notes.some((n) => n.kind === "fix")).toBe(false);
  });

  it("knows a minor key's leading note and chord", () => {
    expect(texts("A4 B4 C5 B4 | G#4:h A4:h", { key: "A", mode: "minor" })).toMatch(/G♯, the leading note, rises to A/);
    expect(texts("A4 B4 A4 B4 | G4:h A4:h", { key: "A", mode: "minor" })).not.toContain("leading note");
    expect(texts("A4 B4 A4 B4 | A4:h C5:h", { key: "A", mode: "minor" })).toContain("C, the 3rd");
  });

  it("judges a note by how it is written", () => {
    expect(texts("G4 A4 B4 A4 | Gb4:h G4:h")).not.toContain("leading note");
    expect(texts("G4 A4 B4 A4 | A4:h F##4:h")).toMatch(/F𝄪, which sounds like the key note.*written G/);
    expect(texts("G4 A4 B4 A4 | A4:h Cb5:h")).not.toContain("of the key chord");
  });

  it("calls neither a semitone step nor a respelling a leap, and measures none over a rest", () => {
    for (const ending of ["G4 F4 F#4 G4 | A4:h G4:h", "A4 F#4 Gb4 G4 | A4:h G4:h", "G4 r F5 E5 | A4:h G4:h"]) expect(texts(ending), ending).not.toContain("hard to sing");
  });

  it("praises a leading note only where it closes the tune", () => {
    expect(texts("G4 A4 F#4 G4 | G4:h A4:h")).not.toContain("feel sure");
  });

  it("takes a semibreve rest for a whole bar in any metre", () => {
    const notes = endingNotes.notesOn({ model: model("r:w | A4 F#4 G4", "3/4"), bars: 2, lead: spell("A4"), key: "G", mode: "major" });
    expect(notes.some((n) => n.kind === "fix")).toBe(false);
  });

  it("asks for a missing bar back", () => {
    expect(on("G4 A4 F#4 G4")[0]).toMatchObject({ kind: "fix", text: expect.stringContaining("1 bar and needs 2") });
  });

  it("asks for a bar of the wrong length to be corrected", () => {
    const [first] = on("G4 A4 B4 | A4:h G4:h");
    expect(first).toMatchObject({ kind: "fix", text: expect.stringMatching(/bar is .* short/) });
    expect(on("G4 A4 B4 A4 A4 | A4:h G4:h")[0].kind).toBe("fix");
  });

  it("copes with an ending of rests", () => {
    expect(on("r:w | r:w")).toEqual([{ kind: "idea", text: expect.stringContaining("all rests") }]);
  });
});

describe("tunes to finish", () => {
  it.each([1, 2, 3, 4, 5, 8])("gives Grade %i a choice, each with a break, room to write and a credit", (grade) => {
    const all = tunes.pieces(grade).map((piece) => tunes.build(rng.create(piece.id), grade, piece)).filter(Boolean);
    expect(all.length).toBeGreaterThan(12);
    for (const tune of all) {
      const asModel = (notes, barlines) => ({ timeSignature: tune.timeSignature, barlines, beams: [], tuplets: [],
        events: notes.map((n) => ({ notes: [n], duration: n.duration, dots: n.dots || 0, rest: n.rest, tie: false })) });
      const start = asModel(tune.start.columns.map(([n], i) => ({ ...n, ...tune.start.rhythm[i] })), tune.start.barlines);
      for (const ending of [start, asModel(tune.composer.notes, tune.composer.barlines)]) {
        expect(endingNotes.notesOn({ model: ending, bars: tunes.ENDING_BARS, lead: tune.lead, key: tune.key, mode: tune.mode }).filter((n) => n.kind === "fix")).toEqual([]);
      }
      expect(tune.start.columns.length).toBeLessThanOrEqual(8);
      expect(tune.credit).toContain("excerpt-credit");
    }
  });
});
