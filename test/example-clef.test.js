// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
// The example beside a question is in a clef the question prints, wherever the
// example can be written in another clef.
import { describe, expect, it } from "vitest";
import microLesson from "../src/ui/micro-lesson.js";
import shorthand from "../src/content/example-shorthand.js";
import givesAway from "../src/core/gives-away.js";
import questionScope from "../src/core/question-scope.js";

const { content, music: M, notation: N, session, rng, topics: topicsApi } = globalThis.MTT;
const units = session.scheduleUnits(topicsApi.list(content, { curriculum: "written" }))
  .filter((u) => (u.microLessons || {})[u.scheduledObjectiveId]);
const clefsOf = ({ spec }) => (spec.staves || [spec]).map((s) => s.clef);
const pitches = ({ spec }) => (spec.notes || []).flat().filter((n) => n.letter && !n.rest);

describe("examples in the question's clef", () => {
  it.each(units.map((u) => [u.scheduledObjectiveId, u]))("%s", (id, unit) => {
    const lesson = unit.microLessons[id];
    const r = rng.create(`clef-${id}`);
    for (let i = 0; i < 12; i++) {
      const q = unit.questions.forObjective(id, r);
      const clefs = questionScope.clefsPrinted(q);
      const shown = microLesson.exampleFor(lesson, q);
      if (!shown || !clefs.length || clefsOf(shown).some((c) => clefs.includes(c))) continue;
      expect(lesson.examples, "only an example that cannot move keeps its clef").toContain(shown);
      expect(shorthand.inClef(shown, clefs[0])).toBeNull();
    }
  });
});

describe("inClef", () => {
  const scale = shorthand.example("<b>F major</b>", shorthand.keyScale("F", "major", [], "treble"));

  it.each(["bass", "alto", "tenor"])("moves the notes and their sound by the same octaves into the %s clef", (clef) => {
    const moved = shorthand.inClef(scale, clef);
    expect(moved.spec.clef).toBe(clef);
    const shifts = pitches(moved).map((n, i) => M.spelledToMidi(n) - M.spelledToMidi(pitches(scale)[i]));
    expect(new Set(shifts).size).toBe(1);
    expect(Number.isInteger(shifts[0] / 12)).toBe(true);
    moved.sound.forEach((e, i) => expect(M.spelledToMidi(e.notes[0]) - M.spelledToMidi(scale.sound[i].notes[0])).toBe(shifts[0]));
    pitches(moved).forEach((n) => expect(Math.abs(M.diatonic(n) - N.middleLine(clef))).toBeLessThanOrEqual(8));
  });

  it("leaves a caption about the clef or its lines alone", () => {
    expect(shorthand.inClef({ ...scale, caption: "The middle line is B." }, "bass")).toBeNull();
  });
});

describe("an example that shows the answer", () => {
  const ask = (id, wanted) => {
    const unit = units.find((u) => u.scheduledObjectiveId === id);
    const r = rng.create("shows");
    for (let i = 0; i < 400; i++) {
      const q = unit.questions.forObjective(id, r);
      if (wanted(q)) return microLesson.exampleFor(unit.microLessons[id], q);
    }
    throw new Error("never asked");
  };

  it("gives way to the next when its key signature is the one to write", () => {
    const sharps = (n) => (q) => q.buildTask.check.target.length === n && q.buildTask.check.target[0].letter === "F" && q.buildTask.clef === "bass";
    expect(ask("keys.signature.construct.g3", sharps(3)).caption).toContain("Three flats");
    expect(ask("keys.signature.construct.g3", sharps(4)).caption).toContain("Three sharps");
  });

  it("is left out when moving it into the question's clef would show the answer", () => {
    const shown = units.flatMap((u) => {
      const id = u.scheduledObjectiveId;
      const r = rng.create(`moved-${id}`);
      return Array.from({ length: 40 }, () => u.questions.forObjective(id, r))
        .filter((q) => { const x = microLesson.exampleFor(u.microLessons[id], q); return x && givesAway.showsAnswer(x, q); })
        .map((q) => `${id}: ${N.plainText(q.prompt)}`);
    });
    expect(shown).toEqual([]);
  });

  it("is left out when it prints the asked note with its letter", () => {
    expect(ask("notation.note.construct", (q) => q.buildTask.clef === "bass" && q.buildTask.target[0].letter === "D")).toBeUndefined();
  });
});
