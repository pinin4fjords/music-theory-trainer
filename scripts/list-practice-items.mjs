// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* Write src/core/practice-item-lists.js: every item each skill's questions can be on.
 *
 * Usage: node scripts/list-practice-items.mjs
 * Run it after changing what a generator asks, or core/practice-items.js. It draws from
 * each objective until nothing new has come up for a long while, sharing the objectives
 * between worker threads. Seeds are fixed, so two runs on the same code match.
 */
import { writeFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import { isMainThread, parentPort, Worker } from "node:worker_threads";
import content from "../src/content/index.js";
import realMusic from "../src/content/real-music.js";
import practiceItems from "../src/core/practice-items.js";
import rng from "../src/core/rng.js";
import topics from "../src/core/topics.js";

// A term from a lower grade is asked far less often than one the grade adds. The slowest
// tasks to compose vary only in key, which is drawn evenly.
const dryDraws = (id, found) => (practiceItems.isSlow(id) ? Math.max(60, 9 * found) : Math.max(400, 40 * found));

const drillable = topics.list(content);
const topicOf = new Map(drillable.flatMap((topic) => topic.objectives.map(({ id }) => [id, topic])));

function itemsOf(id) {
  const found = new Set();
  for (let i = 0, last = 0; i - last <= dryDraws(id, found.size); i++) {
    const before = found.size;
    practiceItems.of(topicOf.get(id).questions.forObjective(id, rng.create(`items-${i}`))).forEach((label) => found.add(label));
    if (found.size > before) last = i;
  }
  return [...found].sort();
}

if (isMainThread) {
  const ids = [...topicOf.keys()].sort();
  // Taken from the end, so the slowest start first.
  const waiting = ids.filter((id) => !practiceItems.isSlow(id)).concat(ids.filter(practiceItems.isSlow));
  const lists = {};
  await Promise.all(Array.from({ length: Math.max(1, Math.floor(availableParallelism() / 2)) }, () => new Promise((resolve, reject) => {
    const worker = new Worker(new URL(import.meta.url));
    const next = () => { if (waiting.length) worker.postMessage(waiting.pop()); else worker.terminate().then(resolve); };
    worker.on("message", (result) => { if (result.id) lists[result.id] = result.items; next(); });
    worker.on("error", reject);
  })));
  const rows = ids.map((id) => `  ${JSON.stringify(id)}: ${JSON.stringify(lists[id])},`);
  writeFileSync(new URL("../src/core/practice-item-lists.js", import.meta.url), `// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* core/practice-item-lists.js - every item each skill can ask, by objective id.
 * Written by scripts/list-practice-items.mjs; see core/practice-items.js.
 *
 * Default export: { objectiveId: [label] }.
 */
export default {
${rows.join("\n")}
};
`);
  console.log(`${ids.length} skills, ${Object.values(lists).flat().length} items`);
} else {
  await realMusic.load();
  parentPort.on("message", (id) => parentPort.postMessage({ id, items: itemsOf(id) }));
  parentPort.postMessage({});
}
