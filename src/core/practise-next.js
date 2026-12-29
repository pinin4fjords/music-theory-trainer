// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* core/practise-next.js - the one ranking of which skills to practise next,
 * across theory and aural.
 *
 * A skill is listed when it is due for review or weak. Due counts for 2 and weak
 * for 1, since a weak skill that is not due has just been practised, and each
 * grade between the skill and the learner's own takes 1 away. Skills more than a
 * grade above the learner's are left out, as are stuck ones tried lately (srs.isResting). The learner's grade is `auralGrade` for
 * an aural skill, which can be Initial Grade (0), and `grade` for a theory one.
 *
 * At least OWN_PLACES of the list are due, weak or new skills of the learner's
 * own grade, however much is due elsewhere, as after a change of grade. New ones
 * come in the order a practice session would ask them, and only to fill those
 * places.
 *
 * Default export: the module's API object.
 */
import analytics from "./analytics.js";
import session from "./session.js";
import srs from "./srs.js";
import topics from "./topics.js";

const LIMIT = 5;
const OWN_PLACES = 3;

/**
 * @param {{ content, srsMap, grade: number, auralGrade?: number, now: number }} opts `auralGrade` defaults to `grade`
 * @returns {Array<{ unit, id: string, title: string, grade: number, subject: "Theory"|"Aural",
 *   attempted: boolean, due: boolean, weak: boolean, weakness: number }>}
 *   best first; `unit` is what to drill.
 */
function list({ content, srsMap, grade, auralGrade = grade, now }) {
  const ownGrade = (domain) => (domain === "Aural" ? auralGrade : grade);
  const entry = (unit, subject) => ({
    ...analytics.objectiveProgress(srsMap, unit.scheduledObjective || unit, unit.id, now),
    unit, subject, id: session.cardKey(unit), title: session.drillLabel([unit]), grade: unit.grade,
  });
  const away = (x) => Math.abs(x.grade - ownGrade(x.subject));
  const isOwn = (x) => away(x) === 0;
  const need = (x) => (x.due ? 2 : 0) + (x.weak ? 1 : 0) - away(x);

  // Some objectives are shared by two topics; the better placed one stays.
  const seen = new Set();
  const ranked = topics.CURRICULA
    .flatMap(({ id, domain }) => session.scheduleUnits(topics.list(content, { curriculum: id })).map((unit) => entry(unit, domain)))
    .filter((x) => (x.due || x.weak) && x.grade <= ownGrade(x.subject) + 1 && !srs.isResting(session.unitCard(srsMap, x.unit), now))
    .sort((a, b) => need(b) - need(a) || away(a) - away(b) || b.weakness - a.weakness)
    .filter((x) => !seen.has(x.id) && seen.add(x.id));

  const own = ranked.filter(isOwn);
  const fresh = own.length >= OWN_PLACES ? [] : session.alternate(...topics.CURRICULA.map(({ id, domain }) =>
    session.orderPool(session.gradeTopics(content, ownGrade(domain), id), srsMap, now)
      .map((unit) => entry(unit, domain))
      .filter((x) => !x.attempted && isOwn(x))))
    .slice(0, OWN_PLACES - own.length);

  let others = LIMIT - Math.min(OWN_PLACES, own.length + fresh.length);
  return ranked.filter((x) => isOwn(x) || others-- > 0).slice(0, LIMIT - fresh.length).concat(fresh);
}

const api = { LIMIT, OWN_PLACES, list };

export default api;
