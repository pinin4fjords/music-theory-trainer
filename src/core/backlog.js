/* core/backlog.js - whether more reviews are due than a learner's sessions can hold.
 *
 * A curriculum has a backlog while more than SESSIONS sessions' worth of the skills begun in it
 * are due. It is lasting once that much has waited WEEKS weeks although the learner practised in
 * each of them, which a break from practice doesn't cause.
 *
 * DOM-free, and nothing reads the clock.
 *
 * Default export: the module's API object.
 */
import analytics from "./analytics.js";
import session from "./session.js";
import srs from "./srs.js";
import topics from "./topics.js";

const SESSIONS = 2;
const WEEKS = 2;
// Practice on fewer days than this in a week says more about days missed than about session length.
const DAYS_A_WEEK = 2;

const skillsAt = (content, grade, curriculum) => analytics.uniqueObjectives(session.gradeTopics(content, grade, curriculum));
const isMoreThanFits = (srsMap, skills, length, at) => analytics.skillCounts(srsMap, skills, at).due > SESSIONS * length;

/**
 * Whether one curriculum has a backlog now.
 * @param {{ content, srsMap, grade: number, curriculum: "written"|"aural", length: number, now: number }} opts
 */
function exists({ content, srsMap, grade, curriculum, length, now }) {
  return isMoreThanFits(srsMap, skillsAt(content, grade, curriculum), length, now);
}

// Counted from when each skill was last asked, so a day whose skills have all come up again since is missed.
function practisedEachWeek(srsMap, skills, now) {
  const asked = skills.map(({ id }) => srsMap[id]).filter((card) => card && card.lastSeen != null).map((card) => card.lastSeen);
  return Array.from({ length: WEEKS }, (_, week) => {
    const [from, to] = [srs.startOfDay(now, -7 * (week + 1)), srs.startOfDay(now, -7 * week)];
    return new Set(asked.filter((at) => at >= from && at < to).map(srs.dayKey)).size;
  }).every((days) => days >= DAYS_A_WEEK);
}

/**
 * Whether either curriculum has a lasting backlog.
 * @param {{ content, srsMap, gradeFor: (curriculum: string) => number, length: number, now: number }} opts
 */
function isLasting({ content, srsMap, gradeFor, length, now }) {
  return topics.CURRICULA.some(({ id }) => {
    const skills = skillsAt(content, gradeFor(id), id);
    return isMoreThanFits(srsMap, skills, length, srs.startOfDay(now, -7 * WEEKS)) && practisedEachWeek(srsMap, skills, now);
  });
}

const api = { SESSIONS, exists, isLasting };

export default api;
