// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* Draw questions from one written or aural objective, one JSON object a line.
 *
 * Usage: node scripts/sample-questions.mjs <objective id> [count=300]
 * With part of an id, lists the ids that contain it. Seeds are fixed, so two runs
 * on the same code match.
 */
import content from "../src/content/index.js";
import excerpts from "../src/content/aural/excerpts.js";
import rng from "../src/core/rng.js";
import topics from "../src/core/topics.js";

const [id = "", count = "300"] = process.argv.slice(2);
await excerpts.load();
const drillable = topics.list(content);
const idsIn = (topic) => topic.objectives.map((objective) => objective.id);
const topic = drillable.find((t) => idsIn(t).includes(id));
if (!topic) {
  const matches = drillable.flatMap(idsIn).filter((known) => known.includes(id));
  console.error(`No objective "${id}". Matching ids:\n${matches.join("\n")}`);
  process.exit(1);
}
for (let i = 0; i < Number(count); i++) {
  console.log(JSON.stringify(topic.questions.forObjective(id, rng.create(`sample-${i}`))));
}
