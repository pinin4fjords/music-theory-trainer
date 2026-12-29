// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* ui/study-links.js - the ways from something missed back to its topic.
 *
 * Default export: the module's API object.
 *   LESSON_VIEW[curriculum]   the view that holds a curriculum's lessons
 *   row(ctx, found, unit)     buttons to the topic's lesson and, given `unit`, to
 *        drill that skill, with its grade if that is not the topic's; `found` is what topics.locate returned
 */
const LESSON_VIEW = { written: "learn", aural: "aural" };

function row(ctx, { topic, curriculum }, unit) {
  const el = ctx.C.el(`<div class="mock-study"></div>`);
  el.appendChild(ctx.C.button(`Lesson: ${topic.title}`,
    () => ctx.router.navigate(LESSON_VIEW[curriculum], topic.id), { className: "ghost" }));
  if (unit) {
    const grade = unit.grade === topic.grade ? "" : ` (${ctx.C.gradeLabel(unit.grade)})`;
    el.appendChild(ctx.C.button(`Practise: ${unit.scheduledObjective.title}${grade}`,
      () => ctx.router.navigate("quiz", { single: unit }), { className: "ghost" }));
  }
  return el;
}

const api = { LESSON_VIEW, row };

export default api;
