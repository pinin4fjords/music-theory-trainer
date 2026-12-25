/* melody-editor.js - writing a melody from its opening, with a plan made first.
 *
 * The notes are written in a staff-editor.js, which this wraps, with the plan above them: a
 * list for each thing to settle, such as the bar for the highest note. The plan is never
 * marked. melody-check.js compares the melody with it.
 *
 * It has the parts of staff-editor.js's interface that ui/quiz/build.js uses.
 *
 * Default export: the module's API object.
 *   create({ ...options for staff-editor.js, plan }) -> the staff editor, whose getModel() and
 *        snapshot() also have `plan`, { peak, middle, speed, start, second }, each "" until chosen.
 *        `plan` is { bars, first, middle, speeds }: the melody's length, that of its first phrase,
 *        whether how the first phrase ends is the learner's choice, and the speeds to choose from
 */
/** @typedef {{ bars: number, first: number, middle: boolean, speeds: string[] }} PlanOptions */

import editorParts from "./editor-parts.js";
import staffEditor from "./staff-editor.js";

const { make } = editorParts;

const LOUDNESS = ["p", "mp", "mf", "f"].map((mark) => [mark, mark]);

/** @type {{ id: string, label: (options: PlanOptions) => string, choices: (options: PlanOptions) => string[][], when?: (options: PlanOptions) => boolean }[]} */
const FIELDS = [
  { id: "middle", label: ({ first }) => `Bar ${first} comes to rest`, choices: () => [["open", "open, on another note"], ["closed", "closed, on the key note"]], when: ({ middle }) => middle },
  { id: "peak", label: () => "Highest note", choices: ({ bars }) => Array.from({ length: bars }, (_, b) => [String(b + 1), `bar ${b + 1}`]) },
  { id: "speed", label: () => "Speed", choices: ({ speeds }) => speeds.map((s) => [s, s]) },
  { id: "start", label: () => "Bar 1 starts", choices: () => LOUDNESS },
  { id: "second", label: ({ first }) => `Bar ${first + 1} starts`, choices: () => LOUDNESS },
];

// The saved plan's choices that this question still offers.
const readPlan = (fields, options, saved) => Object.fromEntries(FIELDS.map(({ id }) => {
  const field = fields.find((f) => f.id === id);
  const value = saved && saved[id];
  return [id, field && field.choices(options).some(([v]) => v === value) ? value : ""];
}));

function create({ plan: options, ...rest }) {
  const { onChange, restore } = rest;
  const fields = FIELDS.filter(({ when }) => !when || when(options));
  const staff = staffEditor.create(rest);
  let plan = readPlan(fields, options, staff.restored && restore.plan);

  staff.el.classList.add("melody-editor");
  const box = document.createElement("fieldset");
  box.className = "melody-plan";
  make("legend", "", box).textContent = "Plan it first";
  const selects = fields.map(({ id, label, choices }) => {
    const wrap = make("label", "pg-field", box);
    make("span", "", wrap).textContent = label(options);
    const select = /** @type {HTMLSelectElement} */ (make("select", "", wrap));
    [["", "Choose"], ...choices(options)].forEach(([value, text]) => select.add(new Option(text, value)));
    select.value = plan[id];
    select.addEventListener("change", () => {
      plan[id] = select.value;
      if (onChange) onChange(staff.getNotes());
    });
    return select;
  });
  staff.el.insertBefore(box, staff.el.querySelector(".staff-editor-stage"));

  const withPlan = (model) => ({ ...model, plan: { ...plan } });
  return {
    ...staff,
    getModel: () => withPlan(staff.getModel()),
    snapshot: () => withPlan(staff.snapshot()),
    reset() {
      plan = readPlan(fields, options, null);
      selects.forEach((select) => { select.value = ""; });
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
