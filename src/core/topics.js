// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* core/topics.js - topic enumeration across both curricula.
 *
 * Content holds two topic trees, written theory (`content.grades`) and aural
 * (`content.auralGrades`), each a list of grade groups. Code that lists topics
 * or finds one by id goes through here rather than walking either tree, and
 * gets each topic as a shallow copy that also carries its group's `grade`.
 *
 * Every function takes the content object, so it works on any content with
 * that shape (tests pass in their own).
 *
 * Default export: the module's API object.
 */

const CURRICULA = Object.freeze([
  Object.freeze({ id: "written", grades: "grades", domain: "Theory" }),
  Object.freeze({ id: "aural", grades: "auralGrades", domain: "Aural" }),
]);

function curricula(opts) {
  const only = opts && opts.curriculum;
  return only ? CURRICULA.filter((c) => c.id === only) : CURRICULA;
}

function groupsOf(content, curriculum) {
  return (content && content[curriculum.grades]) || [];
}

/** Grade groups of each curriculum, written first. */
function gradeGroups(content, opts) {
  return curricula(opts).flatMap((c) => groupsOf(content, c));
}

function entries(content, opts) {
  return curricula(opts).flatMap((c) => groupsOf(content, c).flatMap((g) => g.topics
    .map((t) => ({ topic: { ...t, grade: g.grade }, curriculum: c.id }))));
}

/**
 * Every topic, in curriculum then syllabus order.
 * @param {{ curriculum?: "written"|"aural" }} [opts] `curriculum` keeps one tree
 */
function list(content, opts) {
  return entries(content, opts).map((e) => e.topic);
}

/** The first topic with this id and the curriculum it is in, or null. */
function locate(content, id, opts) {
  return entries(content, opts).find((e) => e.topic.id === id) || null;
}

/** The first topic with this id, or null. */
function find(content, id, opts) {
  const hit = locate(content, id, opts);
  return hit ? hit.topic : null;
}

const api = { CURRICULA, gradeGroups, list, locate, find };

export default api;
