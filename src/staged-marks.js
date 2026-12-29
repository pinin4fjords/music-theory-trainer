// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* staged-marks.js - the result and wording shared by checkers that tell a few faults at a
 * time (part-check.js, harmony-check.js).
 *
 * Default export: the module's API object.
 *   verdict(correct, diagnostics, marks, message) -> a result as staff-check.js gives it
 *   sentences(list, explain, most) -> the first `most` of a list, each explained
 *   moreOf(list, most)             -> how many were left out, or ""
 */
const verdict = (correct, diagnostics, marks, message) => ({ correct, diagnostics, marks, message, hint: correct ? "" : message, hintMarks: marks });
const sentences = (list, explain, most) => list.slice(0, most).map((d) => `${explain(d)}.`).join(" ");
function moreOf(list, most) {
  const count = list.length - most;
  return count > 0 ? ` There ${count === 1 ? "is 1 more" : `are ${count} more`} to find.` : "";
}

const api = { verdict, sentences, moreOf };

export default api;
