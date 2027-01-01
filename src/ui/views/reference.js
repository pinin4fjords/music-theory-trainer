// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* ui/views/reference.js - the look-up reference.
 *
 * An index of topics in groups, and a page for each. A page shows its entries a line
 * or so each, so that the whole list can be scanned, and keeps longer explanations
 * folded until asked for. The index has a search across every topic and grade, and a
 * way to what each grade asks for (ui/grade-glance.js).
 *
 * Each entry shows the grade that first asks for it. Choosing a grade leaves out what
 * comes later, and background, and puts what is new at it first. The index opens at
 * the learner's own theory grade. The route argument is the grade, the page or both:
 * "all" or "grade-4" (the index), "keys" or "grade-4.keys" (a topic), and "glance-6" or
 * "grade-4.glance-6" (what Grade 6 asks for, with the index still at Grade 4).
 *
 * Sections come from `content.reference`, built from the same data the drills use.
 *
 * Default export: the module's API object.
 */
import C from "../components.js";
import notation from "../../notation.js";
import lessonExample from "../lesson-example.js";
import gradeGlance from "../grade-glance.js";
import gradeIntro from "../grade-intro.js";
import referenceGrades from "../../content/reference-grades.js";

const ALL = "all";
// A search that finds more entries than this lists only the topics they are in, to open one by one.
const FEW_RESULTS = 12;

const html = (markup) => /** @type {HTMLElement} */ (C.el(markup));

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

// The entries that match, or the whole section where its title does or only its note does.
function matches(section, q) {
  if (!q || contains(section.title, q)) return section;
  return narrowed(section, (key, texts) => texts.some((text) => contains(text, q)))
    || ([section.lead, section.note].some((text) => text && contains(text, q)) ? section : null);
}

const gradesOf = (section, key) => referenceGrades.of(section.id, key);
const countOf = (section) => referenceGrades.keysOf(section).length;
const isAsked = (section, key, grade) => gradesOf(section, key).some((g) => g.grade <= grade);
const isNew = (section, key, grade) => gradesOf(section, key).some((g) => g.grade === grade);
const upTo = (section, grade) => narrowed(section, (key) => isAsked(section, key, grade));
const addedAt = (section, grade) => narrowed(section, (key) => isNew(section, key, grade));
const earlierThan = (section, grade) => narrowed(section, (key) => isAsked(section, key, grade) && !isNew(section, key, grade));
const firstGrade = (section) => Math.min(...referenceGrades.keysOf(section).flatMap((key) => gradesOf(section, key).map((g) => g.grade)));

/** The choices a route argument makes: a grade or null for every one, and a topic or a grade's summary, if any. */
function parseArg(ctx, arg) {
  if (!arg) {
    const { grade, gradeChosen } = ctx.store.settings();
    return { grade: gradeChosen ? grade : null, topic: null, glance: null };
  }
  const parts = String(arg).split(".");
  const last = parts[parts.length - 1];
  return {
    grade: gradeIntro.gradeOf(ctx.content, parts[0]),
    topic: ctx.content.reference.find((s) => s.id === last) || null,
    glance: (ctx.content.grades.find((g) => gradeIntro.glanceRoute(g.grade) === last) || { grade: null }).grade,
  };
}

const argFor = (grade, page) => [grade && gradeIntro.route(grade), page].filter(Boolean).join(".") || ALL;

function signs(names) {
  if (!names) return "";
  return `<span class="ref-sign">${[].concat(names).map(notation.glyphBeside).join(" ")}</span>`;
}

// The grade that first asks for an entry, marked as new where that is `grade`.
function gradeTags(section, key, grade) {
  return gradesOf(section, key).map((g) => {
    const added = g.grade === grade;
    const name = C.gradeLabel(g.grade);
    return `<span class="ref-grade${added ? " is-new" : ""}">${g.part} <span aria-hidden="true">${added ? "new" : `G${g.grade}`}</span><span class="sr-only">${added ? `new at ${name}` : name}</span></span>`;
  }).join(" ");
}

