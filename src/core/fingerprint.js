/* core/fingerprint.js - a short number that says whether two lists of
 * questions ask the same things.
 *
 * A session, a mock paper and an aural test are stored as the seed that builds
 * their questions, and the same seed builds others once the content changes.
 * Anything stored against a question by its place in the list is worth reading
 * back only while the fingerprint agrees.
 *
 * It covers what the learner is asked and what counts as right, so while it
 * agrees a saved answer keeps its mark. It also names the real piece an aural
 * question plays, which its credit and score show when it is looked back on.
 * Explanations are left out, and so is composed music, which is in functions. A
 * question that belongs to a part of a test gives its `place` there.
 *
 * Default export: the module's API object.
 */
import rng from "./rng.js";

const asked = ({ prompt, choices, answer }) => ({ prompt, choices, answer });

function essence(q) {
  const { buildTask, micTask, describe, extract, place, meta } = q;
  return Object.assign(asked(q), {
    objectiveId: meta.objectiveId, buildTask, micTask, describe, place,
    parts: extract && extract.parts.map(asked), excerpt: meta.stimulus?.excerptId,
  });
}

function of(questions) {
  return rng.fromString(JSON.stringify(questions.map(essence)));
}

/**
 * Whether `questions` are the ones a stored attempt was made with: `stored` is their
 * fingerprint, or null for an attempt kept without one, which `alike()` compares.
 */
const agrees = (questions, stored, alike) => (stored != null ? stored === of(questions) : alike());

const api = { of, agrees };

export default api;
