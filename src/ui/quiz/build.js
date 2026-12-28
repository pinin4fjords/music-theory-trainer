/* ui/quiz/build.js - the constructed-answer mode.
 *
 * Answers a q.buildTask question by building the notes on an interactive
 * staff, placed with the mouse, the keyboard, or a piano. The placement
 * diagnostic renders the staff panel alone.
 *
 * Registers answer mode "build" in ui/quiz/answer-modes.js; ui/quiz/question.js
 * imports this file so the registration runs.
 *
 * Default export: the registered mode. Its marked(q, staff) gives a staff answer
 * kept from a quiet sitting, as the editor's snapshot, drawn with its mistakes
 * marked, or unmarked when its question is gone and `q` is null: { el, message, fit, credit },
 * or null if it cannot be read. `credit` is writing-credit.js's account of a longer piece of writing. Call fit() once `el` is on the page, to break it into
 * lines that fit.
 */
import M from "../../music.js";
import staffEditor from "../../staff-editor.js";
import partEditor from "../../part-editor.js";
import chordEditor from "../../chord-editor.js";
import melodyEditor from "../../melody-editor.js";
import scoreEditor from "../../score-editor.js";
import staffCheck from "../../staff-check.js";
import harmonyCheck from "../../harmony-check.js";
import staffCredit from "../../staff-credit.js";
import writingCredit from "../../writing-credit.js";
import answerModes from "./answer-modes.js";
import pianoCapture from "./piano-capture.js";

const { pianoInput } = pianoCapture;
const { IDK_TEXT } = answerModes;

// Resetting after this many edits asks first.
const CONFIRM_RESET_EDITS = 12;

// Constructed-answer questions (q.buildTask): the learner builds the answer on
// an interactive staff instead of choosing from a list.
// `onResult(correct, detail, attempt)` is called when they press "Check
// answer", with the learner's staff as a notation.js spec, and
// only then are the notes marked right or wrong: marking them as they move
// would give the answer away. A task with a `check` spec is graded by
// staff-check.js, which marks where each error is; one without is graded
// note by note against `target`. `opts.quiet` (a mock paper) marks nothing
// and has no button: `onResult(credit, null, snapshot)` follows every edit, with
// the share of the answer that is right, from 0 to 1, and the editor's snapshot.
// `opts.restore` takes a snapshot up again, and `opts.onDraft(snapshot)` follows every
// edit of an answer not yet given.
// With `opts.retry` a wrong answer can be tried again: it is marked only where
// to look, with an answer-free hint as onResult's fourth argument, and the
// full marks wait for the teardown.
// A task with `parts`, options for part-editor.js, is written in four parts on two staves, and
// one with `harmony`, options for chord-editor.js, is answered by choosing chords. One
// checked as a "melody" is written in melody-editor.js. A task with many good answers has `praise`, what
// to say of one in place of "Correct", and `review`, { intro, items }, for the learner to judge it by.
// A "Reset" button puts the staff back as the question set it.
// Returns a teardown that destroys the editor.
function renderBuildTask(view, q, C, ctx, onResult, lockPlayback, opts) {
  const task = q.buildTask;
  const quiet = !!(opts && opts.quiet);
  const retry = !!(opts && opts.retry);

  let edits = 0;
  const panel = C.el(`<div class="build-panel"></div>`);
  const editor = editorFor(task).create(Object.assign({}, optionsFor(task), { restore: opts && opts.restore }, quiet ? {
    onChange: (notes) => {
      const snapshot = editor.snapshot();
      onResult(staffCredit.inParts(task) ? staffCredit.share(task, snapshot) : Number(judge(task, snapshot, notes).correct), null, snapshot);
    },
  } : { onChange: () => { edits++; if (opts && opts.onDraft) opts.onDraft(editor.snapshot()); } }));
  panel.appendChild(editor.el);
  if (opts && opts.onStart) {
    // The staff as the question set it, without what a restored answer has added.
    const start = editor.restored ? editorFor(task).create(Object.assign({}, optionsFor(task))) : editor;
    opts.onStart(start.getStaffSpec());
    if (start !== editor) start.destroy();
  }

  function grade() {
    const notes = editor.getNotes();
    return { notes, verdict: judge(task, editor.getModel(), notes) };
  }
  const mark = (graded, asHint) => markStaff(editor, task, graded, asHint);

  const lockOnAnswer = [];
  let hinted = false; // the staff shows where to look, not what is wrong
  if (!quiet) {
    const actionRow = C.el(`<div class="build-actions"></div>`);
    const checkBtn = C.button("Check answer", function () {
      const graded = grade();
      const { verdict } = graded;
      hinted = retry && !verdict.correct;
      mark(graded, hinted);
      onResult(verdict.correct, verdict.message || null, editor.getStaffSpec(), verdict.hint);
    });
    actionRow.appendChild(checkBtn);
    if (task.playAttempt) {
      actionRow.appendChild(C.playButton(task.playLabel || "Hear your bar", function () {
        try { task.playAttempt(editor.getModel()); } catch { /* audio unavailable */ }
      }));
    }
    const resetBtn = C.button("Reset", function () {
      if (edits >= CONFIRM_RESET_EDITS && !C.ask("Clear your changes and start this answer again?", true)) return;
      editor.reset();
      edits = 0;
      hinted = false;
    }, { className: "ghost" });
    actionRow.appendChild(resetBtn);
    lockOnAnswer.push(checkBtn, resetBtn);
    panel.appendChild(actionRow);
  }
  const stopPiano = quiet || task.piano === false ? function () {} : buildFromPiano(panel, editor, task, C, ctx);
  view.appendChild(panel);
  // The caller puts the question on the page, and focuses its prompt, once this returns.
  queueMicrotask(() => editor.focusFirst());

  return function () {
    stopPiano();
    if (hinted) mark(grade(), false);
    lockOnAnswer.forEach((b) => { b.disabled = true; });
    try { editor.destroy(); } catch { /* ok */ }
  };
}

