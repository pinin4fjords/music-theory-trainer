/* core/practise-next.js - the one ranking of which skills to practise next,
 * across theory and aural.
 *
 * A skill is listed when it is weak or due for review. Weak counts for 2 and due
 * for 1, and each grade between the skill and the learner's own takes 1 away: a
 * weak skill a grade down comes level with a due one at the learner's grade, and
 * one from several grades down waits behind both. When few skills need anything,
 * new ones from the learner's grade make up the list, in the order a practice
 * session would ask them.
 *
 * Default export: the module's API object.
 */
import analytics from "./analytics.js";
import session from "./session.js";
import topics from "./topics.js";

const LIMIT = 5;
// New skills only bring the list up to this many.
const STARTERS = 3;

function entry(unit, subject, progress) {
  const { title } = unit.scheduledObjective || unit;
  return { unit, id: session.cardKey(unit), title, grade: unit.grade, subject, ...progress };
}

/**
 * @param {{ content, srsMap, grade: number, now: number, limit?: number }} opts
 * @returns {Array<{ unit, id: string, title: string, grade: number,
 *   subject: "Theory"|"Aural", due: boolean, weak: boolean, weakness: number }>}
 *   best first; one that is neither due nor weak is new. `unit` is what to drill.
 */
function list({ content, srsMap, grade, now, limit = LIMIT }) {
  const ranked = [];
  const fresh = topics.CURRICULA.map(({ id: curriculum, domain: subject }) => {
    session.scheduleUnits(session.quizableTopics(content, curriculum)).forEach((unit) => {
      const { due, weak, weakness } = analytics.objectiveProgress(srsMap, unit.scheduledObjective || unit, unit.id, now);
      if (due || weak) ranked.push(entry(unit, subject, { due, weak, weakness }));
    });
    return session.orderPool(session.gradeTopics(content, grade, curriculum), srsMap, now)
      .filter((unit) => !analytics.objectiveProgress(srsMap, unit.scheduledObjective || unit, unit.id, now).attempted)
      .slice(0, STARTERS)
      .map((unit) => entry(unit, subject, { due: false, weak: false, weakness: 0 }));
  });

  const away = (x) => Math.abs(x.grade - grade);
  const need = (x) => (x.weak ? 2 : 0) + (x.due ? 1 : 0) - away(x);
  ranked.sort((a, b) => need(b) - need(a) || away(a) - away(b) || b.weakness - a.weakness);

  // Some objectives are shared by two topics; the better placed one stays.
  const seen = new Set();
  const chosen = ranked.filter((x) => !seen.has(x.id) && seen.add(x.id)).slice(0, limit);
  const starters = session.alternate(...fresh).slice(0, Math.max(0, Math.min(STARTERS, limit) - chosen.length));
  return chosen.concat(starters);
}

const api = { LIMIT, STARTERS, list };

export default api;
