/* ui/views/reference.js - the look-up reference.
 *
 * A grouped menu of sections (left) and a content pane (right): pick a section to
 * read it, rather than scrolling one monolith. A search box filters across every
 * section at once; clearing it returns to the selected section.
 *
 * Each entry shows the grade that first asks for it. Choosing a grade opens its
 * summary (ui/grade-glance.js) and leaves out what comes later, and background; the
 * search always covers every grade. The route argument holds both choices:
 * "keys", "grade-4" (its summary) or "grade-4.keys".
 *
 * Sections come from `content.reference` (each with a `group` for the menu),
 * built from the same data the drills use.
 *
 * Default export: the module's API object.
 */
import notation from "../../notation.js";
import lessonExample from "../lesson-example.js";
import gradeGlance from "../grade-glance.js";
import referenceGrades from "../../content/reference-grades.js";

/** Lower case, with signs as they are typed, so "bb" and "B♭" find each other. */
const searchable = (s) => String(s).toLowerCase().replace(/♯/g, "#").replace(/♭/g, "b");

// The section with only the entries that `keep(key, texts)` accepts, or null if none.
function narrowed(section, keep) {
  const [field, entries] = section.type === "table"
    ? ["rows", section.rows.filter((r) => keep(r[0], r))]
    : ["items", section.items.filter((it) => keep(it.term, [it.term, it.def]))];
  return entries.length ? Object.assign({}, section, { [field]: entries }) : null;
}

function matches(section, q) {
  if (!q) return section;
  const needle = searchable(q);
  const hit = (s) => searchable(s).includes(needle);
  return narrowed(section, (key, texts) => texts.some(hit) || hit(section.title));
}

const upTo = (section, grade) => narrowed(section, (key) => referenceGrades.of(section.id, key).some((g) => g.grade <= grade));

function parseArg(arg, sections) {
  const [, grade, id] = /^(?:grade-([1-8]))?\.?(.*)$/.exec(typeof arg === "string" ? arg : "") || [];
  return { grade: grade ? Number(grade) : null, id: sections.some((s) => s.id === id) ? id : null };
}

const argFor = (grade, id) => [grade && gradeGlance.route(grade), id].filter(Boolean).join(".");

function signs(names) {
  if (!names) return "";
  return `<span class="ref-sign">${[].concat(names).map(notation.glyphBeside).join(" ")}</span>`;
}

