// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, it, expect } from "vitest";
import SC from "../src/staff-check.js";
import H from "../src/content/helpers.js";

const { music: M, notation: N } = globalThis.MTT;
const n = (text) => M.parseSpelled(text.slice(0, -1), Number(text.slice(-1)));
const events = (cols) => cols.map((notes) => ({ notes, duration: "q", dots: 0, rest: false, tie: false }));
const model = (extra) => Object.assign({ timeSignature: null, events: [], barlines: [], beams: [], tuplets: [], signature: [] }, extra);

describe("staff-check - key signatures", () => {
  const sig = M.keySignature("Eb", "major");
  const target = N.keySignatureNotes(sig, "treble");
  const spec = { check: "signature", target, label: "E♭ major" };

  it("accepts the signs in order at their standard places", () => {
    expect(target.map((x) => M.spelledName(x) + x.octave)).toEqual(["B♭4", "E♭5", "A♭4"]);
    expect(SC.check(spec, model({ signature: target })).correct).toBe(true);
  });

  it("marks a sign out of order, in the wrong octave, of the wrong kind, or extra", () => {
    const wrong = [target[1], { ...target[1], octave: 4 }, { ...target[2], accidental: 1 }, n("D5")];
    const r = SC.check(spec, model({ signature: wrong }));
    expect(r.correct).toBe(false);
    expect(r.marks.signs).toEqual({
      0: "the first flat is B♭",
      1: "E♭ goes an octave higher in this clef",
      2: "should be a flat",
      3: "not part of this key signature",
    });
    expect(r.message).toBe("E♭ major has 3 flats: B♭, E♭, A♭.");
  });

  it("is wrong while signs are missing", () => {
    const r = SC.check(spec, model({ signature: target.slice(0, 2) }));
    expect(r.correct).toBe(false);
    expect(r.marks.signs[2]).toBe("1 sign is missing");
  });
});

describe("staff-check - notes, chords and enharmonics", () => {
  it("checks each note in order and names the one that is wrong", () => {
    const target = [n("C4"), n("D4"), n("E4")];
    const r = SC.check({ check: "notes", target }, model({ events: events([[n("C4")], [n("D5")], [n("E4")]]) }));
    expect(r.marks.columns).toEqual({ 1: "should be D4" });
    expect(r.message).toBe("1 note is not right yet.");
  });

  it("checks a chord from the bottom up in any octave", () => {
    const target = M.triad("G", "major", 1, 1);
    const spec = { check: "chord", target };
    expect(SC.check(spec, model({ events: events([[n("B3"), n("D4"), n("G4")]]) })).correct).toBe(true);
    expect(SC.check(spec, model({ events: events([[n("B4"), n("D5"), n("G5")]]) })).correct).toBe(true);
    const root = SC.check(spec, model({ events: events([[n("G3"), n("B3"), n("D4")]]) }));
    expect(root.message).toBe("The notes are right, but B belongs at the bottom, then D, then G above it.");
    expect(SC.check(spec, model({ events: events([[n("B3"), n("D4"), n("F#4")]]) })).message).toBe("The chord needs B, D, G.");
  });

  it("marks just the notes of a chord that are wrong, and the chord as a whole when none is", () => {
    const spec = { check: "chord", target: ["F#4", "B4", "D#5"].map(n) };
    const marks = (...notes) => SC.check(spec, model({ events: events([notes.map(n)]) })).marks;
    expect(marks("F#4", "B4", "D5")).toMatchObject({ columns: {}, notes: { 2: "should be D♯" } });
    expect(marks("F4", "B4", "E5")).toMatchObject({ columns: {}, notes: { 0: "should be F♯", 2: "not in this chord" } });
    expect(marks("B3", "D#4", "F#4")).toMatchObject({ wholes: { 0: expect.any(String) }, notes: {} });
    expect(marks("F#4", "B4", "B5")).toMatchObject({ wholes: { 0: expect.any(String) }, notes: {} });
    expect(marks("B3")).toMatchObject({ columns: {}, wholes: { 0: expect.any(String) }, notes: {} });
    expect(marks("D4", "D5", "F#4")).toMatchObject({ notes: { 0: "should be D♯", 1: "one D too many" } });
    expect(marks("F#4", "A4")).toMatchObject({ wholes: { 0: expect.any(String) }, notes: { 1: "not in this chord" } });
  });

  it("does not call a second spelling of a letter the chord already has a wrong sign", () => {
    const spec = { check: "chord", target: M.triad("E", "major", 1) };
    const hint = (notes) => SC.check(spec, model({ events: events([notes.map(n)]) })).hint;
    expect(hint(["E4", "G#4", "G5"])).toBe("There is one <b>G</b> too many.");
    expect(hint(["E4", "G4", "B4"])).toMatch(/right letter/);
  });

  it("lets a chord in any order double nothing, without calling a needed note wrong", () => {
    const spec = { check: "chord", target: M.triad("C", "major", 1), anyOrder: true };
    const of = (...notes) => SC.check(spec, model({ events: events([notes.map(n)]) }));
    expect(of("E4", "G4", "C5").correct).toBe(true);
    expect(of("C4", "E4", "G4", "C5")).toMatchObject({ hint: "The chord needs 3 notes, each written once.", marks: { notes: {} } });
    expect(of("C4", "E4", "C5")).toMatchObject({ hint: "One note is there twice.", marks: { notes: {} } });
  });

  it("says which of two notes alike is wrong", () => {
    const r = SC.check({ check: "notes", target: ["C5", "D5", "E5"].map(n) }, model({ events: events([[n("C5")], [n("C5")], [n("E5")]]) }));
    expect(r.hint).toBe("The 2nd note, <b>C</b>, is not the letter you need.");
  });

  it("wants the same pitch under another letter for an enharmonic", () => {
    const spec = { check: "enharmonic", given: n("F##4") };
    expect(SC.check(spec, model({ events: events([[n("G4")]]) })).correct).toBe(true);
    expect(SC.check(spec, model({ events: events([[n("Abb4")]]) })).correct).toBe(true);
    expect(SC.check(spec, model({ events: events([[n("F##4")]]) })).message).toMatch(/another letter/);
    expect(SC.check(spec, model({ events: events([[n("G5")]]) })).message).toMatch(/not the same pitch/);
  });

  it("hands rhythm checks to the rhythm model", () => {
    const m = model({ timeSignature: "2/4", events: [{ notes: [n("C4")], duration: "h", dots: 0, rest: false, tie: false }] });
    expect(SC.check({ check: "bar-total" }, m).correct).toBe(true);
  });
});

