// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* ui/app/header.js - header controls: tabs, grade selects, settings menu and brand.
 *
 * Wires the header bar's DOM controls and returns `syncHeader`, which reflects
 * the store's grades, automatic grading, sound, session length and streak back
 * into them.
 *
 * Default export: a factory, `{ create(deps) }`.
 */
import icons from "../icons.js";
import quizResume from "../../core/quiz-resume.js";
import content from "../../content/index.js";
import topics from "../../core/topics.js";
import C from "../components.js";

// WebKit on iOS and iPadOS can skip the click for a tap on plain content, so
// an open menu closes on a pointerdown anywhere outside it and its toggle.
function closeOnOutsidePress(doc, menu, toggle, close) {
  doc.addEventListener("pointerdown", (e) => {
    if (!menu.hidden && !menu.contains(e.target) && !toggle.contains(e.target)) close();
  });
}

// Views a change of grade leaves alone, as drawing them again would lose the learner's place.
const KEEPS_PLACE = ["quiz", "placement", "mock", "aural-test"];

function create({ doc, store, router, navButtons, getResumeStore }) {
  navButtons.forEach((b) => b.addEventListener("click", () => router.navigate(b.dataset.tab)));

  // The subject of the quiz view, during a session or on its summary.
  function quizCurriculum(running) {
    if (running) return quizResume.curriculumOf(running, content);
    const { curriculum, single } = router.getArg() || {};
    return curriculum || topics.locate(content, [single].flat()[0]?.id)?.curriculum || "written";
  }

  const gradeSelects = [
    { id: "grade-select", curriculum: "written", grades: content.grades, choose: store.chooseGrade },
    { id: "aural-grade-select", curriculum: "aural", grades: content.auralGrades, choose: (grade) => store.setSetting("auralGrade", grade) },
  ].map((entry) => ({ ...entry, select: doc.getElementById(entry.id) })).filter(({ select }) => select);
  const syncGrades = () => gradeSelects.forEach(({ select, curriculum }) => { select.value = String(store.gradeFor(curriculum)); });
  gradeSelects.forEach(({ select, curriculum, grades, choose }) => {
    if (!select.options.length) {
      grades.forEach(({ grade }) => select.appendChild(new Option(C.gradeShort(grade), String(grade))));
    }
    select.addEventListener("change", () => {
      const grade = parseInt(select.value, 10);
      const inQuiz = router.getCurrent() === "quiz";
      const running = inQuiz && quizResume.load(getResumeStore());
      const restarts = inQuiz && quizCurriculum(running) === curriculum;
      // A session has its own resume snapshot, which one for the new grade overwrites on its
      // first question. Confirm first so the learner isn't surprised into losing it.
      if (restarts && running) {
        if (!C.ask("Changing grade now will end your current quiz session. Continue?", true)) {
          syncGrades();
          return;
        }
        quizResume.clear(getResumeStore());
      }
      choose(grade);
      if (restarts) router.navigate("quiz", { curriculum });
      else if (!KEEPS_PLACE.includes(router.getCurrent())) router.refresh();
    });
  });

  // Settings menu (sound + theme live here to keep the bar light).
  const settingsToggle = doc.getElementById("settings-toggle");
  const settingsMenu = doc.getElementById("settings-menu");
  function setSettingsOpen(open) {
    if (!settingsToggle || !settingsMenu) return;
    settingsMenu.hidden = !open;
    settingsToggle.setAttribute("aria-expanded", open ? "true" : "false");
    if (open) {
      const first = settingsMenu.querySelector("input, button, select, [tabindex]");
      if (first) first.focus();
    }
  }
  if (settingsToggle && settingsMenu) {
    settingsToggle.addEventListener("click", (e) => {
      e.stopPropagation();
      setSettingsOpen(settingsMenu.hidden);
    });
    closeOnOutsidePress(doc, settingsMenu, settingsToggle, () => setSettingsOpen(false));
    doc.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && !settingsMenu.hidden) {
        setSettingsOpen(false);
        settingsToggle.focus();
      }
    });
  }

  [["level-menu-link", "placement"], ["data-menu-link", "data"]].forEach(([id, route]) => {
    const link = doc.getElementById(id);
    if (!link) return;
    link.addEventListener("click", () => {
      setSettingsOpen(false);
      router.navigate(route);
    });
  });

  // Sound toggle.
  const soundToggle = doc.getElementById("sound-toggle");
  if (soundToggle) {
    soundToggle.checked = store.settings().sound;
    soundToggle.addEventListener("change", () => {
      store.setSetting("sound", soundToggle.checked);
    });
  }

  const autoGradeToggle = doc.getElementById("auto-grade-toggle");
  if (autoGradeToggle) {
    autoGradeToggle.checked = store.settings().autoGrade;
    autoGradeToggle.addEventListener("change", () => {
      store.setSetting("autoGrade", autoGradeToggle.checked);
    });
  }

  // Session length selector.
  const sessionLengthSelect = doc.getElementById("session-length-select");
  if (sessionLengthSelect) {
    sessionLengthSelect.value = String(store.settings().sessionLength || 10);
    sessionLengthSelect.addEventListener("change", () => {
      store.setSetting("sessionLength", parseInt(sessionLengthSelect.value, 10));
      if (router.getCurrent() === "home") router.refresh({ quiet: true });
    });
  }

  const streakChip = doc.getElementById("streak");
  const gradeStaff = doc.getElementById("grade-staff");
  const theoryControl = doc.getElementById("grade-select")?.closest(".grade-select");

  // The brand navigates home.
  const brand = doc.querySelector(".brand");
  if (brand) {
    brand.setAttribute("role", "button");
    brand.setAttribute("tabindex", "0");
    brand.setAttribute("aria-label", "Motif - go to home");
    const goHome = () => router.navigate("home");
    brand.addEventListener("click", goHome);
    brand.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); goHome(); }
    });
  }

  function syncHeader() {
    const grade = store.settings().grade;
    syncGrades();
    if (gradeStaff) {
      gradeStaff.style.setProperty("--grade-index", String(grade - 1));
      // The heads climb from E4; stems turn down from the middle line.
      gradeStaff.classList.toggle("stem-down", grade >= 5);
    }
    if (soundToggle) soundToggle.checked = store.settings().sound;
    const { autoGrade: auto, gradeChosen } = store.settings();
    if (autoGradeToggle) autoGradeToggle.checked = auto;
    gradeSelects.forEach(({ select }) => { select.closest(".grade-select").hidden = !gradeChosen; });
    if (theoryControl) {
      theoryControl.classList.toggle("is-auto", auto);
      theoryControl.title = `Your theory grade${auto ? ". It moves up or down with your theory results: change that in Settings." : ""}`;
      theoryControl.querySelector("select").setAttribute("aria-label", `Your theory grade${auto ? ", adjusts automatically" : ""}`);
    }
    if (sessionLengthSelect) sessionLengthSelect.value = String(store.settings().sessionLength || 10);
    if (streakChip) streakChip.innerHTML = `${icons.streakIconHtml()} ${Number(store.get().streak) || 0}`;
  }

  return { syncHeader };
}

const api = { create };

export default api;
