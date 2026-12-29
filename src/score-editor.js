// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* score-editor.js - writing one or more lines of a score, with the given parts printed around
 * them, bar by bar.
 *
 * Each line is a staff-editor.js. One is open at a time, chosen by its tab, and shows the others
 * as they stand. It has the parts of staff-editor.js's interface that ui/quiz/build.js uses.
 *
 * Default export: the module's API object.
 *   create({ lines, given?, brace?, label?, onChange?, restore? }) -> the editor. `lines` are
 *        options for staff-editor.js, each with a `name`, from the top, and `given` the
 *        StaffSpecs, with bar lines, printed over (`above`) and under (`below`) them all. getModel() and
 *        snapshot() are { lines }, a staff-editor.js snapshot for each
 */
import M from "./music.js";
import N from "./notation.js";
import editorParts from "./editor-parts.js";
import staffEditor from "./staff-editor.js";

const { make, button } = editorParts;
const COLUMNS = 12; // to a line of music, where an answer is printed

/** @param {any} options */
function create({ lines, given = {}, brace = false, label = "", onChange, restore = undefined }) {
  const { above = [], below = [] } = given;
  const el = document.createElement("div");
  el.className = "score-editor";
  const tabs = lines.length > 1 ? make("div", "score-editor-parts", el) : null;
  if (tabs) {
    tabs.setAttribute("role", "group");
    tabs.setAttribute("aria-label", "Part to write");
  }
  const saved = restore && Array.isArray(restore.lines) && restore.lines.length === lines.length ? restore.lines : [];
  let open = 0;

  /** @type {any[]} */
  let editors = [];
  editors = lines.map((line, l) => staffEditor.create({
    ...line,
    label: lines.length > 1 ? `${label}: ${line.name}` : label,
    restore: saved[l],
    onChange: () => { if (onChange) onChange(getNotes()); },
    around: () => ({ above: [...above, ...specs(0, l)], below: [...specs(l + 1), ...below], brace }),
  }));
  editors.forEach((editor) => { editor.el.classList.add("melody-editor"); el.appendChild(editor.el); });
  const buttons = tabs ? lines.map(({ name }, l) => button(tabs, M.capitalise(name), `Write the ${name}`, () => { show(l); editors[l].focusFirst(); })) : [];

  // The staves of some of the lines. An editor drawn as it is made has no others to show yet.
  function specs(from, to = lines.length) { return editors.slice(from, to).map((e) => e.getStaffSpec()); }

  function show(l) {
    open = l;
    editors.forEach((editor, i) => { editor.el.hidden = i !== l; });
    buttons.forEach((b, i) => b.setAttribute("aria-pressed", String(i === l)));
    editors[l].refresh();
  }

  const getNotes = () => editors.flatMap((editor) => editor.getNotes());
  const snapshot = () => ({ timeSignature: lines[0].timeSignature, lines: editors.map((editor) => editor.snapshot()) });

  const isRestored = saved.length > 0 && editors.every((editor) => editor.restored);
  if (saved.length && !isRestored) editors.forEach((editor) => editor.reset());
  show(0);

  return {
    el,
    getNotes,
    getModel: snapshot,
    snapshot,
    restored: isRestored,
    getStaffSpec: () => ({ systems: N.wrap({ brace, staves: [...above, ...specs(0), ...below] }, COLUMNS).map(({ spec }) => spec) }),
    play: (midis) => editors[open].play(midis),
    takesChord: false,
    setMarks(marks, message) {
      const wrong = marks ? marks.lines.findIndex((m) => Object.keys({ ...m.columns, ...m.boundaries, ...m.wholes }).length) : -1;
      editors.forEach((editor, l) => editor.setMarks(marks && marks.lines[l], l === Math.max(wrong, 0) ? message : undefined));
      if (wrong >= 0) show(wrong);
    },
    focusFirst: () => editors[open].focusFirst(),
    reset() {
      editors.forEach((editor) => editor.reset());
      show(0);
      editors[0].focusFirst();
    },
    destroy() {
      editors.forEach((editor) => editor.destroy());
    },
  };
}

const api = { create };

export default api;
