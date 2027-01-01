// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
import { defineConfig } from "vitest/config";
import { BaseSequencer } from "vitest/node";

// Rough seconds in CI for the slowest files, counting work done as a file loads,
// to share them evenly between shards.
// A file missing from here still runs; one that takes over 15 s is worth adding.
const SECONDS = {
  "choice-tells-skills": 285,
  "prompt-matching": 275,
  "corpus-quality": 263,
  "statement-tells": 210,
  "teach-scope": 210,
  "written-scope-6-7": 175,
  generators: 165,
  "written-scope-8": 115,
  mock: 112,
  "written-scope-1-5": 98,
  "item-coverage": 92,
  "axe-sweep.dom": 87,
  diagnose: 87,
  extract: 87,
  "choice-tells-extracts-upper": 84,
  "one-press.dom": 81,
  "extract-real": 80,
  "session-rotation": 73,
  "aural-composed": 69,
  "mock-writing.dom": 64,
  "pitch-build": 50,
  "grade-scope": 49,
  "notation.dom": 49,
  "named-key": 48,
  "score-writing": 44,
  "example-clef": 42,
  "new-clefs": 42,
  "read-from-stave": 42,
  hints: 37,
  "terms-signs": 36,
  "signs-shown": 25,
  "choice-tells-extracts-lower": 32,
  "rhythm-grouping": 28,
  "mock.dom": 26,
  "practice-items": 26,
  session: 26,
  "curriculum-alignment": 21,
  "exam-question-types": 21,
  properties: 21,
  "drill-fidelity": 20,
  "writing-credit": 19,
  "stuck-skills": 18,
};
const secondsOf = ({ moduleId }) => SECONDS[moduleId.split("/").pop().replace(".test.js", "")] ?? 4;
const slowestFirst = (files) => [...files].sort((a, b) => secondsOf(b) - secondsOf(a) || (a.moduleId < b.moduleId ? -1 : 1));

class EvenShards extends BaseSequencer {
  // Every shard works out the same split, so each file runs in exactly one.
  async shard(files) {
    const { index, count } = this.ctx.config.shard;
    const shards = Array.from({ length: count }, () => ({ seconds: 0, files: [] }));
    for (const file of slowestFirst(files)) {
      const emptiest = shards.reduce((least, s) => (s.seconds < least.seconds ? s : least));
      emptiest.files.push(file);
      emptiest.seconds += secondsOf(file);
    }
    return shards[index - 1].files;
  }

  // CI keeps no timings from earlier runs, without which Vitest would start the
  // largest files first, however quick they are.
  async sort(files) {
    return this.ctx.config.shard ? slowestFirst(files) : super.sort(files);
  }
}

export default defineConfig({
  test: {
    // Pure-logic tests run in Node; DOM tests opt in per-file with
    // `// @vitest-environment jsdom`.
    environment: "node",
    globals: true,
    // A non-UTC zone with DST, so day-boundary logic is exercised as a learner
    // outside UTC would see it.
    env: { TZ: "America/New_York" },
    include: ["test/**/*.test.js"],
    setupFiles: ["test/setup.js"],
    // Many tests sample thousands of questions, and the slowest takes about two
    // minutes in CI. A lower limit would fail them for being thorough.
    testTimeout: 300_000,
    sequence: { sequencer: EvenShards },
    coverage: {
      provider: "v8",
      include: ["src/**/*.js"],
      reporter: ["text", "html"],
    },
  },
});
