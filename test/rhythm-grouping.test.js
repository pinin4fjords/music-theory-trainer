// Notes and rests are grouped to show the beats of every time signature, wherever
// the app prints, asks for or marks them.
import { describe, it, expect } from "vitest";
import RM from "../src/rhythm-model.js";
import endingNotes from "../src/core/ending-notes.js";
import examForms from "../src/content/exam-forms.js";
import { families } from "./choice-checks.js";
import { staffSpecsIn } from "./staff-specs.js";

const { rng, content, curriculum } = globalThis.MTT;
const SCOPE = curriculum.WRITTEN_SCOPE;
const GRADES = [1, 2, 3, 4, 5];

// "q 8r 8 q." as a model's events; a rest ends in "r".
const events = (text) => text.split(" ").map((token) => {
  const [, duration, dots, rest] = /^(breve|\d+|[whq])(\.*)(r?)$/.exec(token);
  return { notes: [], duration, dots: dots.length, rest: !!rest, tie: false };
});
const model = (timeSignature, text, extra) => ({ timeSignature, events: events(text), barlines: [], beams: [], tuplets: [], ...extra });
const rests = (sig, text, opts) => RM.checkRests(model(sig, text), opts).correct;
const beams = (sig, text, joined) => RM.checkBeams(model(sig, text, { beams: joined })).correct;

describe("rests that show the beats", () => {
  it.each([
    ["2/2", "q hr q", "q qr qr q"], ["3/2", "h wr", "h hr hr"], ["4/2", "h wr h", "h hr hr h"], ["3/8", "8 qr", "8 8r 8r"],
    ["6/8", "8 hr 8", "8 8r 8r qr 8"], ["6/8", "q qr q", "q 8r 8r q"], ["9/8", "q. h.r", "q. q.r q.r"], ["12/8", "q. h.r q.", "q. q.r q.r q."],
    ["2/4", "8 qr 8", "8 8r 8r 8"], ["3/4", "q hr", "q qr qr"], ["4/4", "q hr q", "q qr qr q"], ["5/4", "8 qr 8 h.", "8 8r 8r 8 h."],
  ])("in %s marks %s and accepts %s", (sig, hidden, clear) => {
    expect(RM.checkBarTotals(model(sig, hidden)).correct).toBe(true);
    expect(rests(sig, hidden)).toBe(false);
    expect(RM.checkBarTotals(model(sig, clear)).correct).toBe(true);
    expect(rests(sig, clear)).toBe(true);
  });

  it("allows half a bar of four beats, a whole-bar rest, and what writers differ on", () => {
    [["4/4", "h hr"], ["4/2", "w wr"], ["12/8", "h.r h."], ["3/4", "hr q"], ["3/4", "wr"], ["6/8", "8 qr q."], ["5/8", "q qr 8"]]
      .forEach(([sig, text]) => expect(rests(sig, text), `${sig} ${text}`).toBe(true));
  });

  it("wants one rest for a silent beat only where that is the question", () => {
    expect(rests("3/2", "h qr qr hr")).toBe(true);
    expect(rests("3/2", "h qr qr hr", { whole: true })).toBe(false);
    expect(rests("6/8", "q. 8r 8r 8r", { whole: true })).toBe(false);
    expect(rests("6/8", "q. 8r qr", { whole: true })).toBe(false);
    expect(rests("6/8", "q. qr 8r", { whole: true })).toBe(true);
  });

  it("counts each bar from its own bar line, and an upbeat back from the first", () => {
    const upbeat = RM.valueTicks("8", 0);
    const ending = (text) => RM.check({ check: "bar-total", upbeat }, model("6/8", `8 q. q. ${text}`, { barlines: [0, 2] }));
    expect(ending("8 8r 8r qr").correct).toBe(true);
    const hidden = ending("8 hr");
    expect(hidden.correct).toBe(false);
    expect(Object.keys(hidden.marks.columns)).toEqual(["4"]);
    expect(hidden.hint).not.toMatch(/partway/);
  });

  it("mentions a hidden beat in a composed ending without calling it an error", () => {
    const A = { letter: "A", accidental: 0, octave: 4 };
    const written = model("6/8", "8 hr 8 h.", { barlines: [2] });
    written.events.forEach((e) => { e.notes = [A]; });
    const notes = endingNotes.notesOn({ model: written, bars: 2, lead: A, key: "A", mode: "minor" });
    expect(notes.filter((n) => /hides where a beat starts/.test(n.text)).map((n) => n.kind)).toEqual(["idea"]);
    expect(notes.some((n) => n.kind === "fix")).toBe(false);
  });
});

describe("beams that show the beats", () => {
  it("accepts a minim beat whole or in twos, but no beam across two beats", () => {
    expect(beams("2/2", "8 8 8 8 h", [[0, 3]])).toBe(true);
    expect(beams("2/2", "8 8 8 8 h", [[0, 1], [2, 3]])).toBe(true);
    expect(beams("3/2", "q 8 8 8 8 q h", [[1, 4]])).toBe(false);
    expect(beams("2/2", "8 8 8 8 h", [[0, 2]])).toBe(false);
  });

  it("wants the quavers of 3/8 under one beam, and those of 4/8 in halves", () => {
    expect(beams("3/8", "8 8 8", [[0, 2]])).toBe(true);
    expect(beams("3/8", "8 8 8", [])).toBe(false);
    expect(beams("3/8", "16 16 16 16 16 16", [[0, 1], [2, 3], [4, 5]])).toBe(true);
    expect(beams("3/8", "16 16 16 16 16 16", [[0, 2], [3, 5]])).toBe(false);
    expect(beams("4/8", "8 8 8 8", [[0, 1], [2, 3]])).toBe(true);
    expect(beams("4/8", "8 8 8 8", [[0, 3]])).toBe(false);
  });
});

