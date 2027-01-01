// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/** ui/views/placement.js - the level check.
 *
 * Optional, and can be retaken at any time. The question order,
 * stopping rule and suggestion all come from core/placement.js; this view only
 * renders each step, records the outcome and shows the evidence at the end.
 * The learner can accept the suggestion or pick any grade.
 *
 * Routed as `#placement`; on finish it sets the grade and returns home.
 *
 * Default export: the module's API object.
 */
import examCoverage from "../../content/exam-coverage.js";
import placement from "../../core/placement.js";
import practiceItems from "../../core/practice-items.js";
import answerClock from "../quiz/answer-clock.js";
import answerModes from "../quiz/answer-modes.js";
import question from "../quiz/question.js";
import rings from "../quiz/rings.js";
import gradeIntro from "../grade-intro.js";

const STATUS_UI = {
  secure: { text: "Secure", cls: "ok", mark: "✓" },
  uncertain: { text: "Unclear", cls: "part", mark: "~" },
  failed: { text: "Not yet", cls: "bad", mark: "✗" },
};
const STRAND_UI = {
  correct: { mark: "✓", said: "correct" },
  mixed: { mark: "~", said: "mixed" },
  missed: { mark: "✗", said: "missed" },
};
const REVEAL = {
  correct: { tone: "good", lead: () => `<span class="ok">✓ Correct</span>` },
  skipped: { tone: "", lead: (ans) => `<span class="muted">Not learnt yet, that's fine.</span> The answer is <b>${ans}</b>.` },
  wrong: { tone: "bad", lead: (ans) => `<span class="no">✗ Not quite</span>. The answer is <b>${ans}</b>.` },
};

