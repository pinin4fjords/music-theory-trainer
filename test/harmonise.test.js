// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
// Choosing chords for a melody: what the marking finds, and the questions that use it.
import { describe, expect, it, vi } from "vitest";
import harmonyCheck from "../src/harmony-check.js";
import harmonise from "../src/content/generators/harmonise.js";
import audio from "../src/audio.js";
import RM from "../src/rhythm-model.js";
import writingCredit from "../src/writing-credit.js";
import { modelAnswer } from "./written-answers.js";

const { content, curriculum, rng, music: M } = globalThis.MTT;
const pitch = (text) => M.parseSpelled(text.slice(0, -1), Number(text.at(-1)));
const line = (text) => text.split(" ").map((t) => { const [name, duration = "q"] = t.split(":"); return { ...pitch(name), duration, dots: 0 }; });

// A melody as the notes over each chord, "E5 D5 | C5", and its chords, "V7b I".
const setting = (melody, { key = "C", mode = "major", weights = [], ends = undefined, given = [] } = {}) => {
  const slots = melody.split(" | ").map((notes, i) => ({ notes: line(notes), weight: weights[i] ?? (i % 2 ? 0 : 1) }));
  return { check: "harmony", menu: harmonise.menuOf({ key, mode }), slots, ends: ends || [slots.length - 1], given };
};
const picks = (text) => text.split(" ").map((label) => {
  if (label === "-") return null;
  const [, name, seventh, letter] = /^([iIvV]+°?)(7?)([bcd]?)$/.exec(label);
  return { name, seventh: !!seventh, inversion: ["", "b", "c", "d"].indexOf(letter) };
});
const found = (melody, chords, options) => harmonyCheck.diagnose(setting(melody, options), picks(chords)).map(({ rule, at }) => `${rule} ${at.join("-")}`);
const mark = (melody, chords, options) => harmonyCheck.check(setting(melody, options), { picks: picks(chords) });

describe("fitting chords to the melody", () => {
  it("wants the main notes in the chord, and lets notes pass and return by step", () => {
    expect(found("E4 | F4 | D4 | C4", "I IV V I")).toEqual([]);
    expect(found("E4 | F4 | D4 | C4", "I V V I")).toContain("outside 1");
    expect(found("E4 D4 C4 | B3 C4 D4 | C4", "I V I")).toEqual([]);
    expect(mark("E4 | F4 | D4 | C4", "I iii V I").message).toContain("Chord 2, iii (E-G-B), does not have the melody's F");
  });

  it("allows other decoration, with advice", () => {
    // A leaning note, a changing note and a note of anticipation.
    expect(found("C4 | F4 E4 | D4 | C4", "I Ib V I")).toContain("leaning 1");
    expect(found("E4 F4 | D4 | C4", "I V I")).toContain("escaping 0");
    expect(found("G4 | D4 C4 | C4", "I V I")).toContain("early 1");
    expect(mark("G4 | D4 C4 | C4", "I V I")).toMatchObject({ correct: true, message: expect.stringContaining("anticipation") });
  });

  it("lets a note pass over a chord that is held, within the bar", () => {
    expect(found("E4 | D4 | C4 | A4 | G4 | E4", "I I I IV V I")).toEqual([]);
    expect(found("E4 | D4 | C4 | F4 | D4 | C4", "I I I IV V I", { weights: [1, 1, 1, 1, 1, 1] })).toContain("outside 1");
    expect(found("E4 | D4 | G4 | F4 | D4 | C4", "I I I IV V I")).toContain("outside 1");
  });

  it("does not let passing notes outweigh the chord", () => {
    expect(found("C4 | D4:8 E4:h F4:8 | E4 | D4 | C4", "I IV I V I")).toContain("outside 1");
    expect(found("C5 | A4:8 B4:h C5:8 | D5 | C5", "I IV V I")).toContain("mostly-outside 1");
  });
});

