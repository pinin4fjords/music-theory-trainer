// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* core/trends.js - weekly results in each grade, for the trends on Progress.
 *
 * The state keeps the last WEEKS weeks with any results, each keyed by its
 * Monday (YYYY-MM-DD) and holding a tally for each grade practised that week:
 *   { "2026-03-09": { "written-3": { answers, evidence, earned, secureBefore, secure } } }
 * `evidence` and `earned` count as they do on an SRS card, so accuracy here and
 * in core/analytics.js mean the same. `secure` is how many of the grade's skills
 * were secure after the week's latest result, and `secureBefore` before its first.
 *
 * DOM-free, and nothing reads the clock.
 *
 * Default export: the module's API object.
 *
 * @typedef {{ answers: number, evidence: number, earned: number, secureBefore: number, secure: number }} Tally
 */
import srs from "./srs.js";
import analytics from "./analytics.js";
import topicsApi from "./topics.js";

const WEEKS = 12;
// Two spans this long are compared, so that one poor week does not read as a decline.
const SPAN = 4;
// A span needs this many answers before its accuracy is compared, and a
// difference smaller than SAME says nothing.
const MIN_ANSWERS = 20;
const SAME = 0.1;

const CURRICULA = topicsApi.CURRICULA.map((c) => c.id);
const KEY = new RegExp(`^(${CURRICULA.join("|")})-[0-8]$`);
const gradeKey = (curriculum, grade) => `${curriculum}-${grade}`;

// Card tallies are sums of fractions, so they are kept to three places.
const tidy = (x) => Math.round(x * 1000) / 1000;

/** Midnight on the Monday of the week holding `ms`, `addWeeks` weeks on. */
function weekStart(ms, addWeeks = 0) {
  const sinceMonday = (new Date(ms).getDay() + 6) % 7;
  return srs.startOfDay(ms, addWeeks * 7 - sinceMonday);
}

function normalizeTally(t) {
  const isCount = (x) => Number.isInteger(x) && x >= 0;
  if (!t || !isCount(t.answers) || !isCount(t.secureBefore) || !isCount(t.secure)) return null;
  if (!Number.isFinite(t.evidence) || t.evidence < 0 || !Number.isFinite(t.earned)) return null;
  return {
    answers: t.answers,
    evidence: t.evidence,
    earned: Math.min(t.evidence, Math.max(0, t.earned)),
    secureBefore: t.secureBefore,
    secure: t.secure,
  };
}

/** A clean copy of stored weeks, the most recent WEEKS of them. */
function normalize(weeks) {
  if (!weeks || typeof weeks !== "object" || Array.isArray(weeks)) return {};
  const clean = Object.keys(weeks).filter(srs.isDayKey).sort().map((week) => {
    const tallies = Object.entries(weeks[week] || {}).filter(([key]) => KEY.test(key))
      .map(([key, tally]) => [key, normalizeTally(tally)]).filter(([, tally]) => tally);
    return [week, Object.fromEntries(tallies)];
  }).filter(([, tallies]) => Object.keys(tallies).length);
  return Object.fromEntries(clean.slice(-WEEKS));
}

/**
 * Looks up the grade that a practisable objective in `content` belongs to, by its id.
 * @returns {(objectiveId: string) => { curriculum: string, grade: number, ids: string[] }|undefined} the grade, and all its objectives
 */
function gradeFinder(content) {
  const grades = new Map();
  CURRICULA.forEach((curriculum) => {
    const byGrade = new Map();
    analytics.uniqueObjectives(topicsApi.list(content, { curriculum })).forEach(({ id, grade }) => {
      if (!byGrade.has(grade)) byGrade.set(grade, { curriculum, grade, ids: [] });
      byGrade.get(grade).ids.push(id);
      grades.set(id, byGrade.get(grade));
    });
  });
  return (objectiveId) => grades.get(objectiveId);
}

/**
 * `weeks` with one answer added to a grade from gradeFinder.
 * @param {object} weeks
 * @param {{ curriculum: string, grade: number, ids: string[] }} ownGrade from gradeFinder
 * @param {object} srsMap the cards after the answer
 * @param {{ id: string, before: any, after: any, countsForAccuracy: boolean, now: number }} change the
 *   answered skill, and its card before and after
 */
function record(weeks, { curriculum, grade, ids }, srsMap, { id: answered, before, after, countsForAccuracy, now }) {
  const key = gradeKey(curriculum, grade);
  const secureIn = (map) => ids.filter((id) => analytics.isSecure(map, id)).length;
  const secure = secureIn(srsMap);
  const week = srs.dayKey(weekStart(now));
  const tallies = (weeks && weeks[week]) || {};
  const tally = { ...(tallies[key] || {
    answers: 0, evidence: 0, earned: 0,
    secureBefore: secureIn({ ...srsMap, [answered]: before }),
  }), secure };
  if (countsForAccuracy) {
    const was = srs.normalizeCard(before);
    tally.answers += 1;
    tally.evidence = tidy(tally.evidence + after.evidence - was.evidence);
    tally.earned = tidy(tally.earned + after.earned - was.earned);
  }
  // A clock that once ran far ahead must not leave weeks that crowd out the real ones.
  const latest = srs.dayKey(weekStart(now, 1));
  const past = Object.entries(weeks || {}).filter(([day]) => day <= latest);
  return normalize({ ...Object.fromEntries(past), [week]: { ...tallies, [key]: tally } });
}

const share = ({ evidence, earned }) => (evidence > 0 ? earned / evidence : null);

/**
 * The last WEEKS weeks in one grade, oldest first and ending with this one, or
 * null if it has no results in them. In a week off, `recorded` is false and
 * `secure` stays as it was; it is null before the first week recorded.
 * @returns {Array<{ at: number, recorded: boolean, answers: number, evidence: number, earned: number,
 *   accuracy: number|null, secureBefore: number|null, secure: number|null }>|null}
 */
function series(weeks, key, now) {
  let secure = null;
  const out = Array.from({ length: WEEKS }, (_, i) => {
    const at = weekStart(now, i - WEEKS + 1);
    const tally = (weeks[srs.dayKey(at)] || {})[key];
    const week = tally || { answers: 0, evidence: 0, earned: 0, secureBefore: secure, secure };
    secure = week.secure;
    return { at, recorded: !!tally, ...week, accuracy: share(week) };
  });
  return out.some((week) => week.recorded) ? out : null;
}

function total(weeks) {
  const sum = (field) => weeks.reduce((n, week) => n + week[field], 0);
  return { answers: sum("answers"), accuracy: share({ evidence: sum("evidence"), earned: sum("earned") }) };
}

/**
 * The last SPAN weeks of a series, this one included, against the SPAN before them. `direction` is
 * null when either has too few answers to say.
 * @returns {{ now: { answers: number, accuracy: number|null }, before: { answers: number, accuracy: number|null },
 *   direction: "up"|"down"|"same"|null }}
 */
function compare(list) {
  const now = total(list.slice(-SPAN));
  const before = total(list.slice(-2 * SPAN, -SPAN));
  /** @type {"up"|"down"|"same"|null} */
  let direction = null;
  if (Math.min(now.answers, before.answers) >= MIN_ANSWERS && now.accuracy != null && before.accuracy != null) {
    const change = tidy(now.accuracy - before.accuracy);
    direction = Math.abs(change) < SAME ? "same" : change > 0 ? "up" : "down";
  }
  return { now, before, direction };
}

const api = { WEEKS, SPAN, MIN_ANSWERS, gradeKey, gradeFinder, weekStart, normalize, record, series, compare };

export default api;
