// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
// @vitest-environment jsdom
import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import SC from "../src/staff-check.js";
import partEditor from "../src/part-editor.js";
import chordEditor from "../src/chord-editor.js";
import melodyEditor from "../src/melody-editor.js";
import scoreEditor from "../src/score-editor.js";
import { families } from "./question-families.js";

const { rng, content, music: M, notation: N, staffEditor: SE } = globalThis.MTT;
const DRAWS = 80;
const MAX_TASKS = 40;
const MIN_FORM = 12;
const MAX_PRESSES = 3;
const MAX_SHARE = 0.6;
// An objective may ask in several ways, each with a habit of its own. The words of a
// question outside its bold parts, up to any stave, tell them apart.
const formOf = (q) => q.prompt.replace(/<(?:div|figure|svg)[\s\S]*$/, "").replace(/<b>.*?<\/b>/g, "").replace(/sharp|flat|natural|[A-G](?=[ ,.♯♭♮])|[♯♭♮]|\([^)]*\)/g, "");
const BUILDS = families(content.grades).flatMap(({ id, topic }) => {
  const r = rng.create("press-" + id);
  const draw = () => topic.questions.forObjective(id, r);
  if (!draw().buildTask) return [];
  const forms = {};
  Array.from({ length: DRAWS }, draw).filter((q) => q.buildTask).forEach((q) => (forms[formOf(q)] ??= []).push(q.buildTask));
  return [{ id, forms: Object.values(forms).filter((tasks) => tasks.length >= MIN_FORM).map((tasks) => tasks.slice(0, MAX_TASKS)) }];
});

// A silent bar takes a semibreve rest in every metre, so the one answer is the rule being learnt.
const ALWAYS_THE_ANSWER = { "rhythm.whole-bar-rest.construct.g1": /Make it a semibreve/ };

const solved = (task, ed) => (task.check ? SC.check(task.check, ed.getModel()).correct : SC.grade(ed.getNotes(), task.target, task));
const editorOf = (task) => (task.score ? scoreEditor.create(task.score) : task.parts ? partEditor.create(task.parts) : task.harmony ? chordEditor.create(task.harmony) : task.check && task.check.check === "melody" ? melodyEditor.create(task) : SE.create(task));
const buttonsOf = (ed) => [...ed.el.querySelectorAll(".staff-editor-btn")];

const byLabel = (ed, label) => buttonsOf(ed).find((b) => b.getAttribute("aria-label") === label);

// Every way to answer without reading the question: one control pressed a few times,
// a note moved by one step and given one accidental, or the piano made to spell the
// note it starts on.
function habits(task) {
  const labels = buttonsOf(editorOf(task)).map((b) => b.getAttribute("aria-label"));
  const pressing = (first, name, tried = /./) => labels.flatMap((label, i) => {
    if (!tried.test(label)) return [];
    const ed = editorOf(task);
    if (first !== null) buttonsOf(ed)[first].click();
    return Array.from({ length: MAX_PRESSES }, (_, n) => {
      // A chord with fewer figures to choose from has fewer buttons.
      if (buttonsOf(ed)[i]) buttonsOf(ed)[i].click();
      return solved(task, ed) ? [`${name}${label} x${n + 1}`] : [];
    }).flat();
  });
  const found = pressing(null, "");
  if (task.score) return found;
  if (task.harmony && task.check.figures) {
    // The first choice everywhere, the second, and so on, or no figures wherever that is offered.
    const most = Math.max(...task.check.figures.map((list) => list.length));
    for (let nth = 0; nth < most; nth += 1) {
      const ed = editorOf(task);
      task.check.figures.forEach((list) => {
        ed.el.querySelectorAll(".figure-choices button")[Math.min(nth, list.length - 1)].click();
        byLabel(ed, "Next chord").click();
      });
      if (solved(task, ed)) found.push(`choice ${nth + 1} every time`);
    }
    return found;
  }
  if (task.harmony) {
    // The same chord, or the same few in turn, in every place still to fill.
    const names = task.check.menu.map((c) => c.name);
    const [tonic, fourth, fifth] = [1, 4, 5].map((degree) => task.check.menu.find((c) => c.degree === degree).name);
    for (const turn of [...names.map((name) => [name]), [tonic, fifth], [fifth, tonic], [tonic, fourth, fifth], [fourth, fifth, tonic]]) {
      const ed = editorOf(task);
      task.harmony.picks.filter((pick) => !pick).forEach((_, i) => {
        buttonsOf(ed).find((b) => b.textContent === turn[i % turn.length]).click();
        byLabel(ed, "Next chord").click();
      });
      if (solved(task, ed)) found.push(`${turn.join(", ")} in turn`);
    }
    return found;
  }
  if ((task.editableCols || task.columns || task.parts.chords.slice(task.parts.given)).length === 1) {
    labels.forEach((label, i) => { if (/^Move (up|down) a line or space$/.test(label)) found.push(...pressing(i, `${label}, then `, /^(Sharpen|Natural|Flatten)$/)); });
  }
  const at = task.editableCols ? task.editableCols[0] : 0;
  if (task.piano !== false && task.columns && task.columns[at]) {
    const ed = editorOf(task);
    const midi = M.spelledToMidi(task.columns[at][0]);
    ed.play([midi + 2]);
    ed.play([midi]);
    if (solved(task, ed)) found.push("the same piano key again");
  }
  if (task.parts) {
    // The first note Up writes in each part, or the bass note again in all of them.
    const each = (write) => {
      const ed = editorOf(task);
      task.parts.chords.slice(task.parts.given).forEach(() => {
        buttonsOf(ed).filter((b) => /^Write the /.test(b.getAttribute("aria-label"))).forEach((b) => { b.click(); write(ed); });
        byLabel(ed, "Next chord").click();
      });
      return solved(task, ed);
    };
    if (each((ed) => byLabel(ed, "Move up a line or space").click())) found.push("Up once in every part");
    const [bass] = task.parts.chords.at(-1);
    if (each((ed) => ed.play([M.spelledToMidi(bass)]))) found.push("the bass note in every part");
  }
  return found;
}

// The habits that answer more than their share of one form of a question.
function always(id, tasks) {
  const counts = {};
  tasks.flatMap(habits).forEach((habit) => { counts[habit] = (counts[habit] || 0) + 1; });
  return Object.entries(counts)
    .filter(([habit, n]) => n > tasks.length * MAX_SHARE && !(ALWAYS_THE_ANSWER[id] && ALWAYS_THE_ANSWER[id].test(habit)))
    .map(([habit, n]) => `${habit}: ${n} of ${tasks.length}`);
}

describe("answers built on the staff", () => {
  // The answers are read from the model, and drawing each press is slow.
  beforeAll(() => {
    vi.spyOn(N, "isReady").mockReturnValue(false);
    // A promise left pending would keep every editor that waits on it in memory.
    const never = { then: () => never, catch: () => never };
    vi.spyOn(N, "load").mockReturnValue(never);
  });
  afterAll(() => vi.restoreAllMocks());

  it.each(BUILDS)("$id is not answered by the same presses every time", ({ id, forms }) => {
    expect(forms.length).toBeGreaterThan(0);
    forms.forEach((tasks) => expect(always(id, tasks)).toEqual([]));
  });
});
