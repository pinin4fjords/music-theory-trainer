// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* content/index.js - assembles the written and aural curricula, explainers
 * and reference into the public surface.
 *
 * Default export: the module's API object.
 */
import O from "../core/objectives.js";
import writtenCurriculum from "./curriculum.js";
import referenceContent from "./reference.js";
import auralCurriculum from "./aural/curriculum.js";
import auralExam from "./aural/exam.js";

const { grades, explainerGroups, explainers } = writtenCurriculum;
const { auralGrades } = auralCurriculum;
const { reference } = referenceContent;

[...grades, ...auralGrades].forEach((grade) => O.attach(grade.topics));

const api = {
  grades, explainerGroups, explainers, reference,
  auralGrades,
  auralExam,
};

export default api;
