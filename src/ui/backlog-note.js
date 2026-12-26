/* ui/backlog-note.js - the line on Home that suggests longer or extra sessions.
 *
 * Shown while more has been due for weeks than the learner's sessions can hold
 * (core/backlog.js). Choosing a length or putting the note away keeps it away.
 *
 * Default export: the module's API object.
 */
import backlog from "../core/backlog.js";
import storage from "../core/storage.js";

/** @returns {HTMLElement|null} */
function note(ctx) {
  const { C, store } = ctx;
  const { sessionLength: length, backlogNoteHidden } = store.settings();
  if (backlogNoteHidden || !backlog.isLasting({ content: ctx.content, srsMap: store.srsMap(), gradeFor: store.gradeFor, length, now: ctx.now() })) return null;

  const longer = storage.SESSION_LENGTHS.filter((n) => n > length);
  const el = C.el(`<div class="backlog-note">
      <p>More is due for review than sessions of ${length} can cover. ${longer.length ? "Longer ones" : "A second session on some days"} would help you keep up.</p>
      <div class="button-row"></div></div>`);
  const row = el.querySelector(".button-row");
  const choice = (label, onPick) => {
    const button = row.appendChild(C.el(`<button type="button" class="linkish">${label}</button>`));
    button.addEventListener("click", onPick);
  };
  const settle = (message) => {
    store.setSetting("backlogNoteHidden", true);
    ctx.router.refresh();
    C.announce(message);
  };
  longer.forEach((n) => choice(`Make it ${n} questions`, () => {
    store.setSetting("sessionLength", n);
    settle(`Sessions are now ${n} questions.`);
  }));
  choice(longer.length ? `Keep ${length}` : "OK", () => settle("Note hidden."));
  return el;
}

const api = { note };

export default api;
