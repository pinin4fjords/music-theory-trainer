// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* core/answer-log.js - the learner's latest practice answers, one short text row each,
 * kept only if they turn it on (settings.logAnswers).
 *
 * A skill's card (core/srs.js) keeps only running totals. This log says how each answer
 * went and how long the skill had waited, so that review rules can be judged on what
 * learners remembered. Nothing in practice reads it; scripts/answer-log.mjs does.
 *
 * Default export: the module's API object.
 *   add(log, answer)  -> `log`, oldest first, with one more row and at most MAX
 *   normalize(log)    -> only the rows that can be read
 *   parse(row)        -> the row as an object of COLUMNS, or null
 */
import srs from "./srs.js";

// Gist sync sends all progress after most answers, so a full log has to stay small.
const MAX = 3000;
const LONGEST_ROW = 1000;

// The order of a row's values. New ones go at the end, so that older rows can be read.
const COLUMNS = [
  "at", // seconds since 1970
  "schedule", // srs.SCHEDULE
  "skill",
  "score", // 0 to 100
  "ms",
  "choices",
  "flags", // letters, see FLAGS
  "why", // what the question was for: session, missed, new, stretch, drill, check or second-go (core/second-go.js)
  "form",
  "grade", // the learner's own
  "box", // before the answer, as are `since` and `late`; empty for a first answer
  "since", // days since the skill was last asked in practice or a level check
  "late", // days since it was due, negative if it was not yet due
  "items", // joined by ";", with "!" before one got wrong
];
const NUMBERS = new Set(["at", "schedule", "score", "ms", "choices", "grade", "box", "since", "late"]);
const FLAGS = { assisted: "a", untimed: "u", selfReported: "s" };

const clean = (text) => String(text).replace(/[|;\n]/g, " ");
const days = (ms) => +(ms / srs.DAY).toFixed(2);

/**
 * @param {string[]} log
 * @param {{ skill: string, before?: any, grade: number, now: number, result: any }} answer
 *   `before` is the skill's card before the answer, and `result` what state.recordAnswer was given
 */
function add(log, { skill, before, grade, now, result }) {
  const { items = [], missedItems = result.correct ? [] : items } = result;
  const flags = { ...result, selfReported: result.confidence < 1 };
  const asked = !!before && before.seen > 0;
  const values = {
    at: Math.floor(now / 1000),
    schedule: srs.SCHEDULE,
    skill: clean(skill),
    score: Math.round(100 * (result.quality ?? Number(result.correct))),
    ms: result.responseMs >= 0 ? Math.round(result.responseMs) : null,
    choices: result.choices,
    flags: Object.keys(FLAGS).filter((name) => flags[name]).map((name) => FLAGS[name]).join(""),
    why: result.levelCheck ? "check" : clean(result.why || ""),
    form: clean(result.form || ""),
    grade,
    box: asked ? before.box : null,
    since: asked && before.lastSeen != null ? days(now - before.lastSeen) : null,
    late: asked && before.dueAt != null ? days(now - before.dueAt) : null,
    items: items.map((label) => (missedItems.includes(label) ? "!" : "") + clean(label)).join(";"),
  };
  return [...(log || []), COLUMNS.map((name) => values[name] ?? "").join("|")].slice(-MAX);
}

const isRow = (row) => typeof row === "string" && row.length <= LONGEST_ROW && /^\d+\|\d+\|[^|]+\|\d+\|/.test(row);

function normalize(log) {
  return Array.isArray(log) ? log.filter(isRow).slice(-MAX) : [];
}

function parse(row) {
  if (!isRow(row)) return null;
  const values = row.split("|");
  return Object.fromEntries(COLUMNS.map((name, i) => {
    const value = values[i] || "";
    return [name, !NUMBERS.has(name) ? value : value === "" ? null : Number(value)];
  }));
}

const api = { MAX, COLUMNS, FLAGS, add, normalize, parse };

export default api;
