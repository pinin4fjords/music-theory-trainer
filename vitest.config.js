import { defineConfig } from "vitest/config";
import { BaseSequencer } from "vitest/node";

// Rough seconds in CI for the slowest files, to share them evenly between shards.
// A file missing from here still runs; one that takes over 10 s is worth adding.
const SECONDS = {
  "statement-tells": 69,
  "prompt-matching": 44,
  "generators": 42,
  "curriculum-alignment": 39,
  "extract": 37,
  "choice-tells-skills": 36,
  "choice-tells-extracts-upper": 33,
  "terms-signs": 30,
  "axe-sweep.dom": 30,
  "choice-tells-extracts-lower": 29,
  "corpus-quality": 26,
  "app.dom": 22,
  "notation.dom": 17,
  "teach-scope": 20,
  "grade-scope": 14,
  "mock": 13,
  "diagnose": 12,
  "exam-question-types": 12,
  "one-press.dom": 12,
  "mock.dom": 10,
};
const secondsOf = ({ moduleId }) => SECONDS[moduleId.split("/").pop().replace(".test.js", "")] ?? 1.5;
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
