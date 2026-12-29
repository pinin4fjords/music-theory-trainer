// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* ui/grade-suggestion.js - the "move to Grade N?" prompt.
 *
 * Renders analytics.gradeSuggestion as a card the learner accepts or declines;
 * the working grade only changes on an explicit tap. Declining records the
 * from/to pair, so the session-end nudge stays quiet until the evidence points
 * somewhere new, while the Progress view can still show it on request.
 *
 * Default export: the module's API object.
 */
import gradeIntro from "./grade-intro.js";

/**
 * @param {any} ctx app context
 * @param {{ respectDismissal?: boolean, onAccept?: function }} [opts]
 * @returns {HTMLElement|null}
 */
function card(ctx, opts) {
  const o = opts || {};
  const C = ctx.C;
  const store = ctx.store;
  const settings = store.settings();
  const topics = ctx.topics.list(ctx.content, { curriculum: "written" });
  const s = ctx.analytics.gradeSuggestion(store.srsMap(), topics, settings.grade);
  if (!s) return null;
  const dismissed = settings.gradeSuggestionDismissed;
  if (o.respectDismissal && dismissed && dismissed.from === s.from && dismissed.to === s.grade) return null;

  const title = s.direction === "up" ? `Ready for Grade ${s.grade}?` : `Step back to Grade ${s.grade}?`;
  const el = C.el(`<div class="card grade-suggestion">`
    + `<h2 class="card-title"></h2><p class="muted"></p><div class="grade-suggestion-actions"></div></div>`);
  el.querySelector("h2").textContent = title;
  el.querySelector("p").textContent = s.reason + " Your theory grade sets what theory practice leads with; you can change it any time.";
  const actions = el.querySelector(".grade-suggestion-actions");

  actions.appendChild(C.button(`Switch to Grade ${s.grade}`, () => {
    store.chooseGrade(s.grade);
    store.setSetting("gradeSuggestionDismissed", null);
    if (o.onAccept) {
      C.announce(`Theory grade set to ${s.grade}.`, true);
      o.onAccept(s);
      return;
    }
    const heading = el.querySelector("h2");
    heading.textContent = `You're now practising theory at Grade ${s.grade}`;
    C.clear(actions);
    el.replaceChildren(heading, actions);
    if (s.direction === "up") gradeIntro.offer(ctx, actions, s.grade);
    C.focus(heading);
  }));
  actions.appendChild(C.button(`Stay on Grade ${s.from}`, () => {
    store.setSetting("gradeSuggestionDismissed", { from: s.from, to: s.grade });
    C.announce(`Staying on Grade ${s.from}.`);
    el.remove();
    C.focus(document.querySelector("#main h1"), { preventScroll: true });
  }, { className: "ghost" }));
  return el;
}

/** The offer for the end of a session, in the shape autoGrade.afterSession() returns. */
function afterSession(ctx) {
  const el = card(ctx, { respectDismissal: true });
  return el && { card: el, change: "offer", announce: el.querySelector("h2").textContent };
}

const api = { card, afterSession };

export default api;
