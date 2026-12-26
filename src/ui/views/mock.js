/* ui/views/mock.js - mock papers under exam conditions.
 *
 * The landing page sets a mock apart from practice before it starts, picks
 * the grade and whether to sit it to the exam's time limit, and lists past
 * attempts. A sitting shows the paper from core/mock.js a screen at a time,
 * one per question and one per extract part, with the time left on every
 * screen. The candidate moves back and forth, changes any answer, flags
 * screens to come back to, and opens an overview of every screen at any
 * time. The paper is handed in from the overview, after a confirmation, or
 * when the time runs out. Nothing is marked until then; the result is stored
 * with store.recordMock and reviewed question by question.
 *
 * A staff answer is kept from its first edit, as a tapped choice is, and
 * opens again in the editor as it was left.
 *
 * The sitting is saved after every change under its own resume key, with the
 * answers, the flags and the screen, so a reload carries on where it was. If
 * its seed no longer builds the same questions, the landing page says so. A
 * past paper is sat again only on the same check, and a new one is offered
 * in its place.
 *
 * Routed as `#mock`; `{ resume: true }` carries on the saved sitting and
 * `{ review: i }` opens past attempt i (newest first).
 *
 * Default export: the module's API object.
 */
import studyLinks from "../study-links.js";
import mock from "../../core/mock.js";
import realMusic from "../../content/real-music.js";
import fingerprint from "../../core/fingerprint.js";
import modes from "../quiz/answer-modes.js";
import extractView from "../quiz/extract-view.js";
import question from "../quiz/question.js";

const { stripTags } = modes;
const BLANK = "(left blank)";

const isValidSitting = (s) => !!(s && Number.isFinite(s.seed) && Number.isInteger(s.grade) && mock.BLUEPRINT[s.grade]
  && Number.isFinite(s.startedAt) && Number.isFinite(s.limitMin) && s.limitMin >= 0
  && Number.isInteger(s.total) && Number.isInteger(s.at) && s.at >= 0
  && Array.isArray(s.responses) && Array.isArray(s.flags));

// A staff answer's `staff` is checked by the editor that takes it up.
const restored = (r) => (r && Array.isArray(r.picks) && Number.isInteger(r.earned)
  ? Object.assign({ picks: r.picks.map((x) => (typeof x === "string" ? x : null)), earned: r.earned },
    r.staff && typeof r.staff === "object" ? { staff: r.staff } : {})
  : null);

const deadlineOf = (sitting) => (sitting.limitMin ? sitting.startedAt + sitting.limitMin * 60000 : null);

function clockText(ms) {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const pad = (n) => String(n).padStart(2, "0");
  const h = Math.floor(total / 3600);
  const m = Math.floor(total / 60) % 60;
  return h ? `${h}:${pad(m)}:${pad(total % 60)}` : `${m}:${pad(total % 60)}`;
}

function durationText(minutes) {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return [h ? `${h} hour${h === 1 ? "" : "s"}` : "", m ? `${m} minutes` : ""].filter(Boolean).join(" ");
}

const wasTimed = (rec) => rec.limitMin > 0;
const tenths = (x) => Math.round(x * 10) / 10;
const marksText = (x) => `${tenths(x)} mark${tenths(x) === 1 ? "" : "s"}`;
// "Question 14, part 3", or out of `count` questions "Question 14 of 14,
// part 3 of 10".
function screenLabel(s, count) {
  const of = (n) => (count ? ` of ${n}` : "");
  return `Question ${s.item + 1}${of(count)}${s.parts > 1 ? `, part ${s.part + 1}${of(s.parts)}` : ""}`;
}