describe("using the chords", () => {
  it("wants the melody to close on the tonic, from the dominant or subdominant", () => {
    expect(found("E4 | D4 | C4", "I V Ib")).toContain("no-close 2");
    expect(found("E4 | A4 | G4 F4 E4", "I IV I")).toEqual([]);
    expect(found("E4 | D4 | C4", "I iib I")).toContain("no-final-cadence 1-2");
    expect(found("E4 | F4 | E4 | C4", "I IV I I").filter((f) => /cadence|close/.test(f))).toEqual([]);
    expect(found("E4 | E4 | E4 | C4", "V I I I")).toContain("no-final-cadence 1-3");
    expect(mark("E4 | D4 | C4", "I iib I").message).toContain("The ending iib - I does not close");
  });

  it("wants a cadence at the end of each phrase, of any of the four kinds", () => {
    const pause = (chords) => found("G4 | E4 | D4 | E4 | D4 | C4", chords, { ends: [2, 5] }).filter((f) => /cadence/.test(f));
    expect(pause("I vi V I V I")).toEqual([]);
    expect(pause("I vi iib I V I")).toEqual(["no-cadence 1-2"]);
    expect(pause("I vi Vb Ib V I")).toEqual(["weak-cadence 1-2"]);
    expect(pause("I V V I V I")).toEqual([]);
    expect(pause("I V V7 I V I")).toEqual([]);
    expect(pause("V Ib Ic I V I")).toEqual(["no-cadence 0-2"]);
    expect(pause("IV V Ic I V I")).toEqual(["no-cadence 1-2"]);
  });

  it("explains a 6/4 at a cadence, by a bass that passes or holds, or by the same chord", () => {
    const sixFours = (...args) => found(...args).filter((f) => /six-four/.test(f));
    expect(sixFours("C4 | E4 | D4 | C4", "IV Ic V I", { weights: [0, 1, 0, 1] })).toEqual([]);
    expect(sixFours("C4 | E4 | D4 | C4", "IV Ic V I", { weights: [1, 0, 1, 1] })).toEqual(["weak-six-four 1-2"]);
    expect(sixFours("E4 | D4 | C4 | D4 | C4", "I Vc Ib V I")).toEqual([]);
    expect(sixFours("E4 | F4 | E4 | D4 | C4", "I IVc I V I")).toEqual([]);
    expect(sixFours("E4 | G4 | A4 | D4 | C4", "I Ic IV V I")).toEqual([]);
    expect(sixFours("E4 | A4 | D4 | C4", "I IVc V I")).toEqual(["six-four 1"]);
    expect(sixFours("E4 | D4 | C4", "Ic V I", { weights: [1, 0, 1] })).toEqual([]);
    expect(sixFours("E4 | C4 | D4 | C4", "Ic I V I")).toEqual(["six-four 0"]);
    expect(sixFours("E4 | E4 | F4 | D4 | C4", "I Ic ii V I")).toEqual(["six-four 1"]);
    expect(sixFours("E4 | E4 | G4 | D4 | C4", "I Ic Ib V I")).toEqual([]);
  });

  it("finds 5ths and octaves between the bass and the melody", () => {
    expect(found("C5 | D5 | B4 | C5", "I ii V I")).toContain("parallels 0-1");
    expect(found("G4 | A4 | B4 | C5", "I ii V I")).toContain("parallels 0-1");
    expect(found("C5 | D5 | B4 | C5", "I iib V I")).toEqual([]);
    // The same note again in both is not a move.
    expect(found("C5 | C5 | B4 | C5", "I I V I")).toEqual([]);
  });

  it("does not let an octave the learner cannot choose make a fault", () => {
    // From G to C the bass may go either way, so these octaves need not be parallel.
    for (const tune of ["E4 | G4 | C5", "E4 | G4 | C4"]) {
      expect(found(tune, "I V I")).toEqual(["contrary-parallels 1-2"]);
      expect(mark(tune, "I V I").correct).toBe(true);
    }
  });

  it("keeps the leading note to one part, and the 7th falling in the bass", () => {
    expect(found("C5 | B4 | C5", "I Vb I")).toContain("doubled-leading-note 1");
    expect(found("C5 | B4 | C5", "I vii° I")).toContain("doubled-leading-note 1");
    expect(found("E4 | D4 | E4 | D4 | C4", "I V7d Ib V I")).toEqual([]);
    expect(found("E4 | D4 | E4 | D4 | C4", "I V7d I V I")).toContain("bass-seventh 1-2");
    expect(found("E4 | D4 | D4 | E4 | D4 | C4", "I V7d V7b I V I")).toContain("bass-seventh-passed 1-2");
    expect(mark("E4 | D4 | D4 | E4 | D4 | C4", "I V7d V7b I V I").correct).toBe(true);
  });

  it("advises where a chord that wants the tonic goes elsewhere", () => {
    expect(found("F4 | E4 | D4 | C4", "V7 iii V I")).toContain("backwards 0-1");
    expect(found("E4 | D4 | F4 | D4 | C4", "I vii°b ii V I")).toContain("backwards 1-2");
    expect(found("Eb4 | D4 | Eb4 | D4 | C4", "i VII III V i", { mode: "minor" }).filter((f) => /backwards/.test(f))).toEqual([]);
  });

  it("writes a bass that takes a 7th down a step, and leaps no 7ths where it can help it", () => {
    const at = harmonyCheck.placeBass(setting("Db5 | C5 | C5 | Db5 | C5", { key: "Bb", mode: "minor" }), picks("i V V7d ib V")).map((n) => M.spelledToMidi(n));
    expect(at[2] - at[1]).toBe(-2);
    expect(at[3] - at[2]).toBe(-2);
  });

  it("advises against going back from V, and root position diminished triads", () => {
    expect(mark("E4 | D4 | F4 | D4 | C4", "I V IV V I")).toMatchObject({ correct: true, message: expect.stringContaining("moving back") });
    expect(found("C5 | F4 | D4 | C4", "i ii° V i", { key: "C", mode: "minor" })).toContain("bare-diminished 1");
  });
});

