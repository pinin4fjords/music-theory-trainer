// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, it, expect, vi, afterEach } from "vitest";
import audio from "../src/audio.js";

const { rng, content, music: M, notation } = globalThis.MTT;
const topics = content.grades.flatMap((g) => g.topics);
const ask = (topicId, objective, n = 300) => {
  const r = rng.create("parts-" + objective);
  const topic = topics.find((t) => t.id === topicId);
  return Array.from({ length: n }, () => topic.questions.forObjective(objective, r));
};
const sounded = (q) => {
  const events = vi.spyOn(audio, "events").mockImplementation(() => {});
  q.audio();
  const [list] = events.mock.calls.at(-1);
  events.mockRestore();
  return list.map((e) => M.byPitch(e.notes));
};

afterEach(() => vi.restoreAllMocks());

describe("chords that resolve in Grade 7 and 8 questions", () => {
  it.each([["g8-secondary-dominant", "harmony.secondary-dominants"], ["g8-aug-sixth", "harmony.augmented-sixths"]])(
    "%s sounds two chords every time, with no consecutive 5ths or octaves", (topicId, objective) => {
      for (const q of ask(topicId, objective)) {
        const chords = sounded(q);
        expect(chords, q.prompt).toHaveLength(2);
        expect(M.consecutives(...chords), q.explanation).toEqual([]);
      }
    });

  it("draws a secondary dominant with its 3rd rising and its 7th falling by step", () => {
    for (const q of ask("g8-secondary-dominant", "harmony.secondary-dominants")) {
      const { staves: [{ notes: [[third, , seventh], [root, goal]] }] } = notation.staffSpecs(q.explanation)[0];
      expect(M.spelledToMidi(root) - M.spelledToMidi(third)).toBe(1);
      expect(M.diatonic(goal)).toBe(M.diatonic(seventh) - 1);
    }
  });
});

describe("Grade 7 suspension questions", () => {
  it("draw each suspension prepared as a consonance over another bass note", () => {
    const specs = ask("g7-figured-bass", "harmony.figured-bass.suspensions").flatMap((q) => notation.staffSpecs(q.prompt + q.choices.join("")));
    expect(specs.length).toBeGreaterThan(300);
    for (const { notes: [[early, prepared], [bass, kept], [held]] } of specs) {
      expect(M.sameSpelling(prepared, kept)).toBe(true);
      expect(M.sameSpelling(early, bass)).toBe(false);
      expect(M.sameSpelling(held, bass)).toBe(true);
      expect(M.interval(early, prepared).quality).toMatch(/^(perfect|major|minor)$/);
      expect([2, 4, 5]).toContain((M.diatonic(prepared) - M.diatonic(early)) % 7);
    }
  });
});
