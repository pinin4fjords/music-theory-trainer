// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* ui/grade-intro.js - the way into a grade's intro (ui/views/teach.js) from
 * other views.
 *
 * Default export: the module's API object.
 *   route(grade)       the argument for a grade's intro, as in #teach/grade-4, and for
 *        the Reference at that grade, as in #reference/grade-4
 *   glanceRoute(grade) the argument for what it asks for, as in #reference/glance-4
 *   gradeOf(content, arg) the grade such an argument names, or null
 *   progressOf(ctx, grade) -> { chapters, done, total, next } (core/teach.js)
 *   card(ctx, grade, { progress, inLearn }) what the intro covers, how far the
 *        learner is, and a button to start or go on. In Learn, under the grade's
 *        own heading, it adds coverage() and a way to the grade's summary
 *   coverage(ctx, grade, tag) what the app practises of a grade it covers only in
 *        part and what it doesn't, under `tag` headings; null for other grades
 *   unfinishedCard(ctx) the same for the working grade; null once it is
 *        finished or put away
 *   comesFirst(ctx)    whether to teach the working grade before practising it:
 *        that card is due, and theoryBegun() is false
 *   theoryBegun(ctx)   whether any theory skill of the working grade has been
 *        answered correctly
 *   homeCard(ctx)      that card with a way to put it away
 *   picker(ctx, grade) buttons to every grade's intro, `grade` marked
 *   offer(ctx, parent, grade) adds a button to the intro, unless it is finished
 */
import teach from "../core/teach.js";
import music from "../music.js";
import examCoverage from "../content/exam-coverage.js";

const route = (grade) => `grade-${grade}`;
const glanceRoute = (grade) => `glance-${grade}`;

function gradeOf(content, arg) {
  const found = content.grades.find((g) => route(g.grade) === arg);
  return found ? found.grade : null;
}

function progressOf(ctx, grade) {
  const chapters = teach.chapters(ctx.content, grade);
  return { chapters, ...teach.progress(chapters, ctx.store.get().taught) };
}

function offer(ctx, parent, grade) {
  if (!progressOf(ctx, grade).next) return;
  parent.appendChild(ctx.C.button(`Learn what's new at Grade ${grade}`, () => ctx.router.navigate("teach", route(grade))));
}

function coverage(ctx, grade, tag) {
  const parts = examCoverage.of(grade);
  if (!parts) return null;
  const list = (title, lines) => `<div><${tag} class="card-title">${title}</${tag}><ul>${lines.map((line) => `<li>${line.text}</li>`).join("")}</ul></div>`;
  const earlier = ctx.content.grades.filter((g) => g.grade < grade && examCoverage.of(g.grade)).map((g) => `Grade ${g.grade}`);
  const el = ctx.C.el(`<div class="grade-coverage">${list("Covered here", parts.covered)}${list("Not covered yet", parts.missing)}</div>`);
  if (earlier.length) {
    el.appendChild(ctx.C.el(`<p class="muted">The exam also builds on ${music.andList(earlier)}, covered only in part too.</p>`));
  }
  return el;
}

function card(ctx, grade, {
  progress = progressOf(ctx, grade),
  inLearn = false,
} = {}) {
  const C = ctx.C;
  const { chapters, done, total, next } = progress;
  const heading = inLearn ? `<h3 class="card-title" id="grade-intro-heading">What's new</h3>`
    : `<h2 class="card-title" id="grade-intro-heading">Grade ${grade}: what's new</h2>`;
  const lists = inLearn && coverage(ctx, grade, "h4");
  const verb = !done ? "Start" : next ? "Continue" : "Look back at";
  const el = C.el(`<section class="card grade-intro" aria-labelledby="grade-intro-heading">`
    + heading
    + `<p class="muted">Taught one small step at a time: ${chapters.length} chapters, ${total} steps.`
    + `${done ? ` You've done ${done}.` : ""}${!inLearn && examCoverage.of(grade) ? " The intro lists what isn't covered yet." : ""}</p><div class="button-row"></div></section>`);
  el.querySelector(".button-row").appendChild(C.button(verb.replace(" at", ""),
    () => ctx.router.navigate("teach", route(grade)), { ariaLabel: `${verb} the Grade ${grade} intro` }));
  if (inLearn) el.querySelector(".button-row").appendChild(C.button("At a glance",
    () => ctx.router.navigate("reference", glanceRoute(grade)), { className: "ghost", ariaLabel: `Grade ${grade} at a glance` }));
  if (lists) el.appendChild(lists);
  return el;
}

function unfinishedCard(ctx) {
  const { grade } = ctx.store.settings();
  if (ctx.store.get().introsHidden.includes(grade)) return null;
  const progress = progressOf(ctx, grade);
  return progress.next ? card(ctx, grade, { progress }) : null;
}

function theoryBegun(ctx) {
  const { grade } = ctx.store.settings();
  const answered = (o) => ctx.store.cardFor(o.id).correct > 0;
  return ctx.topics.list(ctx.content, { curriculum: "written" })
    .some((t) => t.grade === grade && t.objectives.some(answered));
}

function comesFirst(ctx) {
  return !!unfinishedCard(ctx) && !theoryBegun(ctx);
}

function homeCard(ctx) {
  const { grade } = ctx.store.settings();
  const el = unfinishedCard(ctx);
  if (!el) return null;
  el.querySelector(".button-row").appendChild(ctx.C.button("Hide", () => {
    ctx.store.hideIntro(grade);
    el.remove();
    ctx.C.announce(`Hidden. The Grade ${grade} intro is still in Learn.`);
  }, { className: "ghost", ariaLabel: `Hide the Grade ${grade} intro` }));
  return el;
}

function picker(ctx, grade) {
  const el = ctx.C.el(`<div class="intro-picker"><span class="muted">Other grades</span></div>`);
  el.appendChild(ctx.C.gradePicker(ctx.content.grades, {
    label: "Grade intros", selected: grade, onPick: (g) => ctx.router.navigate("teach", route(g)),
  }));
  return el;
}

const api = { route, glanceRoute, gradeOf, progressOf, coverage, card, unfinishedCard, comesFirst, theoryBegun, homeCard, picker, offer };

export default api;
