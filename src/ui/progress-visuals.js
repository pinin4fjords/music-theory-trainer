// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* ui/progress-visuals.js - small progress graphics shared by the views.
 *
 * Each one says in text what it shows, so none relies on colour: a bar of
 * skills by how well they are known, with its key, a row for one skill, a ring
 * for the share that is secure, and a grid of recent practice days.
 *
 * Default export: the module's API object.
 */
import itemMemory from "../core/item-memory.js";
import C from "./components.js";
import icons from "./icons.js";
import practiceDays from "../core/practice-days.js";
import manifest from "../core/curriculum-manifest.js";

// What the levels of analytics.skillLevels are called on screen.
const LEVEL_NAMES = { secure: "secure", learning: "learning", unseen: "not started" };

/** A bar split by how well skills are known, with each part's count listed beneath it. */
function skillBar(counts) {
  const parts = Object.keys(LEVEL_NAMES).filter((level) => counts[level] > 0)
    .map((level) => ({ level, text: `${counts[level]} ${LEVEL_NAMES[level]}` }));
  return C.el(`<span class="skill-bar">
      <span class="skill-bar-track" aria-hidden="true">${
    parts.map((p) => `<span class="skill-${p.level}" style="flex-grow:${counts[p.level]}"></span>`).join("")}</span>
      <span class="skill-key">${
    parts.map((p) => `<span>${icons.stateIconHtml(p.level)}${p.text}</span>`).join("")}</span>
    </span>`);
}

/** The pill marking objectives that all go past the exam, or "". */
function extraPill(objectives) {
  return objectives.length && objectives.every((o) => manifest.isEnrichment(o.id)) ? `<span class="pill outline extra-pill">Extra</span>` : "";
}

/** A list item for one skill, an objective: its `title`, its status from analytics.objectiveStatus if given, `buttons`, and a plain-text `note` under the title if any. */
function skillItem(objective, title, status, buttons, note = "") {
  const item = /** @type {HTMLElement} */ (C.el(`<li class="miss-row skill-row"><span class="skill-title"></span>${extraPill([objective])}${
    status ? `<span class="pill curriculum-progress status-${status.status}">${status.label}</span>` : ""}<span class="skill-actions"></span></li>`));
  const titleEl = item.querySelector(".skill-title");
  titleEl.textContent = title;
  if (note) titleEl.appendChild(C.el(`<span class="skill-note muted text-small"></span>`)).textContent = note;
  item.querySelector(".skill-actions").append(...buttons);
  return item;
}

/** Inline HTML for a ring and "3/8", read out as "3 of 8 skills secure". */
function secureRing(counts) {
  const share = Math.round((counts.secure / counts.total) * 100);
  return `<span class="secure-ring" aria-hidden="true" style="--share:${share}%"></span>`
    + `<span class="secure-count" aria-hidden="true">${counts.secure}/${counts.total}</span>`
    + `<span class="sr-only">, ${counts.secure} of ${counts.total} skills secure</span>`;
}

/** The last fortnight's days, ticked where practice was credited; null before the first. */
function dayGrid(days, now) {
  const recent = practiceDays.recent(days, now);
  if (!recent.length) return null;
  const total = recent.filter((day) => day.practised).length;
  const span = recent.length === 1 ? "Practised today" : `${total} of the last ${recent.length} days`;
  const today = recent[recent.length - 1].practised ? "today included" : "not yet today";
  const cells = recent.map((day) => `<span class="day${day.practised ? " done" : ""}">`
    + `<i>${day.practised ? "✓" : ""}</i>${"SMTWTFS"[new Date(day.at).getDay()]}</span>`).join("");
  return C.el(`<div class="card day-grid-card">
      <p><b>${span}</b>${recent.length === 1 ? "" : ` practised, ${today}`}</p>
      <div class="day-grid" aria-hidden="true">${cells}</div>
    </div>`);
}

/** What has come up of the items a practised skill asks, as "34 of 79 terms met", or "". */
function itemsMet(srsMap, id) {
  const summary = srsMap[id] ? itemMemory.summary(srsMap, id) : "";
  return summary && `${summary} met`;
}

const api = { itemsMet, extraPill, LEVEL_NAMES, skillBar, skillItem, secureRing, dayGrid };

export default api;
