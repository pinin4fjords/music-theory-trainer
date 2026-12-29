// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
// Notes and rests are grouped to show the beats of every time signature, wherever
// the app prints, asks for or marks them.
import { describe, it, expect } from "vitest";
import RM from "../src/rhythm-model.js";
import endingNotes from "../src/core/ending-notes.js";
import examForms from "../src/content/exam-forms.js";
import { families } from "./question-families.js";
import { model } from "./rhythm-shorthand.js";
import auralHelpers from "../src/content/aural/helpers.js";
import teach from "../src/core/teach.js";
import givesAway from "../src/core/gives-away.js";
import rhythmBuild from "../src/content/generators/rhythm-build.js";
import rhythmForms from "../src/content/generators/rhythm-forms.js";

const { rng, content, curriculum, notation } = globalThis.MTT;
const { BEAMED_METRES } = rhythmBuild;
const SCOPE = curriculum.WRITTEN_SCOPE;
const GRADES = [1, 2, 3, 4, 5];

const rests = (sig, text, opts) => RM.checkGrouping(model(sig, text), opts).correct;
const beams = (sig, text, joined) => RM.checkBeams(model(sig, text, { beams: joined })).correct;

describe("rests that show the beats", () => {
  it.each([
    ["2/2", "q hr q", "q qr qr q"], ["3/2", "h wr", "h hr hr"], ["4/2", "h wr h", "h hr hr h"], ["3/8", "8 qr", "8 8r 8r"],
    ["6/8", "8 hr 8", "8 8r 8r qr 8"], ["6/8", "q qr q", "q 8r 8r q"], ["9/8", "q. h.r", "q. q.r q.r"], ["12/8", "q. h.r q.", "q. q.r q.r q."],
    ["2/4", "8 qr 8", "8 8r 8r 8"], ["3/4", "q hr", "q qr qr"], ["4/4", "q hr q", "q qr qr q"], ["5/4", "8 qr 8 h.", "8 8r 8r 8 h."],
    ["3/2", "h h.r qr", "h hr hr"], ["4/2", "h h.r qr h", "h hr hr h"], ["3/8", "8 8.r 16r", "8 8r 8r"], ["4/4", "q q.r 8r q", "q qr qr q"],
    ["4/4", "h.r q", "hr qr q"], ["4/2", "w.r h", "wr hr h"], ["6/8", "h q", "q. 8 q"], ["6/8", "8 h 8", "8 q q 8"], ["9/8", "q h q.", "q 8 q. q."],
  ])("in %s marks %s and accepts %s", (sig, hidden, clear) => {
    expect(RM.checkBarTotals(model(sig, hidden)).correct).toBe(true);
    expect(rests(sig, hidden)).toBe(false);
    expect(RM.checkBarTotals(model(sig, clear)).correct).toBe(true);
    expect(rests(sig, clear)).toBe(true);
  });

  it("allows half a bar of four beats, a whole-bar rest, and what writers differ on", () => {
    [["4/4", "h hr"], ["4/2", "w wr"], ["12/8", "h.r h."], ["3/4", "hr q"], ["3/4", "wr"], ["6/8", "8 qr q."], ["5/8", "q qr 8"], ["3/4", "q.r 8 q"],
      ["3/4", "8 q q 8"], ["4/4", "q h q"], ["9/8", "h. q."]]
      .forEach(([sig, text]) => expect(rests(sig, text), `${sig} ${text}`).toBe(true));
  });

  it("wants one rest for a silent beat only where that is the question", () => {
    expect(rests("3/2", "h qr qr hr")).toBe(true);
    expect(rests("3/2", "h qr qr hr", { whole: true })).toBe(false);
    expect(rests("6/8", "q. 8r 8r 8r", { whole: true })).toBe(false);
    expect(rests("6/8", "q. 8r qr", { whole: true })).toBe(false);
    expect(rests("6/8", "q. qr 8r", { whole: true })).toBe(true);
    for (const [sig, text] of [["3/2", "q 16r 16r 16r 16r hr hr"], ["2/2", "q 8r 8r hr"], ["6/8", "q 16r 16r q.r"], ["6/8", "8 8.r 16r q.r"], ["4/2", "w h.r qr"]]) {
      expect(rests(sig, text)).toBe(true);
      expect(rests(sig, text, { whole: true }), `${sig} ${text}`).toBe(false);
    }
    expect(rests("6/8", "8 qr q.r", { whole: true })).toBe(true);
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
    expect(beams("4/8", "8 8 8 8", [[0, 3]])).toBe(true);
    expect(beams("4/8", "16 16 8 8 8", [[0, 4]])).toBe(false);
  });

  it("accepts the quavers of a dotted-minim beat split at any crotchet", () => {
    expect(beams("6/4", "8 8 8 8 8 8 h.", [[0, 1], [2, 5]])).toBe(true);
    expect(beams("6/4", "8 8 8 8 8 8 h.", [[0, 2], [3, 5]])).toBe(false);
  });

  it("says which beam crosses a bar line", () => {
    const { message } = RM.checkBeams(model("3/8", "8 8 8 8 8 8", { barlines: [2], beams: [[0, 5]] }));
    expect(message).toBe("1 beam crosses a bar line.");
  });
});

