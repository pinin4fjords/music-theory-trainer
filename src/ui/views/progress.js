// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* ui/views/progress.js - the progress / analytics view.
 *
 * A local-only read of how the learner is doing: the grade they practise at
 * beside the level their results suggest (with the level check), overall
 * accuracy, a way to Home's list of what to practise next, which skills are
 * secure in each grade and strand (theory and aural apart), weekly results in
 * each grade, repeated misconceptions, and a recent-misses list for deliberate
 * review. Derived from the SRS card map via core/analytics.js and the weekly
 * results, misses and misconceptions in core/state.js - nothing is sent anywhere.
 *
 * Default export: the module's API object.
 */
import autoGrade from "../auto-grade.js";
import gradeSuggestion from "../grade-suggestion.js";
import strands from "../../core/strands.js";
import visuals from "../progress-visuals.js";
import trendsCard from "../trends-card.js";
import examCoverage from "../../content/exam-coverage.js";
import realMusic from "../../content/real-music.js";
import scoreAnalysis from "../../content/generators/score-analysis.js";
import music from "../../music.js";
import notation from "../../notation.js";
import icons from "../icons.js";
import pictureIcons from "../picture-icons.js";

function pct(x) { return Math.round((x || 0) * 100); }

// A miss's staves go under its prompt, and the learner's own staff, for a
// written answer, under what they said.
function addMissStaves(C, row, m) {
  const prompt = row.querySelector(".miss-prompt");
  let after = prompt;
  const addScore = () => {
    const score = scoreAnalysis.stavesOf(m.excerpt);
    if (!score.length) {
      if (realMusic.failed("scores")) prompt.after(C.el(`<p class="muted">The score could not be loaded.</p>`));
      return;
    }
    const pane = C.el(`<div class="full-score" tabindex="0" role="region" aria-label="Score"></div>`);
    pane.append(...score.map((spec) => notation.staff(spec)));
    prompt.after(pane);
  };
  if (m.excerpt) realMusic.load().then(addScore);
  (m.staves || []).flatMap((spec) => spec.systems || [spec]).forEach((spec) => {
    const staff = notation.staff(spec);
    after.after(staff);
    after = staff;
  });
  if (m.attempt) row.appendChild(C.attemptStaff(m.attempt, m.yourAnswer));
}

// The order an opened row lists its skills in: those to work on come first.
const LISTED = ["learning", "unseen", "secure"];