// The editors that take options of their own, by the field of the task that holds them.
const EDITORS = { score: scoreEditor, parts: partEditor, harmony: chordEditor };
const fieldOf = (task) => Object.keys(EDITORS).find((field) => task[field]);
const editorFor = (task) => (fieldOf(task) ? EDITORS[fieldOf(task)] : task.check && task.check.check === "melody" ? melodyEditor : staffEditor);
const optionsFor = (task) => (fieldOf(task) ? task[fieldOf(task)] : task);

function markStaff(editor, task, { notes, verdict }, asHint) {
  if (!task.check) editor.setValidity(staffCheck.slotValidity(notes, task.target, task));
  else if (asHint) editor.setMarks(verdict.hintMarks);
  else editor.setMarks(verdict.correct ? null : verdict.marks, verdict.message);
}

const drawnAs = (editor) => editor && { el: editor.el, message: "", fit: editor.destroy };

// A snapshot drawn by itself, or null. Each line of several is on a staff of its own, chords in
// four parts have no key signature, and chords chosen for a melody are named.
function withoutQuestion(staff, label) {
  if (Array.isArray(staff.lines)) {
    const editors = staff.lines.map((line, l) => staffEditor.fromSnapshot(line, { label: `${label}, line ${l + 1}` }));
    if (!editors.length || !editors.every(Boolean)) return null;
    const el = document.createElement("div");
    el.append(...editors.map((editor) => editor.el));
    return { el, message: "", fit: () => editors.forEach((editor) => editor.destroy()) };
  }
  if (Array.isArray(staff.chords)) {
    const bass = staff.chords.map(([low]) => [low, null, null, null]);
    const editor = partEditor.create({ home: { key: "C", mode: "major" }, chords: bass, given: 0, lengths: bass.map(() => "q"), restore: staff, label, ...(staff.style && { styles: [staff.style] }) });
    if (editor.restored) return drawnAs(editor);
    editor.destroy();
    return null;
  }
  if (Array.isArray(staff.picks)) {
    const el = document.createElement("p");
    el.textContent = staff.picks.map((pick, i) => {
      const chord = pick ? harmonyCheck.labelOf(pick) : "-";
      const low = staff.bass && staff.bass[i];
      return low ? `${M.spelledName(low)} (${chord})` : chord;
    }).join("  ");
    return { el, message: "", fit() {} };
  }
  return drawnAs(staffEditor.fromSnapshot(staff, { label }));
}