function entryHtml(section, item, { q, graded }) {
  const line = `<span class="ref-entry-name">${item.term}${signs(item.glyph)}</span>
    <span class="ref-entry-def">${item.def}</span>
    <span class="ref-entry-grade">${graded ? gradeTags(section, item.term) : ""}</span>`;
  if (!item.more) return `<li class="ref-entry"><div class="ref-entry-line">${line}</div></li>`;
  // Opened where a search found only the folded text, to show what it matched.
  const open = q && contains(item.more, q) && ![item.term, item.def, section.title].some((text) => contains(text, q));
  return `<li class="ref-entry"><details${open ? " open" : ""}><summary class="ref-entry-line">${line}</summary><p>${item.more}</p></details></li>`;
}

const entryList = (section, shown) => `<ul class="ref-entries">${section.items.map((item) => entryHtml(section, item, shown)).join("")}</ul>`;

// Lets the longest words break, so that the table fits a narrow phone.
const breakable = (cell) => cell.replace(/(demi)(?=semi)|(sub|super)(?=dominant|mediant|tonic)/gi, "$&&shy;");

function tableHtml(section, grade) {
  const head = section.columns.map((c) => `<th>${c}</th>`).join("");
  const body = section.rows.map(([key, ...cells]) => {
    const tags = gradeTags(section, key, grade);
    return `<tr><td class="ref-key">${breakable(key)}${signs(section.glyphs && section.glyphs[key])}${tags && ` <span class="ref-key-grade">${tags}</span>`}</td>`
      + `${cells.map((cell) => `<td>${breakable(cell)}</td>`).join("")}</tr>`;
  }).join("");
  return `<div class="ref-table-wrap"><table class="ref-table"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>`;
}

const entriesHtml = (section, { grade = null, q = "", graded = true } = {}) => (section.type === "table" ? tableHtml(section, grade) : entryList(section, { q, graded }));

// What a grade adds, then what earlier ones asked for.
function entriesByGrade(section, grade) {
  const added = addedAt(section, grade);
  const earlier = earlierThan(section, grade);
  const block = (title, part, shown) => (part ? `<h2 class="card-title">${title}</h2>${entriesHtml(part, shown)}` : "");
  return block(`New at ${C.gradeLabel(grade)}`, added, { grade, graded: false })
    + block(added ? "From earlier grades" : `From earlier grades, with nothing new at ${C.gradeLabel(grade)}`, earlier, {});
}

// Fills `el` with a section: what its entries can't be read without, its longer note, folded, and its entries.
function fill(ctx, el, section, { grade = null, q = "" }) {
  const add = (markup) => el.insertAdjacentHTML("beforeend", markup);
  if (section.lead) add(`<p class="ref-lead">${section.lead}</p>`);
  if (section.note) add(`<details class="more-about"><summary>More about this</summary><p class="ref-note">${section.note}</p></details>`);
  add(grade > 1 ? entriesByGrade(section, grade) : entriesHtml(section, { q }));
  if (section.examples) el.appendChild(lessonExample.list(ctx, section.examples));
  return el;
}

const gradeKey = (sections, grade) => (sections.some((s) => upTo(s, Infinity))
  ? `<p class="muted text-small"><span class="ref-grade">G1</span> means the exam first asks for it at Grade 1.${grade ? "" : " Entries with no grade are background."}</p>` : "");