// The same chords over a bass that the learner wrote, "C3 G2 C3".
describe("a bass of the learner's own", () => {
  const own = (melody, chords, bass, options = {}) => {
    const { key = "C", mode = "major" } = options;
    const spec = setting(melody, options);
    return [{ ...spec, figuring: harmonise.figuringOf(spec.menu, { key, mode }) }, { picks: picks(chords), bass: bass.split(" ").map((t) => (t === "-" ? null : pitch(t))) }];
  };
  const foundOwn = (...args) => { const [spec, model] = own(...args); return harmonyCheck.diagnose(harmonyCheck.specFor(spec, model), model.picks).map(({ rule, at }) => `${rule} ${at.join("-")}`); };
  const markOwn = (...args) => harmonyCheck.check(...own(...args));

  it("says what is still to write or to figure", () => {
    expect(markOwn("E4 | F4 | D4 | C4", "I - - -", "C3 F3 - F#3")).toMatchObject({ correct: false,
      message: "1 bass note is still to write. 1 bass note is still to figure. 1 bass note is in none of the chords offered here.",
      marks: { slots: { 1: "needs figures", 2: "no bass note yet", 3: "in none of the chords offered" } } });
  });

  it("is marked as the same chords are by name, and told by its figures", () => {
    expect(markOwn("E4 | F4 | D4 | C4", "I IV V I", "C3 F3 G3 C3")).toMatchObject({ correct: true, message: "" });
    expect(markOwn("E4 | F4 | D4 | C4", "I IV iib I", "C3 F3 F3 C3").marks.slots).toEqual({ 2: "no cadence", 3: "no cadence" });
    expect(markOwn("E4 | F4 | D4 | C4", "I iiib V I", "C3 G3 G3 C3").message).toContain("Chord 2, 6 (iiib: G-B-E), does not have the melody's F");
    // A note that leans on the chord needs no suspension figured, as the grade has none.
    expect(foundOwn("E4 | C4 | C4 B3 | C4", "I IV V I", "C3 F3 G3 C3")).toEqual(["leaning 2"]);
  });

  it("answers for the octaves it is written in", () => {
    expect(foundOwn("E4 | G4 | C5", "I V I", "C3 G2 C3")).toEqual(["parallels 1-2"]);
    expect(foundOwn("E4 | G4 | C5", "I V I", "C3 G3 C3")).toEqual(["contrary-parallels 1-2"]);
    expect(foundOwn("C4 | D4 | C4", "I V I", "C3 G3 C3")).toEqual([]);
    expect(foundOwn("C4 | D4 | C4", "Ib V I", "E4 G3 C3")).toContain("bass-crosses 0");
    expect(foundOwn("E4 | D4 | E4 | D4 | C4", "I V7d Ib V I", "C3 F3 E3 G3 C3")).toEqual([]);
    expect(foundOwn("E4 | D4 | E4 | D4 | C4", "I V7d Ib V I", "C3 F2 E3 G3 C3")).toContain("bass-seventh 1-2");
    // Contrary motion does not hide them, except where the bass moves by a 4th or 5th.
    expect(foundOwn("F5 | D5 | C5 | F4", "I vi V I", "F2 D3 C3 F2", { key: "F" })).toContain("parallels 0-1");
    expect(markOwn("F5 | D5 | C5 | F4", "I vi V I", "F2 D3 C3 F2", { key: "F" }).message).toContain("consecutive octaves between the bass and the melody, which moving in opposite directions");
    // The same bass note in another octave is no move.
    expect(foundOwn("C5 | C4 | D4 | C4", "I I V I", "C3 C2 G2 C3").join()).not.toContain("parallels");
  });

  it("advises against awkward leaps, which cost nothing", () => {
    expect(markOwn("E4 | F4 | D4 | C4", "I iib V I", "C2 F3 G3 C3")).toMatchObject({ correct: true, message: expect.stringContaining("more than an octave") });
    expect(foundOwn("C5 | Ab4 | D5 | C5", "i iv V i", "C3 F3 G3 C3", { mode: "minor" }).join()).not.toMatch(/bass-/);
    expect(foundOwn("C5 | C5 | D5 | C5", "i VI Vb i", "C3 Ab2 B2 C3", { mode: "minor" })).toContain("bass-augmented 1-2");
  });
});

