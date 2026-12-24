/* ui/views/progress.js - the progress / analytics view.
 *
 * A local-only read of how the learner is doing: the grade they practise at
 * beside the level their results suggest (with the level check), overall
 * accuracy, a way to Home's list of what to practise next, how many
 * skills are secure in each grade and strand (theory and aural apart), repeated
 * misconceptions, and a recent-misses list for deliberate review. Derived from
 * the SRS card map via core/analytics.js and the miss and misconception logs in
 * core/state.js - nothing is sent anywhere.
 *
 * Default export: the module's API object.
 */
import autoGrade from "../auto-grade.js";
import gradeSuggestion from "../grade-suggestion.js";
import strands from "../../core/strands.js";
import visuals from "../progress-visuals.js";
import notation from "../../notation.js";

function pct(x) { return Math.round((x || 0) * 100); }

// A miss's staves go under its prompt, and the learner's own staff, for a
// written answer, under what they said.
function addMissStaves(C, row, m) {
  let after = row.querySelector(".miss-prompt");
  (m.staves || []).forEach((spec) => {
    const staff = notation.staff(spec);
    after.after(staff);
    after = staff;
  });
  if (m.attempt) row.appendChild(C.attemptStaff(m.attempt, m.yourAnswer));
}

function render(main, ctx) {
  const C = ctx.C;
  const store = ctx.store;
  const A = ctx.analytics;
  const topics = ctx.session.quizableTopics(ctx.content);
  const auralTopics = ctx.session.auralTopics(ctx.content);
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
        <div class="stat"><div class="stat-num">🔥 ${C.escapeHtml(st.streak)}</div><div class="stat-lbl">day streak, best ${C.escapeHtml(st.bestStreak || 0)}</div></div>
        <div class="stat"><div class="stat-num">${C.escapeHtml(st.daysPracticed || 0)}</div><div class="stat-lbl">days practised</div></div>
      </div>`));

  function renderLevel() {
    const est = A.estimatedLevel(srsMap, topics);
    const automatic = autoGrade.on(ctx);
    const grade = store.settings().grade;
    const limit = grade > est.cap && est.level < est.cap ? ` It goes up to Grade ${est.cap} at most.` : "";
    const card = C.el(`
        <div class="card level-card">
          <h2 class="card-title">Your level</h2>
          <dl>
            <div><dt>Practising at</dt><dd><b>Grade ${grade}</b>${automatic ? " (adjusts automatically)" : ""}</dd>${autoGrade.rule(ctx).map((line) => `<dd class="muted">${line}</dd>`).join("")}</div>
            <div><dt>Your results suggest</dt><dd><b>${est.label}</b></dd><dd class="muted">${est.detail}${limit}</dd></div>
          </dl>
          <p class="muted">A few questions will suggest which grade to practise at.</p>
        </div>`);
    card.appendChild(C.button("Check my level", () => ctx.router.navigate("placement"), { className: "ghost" }));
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

  // A bar for each grade up to the working grade and any started above it,
  // with the same skills by strand folded beneath.
  function skillsCard(title, strandList, curriculum, list) {
    const working = st.settings.grade;
    const card = C.el(`<div class="card skills-card"><h2 class="card-title">${title}</h2>
        <p class="muted" style="margin-top:0">Secure means mostly right over at least two answers. It stays secure when a review comes round.</p>
        <details><summary>By strand, ${working > 1 ? `Grades 1 to ${working}` : "Grade 1"}</summary></details></div>`);
    const byStrand = card.querySelector("details");
    for (let g = 1; g <= 8; g++) {
      const counts = A.skillCounts(srsMap, A.uniqueObjectives(list.filter((topic) => topic.grade === g)), now);
      if (counts.total && (g <= working || counts.unseen < counts.total)) byStrand.before(skillRow(title, `Grade ${g}`, counts));
    }
    strands.progress(strandList, srsMap, ctx.session.gradeTopics(ctx.content, working, curriculum), now).strands
      .forEach(({ label, counts }) => byStrand.appendChild(skillRow(title, label, counts)));
    return card;
  }

  function skillRow(title, name, counts) {
    const review = counts.due ? ` · ${counts.due} to review` : "";
    const row = C.el(`
        <div class="grade-row">
          <div class="grade-row-head">
            <span class="grade-row-name">${name}</span>
            <span class="muted text-small">${counts.secure} of ${counts.total} secure${review}</span>
          </div>
        </div>`);
    row.appendChild(visuals.skillBar(`${title}, ${name}`, counts));
    return row;
  }

  const patterns = ctx.diagnose.patterns(st.misconceptionLog);
  const allTopics = ctx.topics.list(ctx.content, { quizable: true });
  if (patterns.length) {
    const pc = C.el(`<div class="card patterns-card"><h2 class="card-title">Patterns in your mistakes</h2><p class="muted" style="margin-top:0">Slips that keep coming back, and the rule that fixes each.</p></div>`);
    patterns.forEach((p) => {
      const row = C.el(`
          <div class="miss-row">
            <div class="miss-row-head"><span><b>${C.escapeHtml(p.label)}</b> · ${p.count} times recently</span></div>
            <p class="miss-answers">${p.rule}</p>
          </div>`);
      const topic = allTopics.find((t) => (t.objectives || []).some((o) => o.id === p.objectiveId));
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
    const mc = C.el(`<div class="card misses-card"><h2 class="card-title">Recent misses</h2><p class="muted" style="margin-top:0">Questions you got wrong recently - worth another look.</p></div>`);
    const list = C.el(`<div class="miss-list"></div>`);
    misses.forEach((m) => {
      const title = m.objectiveTitle || m.topicTitle;
      const row = C.el(`
          <div class="miss-row">
            <div class="miss-row-head"><span>Grade ${C.escapeHtml(m.grade)} · ${C.escapeHtml(title)}</span></div>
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
