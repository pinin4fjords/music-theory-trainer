// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* ui/views/quiz.js - the practice loop.
 *
 * Assembles a session (core/session.js), then walks the learner through it. Each
 * answer:
 *   - is timed (ui/quiz/answer-clock.js; response time feeds the SRS),
 *   - is recorded against the question's learning-objective SRS card,
 *   - reveals the correct choice plus an explanation, and - on a wrong answer -
 *     a DIAGNOSTIC hint about the likely confusion (core/diagnose.js),
 *   - is announced via ARIA-live for screen-reader users.
 * A missed term, sign or name may take a later place for a second go (core/second-go.js),
 * which is marked for the learner but recorded nowhere except the answer log.
 *
 * How a question is answered (choices, building on a staff, singing, clapping,
 * tapping) belongs to its answer mode (ui/quiz/answer-modes.js): the mode
 * renders the answer controls and supplies the mode-specific record fields
 * and feedback wording; this loop owns everything around them.
 *
 * Fully keyboard-operable: choices are buttons (Tab + Enter/Space), number keys
 * 1-9 select a choice, and focus moves to the feedback then the Next button.
 * Rendering each question is guarded so one bad item can never kill the session.
 *
 * Default export: the module's API object.
 */
import icons from "../icons.js";
import realMusic from "../../content/real-music.js";
import studyLinks from "../study-links.js";
import notation from "../../notation.js";
import questionScope from "../../core/question-scope.js";
import practiceItems from "../../core/practice-items.js";
import secondGo from "../../core/second-go.js";
import srs from "../../core/srs.js";
import fingerprint from "../../core/fingerprint.js";
import teach from "../../core/teach.js";
import autoGrade from "../auto-grade.js";
import gradeSuggestion from "../grade-suggestion.js";
import gradeIntro from "../grade-intro.js";
import digDeeper from "../dig-deeper.js";
import microLesson from "../micro-lesson.js";
import modes from "../quiz/answer-modes.js";
import answerClock from "../quiz/answer-clock.js";
import encoreCard from "../encore-card.js";
import momentStaves from "../moment-staves.js";
import extractView from "../quiz/extract-view.js";
import rings from "../quiz/rings.js";
import question from "../quiz/question.js";
import takes from "../quiz/takes.js";
import learnView from "./learn.js";

// --- Resume support ---------------------------------------------------

// A resumable snapshot needs these to rebuild the session and pick up where
// the learner left off, including what it drew from: drilled units or a
// curriculum.
function isValidSnapshot(s) {
  return !!(s && typeof s === "object"
    && typeof s.seed === "number"
    && typeof s.idx === "number"
    && typeof s.score === "number"
    && s.settings && typeof s.settings === "object"
    && (Array.isArray(s.drill) && s.drill.every((ref) => ref && typeof ref === "object") || PRACTICE_LABEL[s.curriculum]));
}

const PRACTICE_LABEL = { written: "theory", aural: "aural" };

// --- Main render ----------------------------------------------------------

