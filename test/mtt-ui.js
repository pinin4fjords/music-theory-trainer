// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* The UI modules under the names tests reach them by (`globalThis.MTT.app`,
 * `globalThis.MTT.ui.views.quiz`, ...). Imported by test/setup.js only where a
 * DOM exists. Importing the app also evaluates the answer modes and explainer
 * pages, which register themselves with their owners.
 */
import components from "../src/ui/components.js";
import quiz from "../src/ui/views/quiz.js";
import reference from "../src/ui/views/reference.js";
import sections from "../src/ui/app/sections.js";
import app from "../src/ui/app.js";

export default {
  app,
  ui: { components, views: { quiz, reference }, controllers: { sections } },
};
