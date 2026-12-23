/* core/practise-next.js - the one ranking of which skills to practise next,
 * across theory and aural.
 *
 * A skill is listed when it is due for review or weak. Due counts for 2 and weak
 * for 1, since a weak skill that is not due has just been practised, and each
 * grade between the skill and the learner's own takes 1 away. Skills more than a
 * grade above the learner's are left out.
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
import topics from "./topics.js";

const LIMIT = 5;
const OWN_PLACES = 3;

/**
 * @param {{ content, srsMap, grade: number, now: number }} opts
 * @returns {Array<{ unit, id: string, title: string, grade: number, subject: "Theory"|"Aural",
 *   attempted: boolean, due: boolean, weak: boolean, weakness: number }>}
 *   best first; `unit` is what to drill.
 */
function list({ content, srsMap, grade, now }) {
  const entry = (unit, subject) => ({
    ...analytics.objectiveProgress(srsMap, unit.scheduledObjective || unit, unit.id, now),
    unit, subject, id: session.cardKey(unit), title: session.drillLabel([unit]), grade: unit.grade,
  });
  const away = (x) => Math.abs(x.grade - grade);
  const need = (x) => (x.due ? 2 : 0) + (x.weak ? 1 : 0) - away(x);

  // Some objectives are shared by two topics; the better placed one stays.
  const seen = new Set();
  const ranked = topics.CURRICULA
    .flatMap(({ id, domain }) => session.scheduleUnits(session.quizableTopics(content, id)).map((unit) => entry(unit, domain)))
    .filter((x) => (x.due || x.weak) && x.grade <= grade + 1)
    .sort((a, b) => need(b) - need(a) || away(a) - away(b) || b.weakness - a.weakness)
    .filter((x) => !seen.has(x.id) && seen.add(x.id));

  const own = ranked.filter((x) => x.grade === grade);
  const fresh = own.length >= OWN_PLACES ? [] : session.alternate(...topics.CURRICULA.map(({ id, domain }) =>
    session.orderPool(session.gradeTopics(content, grade, id), srsMap, now)
      .map((unit) => entry(unit, domain))
      .filter((x) => !x.attempted && x.grade === grade)))
    .slice(0, OWN_PLACES - own.length);

  let others = LIMIT - Math.min(OWN_PLACES, own.length + fresh.length);
  return ranked.filter((x) => x.grade === grade || others-- > 0).slice(0, LIMIT - fresh.length).concat(fresh);
}

const api = { LIMIT, OWN_PLACES, list };

export default api;
