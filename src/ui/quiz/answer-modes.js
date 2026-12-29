// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/** ui/quiz/answer-modes.js - the registry of ways to answer a practice question.
 *
 * Each answer mode lives in its own file under src/ui/quiz/ and registers
 * itself here. The practice loop (ui/views/quiz.js) asks forQuestion(q) which
 * mode answers a question and defers to it for everything that depends on how
 * the learner answers. A mode is an object with:
 *
 *   id         unique name: "choice", "build", "sequence", "multiEcho",
 *              "pulse", "clap", "extract", "describe"
 *   rank       modes are asked in ascending rank, so a narrow mode claims a
 *              question ahead of a broader one
 *   claims(q)  true if this mode answers q
 *   arrange(C, view, prompt)
 *              optional: lays out the question once its prompt is in view, and
 *              returns { sound, answers }, the elements that take its sound
 *              buttons and its answer controls with their feedback. Without
 *              it both go in view.
 *   mount(view, q, C, ctx, reveal, lockPlayback, { onPart, onWaiting, introduce, draft, onDraft })
 *              renders the answer controls into view. They report through
 *              reveal(kind, pickedBtn, scoreDetail, quality), kind being
 *              "correct", "wrong" or "idk". lockPlayback(locked) disables the
 *              question's replay buttons. onPart(i, total), optional, is told
 *              which part of a set is showing, and onWaiting(waiting), optional,
 *              whether that part has yet to be answered. Returns { stop, choiceButtons,
 *              idkBtn }: stop tears the controls down (or is null);
 *              choiceButtons are picked by number keys and marked on reveal;
 *              idkBtn (or null) is disabled on reveal. draft and onDraft(draft),
 *              optional, carry unfinished work on after an interruption.
 *   render(view, q, C, ctx, onResult, lockPlayback, opts)
 *              every mode but "choice": the answer panel alone, reporting
 *              through the mode's own onResult signature. Returns a teardown.
 *              opts.quiet withholds every sign of correctness; opts.saved
 *              (describe mode) restores answers given earlier.
 *   retry(controls, pickedBtn)
 *              readies mount()'s controls for another try after a wrong
 *              answer, or returns false when none is worth giving. A mode
 *              without it gives one try.
 *   hint({ q, ctx, controls, pickedBtn, point })
 *              answer-free HTML to go with another try; needed with retry.
 *              point is the skill's teaching point, if it has one.
 *   slowReplay          offer "Replay slower" next to "Hear it"; a question can
 *                       ask for it with its own `slowReplay`
 *   audioOnRequest      optional: play the sound only when asked, as the
 *                       question can be answered without it
 *   numberKeys          keys 1-9 pick a choice button
 *   countsChoices       record the number of choices with the answer
 *   unscoredConfidence  confidence recorded when an answer carries no
 *                       quality, or null
 *   untimed             optional: the time an answer takes is set by its music
 *                       and equipment, so it is no sign of hesitation
 *   yourAnswer(kind, pickedBtn, scoreDetail), correctAnswer(q)
 *              plain text logged with a miss
 *              A scoreDetail's `heard` is spoken before the verdict, and its
 *              `given` lists the choice picked for each part of a set, or null.
 *   praise(scoreDetail, q)
 *              optional: what a correct answer is told, for "Correct"
 *   advice(scoreDetail)
 *              optional: what could be better in a correct answer, or ""
 *   verdict(kind, q, scoreDetail)
 *              reveal HTML for a "wrong" or "idk" answer
 *   missAnnouncement(q, scoreDetail)
 *              screen-reader text opening the feedback for an answer that was
 *              not correct
 *   revealHtml(q, kind) extra HTML at the end of the reveal
 *
 * Default export: the module's API object.
 *
 * @typedef {HTMLButtonElement & { _choice?: string }} ChoiceButton
 */

import N from "../../notation.js";

const modes = [];

function register(mode) {
  modes.push(mode);
  modes.sort(function (a, b) { return a.rank - b.rank; });
  return mode;
}

function forQuestion(q) {
  return modes.find(function (mode) { return mode.claims(q); }) || null;
}

function byId(id) {
  return modes.find(function (mode) { return mode.id === id; }) || null;
}

const stripTags = N.plainText;

const IDK_TEXT = "(said I don't know)";

// A choice or answer as HTML: one that only names note values shows their
// signs too.
const choiceHtml = (choice) => (N.isValueName(choice) ? `<span>${N.signValues(choice)}</span>` : choice);