function render(main, ctx, arg) {
  const C = ctx.C;
  const saved = (arg && arg.resume) ? ctx.quizResume.load(ctx.resumeStore, ctx.now()) : null;
  const resuming = isValidSnapshot(saved);

  // `single` is what a drill session draws from: a topic, an objective unit,
  // or an array of units; null for a scheduled session.
  let single = null;
  if (resuming && saved.drill) {
    single = saved.drill.map((ref) => ctx.session.unitFor(ctx.content, ref));
    if (single.some((unit) => !unit)) {
      ctx.quizResume.clear(ctx.resumeStore);
      return cannotResume(ctx.quizResume.FIT.CHANGED, null);
    }
  } else if (!resuming && arg && arg.single) {
    single = [].concat(arg.single);
  }

  // Which curriculum a scheduled session practises.
  const curriculum = (resuming ? saved.curriculum : arg && arg.curriculum) || "written";
  // `initial` asks for aural practice at Initial Grade, whatever the learner's aural grade.
  const settings = resuming ? saved.settings
    : { ...ctx.store.settings(), grade: arg && arg.initial ? 0 : ctx.store.gradeFor(curriculum) };
  const scheduled = settings.grade === 0 ? { curriculum, initial: true } : { curriculum };
  // The working grade is a theory grade, so only scheduled theory sessions
  // stretch above it or count towards moving it.
  const movesGrade = !single && curriculum === "written";

  const seed = resuming ? saved.seed : (ctx.seed != null ? ctx.seed : undefined);
  const rng = ctx.rng.create(seed);
  const now = resuming ? saved.now : ctx.now();

  const sessionLength = settings.sessionLength || ctx.session.SESSION_LEN;
  // A drill across more grades than it has questions keeps the nearest ones, and with
  // them the skill it was opened from, which comes last.
  if (single) single = single.slice(-sessionLength);
  // Frozen at session start (or restored from the snapshot) so answers
  // recorded mid-session - which update the live SRS map immediately - can't
  // change what is asked if the session is rebuilt here on resume.
  const stretch = !movesGrade ? 0 : resuming ? (Number(saved.stretch) || 0) : autoGrade.stretch(ctx);
  const srsSnapshot = resuming ? (saved.srsMap || {}) : JSON.parse(JSON.stringify(ctx.store.srsMap()));
  const session = single
    ? ctx.session.buildSingle(single, rng, sessionLength, srsSnapshot)
    : ctx.session.build({ content: ctx.content, settings, srsMap: srsSnapshot, rng, now, length: sessionLength, stretch, curriculum });

  // The missed questions, by index, given a second go, in the order they were missed.
  const secondGoes = [];
  function planSecondGo(missedAt) {
    const planned = secondGo.plan(session, missedAt, { srsMap: srsSnapshot, now, rng: ctx.rng.create(`second-go-${rng.seed}-${missedAt}`) });
    if (!planned) return;
    session[planned.at] = planned.pick;
    secondGoes.push(missedAt);
  }
  if (resuming && Array.isArray(saved.secondGoes)) saved.secondGoes.filter((i) => Number.isInteger(i) && session[i]).forEach(planSecondGo);

  const questionsNow = () => session.map(({ q }) => q);
  if (resuming) {
    const fit = ctx.quizResume.check(saved, questionsNow(), { musicFailed: ctx.excerpts.failed() || realMusic.failed(), store: ctx.resumeStore });
    if (fit !== ctx.quizResume.FIT.SAME) return cannotResume(fit, single ? { single } : scheduled);
  }

  // `again` starts a new session of the same kind, or is null when what it
  // drilled is gone. A session kept for later would be overwritten by one.
  function cannotResume(fit, again) {
    const view = C.el(`<div class="view"><header class="page-heading"><h1 tabindex="-1">Practice</h1></header></div>`);
    view.appendChild(C.cannotResumeBox("Your last session", fit, "The answers you gave already count towards your progress."));
    const row = C.el(`<div class="button-row"></div>`);
    const offer = again && fit === ctx.quizResume.FIT.CHANGED;
    if (offer) row.appendChild(C.button("Start a new session", () => ctx.router.navigate("quiz", again)));
    row.appendChild(C.button("Back home", () => ctx.router.navigate("home"), { className: offer ? "ghost" : "" }));
    view.appendChild(row);
    main.appendChild(view);
  }

  function findLesson(topicId) {
    const found = ctx.topics.locate(ctx.content, topicId);
    return found ? { view: studyLinks.LESSON_VIEW[found.curriculum], lesson: found.topic } : null;
  }

  // A link that opens the topic's lesson over the question, with the page for
  // the skill asked at its end. Without a lesson it opens that page, if there is one.
  function lessonLink(topic, label, options) {
    const found = findLesson(topic.id);
    if (!found) return digDeeper.button(ctx, topic, options);
    const { play = true } = options;
    const btn = digDeeper.link(`${label}: ${found.lesson.title}`, () => {
      const modal = C.openExplainerModal(btn, { label: "Lesson" });
      show(found.lesson);
      const dig = digDeeper.button(ctx, topic, { ...options, opener: btn, onOpen: modal.close });
      if (dig) modal.body.appendChild(dig);

      function show(lesson) {
        C.clear(modal.body);
        const heading = C.el(`<h2 tabindex="-1">${lesson.title}</h2>`);
        modal.body.append(heading, ...learnView.lessonParts(ctx, lesson));
        modal.body.querySelectorAll('a[href^="#"]').forEach((a) => keepHere(a));
        return heading;
      }

      // Following a lesson's own link would leave the session.
      function keepHere(a) {
        const [view, id] = a.getAttribute("href").slice(1).split("/");
        if (view === "play" && !play) { a.replaceWith(...a.childNodes); return; }
        a.addEventListener("click", (e) => {
          e.preventDefault();
          const other = findLesson(id);
          if (other) { C.focus(show(other.lesson)); return; }
          modal.close();
          digDeeper.openPage(ctx, `${view}/${id}`, { opener: btn, grade: topic.grade, play });
        });
      }
    });
    return btn;
  }

  if (!session.length) {
    if (resuming) ctx.quizResume.clear(ctx.resumeStore);
    if (realMusic.failed()) {
      const view = main.appendChild(C.el(`<div class="view"><header class="page-heading"><h1 tabindex="-1">Practice</h1></header></div>`));
      view.append(C.musicMissing("The music for these questions"), C.button("Browse lessons", () => ctx.router.navigate(studyLinks.LESSON_VIEW[curriculum])));
      return;
    }
    main.appendChild(C.el(`
        <div class="view center card">
          <div class="empty-icon" aria-hidden="true">🎼</div>
          <h1>No drills for ${C.gradeLabel(settings.grade)} yet</h1>
          <p class="muted">Practice questions for this grade are still being authored. Try a lower grade, or explore the lessons.</p>
        </div>`));
    const back = C.button("Browse lessons", () => ctx.router.navigate(studyLinks.LESSON_VIEW[curriculum]), { className: "" });
    main.querySelector(".view").appendChild(back);
    return;
  }

  const sessionLabel = single ? ctx.session.drillLabel(single) : `${C.gradeLabel(settings.grade)} ${PRACTICE_LABEL[curriculum]}`;

  let idx = resuming ? Math.min(Math.max(0, saved.idx | 0), session.length) : 0;
  const skipped = new Set(resuming && Array.isArray(saved.skipped) ? saved.skipped : []); // the questions, by index, that could not be shown
  let score = resuming ? Math.max(0, Number(saved.score) || 0) : 0;
  let stopQuestion = () => {}; // lets go of the current question's keys, mic and clock
  // True while there's a live, resumable session to protect - cleared once
  // finish() runs (it clears the resume snapshot itself), so the leaving cue
  // never fires for a completed session's summary screen.
  let sessionLive = true;
  const offeredHelp = new Set(); // stuck skills whose lesson has been offered
  const tally = (resuming && saved.tally && typeof saved.tally === "object") ? Object.assign({}, saved.tally) : {};
  const drilledGrades = (single || []).map((unit) => unit.grade);
  const introduceClefs = microLesson.clefIntroducer(ctx, Math.min(settings.grade, ...drilledGrades));
  // Each wrong answer, by question index, for the summary's review list.
  const missedQuestions = (resuming && Array.isArray(saved.missedQuestions) ? saved.missedQuestions : [])
    .filter((m) => m && Number.isInteger(m.idx) && m.idx >= 0 && m.idx < session.length);
  // The second goes answered wrong, by index: not in the review, but crossed in the summary's tune.
  const missedSecondGoes = resuming && Array.isArray(saved.missedSecondGoes) ? saved.missedSecondGoes : [];
  missedQuestions.forEach((m) => questionScope.chooseClef(session[m.idx].q, m.clef));

  // A small toast confirming the interrupted session is safe to resume -
  // shown on navigating away mid-quiz, as resuming is otherwise offered only on
  // Home and the learner has no way to know.
  // Appended to the document body (not `main`) because the router clears
  // `main` immediately after this view's teardown runs.
  function showLeavingSavedCue() {
    const doc = globalThis.document;
    if (!doc || !doc.body) return;
    const toast = doc.createElement("div");
    toast.className = "session-saved-toast";
    toast.setAttribute("role", "status");
    toast.textContent = "✓ Progress saved — resume from Home within a day.";
    doc.body.appendChild(toast);
    globalThis.setTimeout(function () {
      if (toast.parentNode) toast.parentNode.removeChild(toast);
    }, 4000);
  }

  // Saved at the start of each question and again as soon as an answer is
  // recorded, pointing past it, so a reload during the reveal can't ask and
  // record the same question twice.
  let savedAs = "";
  function persistProgress(atIdx, helped = false, draft = null) {
    if (!draft && savedAs === `${atIdx} ${helped}`) return;
    savedAs = `${atIdx} ${helped}`;
    ctx.quizResume.save({
      v: 1,
      savedAt: ctx.now(),
      seed: rng.seed,
      questions: fingerprint.of(questionsNow()),
      drill: single ? single.map(ctx.session.unitRef) : null,
      curriculum: single ? null : curriculum,
      settings: { grade: settings.grade, sessionLength },
      srsMap: srsSnapshot,
      stretch,
      now,
      idx: atIdx,
      helped, // with the question at idx, before it was answered
      draft, // what is written on the stave so far for that question, as its editor's snapshot
      score,
      tally,
      missedQuestions,
      secondGoes,
      missedSecondGoes,
      skipped: [...skipped],
      label: sessionLabel,
      total: session.length,
    }, ctx.resumeStore);
  }

  nextQuestion();

  // Router calls this before navigating away: stop any open mic, remove the
  // document-level key listener so it can't outlive the view, and (for a
  // still-live session) reassure the learner their place was saved.
  return function teardown() {
    stopQuestion();
    if (sessionLive) showLeavingSavedCue();
  };

  // Empties the screen, after what its question left running is stopped.
  function clearScreen() {
    stopQuestion();
    stopQuestion = () => {};
    takes.silence(ctx);
    C.clear(main);
  }

  function nextQuestion() {
    if (idx >= session.length) return finish();
    const isResumed = resuming && idx === saved.idx;
    let helped = isResumed && !!saved.helped;
    let draft = (isResumed && saved.draft) || null;
    persistProgress(idx, helped, draft);
    clearScreen();
    const { topic, q, stretch: isStretch, secondGo: isSecondGo, learning: isLearning } = session[idx];
    let intro = null; // the lesson or note shown above a first meeting
    let withLesson = false; // whether any teaching has been on show with the question
    const clock = answerClock.start(ctx);
    stopQuestion = clock.stop;
    const dropIntro = () => { if (intro) intro.remove(); intro = null; };

    const view = C.el(`<div class="view"></div>`);

    const tag = isSecondGo ? "second go" : isStretch ? "stretch" : "";
    let progress = view.appendChild(C.progressRow("Question", idx, session.length));
    view.appendChild(C.el(`<div class="topic-label">${C.gradeLabel(topic.grade)} · ${topic.title}`
      + `${tag ? ` <span class="stretch-tag">${tag}</span>` : ""}</div>`));
    if (isSecondGo) view.appendChild(C.el(`<p class="muted text-small second-go-note">You missed this earlier. See if you can recall it now. This one doesn't count.</p>`));

    // A bare exam-style question is demoralising as an introduction, so the
    // first meeting teaches first: a written skill with its own short lesson,
    // anything else with its topic's reason. Later meetings leave it out, so
    // recall is still tested.
    const lesson = (topic.microLessons || {})[q.meta.objectiveId];
    const isNew = lesson ? newSkill(topic, q.meta.objectiveId) : topicUnseen(topic, q);
    const offersHelp = !isNew && !isSecondGo && isStuck(q) && !offeredHelp.has(q.meta.objectiveId);
    if (isNew || offersHelp) {
      if (offersHelp) {
        offeredHelp.add(q.meta.objectiveId);
        intro = C.el(`<div class="why-box new-topic-banner stuck-note" role="note"><p>This one keeps catching you out. Want to go over it first?</p></div>`);
      } else {
        intro = lesson
          ? microLesson.card(ctx, { lesson, title: objectiveTitle(topic, q), question: q, open: !!single || topic.grade >= settings.grade })
          : C.el(`<div class="why-box new-topic-banner" role="note"><p class="new-topic-why"><strong>New topic</strong>${topic.why ? " - " + topic.why : ""}</p></div>`);
      }
      const actions = C.el(`<div class="new-topic-actions"></div>`);
      const lessonBtn = lessonLink(topic, "Read the lesson first", { objectiveId: q.meta.objectiveId, play: false });
      if (lessonBtn) {
        lessonBtn.addEventListener("click", () => { withLesson = true; });
        actions.appendChild(lessonBtn);
      }
      if (lesson) actions.appendChild(C.button("Teach me step by step", () => ctx.router.navigate("teach", topic.id), { className: "ghost" }));
      actions.appendChild(C.button("Dismiss", dropIntro, { className: "ghost" }));
      intro.appendChild(actions);
      view.appendChild(intro);
      withLesson = isNew && intro.open !== false;
      intro.addEventListener("toggle", () => { withLesson = true; });
    }

    let slip = null; // what the first answer got wrong
    let missCounts = {}; // how often this miss's misconceptions have come up lately
    let asked;
    let answered = false;
    let assisted = false; // whether the first answer was given with help
    try {
      asked = question.mount(ctx, view, q, {
        point: lesson && lesson.point,
        introduce: (part) => {
          const notes = lesson ? introduceClefs(part, q.meta.objectiveId) : [];
          if (notes.length) withLesson = true;
          return notes;
        },
        helped,
        onHelp: () => { helped = true; if (!answered) persistProgress(idx, helped, draft); },
        draft,
        onDraft: (snapshot) => { draft = snapshot; if (!answered) persistProgress(idx, helped, draft); },
        onFirst: record,
        onHint: (hintEl) => {
          dropIntro();
          C.scrollToShow(hintEl, hintEl, answer.keep || prompt);
        },
        onDone: showAnswer,
        onWaiting: (waiting) => clock.hold(!waiting),
        onPart: (...part) => {
          if (part[0] > 0) dropIntro();
          const row = C.progressRow("Question", idx, session.length, part);
          progress.replaceWith(row);
          progress = row;
        },
      });
    } catch {
      // A question that cannot be shown is skipped rather than ending the session.
      skipped.add(idx);
      idx++;
      return nextQuestion();
    }
    const { mode, prompt, answers, answer } = asked;
    stopQuestion = () => { clock.stop(); asked.stop(); };

    main.appendChild(view);

    // Move focus to the question so keyboard/screen-reader users land on the
    // new content each time (the prior focus target was just cleared away).
    prompt.setAttribute("tabindex", "-1");
    C.focus(prompt, { preventScroll: true });
    C.scrollToTop();

    // Runs on the first answer only: getting there on a later try is still a miss.
    function record(kind, pickedBtn, scoreDetail, quality) {
      const correct = kind === "correct";
      answered = true;
      assisted = asked.assisted(typeof quality === "number");
      // `quality` (sung takes) grades a partial attempt; `choices` feeds the
      // guess guard so a lucky answer on a two-way question is treated warily.
      const answerRecord = { correct, responseMs: clock.elapsed(), untimed: withLesson || !!mode.untimed || !!q.lead || !!(q.buildTask && q.buildTask.untimed), assisted, now: ctx.now(),
        items: practiceItems.of(q), missedItems: practiceItems.missedIn(q, scoreDetail && scoreDetail.given),
        why: isSecondGo ? "second-go" : single ? "drill" : isStretch ? "stretch" : topic.aim || "session", form: q.meta.examForm || practiceItems.formOf(q) };
      if (mode.countsChoices && q.choices) answerRecord.choices = q.choices.length;
      if (typeof quality === "number") answerRecord.quality = quality;
      if (mode.unscoredConfidence != null && typeof quality !== "number") answerRecord.confidence = mode.unscoredConfidence;
      slip = question.slip(ctx, q, kind === "wrong" && pickedBtn ? pickedBtn._choice : null);
      if (isSecondGo) {
        ctx.store.logSecondGo(q.meta.objectiveId, answerRecord);
        if (!correct) missedSecondGoes.push(idx);
        return persistProgress(idx + 1);
      }
      const credit = correct ? (assisted ? 0.5 : 1) : 0;
      score += credit;
      if (movesGrade && !isLearning) answerRecord.grade = topic.grade;
      ctx.store.recordAnswer(q.meta.objectiveId, answerRecord);

      // Log a miss for the Progress view's "recent misses" review list.
      if (!correct) {
        const yourAnswer = mode.yourAnswer(kind, pickedBtn, scoreDetail);
        const correctAnswerText = mode.correctAnswer(q);
        const attempt = answer.attempt ? answer.attempt() : null;
        // Where the music is only in the editor, an attempt has it, or else it is kept as set.
        const staves = notation.staffSpecs(questionScope.answered(q)).concat(!attempt && answer.asked ? answer.asked() : []);
        missedQuestions.push({ idx, clef: questionScope.clefChosen(q), yourAnswer, correctAnswer: correctAnswerText, attempt, given: scoreDetail && scoreDetail.given });
        missCounts = ctx.store.recordMiss({
          topicId: topic.id,
          topicTitle: topic.title,
          objectiveId: q.meta.objectiveId,
          objectiveTitle: objectiveTitle(topic, q),
          grade: topic.grade,
          prompt: modes.stripTags(q.prompt, staves.length > 0) || "(notation-based question)",
          // A full score is too large to keep, so it is looked up again by its passage.
          ...(q.meta.type === "score" ? { excerpt: q.meta.excerpt, staves: [] } : { staves }),
          attempt,
          yourAnswer,
          correctAnswer: correctAnswerText,
          at: ctx.now(),
          misconceptions: slip.ids,
        });
        planSecondGo(idx);
      }

      const t = tally[topic.id] || (tally[topic.id] = { title: topic.title, grade: topic.grade, correct: 0, total: 0 });
      t.total++;
      t.correct += credit;
      persistProgress(idx + 1);
    }

    function showAnswer(kind, pickedBtn, scoreDetail, tries) {
      dropIntro();
      let slipHtml = slip.html;
      const repeated = slip.ids.map((id) => ctx.diagnose.repeatNote(id, missCounts[id] || 0)).filter(Boolean);
      if (repeated.length) slipHtml += `<p class="diag-repeat">${repeated.join(" ")}</p>`;

      const revealEl = question.reveal({ C, q, mode, prompt, answer, kind, tries, scoreDetail, slipHtml, lateNote: isSecondGo ? "" : "This still counts as a miss, so it will come back.",
        note: isSecondGo ? "Second goes don't count. The skill will come back on another day." : assisted && kind === "correct" ? "You had help to hear your line, so this earns half credit. The skill will come back for you to try without help." : "" });
      const skill = { objectiveId: q.meta.objectiveId };
      const links = [lessonLink(topic, "Read the lesson", skill), findLesson(topic.id) && digDeeper.button(ctx, topic, skill)];
      revealEl.append(...links.filter(Boolean));
      answers.appendChild(revealEl);
      const again = question.answeredRow(ctx, q);
      if (again) {
        again.style.marginTop = "12px";
        answers.appendChild(again);
      }

      const last = idx === session.length - 1;
      const next = C.button(last ? "Finish" : "Next", () => { idx++; nextQuestion(); });
      next.style.marginTop = "16px";
      answers.appendChild(next);
      if (q.extract) extractView.addCredit(C, answers, q.extract.credit);
      C.focus(next, { preventScroll: true });
      C.scrollToShow(revealEl, next, answer.keep || prompt);
    }
  }

  function finish() {
    sessionLive = false; // nothing left to protect - the leaving cue would be noise here
    ctx.quizResume.clear(ctx.resumeStore);
    // Any completed session of a few questions counts toward the daily streak,
    // aural and single-topic ones included — recordSessionDay is idempotent per
    // day, so it can't be farmed by replaying.
    const first = session.length >= 5 && ctx.store.recordSessionDay(ctx.now());
    clearScreen();
    const st = ctx.store.get();
    const streakLine = `${icons.streakIconHtml()} ${C.escapeHtml(st.streak)}-day streak` + (first ? " (counted today)" : "");

    const view = C.el(`<div class="view"></div>`);
    /** @type {{ card?: HTMLElement, change?: string, announce?: string }} */
    const grading = (movesGrade && (autoGrade.on(ctx)
      ? autoGrade.afterSession(ctx, session.filter((p) => p.stretch).length)
      : gradeSuggestion.afterSession(ctx))) || {};
    const promoted = grading.change === "up";
    if (promoted) view.appendChild(grading.card);
    const titleTag = promoted ? "h2" : "h1";
    const counted = session.length - secondGoes.length;
    const verdict = finishVerdict(score, counted);
    const finishCard = view.appendChild(C.el(`
        <div class="card finish-card">
          <div class="finish-score"><b>${score}</b><span>/ ${counted}</span></div>
          <${titleTag} style="margin:6px 0 2px" tabindex="-1">${verdict.title}</${titleTag}>
          <p class="finish-note">${verdict.note}</p>
          ${secondGoes.length ? `<p class="muted text-small">${secondGoes.length === 1 ? "The second go is" : "Second goes are"} left out of your score.</p>` : ""}
          <p class="muted" style="margin:0">${streakLine}</p>
        </div>`));
    const review = missedQuestions.length ? missReview() : null;
    if (review) {
      const n = missedQuestions.length;
      finishCard.appendChild(C.button(`Review the ${n === 1 ? "question" : n + " questions"} you missed`, () => {
        C.focus(review.querySelector("h2"));
      }, { className: "ghost finish-review-link" }));
    }

    // Scores by topic, unless they would only repeat the total or the list of misses.
    const rows = Object.values(tally).sort((a, b) => a.grade - b.grade || a.title.localeCompare(b.title));
    if (rows.length > 1 && rows.some((r) => r.total > 1)) {
      const card = C.el(`<div class="card"><h2 class="card-title">By topic</h2></div>`);
      const list = C.el(`<div class="breakdown"></div>`);
      rows.forEach((r) => list.appendChild(C.scoreRow(r.title, r.correct, r.total)));
      card.appendChild(list);
      view.appendChild(card);
    }

    const stuck = stuckCard();
    if (stuck) finishCard.after(stuck);

    if (review) view.appendChild(review);

    const missed = new Set(missedQuestions.map((m) => m.idx).concat(missedSecondGoes));
    const answered = session.map((pick, i) => ({ ...pick, correct: !missed.has(i) })).filter((_, i) => !skipped.has(i));
    const tune = score >= counted / 2 && momentStaves.session(ctx, answered.map((pick) => pick.correct));
    if (tune) {
      finishCard.classList.toggle("moment", !promoted);
      finishCard.prepend(tune);
    }
    if (tune || promoted) momentStaves.cadence(ctx);
    const encore = encoreCard.card(ctx, answered.filter((pick) => !pick.secondGo), ctx.rng.create(`encore-${rng.seed}`));
    if (encore) view.appendChild(encore);

    if (movesGrade) {
      const intro = !promoted && score < counted / 2 && gradeIntro.unfinishedCard(ctx);
      if (intro) finishCard.after(intro);
      // A change of grade, made or offered, comes straight after the score; progress towards one can wait.
      if (grading.change && !promoted) finishCard.after(grading.card);
      else if (grading.card && !promoted) view.appendChild(grading.card);
    }

    const row = C.el(`<div style="display:flex;gap:10px;flex-wrap:wrap"></div>`);
    row.appendChild(C.button("Practise again", () => ctx.router.navigate("quiz", single ? { single } : scheduled)));
    row.appendChild(C.button("Back home", () => ctx.router.navigate("home"), { className: "ghost" }));
    view.appendChild(row);
    main.appendChild(view);
    C.scrollToTop();
    C.focus(view.querySelector("h1"), { preventScroll: true });
    C.announce(`${grading.announce ? `${grading.announce} ` : ""}Session complete. You scored ${score} out of ${counted}.`, true);
  }

  // The skills missed in this session that keep being missed, each with its lesson and any
  // easier skill to practise first. Null if there are none.
  function stuckCard() {
    const found = new Map(missedQuestions.map((m) => session[m.idx]).filter(({ q }) => isStuck(q)).map((pick) => [pick.q.meta.objectiveId, pick]));
    const rows = [...found].flatMap(([objectiveId, { topic, q }]) => {
      const lesson = ctx.topics.locate(ctx.content, topic.id);
      const unit = lesson && ctx.session.objectiveUnit(lesson.topic, objectiveId);
      return unit ? [{ title: objectiveTitle(topic, q), lesson, easier: ctx.session.easierUnit(ctx.content, unit, ctx.store.srsMap()) }] : [];
    });
    if (!rows.length) return null;
    const [these, each] = rows.length === 1 ? ["this skill", "it"] : ["these skills", "each one"];
    const easier = rows.some((row) => row.easier) ? ", or some practice on something easier," : "";
    const card = C.el(`<section class="card stuck-card" aria-labelledby="stuck-heading">
      <h2 class="card-title" id="stuck-heading">Worth going over</h2>
      <p class="muted text-small">You've missed ${these} on several days now. A look at the lesson${easier} may help more than another try.
        Practice will usually leave a day between tries until you get ${each} right on another day.</p></section>`);
    rows.forEach((row) => card.append(C.el(`<h3 class="stuck-skill">${row.title}</h3>`), studyLinks.row(ctx, row.lesson, row.easier)));
    return card;
  }

  // Every missed question as it was asked, with the learner's answer (their
  // staff too, for a written one) and the correct one, and a way to drill its skill.
  function missReview() {
    const card = C.el(`<section class="card miss-review" aria-labelledby="miss-review-heading">`
      + `<h2 class="card-title" id="miss-review-heading" tabindex="-1">Questions you missed</h2>`
      + `<p class="muted text-small">These skills will come back in your next few sessions.</p></section>`);
    // A session on one skill is drilled again by its own button.
    const oneSkill = new Set(questionsNow().map((q) => q.meta.objectiveId)).size === 1;
    missedQuestions.forEach((m) => {
      const { topic, q } = session[m.idx];
      const grade = C.gradeLabel(topic.grade);
      const title = objectiveTitle(topic, q);
      const row = card.appendChild(C.el(`<div class="miss-row miss-review-row"></div>`));
      const item = row.appendChild(C.el(`<details class="miss-review-item"><summary>Question ${m.idx + 1} · ${grade} · ${title}</summary></details>`));
      // Filled on first opening, so closed items draw no staves.
      item.addEventListener("toggle", () => {
        if (!item.open || item.querySelector(".miss-review-body")) return;
        const body = C.el(`<div class="miss-review-body"></div>`);
        const asked = body.appendChild(question.promptEl(C, Object.assign({}, q, { prompt: questionScope.answered(q) })));
        if (q.rings) {
          rings.show(asked, q.rings);
          body.appendChild(rings.key(C, q.rings));
        }
        const sound = question.soundRow(ctx, q);
        if (sound) body.appendChild(sound);
        if (q.extract && Array.isArray(m.given)) {
          q.extract.parts.forEach((part, k) => body.appendChild(extractView.answerLine(C, {
            showing: rings.showButton(C, asked, part.rings, `part ${k + 1}`),
            ask: `<b>${k + 1}.</b> ${part.prompt}`,
            right: m.given[k] === part.answer,
            yours: modes.pickHtml(C, m.given[k] == null ? modes.IDK_TEXT : m.given[k], part.choices),
            answer: modes.choiceHtml(part.answer),
            why: part.explanation,
          })));
        } else {
          body.appendChild(C.el(`<p class="miss-answers">You said: <b>${C.escapeHtml(m.yourAnswer)}</b></p>`));
          if (m.attempt) body.appendChild(C.attemptStaff(m.attempt, m.yourAnswer));
          body.appendChild(C.el(`<p class="miss-answers">Correct: <b>${C.escapeHtml(m.correctAnswer)}</b></p>`));
        }
        if (q.explanation) body.appendChild(C.el(`<div class="why-line">${q.explanation}</div>`));
        if (q.extract && q.extract.review) body.appendChild(C.el(modes.selfReview(q.extract.review)));
        if (q.extract) extractView.addCredit(C, body, q.extract.credit);
        item.appendChild(body);
      });
      const unit = ctx.session.unitFor(ctx.content, { topicId: topic.id, objectiveId: q.meta.objectiveId });
      if (unit && !oneSkill) {
        row.appendChild(C.button("Drill again", () => ctx.router.navigate("quiz", { single: unit }),
          { className: "ghost", ariaLabel: `Drill again: ${title}` }));
      }
    });
    return card;
  }

  function unseen(objectiveId) {
    return srs.evidence(ctx.store.cardFor(objectiveId)) === 0;
  }
  function isStuck(q) {
    return srs.isStuck(ctx.store.cardFor(q.meta.objectiveId));
  }
  function newSkill(topic, objectiveId) {
    return unseen(objectiveId) && !teach.isTaught(ctx.content, topic, objectiveId, ctx.store.get().taught);
  }
  function topicUnseen(topic, q) {
    return (topic.objectives || []).map((o) => o.id).concat(q.meta.objectiveId).every(unseen);
  }
  function objectiveTitle(topic, q) {
    const objective = (topic.objectives || []).find((o) => o.id === q.meta.objectiveId);
    return (objective || topic).title;
  }
}

// A heading and a line for the summary that match how the session went.
function finishVerdict(score, total) {
  const ratio = total ? score / total : 0;
  if (ratio === 1) return { title: "Full marks", note: "Every answer right." };
  if (ratio >= 0.8) return { title: "Strong session", note: "Most of these were right." };
  if (ratio >= 0.5) return { title: "Getting there", note: "Some of these were right and some need more work." };
  return { title: "A tough session", note: "Most of these need more work, which is what practice is for." };
}

const api = { render, isValidSnapshot };

export default api;
