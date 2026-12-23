/* ui/views/home.js - the landing view.
 *
 * The daily-practice front door: a start button each for theory
 * and aural practice, the grade's intro, a "Practise next" list of single skills
 * (core/practise-next.js), recent practice days, prompts for Mock papers and
 * Aural tests with their latest results, a concise save-status line, and where
 * the music comes from.
 *
 * Default export: the module's API object.
 */
import icons from "../icons.js";
import visuals from "../progress-visuals.js";
import gradeIntro from "../grade-intro.js";
import dataView from "./data.js";
import quizView from "./quiz.js";
import examsView from "./exams.js";
import excerpts from "../../content/aural/excerpts.js";
import practiseNext from "../../core/practise-next.js";

function musicSources() {
  return excerpts.SOURCES.map((s) => `${excerpts.link(s.url, s.name)}${s.by ? ` (${s.by})` : ""}, ${s.what}, ${s.licence}`)
    .join("; ");
}

function render(main, ctx) {
  const C = ctx.C;
  const store = ctx.store;
  const st = store.get();
  const done = store.doneToday(ctx.now());
  const grade = st.settings.grade;
  const sessionLength = st.settings.sessionLength || 10;
  const sessionMinutes = Math.max(3, Math.round(sessionLength / 2));

  // First-run: make grade selection an intentional moment, not header furniture.
  if (!st.settings.gradeChosen) { renderOnboarding(); return; }

  const warn = store.storageOK ? "" :
    `<div class="why-box" role="alert">⚠ This browser isn't saving progress on its own (common when opening the file directly). Open Your data to link a save file, or use the hosted version.</div>`;

  function renderOnboarding() {
    const view = C.el(`
        <div class="view onboard-view">
          <section class="onboarding-shell">
            <div class="onboarding-copy">
              <p class="eyebrow">Daily music theory, Grades 1–8</p>
              <h1 tabindex="-1"><span>Read what you hear.</span> <span>Hear what you read.</span></h1>
              <p>Motif turns a few spare minutes into focused theory practice, connecting the mark on the page with the reason it sounds that way.</p>
              <div class="onboarding-staff" aria-hidden="true"><span></span><span></span><span></span></div>
            </div>
            <div class="card onboard-card">
              <h2>What grade are you working towards?</h2>
              <p class="muted">This shapes your daily session. You can change it whenever you like.</p>
              <div id="grade-choice"></div>
              <div class="onboard-placement"><span>Not sure where to begin?</span><div id="placement-cta"></div></div>
            </div>
          </section>
        </div>`);
    main.appendChild(view);
    view.querySelector("#grade-choice").appendChild(C.gradePicker(ctx.content.grades, {
      label: "Choose your grade",
      onPick: (g) => {
        store.chooseGrade(g);
        ctx.router.navigate("home", undefined, { force: true });
      },
    }));

    // Optional level check: a short adaptive diagnostic that suggests a
    // starting grade. The manual picker above stays the default/override.
    const cta = view.querySelector("#placement-cta");
    cta.appendChild(C.button("Check my level", () => ctx.router.navigate("placement"), { className: "ghost" }));

    C.focus(view.querySelector("h1"));
  }

  const view = C.el(`
      <div class="view home-view">
        <header class="page-heading"><h1 tabindex="-1">Today’s practice</h1></header>
        <section class="card start-card" aria-labelledby="start-heading">
          <h2 id="start-heading">${done ? `Done for today. ${sessionLength} more?` : `${sessionLength} questions, about ${sessionMinutes} min`}</h2>
          <div class="practice-options">
            <div class="practice-start" data-practice="written">
              <p class="muted">${grade > 1 ? `Grades 1 to ${grade}` : "Grade 1"}, new and weaker skills first.</p>
            </div>
            <div class="practice-start" data-practice="aural">
              <p class="muted">Listening, singing and clapping. ${auralDueLine()}</p>
            </div>
          </div>
        </section>
        <div id="resume-area"></div>
        <div id="intro-area"></div>
        <section class="home-section" id="practise-next" aria-labelledby="practise-next-heading">
          <h2 id="practise-next-heading" tabindex="-1">Practise next</h2>
        </section>
        ${warn}
        <section class="home-section" aria-labelledby="home-next-heading">
          <h2 id="home-next-heading">Test yourself</h2>
          <div id="home-cards" class="home-links"></div>
        </section>
        <section class="home-data-status" aria-label="Progress save status">
          <span class="home-data-dot" aria-hidden="true"></span>
          <span class="home-data-copy"><b id="home-data-title"></b><small id="home-data-detail"></small></span>
          <button class="linkish" id="manage-data" type="button">Your data</button>
        </section>
        <details class="project-note">
          <summary>Where the music comes from</summary>
          <p>The real music in listening questions comes from openly licensed editions and analyses made by volunteers: ${musicSources()}. Each excerpt names its source after you answer. Full details are in the project&rsquo;s ${excerpts.link("https://github.com/pinin4fjords/music-theory-trainer/blob/main/THIRD_PARTY_NOTICES.md", "third-party notices")}.</p>
        </details>
      </div>`);
  main.appendChild(view);
  const days = st.totalAnswered > 0 && visuals.dayGrid(st.practiceDays, ctx.now());
  if (days) view.querySelector("#practise-next").after(days);

  const exams = examsView.kinds(ctx);

  [["written", "Practise theory", ""], ["aural", "Practise aural", "ghost"]].forEach(([curriculum, label, className]) => {
    view.querySelector(`.practice-start[data-practice="${curriculum}"]`)
      .prepend(C.button(label, () => ctx.router.navigate("quiz", { curriculum }), { className }));
  });

  const intro = gradeIntro.homeCard(ctx);
  if (intro) view.querySelector("#intro-area").appendChild(intro);

  // Resume banner: an interrupted quiz session's stored snapshot - a
  // refresh or back-navigation would otherwise silently discard it.
  renderResumeBanner();
  function resumePosition(saved) {
    const total = Math.max(0, saved.total | 0);
    const score = Math.max(0, saved.score | 0);
    if ((saved.idx | 0) >= total) return "all " + total + " answered, score " + score;
    return "question " + ((saved.idx | 0) + 1) + " of " + total + ", score " + score;
  }

  function renderResumeBanner() {
    const area = view.querySelector("#resume-area");
    if (area) exams.forEach((k) => { if (k.resume) area.appendChild(k.resume()); });
    const saved = ctx.quizResume.load(ctx.resumeStore, ctx.now());
    if (!area || !quizView.isValidSnapshot(saved) || typeof saved.total !== "number") return;
    const panel = C.resumeBox("Resume your session", `${C.escapeHtml(saved.label || "Practice")} - ${C.escapeHtml(resumePosition(saved))}.`, [
      ["Resume", () => ctx.router.navigate("quiz", { resume: true, curriculum: saved.curriculum })],
      ["Discard", () => { ctx.quizResume.clear(ctx.resumeStore); panel.remove(); }, "ghost"],
    ]);
    area.appendChild(panel);
  }

  // Counts only skills an aural session at this grade can ask.
  function auralDueLine() {
    const skills = ctx.analytics.uniqueObjectives(ctx.session.gradeTopics(ctx.content, grade, "aural"));
    const { due } = ctx.analytics.skillCounts(store.srsMap(), skills, ctx.now());
    return due ? `<b class="aural-due">${due} ${due === 1 ? "skill is" : "skills are"} due for review.</b>` : "";
  }

  renderPractiseNext();
  function renderPractiseNext() {
    const area = view.querySelector("#practise-next");
    const next = practiseNext.list({ content: ctx.content, srsMap: store.srsMap(), grade, now: ctx.now() });
    if (!next.length) {
      area.appendChild(C.el(`<p class="muted">Nothing is due and nothing needs work. Skills come back here when it is time to review them.</p>`));
      return;
    }
    const list = area.appendChild(C.el(`<ul class="next-list"></ul>`));
    next.forEach((skill) => {
      const { status, label } = ctx.analytics.objectiveStatus(store.srsMap(), skill, ctx.now());
      const item = C.el(`<li><button type="button" class="next-item">
          <span class="next-title">${skill.title}</span>
          <span class="next-meta"><span class="pill outline">${skill.subject}</span>${skill.title.includes(C.gradeLabel(skill.grade)) ? "" : ` ${C.gradeLabel(skill.grade)}`}</span>
          <span class="pill curriculum-progress status-${status}">${label}</span>
        </button></li>`);
      item.firstChild.addEventListener("click", () => ctx.router.navigate("quiz", { single: skill.unit }));
      list.appendChild(item);
    });
  }

  const cards = view.querySelector("#home-cards");
  exams.forEach((k) => {
    const sub = k.last ? "Last result: " + C.escapeHtml(k.last) : k.invite;
    cards.appendChild(C.cardButton(`${icons.appIconHtml(k.icon)}<span class="home-link-copy"><h3>${k.title}</h3><span>${sub}</span></span><span class="home-link-arrow" aria-hidden="true">→</span>`,
      () => ctx.router.navigate(k.route), "home-link"));
  });

  paintSaveStatus(view, ctx);
  view.querySelector("#manage-data").addEventListener("click", () => ctx.router.navigate("data"));
}

// Repaints only the save-status line, so news from storage doesn't
// re-render the page and move focus.
function paintSaveStatus(root, ctx) {
  const box = root.querySelector(".home-data-status");
  if (!box) return;
  const saveSummary = dataView.summary(ctx, ctx.store.storageOK);
  box.querySelector("#home-data-title").textContent = saveSummary.title;
  box.querySelector("#home-data-detail").textContent = saveSummary.detail;
  box.dataset.tone = saveSummary.tone;
}

const api = { render, paintSaveStatus };

export default api;