// The same for a bass to figure, with the chords of Grade 7: "I V(4-3) I", and the bass that those chords give.
const figured = (melody, chords, { key = "C", mode = "major", ...options } = {}) => {
  const home = { key, mode };
  const menu = [...harmonise.menuOf(home, curriculum.SEVENTHS[7]), ...harmonise.chromaticIn(home)];
  const all = harmonise.allPicks(menu);
  const chosen = chords.split(" ").map((label) => {
    const [, plain, suspension] = /^(.*?)(?:\((.*)\))?$/.exec(label);
    return { ...all.find((p) => harmonyCheck.labelOf(p, menu) === plain), ...(suspension && { suspension }) };
  });
  return { spec: harmonise.withBass({ home, spec: { ...setting(melody, { key, mode, ...options }), menu }, picks: chosen }), picks: chosen };
};
const foundFigured = (...args) => { const { spec, picks: chosen } = figured(...args); return harmonyCheck.diagnose(spec, chosen).map(({ rule, at }) => `${rule} ${at.join("-")}`); };
const markFigured = (...args) => { const { spec, picks: chosen } = figured(...args); return harmonyCheck.check(spec, { picks: chosen }); };

describe("figuring suspensions", () => {
  it("wants figures for a note the melody holds over the bass and takes down a step", () => {
    expect(foundFigured("E4 | C4 | C4 B3 | C4", "I I V(4-3) I")).toEqual([]);
    expect(foundFigured("E4 | C4 | C4 B3 | C4", "I I V I")).toContain("unfigured 2");
    expect(markFigured("E4 | C4 | C4 B3 | C4", "I I V I")).toMatchObject({ correct: false, message: expect.stringContaining("C over this bass note, then falls a step to B. That is a suspension") });
    // A 7th chord on the same bass note leaves the suspension out as well.
    expect(foundFigured("E4 | D4 | D4 C4 | D4 | C4", "I V I7 V I")).toContain("unfigured 2");
    expect(foundFigured("E4 | D4 | D4 C4 | D4 | C4", "I V I(9-8) V I")).toEqual([]);
    expect(foundFigured("E4 | E4 | E4 D4 | D4 | C4", "I I iib(7-6) V I")).toEqual([]);
    // Where nothing prepares the note, it only leans on the chord.
    expect(foundFigured("E4 | D4 | C4 B3 | C4", "I V V I")).toEqual(["leaning 2"]);
    expect(foundFigured("E4 | C4 | C4 B3 | C4", "I I V I").join()).not.toContain("leaning");
  });

  it("wants the held note to fall over the same bass note", () => {
    expect(foundFigured("E4 | C4 | C4 | C4", "I I V(4-3) I")).toContain("unresolved 2");
    expect(foundFigured("E4 | C4 | C4 D4 | C4", "I I V(4-3) I")).toContain("unresolved 2");
  });

  it("lets another part hold the note, if the chord before has it and the melody leaves its resolution alone", () => {
    expect(foundFigured("E4 | E4 | D4 | C4", "I I V(4-3) I")).toEqual([]);
    expect(foundFigured("E4 | D4 | D4 | C4", "I V V(4-3) I")).toContain("unprepared 2");
    expect(markFigured("E4 | D4 | D4 | C4", "I V V(4-3) I").message).toContain("C, has to sound in the chord before, and 5 3 (V) does not have it");
    expect(foundFigured("E4 | E4 | B3 | C4", "I I V(4-3) I")).toContain("resolution-sounded 2");
    // The octave of a 9-8 is the bass note's own.
    expect(foundFigured("E4 | D4 | C4 | D4 | C4", "I V I(9-8) V I")).toEqual([]);
  });

  it("offers them over a triad in root position or first inversion, after the first chord, with any sign the resolution needs", () => {
    const { spec } = figured("C5 | C5 B4 | C5 | D5 | C5", "i V(4-3) i V i", { mode: "minor" });
    const texts = spec.figures.map((list) => list.map((option) => harmonyCheck.textOf(option)));
    expect(texts[0].join()).not.toContain("-");
    expect(texts[1]).toEqual(expect.arrayContaining(["♮", "4-3♮", "9-8 ♮"]));
    expect(texts[2]).toEqual(expect.arrayContaining(["4-3", "9-8", "7-6"]));
    spec.figures.forEach((list) => expect(new Set(list.map((option) => harmonyCheck.textOf(option))).size).toBe(list.length));
    spec.figures.forEach((list) => list.forEach(({ pick, held }) => expect(!!held).toBe(!!pick.suspension && !pick.seventh)));
  });
});

