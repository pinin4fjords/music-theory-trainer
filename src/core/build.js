// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* core/build.js - which build of the app this is.
 *
 * Blank in a working copy. `scripts/package-site.mjs` fills it in for the live
 * site, and publishes the same values as version.json.
 *
 * Default export: { id, date }, a short commit id and when it was made (ISO 8601).
 */
const build = { id: "", date: "" };

export default build;
