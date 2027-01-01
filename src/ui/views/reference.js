// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* ui/views/reference.js - the look-up reference.
 *
 * An index of topics in groups, and a page for each. A page shows its entries a line
 * or so each, so that the whole list can be scanned, and keeps longer explanations
 * folded until asked for. The index has a search across every topic and grade.
 *
 * Each entry shows the grade that first asks for it. Choosing a grade leaves out what
 * comes later, and background, and puts what is new at it first. The index opens at
 * the learner's own theory grade. The route argument holds both choices: "all" or
 * "grade-4" (the index), "keys" or "grade-4.keys" (a topic), and "grade-4.glance"
 * (what the grade asks for, in ui/grade-glance.js).
 *
 * Sections come from `content.reference`, built from the same data the drills use.
 *
 * Default export: the module's API object.
 */
import notation from "../../notation.js";
import lessonExample from "../lesson-example.js";
import gradeGlance from "../grade-glance.js";
import gradeIntro from "../grade-intro.js";
import referenceGrades from "../../content/reference-grades.js";

const ALL = "all";

/** Lower case, with signs as they are typed, so "bb" and "B♭" find each other. */
const searchable = (s) => String(s).toLowerCase().replace(/♯/g, "#").replace(/♭/g, "b");
const contains = (text, q) => searchable(text).includes(searchable(q));

// The section with only the entries that `keep(key, texts)` accepts, or null if none.
function narrowed(section, keep) {
  const [field, entries] = section.type === "table"
    ? ["rows", section.rows.filter((r) => keep(r[0], r))]
    : ["items", section.items.filter((it) => keep(it.term, [it.term, it.def, it.more || ""]))];
  return entries.length ? Object.assign({}, section, { [field]: entries }) : null;
}

function matches(section, q) {
  if (!q || contains(section.title, q)) return section;
  return narrowed(section, (key, texts) => texts.some((text) => contains(text, q)));
}

const gradesOf = (section, key) => referenceGrades.of(section.id, key);
const upTo = (section, grade) => narrowed(section, (key) => gradesOf(section, key).some((g) => g.grade <= grade));
const addedAt = (section, grade) => narrowed(section, (key) => gradesOf(section, key).some((g) => g.grade === grade));

function parseArg(ctx, arg) {
  if (!arg) {
    const { grade, gradeChosen } = ctx.store.settings();
    return { grade: gradeChosen ? grade : null, id: "" };
  }
  const parts = String(arg).split(".");
  return { grade: gradeIntro.gradeOf(ctx.content, parts[0]), id: parts[parts.length - 1] };
}

const argFor = (grade, id) => [grade && gradeIntro.route(grade), id].filter(Boolean).join(".") || ALL;

function signs(names) {
  if (!names) return "";
  return `<span class="ref-sign">${[].concat(names).map(notation.glyphBeside).join(" ")}</span>`;
}

// The grade that first asks for an entry, marked as new where that is `grade`.
function gradeTags(section, key, grade) {
  return gradesOf(section, key).map((g) => {
    const isNew = g.grade === grade;
    const [seen, read] = isNew ? ["new", `new at Grade ${g.grade}`] : [`G${g.grade}`, `Grade ${g.grade}`];
    return `<span class="ref-grade${isNew ? " is-new" : ""}">${g.part} <span aria-hidden="true">${seen}</span><span class="sr-only">${read}</span></span>`;
  }).join(" ");
}

function entryHtml(section, item, { q = "", graded = true }) {
  const line = `<span class="ref-entry-name">${item.term}${signs(item.glyph)}</span>
    <span class="ref-entry-def">${item.def}</span>
    <span class="ref-entry-grade">${graded ? gradeTags(section, item.term) : ""}</span>`;
  if (!item.more) return `<li class="ref-entry"><div class="ref-entry-line">${line}</div></li>`;
  // Opened where a search found only the folded text, to show what it matched.
  const open = q && contains(item.more, q) && ![item.term, item.def, section.title].some((text) => contains(text, q));
  return `<li class="ref-entry"><details${open ? " open" : ""}><summary class="ref-entry-line">${line}</summary><p>${item.more}</p></details></li>`;
}

const entryList = (section, shown = {}) => `<ul class="ref-entries">${section.items.map((item) => entryHtml(section, item, shown)).join("")}</ul>`;

// What a grade adds, then what earlier ones asked for.
function entriesByGrade(section, grade) {
  const added = addedAt(section, grade);
  const earlier = upTo(section, grade - 1);
  return (added ? `<h2 class="card-title">New at Grade ${grade}</h2>${entryList(added, { graded: false })}` : "")
    + (earlier ? `<h2 class="card-title">${added ? "From earlier grades" : `From earlier grades, with nothing new at Grade ${grade}`}</h2>${entryList(earlier)}` : "");
}

function tableHtml(section, grade) {
  const head = section.columns.map((c) => `<th>${c}</th>`).join("");
  const body = section.rows.map(([key, ...cells]) => {
    const tags = gradeTags(section, key, grade);
    return `<tr><td class="ref-key">${key}${signs(section.glyphs && section.glyphs[key])}${tags && ` <span class="ref-key-grade">${tags}</span>`}</td>`
      + `${cells.map((cell) => `<td>${cell}</td>`).join("")}</tr>`;
  }).join("");
  return `<div class="ref-table-wrap"><table class="ref-table"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>`;
}

