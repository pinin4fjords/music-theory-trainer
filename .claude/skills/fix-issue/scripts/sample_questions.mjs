/* Draw questions from one written or aural objective, one JSON object a line.
 *
 * Usage: node sample_questions.mjs <objective id> [count=300]
 * Uses the src/ of the checkout this file is in. Seeds are fixed, so two runs on
 * the same code match.
 */
import content from "../../../../src/content/index.js";
import excerpts from "../../../../src/content/aural/excerpts.js";
import rng from "../../../../src/core/rng.js";
import topics from "../../../../src/core/topics.js";

const [id, count = "300"] = process.argv.slice(2);
await excerpts.load();
const drillable = topics.list(content, { quizable: true });
const idsIn = (topic) => topic.objectives.map((objective) => objective.id);
const topic = drillable.find((t) => idsIn(t).includes(id));
if (!topic) {
  const matches = drillable.flatMap(idsIn).filter((known) => !id || known.includes(id));
  console.error(`No objective "${id ?? ""}". Matching ids:\n${matches.join("\n")}`);
  process.exit(1);
}
for (let i = 0; i < Number(count); i++) {
  console.log(JSON.stringify(topic.questions.forObjective(id, rng.create(`sample-${i}`))));
}
