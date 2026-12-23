/* ui/curriculum-dashboard.js - the topic browser on both sides of Learn. */
import analyticsApi from "../core/analytics.js";
import strandsApi from "../core/strands.js";
import components from "./components.js";
import icons from "./icons.js";
import visuals from "./progress-visuals.js";

function shortTitle(topic) {
  return topic.title.replace(/^Aural:\s*/i, "");
}

function topicFormats(topic, hasLesson) {
  const formats = [];
  if (hasLesson) formats.push("Lesson");
  if (typeof topic.questions === "function") formats.push("Practice");
  if (topic.lab) formats.push("Lab");
  return formats;
}

function isDrillable(topic) {
  return typeof topic.questions === "function";
}

function prefersPractice(entry, kind) {
  return isDrillable(entry.topic)
    && (kind === "aural" || entry.progress.status !== "new");
}

function statusDetail(progress) {
  if (progress.focus && (progress.status === "due" || progress.status === "needs-work")) {
    return `${progress.label}: ${progress.focus.title}`;
  }
  if (progress.legacy && progress.total > 1) return `${progress.label}; skill-level detail starts with your next answer`;
  return progress.label;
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
      <div class="curriculum-dashboard">
        <section class="curriculum-browser" aria-labelledby="curriculum-browser-heading">
          <div class="section-heading curriculum-browser-heading">
            <div><p class="eyebrow">Curriculum</p><h2 id="curriculum-browser-heading">Choose what to study</h2></div>
            <label class="curriculum-search"><span>Search</span><input type="search" autocomplete="off"></label>
          </div>
          <div class="grade-rail" role="group"></div>
          <div class="curriculum-strands" role="group" aria-label="Filter by strand"></div>
          <p class="curriculum-strands-note"></p>
          <div class="curriculum-results" aria-live="polite"></div>
        </section>

        <div class="curriculum-activity-key" aria-label="Activity types">
          <span><b>Lesson</b> explanation</span>
          <span><b>Practice</b> immediate feedback</span>
          <span><b>Lab</b> hands-on experiment</span>
          <span><b>Exams</b> mock papers and aural tests under exam conditions, in the Exams tab</span>
        </div>
      </div>`);
  root.appendChild(dashboard);

  const gradeRail = dashboard.querySelector(".grade-rail");
  gradeRail.setAttribute("aria-label", kind === "aural" ? "Choose listening curriculum by grade" : "Choose lessons by grade");
  (options.grades || []).forEach((gradeGroup) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "grade-rail-button";
    button.dataset.curriculumGrade = String(gradeGroup.grade);
    button.setAttribute("aria-label", `Show ${components.gradeLabel(gradeGroup.grade)} curriculum`);
    button.innerHTML = `<span>${gradeGroup.grade === 0 ? "I" : gradeGroup.grade}</span>${gradeGroup.grade === options.currentGrade ? "<small>Your grade</small>" : ""}`;
    button.addEventListener("click", () => {
      selectedGrade = gradeGroup.grade;
      query = "";
      dashboard.querySelector(".curriculum-search input").value = "";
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

  const search = dashboard.querySelector(".curriculum-search input");
  search.placeholder = kind === "aural" ? "Find a listening skill" : "Find a lesson";
  search.addEventListener("input", () => {
    query = search.value.trim().toLowerCase();
    renderResults(false);
  });

  function cardFor(entry) {
    const topic = entry.topic;
    const coming = !isDrillable(topic);
    const formats = topicFormats(topic, Boolean(options.onLesson));
    const icon = icons.iconHtml(topic.id);
    const progress = coming
      ? `<span class="pill outline curriculum-progress">Coming next</span>`
      : `<span class="pill curriculum-progress status-${entry.progress.status}">${entry.progress.label}</span>`;
    const card = C.el(
      `<article class="card topic curriculum-topic-card" data-curriculum-topic="${topic.id}">`
      + `<div class="topic-head">${icon}<h3>${shortTitle(topic)}</h3>${progress}</div>`
      + `<div class="curriculum-card-meta"><span>${components.gradeLabel(entry.grade)}</span><span>${formats.join(" · ")}</span></div>`
      + `<div class="why">${topic.why || ""}</div>`
      + `<div class="curriculum-objective-progress">${coming ? "Guided practice is planned." : statusDetail(entry.progress)}</div>`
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

  function renderStrandRings(shown) {
    const { all, strands: rows } = strandsApi.progress(strands, srsMap, shown.map((entry) => entry.topic), now);
    const counts = Object.fromEntries([["all", all], ...rows.map((row) => [row.id, row.counts])]);
    strandControls.querySelectorAll(".curriculum-strand-button").forEach((button) => {
      const own = counts[button.dataset.strand];
      button.querySelector(".curriculum-strand-ring").innerHTML = own && own.total ? visuals.secureRing(own) : "";
    });
    dashboard.querySelector(".curriculum-strands-note").textContent =
      `Numbers show how many skills are secure ${query ? "in these results" : `at ${components.gradeLabel(selectedGrade)}`}.`;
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
    renderStrandRings(matches);
    if (selectedStrand !== "all") matches = matches.filter((entry) => entry.strands.includes(selectedStrand));

    const results = dashboard.querySelector(".curriculum-results");
    C.clear(results);
    const heading = C.el(`<div class="learn-grade-heading"><div><p class="eyebrow"></p><h2 tabindex="-1"></h2></div><p></p></div>`);
    heading.querySelector(".eyebrow").textContent = query ? "Across every grade" : "Selected curriculum";
    heading.querySelector("h2").textContent = query ? "Search results" : components.gradeLabel(selectedGrade);
    heading.lastElementChild.textContent = `${matches.length} ${matches.length === 1 ? "topic" : "topics"}`;
    results.appendChild(heading);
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

const api = {
  topicFormats,
  render,
};

export default api;
