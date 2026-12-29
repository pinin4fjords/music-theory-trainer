// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, it, expect } from "vitest";
import RM from "../src/rhythm-model.js";
import staffCheck from "../src/staff-check.js";

const { content, session, rng, validate, music: M, topics: topicsApi } = globalThis.MTT;

const events = (durations) => durations.map((duration) => ({ duration, dots: 0, rest: false, notes: [{ letter: "G", accidental: 0, octave: 4 }] }));
const n = (name) => M.parseSpelled(name.slice(0, -1), Number(name.slice(-1)));

const { diagnose } = globalThis.MTT;

describe("what a wrong choice really is", () => {
  it("is explained for nearly every wrong choice of every skill", () => {
    const written = session.scheduleUnits(topicsApi.list(content, { curriculum: "written" }));
    const aural = session.scheduleUnits(content.auralGrades.flatMap((g) => g.topics.map((t) => ({ ...t, grade: g.grade }))).filter((t) => t.questions));
    const thin = [];
    written.concat(aural).forEach((unit) => {
      const r = rng.create("why-" + unit.scheduledObjectiveId);
      let wrong = 0, explained = 0;
      for (let i = 0; i < 40; i++) {
        const q = unit.questions.forObjective(unit.scheduledObjectiveId, r);
        if (q.buildTask || q.extract || q.micTask || !q.choices || q.choices.length < 3) continue;
        const notes = q.meta.choiceNotes || {};
        expect(Object.values(notes).join(" "), unit.scheduledObjectiveId).not.toMatch(/undefined|null|NaN/);
        q.choices.filter((c) => c !== q.answer).forEach((c) => {
          wrong++;
          if (notes[c] || diagnose.hint(q, c)) explained++;
        });
      }
      if (wrong && explained / wrong < (aural.includes(unit) ? 1 : 0.6)) thin.push(`${unit.scheduledObjectiveId} ${explained}/${wrong}`);
    });
    expect(thin).toEqual([]);
  });

  it("is noted for terms, signs, ornaments and instruments", () => {
    const units = session.scheduleUnits(topicsApi.list(content, { curriculum: "written" })).filter((u) => /^terminology\./.test(u.scheduledObjectiveId));
    units.forEach((unit) => {
      const r = rng.create("notes-" + unit.scheduledObjectiveId);
      let notes = 0;
      for (let i = 0; i < 150; i++) {
        const q = unit.questions.forObjective(unit.scheduledObjectiveId, r);
        expect(validate.validateQuestion(q).errors).toEqual([]);
        notes += Object.keys(q.meta.choiceNotes || {}).length;
      }
      expect(notes, unit.scheduledObjectiveId).toBeGreaterThan(50);
    });
  });

  it("tells the wrong choice from the right answer when it describes what is heard", () => {
    content.auralGrades.flatMap((g) => g.topics).filter((t) => t.questions).forEach((topic) => topic.objectives.forEach(({ id }) => {
      const r = rng.create("apart-" + id);
      const qs = Array.from({ length: 80 }, () => topic.questions.forObjective(id, r)).filter((q) => q.meta.choiceNotes);
      const general = new Map(qs.flatMap((q) => Object.entries(q.meta.choiceNotes)).filter(([, note]) => !/^You have/.test(note)));
      qs.forEach((q) => Object.entries(q.meta.choiceNotes).forEach(([choice, note]) => {
        expect(note, `${id}: ${choice} for ${q.answer}`).not.toBe(general.get(q.answer));
      }));
    }));
  });

  it("says what lies above a bass line the wrong progression shares with the right one", () => {
    const topic = content.auralGrades.find((g) => g.grade === 8).topics.find((t) => t.id === "g8-aural-chords");
    const r = rng.create("same-bass");
    const symbols = (choice) => choice.split(" - ").map((c) => c.split(" ")[0]).join(" ").replace("°", "").toLowerCase();
    const notes = new Map();
    for (let i = 0; i < 600; i++) {
      const q = topic.questions(r);
      Object.entries(q.meta.choiceNotes).forEach(([c, note]) => notes.set(`${symbols(c)} for ${symbols(q.answer)}`, note));
    }
    const right = "You have the bass right: degrees 4, 5 and 6 of the scale. Listen above it. In that progression ";
    expect(notes.get("iib va via for iva va via")).toBe(right + "the 1st chord would have the 2nd degree in it.");
    expect(notes.get("iva v7a via for iva va via")).toBe(right + "the 2nd chord would have a fourth note, its 7th.");
    expect(notes.get("iva va via for iva v7a via")).toBe(right + "the 2nd chord would have only three different notes.");
    expect(notes.get("iib va via for iva v7a via")).toBe(right + "the 1st chord would have the 2nd degree in it and the 2nd chord would have only three different notes.");
  });

  it("may not name the answer, or belong to anything but a wrong choice", () => {
    const errors = (choiceNotes) => validate.validateQuestion({ prompt: "Which is fastest?", choices: ["Allegro", "Lento"], answer: "Allegro", meta: { objectiveId: "terminology.terms.g1", taskKind: "recognise", strand: "terminology", difficulty: 1, choiceNotes } }).errors.join();
    expect(errors({ Lento: "<b>Lento</b> means slow." })).toBe("");
    expect(errors({ Lento: "Slower than <i>allegro</i>." })).toMatch(/names the answer/);
    expect(errors({ Allegro: "Quick." })).toMatch(/not a wrong choice/);
    expect(errors({ Largo: "Broad." })).toMatch(/not a wrong choice/);
    expect(errors({ Lento: undefined })).toMatch(/non-empty/);
  });
});

