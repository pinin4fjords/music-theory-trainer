// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* ui/views/exam-sitting.js - pieces shared by the two exam sittings, the mock
 * paper (mock.js) and the aural tests (aural-test.js).
 *
 * Default export: the module's API object.
 *   stage(C, main) -> { show, stop, onStop }: the page a sitting's views take
 *        turns on. show(view) puts one up and focuses its heading; onStop(fn)
 *        sets what stop(), and so the next show(), tears down first
 *   optionRow(row, options, onPick, className) -> { buttons, press }: fills
 *        `row` with a button for each { value, label, name }, `name` being its
 *        accessible name where the label is not enough. press(value) marks one
 *   heldChoices(C, box, choices, current, onPick, opts) -> { buttons, select }:
 *        choice buttons that hold the pick `current` without marking it. A press
 *        or select(button) reports the choice to onPick; select(null) clears it
 *   bandsHtml(bands, name): the result bands, with the one called `name` in bold
 *   pastResults(C, title, records, describe): a card listing finished sittings.
 *        describe(record, i) gives each { mark, what, score, actions }, `mark`
 *        being optional
 */
import modes from "../quiz/answer-modes.js";

function stage(C, main) {
  let teardown = null;
  const stop = () => { if (teardown) { teardown(); teardown = null; } };
  function show(view) {
    stop();
    C.clear(main);
    main.appendChild(view);
    const h = view.querySelector("h1");
    if (h) C.focus(h);
  }
  return { show, stop, onStop: (fn) => { teardown = fn; } };
}

function optionRow(row, options, onPick, className) {
  const buttons = options.map(({ value, label, name }) => {
    const b = document.createElement("button");
    b.type = "button";
    if (className) b.className = className;
    b.dataset.value = String(value);
    b.textContent = label;
    if (name) b.setAttribute("aria-label", name);
    b.addEventListener("click", () => onPick(value));
    row.appendChild(b);
    return b;
  });
  const press = (current) => buttons.forEach((b, i) => {
    const on = options[i].value === current;
    b.classList.toggle("on", on);
    b.setAttribute("aria-pressed", String(on));
  });
  return { buttons, press };
}

function heldChoices(C, box, choices, current, onPick, opts) {
  const buttons = modes.choiceButtons(box, C, choices, (choice, b) => select(b), opts);
  const mark = (picked) => buttons.forEach((b) => {
    b.classList.toggle("selected", b === picked);
    b.setAttribute("aria-pressed", String(b === picked));
  });
  function select(b) {
    mark(b);
    onPick(b ? b._choice : null);
  }
  buttons.forEach((b) => b.classList.add("mock-choice"));
  mark(buttons.find((b) => b._choice === current) || null);
  return { buttons, select };
}

function bandsHtml(bands, name) {
  return `<p class="mock-bands">${bands.map((b) => {
    const text = `${b.name} ${b.min}-${b.max}`;
    return b.name === name ? `<b>${text}</b>` : text;
  }).join(" · ")}</p>`;
}

function pastResults(C, title, records, describe) {
  const card = C.el(`<div class="card"><h2 class="card-title">${title}</h2><div class="breakdown"></div></div>`);
  records.forEach((rec, i) => {
    const { mark, what, score, actions } = describe(rec, i);
    const when = rec.finishedAt ? " · " + C.escapeHtml(new Date(rec.finishedAt).toLocaleDateString()) : "";
    const row = C.el(`<div class="breakdown-row mock-past">`
      + (mark ? `<span class="breakdown-mark" aria-hidden="true">${mark}</span>` : "")
      + `<span class="breakdown-title">${what}${when}</span>`
      + `<span class="breakdown-score">${score}</span><span class="mock-past-actions"></span></div>`);
    row.querySelector(".mock-past-actions").append(...actions);
    card.querySelector(".breakdown").appendChild(row);
  });
  return card;
}

const api = { stage, optionRow, heldChoices, bandsHtml, pastResults };

export default api;