describe("staff-check - chromatic scales", () => {
  const scale = (text) => text.split(" ").map(n);
  const spec = { check: "chromatic", tonic: n("C4"), descending: false };
  const check = (notes, s = spec) => SC.check(s, model({ events: events(notes.map((x) => [x])) }));

  it("accepts any spelling that keeps the rules", () => {
    expect(check(scale("C4 Db4 D4 Eb4 E4 F4 F#4 G4 Ab4 A4 Bb4 B4 C5")).correct).toBe(true);
    expect(check(scale("C4 Db4 D4 Eb4 E4 F4 Gb4 G4 Ab4 A4 Bb4 B4 C5")).correct).toBe(true);
    const down = { check: "chromatic", tonic: n("E5"), descending: true };
    expect(check(scale("E5 D#5 D5 C#5 C5 B4 A#4 A4 G#4 G4 F#4 F4 E4"), down).correct).toBe(true);
  });

  it("marks a step that is not a semitone", () => {
    const r = check(scale("C4 Db4 Eb4 E4 F4 F#4 G4 Ab4 A4 Bb4 B4 C5 C5"));
    expect(r.marks.columns[2]).toBe("should be a semitone above the note before");
  });

  it("lets each key note share its line or space with one more note", () => {
    const from = (tonic, descending = false) => ({ check: "chromatic", tonic: n(tonic), descending });
    expect(check(scale("Bb4 B4 C5 Db5 D5 Eb5 E5 F5 F#5 G5 Ab5 A5 Bb5"), from("Bb4")).correct).toBe(true);
    expect(check(scale("C4 C#4 D4 D#4 E4 F4 F#4 G4 G#4 A4 A#4 B4 C5")).correct).toBe(true);
    expect(check(scale("Bb5 A5 Ab5 G5 Gb5 F5 E5 Eb5 D5 Db5 C5 B4 Bb4"), from("Bb5", true)).correct).toBe(true);
  });

  const RESPELL = "right pitch, wrong line or space: spell it with another letter";

  it.each([
    ["a third note on a line, where the slip is", "C4 C#4 D4 D#4 E4 F4 Gb4 G4 G#4 A4 A#4 B4 C5", 6],
    ["a third note beside the top key note", "E4 F4 F#4 G4 G#4 A4 A#4 B4 C5 C#5 Ebb5 Eb5 E5", 10],
    ["a line or space missed out", "C4 C#4 D4 D#4 E4 F4 F#4 Abb4 Ab4 Bbb4 Bb4 Cb5 C5", 6],
    ["one flat among sharps", "C4 C#4 D4 D#4 Fb4 F4 F#4 G4 G#4 A4 A#4 B4 C5", 4],
  ])("marks only the note to respell: %s", (_, text, at) => {
    const notes = scale(text);
    expect(check(notes, { ...spec, tonic: notes[0] }).marks.columns).toEqual({ [at]: RESPELL });
  });

  it("marks notes that turn back on the staff", () => {
    const r = check(scale("C4 Db4 D4 Eb4 Fb4 E#4 F#4 G4 Ab4 A4 Bb4 B4 C5"));
    expect(r.marks.columns).toEqual({ 5: RESPELL, 6: RESPELL });
  });

  it("marks one wrong pitch without marking the right notes after it", () => {
    const r = check(scale("C4 D4 D4 D#4 E4 F4 F#4 G4 G#4 A4 A#4 B4 C5"));
    expect(Object.keys(r.marks.columns)).toEqual(["1"]);
  });

  it("marks notes whose respelling alone puts right any one-note slip", () => {
    const TONICS = ["C4", "Eb4", "A4", "Bb4"];
    const spellings = (x) => M.spellingsOf(M.spelledToMidi(x)).filter((s) => Math.abs(s.accidental) <= 1);
    for (const text of TONICS) {
      for (const descending of [false, true]) {
        const up = H.harmonicChromatic(n(text));
        const right = descending ? up.reverse() : up;
        const s = { check: "chromatic", tonic: right[0], descending };
        right.slice(1, -1).forEach((note, k) => spellings(note).forEach((other) => {
          const wrong = right.map((x, j) => (j === k + 1 ? other : x));
          const marked = Object.keys(check(wrong, s).marks.columns);
          if (!marked.length) return;
          expect(marked).toHaveLength(1);
          const i = Number(marked[0]);
          expect(spellings(wrong[i]).some((fix) => check(wrong.map((x, j) => (j === i ? fix : x)), s).correct)).toBe(true);
        }));
      }
    }
  });

  it("wants the top note spelled like the first", () => {
    const r = check(scale("C4 Db4 D4 Eb4 E4 F4 F#4 G4 Ab4 A4 Bb4 B4 B#4"));
    expect(r.marks.columns).toEqual({ 12: "should be spelled C5, like the first note" });
  });
});
