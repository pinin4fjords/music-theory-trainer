/* ui/grade-glance.js - what a grade's exams ask for, on one card of the Reference page.
 *
 * Default export: the module's API object.
 *   route(grade)       the Reference page's argument for it, as in #reference/grade-4
 *   button(ctx, grade) a button that opens it
 *   panel(ctx, grade)  the card: what the grade adds, its aural tests, and what earlier
 *                      grades asked for, folded away
 */
import examCoverage from "../content/exam-coverage.js";
import gradeSummary from "../content/grade-summary.js";

const route = (grade) => `grade-${grade}`;

const button = (ctx, grade) => ctx.C.button("At a glance", () => ctx.router.navigate("reference", route(grade)),
  { className: "ghost", ariaLabel: `${ctx.C.gradeLabel(grade)} at a glance` });

const termList = (entries) => `<dl class="ref-glossary">${entries.map(([term, text]) => `<div class="ref-term"><dt>${term}</dt><dd>${text}</dd></div>`).join("")}</dl>`;

const lines = (items) => `<ul>${items.map((item) => `<li>${item.text}</li>`).join("")}</ul>`;

// What the written exam adds at a grade.
function theory(grade) {
  const topics = gradeSummary.theory(grade);
  if (topics) return termList(topics.map((t) => [t.topic, t.text]));
  const { covered, missing } = examCoverage.of(grade);
  return termList([["Practised here", lines(covered)], ["Not covered here yet", lines(missing)]]);
}

function panel(ctx, grade) {
  const C = ctx.C;
  const el = C.el(`<div class="card ref-section grade-glance">
      <h2 class="card-title">${C.gradeLabel(grade)} at a glance</h2>
      <h3>${grade > 1 ? "New in theory" : "Theory"}</h3>${theory(grade)}
      <h3>Aural tests</h3>
      <p class="muted text-small">Part of the practical exam, not the theory one.</p>
      ${termList(gradeSummary.aural(grade).map((t) => [`Test ${t.id}`, t.title + (t.features.length ? `. The features may be ${t.features.join(", ")}.` : ".")]))}
    </div>`);
  if (grade > 1) {
    el.appendChild(C.el(`<h3>Also expected from earlier grades</h3>`));
    for (let g = grade - 1; g >= 1; g--) {
      el.appendChild(C.el(`<details><summary>Theory from ${C.gradeLabel(g)}</summary>${theory(g)}</details>`));
    }
  }
  el.appendChild(C.el(`<p class="muted text-small">An unofficial summary. Check the official syllabus too.</p>`));
  return el;
}

const api = { route, button, panel };

export default api;
