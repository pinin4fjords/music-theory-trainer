// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* content/study-pages.js - the explainer, lab or Playground activity that goes
 * with a topic or with one of its skills.
 *
 * A page is written "explore/<explainer id>", "lab/<lab id>" or "play/<activity
 * id>". A page belongs here only if it practises or shows what the questions
 * ask; otherwise the lesson alone is the better answer.
 *
 * Default export: the module's API object.
 *   TOPIC_PAGE, SKILL_PAGE        the tables, by topic id and by objective id
 *   pageFor(topic, objectiveId?)  the page for a skill, or for its topic, or null.
 *        A topic may carry a `page` of its own.
 *   labOf(topic)                  the id of the topic's lab, or null
 */
const TOPIC_PAGE = {
  "g1-rhythm": "explore/note-values", "g2-rhythm": "explore/note-values",
  "g1-time": "explore/note-values", "g2-time": "explore/note-values",
  "g3-compound": "lab/metric-entrainment", "g4-time": "lab/metric-entrainment", "g5-irregular": "lab/metric-entrainment",
  "g1-keys": "explore/circle-of-fifths", "g2-keys": "explore/circle-of-fifths", "g3-keys": "explore/circle-of-fifths",
  "g4-key-signatures": "explore/circle-of-fifths", "g5-key-id": "explore/circle-of-fifths",
  "g3-melodic": "explore/three-minors",
  "g4-degree-names": "play/scales-chords",
  "g2-intervals": "play/find-interval",
  "g3-quality": "explore/keyboard", "g4-intervals": "explore/keyboard", "g5-intervals": "explore/keyboard",
  "g4-chromatic": "explore/keyboard",
  "g1-triad": "explore/build-triads", "g2-triad": "explore/build-triads", "g4-triads": "explore/build-triads", "g6-triads": "explore/build-triads",
  "g2-same-pitch": "explore/four-clefs", "g4-alto-clef": "explore/four-clefs", "g5-clefs": "explore/four-clefs",
  "g6-part-writing": "lab/break-the-rules",

  "g2-aural-intervals": "explore/keyboard", "g3-aural-intervals": "explore/keyboard",
  "g4-aural-intervals": "explore/keyboard", "g5-aural-intervals": "explore/keyboard",
  "g3-aural-chords": "explore/build-triads",
  "g0-aural-sing": "play/sing-in-tune", "g1-aural-sing": "play/sing-in-tune",
  "g2-aural-sing": "play/sing-in-tune", "g3-aural-sing": "play/sing-in-tune",
  "g4-aural-sight-sing": "play/sing-in-tune", "g5-aural-sight-sing": "play/sing-in-tune",
  "g6-aural-sight-sing": "play/sing-in-tune", "g7-aural-sight-sing": "play/sing-in-tune",
  "g8-aural-sight-sing": "play/sing-in-tune",
  "g4-aural-memory": "play/call-response", "g5-aural-memory": "play/call-response",
  "g6-aural-sing-echo-two-part": "lab/auditory-streaming", "g7-aural-sing-echo-two-part": "lab/auditory-streaming",
  "g8-aural-sing-echo-three-part": "lab/auditory-streaming",
};

// Skills whose page is not their topic's. null: no page shows this one.
const SKILL_PAGE = {
  "intervals.tone-semitone": "explore/keyboard",
  "intervals.number.g1": "play/find-interval",
  "intervals.number.construct.g1": "play/find-interval",
  "keys.scale.construct.harmonic-minor.g2": "explore/three-minors",
  "harmony.tonic-triad.identify.g3": "explore/build-triads",
  "harmony.tonic-triad.construct.g3": "explore/build-triads",
  "harmony.chord.function-inversion": "explore/build-triads",
  "harmony.chord.construct-inversion": "explore/build-triads",
  "notation.transpose.interval": "play/find-interval",
  "aural-harmony.chord-quality.identify.g5": "explore/build-triads",
  "aural-rhythm.metre-six-eight.g7": "lab/metric-entrainment",
  "rhythm.tuplet.triplet": null,
  "rhythm.tuplet.construct.triplet": null,
  "rhythm.note-values.breve": null,
  "rhythm.note-values.double-dotted": null,
  "rhythm.note-values.construct.g4": null,
  "rhythm.tuplet.duplet": null,
  "rhythm.tuplet.construct.duplet": null,
  "rhythm.tuplet.irregular": null,
  "rhythm.tuplet.construct.irregular": null,
};

function pageFor(topic, objectiveId) {
  if (objectiveId in SKILL_PAGE) return SKILL_PAGE[objectiveId];
  return topic.page || TOPIC_PAGE[topic.id] || null;
}

function labOf(topic) {
  const [kind, id] = (pageFor(topic) || "").split("/");
  return kind === "lab" ? id : null;
}

const api = { TOPIC_PAGE, SKILL_PAGE, pageFor, labOf };

export default api;
