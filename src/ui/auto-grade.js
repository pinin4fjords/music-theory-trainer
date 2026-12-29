// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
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
import analytics from "../core/analytics.js";
import autoGrade from "../core/auto-grade.js";
import backlog from "../core/backlog.js";
import examCoverage from "../content/exam-coverage.js";
import gradeIntro from "./grade-intro.js";
import icons from "./icons.js";

const { pct } = autoGrade;

// Null when automatic grading is off.
function standing(ctx) {
  const st = ctx.store.get();
  if (!st.settings.autoGrade) return null;
  const grade = st.settings.grade;
  const topics = ctx.topics.list(ctx.content, { curriculum: "written" });
  const top = autoGrade.topGrade(topics);
  const skills = autoGrade.coverage(st.srs, topics, grade);
  return { history: st.gradeHistory, grade, top, skills };
}

function on(ctx) {
  return ctx.store.settings().autoGrade;
}

/** Share of the next theory session to draw from the grade above. */
function stretch(ctx) {
  const s = standing(ctx);
  if (!s) return 0;
  const skills = analytics.uniqueObjectives(ctx.session.gradeTopics(ctx.content, s.grade));
  const hasBacklog = backlog.exists(ctx.store.srsMap(), skills, ctx.store.settings().sessionLength, ctx.now());
  return autoGrade.stretchShare(s.history, s.grade, s.top, s.skills, hasBacklog);
}

// Results at one grade against what moving up asks of them.
function scoreStep(history, grade, share, min) {
  const { answers, correct, accuracy } = autoGrade.recent(history, grade);
  const step = { label: `Grade ${grade} score`, started: answers > 0, done: answers >= min && accuracy >= share };
  if (step.done) return { ...step, value: pct(accuracy) };
  if (!answers) return { ...step, value: `needs ${pct(share)}` };
  if (answers < min) return { ...step, value: `${correct} of ${answers} right, needs ${pct(share)} over ${min} answers` };
  return { ...step, value: `${pct(accuracy)}, needs ${pct(share)}` };
}

/**
 * What moving up takes, a step for each condition with how far along it is.
 * @returns {{ label: string, value: string, share?: number, started: boolean, done: boolean }[]}
 */
function moveUpSteps({ history, grade, skills }) {
  const { met, total, known, toKnow } = skills;
  return [
    { label: `Grade ${grade} theory skills tried`, value: `${met} of ${total}`, share: met / total, started: met > 0, done: autoGrade.allMet(skills) },
    { label: `Half of Grade ${grade} terms known`, value: `${known} of ${toKnow}`, share: known / toKnow, started: known > 0, done: autoGrade.listsKnown(skills) },
    scoreStep(history, grade, autoGrade.STRETCH_FROM, autoGrade.STRETCH_MIN_ANSWERS),
    scoreStep(history, grade + 1, autoGrade.PROMOTE_ACCURACY, autoGrade.PROMOTE_MIN_ANSWERS),
  ];
}

function moveUpHelp({ grade, skills: { extra } }) {
  const next = grade + 1;
  return [
    `Skills tried: each Grade ${grade} theory skill practised here counts once you have answered it, right or wrong.`
      + `${extra ? ` This leaves out ${extra} extra skill${extra === 1 ? "" : "s"} the exam doesn't ask about.` : ""}`,
    `Terms known: the musical terms, signs and names, such as those of instruments, that you got right when last asked. You need half of each list, `
      + `which includes the ones from earlier grades. Theory sessions ask more of them until you get there, and until then questions on that list don't count towards your Grade ${grade} score.`,
    `Scores: how many you got right of your last ${autoGrade.WINDOW} questions at that grade in theory sessions. `
      + `You need ${pct(autoGrade.STRETCH_FROM)} at Grade ${grade}, from at least ${autoGrade.STRETCH_MIN_ANSWERS} answers, and ${pct(autoGrade.PROMOTE_ACCURACY)} at Grade ${next}, from at least ${autoGrade.PROMOTE_MIN_ANSWERS}.`,
    `Grade ${next} questions join your theory sessions once your Grade ${grade} score reaches ${pct(autoGrade.STRETCH_FROM)}. There are fewer of them until you know half of each list, and while a lot is due for review.`,
  ];
}

function moveDownHelp({ grade }) {
  if (grade === 1) return [];
  return [`A score under ${pct(autoGrade.DEMOTE_ACCURACY)} at Grade ${grade}, from at least ${autoGrade.DEMOTE_MIN_ANSWERS} answers, moves you down to Grade ${grade - 1}.`];
}

