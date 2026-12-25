/* ui/curriculum-dashboard.js - the topic browser on both sides of Learn. */
import analyticsApi from "../core/analytics.js";
import strandsApi from "../core/strands.js";
import music from "../music.js";
import components from "./components.js";
import icons from "./icons.js";
import visuals from "./progress-visuals.js";

// Aural titles carry an "Aural:" prefix that the Aural page's own heading makes redundant.
function shortTitle(topic) {
  return music.capitalise(topic.title.replace(/^Aural:\s*/i, ""));
}

// The whole reason is in the lesson.
function firstSentence(html) {
  return (html.match(/^.*?[.!?](?=\s|$)/s) || [html])[0];
}

function isDrillable(topic) {
  return typeof topic.questions === "function";
}

function prefersPractice(entry, kind) {
  return isDrillable(entry.topic)
    && (kind === "aural" || entry.progress.status !== "new");
}

// Names the skill behind a topic's status, where the topic has others it could mean.
function statusSkill({ status, focus, total, due, weak }) {
  if (!focus || total < 2) return "";
  const count = status === "due" ? due : weak;
  return count > 1 ? `Including: ${focus.title}` : focus.title;
}

function render(root, options) {
  const C = options.C;
  const analytics = analyticsApi;
  const srsMap = options.srsMap || {};
  const now = options.now == null ? Date.now() : options.now;
  const kind = options.kind;
  const strands = kind === "aural" ? strandsApi.AURAL : strandsApi.THEORY;
  const entries = [];

  (options.grades || []).forEach((gradeGroup) => {
    (gradeGroup.topics || []).forEach((topic) => {
      entries.push({
        topic,
        grade: gradeGroup.grade,
        strands: strandsApi.ofTopic(topic),
        progress: analytics.topicProgress(srsMap, topic, now),
      });
    });
  });

  let selectedGrade = entries.some((entry) => entry.grade === options.currentGrade)
    ? options.currentGrade
    : (options.grades[0] && options.grades[0].grade);
  let selectedStrand = "all";
  let query = "";

  const dashboard = C.el(`
      <section class="curriculum-browser" aria-label="Topics">
        <input class="curriculum-search" type="search" autocomplete="off">
        <div class="grade-rail" role="group"></div>
        <div class="curriculum-strands" role="group" aria-label="Filter by strand"></div>
        <div class="curriculum-results" aria-live="polite"></div>
      </section>`);
  root.appendChild(dashboard);

  const search = dashboard.querySelector(".curriculum-search");
  const gradeRail = dashboard.querySelector(".grade-rail");
  gradeRail.setAttribute("aria-label", kind === "aural" ? "Choose listening curriculum by grade" : "Choose lessons by grade");
  (options.grades || []).forEach((gradeGroup) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "grade-rail-button";
    button.dataset.curriculumGrade = String(gradeGroup.grade);
    button.setAttribute("aria-label", `Show ${components.gradeLabel(gradeGroup.grade)} curriculum`);
    button.innerHTML = `<span>${gradeGroup.grade === 0 ? "Initial" : gradeGroup.grade}</span>${gradeGroup.grade === options.currentGrade ? "<small>Your grade</small>" : ""}`;
    button.addEventListener("click", () => {
      selectedGrade = gradeGroup.grade;
      query = "";
      search.value = "";
      renderResults(true);
    });
    gradeRail.appendChild(button);
  });

  const strandControls = dashboard.querySelector(".curriculum-strands");
  [{ id: "all", label: "All strands" }].concat(strands).forEach((strand) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "curriculum-strand-button";
    button.dataset.strand = strand.id;
    button.innerHTML = `<span>${strand.label}</span><span class="curriculum-strand-ring"></span>`;
    button.addEventListener("click", () => {
      selectedStrand = strand.id;
      renderResults(false);
    });
    strandControls.appendChild(button);
  });

  search.placeholder = kind === "aural" ? "Find a listening skill" : "Find a lesson";
  search.setAttribute("aria-label", search.placeholder);
  search.addEventListener("input", () => {
    query = search.value.trim().toLowerCase();
    renderResults(false);
  });

  function cardFor(entry) {
    const topic = entry.topic;
    const coming = !isDrillable(topic);
    const icon = icons.iconHtml(topic.id);
    const progress = coming
      ? `<span class="pill outline curriculum-progress topic-badge">Coming next</span>`
      : `<span class="pill curriculum-progress topic-badge status-${entry.progress.status}">${entry.progress.label}</span>`;
    const skill = statusSkill(entry.progress);
    const card = C.el(
      `<article class="card topic curriculum-topic-card" data-curriculum-topic="${topic.id}">`
      + `<div class="topic-head">${icon}<h3>${shortTitle(topic)}</h3></div><div class="topic-badges">${progress}${visuals.extraPill(topic.objectives || [])}</div>`
      + (query ? `<p class="muted curriculum-card-grade">${components.gradeLabel(entry.grade)}</p>` : "")
      + `<div class="why">${firstSentence(topic.why || "")}</div>`
      + (skill ? `<p class="curriculum-card-skill">${skill}</p>` : "")
      + `<div class="curriculum-card-actions" role="group" aria-label="Study ${shortTitle(topic)}"></div>`
      + `</article>`,
    );
    const actions = card.querySelector(".curriculum-card-actions");
    const primaryIsPractice = prefersPractice(entry, kind);

    function addAction(label, handler, primary) {
      const button = C.button(label, () => handler(topic, entry.grade, button), {
        className: `curriculum-card-action${primary ? " primary" : ""}`,
        ariaLabel: `${label}: ${shortTitle(topic)}`,
      });
      actions.appendChild(button);
    }

    if (options.onLesson) addAction(coming ? "Preview lesson" : "Lesson", options.onLesson, !primaryIsPractice);
    if (!coming) addAction("Practice", options.onPractice, primaryIsPractice);
    if (topic.lab && options.onLab) addAction("Lab", options.onLab, false);
    return card;
  }

  // Returns the skill counts of the selected strand.
  function renderStrandRings(shown) {
    const { all, strands: rows } = strandsApi.progress(strands, srsMap, shown.map((entry) => entry.topic), now);
    const counts = Object.fromEntries([["all", all], ...rows.map((row) => [row.id, row.counts])]);
    strandControls.querySelectorAll(".curriculum-strand-button").forEach((button) => {
      const own = counts[button.dataset.strand];
      button.querySelector(".curriculum-strand-ring").innerHTML = own && own.total ? visuals.secureRing(own) : "";
    });
    return counts[selectedStrand];
  }

  function renderResults(moveFocus) {
    gradeRail.querySelectorAll(".grade-rail-button").forEach((button) => {
      const on = Number(button.dataset.curriculumGrade) === selectedGrade;
      button.classList.toggle("on", on);
      button.setAttribute("aria-pressed", on ? "true" : "false");
    });
    strandControls.querySelectorAll(".curriculum-strand-button").forEach((button) => {
      const on = button.dataset.strand === selectedStrand;
      button.classList.toggle("on", on);
      button.setAttribute("aria-pressed", on ? "true" : "false");
    });

    let matches = query ? entries : entries.filter((entry) => entry.grade === selectedGrade);
    if (query) {
      matches = matches.filter((entry) => `${entry.topic.title} ${entry.topic.why || ""} ${entry.topic.history || ""}`.toLowerCase().includes(query));
    }
    const skills = renderStrandRings(matches);
    if (selectedStrand !== "all") matches = matches.filter((entry) => entry.strands.includes(selectedStrand));

    const results = dashboard.querySelector(".curriculum-results");
    C.clear(results);
    const heading = C.el(`<div class="learn-grade-heading"><h2 tabindex="-1"></h2><p></p></div>`);
    heading.querySelector("h2").textContent = query ? "Search results" : components.gradeLabel(selectedGrade);
    heading.lastElementChild.textContent = `${matches.length} ${matches.length === 1 ? "topic" : "topics"}`
      + (skills && skills.total ? `, ${skills.secure} of ${skills.total} skills secure` : "");
    results.appendChild(heading);
    const intro = options.intro && !query && selectedStrand === "all" && options.intro(selectedGrade);
    if (intro) results.appendChild(intro);
    if (!matches.length) {
      results.appendChild(C.el(`<div class="card curriculum-empty"><h3>No matching topics</h3><p>Try another strand or a broader search.</p></div>`));
    } else {
      const grid = C.el(`<div class="grid learn-grid curriculum-grid"></div>`);
      matches.forEach((entry) => grid.appendChild(cardFor(entry)));
      results.appendChild(grid);
    }
    if (moveFocus) {
      C.focus(heading.querySelector("h2"));
      C.announce(`${components.gradeLabel(selectedGrade)} curriculum shown.`);
    } else if (query || selectedStrand !== "all") {
      C.announce(`${matches.length} curriculum ${matches.length === 1 ? "topic" : "topics"} shown.`);
    }
  }

  renderResults(false);
  return dashboard;
}

const api = { render };

export default api;
