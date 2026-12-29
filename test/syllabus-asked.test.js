// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
// What the syllabus lists for a grade is really asked, and not only counted as covered.
import { describe, expect, it } from "vitest";
import curriculum from "../src/core/curriculum-manifest.js";
import scoreAnalysis from "../src/content/generators/score-analysis.js";
import realMusic from "../src/content/real-music.js";
import rhythmBuild from "../src/content/generators/rhythm-build.js";
import RM from "../src/rhythm-model.js";
import { families } from "./question-families.js";

const { rng, content, notation: N, music: M } = globalThis.MTT;
const SCOPE = curriculum.WRITTEN_SCOPE;
await realMusic.load();
const drawn = (id, count) => {
  const { topic } = families(content.grades).find((f) => f.id === id);
  const r = rng.create(`asked-${id}`);
  return Array.from({ length: count }, () => topic.questions.forObjective(id, r));
};
const share = (list, test) => list.filter(test).length / list.length;
const isPlain = (e) => e.duration === "8" && !e.dots && !e.rest;

describe("triplets", () => {
  const tasks = drawn("rhythm.tuplet.construct.triplet", 400).map((q) => q.buildTask);
  const groups = tasks.flatMap((t) => t.check.tuplets.map(([a, b]) => t.rhythm.slice(a, b + 1)));

  it("come in semiquavers, quavers, crotchets and minims, with a rest in any place", () => {
    for (const value of ["16", "8", "q", "h"]) expect(share(groups, (g) => g[0].duration === value), value).toBeGreaterThan(0.1);
    for (const at of [0, 1, 2]) expect(share(groups, (g) => g[at].rest), at).toBeGreaterThan(0.05);
  });

  it("make every bar add up", () => {
    for (const t of tasks) {
      const { bar } = RM.metre(t.timeSignature);
      const spans = RM.spans({ events: t.rhythm, tuplets: t.check.tuplets });
      [...t.barlines, t.rhythm.length - 1].forEach((end, i) => expect(spans[end][1]).toBe((i + 1) * bar));
    }
  });

  it("can be marked in only one place", () => {
    for (const t of tasks.filter((x) => x.check.tuplets.length === 1)) {
      const { bar } = RM.metre(t.timeSignature);
      const joined = RM.joinSet(t.beams);
      const whole = (i) => i < 0 || i >= t.rhythm.length - 1 || !joined.has(i);
      const right = t.rhythm.flatMap((e, i) => {
        const run = t.rhythm.slice(i, i + 3);
        if (run.length < 3 || run.some((x) => x.duration !== e.duration || x.dots)) return [];
        const spans = RM.spans({ events: t.rhythm, tuplets: [[i, i + 2, 2]] });
        const fills = [...t.barlines, t.rhythm.length - 1].every((end, b) => spans[end][1] === (b + 1) * bar);
        return fills && whole(i - 1) && whole(i + 2) ? [i] : [];
      });
      expect(right.filter((i) => i !== t.check.tuplets[0][0])).toEqual([]);
    }
  });
});

describe("the shortest values of Grade 3", () => {
  it.each(["rhythm.beaming.g3", "rhythm.barlines.g3", "rhythm.upbeat.barlines", "rhythm.bar-completion.construct.g3"].filter((id) => families(content.grades).some((f) => f.id === id)))("%s has them in compound time", (id) => {
    const compound = drawn(id, 200).map((q) => q.buildTask).filter((t) => t && RM.metre(t.timeSignature).compound);
    expect(share(compound, (t) => t.rhythm.some((e) => e.duration === "32"))).toBeGreaterThan(0.2);
  });

  it("are grouped in the exam's own form", () => {
    const bars = drawn("rhythm.metre.simple-compound", 200).flatMap((q) => N.staffSpecs(q.prompt + q.choices.join("")));
    expect(bars.some((spec) => spec.notes.some((n) => n.duration === "32"))).toBe(true);
  });
});

describe("beaming in 5/4 and 7/4", () => {
  const tasks = drawn("rhythm.beaming.g5", 400).map((q) => q.buildTask).filter((t) => t && ["5/4", "7/4"].includes(t.timeSignature));

  it("is asked", () => expect(tasks.length).toBeGreaterThan(60));

  it("never turns on whether plain quavers may be joined over two beats", () => {
    for (const { timeSignature, rhythm } of tasks) {
      const { beat } = RM.metre(timeSignature);
      const spans = RM.spans({ events: rhythm });
      const quaverBeats = spans.flatMap(([from], i) => (from % beat === 0 && isPlain(rhythm[i]) && rhythm[i + 1] && isPlain(rhythm[i + 1]) ? [from] : []));
      expect(quaverBeats.filter((from) => quaverBeats.includes(from + beat))).toEqual([]);
      spans.forEach(([from], i) => { if (from % beat && isPlain(rhythm[i]) && i + 1 < rhythm.length && isPlain(rhythm[i + 1])) expect(RM.beamable(rhythm[i - 1])).toBe(true); });
    }
  });
});