describe("grouping in the questions", () => {
  const METRES = { 1: "rhythm.time-signature.simple.g1", 2: "rhythm.time-signature.simple.g2", 3: "rhythm.metre.simple-compound", 4: "rhythm.metre.simple-compound.g4", 5: "rhythm.metre.irregular" };

  it.each(GRADES.filter((grade) => grade > 1))("Grade %i asks about a rest that hides a beat in every time signature it can", (grade) => {
    const r = rng.create(`rests-${grade}`);
    const seen = new Set();
    const answers = { side: 0 };
    const verdicts = {};
    for (let i = 0; i < 1500; i++) {
      const q = examForms.FORMS[METRES[grade]].rests(r);
      const [spec] = notation.staffSpecs(q.prompt);
      const shown = { timeSignature: spec.timeSignature, events: spec.notes, barlines: [] };
      const fills = RM.checkBarTotals(shown).correct;
      const clear = RM.checkGrouping(shown).correct;
      expect(q.answer).toMatch(!fills ? /too (long|short)/ : clear ? /it is correct/ : /hides a beat/);
      const marked = spec.notes.find((n) => n.mark);
      (verdicts[`${q.meta.sig} ${RM.valueName(marked)}`] ||= []).push(q.answer);
      if (/hides/.test(q.answer)) {
        if (spec.notes.filter((n) => n.rest).length > 1) answers.hiddenWithOthers = true;
        seen.add(q.meta.sig);
        const corrected = notation.staffSpecs(q.explanation).pop();
        const right = { timeSignature: corrected.timeSignature, events: corrected.notes, barlines: [] };
        expect(RM.checkBarTotals(right).correct && RM.checkGrouping(right).correct).toBe(true);
      }
      if (/correct/.test(q.answer) && spec.notes.some((n, k) => n.rest && spec.notes[k + 1]?.rest)) answers.side++;
    }
    expect(answers.hiddenWithOthers).toBe(true);
    expect([...seen].sort()).toEqual(SCOPE[grade].timeSignatures.filter((sig) => !RM.metre(sig).quaverGroups).sort());
    // Which verdicts each sign has met, in metres where it has met several bars.
    Object.values(verdicts).filter((v) => v.length > 40).forEach((v) => {
      const most = Math.max(...v.map((a) => v.filter((b) => b === a).length));
      expect(most / v.length).toBeLessThan(0.75);
    });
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

  it.each(["rhythm.beaming.g2", "rhythm.bar-completion.construct.g2", "rhythm.beaming.g3", "rhythm.bar-completion.construct.g3", "rhythm.beaming.g4"])("does not ask for the bar that the lesson of %s shows", (id) => {
    const step = content.grades.flatMap(({ grade }) => teach.chapters(content, grade)).flatMap((c) => c.steps).find((s) => s.objectiveId === id);
    const r = rng.create(`step-${id}`);
    for (let i = 0; i < 150; i++) {
      const q = step.check(r);
      step.lesson.examples.forEach((x) => expect(givesAway.givesAway(x, q)).toBe(false));
    }
  });

  it("knows a finished bar by its rhythm", () => {
    const r = rng.create("known-bar");
    const id = "rhythm.bar-completion.construct.g3";
    const q = families(content.grades).find((f) => f.id === id).topic.questions.forObjective(id, r);
    const [spec] = notation.staffSpecs(q.explanation);
    expect(givesAway.givesAway({ spec }, q)).toBe(true);
    expect(givesAway.givesAway({ spec: { ...spec, timeSignature: "2/2" } }, q)).toBe(false);
    const otherNotes = spec.notes.map((n) => (n.rest ? n : { ...n, duration: "32" }));
    expect(givesAway.givesAway({ spec: { ...spec, notes: otherNotes } }, q), "the same rests").toBe(true);
  });

  it("judges only the length of a rest at Grade 1, whose syllabus groups notes and not rests", () => {
    const r = rng.create("rests-1");
    const seen = new Set();
    for (let i = 0; i < 600; i++) {
      const q = examForms.FORMS[METRES[1]].rests(r);
      const [spec] = notation.staffSpecs(q.prompt);
      const model = { timeSignature: spec.timeSignature, events: spec.notes, barlines: [] };
      const texts = [q.explanation, ...q.choices, ...Object.values(q.meta.choiceNotes)].join(" ");
      expect(texts).not.toMatch(/hide|where (each|a) beat starts/);
      if (RM.checkBarTotals(model).correct) expect(RM.checkGrouping(model).correct).toBe(true);
      expect(q.answer === "it is correct").toBe(RM.checkBarTotals(model).correct);
      seen.add(q.answer);
    }
    expect(seen.size).toBe(3);
  });

  it("gives the same hint for calling a rest correct, whatever is wrong with it", () => {
    const r = rng.create("hints");
    const wrong = Array.from({ length: 80 }, () => rhythmForms.restQuestion(r, 3)).filter((q) => q.answer !== "it is correct");
    expect(new Set(wrong.map((q) => q.meta.choiceNotes["it is correct"])).size).toBe(1);
  });

  it("leaves the time off a clapped rhythm that is followed by a question on it", () => {
    const html = auralHelpers.rhythmStaff("3/4", [[1, 0.5, 0.5, 1], [2, 1]], false);
    expect(html).not.toContain("3/4");
    expect(notation.staffSpecs(html)[0].beams).toEqual([[1, 2]]);
  });

  it("prints no badly grouped note, rest or beam in any written question", () => {
    const written = families(content.grades);
    expect(written.length).toBeGreaterThan(100);
    let staves = 0;
    const faults = [];
    written.forEach((f) => {
      const r = rng.create(`printed-${f.id}`);
      for (let i = 0; i < 25; i++) {
        const q = f.topic.questions.forObjective(f.id, r);
        // A choice or a marked rest may be wrong on purpose; the explanation never is.
        const asked = q.meta.examForm === "rests" || q.buildTask ? [] : notation.staffSpecs(q.prompt);
        [...asked, ...notation.staffSpecs(q.explanation || "")].flatMap((s) => s.staves || [s])
          .filter((s) => s.timeSignature && s.notes && !s.notes.flat().some((n) => n.gap) && !(s.tuplets || []).length).forEach((s) => {
            const heads = s.notes.map((n) => [].concat(n)[0]).map((n) => ({ ...n, duration: n.duration || "q" }));
            const m = { timeSignature: s.timeSignature, events: heads, barlines: s.barlines || [], beams: s.beams || [] };
            if (!RM.checkBarTotals(m).correct) return;
            // A real score keeps the values its edition prints. Only the beams are the app's own.
            if (q.meta.type !== "score" && !RM.checkGrouping(m).correct) faults.push(`${f.id}: values in ${s.timeSignature}: ${heads.map((e) => e.duration + ".".repeat(e.dots || 0) + (e.rest ? "r" : ""))}`);
            const wholeBarRest = heads.some((e) => e.rest && e.duration === "w");
            if (BEAMED_METRES.includes(s.timeSignature) && !wholeBarRest && !RM.checkBeams(m).correct) faults.push(`${f.id}: beams in ${s.timeSignature}`);
            staves++;
          });
      }
    });
    expect(staves).toBeGreaterThan(500);
    expect([...new Set(faults)]).toEqual([]);
  });
});
