// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* ui/views/aural.js - the Aural side of Learn: its topic browser and lessons. */
import curriculumDashboard from "../curriculum-dashboard.js";
import learnView from "./learn.js";

/** How many of the skills an aural session at `grade` can ask are due, as HTML, or "". */
function dueLine(ctx, grade) {
  const skills = ctx.analytics.uniqueObjectives(ctx.session.gradeTopics(ctx.content, grade, "aural"));
  const { due } = ctx.analytics.skillCounts(ctx.store.srsMap(), skills, ctx.now());
  return due ? `<b class="aural-due">${due} ${due === 1 ? "skill is" : "skills are"} due for review.</b>` : "";
}

// Starts a session at Initial Grade, whatever grade the learner's aural practice is
// at, and makes it that grade or puts it back.
function initialCard(ctx) {
  const { C, store } = ctx;
  const chosen = store.gradeFor("aural") === 0;
  const other = C.gradeLabel(store.settings().grade);
  const card = C.el(`<section class="card grade-intro initial-card" aria-labelledby="initial-card-heading">
      <h3 class="card-title" id="initial-card-heading">Mixed practice</h3>
      <p class="muted">All four skills in one session. Ones you miss come back sooner. ${dueLine(ctx, 0)} ${chosen
    ? "This is your aural grade."
    : `Your aural grade is ${other}.`}</p>
      <div class="button-row"></div></section>`);
  const toggle = () => {
    store.setSetting("auralInitial", !chosen);
    ctx.router.refresh();
    C.announce(`Aural practice is now at ${C.gradeLabel(store.gradeFor("aural"))}.`);
  };
  card.querySelector(".button-row").append(
    C.button("Practise Initial Grade", () => ctx.router.navigate("quiz", { curriculum: "aural", initial: true })),
    C.button(chosen ? `Use ${other} for aural` : "Make this my aural grade", toggle, { className: "ghost" }),
  );
  return card;
}

function render(main, ctx, arg) {
  const C = ctx.C;
  const auralGrades = (ctx.content && ctx.content.auralGrades) || [];
  if (typeof arg === "string" && learnView.renderLesson(main, ctx, auralGrades, arg, "aural")) return;
  const view = C.el(`
      <div class="view aural-view">
        <header class="page-heading">
          <h1 tabindex="-1">Aural lessons</h1>
          <p>The listening, singing and clapping tasks of practical exams, and ear training that goes further.</p>
        </header>
      </div>`);
  main.appendChild(view);

  if (!auralGrades.length) {
    view.appendChild(C.el(`<p class="muted">Aural exercises aren't available right now. Try reloading the page.</p>`));
    return;
  }
  const grade = ctx.store.gradeFor("aural");
  curriculumDashboard.render(view, {
    C,
    kind: "aural",
    grades: auralGrades,
    currentGrade: grade,
    srsMap: ctx.store.srsMap(),
    now: ctx.now ? ctx.now() : Date.now(),
    intro: (shown) => (shown === 0 ? initialCard(ctx) : null),
    onLesson: function (topic) {
      ctx.router.navigate("aural", topic.id);
    },
    onPractice: function (topic, grade) {
      ctx.router.navigate("quiz", { single: Object.assign({}, topic, { grade }) });
    },
  });
}

const api = { render, dueLine };

export default api;