describe("rewriting a melody", () => {
  const ledgers = (n, clef) => Math.max(0, Math.floor((Math.abs(M.diatonic(n) - N.middleLine(clef)) - 4) / 2));
  it.each([["notation.rewrite.octave.g3", 3], ["notation.rewrite.clef.g4", 4], ["notation.transpose.melody", 5]])("%s goes past one ledger line, and never past three", (id) => {
    const most = drawn(id, 300).filter((q) => q.buildTask).map(({ buildTask: t }) => Math.max(...t.target.flat().map((n) => ledgers(n, t.clef))));
    expect(share(most, (x) => x > 1)).toBeGreaterThan(0.08);
    expect(Math.max(...most)).toBeLessThanOrEqual(3);
  });
});

describe("transposing a melody", () => {
  const questions = drawn("notation.transpose.melody", 300);
  it("uses minor keys, and notes outside the key signature", () => {
    expect(share(questions, (q) => /minor<?/.test(q.prompt))).toBeGreaterThan(0.3);
    expect(share(questions, (q) => { const [spec] = N.staffSpecs(q.prompt); return spec.notes.some((n) => M.noteInKey(M.diatonic(n), spec.keySignature).accidental !== n.accidental); })).toBeGreaterThan(0.2);
  });
  it("needs no double sharp or flat", () => {
    for (const q of questions) for (const n of q.buildTask ? q.buildTask.target.flat() : []) expect(Math.abs(n.accidental)).toBeLessThan(2);
  });
});

describe("naming intervals", () => {
  it.each([["intervals.quality.identify.g4", 4], ["intervals.quality.g5", 5]])("%s asks every number about as often", (id) => {
    const answers = drawn(id, 700).map((q) => q.answer.split(" ").at(-1));
    for (const number of ["2nd", "3rd", "4th", "5th", "6th", "7th", "octave"]) expect(share(answers, (a) => a === number), number).toBeGreaterThan(0.04);
  });

  it.each(["intervals.quality.g5", "intervals.compound"])("%s often needs its key signature", (id) => {
    const signed = drawn(id, 300).map((q) => N.staffSpecs(q.prompt)[0]).filter((s) => s.keySignature);
    expect(signed.length).toBeGreaterThan(60);
    for (const { keySignature, notes } of signed) {
      expect(notes.some((n) => M.noteInKey(M.diatonic(n), keySignature).accidental)).toBe(true);
      expect(SCOPE[5].majorKeys.map((k) => M.keySignature(k, "major").count)).toContain(keySignature.count);
    }
  });

  it("does not let the key signature give the accidental to write", () => {
    const signed = drawn("intervals.construct.g5", 500).map((q) => q.buildTask).filter((t) => t.keySignature);
    const needsOwnSign = ({ target, keySignature }) => { const [n] = target[1] instanceof Array ? target[1] : [target[1]]; return M.noteInKey(M.diatonic(n), keySignature).accidental !== n.accidental; };
    expect(share(signed, needsOwnSign)).toBeGreaterThan(0.2);
  });

  it("asks about compound intervals only above an octave", () => {
    for (const q of drawn("intervals.compound", 400)) expect(q.meta.number).toBeGreaterThan(8);
  });

  it("includes the augmented unison in a score", () => {
    const r = rng.create("chromatic-semitones");
    const parts = Array.from({ length: 500 }, (_, i) => scoreAnalysis.scoreQuestion(r, 6 + (i % 3))).flatMap((q) => q.extract.parts);
    const offered = (name) => parts.filter((p) => (p.choices || []).includes(name));
    expect(parts.map((p) => p.answer)).toContain("augmented unison");
    expect(offered("diminished unison")).toEqual([]);
    // Offered beside 2nds as well, so seeing it does not give the answer.
    expect(share(offered("augmented unison"), (p) => p.answer === "augmented unison")).toBeLessThan(0.6);
  });
});

it("triplets and duplets are marked in every value the syllabus gives them", () => {
  for (const [stage, kind] of [[2, "triplet"], [4, "duplet"]]) {
    const values = Object.keys(rhythmBuild.TUPLET_KINDS[kind].values).map((duration) => RM.VALUE_NAME[duration]);
    expect(values.sort()).toEqual([...curriculum.TUPLET_VALUES[stage][kind]].sort());
  }
});

it("duplets come in semiquavers, quavers and crotchets, and irregular groups in semiquavers and quavers", () => {
  for (const [kind, values] of [["duplet", ["16", "8", "q"]], ["irregular", ["16", "8"]]]) {
    const first = drawn(`rhythm.tuplet.construct.${kind}`, 200).map(({ buildTask: t }) => t.rhythm[t.check.tuplets[0][0]].duration);
    for (const value of values) expect(share(first, (d) => d === value), `${kind} ${value}`).toBeGreaterThan(0.2);
  }
});

it("grace notes are an ornament of their own, and a turn has its other name", () => {
  for (const id of ["terminology.ornaments.sound", "terminology.ornaments.sign", "terminology.ornaments.realise"]) {
    expect(drawn(id, 200).some((q) => q.meta.about.includes("grace notes")), id).toBe(true);
  }
  expect(drawn("terminology.ornaments.sound", 200).filter((q) => q.meta.about.includes("turn")).every((q) => q.explanation.includes("upper turn"))).toBe(true);
});