/** The steps as a checklist. */
function checklist(C, s) {
  const steps = moveUpSteps(s);
  const el = C.el(`<div class="move-up"><p class="muted">To reach Grade ${s.grade + 1}</p><ul>${steps.map(({ label, value, share, started, done }) => `<li>
      ${icons.stateIconHtml(done ? "secure" : started ? "learning" : "unseen")}<span>${label}${done ? `<span class="sr-only">, done</span>` : ""}</span><span class="move-up-value">${value}</span>
      ${share == null ? "" : `<span class="move-up-bar" aria-hidden="true"><i style="width:${(share * 100).toFixed(1)}%"></i></span>`}</li>`).join("")}</ul></div>`);
  if (steps.every((step) => step.done)) el.appendChild(C.el(`<p>All done. Keep it up in your next theory session to move up.</p>`));
  return el;
}

function textCard(C, className, title, lines, tag = "h2") {
  const el = C.el(`<div class="card ${className}"><${tag} class="card-title"></${tag}></div>`);
  el.querySelector(tag).textContent = title;
  lines.forEach((line) => { el.appendChild(C.el(`<p class="muted"></p>`)).textContent = line; });
  return el;
}

/**
 * End of a theory session: make the grade change recent answers call for and
 * announce it, or report on the stretch questions the session held.
 * @param {number} stretchAsked how many of the session's questions were stretch ones
 * @returns {{ card: HTMLElement, change?: "up"|"down", announce?: string }|null} the
 *   card, which has the page's h1 for a move up, and what a screen reader should hear of a move
 */
function afterSession(ctx, stretchAsked) {
  const C = ctx.C;
  const s = standing(ctx);
  if (!s) return null;
  const change = autoGrade.decide(s.history, s.grade, s.top, s.skills);
  if (!change) {
    if (!stretchAsked) return null;
    const card = textCard(C, "grade-change", `Grade ${s.grade + 1} stretch`, [`${stretchAsked} of these questions came from Grade ${s.grade + 1}.`]);
    card.append(checklist(C, s), C.help("How moving up works", moveUpHelp(s)));
    return { card };
  }

  const { from, to } = change;
  const up = change.direction === "up";
  const copy = up
    ? {
      className: "grade-change promoted moment",
      title: `🎉 You've moved up to Grade ${to}`,
      body: `Theory practice now centres on Grade ${to}, with earlier grades kept in the mix as review.`
        + `${examCoverage.of(from) ? ` The Grade ${from} exam asks for more than is practised here: the Grade ${from} intro lists what.` : ""}`,
      announce: `Moved up to Grade ${to} in theory.`,
      undo: `Stay on Grade ${from} for now`,
      undone: `Grade ${to} questions will keep appearing as stretch, and you'll move up once they're reliable.`,
    }
    : {
      className: "grade-change",
      title: `Back to Grade ${to} for a while`,
      body: `Theory practice now centres on Grade ${to} to firm up the foundations; Grade ${from} questions come back as stretch once it's going well.`,
      announce: `Moved back to Grade ${to} in theory.`,
      undo: `Keep Grade ${from}`,
      undone: `If it stays a struggle over your next ${autoGrade.DEMOTE_MIN_ANSWERS} or so Grade ${from} questions, you'll step back again.`,
    };

  ctx.store.applyGradeChange(change);
  const el = textCard(C, copy.className, copy.title, [`${change.reason} ${copy.body}`], up ? "h1" : "h2");
  if (up) el.prepend(C.el(`<p class="grade-step" aria-hidden="true">${from} → <b>${to}</b></p>`));
  const actions = el.appendChild(C.el(`<div class="grade-suggestion-actions"></div>`));
  if (up) gradeIntro.offer(ctx, actions, to);
  actions.appendChild(C.button(copy.undo, () => {
    ctx.store.undoGradeChange(change);
    const heading = el.querySelector(".card-title");
    heading.textContent = `Staying on Grade ${from}`;
    el.classList.remove("promoted", "moment");
    el.replaceChildren(heading, C.el(`<p class="muted">${copy.undone}</p>`));
    C.focus(heading);
  }, { className: "ghost" }));
  return { card: el, change: change.direction, announce: copy.announce };
}

/**
 * How the working grade changes, for the Progress view.
 * @returns {{ content: HTMLElement, help: string[] }} what to show, and plain text that explains it
 */
function rule(ctx) {
  const s = standing(ctx);
  const line = (text) => ctx.C.el(`<p class="muted">${text}</p>`);
  if (!s) return { content: line("Your theory grade changes only when you change it."), help: [] };
  if (s.grade >= s.top) return { content: line("This is the highest grade."), help: moveDownHelp(s) };
  return { content: checklist(ctx.C, s), help: [...moveUpHelp(s), ...moveDownHelp(s)] };
}

const api = { on, stretch, afterSession, rule };

export default api;
