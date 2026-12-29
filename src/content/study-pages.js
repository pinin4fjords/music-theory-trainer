// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* content/study-pages.js - the explainer or Playground activity that goes
 * with a topic or with one of its skills.
 *
 * A page is written "explore/<explainer id>" or "play/<activity
 * id>". A page belongs here only if it practises or shows what the questions
 * ask; otherwise the lesson alone is the better answer.
 *
 * Default export: the module's API object.
 *   TOPIC_PAGE, SKILL_PAGE        the tables, by topic id and by objective id
 *   pageFor(topic, objectiveId?)  the page for a skill, or for its topic, or null.
 *        A topic may carry a `page` of its own.
 */
const TOPIC_PAGE = {
  "g1-rhythm": "explore/note-values", "g2-rhythm": "explore/note-values",
  "g1-time": "explore/metre", "g2-time": "explore/metre", "g3-compound": "explore/metre", "g3-upbeat": "explore/metre",
  "g4-time": "explore/metre", "g5-irregular": "explore/metre",
  "g1-keys": "explore/circle-of-fifths", "g2-keys": "explore/circle-of-fifths", "g3-keys": "explore/circle-of-fifths",
  "g4-key-signatures": "explore/circle-of-fifths", "g5-key-id": "explore/circle-of-fifths",
  "g3-melodic": "explore/three-minors",
  "g4-degree-names": "play/scales-chords",
  "g2-intervals": "play/find-interval",
  "g3-quality": "explore/keyboard", "g4-intervals": "explore/keyboard", "g5-intervals": "explore/keyboard",
  "g1-triad": "explore/build-triads", "g2-triad": "explore/build-triads", "g4-triads": "explore/build-triads", "g6-triads": "explore/build-triads",
  "g2-same-pitch": "explore/four-clefs", "g4-alto-clef": "explore/four-clefs", "g5-clefs": "explore/four-clefs",
  "g6-part-writing": "explore/break-the-rules",

  "g2-aural-intervals": "explore/keyboard", "g3-aural-intervals": "explore/keyboard",
  "g4-aural-intervals": "explore/keyboard", "g5-aural-intervals": "explore/keyboard",
  "g3-aural-chords": "explore/build-triads",
  "g0-aural-sing": "play/sing-in-tune", "g1-aural-sing": "play/sing-in-tune",
  "g2-aural-sing": "play/sing-in-tune", "g3-aural-sing": "play/sing-in-tune",
  "g4-aural-sight-sing": "play/sing-in-tune", "g5-aural-sight-sing": "play/sing-in-tune",
  "g6-aural-sight-sing": "play/sing-in-tune", "g7-aural-sight-sing": "play/sing-in-tune",
  "g8-aural-sight-sing": "play/sing-in-tune",
  "g4-aural-memory": "play/call-response", "g5-aural-memory": "play/call-response",
  "g6-aural-sing-echo-two-part": "explore/streaming", "g7-aural-sing-echo-two-part": "explore/streaming",
  "g8-aural-sing-echo-three-part": "explore/streaming",
};

// Skills whose page is not their topic's. null: no page shows this one.
const SKILL_PAGE = {
  "intervals.tone-semitone": "explore/keyboard",
  "intervals.number.g1": "play/find-interval",
  "intervals.number.construct.g1": "play/find-interval",
  "notation.transpose.interval": "play/find-interval",
  "rhythm.note-values.breve": null,
  "rhythm.note-values.double-dotted": null,
  "rhythm.note-values.construct.g4": null,
  "aural-rhythm.metre.identify.g1": "explore/metre",
  "aural-rhythm.metre.identify.g2": "explore/metre",
  "aural-rhythm.metre.identify.g3": "explore/metre",
  "aural-rhythm.metre.identify.g4": "explore/metre",
  "aural-rhythm.metre.identify.g5": "explore/metre",
  "aural-rhythm.metre.identify.g6": "explore/metre",
  "aural-rhythm.metre-six-eight.g7": "explore/metre",
  "keys.degree-number.g1": "play/scales-chords",
  "keys.degree-number.g2": "play/scales-chords",
  "keys.degree-number.g3": "play/scales-chords",
  "keys.scale.construct.major.g1": "play/scales-chords",
  "keys.scale.construct.harmonic-minor.g2": "explore/three-minors",
  "keys.scale.check.g1": "play/scales-chords",
  "keys.scale.check.g2": "play/scales-chords",
  "keys.scale.check.g3": "play/scales-chords",
  "keys.scale.check.g4": "play/scales-chords",
  "keys.scale.check.g5": "play/scales-chords",
  "keys.scale.chromatic": "play/scales-chords",
  "keys.scale.chromatic.construct": "play/scales-chords",
  "harmony.tonic-triad.identify.g3": "explore/build-triads",
  "harmony.tonic-triad.construct.g3": "explore/build-triads",
  "aural-harmony.chord-quality.identify.g5": "explore/build-triads",
  "harmony.primary-triads.function": "play/chords-in-key",
  "harmony.primary-triads.construct": "play/chords-in-key",
  "harmony.chord.function-inversion": "play/chords-in-key",
  "harmony.chord.construct-inversion": "play/chords-in-key",
  "harmony.cadence.identify": "play/chords-in-key",
  "harmony.cadence.choose-chords": "play/chords-in-key",
  "harmony.cadence.chords-for-melody": "play/chords-in-key",
  "harmony.cadence.interrupted": "play/chords-in-key",
  "harmony.dominant-seventh.construct": "play/chords-in-key",
  "harmony.chord.function-inversion.g6": "play/chords-in-key",
  "harmony.figured-bass.positions": "play/chords-in-key",
  "harmony.figured-bass.in-key": "play/chords-in-key",
  "harmony.dominant-seventh.positions": "play/chords-in-key",
  "harmony.dominant-seventh.identify": "play/chords-in-key",
  "harmony.supertonic-seventh.identify": "play/chords-in-key",
  "harmony.cadence.identify.g6": "play/chords-in-key",
  "aural-harmony.cadence.identify.g6": "play/chords-in-key",
  "aural-harmony.cadence.identify.g7": "play/chords-in-key",
  "aural-harmony.cadence-chords.g7": "play/chords-in-key",
  "aural-harmony.cadence.identify.g8": "play/chords-in-key",
  "harmony.compose.answer": "play/finish-tune",
  "harmony.compose.whole": "play/finish-tune",
  "harmony.compose.twelve": "play/finish-tune",
};

function pageFor(topic, objectiveId) {
  if (objectiveId in SKILL_PAGE) return SKILL_PAGE[objectiveId];
  return topic.page || TOPIC_PAGE[topic.id] || null;
}

const api = { TOPIC_PAGE, SKILL_PAGE, pageFor };

export default api;
