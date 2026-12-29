// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* ui/explainers/registry.js - registry of explainer page builders.
 *
 * Each page file registers a `build(host, env)` function under its explainer id
 * (the id used in content.explainers). The explainer view looks builders up here,
 * and shows what one builds under the page's labs, if it has any.
 *
 * Default export: `{ register, get }`.
 */

const builders = {};

function register(id, build) {
  builders[id] = build;
}

function get(id) {
  return builders[id] || null;
}

const api = { register, get };

export default api;
