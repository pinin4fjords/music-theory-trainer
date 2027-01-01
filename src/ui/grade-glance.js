// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* ui/grade-glance.js - what a grade's exams ask for, on a page of the Reference.
 *
 * Default export: the module's API object.
 *   ID                 the page's id in a Reference route, as in #reference/grade-4.glance
 *   panel(ctx, grade)  the card: what the grade adds, its aural tests, and what earlier
 *                      grades asked for, folded away
 */
import gradeSummary from "../content/grade-summary.js";
import gradeIntro from "./grade-intro.js";

const ID = "glance";

// A list of [term, text] pairs.
const termList = (entries) => `<dl class="ref-glossary">${entries.map(([term, text]) => `<div class="ref-term"><dt>${term}</dt><dd>${text}</dd></div>`).join("")}</dl>`;

// What the written exam adds at a grade.
function theory(ctx, grade) {
  const topics = gradeSummary.theory(grade);
  return topics ? ctx.C.el(termList(topics.map((t) => [t.topic, t.text]))) : gradeIntro.coverage(ctx, grade, "h3");
}

function panel(ctx, grade) {
  const C = ctx.C;
  const el = C.el(`<div class="card ref-section grade-glance">
      <h2 class="glance-theory">${grade > 1 ? "New in theory" : "Theory"}</h2>
      <h2>Aural tests</h2>
      <p class="muted text-small">Part of the practical exam, not the theory one.</p>
      ${termList(gradeSummary.aural(grade).map((t) => [`Test ${t.id}`, t.title + (t.features.length ? `. The features may be ${t.features.join(", ")}.` : ".")]))}
    </div>`);
  el.querySelector(".glance-theory").after(theory(ctx, grade));
  if (grade > 1) {
    el.appendChild(C.el(`<h2>Also expected from earlier grades</h2>`));
    for (let g = grade - 1; g >= 1; g--) {
      const earlier = C.el(`<details><summary>Theory from ${C.gradeLabel(g)}</summary></details>`);
      earlier.appendChild(theory(ctx, g));
      el.appendChild(earlier);
    }
  }
  el.appendChild(C.el(`<p class="muted text-small">An unofficial summary. Check the official syllabus too.</p>`));
  return el;
}

const api = { ID, panel };

export default api;
