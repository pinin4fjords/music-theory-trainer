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

// An accuracy from fewer answers than this is drawn as an outline.
const FEW = 5;

const pct = (x) => Math.round(x * 100) + "%";
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
const dateOf = (week) => new Date(week.at).toLocaleDateString(undefined, { day: "numeric", month: "short" });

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
  const recent = now.accuracy == null ? `Nothing answered in the last ${trends.SPAN} weeks.`
    : `<b>${pct(now.accuracy)}</b> accuracy over the last ${trends.SPAN} weeks (${plural(now.answers, "answer")})`;
  if (now.accuracy == null) return recent;
  if (!direction) return `${recent}. A comparison with the ${trends.SPAN} weeks before needs at least ${trends.MIN_ANSWERS} answers in each.`;
  const change = { up: "up from", down: "down from", same: "about the same as" }[direction];
  return `${recent}, ${change} ${pct(before.accuracy)} in the ${trends.SPAN} weeks before (${plural(before.answers, "answer")}).`;
}

function table(name, list, total) {
  const rows = list.filter((week) => week.answers).reverse().map((week) => `<tr><th scope="row">${C.escapeHtml(dateOf(week))}</th>`
    + `<td>${week.answers}</td><td>${week.accuracy == null ? "-" : pct(week.accuracy)}</td><td>${week.secure} of ${total}</td></tr>`).join("");
  return `<details class="trend-figures"><summary>Figures for each week</summary>
      <div class="ref-table-wrap"><table class="ref-table" aria-label="${name}, week by week">
        <thead><tr><th scope="col">Week of</th><th scope="col">Answers</th><th scope="col">Accuracy</th><th scope="col">Skills secure</th></tr></thead>
        <tbody>${rows}</tbody></table></div></details>`;
}

function gradeRow({ name, counts, list, open }) {
  const last = list[list.length - 1];
  const first = list.find((week) => week.secure != null);
  const weeks = list.length - list.indexOf(first);
  const change = first.secure === last.secure ? `${last.secure} secure` : `${first.secure} → ${last.secure} secure in ${plural(weeks, "week")}`;
  const few = list.some((week) => week.accuracy != null && week.answers < FEW);
  return C.el(`<details class="trend-row"${open ? " open" : ""}>
      <summary>${name} <span class="muted text-small">${change}</span></summary>
      <p>${comparison(list)}</p>
      <div class="trend-charts">
        ${chart("Accuracy each week", list, "100%", (week) => week.accuracy, (week) => `${pct(week.accuracy)}, ${plural(week.answers, "answer")}`, (week) => week.answers < FEW)}
        ${chart("Skills secure at the end of each week", list, counts.total, (week) => (week.secure == null ? null : week.secure / counts.total), (week) => `${week.secure} of ${counts.total} secure`)}
      </div>
      ${few ? `<p class="trend-key muted text-small"><i class="trend-column few" aria-hidden="true"></i> Outlined: fewer than ${FEW} answers that week</p>` : ""}
      ${table(name, list, counts.total)}
    </details>`);
}

/**
 * The card for every grade with results in the last few weeks.
 * @param {object} store
 * @param {Array<{ id: string, label: string, topics: object[] }>} curricula
 */
function card(store, curricula, now) {
  const { weeklyResults, settings } = store.get();
  const srsMap = store.srsMap();
  const rows = curricula.flatMap(({ id, label, topics }) => [...new Set(topics.map((t) => t.grade))].flatMap((grade) => {
    const counts = analytics.skillCounts(srsMap, analytics.uniqueObjectives(topics.filter((t) => t.grade === grade)), now);
    const list = trends.series(weeklyResults, trends.gradeKey(id, grade), counts, now);
    return list ? [{ name: `${label}, ${C.gradeLabel(grade)}`, counts, list, working: grade === settings.grade }] : [];
  }));
  const view = /** @type {HTMLElement} */ (C.el(`<div class="card trends-card"><h2 class="card-title">Week by week</h2><p class="muted" style="margin-top:0">${rows.length
    ? `Your practice and level checks over the last ${trends.WEEKS} weeks, by grade. Weeks start on Monday. These are not exam marks.`
    : `No weekly results from the last ${trends.WEEKS} weeks. They build up here, grade by grade, from your next answer.`}</p></div>`));
  const shown = rows.find((row) => row.working) || rows[0];
  view.append(...rows.map((row) => gradeRow({ ...row, open: row === shown })));
  return view;
}

const api = { card };

export default api;
