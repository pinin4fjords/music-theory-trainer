// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
// The questions a test asks of: each objective's family, and what can be answered in one question.

// What the learner picks from: each part of an extract set, each category of
// a described question, else the question.
export function answerable(q) {
  if (q.extract) return q.extract.parts;
  if (q.describe) return q.describe.categories.map((c) => ({ prompt: c.label, choices: c.values, answer: c.answer, explanation: c.explanation }));
  return [q];
}

// One entry per objective of every generated topic in `grades`.
export function families(grades) {
  return (grades || []).flatMap((g) => g.topics
    .filter((t) => typeof t.questions === "function")
    .flatMap((t) => (t.objectives || []).map((o) => ({ id: o.id, taskKind: o.taskKind, topic: t }))));
}

// A question a skill asks in its own way rather than in an exam form.
export const isOwnForm = (q) => !(q.meta && q.meta.examForm);
export function ownForm(next) {
  let q = next();
  while (!isOwnForm(q)) q = next();
  return q;
}
