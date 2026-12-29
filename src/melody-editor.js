// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* melody-editor.js - writing a melody from its opening, for a long one with a plan made first.
 *
 * The notes are written in a staff-editor.js, which this wraps, with the plan above them: a
 * list for each thing to settle, such as the bar for the highest note. The plan is never
 * marked. melody-check.js compares the melody with it.
 *
 * It has the parts of staff-editor.js's interface that ui/quiz/build.js uses.
 *
 * Default export: the module's API object.
 *   create({ ...options for staff-editor.js, plan? }) -> the staff editor, whose getModel() and
 *        snapshot() also have `plan`, { player, peak, middle, speed, start, second, third }, each "" until chosen.
 *        `plan` is { bars, first, middle, speeds }: the melody's length, that of its first phrase,
 *        whether how the first phrase ends is the learner's choice, the speeds, and the instruments, if there is a choice
 */
/** @typedef {{ bars: number, first: number, middle: boolean, speeds: string[], players?: string[] }} PlanOptions */

import editorParts from "./editor-parts.js";
import staffEditor from "./staff-editor.js";

const { make } = editorParts;

const LOUDNESS = ["p", "mp", "mf", "f"].map((mark) => [mark, mark]);

/** @type {{ id: string, label: (options: PlanOptions) => string, choices: (options: PlanOptions) => string[][], when?: (options: PlanOptions) => boolean }[]} */
const FIELDS = [
  { id: "player", label: () => "Write for", choices: ({ players }) => players.map((p) => [p, p]), when: ({ players }) => !!players },
  { id: "middle", label: ({ first }) => `Bar ${first} comes to rest`, choices: () => [["open", "open, on another note"], ["closed", "closed, on the key note"]], when: ({ middle }) => middle },
  { id: "peak", label: () => "Highest note", choices: ({ bars }) => Array.from({ length: bars }, (_, b) => [String(b + 1), `bar ${b + 1}`]) },
  { id: "speed", label: () => "Speed", choices: ({ speeds }) => speeds.map((s) => [s, s]) },
  { id: "start", label: () => "Bar 1 starts", choices: () => LOUDNESS },
  { id: "second", label: ({ first }) => `Bar ${first + 1} starts`, choices: () => LOUDNESS },
  { id: "third", label: ({ first }) => `Bar ${2 * first + 1} starts`, choices: () => LOUDNESS, when: ({ bars, first }) => bars > 2 * first },
];

const BLANK = Object.fromEntries(FIELDS.map(({ id }) => [id, ""]));

/** @param {any} options */
function create({ plan: options, ...rest }) {
  const { onChange, restore } = rest;
  const staff = staffEditor.create(rest);
  staff.el.classList.add("melody-editor");
  if (!options) return staff;

  const box = document.createElement("fieldset");
  box.className = "melody-plan";
  make("legend", "", box).textContent = "Plan it first";
  const saved = (staff.restored && restore.plan) || BLANK;
  const selects = FIELDS.filter(({ when }) => !when || when(options)).map(({ id, label, choices }) => {
    const wrap = make("label", "pg-field", box);
    make("span", "", wrap).textContent = label(options);
    const select = /** @type {HTMLSelectElement} */ (make("select", "", wrap));
    const offered = choices(options);
    [["", "Choose"], ...offered].forEach(([value, text]) => select.add(new Option(text, value)));
    select.value = offered.some(([value]) => value === saved[id]) ? saved[id] : "";
    select.addEventListener("change", () => { if (onChange) onChange(staff.getNotes()); });
    return { id, select };
  });
  staff.el.insertBefore(box, staff.el.querySelector(".staff-editor-stage"));

  const withPlan = (model) => ({ ...model, plan: { ...BLANK, ...Object.fromEntries(selects.map(({ id, select }) => [id, select.value])) } });
  return {
    ...staff,
    getModel: () => withPlan(staff.getModel()),
    snapshot: () => withPlan(staff.snapshot()),
    reset() {
      selects.forEach(({ select }) => { select.value = ""; });
      staff.reset();
    },
    destroy() {
      box.disabled = true;
      staff.destroy();
    },
  };
}

const api = { create };

export default api;