describe("chords from outside the key", () => {
  it("lets the Neapolitan 6th take a flattened 2nd that no chord of the key has", () => {
    expect(foundFigured("C5 | Db5 | B4 | C5", "i ♭IIb V i", { mode: "minor" })).toEqual([]);
    expect(foundFigured("C5 | Db5 | B4 | C5", "i iv V i", { mode: "minor" })).toContain("outside 1");
    expect(foundFigured("E4 | Db4 | B3 | C4", "I ♭IIb V I")).toEqual([]);
    expect(figured("C5 | Db5 | B4 | C5", "i ♭IIb V i", { mode: "minor" }).spec.figures[1].map((option) => harmonyCheck.textOf(option))).toContain("6♭");
  });

  it("advises that it go on to the dominant, and has no room for the key's own 2nd", () => {
    expect(foundFigured("C5 | Db5 | C5 | B4 | C5", "i ♭IIb i V i", { mode: "minor" })).toContain("neapolitan-on 1-2");
    expect(foundFigured("C5 | Db5 | C5 | B4 | C5", "i ♭IIb ic V i", { mode: "minor", weights: [1, 0, 1, 0, 1] }).join()).not.toContain("neapolitan-on");
    expect(foundFigured("C5 | F4:h Eb4:8 D4:8 | C4 | B3 | C4", "i ♭IIb ic V i", { mode: "minor", weights: [1, 0, 1, 0, 1] })).toContain("outside 1");
    expect(foundFigured("C5 | F4:h Eb4:8 D4:8 | C4 | B3 | C4", "i iv ic V i", { mode: "minor", weights: [1, 0, 1, 0, 1] }).join()).not.toContain("outside");
  });

  it("has the diminished 7th on the leading note of either mode, and keeps that note to one part", () => {
    expect(foundFigured("E4 | Ab4 | G4 | B4 | C5", "I vii°7 I V I")).toEqual([]);
    expect(foundFigured("Eb4 | Ab4 | G4 | B4 | C5", "i vii°7 i V i", { mode: "minor" })).toEqual([]);
    expect(foundFigured("E4 | B4 | C5 | D5 | C5", "I vii°7 I V I")).toContain("doubled-leading-note 1");
    expect(figured("E4 | Ab4 | G4 | D4 | C4", "I vii°7 I V I").spec.figures[1].map((option) => harmonyCheck.textOf(option))).toContain("7♭");
  });

  it("names a diminished triad with a minor 7th as half-diminished", () => {
    const named = (mode, sevenths) => harmonise.menuOf({ key: "C", mode }, sevenths).flatMap((c) => (c.seventh ? [harmonyCheck.labelOf({ name: c.name, inversion: 1, seventh: true }, harmonise.menuOf({ key: "C", mode }, sevenths))] : []));
    expect(named("minor", undefined)).toEqual(["iiø7b", "V7b"]);
    expect(named("major", curriculum.SEVENTHS[7])).toContain("viiø7b");
    expect(named("minor", curriculum.SEVENTHS[7])).toEqual(expect.arrayContaining(["vii°7b", "VII7b"]));
  });
});

