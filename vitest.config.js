import { defineConfig } from "vitest/config";
import { BaseSequencer } from "vitest/node";

// Rough seconds in CI for the slowest files, to share them evenly between shards.
// A file missing from here still runs; one that takes over 15 s is worth adding.
const SECONDS = {
  "choice-tells-skills": 424,
  "curriculum-alignment": 337,
  "corpus-quality": 317,
  "prompt-matching": 238,
  "quiz-build.dom": 186,
  generators: 176,
  "statement-tells": 123,
  "teach-scope": 118,
  "one-press.dom": 102,
  "choice-tells-extracts-upper": 93,
  extract: 72,
  diagnose: 72,
  "named-key": 56,
  "grade-scope": 54,
  "terms-signs": 52,
  "axe-sweep.dom": 45,
  hints: 44,
  "new-clefs": 42,
  "notation.dom": 41,
  "read-from-stave": 41,
  "choice-tells-extracts-lower": 40,
  "example-clef": 37,
  "aural-composed": 35,
  mock: 31,
  "session-rotation": 29,
  harmonise: 23,
  "exam-question-types": 21,
  "rhythm-grouping": 18,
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
    sequence: { sequencer: EvenShards },
    coverage: {
      provider: "v8",
      include: ["src/**/*.js"],
      reporter: ["text", "html"],
    },
  },
});