describe("grouping in the questions", () => {
  const METRES = { 1: "rhythm.time-signature.simple.g1", 2: "rhythm.time-signature.simple.g2", 3: "rhythm.metre.simple-compound", 4: "rhythm.metre.simple-compound.g4", 5: "rhythm.metre.irregular" };

  it.each(GRADES)("Grade %i asks about a rest that hides a beat in every time signature it can", (grade) => {
    const r = rng.create(`rests-${grade}`);
    const seen = new Set();
    const answers = { long: 0, side: 0 };
    for (let i = 0; i < 1500; i++) {
      const q = examForms.FORMS[METRES[grade]].rests(r);
      const [spec] = staffSpecsIn(q.prompt);
      const shown = { timeSignature: spec.timeSignature, events: spec.notes, barlines: [] };
      const fills = RM.checkBarTotals(shown).correct;
      const clear = RM.checkRests(shown).correct;
      expect(q.answer).toMatch(!fills ? /too (long|short)/ : clear ? /it is correct/ : /hides a beat/);
      if (/hides/.test(q.answer)) {
        seen.add(q.meta.sig);
        const corrected = staffSpecsIn(q.explanation).pop();
        const right = { timeSignature: corrected.timeSignature, events: corrected.notes, barlines: [] };
        expect(RM.checkBarTotals(right).correct && RM.checkRests(right).correct).toBe(true);
      }
      if (/correct/.test(q.answer) && spec.notes.some((n, k) => n.rest && spec.notes[k + 1]?.rest)) answers.side++;
    }
    expect([...seen].sort()).toEqual(SCOPE[grade].timeSignatures.filter((sig) => !RM.metre(sig).quaverGroups).sort());
    expect(answers.side, "rests side by side do not mark a fault").toBeGreaterThan(20);
  });

  it.each([2, 3])("Grade %i has bars to fill with rests that only good grouping completes", (grade) => {
    const id = `rhythm.bar-completion.construct.g${grade}`;
    const { topic } = families(content.grades).find((f) => f.id === id);
    const r = rng.create(id);
    const seen = new Set();
    for (let i = 0; i < 200; i++) {
      const { buildTask: bt } = topic.questions.forObjective(id, r);
      seen.add(bt.timeSignature);
      const written = bt.rhythm.slice(0, -1);
      const from = written.reduce((t, e) => t + RM.valueTicks(e.duration, e.dots), 0);
      const { bar, beat } = RM.metre(bt.timeSignature);
      const fill = (values) => RM.check(bt.check, { timeSignature: bt.timeSignature, barlines: [], events: [...written, ...values.map((v) => ({ ...v, rest: true }))] });
      const clear = RM.clearRests(bt.timeSignature, from);
      expect(fill(clear).correct).toBe(true);
      clear.forEach((v) => expect(SCOPE[grade].rests).toContain(RM.valueName({ ...v, rest: true })));
      const smallest = RM.valueTicks("16", 0);
      if (bar - from >= beat) expect(fill(Array.from({ length: (bar - from) / smallest }, () => ({ duration: "16", dots: 0 }))).correct, "small rests alone").toBe(false);
    }
    expect([...seen].sort()).toEqual([...SCOPE[grade].added.timeSignatures].sort());
  });

  it("prints no badly grouped rest and no quavers of 3/8 or 4/8 left apart, in any written question", () => {
    const faults = [];
    families(content.grades).filter((f) => f.grade <= 5 && !f.id.startsWith("aural")).forEach((f) => {
      const r = rng.create(`printed-${f.id}`);
      for (let i = 0; i < 25; i++) {
        const q = f.topic.questions.forObjective(f.id, r);
        // A choice or a marked rest may be wrong on purpose; the explanation never is.
        const asked = q.meta.examForm === "rests" || q.buildTask ? [] : staffSpecsIn(q.prompt);
        [...asked, ...staffSpecsIn(q.explanation || "")].flatMap((s) => s.staves || [s])
          .filter((s) => s.timeSignature && !(s.tuplets || []).length).forEach((s) => {
            const heads = s.notes.map((n) => [].concat(n)[0]).map((n) => ({ ...n, duration: n.duration || "q" }));
            const m = { timeSignature: s.timeSignature, events: heads, barlines: s.barlines || [], beams: s.beams || [] };
            if (!RM.checkBarTotals(m).correct) return;
            if (!RM.checkRests(m).correct) faults.push(`${f.id}: rests in ${s.timeSignature}`);
            const { beamUnit, beat } = RM.metre(s.timeSignature);
            if (beamUnit > beat && !heads.some((e) => e.rest && e.duration === "w") && !RM.checkBeams(m).correct) faults.push(`${f.id}: beams in ${s.timeSignature}`);
          });
      }
    });
    expect([...new Set(faults)]).toEqual([]);
  });
});