/** A section's card. A search result (`q`) needs its `title`; a topic's own page has it above. */
function sectionCard(ctx, section, { grade = null, q = "" }) {
  const C = ctx.C;
  const card = C.el(`<div class="card ref-section"></div>`);
  const add = (html) => card.insertAdjacentHTML("beforeend", html);
  if (q) add(`<h2 class="card-title">${section.title}</h2>`);
  if (section.lead) add(`<p class="ref-lead">${section.lead}</p>`);
  if (section.note) add(`<details class="more-about"><summary>More about this</summary><p class="ref-note">${section.note}</p></details>`);
  if (section.type === "table") add(tableHtml(section, grade));
  else add(grade > 1 ? entriesByGrade(section, grade) : entryList(section, { q }));
  if (section.examples) card.appendChild(lessonExample.list(ctx, section.examples));
  return card;
}

function gradeKey(sections) {
  const graded = sections.some((s) => referenceGrades.keysOf(s).some((key) => gradesOf(s, key).length));
  return graded ? `<p class="muted text-small"><span class="ref-grade">G4</span> means the exam first asks for it at Grade 4. Entries with no grade are background.</p>` : "";
}

function render(main, ctx, arg) {
  const C = ctx.C;
  const all = ctx.content.reference;
  const wanted = parseArg(ctx, arg);
  const { grade } = wanted;
  const sections = grade ? all.map((s) => upTo(s, grade)).filter(Boolean) : all;
  const selected = sections.find((s) => s.id === wanted.id);
  const glance = !!grade && wanted.id === gradeGlance.ID;
  const go = (toGrade, id) => ctx.router.navigate("reference", argFor(toGrade, id), { force: true });

  const view = main.appendChild(C.el(`<div class="view reference-view"></div>`));
  const tools = C.el(`<div class="ref-tools"></div>`);
  const gradeField = C.selectField("ref-grade", "Grades to show",
    [["", "Every grade"], ...ctx.content.grades.map((g) => [String(g.grade), `Up to ${C.gradeLabel(g.grade)}`])],
    grade ? String(grade) : "", (value) => {
      go(Number(value), wanted.id === ALL ? "" : wanted.id);
      C.focus(document.getElementById("ref-grade"));
    });
  gradeField.querySelector("span").className = "sr-only";

  const glancePicker = (shown) => C.gradePicker(ctx.content.grades, {
    label: "Each grade at a glance", selected: shown, onPick: (g) => go(g, gradeGlance.ID),
  });

  // Buttons to topics, each with the number of its entries that the chosen grade adds.
  function tiles(list) {
    const el = C.el(`<div class="ref-tiles"></div>`);
    list.forEach((s) => {
      const added = grade > 1 && addedAt(s, grade);
      const tile = C.el(`<button type="button" class="ref-tile" data-id="${s.id}"><span>${s.title}</span>${added ? ` <span class="ref-tile-new">${referenceGrades.keysOf(added).length} new</span>` : ""}</button>`);
      tile.addEventListener("click", () => go(grade, s.id));
      el.appendChild(tile);
    });
    return el;
  }

  function page(title, card) {
    tools.prepend(C.button("← Reference", () => {
      go(grade);
      C.focus(document.querySelector(glance ? `.ref-glance [aria-label="${C.gradeLabel(grade)}"]` : `.ref-tile[data-id="${wanted.id}"]`));
    }, { className: "ghost" }));
    view.append(tools, C.el(`<h1 tabindex="-1">${title}</h1>`), card);
  }

  if (glance) {
    page(`${C.gradeLabel(grade)} at a glance`, gradeGlance.panel(ctx, grade));
    view.querySelector("h1").after(glancePicker(grade));
    return;
  }
  tools.appendChild(gradeField);
  if (selected) {
    page(selected.title, sectionCard(ctx, selected, { grade }));
    view.insertAdjacentHTML("beforeend", gradeKey([selected]));
    const others = sections.filter((s) => s.group === selected.group && s !== selected);
    if (others.length) view.append(C.el(`<h2 class="ref-group">Also in ${selected.group}</h2>`), tiles(others));
    return;
  }

  view.appendChild(C.el(`<h1 tabindex="-1">Reference</h1>`));
  const input = /** @type {HTMLInputElement} */ (C.el(`<input type="search" id="ref-search" class="ref-search" placeholder="Search every grade" aria-label="Search the reference, every grade">`));
  tools.prepend(input);
  const content = C.el(`<div id="ref-content"></div>`);
  view.append(tools, content);

  function showIndex() {
    C.clear(content);
    const glances = C.el(`<section class="ref-glance"><h2 class="ref-group">Each grade at a glance</h2></section>`);
    glances.appendChild(glancePicker(null));
    content.appendChild(glances);
    [...new Set(sections.map((s) => s.group))].forEach((group) => {
      content.append(C.el(`<h2 class="ref-group">${group}</h2>`), tiles(sections.filter((s) => s.group === group)));
    });
  }

  function showSearch(q) {
    C.clear(content);
    const shown = all.map((s) => matches(s, q)).filter(Boolean);
    const message = shown.length ? `${shown.length} topic${shown.length === 1 ? "" : "s"} match${shown.length === 1 ? "es" : ""} "${q}".` : `No matches for "${q}".`;
    content.appendChild(C.el(`<p class="muted ref-result-count">${C.escapeHtml(message)}</p>`));
    shown.forEach((s) => content.appendChild(sectionCard(ctx, s, { q })));
    content.insertAdjacentHTML("beforeend", gradeKey(shown));
    C.announce(message);
  }

  input.addEventListener("input", () => {
    const q = input.value.trim();
    if (q) showSearch(q);
    else showIndex();
  });

  showIndex();
}

const api = { render, matches };

export default api;