function render(main, ctx, arg) {
  const all = ctx.content.reference;
  const { grade, topic, glance } = parseArg(ctx, arg);
  const sections = grade ? all.map((s) => upTo(s, grade)).filter(Boolean) : all;
  const selected = topic && sections.find((s) => s.id === topic.id);
  const go = (toGrade, page) => ctx.router.navigate("reference", argFor(toGrade, page), { force: true });

  const view = main.appendChild(html(`<div class="view reference-view"></div>`));
  const tools = html(`<div class="ref-tools"></div>`);

  function gradeField() {
    const field = /** @type {HTMLElement} */ (C.selectField("ref-grade", "Grades to show",
      [["", "Every grade"], ...ctx.content.grades.map((g) => [String(g.grade), `Up to ${C.gradeLabel(g.grade)}`])],
      grade ? String(grade) : "", (value) => {
        go(Number(value), topic && topic.id);
        C.focus(document.getElementById("ref-grade"));
      }));
    field.querySelector("span").className = "sr-only";
    return field;
  }

  const glancePicker = () => C.gradePicker(ctx.content.grades, {
    label: "Each grade at a glance", selected: glance, onPick: (g) => go(grade, gradeIntro.glanceRoute(g)),
  });

  // Buttons to topics, each with the number of its entries that `forGrade` adds.
  function tiles(list, forGrade = grade) {
    const el = html(`<div class="ref-tiles"></div>`);
    list.forEach((s) => {
      const added = forGrade > 1 && addedAt(s, forGrade);
      const tile = html(`<button type="button" class="ref-tile" data-id="${s.id}"><span>${s.title}</span>${added ? ` <span class="ref-tile-new">${countOf(added)} new</span>` : ""}</button>`);
      tile.addEventListener("click", () => go(forGrade, s.id));
      el.appendChild(tile);
    });
    return el;
  }

  const group = (title, ...body) => [html(`<h2 class="ref-group">${title}</h2>`), ...body];

  function back(from) {
    return C.button("← Reference", () => {
      go(grade);
      C.focus(document.querySelector(from));
    }, { className: "ghost" });
  }

  if (glance) {
    const added = all.filter((s) => addedAt(s, glance));
    tools.append(back(`.ref-glance [aria-label="${C.gradeLabel(glance)}"]`));
    view.append(tools, html(`<h1 tabindex="-1">${C.gradeLabel(glance)} at a glance</h1>`), glancePicker(), gradeGlance.panel(ctx, glance),
      ...group(`Lists with something new at ${C.gradeLabel(glance)}`, tiles(added, glance)));
    return;
  }
  if (selected) {
    tools.append(back(`.ref-tile[data-id="${selected.id}"]`), gradeField());
    view.append(tools, html(`<h1 tabindex="-1">${selected.title}</h1>`), fill(ctx, html(`<div class="card ref-section"></div>`), selected, { grade }));
    view.insertAdjacentHTML("beforeend", gradeKey([selected], grade));
    const others = sections.filter((s) => s.group === selected.group && s !== selected);
    if (others.length) view.append(...group(`Also in ${selected.group}`, tiles(others)));
    return;
  }

  const input = /** @type {HTMLInputElement} */ (html(`<input type="search" id="ref-search" class="ref-search" placeholder="Search every grade" aria-label="Search the reference, every grade">`));
  tools.append(input, gradeField());
  const content = html(`<div id="ref-content"></div>`);
  view.append(html(`<h1 tabindex="-1">Reference</h1>`), tools, content);

  // Where a link or a change of grade asked for a topic that the grade doesn't have.
  function missingNote() {
    const first = firstGrade(topic);
    const known = Number.isFinite(first);
    const note = html(`<p class="ref-missing">${topic.title}: ${known ? `first asked for at ${C.gradeLabel(first)}` : "background, which no exam asks for"}. </p>`);
    note.appendChild(C.button("Show it", () => go(known ? first : null, topic.id), { className: "ghost", ariaLabel: `Show ${topic.title}` }));
    return note;
  }

  function showIndex() {
    C.clear(content);
    if (topic) content.appendChild(missingNote());
    const glances = html(`<section class="ref-glance"></section>`);
    glances.append(...group("Each grade at a glance", glancePicker()));
    content.appendChild(glances);
    [...new Set(sections.map((s) => s.group))].forEach((name) => {
      content.append(...group(name, tiles(sections.filter((s) => s.group === name))));
    });
  }

  function showSearch(q) {
    C.clear(content);
    const shown = all.map((s) => matches(s, q)).filter(Boolean);
    const message = shown.length ? `"${q}" is in ${shown.length} topic${shown.length === 1 ? "" : "s"}.` : `No matches for "${q}".`;
    content.appendChild(html(`<p class="muted ref-result-count">${C.escapeHtml(message)}</p>`));
    const few = shown.reduce((total, s) => total + countOf(s), 0) <= FEW_RESULTS;
    shown.forEach((s) => {
      const result = html(`<details class="card ref-section ref-result"${few ? " open" : ""}><summary><h2 class="card-title">${s.title}</h2> <span class="muted text-small">${countOf(s)}</span></summary></details>`);
      content.appendChild(fill(ctx, result, s, { q }));
    });
    content.insertAdjacentHTML("beforeend", gradeKey(shown, null));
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
