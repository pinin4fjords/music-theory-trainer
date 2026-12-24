/* core/trends.js - weekly results in each grade, for the trends on Progress.
 *
 * The state keeps the last WEEKS weeks with any answers, each keyed by its
 * Monday (YYYY-MM-DD) and holding a tally for each grade practised that week:
 *   { "2026-03-09": { "written-3": { answers, evidence, earned, secured } } }
 * `evidence` and `earned` count as they do on an SRS card, so accuracy here and
 * in core/analytics.js mean the same. `secured` is how many more skills were
 * secure after the week than before it, negative when some slipped. Working
 * back from the number secure today gives the number at the end of each week.
 *
 * DOM-free, and nothing reads the clock.
 *
 * Default export: the module's API object.
 *
 * @typedef {{ answers: number, evidence: number, earned: number, secured: number }} Tally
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
  if (!t || !Number.isInteger(t.answers) || t.answers <= 0) return null;
  if (!Number.isFinite(t.evidence) || t.evidence < 0 || !Number.isFinite(t.earned)) return null;
  return {
    answers: t.answers,
    evidence: t.evidence,
    earned: Math.min(t.evidence, Math.max(0, t.earned)),
    secured: Number.isInteger(t.secured) ? t.secured : 0,
  };
}

/** A clean copy of stored weeks, the most recent WEEKS of them. */
function normalize(weeks) {
  const out = {};
  if (!weeks || typeof weeks !== "object" || Array.isArray(weeks)) return out;
  const clean = Object.keys(weeks).filter(srs.isDayKey).sort().map((week) => {
    const tallies = Object.entries(weeks[week] || {})
      .map(([key, tally]) => [key, KEY.test(key) && normalizeTally(tally)]).filter(([, tally]) => tally);
    return [week, Object.fromEntries(tallies)];
  }).filter(([, tallies]) => Object.keys(tallies).length);
  clean.slice(-WEEKS).forEach(([week, tallies]) => { out[week] = tallies; });
  return out;
}

/** Looks up the `gradeKey` of any practisable objective in `content` by its id. */
function gradeKeys(content) {
  const keys = new Map(CURRICULA.flatMap((curriculum) => topicsApi.list(content, { curriculum, quizable: true })
    .flatMap((topic) => (topic.objectives || []).map((o) => [o.id, gradeKey(curriculum, topic.grade)]))));
  return (objectiveId) => keys.get(objectiveId) || null;
}

/** `weeks` with one answer added: the change it made to its skill's card, from `before` to `after`. */
function record(weeks, key, before, after, now) {
  const week = srs.dayKey(weekStart(now));
  const tallies = (weeks && weeks[week]) || {};
  const t = tallies[key] || { answers: 0, evidence: 0, earned: 0, secured: 0 };
  const was = srs.normalizeCard(before);
  const tally = {
    answers: t.answers + 1,
    evidence: tidy(t.evidence + after.evidence - was.evidence),
    earned: tidy(t.earned + after.earned - was.earned),
    secured: t.secured + Number(analytics.isSecure(after)) - Number(analytics.isSecure(before)),
  };
  return normalize({ ...weeks, [week]: { ...tallies, [key]: tally } });
}

const share = ({ evidence, earned }) => (evidence > 0 ? earned / evidence : null);

/**
 * The last WEEKS weeks in one grade, oldest first and ending with this one, or
 * null if it has no answers in them. `secure` is null before the first week with
 * answers, as nothing on record says what it was.
 * @param {{ secure: number, total: number }} counts the grade's skills today
 * @returns {Array<{ at: number, answers: number, evidence: number, earned: number,
 *   accuracy: number|null, secure: number|null }>|null}
 */
function series(weeks, key, counts, now) {
  const out = Array.from({ length: WEEKS }, (_, i) => {
    const at = weekStart(now, i - WEEKS + 1);
    const { answers, evidence, earned, secured } = (weeks[srs.dayKey(at)] || {})[key]
      || { answers: 0, evidence: 0, earned: 0, secured: 0 };
    return { at, answers, evidence, earned, secured };
  });
  const first = out.findIndex((week) => week.answers);
  if (first < 0) return null;
  let secure = counts.secure;
  return out.map((week, i) => ({ week, i })).reverse().map(({ week: { secured, ...week }, i }) => {
    const atEnd = Math.min(counts.total, Math.max(0, secure));
    secure -= secured;
    return { ...week, accuracy: share(week), secure: i < first ? null : atEnd };
  }).reverse();
}

function total(weeks) {
  const sum = (field) => weeks.reduce((n, week) => n + week[field], 0);
  return { answers: sum("answers"), accuracy: share({ evidence: sum("evidence"), earned: sum("earned") }) };
}

/**
 * The last SPAN weeks of a series against the SPAN before them. `direction` is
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

const api = { WEEKS, SPAN, MIN_ANSWERS, gradeKey, gradeKeys, weekStart, normalize, record, series, compare };

export default api;
