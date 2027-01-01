// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
// What an aural question plays and marks is fair to someone doing what the test asks.
import { describe, expect, it } from "vitest";
import auralData from "../src/content/aural/data.js";
import exam from "../src/content/aural/exam.js";
import excerpts from "../src/content/aural/excerpts.js";
import harmonyGen from "../src/content/aural/generators/harmony.js";
import rhythmGen from "../src/content/aural/generators/rhythm.js";
import phraseEngine from "../src/content/aural/phrase-engine.js";
import RG from "../src/rhythm-grade.js";
import { drawMelodies } from "./melody-draws.js";
import { families } from "./question-families.js";

const { rng, content, music: M } = globalThis.MTT;
await excerpts.load();
const draw = (id, count) => {
  const { topic } = families(content.auralGrades).find((f) => f.id === id);
  const r = rng.create(`fidelity-${id}`);
  return Array.from({ length: count }, () => topic.questions.forObjective(id, r));
};

describe("tapping the pulse", () => {
  const PULSES = [0, 1, 2, 3].map((grade) => `aural-rhythm.pulse.perform.g${grade}`).filter((id) => families(content.auralGrades).some((f) => f.id === id));

  it.each(PULSES)("%s: lasts long enough to find the beat and then keep it going", (id) => {
    for (const { micTask: t } of draw(id, 300)) {
      expect(t.totalBeats).toBeGreaterThanOrEqual(16);
      expect((t.totalBeats * t.beatMs) / 1000).toBeGreaterThanOrEqual(9.99);
      expect(60000 / t.beatMs).toBeGreaterThanOrEqual(60);
      expect(60000 / t.beatMs).toBeLessThanOrEqual(120.001);
      const beats = Array.from({ length: t.totalBeats - 2 * t.beatsPerBar }, (_, i) => i + 2 * t.beatsPerBar);
      const toLastNote = Array.from({ length: t.lastNoteBeat + 1 }, (_, i) => i).slice(t.beatsPerBar);
      for (const tapped of [beats, beats.slice(0, -1), toLastNote]) {
        const result = RG.gradeTaps({ taps: tapped.map((b) => b * t.beatMs), targetBeatMs: t.beatMs, startMs: 0, totalBeats: t.totalBeats, lastNoteBeat: t.lastNoteBeat, beatsPerBar: t.beatsPerBar,
          accents: t.gradeAccents === false ? null : tapped.map((b) => b % t.beatsPerBar === 0) });
        if (tapped.length >= 4) expect(result.pass, `${tapped.length} of ${t.totalBeats} beats of ${t.beatsPerBar}: ${result.feedback}`).toBe(true);
      }
    }
  });

  it("is not passed by tapping only the opening", () => {
    const taps = Array.from({ length: 6 }, (_, i) => i * 500);
    expect(RG.gradeTaps({ taps, targetBeatMs: 500, startMs: 0, totalBeats: 12, beatsPerBar: 3, accents: taps.map((_, i) => i % 3 === 0) }).pass).toBe(false);
  });
});

it("a tune to clap back is never faster than a hand can keep", () => {
  // A semiquaver at 120 crotchets a minute.
  for (const { micTask } of draw("aural-rhythm.clap-metre.perform.g4", 1500)) expect(Math.min(...micTask.targetIOIs)).toBeGreaterThanOrEqual(124.9);
});

describe("the metre of a passage", () => {
  it("is not given away by a short piece in 6/8", () => {
    const r = rng.create("metre-seconds");
    for (let i = 0; i < 800; i++) {
      const id = rhythmGen.g7TimeSigQuestion(r).meta.stimulus.excerptId;
      if (!id) continue;
      const ex = excerpts.byId(id);
      const seconds = (excerpts.bars(ex) * ex.beatsPerBar * 60) / Math.min(120, Math.max(60, excerpts.speed(ex) / ex.beatUnit));
      expect(seconds, id).toBeGreaterThanOrEqual(9.99);
    }
  });

  it.each([[1, [2, 3]], [3, [2, 3, 4]]])("Grade %i plays real music long enough to find the beat, at a speed that can be clapped", (grade, options) => {
    const r = rng.create(`metre-${grade}`);
    const real = Array.from({ length: 400 }, () => rhythmGen.metreQuestion(grade, options)(r)).filter((q) => q.meta.stimulus.excerptId);
    expect(real.length).toBeGreaterThan(50);
    for (const q of real) {
      const ex = excerpts.byId(q.meta.stimulus.excerptId);
      expect(excerpts.bars(ex) * Number(ex.facts.metre[0]), ex.id).toBeGreaterThanOrEqual(16);
    }
  });
});

