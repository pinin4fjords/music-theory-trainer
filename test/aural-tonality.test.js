// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, it, expect, vi } from "vitest";
import M from "../src/music.js";
import audio from "../src/audio.js";
import exam from "../src/content/aural/exam.js";
import melodyEngine from "../src/content/aural/melody-engine.js";
import features from "../src/content/aural/generators/features.js";
import pitch from "../src/content/aural/generators/pitch.js";
import { leadingFaults } from "./melody-faults.js";
import { families } from "./question-families.js";

const { content, rng } = globalThis.MTT;

// Every tonality explanation names the home note and the mode it claims.
const CLAIM = /(?:comes to rest on|home note is) <b>([^<]+)<\/b>.*what makes the key (major|minor)/;

function played(play) {
  const spy = vi.spyOn(audio, "events").mockImplementation(() => {});
  play();
  const events = spy.mock.calls[0][0];
  spy.mockRestore();
  return events;
}

// What is wrong with a claim about the key of generated music, given what sounds.
function faults(explanation, play) {
  const [, home, mode] = CLAIM.exec(explanation);
  const tonic = M.pitchClass(home);
  const events = played(play);
  const lastOnset = Math.max(...events.map((e) => e.at));
  const ending = events.filter((e) => e.at === lastOnset).flatMap((e) => e.notes);
  const degrees = new Set(events.flatMap((e) => e.notes).map((n) => (n - tonic + 120) % 12));
  const out = [];
  if (Math.min(...ending) % 12 !== tonic) out.push("ends away from home");
  if (!degrees.has(mode === "minor" ? 3 : 4)) out.push("never sounds the 3rd");
  if (/perfect cadence/.test(explanation) && !events.some((e) => e.notes.length > 1)) out.push("names chords in music without any");
  return out;
}

// Checks each question that states a key, returning how many did.
function check(questions) {
  let claims = 0;
  for (const { q, audio, from } of questions) {
    if (!/what makes the key/.test(q.explanation || "") || q.meta.stimulus.source === "excerpt") continue;
    claims += 1;
    expect(faults(q.explanation, audio || q.audio), `${from}: ${q.explanation}`).toEqual([]);
  }
  return claims;
}

describe("a generated piece said to be in a key ends there, with its mode heard", () => {
  it("in every aural objective", () => {
    const drawn = families(content.auralGrades).flatMap(({ id, topic }) => Array.from({ length: 60 }, (_, i) =>
      ({ from: `${id} ${i}`, q: topic.questions.forObjective(id, rng.create(`key-${id}-${i}`)) })));
    expect(check(drawn)).toBeGreaterThan(100);
  });

  it("in every grade's aural test", () => {
    const drawn = exam.grades().flatMap((grade) => Array.from({ length: 60 }, (_, i) => exam.build(grade, `key-${grade}-${i}`))
      .flatMap((built) => built.tests.flatMap((t) => t.parts.flatMap((p) => p.items.map((q) => ({ from: `Grade ${grade} ${t.id}`, q, audio: p.audio }))))));
    expect(check(drawn)).toBeGreaterThan(30);
  });

  it.each(features.FEATURES.filter((f) => f !== "tonality" && f !== "style"))("beside a question on %s", (feature) => {
    const r = rng.create(`key-beside-${feature}`);
    const drawn = Array.from({ length: 300 }, () => features.piece(r, 7, [feature, "tonality"], ["2/4", "3/4", "4/4"]))
      .map((p) => ({ from: feature, q: features.ask(r, p, "tonality"), audio: features.pieceAudio(p) }));
    expect(check(drawn)).toBeGreaterThan(40);
  });
});

describe("the key of a piece", () => {
  it("is not said to be where real music comes to rest, as it may play on past its cadence", () => {
    const r = rng.create("key-real");
    const real = Array.from({ length: 200 }, () => features.tonalityQuestion(5)(r)).filter((q) => q.meta.stimulus.source === "excerpt");
    expect(real.length).toBeGreaterThan(50);
    for (const q of real) expect(q.explanation).not.toMatch(/comes to rest/);
  });

  it("is asked at Grade 8 whatever the texture, so leaving it out gives nothing away", () => {
    const ask = features.describeFeaturesQuestion(8);
    const generated = Array.from({ length: 400 }, (_, i) => ask(rng.create(`key-asked-${i}`))).filter((q) => q.meta.stimulus.source !== "excerpt");
    expect(generated.some((q) => /A single melodic line/.test(q.answer))).toBe(true);
    for (const q of generated) expect(q.describe.categories.map((c) => c.id)).toContain("tonality");
  });

  it("is heard in a melody to remember, which is called major or minor", () => {
    for (let i = 0; i < 200; i++) {
      const q = pitch.g4MemorySingQuestion(rng.create(`key-memory-${i}`));
      const degrees = q.micTask.targets.map((t) => (t.midi - q.micTask.targets.at(-1).midi + 120) % 12);
      expect(degrees).toContain(/minor-key/.test(q.prompt) ? 3 : 4);
    }
  });
});

describe("generated two-part and two-section music", () => {
  const pieces = (feature) => {
    const r = rng.create(`shape-${feature}`);
    return Array.from({ length: 600 }, () => features.piece(r, 7, [feature, "tonality"], ["2/4", "3/4", "4/4"]))
      .filter((p) => p.stim.source.kind !== "excerpt");
  };
  const line = (events, voice) => events.filter((e) => e.voice === voice).map((e) => e.notes[0]);
  const moves = (notes) => notes.slice(1).map((n, i) => Math.sign(n - notes[i]));

  it("has independent lines that move in opposite directions", () => {
    const twoLines = pieces("texture").filter((p) => p.facts.texture === "twoLines");
    expect(twoLines.length).toBeGreaterThan(20);
    for (const p of twoLines) {
      const lower = moves(line(p.stim.score.events, "inner"));
      expect(moves(line(p.stim.score.events, "melody")).some((m, i) => m * lower[i] < 0)).toBe(true);
    }
  });

  it("raises the 7th of a minor key where either line climbs to the key note, with no awkward interval", () => {
    const minor = pieces("texture").filter((p) => p.facts.texture === "twoLines" && p.facts.mode === "minor");
    const lines = minor.flatMap((p) => ["melody", "inner"].map((voice) => ({ notes: line(p.stim.score.events, voice), tonic: M.pitchClass(p.facts.key) })));
    for (const { notes, tonic } of lines) {
      expect(leadingFaults(notes, tonic)).toEqual([]);
      expect(melodyEngine.melodicFaults(notes, tonic, "minor")).toEqual([]);
    }
    expect(lines.some(({ notes, tonic }) => (notes.at(-2) - tonic) % 12 === 11)).toBe(true);
  });

  it("has an AB form whose second tune is not a varied repeat of the first", () => {
    const forms = pieces("structure").filter((p) => p.facts.form.name.startsWith("AB "));
    expect(forms.length).toBeGreaterThan(20);
    for (const p of forms) {
      const { events, beatsPerBar } = p.stim.score;
      const half = 4 * beatsPerBar;
      const tune = events.filter((e) => e.voice === "melody");
      const first = new Set(tune.filter((e) => e.at < half).map((e) => `${e.at}:${e.notes[0]}`));
      const second = tune.filter((e) => e.at >= half).slice(0, -1);
      expect(second.filter((e) => first.has(`${e.at - half}:${e.notes[0]}`)).length).toBeLessThan(second.length / 2);
    }
  });
});
