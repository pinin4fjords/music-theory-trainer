/* ui/grade-intro.js - the way into a grade's intro (ui/views/teach.js) from
 * other views.
 *
 * Default export: the module's API object.
 *   route(grade)       the intro's route argument, as in #teach/grade-4
 *   gradeOf(content, arg) the grade such an argument names, or null
 *   progressOf(ctx, grade) -> { chapters, done, total, next } (core/teach.js)
 *   card(ctx, grade, { progress, heading }) what the intro covers, how far the
 *        learner is, and a button to start or go on
 *   unfinishedCard(ctx) the same for the working grade; null once it is
 *        finished or put away
 *   comesFirst(ctx)    whether to teach the working grade before practising it:
 *        that card is due, and no theory skill of the grade has been answered
 *        correctly
 *   homeCard(ctx)      that card with a way to put it away
 *   picker(ctx, grade) buttons to every grade's intro, `grade` marked
 *   offer(ctx, parent, grade) adds a button to the intro, unless it is finished
 */
import teach from "../core/teach.js";

const route = (grade) => `grade-${grade}`;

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

function card(ctx, grade, {
  progress = progressOf(ctx, grade),
  heading = `<h2 class="card-title" id="grade-intro-heading">Grade ${grade}: what's new</h2>`,
} = {}) {
  const C = ctx.C;
  const { chapters, done, total, next } = progress;
  const verb = !done ? "Start" : next ? "Continue" : "Look back at";
  const el = C.el(`<section class="card grade-intro" aria-labelledby="grade-intro-heading">`
    + heading
    + `<p class="muted">Everything this grade adds, taught one small step at a time: ${chapters.length} chapters, ${total} steps.`
    + `${done ? ` You've done ${done}.` : ""}</p><div class="button-row"></div></section>`);
  el.querySelector(".button-row").appendChild(C.button(verb.replace(" at", ""),
    () => ctx.router.navigate("teach", route(grade)), { ariaLabel: `${verb} the Grade ${grade} intro` }));
  return el;
}

function unfinishedCard(ctx) {
  const { grade } = ctx.store.settings();
  if (ctx.store.get().introsHidden.includes(grade)) return null;
  const progress = progressOf(ctx, grade);
  return progress.next ? card(ctx, grade, { progress }) : null;
}

function comesFirst(ctx) {
  const { grade } = ctx.store.settings();
  const answered = (o) => ctx.store.cardFor(o.id).correct > 0;
  return !!unfinishedCard(ctx) && !ctx.session.quizableTopics(ctx.content)
    .some((t) => t.grade === grade && (t.objectives || []).some(answered));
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

const api = { route, gradeOf, progressOf, card, unfinishedCard, comesFirst, homeCard, picker, offer };

export default api;