describe("marking", () => {
  it("goes from empty places to notes to use, a stage at a time", () => {
    expect(mark("E4 | F4 | D4 | C4", "I - V I")).toMatchObject({ correct: false, message: "1 chord is still to choose.", marks: { slots: { 1: "no chord yet" } } });
    const notes = mark("E4 | F4 | D4 | C4", "I V iib I");
    expect(notes.marks.slots).toEqual({ 1: "does not fit the melody" });
    expect(notes.message).not.toContain("cadence");
    expect(mark("E4 | F4 | D4 | C4", "I IV iib I").marks.slots).toEqual({ 2: "no cadence", 3: "no cadence" });
  });

  it("does not answer for chords the question gave", () => {
    expect(mark("E4 | G4 | D4 | C4", "I IV V I", { given: [0, 1] }).correct).toBe(true);
  });
});

describe("questions on harmonising a melody", () => {
  const topic = content.grades.flatMap((g) => g.topics).find((t) => t.id === "g6-harmony-write");
  const ask = (id, n) => {
    const r = rng.create(`ask-${id}`);
    return Array.from({ length: n }, () => topic.questions.forObjective(`harmony.melody.${id}`, r));
  };
  const BUILT = ["cadence", "phrase", "whole"];
  const modelOf = (q) => modelAnswer(q).picks;

  it.each(BUILT)("%s starts unsolved, and its model breaks no rule and draws no advice", (id) => {
    for (const q of ask(id, 150)) {
      const { check, harmony } = q.buildTask;
      expect(harmonyCheck.check(check, { picks: harmony.picks }).correct).toBe(false);
      expect(harmonyCheck.check(check, { picks: modelOf(q) }), q.a11yText).toMatchObject({ correct: true, message: "" });
      check.given.forEach((i) => expect(harmony.picks[i]).toEqual(modelOf(q)[i]));
    }
  });

  it.each(BUILT)("%s can be answered with a figured bass, by the same marks", (id) => {
    for (const q of ask(id, 100)) {
      const { check } = q.buildTask;
      const model = modelOf(q);
      const bass = harmonyCheck.placeBass(check, model);
      expect(harmonyCheck.check(check, { picks: model, bass }), q.a11yText).toMatchObject({ correct: true, message: "" });
      expect(writingCredit.assess(q.buildTask, { picks: model, bass }).share).toBeCloseTo(1, 9);
      expect(harmonyCheck.check(check, { picks: model.with(-1, null), bass }).correct).toBe(false);
      // No two chords have the same figures over one bass note.
      bass.forEach((n) => {
        const texts = harmonyCheck.figuresOver(check, n).map((option) => harmonyCheck.textOf(option));
        expect(new Set(texts).size).toBe(texts.length);
      });
    }
  });

  it("reaches every key of the grade and only its chords", () => {
    const { majorKeys, minorKeys } = curriculum.WRITTEN_SCOPE[6];
    const keys = new Set(ask("phrase", 900).map((q) => `${q.meta.key} ${q.meta.mode}`));
    expect(keys.size).toBe(majorKeys.length + minorKeys.length);
    for (const { sevenths, degree } of harmonise.menuOf({ key: "D", mode: "minor" })) expect(sevenths).toEqual({ 2: [0, 1], 5: [0, 1, 2, 3] }[degree]);
  });

  it("cannot be answered by one chord throughout", () => {
    for (const q of BUILT.flatMap((id) => ask(id, 60))) {
      const { check, harmony } = q.buildTask;
      for (const { name } of check.menu) {
        const all = harmony.picks.map((given) => given || { name, inversion: 0, seventh: false });
        expect(harmonyCheck.check(check, { picks: all }).correct).toBe(false);
      }
    }
  });

  it("write a bass with no leap of a 7th", () => {
    for (const q of [...ask("phrase", 300), ...ask("whole", 60)]) {
      const at = harmonyCheck.placeBass(q.buildTask.check, modelOf(q)).map((n) => M.spelledToMidi(n));
      at.slice(1).forEach((n, i) => expect([10, 11], q.a11yText).not.toContain(Math.abs(n - at[i])));
    }
  });

  it("play every note of each chord", () => {
    const heard = vi.spyOn(audio, "events").mockImplementation(() => {});
    for (const q of ask("phrase", 300)) {
      q.buildTask.playAttempt({ picks: modelOf(q) });
      const names = heard.mock.lastCall[0].flatMap((e) => [e.notes].flat()).map((n) => M.spelledName(n));
      for (const p of modelOf(q)) for (const n of harmonyCheck.notesOf(q.buildTask.check.menu, p)) expect(names).toContain(M.spelledName(n));
    }
    heard.mockRestore();
  });

  it("explain a wrong chord by its place, as the music has no numbers", () => {
    for (const q of ask("missing-chord", 300)) for (const note of Object.values(q.meta.choiceNotes)) expect(note).not.toMatch(/[Cc]hords? \d/);
  });

  it("offer one chord that fits, and three that break a rule, each of which is right elsewhere", () => {
    const asked = ask("missing-chord", 800);
    const right = new Set(asked.map((q) => q.answer));
    for (const q of asked) {
      expect(q.choices).toHaveLength(4);
      for (const c of q.choices) expect(right).toContain(c);
      expect(Object.keys(q.meta.choiceNotes).length).toBeGreaterThan(0);
    }
  });

  it("is eight bars long at its longest, with a cadence in the middle", () => {
    for (const q of ask("whole", 40)) {
      const { slots } = q.buildTask.check;
      expect(slots.at(-1).bar).toBe(7);
      expect(q.buildTask.check.ends.map((end) => slots[end].bar)).toEqual([3, 7]);
    }
  });
});

