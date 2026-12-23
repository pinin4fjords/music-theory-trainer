/* ui/auto-grade.js - moving the working grade automatically.
 *
 * With the autoGrade setting on (core/auto-grade.js), theory sessions mix in
 * questions from the grade above as the working grade goes well, and the end
 * of a session moves the grade up or down when recent answers call for it,
 * announcing the move with a way to undo it. With it off, the learner gets the
 * "move to Grade N?" suggestion instead (ui/grade-suggestion.js).
 *
 * Default export: the module's API object.
 */
import autoGrade from "../core/auto-grade.js";
import gradeIntro from "./grade-intro.js";

const { pct } = autoGrade;

// Null when automatic grading is off.
function standing(ctx) {
  const st = ctx.store.get();
  if (!st.settings.autoGrade) return null;
  const grade = st.settings.grade;
  const topics = ctx.session.quizableTopics(ctx.content);
  const top = autoGrade.topGrade(topics);
  const skills = autoGrade.coverage(st.srs, topics, grade);
  return { history: st.gradeHistory, grade, top, skills, stretch: autoGrade.stretchShare(st.gradeHistory, grade, top, skills) };
}

function on(ctx) {
  return ctx.store.settings().autoGrade;
}

/** Share of the next theory session to draw from the grade above. */
function stretch(ctx) {
  const s = standing(ctx);
  return s ? s.stretch : 0;
}

function soFar({ correct, answers }) {
  return answers ? ` (${correct} of your last ${answers} so far)` : "";
}

function moveUpRule(s) {
  const skills = autoGrade.covered(s.skills) ? ""
    : ` and try every Grade ${s.grade} skill (${s.skills.met} of ${s.skills.total} so far)`;
  return `${pct(autoGrade.PROMOTE_ACCURACY)} of at least ${autoGrade.PROMOTE_MIN_ANSWERS} right`
    + `${soFar(autoGrade.recent(s.history, s.grade + 1))}${skills} to move up.`;
}

function textCard(C, className, title, body) {
  const el = C.el(`<div class="card ${className}"><h2 class="card-title"></h2><p class="muted"></p></div>`);
  el.querySelector("h2").textContent = title;
  el.querySelector("p").textContent = body;
  return el;
}

/**
 * End of a theory session: make the grade change recent answers call for and
 * announce it, or report on the stretch questions the session held.
 * @param {number} stretchAsked how many of the session's questions were stretch ones
 * @returns {HTMLElement|null}
 */
function afterSession(ctx, stretchAsked) {
  const C = ctx.C;
  const s = standing(ctx);
  if (!s) return null;
  const change = autoGrade.decide(s.history, s.grade, s.top, s.skills);
  if (!change) {
    return stretchAsked
      ? textCard(C, "grade-change", `Grade ${s.grade + 1} stretch`,
        `${stretchAsked} of these questions came from Grade ${s.grade + 1}. Get ${moveUpRule(s)}`)
      : null;
  }

  const { from, to } = change;
  const copy = change.direction === "up"
    ? {
      className: "grade-change promoted",
      title: `🎉 You've moved up to Grade ${to}`,
      body: `Practice now centres on Grade ${to}, with earlier grades kept in the mix as review.`,
      announce: `Moved up to Grade ${to}.`,
      undo: `Stay on Grade ${from} for now`,
      undone: `Staying on Grade ${from}. Grade ${to} questions will keep appearing as stretch, and you'll move up once they're reliable.`,
    }
    : {
      className: "grade-change",
      title: `Back to Grade ${to} for a while`,
      body: `Practice now centres on Grade ${to} to firm up the foundations; Grade ${from} questions come back as stretch once it's going well.`,
      announce: `Moved back to Grade ${to}.`,
      undo: `Keep Grade ${from}`,
      undone: `Staying on Grade ${from}. If it stays a struggle over your next ${autoGrade.DEMOTE_MIN_ANSWERS} or so Grade ${from} questions, you'll step back again.`,
    };

  ctx.store.applyGradeChange(change);
  C.announce(copy.announce, true);
  const el = textCard(C, copy.className, copy.title, `${change.reason} ${copy.body}`);
  const actions = el.appendChild(C.el(`<div class="grade-suggestion-actions"></div>`));
  if (change.direction === "up") gradeIntro.offer(ctx, actions, to);
  actions.appendChild(C.button(copy.undo, () => {
    ctx.store.undoGradeChange(change);
    C.announce(`Staying on Grade ${from}.`);
    C.clear(el);
    el.appendChild(C.el(`<p class="muted"></p>`)).textContent = copy.undone;
  }, { className: "ghost" }));
  return el;
}

/** One sentence on what it takes to move up, or at the top grade down, for the Progress view. */
function rule(ctx) {
  const s = standing(ctx);
  if (!s) return "Your grade changes only when you change it.";
  if (s.grade >= s.top) return `There is no higher grade, but getting under ${pct(autoGrade.DEMOTE_ACCURACY)} of at least ${autoGrade.DEMOTE_MIN_ANSWERS} questions right in theory sessions moves you down.`;
  if (s.stretch > 0) {
    return `About ${pct(s.stretch)} of each theory session is now Grade ${s.grade + 1} questions: get ${moveUpRule(s)}`;
  }
  return `Get ${pct(autoGrade.STRETCH_FROM)} of at least ${autoGrade.STRETCH_MIN_ANSWERS} Grade ${s.grade} questions right in theory sessions`
    + `${soFar(autoGrade.recent(s.history, s.grade))} and Grade ${s.grade + 1} questions join in: do well on those${autoGrade.covered(s.skills) ? "" : ` and try every Grade ${s.grade} skill`} to move up.`;
}

const api = { on, stretch, afterSession, rule };

export default api;
