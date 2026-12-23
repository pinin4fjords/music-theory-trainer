// One question for each way of answering, and for each shape of staff-writing
// task, so a new answer mode or build-task option is swept without listing it.
// Runs in jsdom and in the browser tests' page.
import content from "../src/content/index.js";
import rng from "../src/core/rng.js";
import answerModes from "../src/ui/quiz/answer-modes.js";

export function sampleQuestions() {
  const samples = new Map();
  for (const topic of [...content.grades, ...content.auralGrades].flatMap((g) => g.topics)) {
    for (const objective of topic.objectives || []) {
      const q = topic.questions.forObjective(objective.id, rng.create("axe"));
      if (!q) continue;
      const mode = answerModes.forQuestion(q).id;
      const shape = mode + (q.buildTask ? " " + Object.keys(q.buildTask).sort().join(",") : "");
      if (!samples.has(shape)) samples.set(shape, { name: `${mode}: ${objective.id}`, topic, q });
    }
  }
  return [...samples.values()];
}