// A stored pick as HTML. A stored copy is untrusted, so it is markup only when
// it is one of the question's own choices.
const pickHtml = (C, pick, choices = []) => (choices.includes(pick) ? choiceHtml(pick) : C.escapeHtml(stripTags(pick)));

// A numbered button per choice, appended to `view` in one group;
// onClick(choice, button) runs on a click. `namesOnly` leaves out the signs of
// note values, for a question about printed music: the learner could match the
// sign to the music without knowing its name.
function choiceButtons(view, C, choices, onClick, { namesOnly = false } = {}) {
  const wrap = C.el(`<div class="choices" role="group" aria-label="Answer choices" style="margin-top:16px"></div>`);
  const buttons = choices.map((choice, i) => {
    const btn = /** @type {ChoiceButton} */ (document.createElement("button"));
    btn.className = "choice";
    btn.type = "button";
    btn.innerHTML = `<span class="choice-key" aria-hidden="true">${i + 1}</span> ${namesOnly ? choice : choiceHtml(choice)}`;
    btn._choice = choice;
    btn.addEventListener("click", () => onClick(choice, btn));
    wrap.appendChild(btn);
    return btn;
  });
  view.appendChild(wrap);
  return buttons;
}

// Whether a control is on the page and not behind a dialog, so that a key
// press or a connected piano may act on it.
function reachable(control) {
  return control.isConnected && !control.closest("[inert]");
}

// Whether a key pressed anywhere on the page may work `control`: not while
// typing in a field, using a header menu or holding a modifier (Ctrl+1 and
// the like switch tabs).
function shortcutReaches(e, control) {
  if (e.ctrlKey || e.metaKey || e.altKey) return false;
  if (e.target instanceof Element && e.target.closest("input, textarea, select, .settings-menu")) return false;
  return reachable(control);
}

// Keys 1-9 give onKey the matching button. The listener is on the document
// because focus is rarely on the question. Returns a detach.
function numberKeys(buttons, onKey) {
  function listener(e) {
    const n = parseInt(e.key, 10);
    if (n >= 1 && n <= buttons.length && !buttons[n - 1].disabled && shortcutReaches(e, buttons[n - 1])) {
      e.preventDefault();
      onKey(buttons[n - 1]);
    }
  }
  document.addEventListener("keydown", listener);
  return () => document.removeEventListener("keydown", listener);
}

// Choice buttons (choiceButtons) and an "I don't know" button. onPick(choice,
// button) gets null for both when the learner doesn't know. `opts` are choiceButtons'.
function choiceControls(view, C, choices, onPick, opts) {
  const buttons = choiceButtons(view, C, choices, onPick, opts);
  const idkBtn = document.createElement("button");
  idkBtn.className = "idk-btn";
  idkBtn.type = "button";
  idkBtn.textContent = "I don't know - explain";
  idkBtn.addEventListener("click", () => onPick(null, null));
  view.appendChild(idkBtn);
  return { buttons, idkBtn };
}

// A notated answer is named by its number, since its button is marked.
function answerName(answer, choices) {
  const at = choices ? choices.indexOf(answer) : -1;
  return at >= 0 && N.isStaffHTML(answer) ? `choice ${at + 1}` : choiceHtml(answer);
}

// Reveal wording for a picked answer that was wrong, or for "I don't know".
function missVerdict(kind, answer, choices) {
  const named = answerName(answer, choices);
  return kind === "wrong"
    ? `<span class="no">✗ Not quite</span> - the answer is <b>${named}</b>.`
    : `<span class="idk-label">The answer is <b>${named}</b>.</span>`;
}

/** Points for the learner to judge their own work by, after `ask`, a question to answer first, if there is one. */
function selfReview({ ask = "", intro, items }) {
  const points = `<p>${intro}</p>${items.map((item) => `<label><input type="checkbox"> <span>${item}</span></label>`).join("")}`;
  return `<fieldset class="self-review"><legend>${ask ? "In your own words" : "Now judge it yourself"}</legend>`
    + `${ask ? `<p class="self-review-ask">${ask}</p><details><summary>I've answered: show me what to look for</summary>${points}</details>` : points}</fieldset>`;
}

const api = { register, forQuestion, byId, stripTags, choiceHtml, pickHtml, choiceButtons, reachable, shortcutReaches, numberKeys, choiceControls, missVerdict, selfReview, IDK_TEXT };

export default api;
