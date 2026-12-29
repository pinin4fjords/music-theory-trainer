// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* ui/backlog-note.js - the line on Home that suggests longer or extra sessions.
 *
 * Shown while more has been due for weeks than the learner's sessions can hold
 * (core/backlog.js). Declining keeps it away for good. Choosing a length gives
 * that length a fair try first.
 *
 * Default export: the module's API object.
 */
import analytics from "../core/analytics.js";
import backlog from "../core/backlog.js";
import storage from "../core/storage.js";
import topics from "../core/topics.js";

/** The names of the curricula with a lasting backlog. */
function behind({ content, session, store, now }) {
  const { paceSince, settings } = store.get();
  return topics.CURRICULA
    .filter(({ id }) => backlog.isLasting(store.srsMap(), analytics.uniqueObjectives(session.gradeTopics(content, store.gradeFor(id), id)),
      { length: settings.sessionLength, paceSince, now: now() }))
    .map(({ domain }) => domain.toLowerCase());
}

/** @returns {HTMLElement|null} */
function note(ctx) {
  const { C, store } = ctx;
  const { sessionLength: length, backlogNoteHidden } = store.settings();
  const subjects = backlogNoteHidden ? [] : behind(ctx);
  if (!subjects.length) return null;

  const longer = storage.SESSION_LENGTHS.filter((n) => n > length);
  const [first, ...others] = subjects;
  const el = C.el(`<div class="backlog-note">
      <p>More ${others.length ? "" : `${first} `}is due for review than sessions of ${length} can cover. ${longer.length ? "Longer ones" : "A second session on some days"} would help you keep up.</p>
      <div class="button-row"></div></div>`);
  const choice = (label, setting, value, message) => {
    const button = C.button(label, () => {
      store.setSetting(setting, value);
      ctx.router.refresh();
      C.announce(message);
    });
    button.className = "linkish";
    el.querySelector(".button-row").appendChild(button);
  };
  longer.forEach((n) => choice(`Make it ${n} questions`, "sessionLength", n, `Sessions are now ${n} questions.`));
  choice(longer.length ? `Keep ${length}` : "OK", "backlogNoteHidden", true, "Note hidden.");
  return el;
}

const api = { note };

export default api;
