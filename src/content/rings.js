// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* content/rings.js - what to ring on a question's printed music once it has been answered.
 *
 * A question, or a part of an extract set, may carry `rings`: a list of
 * { says, at, isNear? }. `says` names what is ringed, and `at` lists the groups of notes to ring,
 * each a list of places. `isNear` marks what could be mistaken for the answer, which is
 * ringed differently. ui/quiz/rings.js draws them.
 *
 * A ring has to show what the question did not: where the answer was to be found, or what
 * settles it. Ring a near miss only if it is a mistake a learner makes by looking, such as a
 * minor 3rd counted as a major 3rd, which is as wide on the stave.
 *
 * A place is [staff, stave, voice, column, head]: the staff counted through the
 * question's prompt, then where the note is in that StaffSpec (notation.js). Without a
 * head it is the whole column. Generators may use places of their own until they know
 * how the music is printed, and turn them into these with `placed`.
 *
 * Default export: the module's API object.
 *   found(says, groups), near(says, groups) -> one entry
 *   ringed(...entries) -> { rings } to spread into a question, without empty groups or entries
 *        that are false or have nothing to ring, or {} if nothing has been found
 *   each(places) -> a group for each place
 *   on(column, { staff, stave, voice, head }) -> a place, on the first voice of the first stave by default
 *   columns(from, to, where) -> the places of a run of columns
 *   placed(rings, placeOf) -> the rings with each place put through placeOf
 */
const found = (says, at) => ({ says, at });
const near = (says, at) => ({ says, at, isNear: true });

function ringed(...entries) {
  const rings = entries.filter(Boolean).map((r) => ({ ...r, at: r.at.filter((group) => group.length) })).filter(({ at }) => at.length);
  return rings.some((r) => !r.isNear) ? { rings } : {};
}

const each = (places) => places.map((place) => [place]);
const on = (column, { staff = 0, stave = 0, voice = 0, head = undefined } = {}) => [staff, stave, voice, column, ...(head === undefined ? [] : [head])];
const columns = (from, to, where = {}) => Array.from({ length: to - from + 1 }, (_, i) => on(from + i, where));

const placed = (rings, placeOf) => rings.map((r) => ({ ...r, at: r.at.map((group) => group.map(placeOf)) }));

const api = { found, near, ringed, each, on, columns, placed };

export default api;
