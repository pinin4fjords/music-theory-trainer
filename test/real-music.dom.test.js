// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
// @vitest-environment jsdom
// What a learner sees where a question needs scores that could not be loaded.
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { bootApp, buttonByText, main } from "./app-harness.js";
import realMusic from "../src/content/real-music.js";

const [score] = realMusic.data().scores.SCORES;

beforeEach(() => {
  vi.spyOn(realMusic, "data").mockReturnValue({ ...realMusic.data(), scores: { SCORES: [] } });
  vi.spyOn(realMusic, "failed").mockImplementation((collection) => collection !== "excerpts");
});
afterEach(() => vi.restoreAllMocks());

const boot = (state) => bootApp({ seed: "missing", state: { stateVersion: 4, srs: {}, settings: { grade: 8, gradeChosen: true, sound: false }, ...state } });

it("practice says the music is missing, not that the grade has no questions", () => {
  boot().router.navigate("quiz", { single: { topicId: "g8-score", objectiveId: "analysis.score.g8" } });
  expect(main().textContent).toMatch(/could not be loaded.*reload/);
  expect(main().textContent).not.toMatch(/being authored/);
  expect(buttonByText(/^Browse lessons$/)).toBeTruthy();
});

it("a chapter says so in place of its question, and can go on", () => {
  boot().router.navigate("teach", "g8-score");
  for (let k = 0; k < 20 && !/could not be loaded/.test(main().textContent); k++) buttonByText(/^Try a question$/).click();
  expect(main().textContent).toMatch(/could not be loaded.*reload/);
  buttonByText(/^Skip the question$/).click();
  expect(main().textContent).not.toMatch(/could not be loaded/);
});

it("a missed question says its score is missing", async () => {
  const miss = { at: 1, topicId: "g8-score", objectiveId: "analysis.score.g8", prompt: "Read these 8 bars.", correctAnswer: "Bar 2", grade: 8, yourAnswer: "Bar 1", excerpt: score.id };
  const seen = { topicId: miss.topicId, seen: 3, correct: 1, reps: 1, interval: 1, ease: 2.5, due: 0, lapses: 1, last: 1 };
  boot({ srs: { [miss.objectiveId]: seen }, totalAnswered: 3, misses: [miss] }).router.navigate("progress");
  document.querySelectorAll("#main details").forEach((d) => { d.open = true; d.dispatchEvent(new Event("toggle")); });
  await vi.waitFor(() => expect(main().textContent).toContain("The score could not be loaded."));
});