function render(main, ctx, arg) {
  const C = ctx.C;
  const all = ctx.content.reference || [];
  const wanted = parseArg(arg, all);
  const { grade } = wanted;
  const sections = grade ? all.map((s) => upTo(s, grade)).filter(Boolean) : all;
  // With a grade chosen, no section means the grade's summary.
  const selected = sections.find((s) => s.id === wanted.id) || (grade ? null : sections[0]);
  const selectedId = selected ? selected.id : null;

  const view = C.el(`
      <div class="view">
        <h1 tabindex="-1">Reference</h1>
        <p class="muted">Pick a topic, or search every grade. Choose a grade to see what it asks for at a glance.</p>
        <div class="ref-tools">
          <input type="search" id="ref-search" class="ref-search" placeholder="Search - e.g. dolce, 6/8, dominant, E major" aria-label="Search the reference">
        </div>
        <p class="muted text-small"><span class="ref-grade">G4</span> means the exam first asks for it at Grade 4. Entries with no grade are background.</p>
        <div class="ref-layout">
          <nav class="ref-menu" id="ref-menu" aria-label="Reference topics"></nav>
          <div class="ref-content" id="ref-content"></div>
        </div>
      </div>`);
  main.appendChild(view);

  const menu = view.querySelector("#ref-menu");
  const content = view.querySelector("#ref-content");
  const input = view.querySelector("#ref-search");

  view.querySelector(".ref-tools").appendChild(C.selectField("ref-grade", "Show",
    [["", "Everything"], ...ctx.content.grades.map((g) => [String(g.grade), `Up to ${C.gradeLabel(g.grade)}`])],
    grade ? String(grade) : "", (value) => {
      ctx.router.navigate("reference", argFor(Number(value), wanted.id) || undefined, { force: true });
      C.focus(document.getElementById("ref-grade"));
    }));

  // Build the grouped menu.
  const groups = [];
  sections.forEach((s) => {
    let g = groups.find((x) => x.name === s.group);
    if (!g) { g = { name: s.group || "Reference", items: [] }; groups.push(g); }
    g.items.push(s);
  });
  if (grade) groups.unshift({ name: C.gradeLabel(grade), items: [{ id: null, title: "At a glance" }] });
  groups.forEach((g) => {
    menu.appendChild(C.el(`<div class="ref-menu-group">${g.name}</div>`));
    g.items.forEach((s) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "ref-menu-item" + (s.id === selectedId ? " active" : "");
      b.dataset.id = s.id || "";
      b.textContent = s.title;
      // Navigate so the URL reflects the section (linkable + back-button).
      b.addEventListener("click", () => ctx.router.navigate("reference", argFor(grade, s.id)));
      menu.appendChild(b);
    });
  });

  function markActive() {
    [...menu.querySelectorAll(".ref-menu-item")].forEach((b) => {
      const on = b.dataset.id === (selectedId || "") && !input.value.trim();
      b.classList.toggle("active", on);
      if (on) b.setAttribute("aria-current", "true"); else b.removeAttribute("aria-current");
    });
  }

  // The grade that first asks for an entry, marked as new where that is the one chosen.
  function gradeTags(s, key) {
    return referenceGrades.of(s.id, key).map((g) => {
      const isNew = g.grade === grade;
      const part = g.part ? `${g.part} ` : "";
      return `<span class="ref-grade${isNew ? " is-new" : ""}"><span aria-hidden="true">${part}${isNew ? (part ? "new" : "New") : `G${g.grade}`}</span>`
        + `<span class="sr-only">${part}${isNew ? "new at " : ""}${C.gradeLabel(g.grade)}</span></span>`;
    }).join(" ");
  }

  function sectionEl(s) {
    const card = C.el(`<div class="card ref-section"><h2 class="card-title">${s.title}</h2></div>`);
    const graded = referenceGrades.keysOf(s).some((key) => referenceGrades.of(s.id, key).length);
    const gradeNote = referenceGrades.noteFor(s.id);
    if (gradeNote) card.appendChild(C.el(`<p class="muted text-small">${gradeNote}</p>`));
    if (s.note) card.appendChild(C.el(`<p class="ref-note">${s.note}</p>`));
    if (s.type === "table") {
      // Beside the entry's name, where a phone shows it without scrolling the table.
      const [first, ...others] = s.columns;
      const head = [first, ...(graded ? ["Grade"] : []), ...others].map((c) => `<th>${c}</th>`).join("");
      const body = s.rows.map((r) => `<tr>${r.map((cell, i) => (i === 0
        ? `<td class="ref-key">${cell}${signs(s.glyphs && s.glyphs[cell])}</td>${graded ? `<td>${gradeTags(s, cell)}</td>` : ""}`
        : `<td>${cell}</td>`)).join("")}</tr>`).join("");
      card.appendChild(C.el(`<div class="ref-table-wrap"><table class="ref-table"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>`));
    } else {
      const items = s.items.map((it) => `<div class="ref-term"><dt>${it.term}${signs(it.glyph)} ${gradeTags(s, it.term)}</dt><dd>${it.def}</dd></div>`).join("");
      card.appendChild(C.el(`<dl class="ref-glossary">${items}</dl>`));
    }
    if (s.examples) card.appendChild(lessonExample.list(ctx, s.examples));
    return card;
  }

  function showSelected() {
    C.clear(content);
    if (selected) content.appendChild(sectionEl(selected));
    else if (grade) content.appendChild(gradeGlance.panel(ctx, grade));
  }

  function showSearch(q) {
    C.clear(content);
    const shown = all.map((s) => matches(s, q)).filter(Boolean);
    if (!shown.length) {
      content.appendChild(C.el(`<p class="muted">No matches for "${C.escapeHtml(q)}".</p>`));
      C.announce(`No matches for "${q}".`);
      return;
    }
    const countMsg = `${shown.length} section${shown.length === 1 ? "" : "s"} match "${q}".`;
    content.appendChild(C.el(`<p class="muted ref-result-count">${C.escapeHtml(countMsg)}</p>`));
    shown.forEach((s) => content.appendChild(sectionEl(s)));
    C.announce(countMsg);
  }

  input.addEventListener("input", () => {
    const q = input.value.trim();
    markActive();
    if (q) showSearch(q);
    else showSelected();
  });

  showSelected();
}

const api = { render, matches };

export default api;
