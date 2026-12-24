/* ui/views/aural.js - the Aural side of Learn: its topic browser and lessons. */
import curriculumDashboard from "../curriculum-dashboard.js";
import learnView from "./learn.js";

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
  const grade = ctx.store.settings().grade;
  curriculumDashboard.render(view, {
    C,
    kind: "aural",
    grades: auralGrades,
    currentGrade: grade,
    srsMap: ctx.store.srsMap(),
    now: ctx.now ? ctx.now() : Date.now(),
    onLesson: function (topic) {
      ctx.router.navigate("aural", topic.id);
    },
    onPractice: function (topic, grade) {
      ctx.router.navigate("quiz", { single: Object.assign({}, topic, { grade }) });
    },
  });
}

export default { render: render };