it("a Grade 3 echo may start on any note of the key chord", () => {
  const starts = drawMelodies("g3Echo", "fidelity", 300).map((m) => ((m.degrees[0] % 7) + 7) % 7);
  for (const degree of [0, 2, 4]) expect(starts.filter((d) => d === degree).length).toBeGreaterThan(50);
  expect(auralData.MELODY_SPECS.g2Echo.startsOn).toBe("tonic");
});

describe("chords to be named by ear", () => {
  const pcOf = (n) => ((n % 12) + 12) % 12;
  const KEYS = { major: ["C", "G", "F", "D"], minor: ["A", "E", "D", "B"] };

  it.each(["major", "minor"])("sound every note in a %s key, with no hint of a 7th over a plain V", (mode) => {
    const r = rng.create(`chords-${mode}`);
    for (let i = 0; i < 400; i++) {
      const seventh = r.bool();
      const p = phraseEngine.generatePhrase(r, { key: r.pick(KEYS[mode]), mode, metre: "4/4", accompaniment: "block", chordsNamed: true,
        cadence: "perfect", plan: [{ degree: 1 }, { degree: 4 }, { degree: 5, seventh, inversion: seventh ? 0 : r.int(0, 2) }, { degree: 1 }] });
      p.chords.forEach((chord, bar) => {
        const inBar = (melody) => p.events.filter((e) => (e.voice === "melody") === melody && Math.floor(e.at / 4) === bar).flatMap((e) => e.notes.map(pcOf));
        expect(inBar(false)).toEqual(expect.arrayContaining(chord.pcs));
        if (chord.degree === 5 && !chord.seventh) expect(inBar(true)).not.toContain(pcOf(M.pitchClass(p.key) + 5));
        if (chord.degree === 4) expect(inBar(true)).not.toContain(pcOf(M.pitchClass(p.key) + 2));
      });
    }
  });
});

describe("the key chord of a cadence", () => {
  it.each([[6, "C"], [7, "C"], [8, "A"]])("comes once, before the first of Grade %i's two playings", (grade, id) => {
    const part = exam.build(grade, "key-chord").tests.find((t) => t.id === id).parts.find((p) => p.task === "Name the cadence");
    expect(part).toMatchObject({ plays: 2, lead: true });
    expect(part.items[0].lead.chord.length).toBeGreaterThanOrEqual(3);
  });

  it("is in the mode of every tonic chord heard", () => {
    const r = rng.create("cadence-modes");
    for (const ask of [harmonyGen.g6CadenceQuestion, harmonyGen.g7CadenceQuestion, harmonyGen.g8CadenceQuestion]) {
      for (let i = 0; i < 300; i++) {
        const { excerptId } = ask(r).meta.stimulus;
        if (!excerptId) continue;
        const { mode, romans } = excerpts.byId(excerptId).facts.cadence;
        romans.filter((x) => M.romanDegree(x) === 1).forEach((x) => expect(/^i/.test(x), `${excerptId}: ${romans} in ${mode}`).toBe(mode === "minor"));
      }
    }
  });
});

it("a modulation starts in the mode of the key chord", () => {
  const r = rng.create("modulation-modes");
  const ids = new Set();
  const { topic } = families(content.auralGrades).find((f) => f.id.startsWith("aural-harmony.modulation"));
  for (let i = 0; i < 600; i++) ids.add(topic.questions(r).meta?.stimulus?.excerptId);
  expect(ids.size).toBeGreaterThan(3);
  expect([...ids].filter((id) => /t-uschung/.test(id))).toEqual([]);
});

it("a credit writes both of Mozart's catalogue numbers apart", () => {
  const works = [...excerpts.matching("metre"), ...excerpts.matching("clap")].map((ex) => ex.work);
  works.forEach((work) => expect(work).not.toMatch(/K\.\d{4,}|BWV 101[01]: movement/));
  expect(works.some((work) => /K\.\d+\/\d+[a-z]/.test(work))).toBe(true);
});