function render(main, ctx) {
  const C = ctx.C;
  const store = ctx.store;
  const session = ctx.session;
  const rng = ctx.rng.create(ctx.seed != null ? ctx.seed : undefined);
  const bands = placement.plan(ctx.content, ctx.placementAnchors);
  const answers = [];
  const seen = new Set();
  let activeKeyHandler = null; // detaches the number-key listener
  let teardownBuild = null;
  let clock = null;

  // Help from a piano would set the wrong grade.
  const bringPianoBack = ctx.piano.putAway();
  advance();
  return () => {
    detach();
    bringPianoBack();
  };

  function detach() {
    if (activeKeyHandler) { activeKeyHandler(); activeKeyHandler = null; }
    if (teardownBuild) { teardownBuild(); teardownBuild = null; }
    if (clock) { clock.stop(); clock = null; }
  }

  function generate(anchor) {
    const picks = session.assemble([anchor.unit], 1, rng, seen);
    const q = picks.length ? picks[0].q : null;
    if (!q || q.micTask) return null;
    return q;
  }

  function advance() {
    for (;;) {
      const step = placement.next(bands, answers);
      if (!step) return showSuggestion();
      const q = generate(step.anchor);
      if (q) return renderQuestion(step, q);
      answers.push(placement.answerFor(step, "unavailable"));
    }
  }

  // The check stops once it has found a level, so how many questions are
  // left changes with each answer: say so rather than give a fixed total.
  function toGo(remaining) {
    if (remaining <= 1) return "may be the last";
    return `about ${remaining - 1} more to go, depending on your answers`;
  }

  function renderQuestion(step, q) {
    detach();
    C.clear(main);
    const anchor = step.anchor;
    clock = answerClock.start(ctx);
    const asked = placement.askedCount(answers);
    const remaining = placement.remainingEstimate(bands, answers);
    let answered = false;

    const view = C.el(`<div class="view placement-view"></div>`);
    view.appendChild(C.el(`
        <div class="hero">
          <h1 tabindex="-1">Level check</h1>
          <p>A quick sense of where to start. Answer what you can, and say so when you haven't met something yet.</p>
        </div>`));
    view.appendChild(C.el(
      `<p class="muted placement-progress">Question ${asked + 1}, ${toGo(remaining)}</p>`));
    view.appendChild(C.el(`<div class="topic-label">Grade ${anchor.grade} · ${anchor.unit.title}</div>`));

    const prompt = view.appendChild(question.promptEl(C, q));

    const pick = (choice, btn) => answer(choice === q.answer ? "correct" : "wrong", btn);
    let choiceButtons = [];
    if (q.buildTask) {
      teardownBuild = answerModes.byId("build").render(view, q, C, ctx, (correct) => answer(correct ? "correct" : "wrong", null), null, { piano: false });
    } else {
      choiceButtons = answerModes.choiceButtons(view, C, q.choices, pick);
    }

    const skipBtn = C.button("I haven't learnt this yet", () => answer("skipped", null), { className: "ghost" });
    skipBtn.classList.add("placement-skip");
    view.appendChild(skipBtn);

    main.appendChild(view);
    C.focus(view.querySelector("h1"), { preventScroll: true });
    C.scrollToTop();

    if (choiceButtons.length) activeKeyHandler = answerModes.numberKeys(choiceButtons, (b) => pick(b._choice, b));

    function answer(outcome, pickedBtn) {
      if (answered) return;
      answered = true;
      const responseMs = clock.elapsed();
      detach();
      const extra = { objectiveId: q.meta.objectiveId, items: practiceItems.of(q), responseMs, now: ctx.now() };
      if (!q.buildTask) extra.choices = q.choices.length;
      answers.push(placement.answerFor(step, outcome, extra));

      choiceButtons.forEach((c) => {
        c.disabled = true;
        if (c._choice === q.answer) c.classList.add("correct");
        else if (c === pickedBtn) c.classList.add("wrong");
      });
      skipBtn.disabled = true;
      view.querySelectorAll(".build-actions button").forEach((b) => { b.disabled = true; });

      const answerText = q.buildTask ? q.buildTask.answerText : q.answer;
      const reveal = REVEAL[outcome];
      const why = q.explanation ? `<div class="why-line">${q.explanation}</div>` : "";
      const revealEl = view.appendChild(C.el(`<div class="reveal ${reveal.tone}">${reveal.lead(answerModes.choiceHtml(answerText))}${why}</div>`));
      // Not a live region, which would read out every note of the stave repeated in it.
      C.announce(answerModes.stripTags(`${reveal.lead(answerText)} ${q.explanation || ""}`));
      const ringed = rings.copy(C, prompt, q.rings);
      if (ringed) revealEl.insertBefore(ringed, revealEl.querySelector(".why-line"));

      const next = C.button("Next", advance);
      next.style.marginTop = "16px";
      view.appendChild(next);
      C.focus(next);
    }
  }

  function recordEvidence(res) {
    placement.recordable(answers, res).forEach((a) => {
      const record = { correct: a.outcome === "correct", items: a.items, responseMs: a.responseMs, now: a.now, levelCheck: true };
      if (typeof a.choices === "number") record.choices = a.choices;
      store.recordAnswer(a.objectiveId, record);
    });
  }

  function bandRow(b) {
    const parts = [];
    if (b.correct) parts.push(`${b.correct} correct`);
    if (b.wrong) parts.push(`${b.wrong} wrong`);
    if (b.skipped) parts.push(`${b.skipped} not learnt yet`);
    const strands = Object.keys(b.strands).map((s) => {
      const st = b.strands[s];
      const ui = STRAND_UI[!st.missed ? "correct" : st.correct ? "mixed" : "missed"];
      return `<span class="placement-strand"><span aria-hidden="true">${ui.mark}</span> ${placement.strandLabel(s)}`
        + `<span class="sr-only">: ${ui.said}</span></span>`;
    }).join("");
    const ui = STATUS_UI[b.status];
    return C.el(`<div class="breakdown-row ${ui.cls}">`
      + `<span class="breakdown-mark" aria-hidden="true">${ui.mark}</span>`
      + `<span class="breakdown-title">Grade ${b.grade}: ${ui.text}`
      + `<span class="placement-strands">${strands}</span></span>`
      + `<span class="breakdown-score">${parts.join(", ")}</span></div>`);
  }

  function showSuggestion() {
    detach();
    bringPianoBack();
    C.clear(main);
    const res = placement.result(bands, answers);
    recordEvidence(res);
    const suggested = res.grade;

    const view = C.el(`<div class="view placement-result"></div>`);
    const intro = C.el(`
        <div class="card center onboard-card">
          <h1 tabindex="-1" style="margin-top:0">We suggest practising theory at Grade ${suggested}</h1>
          <p class="placement-summary"></p>
          <p class="muted">In this check, two correct answers can make a grade secure. Your choice sets your theory grade, and you can change it any time in the header. ${store.settings().auralGrade == null ? "Aural practice starts at the same grade, but has its own setting." : "Your aural grade stays as it is."}</p>
        </div>`);
    intro.querySelector(".placement-summary").textContent = placement.summary(res);
    view.appendChild(intro);

    if (res.bands.length) {
      const recap = C.el(`<div class="card"><h2 style="margin-top:0">The evidence</h2></div>`);
      const list = C.el(`<div class="breakdown"></div>`);
      res.bands.forEach((b) => list.appendChild(bandRow(b)));
      recap.appendChild(list);
      view.appendChild(recap);
    }

    if (res.bands.some((b) => examCoverage.of(b.grade))) {
      view.appendChild(C.el(`<p class="muted">From Grade 6 this checks only chords and terms. The exam also asks for written harmony, composition and questions on a score.</p>`));
    }

    const accept = C.el(`<div class="card center start-card"></div>`);
    const secure = res.bands.some((b) => b.grade === suggested && b.status === "secure");
    const teachFirst = !secure && gradeIntro.progressOf(ctx, suggested).next;
    if (teachFirst) {
      accept.appendChild(C.el(`<p style="margin:0">Start with the Grade ${suggested} intro. It teaches in small steps, and nothing is scored.</p>`));
      accept.appendChild(C.button(`Teach me Grade ${suggested}`, () => {
        store.chooseGrade(suggested);
        ctx.router.navigate("teach", gradeIntro.route(suggested));
      }));
    }
    accept.appendChild(C.button(`Start at Grade ${suggested}`, () => choose(suggested), { className: teachFirst ? "ghost" : "" }));
    accept.appendChild(C.el(`<p class="muted" style="margin:14px 0 6px">Or choose a different grade:</p>`));
    accept.appendChild(C.gradePicker(ctx.content.grades, { label: "Choose a different grade", selected: suggested, onPick: choose }));
    view.appendChild(accept);

    main.appendChild(view);
    C.focus(view.querySelector("h1"));
  }

  function choose(grade) {
    store.chooseGrade(grade);
    ctx.router.navigate("home", undefined, { force: true });
  }
}

const api = { render };

export default api;