function render(main, ctx, arg) {
  const C = ctx.C;
  const slot = ctx.mockResume;
  let teardown = null;
  const stop = () => { if (teardown) { teardown(); teardown = null; } };

  const saved = arg && arg.resume ? savedSitting(ctx) : null;
  const past = arg && Number.isInteger(arg.review) ? ctx.store.get().mocks[arg.review] : null;
  if (saved) carryOn(saved);
  else if (past) review(past);
  else landing();
  return stop;

  function show(view) {
    stop();
    C.clear(main);
    main.appendChild(view);
    const h = view.querySelector("h1");
    if (h) C.focus(h);
  }

  // --- Landing -------------------------------------------------------------

  // `notice` is an element to show under the heading.
  function landing(notice) {
    const grades = mock.grades(ctx.content);
    const wanted = ctx.store.settings().grade;
    let grade = grades.includes(wanted) ? wanted : grades.filter((g) => g <= wanted).pop() || grades[0];
    let timed = 1;

    const view = C.el(`
      <div class="view mock-view">
        <header class="page-heading">
          <h1 tabindex="-1">Mock papers</h1>
          <p>A grade's written theory in one sitting. Nothing is marked until you hand the paper in.</p>
        </header>
        <div id="mock-resume"></div>
        <div class="card start-card mock-start">
          <p class="muted mock-label">Grade</p>
          <div class="grade-picker mock-grades" role="group" aria-label="Grade of the paper"></div>
          <p class="muted mock-label">Timing</p>
          <div class="seg mock-limits" role="group" aria-label="Timing"></div>
          <p class="muted text-small mock-rules"></p>
          <div class="start-action"></div>
          <details class="mock-paper-size"><summary></summary><ul class="mock-sections"></ul></details>
        </div>
        <div id="mock-history"></div>
      </div>`);

    view.prepend(C.button("← Exams", () => ctx.router.navigate("exams"), { className: "ghost back-link", ariaLabel: "Back to Exams" }));
    const gradeRow = view.querySelector(".mock-grades");
    const limitRow = view.querySelector(".mock-limits");
    const size = view.querySelector(".mock-paper-size");
    const markPressed = (row, current) => row.querySelectorAll("button").forEach((b) => {
      const on = Number(b.dataset.value) === current;
      b.classList.toggle("on", on);
      b.setAttribute("aria-pressed", String(on));
    });
    const option = (row, value, label, className, onPick) => {
      const b = document.createElement("button");
      b.type = "button";
      if (className) b.className = className;
      b.dataset.value = String(value);
      b.textContent = label;
      b.addEventListener("click", () => { onPick(value); paint(); });
      row.appendChild(b);
      return b;
    };
    grades.forEach((g) => option(gradeRow, g, String(g), "grade-pick", (v) => { grade = v; }).setAttribute("aria-label", "Grade " + g));
    const examTime = option(limitRow, 1, "", "", (v) => { timed = v; });
    option(limitRow, 0, "Untimed", "", (v) => { timed = v; });
    function paint() {
      const plan = mock.planOf(grade);
      markPressed(gradeRow, grade);
      markPressed(limitRow, timed);
      examTime.textContent = `Exam time, ${durationText(plan.minutes)}`;
      size.querySelector("summary").textContent = `Grade ${grade}: ${plan.sections.length} ${plan.isWritten ? "questions" : "sections"}, ${mock.totalOf(grade)} marks`;
      view.querySelector(".mock-rules").textContent = `As in the exam, work without a piano, notes or books. ${plan.isWritten
        ? "The exam is written by hand, and you can't bring paper of your own."
        : "You may use blank paper for rough working."}`;
      size.querySelector("ul").innerHTML = plan.sections.map((s) => `<li><span>${s.title}</span><span>${s.marks}</span></li>`).join("");
    }
    paint();
    view.querySelector(".mock-start").appendChild(C.help("How is this different from practice?", [
      "Practice marks and explains each answer straight away, and every answer shapes what comes up next. In a mock paper you can move back and forth, change any answer, and flag questions to come back to.",
      `The paper is marked by section, with the exam's result bands: out of ${mock.totalOf(1)} for Grades 1 to 5, and out of ${mock.totalOf(6)} for Grades 6 to 8. A quick question is usually worth one mark. A longer one, such as a scale to write or a melody to beam, is worth five, with a share of them for each part you get right. The result is kept on its own and never changes your practice.`,
      "At Grades 6 to 8, half the marks are for writing chords and melodies, with a share for each note, chord or bar that does what was asked. An examiner also judges how well your music is shaped, and the app can't, so the review gives you points to judge it by yourself.",
      "The piano that helps you write notes in practice is not there in a mock paper, on the screen or from a connected keyboard. Grades 1 to 5 are taken online, where any piano or picture of a keyboard in the room must be covered. Grades 6 to 8 are taken on paper.",
    ]));
    view.querySelector(".start-action").appendChild(C.button("Start the paper", () => {
      slot.clear(ctx.resumeStore);
      start(grade, ctx.seed, !!timed);
    }));

    if (notice) view.querySelector(".page-heading").after(notice);
    const sitting = savedSitting(ctx);
    if (sitting) view.querySelector("#mock-resume").appendChild(resumePanel(ctx, sitting, () => carryOn(sitting)));

    const records = ctx.store.get().mocks;
    if (records.length) {
      const card = C.el(`<div class="card"><h2 class="card-title">Past papers</h2><div class="breakdown"></div></div>`);
      const list = card.querySelector(".breakdown");
      records.forEach((rec, i) => {
        const when = rec.finishedAt ? new Date(rec.finishedAt).toLocaleDateString() : "";
        const band = mock.isBanded(rec) ? " · " + mock.bandOf(rec.grade, rec.earned).name : "";
        const row = C.el(`<div class="breakdown-row mock-past">`
          + `<span class="breakdown-mark" aria-hidden="true">${percent(rec)}%</span>`
          + `<span class="breakdown-title">Grade ${rec.grade}${band}${when ? " · " + C.escapeHtml(when) : ""}</span>`
          + `<span class="breakdown-score">${rec.earned}/${rec.marks}</span></div>`);
        const actions = C.el(`<span class="mock-past-actions"></span>`);
        actions.appendChild(C.button("Review", () => review(rec), { className: "ghost", ariaLabel: `Review Grade ${rec.grade} paper ${i + 1}` }));
        actions.appendChild(C.button("Sit again", () => sitAgain(rec), { className: "ghost", ariaLabel: `Sit Grade ${rec.grade} paper ${i + 1} again` }));
        row.appendChild(actions);
        list.appendChild(row);
      });
      view.querySelector("#mock-history").appendChild(card);
    }
    show(view);
  }

  // --- Sitting -------------------------------------------------------------

  function start(grade, seed, timed) {
    const p = mock.paper(ctx.content, grade, seed);
    if (p) { begin(p, timed); return; }
    const heading = `The Grade ${grade} paper can't be made just now`;
    const why = "Its scores could not be loaded. Check your connection, then reload the page to try again.";
    landing(C.actionNote(heading, why, []));
    C.announce(`${heading}. ${why}`);
  }

  function begin(p, timed) {
    sit({
      questions: fingerprint.of(mock.questionsOf(p)), seed: p.seed, grade: p.grade, limitMin: timed ? mock.planOf(p.grade).minutes : 0, startedAt: ctx.now(),
      total: p.items.length, at: 0, responses: [], flags: [],
    }, p);
  }

  // Why a finished paper's seed does not build the questions it was sat with.
  function whyDifferent() {
    return realMusic.failed() ? "Some of this paper's music could not be loaded" : "The questions have changed since this paper was sat";
  }

  // A button's label and action, for a new paper like `rec`.
  function newPaperAction(rec) {
    return [`Sit a new Grade ${rec.grade} paper`, () => start(rec.grade, ctx.seed, wasTimed(rec))];
  }

  // Sits a finished paper again, or offers a new one if its questions are gone.
  // Checked when asked for, as building every past paper would slow the list.
  function sitAgain(rec) {
    const p = mock.paper(ctx.content, rec.grade, rec.seed);
    if (mock.matches(p, rec)) { begin(p, wasTimed(rec)); return; }
    const heading = `Your Grade ${rec.grade} paper can't be sat again`;
    const advice = realMusic.failed() ? "Check your connection, then reload the page to try again" : "You can still review your answers";
    const why = `${whyDifferent()}. ${advice}, or sit a new paper.`;
    landing(C.actionNote(heading, why, [newPaperAction(rec)]));
    C.announce(`${heading}. ${why}`);
  }

  // Carries on a stored sitting, if its seed still builds the paper it was on.
  function carryOn(sitting) {
    const p = mock.paper(ctx.content, sitting.grade, sitting.seed);
    const fit = slot.check(sitting, p && mock.questionsOf(p), { musicFailed: realMusic.failed(), store: ctx.resumeStore });
    if (fit === ctx.quizResume.FIT.SAME) sit(sitting, p);
    else landing(C.cannotResumeBox(`Your Grade ${sitting.grade} mock paper`, fit));
  }

  function sit(sitting, p) {
    const screens = mock.screens(p);
    const overviewAt = screens.length;
    const responses = p.items.map((_, i) => restored(sitting.responses[i]));
    const flags = new Set(sitting.flags.filter((k) => Number.isInteger(k) && k >= 0 && k < overviewAt));
    const deadline = deadlineOf(sitting);
    let at = Math.min(sitting.at, overviewAt);
    let lastScreen = Number.isInteger(sitting.back) && sitting.back >= 0 && sitting.back < overviewAt ? sitting.back : 0;
    if (at < overviewAt) lastScreen = at;
    let leave = null;
    let timer = null;

    stop();
    const leaveScreen = () => { if (leave) { leave(); leave = null; } };
    teardown = () => {
      leaveScreen();
      if (timer) { globalThis.clearInterval(timer); timer = null; }
    };

    const timeUp = () => deadline != null && ctx.now() >= deadline;
    function tick() {
      if (timeUp()) { handIn(true); return; }
      const clock = main.querySelector(".mock-timer");
      if (clock) clock.textContent = deadline == null ? "No time limit" : `${clockText(deadline - ctx.now())} left`;
    }

    function save() {
      slot.save(Object.assign({}, sitting, { savedAt: ctx.now(), at, back: lastScreen, responses, flags: [...flags] }), ctx.resumeStore);
    }

    function handIn(timedOut) {
      stop();
      slot.clear(ctx.resumeStore);
      const rec = mock.record(p, responses, {
        startedAt: sitting.startedAt, finishedAt: ctx.now(), limitMin: sitting.limitMin, timedOut,
      });
      ctx.store.recordMock(rec);
      review(ctx.store.get().mocks[0] || rec, p, true);
    }

    function go(next) {
      if (timeUp()) { handIn(true); return; }
      at = next;
      if (at < overviewAt) lastScreen = at;
      save();
      paint();
    }

    function paint() {
      leaveScreen();
      if (timeUp()) { handIn(true); return; }
      const shown = at < overviewAt ? screen(screens[at]) : overview();
      leave = shown.cleanup;
      C.clear(main);
      main.appendChild(shown.view);
      tick();
      C.trackHeight(shown.view.querySelector(".mock-bar"), shown.view, "--bar-h");
      const set = shown.focus.closest(".extract-set");
      C.focus(shown.focus, { preventScroll: !!set });
      if (set) C.scrollToStart(set);
    }

    const bar = (where) => C.el(`<div class="mock-bar" data-pinned><span class="mock-where">${where}</span>`
      + `<span class="mock-timer" role="timer" aria-label="Time left"></span></div>`);

    function setPick(s, choice) {
      const item = p.items[s.item];
      const r = responses[s.item];
      if ((r ? r.picks[s.part] : null) === choice) return;
      const picks = r ? r.picks.slice() : mock.answersOf(item.q).map(() => null);
      picks[s.part] = choice;
      responses[s.item] = mock.respond(item, picks);
      save();
    }

    // Choice buttons that hold the current pick; keys 1-9 pick too.
    function choiceArea(box, s, choices, opts) {
      const r = responses[s.item];
      const current = r ? r.picks[s.part] : null;
      const buttons = modes.choiceButtons(box, C, choices, (choice, b) => select(b), opts);
      const mark = (picked) => buttons.forEach((b) => {
        b.classList.toggle("selected", b === picked);
        b.setAttribute("aria-pressed", String(b === picked));
      });
      function select(b) {
        mark(b);
        setPick(s, b ? b._choice : null);
      }
      buttons.forEach((b) => b.classList.add("mock-choice"));
      mark(buttons.find((b) => b._choice === current) || null);
      const row = C.el(`<div class="mock-actions"></div>`);
      row.appendChild(C.button("Clear answer", () => select(null), { className: "ghost" }));
      box.appendChild(row);
      return modes.numberKeys(buttons, select);
    }

    function buildArea(box, s, item) {
      const r = responses[s.item];
      const stopBuild = modes.byId("build").render(box, item.q, C, ctx, (credit, _, staff) => {
        responses[s.item] = mock.respondStaff(item, credit, staff);
        save();
      }, null, { quiet: true, restore: r && r.staff });
      const row = C.el(`<div class="mock-actions"></div>`);
      row.appendChild(C.button("Clear answer", () => { responses[s.item] = null; save(); paint(); }, { className: "ghost" }));
      box.appendChild(row);
      return stopBuild;
    }

    function screen(s) {
      const item = p.items[s.item];
      const q = item.q;
      const label = screenLabel(s, p.items.length);
      const view = C.el(`<div class="view mock-sitting"></div>`);
      view.appendChild(bar(`<b>Grade ${p.grade} mock</b> · ${label}`
        + ` · ${mock.sectionTitle(p.grade, item.section)} · ${marksText(item.value / s.parts)}`));
      view.appendChild(C.el(`<h1 class="sr-only" tabindex="-1">${label}</h1>`));
      const prompt = question.promptEl(C, q);
      prompt.setAttribute("tabindex", "-1");
      view.appendChild(prompt);

      const box = C.el(`<div class="mock-answer"></div>`);
      const side = q.extract ? extractView.layout(C, view, prompt).side : view;
      side.appendChild(box);
      let focus = prompt;
      let stopAnswer;
      if (q.extract) {
        const part = q.extract.parts[s.part];
        const { box: group, ask } = extractView.partBox(C, part);
        const count = `Part ${s.part + 1} of ${s.parts}`;
        group.setAttribute("role", "group");
        group.setAttribute("aria-label", count);
        group.prepend(C.el(`<p class="extract-count muted">${count}</p>`));
        box.appendChild(group);
        stopAnswer = choiceArea(group, s, part.choices, { namesOnly: true });
        if (s.part > 0) focus = ask;
      } else if (q.buildTask) {
        stopAnswer = buildArea(box, s, item);
      } else {
        stopAnswer = choiceArea(box, s, q.choices);
      }
      side.appendChild(navRow());
      return { view, focus, cleanup: () => { if (stopAnswer) stopAnswer(); } };
    }

    function navRow() {
      const row = C.el(`<div class="button-row mock-nav"></div>`);
      const prev = C.button("← Previous", () => go(at - 1), { className: "ghost" });
      prev.disabled = at === 0;
      const flag = C.button("Flag for review", () => {
        const on = !flags.has(at);
        if (on) flags.add(at); else flags.delete(at);
        paintFlag();
        save();
        C.announce(on ? "Flagged for review." : "Flag removed.");
      }, { className: "ghost mock-flag" });
      const paintFlag = () => {
        flag.setAttribute("aria-pressed", String(flags.has(at)));
        flag.classList.toggle("on", flags.has(at));
      };
      paintFlag();
      row.appendChild(prev);
      row.appendChild(flag);
      row.appendChild(C.button("Overview", () => go(overviewAt), { className: "ghost" }));
      row.appendChild(C.button(at === overviewAt - 1 ? "Overview →" : "Next →", () => go(at + 1), { className: "mock-next" }));
      return row;
    }

    function overview() {
      const view = C.el(`<div class="view mock-overview"></div>`);
      view.appendChild(bar(`<b>Grade ${p.grade} mock</b> · Overview`));
      const blank = screens.filter((s) => !mock.answered(s, responses)).length;
      view.appendChild(C.el(`<header class="page-heading"><h1 tabindex="-1">Check your paper</h1>`
        + `<p>${overviewAt - blank} answered, ${blank} blank, ${flags.size} flagged. Choose a question to go back to it.</p></header>`));
      mock.planOf(p.grade).sections.forEach((sec) => {
        const here = screens.map((s, k) => ({ s, k })).filter(({ s }) => p.items[s.item].section === sec.id);
        if (!here.length) return;
        const card = C.el(`<section class="card mock-overview-section"><h2 class="card-title">${sec.title}`
          + ` <span class="muted">(${sec.marks} marks)</span></h2><div class="mock-jumps"></div></section>`);
        here.forEach(({ s, k }) => {
          const done = mock.answered(s, responses);
          const state = (done ? "answered" : "blank") + (flags.has(k) ? ", flagged" : "");
          const b = C.button("", () => go(k), {
            className: `mock-jump${done ? " answered" : ""}${flags.has(k) ? " flagged" : ""}`,
            ariaLabel: `${screenLabel(s)}: ${state}`,
          });
          b.innerHTML = `<span class="mock-jump-n">${s.item + 1}${s.parts > 1 ? `.${s.part + 1}` : ""}</span>`
            + `<span class="mock-jump-state">${done ? "Answered" : "Blank"}</span>`
            + (flags.has(k) ? `<span class="mock-jump-flag" aria-hidden="true">⚑</span>` : "");
          card.querySelector(".mock-jumps").appendChild(b);
        });
        view.appendChild(card);
      });

      const row = C.el(`<div class="button-row mock-handin"></div>`);
      const back = () => C.button("Back to the paper", () => go(lastScreen), { className: "ghost" });
      row.appendChild(back());
      row.appendChild(C.button("Hand in the paper", () => {
        const warn = [blank ? `${blank} blank ${blank === 1 ? "answer scores" : "answers score"} nothing.` : "Every question has an answer.",
          flags.size ? `${flags.size} flagged.` : "", "Answers cannot be changed after this."].filter(Boolean).join(" ");
        C.clear(row);
        const ask = C.el(`<p class="mock-confirm" tabindex="-1"><b>Hand in the paper now?</b> ${warn}</p>`);
        row.appendChild(ask);
        const yes = C.button("Yes, hand it in", () => handIn(false));
        row.appendChild(yes);
        row.appendChild(back());
        C.focus(ask);
        C.announce(`Hand in the paper now? ${warn}`);
      }));
      view.appendChild(row);
      return { view, focus: view.querySelector("h1"), cleanup: null };
    }

    timer = deadline == null ? null : globalThis.setInterval(tick, 1000);
    save();
    paint();
  }

  // --- Review --------------------------------------------------------------

  function review(rec, built, justFinished) {
    const p = built || mock.paper(ctx.content, rec.grade, rec.seed);
    const full = mock.matches(p, rec);
    const banded = mock.isBanded(rec);
    const band = banded ? mock.bandOf(rec.grade, rec.earned) : null;
    const view = C.el(`<div class="view mock-review"></div>`);
    const taken = rec.startedAt != null && rec.finishedAt != null
      ? ` in ${Math.max(1, Math.round((rec.finishedAt - rec.startedAt) / 60000))} min` : "";
    const timing = rec.timedOut ? "Time ran out, so the paper was handed in as it stood." : `Handed in${taken}.`;
    const bands = banded
      ? `<p class="mock-bands">${mock.planOf(rec.grade).bands.map((b) => {
        const text = `${b.name} ${b.min}-${b.max}`;
        return b === band ? `<b>${text}</b>` : text;
      }).join(" · ")}</p>`
      : `<p class="muted mock-review-note">This paper was marked one mark per question, without result bands.</p>`;
    view.appendChild(C.el(`
      <div class="card finish-card">
        <div class="finish-score"><b>${rec.earned}</b><span>/ ${rec.marks}</span></div>
        <h1 tabindex="-1" class="mock-review-title">Grade ${rec.grade} mock paper: ${band ? band.name : `${percent(rec)}%`}</h1>
        ${bands}
        <p class="muted mock-review-note">${timing} This result is kept apart from your practice.</p>
        <p class="muted mock-review-note mock-unofficial">A practice result, not a prediction. Motif is unofficial and its questions and marking may contain mistakes.</p>
      </div>`));

    if (banded) {
      const card = C.el(`<div class="card"><h2 class="card-title">By section</h2><div class="breakdown"></div></div>`);
      mock.tally(rec.grade, rec.items).sections.forEach((s) => card.querySelector(".breakdown")
        .appendChild(C.scoreRow(s.title, tenths(s.earned), s.marks)));
      view.appendChild(card);
    }

    const list = C.el(`<div class="card"><h2 class="card-title">Your answers</h2></div>`);
    if (!full) {
      list.appendChild(C.el(`<p class="muted">${whyDifferent()}, so only the answers are shown.</p>`));
    }
    const staves = [];
    rec.items.forEach((stored, i) => {
      const { box, written } = reviewItem(i, stored, full ? p.items[i].q : null, banded);
      if (written) staves.push(written);
      list.appendChild(box);
    });
    view.appendChild(list);

    const row = C.el(`<div class="button-row"></div>`);
    row.appendChild(full ? C.button("Sit this paper again", () => begin(p, wasTimed(rec))) : C.button(...newPaperAction(rec)));
    row.appendChild(C.button("Mock papers", () => landing(), { className: "ghost" }));
    row.appendChild(C.button("Back home", () => ctx.router.navigate("home"), { className: "ghost" }));
    view.appendChild(row);
    show(view);
    staves.forEach((staff) => staff.fit());
    if (justFinished) {
      C.announce(`Paper handed in. You scored ${rec.earned} out of ${rec.marks}${band ? `: ${band.name}` : ""}.`, true);
    }
  }

  function shown(pick, choices) {
    if (pick == null) return `<span class="muted">${BLANK}</span>`;
    return modes.pickHtml(C, pick, choices);
  }

  // What is said of a longer piece of writing: a way to hear it, what cost marks, and what could be better.
  function writingNotes(task, staff, { lost, advice }) {
    const play = task.playAttempt && C.playButton(task.playLabel || "Hear your answer", () => {
      try { task.playAttempt(staff); } catch { /* audio unavailable */ }
    });
    const list = (title, lines) => lines.length && C.el(`<div class="mock-remarks"><p><b>${title}</b></p><ul>${lines.map((line) => `<li>${line}</li>`).join("")}</ul></div>`);
    return [play, list("What cost marks", lost), list("Worth a thought, with no marks lost", advice)].filter(Boolean);
  }

  // `q` is the rebuilt question, or null when it does not match the record. Returns
  // the item's `box` and, when it draws a staff answer, that as `written`.
  function reviewItem(i, stored, q, banded) {
    const found = ctx.topics.locate(ctx.content, stored.topicId, { quizable: true });
    const topic = found && found.topic;
    const objective = topic && (topic.objectives || []).find((o) => o.id === stored.objectiveId);
    const title = objective ? objective.title : stored.objectiveId;
    const got = banded && stored.marks
      ? `${tenths(mock.worth(stored))}/${tenths(stored.value)}` : `${stored.earned}/${stored.marks}`;
    const isPartly = stored.answers.length === 1 && stored.earned > 0 && stored.earned < stored.marks;
    const box = C.el(`<section class="mock-item ${stored.earned === stored.marks ? "ok" : isPartly ? "part" : "bad"}"></section>`);
    box.appendChild(C.el(`<h3 class="mock-item-head"><span>Question ${i + 1} · ${C.escapeHtml(title)}</span>`
      + `<span class="breakdown-score">${got}</span></h3>`));
    if (q) {
      const prompt = C.el(`<div class="mock-item-prompt"></div>`);
      prompt.innerHTML = q.prompt;
      box.appendChild(prompt);
      const sound = question.soundRow(ctx, q);
      if (sound) box.appendChild(sound);
    }
    const written = stored.staff && (!q || q.buildTask) ? modes.byId("build").marked(q, stored.staff) : null;
    const yoursHtml = (pick, choices) => {
      if (written) return "as drawn below";
      return q && q.buildTask ? C.escapeHtml(stripTags(pick == null ? BLANK : pick)) : shown(pick, choices);
    };
    const parts = q && q.extract ? q.extract.parts : [q ? { choices: q.choices } : {}];
    const answers = q ? mock.answersOf(q) : stored.answers.map((a) => C.escapeHtml(stripTags(a)));
    const rightParts = mock.partsRight(stored);
    answers.forEach((answer, k) => {
      const part = parts[k] || {};
      const pick = stored.picks[k];
      const right = rightParts[k];
      const ask = q && q.extract ? `<b>${k + 1}.</b> ${part.prompt}` : "";
      box.appendChild(extractView.answerLine(C, { ask, right, partly: isPartly, yours: yoursHtml(pick, part.choices), answer: written && written.credit ? "" : modes.choiceHtml(answer), why: part.explanation }));
    });
    if (written) {
      box.appendChild(written.el);
      if (written.message) box.appendChild(C.el(`<p class="muted">${written.message}</p>`));
      if (written.credit) box.append(...writingNotes(q.buildTask, stored.staff, written.credit));
    }
    if (q && q.explanation) box.appendChild(C.el(`<div class="why-line">${q.explanation}</div>`));
    const toJudge = q && (q.extract ? q.extract.review : written && q.buildTask.review);
    if (toJudge) box.appendChild(C.el(modes.selfReview(toJudge)));
    if (q) extractView.addCredit(C, box, q);
    if (stored.earned < stored.marks && found) box.appendChild(studyLinks.row(ctx, found, objective && ctx.session.objectiveUnit(found.topic, objective.id)));
    return { box, written };
  }
}