function markedStaff(q, staff) {
  const label = "Your answer";
  // A saved copy may be corrupt in ways that only show once it is drawn.
  try {
    if (!q) {
      return withoutQuestion(staff, label);
    }
    const task = q.buildTask;
    const editor = editorFor(task).create(Object.assign({}, optionsFor(task), { restore: staff, label }));
    if (!editor.restored) { editor.destroy(); return null; }
    const notes = editor.getNotes();
    const verdict = judge(task, editor.getModel(), notes);
    markStaff(editor, task, { notes, verdict }, false);
    const credit = writingCredit.covers(task) ? writingCredit.assess(task, staff) : null;
    return { el: editor.el, message: (!verdict.correct && !credit && verdict.message) || "", fit: editor.destroy, credit };
  } catch { return null; }
}

// Grades a staff answer from the editor's getModel() (or snapshot()) and
// getNotes(). A task with a `check` spec gives staff-check.js's result; one
// without gives { correct, hint }.
function judge(task, model, notes) {
  if (task.check) return staffCheck.check(task.check, model);
  const validity = staffCheck.slotValidity(notes, task.target, task);
  const wrong = notes.filter((_, i) => validity[i] === "error");
  const wanted = (n) => task.target.find((t) => t.letter === n.letter);
  return {
    correct: staffCheck.grade(notes, task.target, task),
    hint: wrong.length ? (task.readBack && task.readBack(notes)) || staffCheck.whyWrong(wrong.map((n) => [n, wanted(n)])) : `There are too ${notes.length < task.target.length ? "few" : "many"} notes.`,
  };
}

// Notes struck within this window are one chord.
const CHORD_WINDOW_MS = 60;

const takesChords = ({ score }) => !!score && score.lines.some(({ tools }) => tools.includes("chord"));

// Lets a build task be answered by playing: on a connected MIDI keyboard,
// or on an on-screen keyboard behind a "Show piano" toggle. The piano gives
// only pitch; the learner still checks the spelling.
function buildFromPiano(panel, editor, task, C, ctx) {
  const range = task.pianoRange || (task.clef === "bass" ? { from: 36, to: 60 } : { from: 60, to: 84 });
  const piano = pianoInput(ctx, C, range);
  const box = C.el(`<div class="build-piano"></div>`);
  const hint = C.el(`<p class="muted build-piano-hint"></p>`);
  const respell = task.allowAccidentals === false ? "" : task.parts ? " The piano can't tell F♯ from G♭, so check each spelling." : " The piano can't tell F♯ from G♭, so check each spelling (R or ⇄ respells).";
  let unsubscribe = null;

  if (piano.onScreen) {
    hint.textContent = (editor.takesChord ? "Tap a key to add or remove that note." : "Tap a key to place the selected note.") + respell;
    hint.hidden = true;
    const toggleBtn = C.button("🎹 Show piano", function () {
      const showing = !!unsubscribe;
      if (!showing) {
        unsubscribe = piano.source().subscribe(function (e) {
          if (e.type !== "noteon") return;
          if (editor.takesChord) editor.toggle(e.midi); else editor.play([e.midi]);
        });
      } else {
        unsubscribe();
        unsubscribe = null;
      }
      piano.host.hidden = showing;
      hint.hidden = showing;
      toggleBtn.textContent = showing ? "🎹 Show piano" : "🎹 Hide piano";
      toggleBtn.setAttribute("aria-expanded", String(!showing));
    }, { className: "ghost" });
    toggleBtn.setAttribute("aria-expanded", "false");
    box.appendChild(toggleBtn);
  } else {
    hint.textContent = (editor.takesChord ? "🎹 Play the chord on your piano, all notes together, to place it." : `🎹 Play a note on your piano to place it${task.parts ? ", or the three upper parts together" : takesChords(task) ? ", or a chord all together" : ""}.`) + respell;
    const source = piano.source();
    let struck = [];
    let timer = null;
    unsubscribe = source.subscribe(function (e) {
      if (e.type !== "noteon" || !answerModes.reachable(panel)) return;
      struck.push(e.midi);
      if (timer) return;
      timer = globalThis.setTimeout(function () {
        timer = null;
        const notes = editor.takesChord ? struck.concat(source.held()) : struck;
        struck = [];
        editor.play(notes);
      }, CHORD_WINDOW_MS);
    });
    const stopSubscription = unsubscribe;
    unsubscribe = function () { if (timer) globalThis.clearTimeout(timer); stopSubscription(); };
  }
  box.appendChild(hint);
  box.appendChild(piano.host);
  panel.appendChild(box);
  return function () {
    if (unsubscribe) unsubscribe();
    unsubscribe = null;
    box.hidden = true;
  };
}

