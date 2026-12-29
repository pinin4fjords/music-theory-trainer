// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* ui/trends-card.js - "Week by week" on Progress: each grade's recent results.
 *
 * Every grade practised in the last few weeks (core/trends.js) opens to two
 * column charts, accuracy and skills secure, a line comparing the last month
 * with the one before, and the same figures in a table. The charts are hidden
 * from screen readers, which get the line and the table.
 *
 * Default export: the module's API object.
 */
import C from "./components.js";
import trends from "../core/trends.js";
import analytics from "../core/analytics.js";
import autoGrade from "../core/auto-grade.js";

// An accuracy from fewer answers than this is drawn as an outline.
const FEW = 5;

const { pct } = autoGrade;
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
const DATE = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short" });
const dateOf = (week) => DATE.format(week.at);

/** A column for each week; `valueOf` gives its height as a share of `top`, or null for a gap. */
function chart(title, list, top, valueOf, labelOf, isFaint = (_week) => false) {
  const columns = list.map((week) => {
    const value = valueOf(week);
    if (value == null) return "<span></span>";
    return `<span title="Week of ${C.escapeHtml(dateOf(week))}: ${labelOf(week)}">`
      + `<i class="trend-column${isFaint(week) ? " few" : ""}" style="height:${(value * 100).toFixed(1)}%"></i></span>`;
  }).join("");
  return `<figure class="trend-chart" aria-hidden="true">
      <figcaption>${title}</figcaption>
      <div class="trend-plot"><span class="trend-top">${top}</span><span class="trend-zero">0</span><div class="trend-columns">${columns}</div></div>
      <div class="trend-dates"><span>${C.escapeHtml(dateOf(list[0]))}</span><span>This week</span></div>
    </figure>`;
}

function comparison(list) {
  const { now, before, direction } = trends.compare(list);
  const span = `the last ${trends.SPAN} weeks`;
  if (now.accuracy == null) return `No practice in ${span}.`;
  const recent = `<b>${pct(now.accuracy)}</b> accuracy in ${span}`;
  if (!direction) return `${recent}, from ${plural(now.answers, "answer")}.`;
  const change = { up: "up from", down: "down from", same: "about the same as" }[direction];
  return `${recent}, ${change} ${pct(before.accuracy)} in the ${trends.SPAN} before.`;
}

function table(name, list, total) {
  const rows = list.filter((week) => week.recorded).reverse().map((week) => `<tr><th scope="row">${C.escapeHtml(dateOf(week))}</th>`
    + `<td>${week.answers}</td><td>${week.accuracy == null ? "-" : pct(week.accuracy)}</td><td>${Math.min(week.secure, total)} of ${total}</td></tr>`).join("");
  return `<details class="trend-figures"><summary>Figures for each week</summary>
      <div class="ref-table-wrap"><table class="ref-table" aria-label="${name}, week by week">
        <thead><tr><th scope="col">Week of</th><th scope="col">Answers</th><th scope="col">Accuracy</th><th scope="col">Skills secure</th></tr></thead>
        <tbody>${rows}</tbody></table></div></details>`;
}

function gradeRow({ name, total, list }, open) {
  const { secure } = list[list.length - 1];
  const start = list.findIndex((week) => week.recorded);
  const { secureBefore } = list[start];
  const change = secureBefore === secure ? `${secure} secure` : `${secureBefore} → ${secure} secure in ${plural(list.length - start, "week")}`;
  const row = /** @type {HTMLElement} */ (C.el(`<details class="trend-row"${open ? " open" : ""}><summary>${name} <span class="muted text-small">${change}</span></summary></details>`));
  if (open) row.append(...details(name, total, list));
  else row.addEventListener("toggle", () => row.append(...details(name, total, list)), { once: true });
  return row;
}

function details(name, total, list) {
  // Skills can leave a grade when the curriculum changes.
  const secureOf = (week) => Math.min(week.secure, total);
  const few = list.some((week) => week.accuracy != null && week.answers < FEW);
  return /** @type {HTMLElement} */ (C.el(`<div>
      <p>${comparison(list)}</p>
      <div class="trend-charts">
        ${chart("Accuracy each week", list, "100%", (week) => week.accuracy, (week) => `${pct(week.accuracy)}, ${plural(week.answers, "answer")}`, (week) => week.answers < FEW)}
        ${chart("Skills secure at the end of each week", list, total, (week) => (week.secure == null ? null : secureOf(week) / total), (week) => `${secureOf(week)} of ${total} secure`)}
      </div>
      ${few ? `<p class="trend-key muted text-small"><i class="trend-column few" aria-hidden="true"></i> Outlined: fewer than ${FEW} answers that week</p>` : ""}
      ${table(name, list, total)}
    </div>`)).children;
}

/** The card for every grade with results in the last few weeks. */
function card(ctx) {
  const { weeklyResults } = ctx.store.get();
  const rows = ctx.topics.CURRICULA.flatMap(({ id, domain }) => {
    const skills = analytics.uniqueObjectives(ctx.topics.list(ctx.content, { curriculum: id }));
    return [...new Set(skills.map((skill) => skill.grade))].flatMap((grade) => {
      const list = trends.series(weeklyResults, trends.gradeKey(id, grade), ctx.now());
      const total = skills.filter((skill) => skill.grade === grade).length;
      return list ? [{ curriculum: id, name: `${domain}, ${C.gradeLabel(grade)}`, grade, total, list }] : [];
    });
  });
  const intro = rows.length ? `The last ${trends.WEEKS} weeks, by grade.`
    : `No weekly results from the last ${trends.WEEKS} weeks. They build up here, grade by grade, from your next answer.`;
  const view = /** @type {HTMLElement} */ (C.el(`<div class="card trends-card"><h2 class="card-title">Week by week</h2><p class="muted" style="margin-top:0">${intro}</p></div>`));
  const shown = rows.find((row) => row.grade === ctx.store.gradeFor(row.curriculum)) || rows[0];
  view.append(...rows.map((row) => gradeRow(row, row === shown)));
  if (rows.length) {
    view.appendChild(C.help("About these charts", [
      `Weeks start on Monday, and the last ${trends.SPAN} include this one. They are compared with the ${trends.SPAN} before once each has ${trends.MIN_ANSWERS} answers.`,
      "Level checks count towards skills secure but not accuracy. These are not exam marks.",
    ]));
  }
  return view;
}

const api = { card };

export default api;