function percent(rec) {
  return rec.marks ? Math.round(100 * rec.earned / rec.marks) : 0;
}

/** "Grade 4: 72%, Merit" for the newest finished paper, or null before the first. */
function lastResult(ctx) {
  const rec = ctx.store.get().mocks[0];
  if (!rec) return null;
  const band = mock.isBanded(rec) ? `, ${mock.bandOf(rec.grade, rec.earned).name}` : "";
  return `Grade ${rec.grade}: ${percent(rec)}%${band}`;
}

/** A panel offering to carry on the saved sitting `saved`. */
function resumePanel(ctx, saved, onResume) {
  const C = ctx.C;
  const deadline = deadlineOf(saved);
  const left = deadline != null ? ` · ${clockText(deadline - ctx.now())} left` : "";
  const started = saved.responses.filter(Boolean).length;
  const panel = C.resumeBox("Carry on your mock paper", `Grade ${saved.grade} · ${started} of ${saved.total} questions answered${left}.`, [
    ["Carry on", onResume],
    ["Abandon", () => { ctx.mockResume.clear(ctx.resumeStore); panel.remove(); }, "ghost"],
  ]);
  panel.classList.add("mock-resume");
  return panel;
}

/** The saved sitting, or null when there is none. Its questions are checked when it is carried on. */
function savedSitting(ctx) {
  const saved = ctx.mockResume.load(ctx.resumeStore, ctx.now());
  return isValidSitting(saved) ? saved : null;
}

const api = { render, resumePanel, savedSitting, lastResult };

export default api;
