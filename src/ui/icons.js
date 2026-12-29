// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* ui/icons.js - the small marks for how well a skill is known, and for a streak.
 *
 * Default export: the module's API object.
 */

// How well a skill is known, and the marks that go with it. The tick is cut
// out of its disc, so the page shows through it in either theme.
const RING = `<path fill-rule="evenodd" d="M8 1a7 7 0 1 0 0 14A7 7 0 0 0 8 1Zm0 1.6a5.4 5.4 0 1 1 0 10.8A5.4 5.4 0 0 1 8 2.6Z"/>`;
const STATE_ICONS = {
  secure: `<path fill-rule="evenodd" d="M8 1a7 7 0 1 0 0 14A7 7 0 0 0 8 1ZM6.9 11.4 3.7 8.2l1.2-1.2 2 2 4.2-4.2 1.2 1.2-5.4 5.4Z"/>`,
  learning: `<path fill-rule="evenodd" d="M8 1a7 7 0 1 0 0 14A7 7 0 0 0 8 1Zm0 1.6v10.8A5.4 5.4 0 0 0 8 2.6Z"/>`,
  unseen: RING,
  review: `${RING}<path d="M7.2 4.4h1.6v3.3l2.3 1.4-.8 1.3-3.1-1.9V4.4Z"/>`,
  help: `${RING}<path d="M5.6 6.4C5.7 5 6.7 4.2 8.05 4.2c1.4 0 2.4.8 2.4 2 0 .9-.5 1.4-1.1 1.8-.5.4-.6.6-.6 1.1H7.3c0-1 .3-1.5 1-2 .5-.4.7-.6.7-.9 0-.4-.3-.7-.9-.7-.6 0-.9.3-1 .9H5.6ZM7.2 10h1.6v1.6H7.2V10Z"/>`,
};

/** The small mark for a state: secure, learning, unseen, review or help. */
function stateIconHtml(state) {
  return `<svg class="state-icon state-${state}" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">${STATE_ICONS[state]}</svg>`;
}

/** The sign beside a count of days practised in a row: the logo's note, from index.html. */
function streakIconHtml() {
  return `<svg class="streak-note" viewBox="158 144 180 238" fill="currentColor" aria-hidden="true"><use href="#quaver"/></svg>`;
}

const api = { stateIconHtml, streakIconHtml };

export default api;
