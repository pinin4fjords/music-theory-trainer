// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* core/backlog.js - whether more reviews are due than a learner's sessions can hold.
 *
 * There is a backlog while more than SESSIONS sessions' worth of the skills begun are due. It is
 * lasting once that much has waited WEEKS weeks of steady practice, all at the same pace: the same
 * grade and session length, with no break as long as BREAK_DAYS.
 *
 * DOM-free, and nothing reads the clock.
 *
 * Default export: the module's API object.
 */
import analytics from "./analytics.js";
import srs from "./srs.js";

const SESSIONS = 2;
const WEEKS = 2;
const BREAK_DAYS = 7;
// Practice on fewer days than this in a week says more about days missed than about session length.
const DAYS_A_WEEK = 2;

/**
 * Whether there is a backlog in `skills`, a list of `{ id }`, at the time `at`.
 * @param {object} srsMap
 * @param {Array<{ id: string }>} skills
 * @param {number} length questions in a session
 * @param {number} at
 */
function exists(srsMap, skills, length, at) {
  return analytics.skillCounts(srsMap, skills, at).due > SESSIONS * length;
}

// The stored practice days don't say whether theory or aural was practised, so the days are those
// on which a skill was last asked. That can miss a day, but seldom while many skills wait.
function practisedEachWeek(srsMap, skills, now) {
  const asked = skills.map(({ id }) => srsMap[id]?.lastSeen);
  return Array.from({ length: WEEKS }, (_, week) => {
    const [from, to] = [srs.startOfDay(now, -7 * (week + 1)), srs.startOfDay(now, -7 * week)];
    return new Set(asked.filter((at) => at >= from && at < to).map(srs.dayKey)).size;
  }).every((days) => days >= DAYS_A_WEEK);
}

/**
 * Whether the backlog in `skills` is lasting.
 * @param {object} srsMap
 * @param {Array<{ id: string }>} skills
 * @param {{ length: number, paceSince: number|null, now: number }} opts `paceSince` is when practice
 *   at this pace began, or null if that is not on record
 */
function isLasting(srsMap, skills, { length, paceSince, now }) {
  const start = srs.startOfDay(now, -7 * WEEKS);
  return (paceSince || 0) <= start && exists(srsMap, skills, length, start) && practisedEachWeek(srsMap, skills, now);
}

const api = { BREAK_DAYS, exists, isLasting };

export default api;