describe("hints about an answer on the staff", () => {
  const signature = (label, target, have) => staffCheck.check({ check: "signature", label, target: target.map(n) }, { events: [], signature: have.map(n) });

  it("count what was left out, and mark only what the learner wrote", () => {
    const r = RM.check({ check: "barlines" }, { timeSignature: "2/4", events: events(["q", "q", "h", "h"]), barlines: [0] });
    expect(Object.keys(r.marks.boundaries).sort()).toEqual(["0", "1", "2"]);
    expect(Object.keys(r.hintMarks.boundaries)).toEqual(["0"]);
    expect(r.hint).toMatch(/2 bar lines are missing/);
  });

  it("say a bar is short without saying by how much", () => {
    const r = RM.check({ check: "gap", col: 1 }, { timeSignature: "3/4", events: events(["q", "q"]) });
    expect(r.message).toMatch(/crotchet/);
    expect(r.hint).toBe("The bar is too short.");
  });

  it("do not name a chord's notes or a key's signs", () => {
    const chord = staffCheck.check({ check: "chord", target: ["G4", "B4", "D5"].map(n) }, { events: [{ notes: ["G4", "C5", "D5"].map(n) }] });
    expect(chord.hint).toBe("<b>C</b> is not the letter you need.");
    const few = signature("D major", ["F#5", "C#5"], ["F#5"]);
    expect(few.hint).toBe("There are too few signs.");
    expect(few.hintMarks.signs).toEqual({});
    expect(signature("D major", ["F#5", "C#5"], ["C#5", "F#5"]).hint).toMatch(/number of signs is right/);
    expect(signature("C major", [], ["F#5"]).hint).toBe("There are too many signs.");
  });

  it("tell a wrong letter from a wrong sign or octave, naming only notes that were written", () => {
    const hint = (target, have) => staffCheck.check({ check: "notes", target: target.map(n) }, { events: have.map((x) => ({ notes: [n(x)] })) }).hint;
    expect(hint(["F#5"], ["F5"])).toBe("<b>F</b> has the right letter, so check its sharp or flat.");
    expect(hint(["F#5"], ["F#4"])).toBe("<b>F♯</b> is the right note in the wrong octave.");
    expect(hint(["C5", "E5", "G5"], ["D5", "F5", "G5"])).toBe("<b>D</b> and <b>F</b> are not the letters you need.");
  });

  it("are empty for a right answer", () => {
    const r = signature("G major", ["F#5"], ["F#5"]);
    expect([r.correct, r.hint, r.message]).toEqual([true, "", ""]);
  });
});