const mode = answerModes.register({
  id: "build",
  rank: 10,
  claims: function (q) { return !!q.buildTask; },
  render: renderBuildTask,
  marked: markedStaff,
  mount: function (view, q, C, ctx, reveal, _lockPlayback, extras) {
    let attempt = null;
    let hint = "";
    let asked = null;
    const stop = renderBuildTask(view, q, C, ctx, function (correct, detail, staff, hinted) {
      attempt = staff;
      hint = hinted;
      reveal(correct ? "correct" : "wrong", null, detail || null);
    }, null, { retry: true, restore: extras && extras.draft, onDraft: extras && extras.onDraft, onStart: (spec) => { if (q.buildTask.rhythm || fieldOf(q.buildTask)) asked = spec; } });
    const idkBtn = document.createElement("button");
    idkBtn.className = "idk-btn";
    idkBtn.type = "button";
    idkBtn.textContent = "I don't know - show me";
    idkBtn.addEventListener("click", () => reveal("idk", null));
    view.appendChild(idkBtn);
    return { stop, choiceButtons: [], idkBtn, keep: view.querySelector(".build-panel"), attempt: () => attempt, asked: () => (asked ? [asked] : []), hint: () => hint };
  },
  retry: function () { return true; },
  hint: function ({ controls, point }) { return `${controls.hint()} ${point || ""}`; },
  slowReplay: false,
  numberKeys: false,
  countsChoices: false,
  unscoredConfidence: null,
  yourAnswer: function (kind, pickedBtn, detail) {
    if (kind === "idk") return IDK_TEXT;
    return detail || "(built the wrong notes)";
  },
  correctAnswer: function (q) {
    return q.buildTask.answerText || "(constructed on the staff)";
  },
  // What a right answer still has to say is about its style.
  advice: function (detail) { return detail || ""; },
  verdict: function (kind, q, detail) {
    return kind === "wrong"
      ? `<span class="no">✗ Not quite.</span>` + (detail ? ` ${detail}` : "")
      : `<span class="idk-label">${q.buildTask.review ? "Here is one way to do it." : "Here's how it's built."}</span>`;
  },
  missAnnouncement: function (q, detail) { return "Not quite. " + (detail ? detail + " " : ""); },
  praise: function (_detail, q) { return q.buildTask.praise || "Correct"; },
  revealHtml: function (q, kind) { return kind === "correct" && q.buildTask.review ? answerModes.selfReview(q.buildTask.review) : ""; },
});

export { editorFor };
export default mode;