function render(main, ctx) {
  const C = ctx.C;
  const store = ctx.store;
  const A = ctx.analytics;
  const topics = ctx.topics.list(ctx.content, { curriculum: "written" });
  const auralTopics = ctx.topics.list(ctx.content, { curriculum: "aural" });
  const srsMap = store.srsMap();
  const st = store.get();
  const now = ctx.now();

  const view = C.el(`<div class="view"><h1 tabindex="-1">Your progress</h1></div>`);
  const dataButton = () => C.button("Your data", () => ctx.router.navigate("data"), { className: "ghost" });
  const nextButton = () => C.button("See what to practise next", () => {
    ctx.router.navigate("home");
    C.focus(document.getElementById("practise-next-heading"));
  });
  main.appendChild(view);

  const levelArea = view.appendChild(C.el(`<div></div>`));
  renderLevel();
  // Settings opens over this page, so its automatic grading switch can change
  // what the card says.
  let auto = autoGrade.on(ctx);
  const unsubscribe = store.subscribe(() => {
    if (autoGrade.on(ctx) === auto) return;
    auto = !auto;
    renderLevel();
  });

  const overall = A.overall(srsMap);
  if (!overall.evidence) {
    view.appendChild(C.el(`<div class="card"><p class="muted" style="margin:0">No data yet. Once you've answered a few questions, this shows your accuracy, the skills you're secure in, and the topics worth more practice.</p></div>`));
    const row = C.el(`<div class="button-row"></div>`);
    row.appendChild(nextButton());
    row.appendChild(dataButton());
    view.appendChild(row);
    return unsubscribe;
  }

  const acc = overall.accuracy == null ? "—" : pct(overall.accuracy) + "%";

  view.appendChild(C.el(`
      <div class="stats-row">
        <div class="stat"><div class="stat-num">${acc}</div><div class="stat-lbl">overall accuracy</div></div>
        <div class="stat"><div class="stat-num">${C.escapeHtml(st.totalAnswered || 0)}</div><div class="stat-lbl">questions answered</div></div>
        <div class="stat"><div class="stat-num">${icons.streakIconHtml()} ${C.escapeHtml(st.streak)}</div><div class="stat-lbl">day streak, best ${C.escapeHtml(st.bestStreak || 0)}</div></div>
        <div class="stat"><div class="stat-num">${C.escapeHtml(st.daysPracticed || 0)}</div><div class="stat-lbl">days practised</div></div>
      </div>`));

  function renderLevel() {
    const est = A.estimatedLevel(srsMap);
    const automatic = autoGrade.on(ctx);
    const grade = store.settings().grade;
    const rule = autoGrade.rule(ctx);
    const card = C.el(`
        <div class="card level-card">
          <h2 class="card-title">Your level</h2>
          <dl>
            <div><dt>${store.gradeFor("aural") === grade ? "Practising at" : "Theory practice"}</dt><dd><b>Grade ${grade}</b>${automatic ? " (adjusts automatically)" : ""}</dd><dd class="level-rule"></dd></div>
            ${store.gradeFor("aural") === 0 ? `<div><dt>Aural practice</dt><dd><b>Initial Grade</b></dd></div>` : ""}
            <div><dt>Your results suggest</dt><dd><b>${est.label}</b></dd>${est.detail ? `<dd class="muted">${est.detail}</dd>` : ""}</div>
          </dl>
        </div>`);
    card.querySelector(".level-rule").appendChild(rule.content);
    card.appendChild(C.button("Check my level", () => ctx.router.navigate("placement"), { className: "ghost" }));
    card.appendChild(C.help("How your level works", [
      ...rule.help,
      "Your results suggest a grade from your theory answers, recent ones most. A grade is solid once you're secure in most of its skills and those of every grade below.",
      "Check my level asks a few questions, then suggests which grade to practise at.",
    ]));
    C.clear(levelArea);
    levelArea.appendChild(card);
    const suggestion = !automatic && gradeSuggestion.card(ctx, { onAccept: () => ctx.router.refresh() });
    if (suggestion) levelArea.appendChild(suggestion);
  }

  view.appendChild(C.el(`<div class="button-row"></div>`)).appendChild(nextButton());

  view.appendChild(skillsCard("Theory skills", strands.THEORY, "written", topics));
  // Aural is a distinct exam component with its own pace, so its card waits
  // for some aural practice.
  const auralSkills = A.uniqueObjectives(auralTopics);
  if (A.skillCounts(srsMap, auralSkills, now).unseen < auralSkills.length) {
    view.appendChild(skillsCard("Aural skills", strands.AURAL, "aural", auralTopics));
  }

  view.appendChild(trendsCard.card(ctx));

  // A bar for each grade up to the working grade and any started outside it,
  // with the same skills by strand folded beneath. Initial Grade stands apart
  // from the others, so strands count it only for a learner whose grade it is.
  function skillsCard(title, strandList, curriculum, list) {
    const working = store.gradeFor(curriculum);
    const card = C.el(`<div class="card skills-card"><h2 class="card-title">${title}</h2>
        <details class="by-strand"><summary>By strand, ${C.gradeSpan(working)}</summary></details></div>`);
    const byStrand = card.querySelector("details");
    const shown = [];
    for (let g = 0; g <= 8; g++) {
      const skills = A.uniqueObjectives(list.filter((topic) => topic.grade === g));
      const counts = A.skillCounts(srsMap, skills, now);
      if (counts.total && ((g <= working && (g > 0 || working === 0)) || counts.unseen < counts.total)) {
        shown.push(g);
        byStrand.before(skillRow(title, C.gradeLabel(g), skills, counts, (skill) => skill.title));
      }
    }
    if (curriculum === "written" && shown.some(examCoverage.of)) byStrand.before(C.el(`<p class="muted">From Grade 6 the exam asks for more than these skills. Each grade's intro lists what isn't covered yet.</p>`));
    strands.progress(strandList, srsMap, ctx.session.gradeTopics(ctx.content, working, curriculum), now).strands
      .forEach(({ id, label, skills, counts }) => byStrand.appendChild(skillRow(title, label, skills, counts, titleWithGrade, pictureIcons.forStrand(id))));
    if (curriculum === "written") {
      card.appendChild(C.help("What does secure mean?", [
        "You have answered it more than once and got it mostly right lately, on at least half of a list such as terms, or on four different examples of a rule. It stays secure when a review comes round.",
      ]));
    }
    return card;
  }

  function titleWithGrade(skill) {
    return [skill.title, C.gradeBeside(skill)].filter(Boolean).join(", ");
  }

  // Opens to list its skills, which are built then: there can be hundreds.
  function skillRow(title, name, skills, counts, titleOf, icon = "") {
    const review = counts.due ? `<span class="muted text-small"><span class="sr-only">, </span>${icons.stateIconHtml("review")}${counts.due} to review</span>` : "";
    const row = C.el(`
        <details class="grade-row">
          <summary>
            <span class="grade-row-head">
              <span class="grade-row-name">${icon}<span class="grade-row-label"><span class="sr-only">${title}, </span>${name}</span></span>${review}
            </span>
          </summary>
        </details>`);
    row.querySelector("summary").appendChild(visuals.skillBar(counts));
    row.addEventListener("toggle", () => row.append(...skillLists(skills, titleOf)), { once: true });
    return row;
  }

  function skillLists(skills, titleOf) {
    const levels = A.skillLevels(srsMap, skills, now);
    return LISTED.filter((level) => levels[level].length).flatMap((level) => {
      const heading = C.el(`<h3 class="skill-level">${icons.stateIconHtml(level)}${music.capitalise(visuals.LEVEL_NAMES[level])} (${levels[level].length})</h3>`);
      const list = C.el(`<ul class="skill-list"></ul>`);
      const dueFirst = levels[level].sort((a, b) => Number(b.due) - Number(a.due));
      list.append(...dueFirst.map(({ objective, due, weak, seen, assisted }) => {
        const name = titleOf(objective);
        return visuals.skillItem(objective, name, (due || weak) && A.objectiveStatus(srsMap, objective, now), [
          C.button("Practise", () => {
            const single = ctx.session.unitFor(ctx.content, { topicId: objective.topicId, objectiveId: objective.id });
            ctx.router.navigate("quiz", { single });
          }, { className: "ghost", ariaLabel: `Practise ${name}` }),
        ], [
          visuals.itemsMet(srsMap, objective.id),
          assisted && `Help used in ${assisted} of ${seen} ${seen === 1 ? "answer" : "answers"}`,
        ].filter(Boolean).join(". "));
      }));
      return [heading, list];
    });
  }

  const patterns = ctx.diagnose.patterns(st.misconceptionLog, now);
  const allTopics = ctx.topics.list(ctx.content);
  if (patterns.length) {
    const pc = C.el(`<div class="card patterns-card"><h2 class="card-title">Patterns in your mistakes</h2></div>`);
    patterns.forEach((p) => {
      const row = C.el(`
          <div class="miss-row">
            <div class="miss-row-head"><span><b>${C.escapeHtml(p.label)}</b> · ${p.count} times recently</span></div>
            <p class="miss-answers">${p.rule}</p>
          </div>`);
      const topic = allTopics.find((t) => t.objectives.some((o) => o.id === p.objectiveId));
      const unit = topic && ctx.session.objectiveUnit(topic, p.objectiveId);
      if (unit) {
        row.appendChild(C.button(`Practise ${unit.scheduledObjective.title}`,
          () => ctx.router.navigate("quiz", { single: unit }), { className: "ghost" }));
      }
      pc.appendChild(row);
    });
    view.appendChild(pc);
  }

  // Recent misses: a small bounded review list (core/state.js recordMiss),
  // newest first, so the learner can go back over exactly what they got
  // wrong rather than just an aggregate accuracy number.
  const misses = st.misses || [];
  if (misses.length) {
    const mc = C.el(`<div class="card misses-card"><h2 class="card-title">Recent misses</h2></div>`);
    const list = C.el(`<div class="miss-list"></div>`);
    misses.forEach((m) => {
      const title = m.objectiveTitle || m.topicTitle;
      const row = C.el(`
          <div class="miss-row">
            <div class="miss-row-head"><span>${m.grade == null ? "" : `${C.gradeLabel(m.grade)} · `}${C.escapeHtml(title)}</span></div>
            <p class="miss-prompt">${C.escapeHtml(m.prompt)}</p>
            <p class="miss-answers">You said: <b>${C.escapeHtml(m.yourAnswer)}</b> · Correct: <b>${C.escapeHtml(m.correctAnswer)}</b></p>
          </div>`);
      addMissStaves(C, row, m);
      const unit = ctx.session.unitFor(ctx.content, m);
      if (unit) {
        row.appendChild(C.button("Drill", () => ctx.router.navigate("quiz", { single: unit }),
          { className: "ghost", ariaLabel: `Drill ${title}` }));
      }
      list.appendChild(row);
    });
    mc.appendChild(list);
    view.appendChild(mc);
  }

  const footer = view.appendChild(C.el(`<div class="button-row"></div>`));
  footer.appendChild(C.button("Back home", () => ctx.router.navigate("home"), { className: "ghost" }));
  footer.appendChild(dataButton());
  return unsubscribe;
}

const api = { render };

export default api;
