/* core/fingerprint.js - a short number that says whether two lists of
 * questions ask the same things.
 *
 * A session, a mock paper and an aural test are stored as the seed that builds
 * their questions, and the same seed builds others once the content changes.
 * Anything stored against a question by its place in the list is worth reading
 * back only while the fingerprint agrees.
 *
 * It covers what the learner is shown, plays or answers. An explanation comes
 * after the answer, so rewording one changes nothing, except in an aural
 * question: its music is in functions, which cannot be compared, and the
 * explanation is where that music is described.
 *
 * Default export: the module's API object.
 */
import rng from "./rng.js";

const asked = ({ prompt, choices, answer }) => ({ prompt, choices, answer });

function essence(q) {
  const { buildTask, micTask, describe, extract, explanation, meta } = q;
  return Object.assign(asked(q), {
    objectiveId: meta.objectiveId, buildTask, micTask, describe,
    parts: extract && extract.parts.map(asked),
    music: meta.strand.startsWith("aural-") ? explanation : undefined,
  });
}

function of(questions) {
  return rng.fromString(JSON.stringify(questions.map(essence)));
}

const api = { of };

export default api;
