// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
// What is ringed on the music once a question is answered, read back from the printed staves.
import { describe, expect, it } from "vitest";
import topics from "../src/core/topics.js";
import analysis from "../src/content/generators/score-analysis.js";
import extractGen from "../src/content/generators/extract.js";

const { rng, music: M, notation: N, content } = globalThis.MTT;
const DRAWS = 25;
const GRADES = [1, 2, 3, 4, 5];

const stavesIn = (prompt) => N.staffSpecs(prompt).map((spec) => spec.staves || [spec]);
const columnAt = (staves, [staff, stave, voice, column]) => [N.voicesOf(staves[staff][stave])[voice][column]].flat();
const notesAt = (staves, place) => (place.length > 4 ? [columnAt(staves, place)[place[4]]] : columnAt(staves, place));

const asked = topics.list(content).flatMap((topic) => topic.objectives.map(({ id }) => ({ id, topic })))
  .filter(({ id }) => !id.startsWith("aural"))
  .map(({ id, topic }) => ({ id, questions: Array.from({ length: DRAWS }, (_, i) => topic.questions.forObjective(id, rng.create(`rings-${i}`))) }));
const all = asked.flatMap(({ id, questions }) => questions.flatMap((q) => [q, ...(q.extract ? q.extract.parts : [])]
  .filter((x) => x.rings).map((x) => ({ id, prompt: q.prompt, ...x, staves: stavesIn(q.prompt) }))));

describe("rings", () => {
  it("are each on a note or rest that is printed, and say what they mark", () => {
    expect(all.length).toBeGreaterThan(500);
    all.forEach(({ id, rings, staves }) => {
      expect(rings.some((r) => !r.isNear), id).toBe(true);
      rings.forEach(({ says, at }) => {
        expect(says.replace(/, not counted$/, ""), id).toMatch(/\S/);
        expect(at.length, id).toBeGreaterThan(0);
        at.forEach((group) => {
          expect(group.length, `${id}: ${says}`).toBeGreaterThan(0);
          group.forEach((place) => notesAt(staves, place).forEach((n) => expect(n && !n.gap && !!n.letter, `${id}: ${says} ${place}`).toBe(true)));
        });
      });
    });
  });

  it("never mark the same notes as both the answer and a mistake for it", () => {
    all.forEach(({ id, rings }) => {
      const [right, near] = [false, true].map((isNear) => rings.filter((r) => !!r.isNear === isNear).flatMap((r) => r.at.map((group) => JSON.stringify(group))));
      expect(right.filter((group) => near.includes(group)), id).toEqual([]);
    });
  });

  it("come with every question that is answered by finding notes in a passage", () => {
    const always = ["keys.scale.check.g1", "keys.minor-scale.forms", "keys.minor-scale.melodic-descending", "harmony.tune-devices.g6", "harmony.tune-devices.g7",
      "harmony.passage-features.g7", "harmony.four-part.faults", "harmony.modulation.unrelated"];
    const asks = /semitone<\/b> apart|Two notes are wrong|sharps or flats are missing|accidental they do <b>not<\/b> need|Which device|Which of these does it have|what is wrong with this four-part|breaks off just before|Which form is it|correctly written <b>.* melodic minor/;
    const found = asked.filter(({ id }) => always.includes(id)).flatMap(({ questions }) => questions).concat(asked.flatMap(({ questions }) => questions)).filter((q) => asks.test(q.prompt));
    expect(found.length).toBeGreaterThan(200);
    found.forEach((q) => expect(q.rings, N.plainText(q.prompt, true)).toBeDefined());
  });
});

// Extract parts whose answer is a sign or a word, or whose notes are starred from the start.
const WITHOUT = ["tempo", "dynamic", "time", "marked", "instrument", "key"];

describe("rings on an extract", () => {
  const sets = GRADES.flatMap((grade) => Array.from({ length: 120 }, (_, i) => extractGen.extractQuestion(rng.create(`ring-set-${i}`), grade)));
  const parts = sets.flatMap((q) => q.extract.parts.map((p) => ({ ...p, staves: stavesIn(q.prompt) })));
  const ofKind = (kind) => parts.filter((p) => p.kind === kind);
  const answerOf = (p) => (p.format === "trueFalse" ? (p.answer === "True" ? p.claim : null) : p.answer);
  const namesIn = (p, isNear) => p.rings.filter((r) => !!r.isNear === isNear).flatMap((r) => r.at.map((group) => group.flatMap((place) => notesAt(p.staves, place))));

  it("show the answer to every kind of part that the notes settle", () => {
    parts.filter((p) => !WITHOUT.includes(p.kind)).forEach((p) => expect(p.rings, `${p.kind}: ${p.prompt}`).toBeDefined());
  });

  it("mark as many as the answer to a count", () => {
    const counts = [...ofKind("count-pitch"), ...ofKind("interval-count"), ...ofKind("values").filter((p) => !/bars|In which bar|is in bar/.test(p.prompt)), ...ofKind("articulation").filter((p) => /many|number/.test(p.prompt))]
      .filter((p) => answerOf(p) !== null);
    expect(counts.length).toBeGreaterThan(60);
    counts.forEach((p) => expect(String(p.rings.filter((r) => !r.isNear).flatMap((r) => r.at).length), p.prompt).toBe(answerOf(p)));
  });

  it("mark intervals of the size asked for, and as near misses those as wide on the stave but of another type", () => {
    const counted = ofKind("interval-count");
    expect(counted.some((p) => p.rings.length > 1)).toBe(true);
    counted.forEach((p) => {
      const [, asked] = /by an? (\w+ \w+) from/.exec(p.prompt);
      const name = (pair) => M.interval(...M.byPitch(pair)).name;
      namesIn(p, false).forEach((pair) => expect(name(pair)).toBe(asked));
      namesIn(p, true).forEach((pair) => {
        expect(name(pair)).not.toBe(asked);
        expect(name(pair).split(" ")[1]).toBe(asked.split(" ")[1]);
      });
    });
  });

  it("mark the highest and lowest notes, and the next to them", () => {
    [["highest", 1], ["lowest", -1]].forEach(([kind, way]) => ofKind(kind).forEach((p) => {
      const pitches = p.staves.flat().flatMap((s) => s.notes.flatMap((c) => [c].flat())).filter((n) => !n.rest).map((n) => way * M.spelledToMidi(n));
      const ranked = [...new Set(pitches)].sort((a, b) => b - a);
      [false, true].forEach((isNear, k) => {
        const ringed = namesIn(p, isNear).flat().map((n) => way * M.spelledToMidi(n));
        expect(new Set(ringed)).toEqual(new Set([ranked[k]]));
        expect(ringed).toHaveLength(pitches.filter((x) => x === ranked[k]).length);
      });
    }));
  });

  it("mark every kind of part on a real score whose notes are not starred", () => {
    [6, 7, 8].forEach((grade) => Array.from({ length: 40 }, (_, i) => analysis.scoreQuestion(rng.create(`ring-score-${i}`), grade)).forEach((q) => {
      q.extract.parts.filter((p) => !p.isMarked && p.kind !== "composer").forEach((p) => {
        expect(p.rings, p.kind).toBeDefined();
        // Each is in the bar or bars that the explanation or the question names.
        p.rings.flatMap((r) => r.at).flat().forEach((place) => notesAt(stavesIn(q.prompt), place).forEach((n) => expect(n.letter && !n.rest, p.kind).toBeTruthy()));
      });
    }));
  });
});
