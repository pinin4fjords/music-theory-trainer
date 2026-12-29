// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, it, expect } from "vitest";
import NG from "../src/content/generators/notation.js";
import { families, ownForm } from "./question-families.js";

const { rng, validate, content, curriculum, music: M, notation: N } = globalThis.MTT;
const ALL = families(content.grades);
const asker = (id, seed) => {
  const r = rng.create(seed);
  const topic = ALL.find((f) => f.id === id).topic;
  return () => ownForm(() => topic.questions.forObjective(id, r));
};

describe("ledger-line reading", () => {
  it.each([[2, [1, 2]], [3, [1, 2, 3]]])("Grade %i asks notes %j ledger lines from the staff, mostly the ones it adds", (grade, counts) => {
    const { added } = curriculum.WRITTEN_SCOPE[grade];
    let fresh = 0;
    const next = asker("notation.ledger-lines.read.g" + grade, "ledger-read" + grade);
    for (let i = 0; i < 150; i++) {
      const q = next();
      expect(validate.validateQuestion(q).errors).toEqual([]);
      const [spec] = N.staffSpecs(q.prompt);
      const n = spec.notes[0];
      expect(q.answer).toBe(n.letter);
      expect(counts).toContain(NG.ledgerPlace(n, spec.clef).count);
      fresh += added.pitches.includes(`${spec.clef} ${n.letter}${n.octave}`) ? 1 : 0;
    }
    expect(fresh / 150).toBeGreaterThan(0.5);
  });

  it("counts out the ledger lines from the staff", () => {
    const place = NG.ledgerPlace(M.spelled("G", 0, 3), "treble");
    expect(place).toEqual({ side: "below", count: 2, lines: ["C", "A"], edgeLetter: "E", onLine: false });
    expect(NG.ledgerPlace(M.spelled("E", 0, 4), "bass")).toMatchObject({ side: "above", count: 2, lines: ["C", "E"], onLine: true });
    expect(N.topLine("treble") - 8).toBe(M.diatonic(M.spelled("E", 0, 4)));
  });
});

describe("accidental reading", () => {
  // An independent reading of a bar: an accidental holds on its line or space
  // until the bar line.
  function soundingName(spec, index) {
    const target = spec.notes[index];
    const bar = (i) => spec.barlines.filter((b) => b < i).length;
    const earlier = spec.notes.slice(0, index).filter((n, i) => bar(i) === bar(index) && n.letter === target.letter && n.octave === target.octave);
    return { target, carried: earlier.length > 0 ? earlier[earlier.length - 1].accidental : 0 };
  }

  it("names the note as it sounds after the accidentals before it", () => {
    const next = asker("notation.accidentals.read", "acc-read");
    const seen = new Set();
    for (let i = 0; i < 200; i++) {
      const q = next();
      expect(validate.validateQuestion(q).errors).toEqual([]);
      const [spec] = N.staffSpecs(q.prompt);
      const index = ["first", "second", "third", "fourth"].indexOf(/the <b>(\w+) note/.exec(q.prompt)[1]);
      const { target, carried } = soundingName(spec, index);
      expect(q.answer).toBe(M.spelledName(target));
      seen.add(target.accidental === 0 ? (carried ? "cancel" : "next-bar") : "carry");
      expect(q.choices).toHaveLength(3);
    }
    expect(seen).toEqual(new Set(["carry", "cancel", "next-bar"]));
  });

  it("lets a double accidental last to the bar line, and cancels it with one sign", () => {
    const next = asker("notation.accidentals.cancel-double", "cancel-double");
    const SIGN = { ...M.ACCIDENTAL_WORD, 0: "natural" };
    const cases = new Set();
    for (let i = 0; i < 400; i++) {
      const q = next();
      expect(validate.validateQuestion(q).errors).toEqual([]);
      const [spec] = N.staffSpecs(q.prompt);
      const names = !q.prompt.includes("Which sign");
      const index = names ? ["first", "second", "third", "fourth"].indexOf(/the <b>(\w+) note/.exec(q.prompt)[1]) : spec.notes.findIndex((n) => n.mark);
      const [first] = spec.notes;
      const at = spec.notes[index];
      expect(Math.abs(first.accidental)).toBe(2);
      expect([at.letter, at.octave]).toEqual([first.letter, first.octave]);
      const sameBar = !spec.barlines.length;
      const inForce = sameBar ? first.accidental : M.keyAccidental(spec.keySignature || null, at.letter);
      const wanted = names ? at.accidental : M.parseSpelled(/should be <b>([^<]+)</.exec(q.prompt)[1].replace(" natural", "")).accidental;
      if (names) expect(q.answer).toBe(wanted ? M.spelledName(at) : `${at.letter} natural`);
      else {
        // The marked note is drawn at the pitch in force, so that it prints no sign.
        expect(at.accidental).toBe(inForce);
        expect(q.answer).toBe(wanted === inForce ? "no sign" : SIGN[wanted]);
        // What a screen reader says of it must not depend on the pitch in force.
        expect(spec.label).toContain(`Then the marked note, ${at.letter}, in the ${sameBar ? "same" : "next"} bar`);
        expect(q.a11yText).toContain(spec.label);
        expect(q.a11yText).not.toContain("(marked)");
      }
      cases.add(`${names} ${sameBar} ${!!spec.keySignature} ${Math.abs(wanted)}`);
    }
    expect(cases.size).toBe(24);
  });

  it("keeps Grade 1 sharps and flats on black keys", () => {
    const r = rng.create("acc-black");
    for (let i = 0; i < 200; i++) {
      const [spec] = N.staffSpecs(NG.accidentalReadQuestion(r).prompt);
      spec.notes.filter((n) => n.accidental).forEach((n) => expect([1, 3, 6, 8, 10]).toContain(M.spelledToMidi(n) % 12));
    }
  });
});

describe("which way stems go", () => {
  // The furthest note of each beamed group, or a note on its own, points its stem
  // back across the middle line.
  const isRight = (html) => {
    const [{ clef, notes, beams: [[a, b]] }] = N.staffSpecs(html);
    return notes.every((n, i) => {
      const group = i >= a && i <= b ? notes.slice(a, b + 1) : [n];
      const places = group.map((m) => M.diatonic(m) - N.middleLine(clef)).sort((x, y) => Math.abs(y) - Math.abs(x));
      expect(places).not.toContain(-places[0]);
      return n.stem === (places[0] > 0 ? "down" : "up");
    });
  };

  it("has one bar with every stem right, and says it is an extra", () => {
    const next = asker("notation.stem-direction.g1", "stems");
    const ways = { up: 0, down: 0 };
    for (let i = 0; i < 400; i++) {
      const q = next();
      expect(q.choices).toHaveLength(4);
      expect(q.choices.filter(isRight)).toEqual([q.answer]);
      expect(q.prompt).toContain("Extra");
      const [{ notes, beams: [[a]] }] = N.staffSpecs(q.answer);
      ways[notes[a].stem]++;
    }
    expect(Math.min(ways.up, ways.down)).toBeGreaterThan(150);
  });
});