describe("lesson examples on harmonising a melody", () => {
  const { examples } = content.grades.flatMap((g) => g.topics).find((t) => t.id === "g6-harmony-write");
  // The one that shows what to avoid, and the two that are only a pair of chords.
  const whole = examples.filter((x) => x.spec.staves[1].notes.length > 2);

  it("keep the rules they teach", () => {
    expect(whole).toHaveLength(2);
    for (const { spec: { staves } } of whole) {
      const [upper, lower] = staves.map((stave) => ({ ...stave, notes: stave.notes.map((n) => ({ duration: "q", dots: 0, ...n })) }));
      const starts = (notes) => RM.spans({ events: notes }).map(([start]) => start);
      const over = starts(upper.notes);
      const slots = starts(lower.notes).map((from, i, all) => ({ weight: from % RM.metre("4/4").bar ? 0 : 1, notes: upper.notes.filter((_, k) => over[k] >= from && !(over[k] >= all[i + 1])) }));
      const key = upper.keySignature && upper.keySignature.count ? "F" : "C";
      const spec = { menu: harmonise.menuOf({ key, mode: "major" }), slots, ends: [slots.length - 1], given: [] };
      expect(harmonyCheck.diagnose(spec, picks(lower.notes.map((n) => n.text).join(" ")))).toEqual([]);
    }
  });
});
