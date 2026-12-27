// @vitest-environment jsdom
import { readyPiano } from "./stand-in.js";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { answerCurrent, buttonByText, drill as drillSkill, finishSession, openProgressBars, openQuestion } from "./app-harness.js";
import { cardStates } from "./srs-fixtures.js";

const { app } = globalThis.MTT;

function testQuestion(question, objectiveId = "test.dom") {
  question.meta = Object.assign({}, question.meta, {
    objectiveId,
    taskKind: "recognise",
    strand: "notation",
    difficulty: 1,
  });
  return question;
}

function scaffold() {
  document.body.innerHTML = `
    <a class="skip-link" href="#main">Skip to content</a>
    <header class="appbar">
      <nav class="tabs">
        <button type="button" data-tab="home" class="active">Home</button>
        <button type="button" data-tab="learn">Learn</button>
        <button type="button" data-tab="explore">Why</button>
        <button type="button" data-tab="play">Playground</button>
        <button type="button" data-tab="progress" data-routes="placement">Progress</button>
      </nav>
      <select id="grade-select"></select>
      <span id="streak">0</span>
      <input type="checkbox" id="sound-toggle" checked>
      <input type="checkbox" id="auto-grade-toggle" checked>
      <button id="theme-toggle" type="button">🌗</button>
      <select id="session-length-select">
        <option value="5">5</option>
        <option value="10">10</option>
        <option value="20">20</option>
      </select>
    </header>
    <main id="main" tabindex="-1"></main>`;
}

function fakeStore(seedState) {
  const m = new Map();
  if (seedState) m.set("mtt.v1", JSON.stringify(seedState));
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
  };
}

// A returning learner (grade already chosen) so the normal home renders rather
// than the first-run onboarding picker.
const RETURNING = { stateVersion: 2, srs: {}, settings: { grade: 4, gradeChosen: true, sound: true, theme: "system" } };

const NOW = 1700000000000;

let instance;
beforeEach(() => {
  window.location.hash = ""; // start each test from a clean URL
  localStorage.removeItem(globalThis.MTT.quizResume.KEY);
  scaffold();
  instance = app.boot({ document, storage: fakeStore(RETURNING), now: () => NOW, seed: "dom-seed" });
});

describe("DOM - boot & navigation", () => {
  it("renders the home view and populates the grade selector", () => {
    const h1 = document.querySelector("#main h1");
    expect(h1).toBeTruthy();
    expect(h1.textContent).toBe("Today’s practice");
    expect(document.querySelectorAll("#grade-select option").length).toBe(8);
  });

  it("navigates between tabs", () => {
    document.querySelector('[data-tab="play"]').click();
    expect(document.querySelector("#main h1").textContent).toMatch(/Playground/);
    document.querySelector('[data-tab="learn"]').click();
    expect(document.querySelector("#main h1").textContent).toMatch(/Theory lessons/);
  });

  it("ignores clicks on the already-active top-level tab", () => {
    document.querySelector('[data-tab="learn"]').click();
    const firstCard = document.querySelector("#main .grid button");
    document.querySelector('[data-tab="learn"]').click();
    expect(document.querySelector("#main .grid button")).toBe(firstCard);
  });

  it("opens the current grade in the Aural curriculum", () => {
    instance.router.navigate("aural");
    expect(document.querySelector(".curriculum-results .learn-grade-heading h2").textContent)
      .toBe(`Grade ${RETURNING.settings.grade}`);
    expect(document.querySelector(`[data-curriculum-grade="${RETURNING.settings.grade}"]`).getAttribute("aria-pressed"))
      .toBe("true");
  });

  it("shows objective-level aural progress from SRS data", () => {
    const auralSeeded = {
      stateVersion: 3,
      totalAnswered: 4,
      settings: { grade: 4, gradeChosen: true, sound: true, theme: "system" },
      srs: {
        // 3 correct answers from 4 attempts => 75% accuracy chip for this topic.
        "aural-rhythm.clap-metre.perform.g4": { box: 3, seen: 4, correct: 3, streak: 1, lapses: 1, avgMs: 1200, lastSeen: 0, dueAt: 0 },
      },
    };
    scaffold();
    const inst = app.boot({ document, storage: fakeStore(auralSeeded), now: () => NOW, seed: "aural-chip" });
    inst.router.navigate("aural");
    const chips = [...document.querySelectorAll("#main .curriculum-progress")].map((c) => c.textContent.trim());
    const timeSigCard = [...document.querySelectorAll("#main .curriculum-topic-card")]
      .find((c) => /time signature & rhythm/i.test(c.textContent));
    expect(chips).toContain("1 skill due");
    expect(chips).toContain("New");
    expect(timeSigCard).toBeTruthy();
    expect(timeSigCard.querySelector(".curriculum-progress").textContent.trim()).toBe("1 skill due");
  });
});

describe("DOM - quiz flow & feedback", () => {
  it("renders a question with choices and reveals feedback on an answer", () => {
    const terms = instance.ctx.content.grades[3].topics.find((t) => t.id === "g4-terms");
    instance.router.navigate("quiz", { single: terms });
    expect(document.querySelector(".quiz-prompt")).toBeTruthy();
    const choices = [...document.querySelectorAll(".choice")];
    expect(choices.length).toBeGreaterThanOrEqual(2);
    expect(choices.every((c) => c.tagName === "BUTTON")).toBe(true);

    const before = instance.store.get().totalAnswered;
    // A wrong choice may earn another try first.
    const reveal = () => document.querySelector(".reveal");
    choices.forEach((c) => { if (!reveal()) c.click(); });

    expect(reveal()).toBeTruthy();
    // The correct choice is always highlighted after answering.
    expect(document.querySelector(".choice.correct")).toBeTruthy();
    // The answer was recorded.
    expect(instance.store.get().totalAnswered).toBe(before + 1);
    // A Next/Finish control appears and receives focus.
    const next = [...document.querySelectorAll("#main .btn")].pop();
    expect(next.textContent).toMatch(/Next|Finish/);
  });

  it("cancels in-flight question audio before replaying it", () => {
    const baseTopic = instance.ctx.content.grades[0].topics[0];
    const events = [];
    const fixedTopic = Object.assign({}, baseTopic, {
      questions: () => testQuestion({
        prompt: "Listen",
        choices: ["A", "B"],
        answer: "A",
        audio: () => { events.push("play"); },
      }),
    });
    const realCancel = instance.ctx.audio.cancel;
    instance.ctx.audio.cancel = () => { events.push("cancel"); };

    try {
      instance.router.navigate("quiz", { single: fixedTopic });
      expect(events.slice(-2)).toEqual(["cancel", "play"]);
      document.querySelector(".audio-btn").click();
      expect(events.slice(-2)).toEqual(["cancel", "play"]);
    } finally {
      instance.ctx.audio.cancel = realCancel;
    }
  });

  it("falls back to the Learn page when no explainer is available", () => {
    const lessonTopic = instance.ctx.content.grades[0].topics.find((t) => t.id === "g1-triad");
    instance.router.navigate("quiz", { single: lessonTopic });
    answerCurrent();
    const dig = document.querySelector(".dig-deeper");
    expect(dig).toBeTruthy();
    dig.click();
    expect(instance.router.getCurrent()).toBe("learn");
    expect(document.querySelector("#main h1").textContent).toMatch(/tonic triad/i);
  });

  it("plays through a whole session and records the day's streak", () => {
    instance.router.navigate("quiz");
    finishSession();
    expect(document.querySelector(".finish-card h1").textContent).toMatch(/^(Full marks|Strong session|Getting there|A tough session)$/);
    expect(instance.store.get().totalAnswered).toBe(10);
    expect(instance.store.get().streak).toBe(1); // first session today
    expect(document.getElementById("streak").textContent.trim()).toBe("1");
  });

  it("scores each topic only when one was asked more than once", () => {
    const g1 = instance.ctx.content.grades[0].topics.filter((t) => typeof t.questions === "function");
    const headings = () => [...document.querySelectorAll("#main h2")].map((h) => h.textContent);
    const drill = (single) => { instance.router.navigate("quiz", { single }); finishSession(); };
    drill(g1.slice(0, 2));
    expect(headings()).toContain("By topic");
    drill(g1[0]);
    expect(headings()).not.toContain("By topic");
  });

  it("names a weak session plainly and lists every missed question for review", () => {
    instance.router.navigate("quiz");
    for (let guard = 0; guard < 60 && !document.querySelector("#main .finish-card"); guard++) {
      document.querySelector("#main .idk-btn:not(:disabled)").click();
      [...document.querySelectorAll("#main .btn")].pop().click();
    }
    expect(document.querySelector(".finish-card h1").textContent).toBe("A tough session");
    expect(document.querySelectorAll(".miss-review-item").length).toBe(10);
    const review = buttonByText(/Review the 10 questions you missed/);
    review.click();
    expect(document.activeElement).toBe(document.getElementById("miss-review-heading"));
  });
});

describe("DOM - quiz session resume", () => {
  it("persists progress across a simulated refresh and resumes into the exact same session", () => {
    instance.router.navigate("quiz");
    expect(document.querySelector(".progress-count").textContent).toBe("1 / 10");

    answerCurrent();
    [...document.querySelectorAll("#main .btn")].pop().click();
    expect(document.querySelector(".progress-count").textContent).toBe("2 / 10");
    const q2PromptBeforeRefresh = document.querySelector(".quiz-prompt").innerHTML;

    // Simulate a refresh: a fresh boot reusing the persisted localStorage state
    // (as a real reload would) and the same stored snapshot, but a DIFFERENT app
    // seed - proving resume replays the session's own saved seed, not this one.
    scaffold();
    const reloaded = app.boot({ document, storage: fakeStore(instance.store.get()), now: () => NOW, seed: "different-seed" });

    expect(reloaded.router.getCurrent()).toBe("home"); // quiz is never restored directly on refresh
    expect(document.querySelector("#main").textContent).toMatch(/Resume your session/);
    expect(document.querySelector("#main").textContent).toMatch(/question 2 of 10/);

    const resumeBtn = [...document.querySelectorAll("#main button")].find((b) => b.textContent === "Resume");
    resumeBtn.click();

    expect(reloaded.router.getCurrent()).toBe("quiz");
    expect(document.querySelector(".progress-count").textContent).toBe("2 / 10");
    expect(document.querySelector(".quiz-prompt").innerHTML).toBe(q2PromptBeforeRefresh);
  });

  it("resumes a single-topic session for the same topic, seed included", () => {
    const topic = instance.ctx.content.grades[0].topics[0];
    instance.router.navigate("quiz", { single: topic });
    answerCurrent();
    [...document.querySelectorAll("#main .btn")].pop().click();

    scaffold();
    app.boot({ document, storage: fakeStore(instance.store.get()), now: () => NOW, seed: "different-seed-2" });
    const resumeBtn = [...document.querySelectorAll("#main button")].find((b) => b.textContent === "Resume");
    expect(resumeBtn).toBeTruthy();
    resumeBtn.click();
    expect(document.querySelector(".topic-label").textContent).toMatch(topic.title);
    expect(document.querySelector(".progress-count").textContent).toBe("2 / 10");
  });

  it("offers no resume banner, and back-navigation mid-session still shows one", () => {
    instance.router.navigate("home");
    expect(document.querySelector("#main").textContent).not.toMatch(/Resume your session/);

    instance.router.navigate("quiz");
    answerCurrent();
    [...document.querySelectorAll("#main .btn")].pop().click();
    instance.router.navigate("home"); // e.g. browser Back, mid-session
    expect(document.querySelector("#main").textContent).toMatch(/Resume your session/);
  });

  it("discarding the banner clears the snapshot for good", () => {
    instance.router.navigate("quiz");
    answerCurrent();
    [...document.querySelectorAll("#main .btn")].pop().click();
    instance.router.navigate("home");

    const discardBtn = [...document.querySelectorAll("#main button")].find((b) => b.textContent === "Discard");
    discardBtn.click();
    expect(document.querySelector("#main").textContent).not.toMatch(/Resume your session/);

    instance.router.navigate("learn");
    instance.router.navigate("home"); // re-render from scratch, not just the removed DOM node
    expect(document.querySelector("#main").textContent).not.toMatch(/Resume your session/);
  });

  it("clears the resume snapshot once a session finishes normally", () => {
    instance.router.navigate("quiz");
    finishSession();
    instance.router.navigate("home");
    expect(document.querySelector("#main").textContent).not.toMatch(/Resume your session/);
  });
});

describe("DOM - grade change mid-quiz (issue #46)", () => {
  it("declining the confirmation leaves the running quiz and its resume snapshot untouched", () => {
    instance.router.navigate("quiz");
    answerCurrent();
    [...document.querySelectorAll("#main .btn")].pop().click();
    expect(document.querySelector(".progress-count").textContent).toBe("2 / 10");

    const sel = document.getElementById("grade-select");
    sel.value = "2";
    const origConfirm = window.confirm;
    window.confirm = () => false;
    try {
      sel.dispatchEvent(new window.Event("change"));
    } finally {
      window.confirm = origConfirm;
    }

    expect(instance.store.settings().grade).toBe(4); // unchanged
    expect(sel.value).toBe("4"); // the dropdown reverts too
    expect(instance.router.getCurrent()).toBe("quiz"); // never re-rendered
    expect(document.querySelector(".progress-count").textContent).toBe("2 / 10");

    const saved = instance.ctx.quizResume.load(instance.ctx.resumeStore);
    expect(saved).toBeTruthy();
    expect(saved.idx).toBe(1); // the original session's snapshot survives
  });

  it("confirming ends the session and starts a fresh one for the new grade", () => {
    instance.router.navigate("quiz");
    answerCurrent();
    [...document.querySelectorAll("#main .btn")].pop().click();
    expect(document.querySelector(".progress-count").textContent).toBe("2 / 10");

    const sel = document.getElementById("grade-select");
    sel.value = "2";
    const origConfirm = window.confirm;
    window.confirm = () => true;
    try {
      sel.dispatchEvent(new window.Event("change"));
    } finally {
      window.confirm = origConfirm;
    }

    expect(instance.store.settings().grade).toBe(2);
    expect(instance.router.getCurrent()).toBe("quiz");
    expect(document.querySelector(".progress-count").textContent).toBe("1 / 10"); // a fresh session

    const saved = instance.ctx.quizResume.load(instance.ctx.resumeStore);
    expect(saved.settings.grade).toBe(2); // the new session's own snapshot
  });

  it("grade changes outside the quiz proceed without asking", () => {
    instance.router.navigate("home");
    const sel = document.getElementById("grade-select");
    sel.value = "3";
    let confirmCalled = false;
    const origConfirm = window.confirm;
    window.confirm = () => { confirmCalled = true; return true; };
    try {
      sel.dispatchEvent(new window.Event("change"));
    } finally {
      window.confirm = origConfirm;
    }
    expect(confirmCalled).toBe(false);
    expect(instance.store.settings().grade).toBe(3);
  });
});

describe("DOM - first meetings", () => {
  const card = () => document.querySelector("#main .micro-lesson");
  const topicById = (id) => instance.ctx.topics.find(instance.ctx.content, id);
  const drill = (...skill) => drillSkill(instance, ...skill);

  it("teaches the skill being asked, with a stave, a lesson link and a way to dismiss it", () => {
    drill("g1-keys", "intervals.number.g1");
    expect(card().open).toBe(true);
    expect(card().querySelector("summary").textContent).toMatch(/New skill - Count intervals by number/);
    expect(card().querySelector(".micro-point").innerHTML).toBe(topicById("g1-keys").microLessons["intervals.number.g1"].point);
    expect(card().querySelector(".lesson-example")).toBeTruthy();
    expect(card().querySelector(".dig-deeper").textContent).toMatch(/Read the lesson first/);

    buttonByText(/^Dismiss$/).click();
    expect(card()).toBeFalsy();
    answerCurrent();
    expect(document.querySelector(".reveal")).toBeTruthy();
  });

  it("teaches each skill of a topic once", () => {
    instance.router.navigate("quiz", { single: topicById("g1-keys") });
    const met = new Set();
    finishSession(() => {
      if (card()) {
        const title = card().querySelector("summary").textContent;
        expect(met.has(title)).toBe(false);
        met.add(title);
      }
    });
    expect(met.size).toBeGreaterThan(1);
  });

  it("falls back to the Learn page link when the topic has no explainer", () => {
    drill("g1-triad", "harmony.tonic-triad.identify.g1");
    expect(card().querySelector(".dig-deeper").textContent).toMatch(/Read the lesson first: The tonic triad/);
  });

  const TENOR = /New clef - The tenor clef is centred on middle C, the fourth line up/;
  const clefNotes = () => [...document.querySelectorAll("#main .new-clef")].map((p) => p.textContent);

  it("introduces a clef not taught yet, once, whatever skill it comes up in", () => {
    drill("g5-key-id", "keys.signature.construct.g5");
    let met = 0;
    finishSession(() => { met += clefNotes().filter((t) => TENOR.test(t)).length; });
    expect(met).toBe(1);
  });

  it("does not introduce a clef once any skill in its topic has been practised", () => {
    ["notation.clefs.octave-rewrite", "notation.note.construct.alto"].forEach((id) => instance.store.recordAnswer(id, { correct: true }));
    drill("g5-key-id", "keys.signature.construct.g5");
    finishSession(() => expect(clefNotes()).toEqual([]));
  });

  it("shows the new clef, not a familiar one, with the skill that teaches it", () => {
    drill("g5-clefs", "notation.clefs.four");
    expect(JSON.parse(card().querySelector(".lesson-example .staff").dataset.staff).clef).toBe("tenor");
    expect(clefNotes().some((t) => TENOR.test(t))).toBe(false);
  });

  it("does not teach a skill that already has recorded attempts", () => {
    instance.store.recordAnswer("intervals.number.g1", { correct: true });
    drill("g1-keys", "intervals.number.g1");
    expect(card()).toBeFalsy();
  });

  it("folds away skills below the working grade in a scheduled session, drawing no stave until opened", () => {
    instance.router.navigate("quiz");
    const seen = { below: 0, at: 0 };
    finishSession(() => {
      const grade = Number(/Grade (\d)/.exec(document.querySelector("#main .topic-label").textContent)[1]);
      const below = grade < instance.store.settings().grade;
      if (card()) {
        seen[below ? "below" : "at"]++;
        expect(card().open).toBe(!below);
        if (below) expect(card().querySelector(".staff")).toBeFalsy();
      }
    });
    expect(seen.below).toBeGreaterThan(0);
    expect(seen.at).toBeGreaterThan(0);
  });

  it("introduces an aural topic with its reason, once", () => {
    const topic = instance.ctx.content.auralGrades[1].topics[0];
    instance.router.navigate("quiz", { single: topic });
    expect(card()).toBeFalsy();
    expect(document.querySelector(".new-topic-banner").textContent).toMatch(/New topic/);
    answerCurrent();
    [...document.querySelectorAll("#main .btn")].pop().click();
    expect(document.querySelector(".new-topic-banner")).toBeFalsy();
  });
});

describe("DOM - settings", () => {
  it("changing grade persists and re-renders", () => {
    const sel = document.getElementById("grade-select");
    sel.value = "2";
    sel.dispatchEvent(new window.Event("change"));
    expect(instance.store.settings().grade).toBe(2);
  });

  it("toggling sound updates state", () => {
    const t = document.getElementById("sound-toggle");
    t.checked = false;
    t.dispatchEvent(new window.Event("change"));
    expect(instance.store.settings().sound).toBe(false);
  });

  it("toggling automatic grading updates state", () => {
    const t = document.getElementById("auto-grade-toggle");
    expect(t.checked).toBe(true);
    t.checked = false;
    t.dispatchEvent(new window.Event("change"));
    expect(instance.store.settings().autoGrade).toBe(false);
  });

  it("the theme toggle cycles and persists the theme + sets data-theme", () => {
    const t = document.getElementById("theme-toggle");
    t.click(); // system -> light
    expect(instance.store.settings().theme).toBe("light");
    expect(document.documentElement.getAttribute("data-theme")).toBe("light");
    t.click(); // light -> dark
    expect(instance.store.settings().theme).toBe("dark");
    expect(document.documentElement.getAttribute("data-theme")).toBe("dark");
  });

  it("changing session length persists and changes the built session size", () => {
    const sel = document.getElementById("session-length-select");
    sel.value = "20";
    sel.dispatchEvent(new window.Event("change"));
    expect(instance.store.settings().sessionLength).toBe(20);
    instance.router.navigate("quiz");
    expect(document.querySelector(".progress-count").textContent).toBe("1 / 20");
  });
});

describe("DOM - data settings", () => {
  it("keeps advanced save controls off Home and shows only a concise status", () => {
    expect(document.querySelector(".home-data-status")).toBeTruthy();
    expect(document.querySelector("#home-data-title").textContent).toMatch(/Saved|sync|auto-save/i);
    expect(document.querySelector("#pat-input")).toBeFalsy();
    expect(document.querySelector("#backup")).toBeFalsy();
  });

  it("opens the complete Data page from the Home status line", () => {
    document.querySelector("#manage-data").click();

    expect(instance.router.getCurrent()).toBe("data");
    expect(document.querySelector("#main h1").textContent).toBe("Your data");
    expect(document.querySelector("#file-link-area")).toBeTruthy();
    expect(document.querySelector("#github-sync-area")).toBeTruthy();
    expect(document.querySelector("#backup")).toBeTruthy();
    expect(document.querySelector("#restore")).toBeTruthy();
    expect(document.querySelector("#reset")).toBeTruthy();
  });

  it("offers the answer log on the Data page, off to start with", () => {
    instance.router.navigate("data");
    const box = document.querySelector("#log-answers");
    const note = document.querySelector("#answer-log-note");
    expect(note.closest("details")).toBeNull();
    expect(note.textContent).toMatch(/GitHub if you sync.*not from backups/);
    expect(box.checked).toBe(false);
    box.click();
    expect(instance.store.settings().logAnswers).toBe(true);
    box.click();
    expect(instance.store.settings().logAnswers).toBe(false);
  });

  it("explains GitHub scope, token storage and the trusted-origin boundary before connection", () => {
    instance.ctx.gist = {
      isConnected: () => false,
      isUndecided: () => false,
      getStatus: () => ({ connected: false, gistId: null, credentialStorage: null }),
    };
    instance.router.navigate("data");

    const setup = document.querySelector("#github-sync-area details");
    expect(setup.open).toBe(false);
    expect(setup.contains(document.querySelector("#pat-input"))).toBe(true);
    const text = setup.textContent;
    expect(text).toMatch(/every Gist in your account/);
    expect(text).toMatch(/local storage/);
    expect(text).toMatch(/site's origin/);
    expect(text).toMatch(/not included in backup files/);
    expect(document.querySelector("#pat-input").type).toBe("password");
  });

  it("disconnects locally and gives a direct route to revoke the token on GitHub", () => {
    const disconnect = vi.fn();
    let connected = true;
    instance.ctx.gist = {
      isConnected: () => connected,
      isUndecided: () => false,
      disconnect: () => { connected = false; disconnect(); },
      push: vi.fn(),
      getStatus: () => ({ connected, lastSuccess: null, error: null, authError: false }),
    };
    instance.router.navigate("data");

    const revoke = [...document.querySelectorAll("#github-sync-area a")]
      .find((link) => /delete the Motif token/i.test(link.textContent));
    expect(revoke.href).toMatch(/github\.com\/settings\/tokens/);
    const button = [...document.querySelectorAll("#github-sync-area button")]
      .find((candidate) => /Disconnect this device/.test(candidate.textContent));
    button.click();
    expect(disconnect).toHaveBeenCalledOnce();
    expect(document.querySelector("#pat-input")).toBeTruthy();
  });

  it("opens the setup, ready for a token, when the last one was rejected", () => {
    let connected = true;
    instance.ctx.gist = {
      isConnected: () => connected,
      isUndecided: () => false,
      disconnect: () => { connected = false; },
      getStatus: () => ({ connected, lastSuccess: null, error: "Token rejected.", authError: true }),
    };
    instance.router.navigate("data");
    expect(document.querySelector("#github-sync-area").textContent).not.toMatch(/Syncing automatically/);
    [...document.querySelectorAll("#github-sync-area button")].find((b) => /new token/.test(b.textContent)).click();
    expect(document.querySelector("#github-sync-area details").open).toBe(true);
    expect(document.activeElement.textContent).toBe("Set up GitHub sync");
  });
});

describe("DOM - first-run onboarding", () => {
  it("shows a grade picker when no grade has been chosen, and proceeds on pick", () => {
    scaffold();
    const inst = app.boot({ document, storage: fakeStore(), now: () => NOW, seed: "ob" });
    expect(document.querySelector("#main").textContent).toMatch(/What grade are you working towards/);
    const picks = [...document.querySelectorAll(".grade-pick")];
    expect(picks.length).toBe(8);
    picks[2].click(); // Grade 3
    expect(inst.store.settings().grade).toBe(3);
    expect(inst.store.settings().gradeChosen).toBe(true);
    // Picking a grade navigates to the home dashboard, ready to start practice.
    expect(document.querySelector(".grade-pick")).toBeFalsy(); // onboarding picker gone
    expect(document.querySelector("button")).toBeTruthy(); // home view rendered (has Start button)
  });

  it("shows a stave to press, drawn by the notation code", () => {
    scaffold();
    app.boot({ document, storage: fakeStore(), now: () => NOW, seed: "ob-motif" });
    expect(document.querySelector(".onboarding-copy .playable-staff .staff[data-staff]")).toBeTruthy();
  });

  it("keeps the manual grade picker working when the placement CTA is present", () => {
    scaffold();
    const inst = app.boot({ document, storage: fakeStore(), now: () => NOW, seed: "ob-manual" });
    expect(document.querySelector("#placement-cta button")).toBeTruthy(); // optional placement offered
    [...document.querySelectorAll(".grade-pick")][4].click(); // Grade 5, manual override
    expect(inst.store.settings().grade).toBe(5);
    expect(inst.store.settings().gradeChosen).toBe(true);
    expect(document.querySelector(".grade-pick")).toBeFalsy(); // proceeded past onboarding
  });

  // Answer the placement, clicking through until the suggestion screen appears.
  function runPlacement() {
    document.querySelector("#placement-cta button").click();
    expect(document.querySelector(".placement-view")).toBeTruthy();
    for (let i = 0; i < 40 && !document.querySelector(".placement-result"); i++) {
      const choice = document.querySelector("#main .choice") || document.querySelector("#main .placement-skip");
      if (!choice) break;
      choice.click(); // reveal
      [...document.querySelectorAll("#main .btn")].pop().click(); // Next
    }
  }

  it("takes the level check, suggests a grade, and seeds the SRS map", () => {
    scaffold();
    const inst = app.boot({ document, storage: fakeStore(), now: () => NOW, seed: "place-run" });
    runPlacement();

    const heading = document.querySelector(".placement-result h1");
    expect(heading).toBeTruthy();
    expect(heading.textContent).toMatch(/We suggest practising at Grade [1-8]/);

    // Placement answers were recorded honestly, seeding the SRS map.
    expect(inst.store.get().totalAnswered).toBeGreaterThan(0);
    expect(Object.keys(inst.store.srsMap()).length).toBeGreaterThan(0);

    // The suggestion is not yet committed - onboarding only ends on accept/override.
    expect(inst.store.settings().gradeChosen).toBeFalsy();

    // Accepting the suggestion sets the grade and lands on the home dashboard.
    buttonByText(/^Start at Grade \d$/).click();
    expect(inst.store.settings().gradeChosen).toBe(true);
    expect(document.querySelector("#main h1").textContent).toBe("Today’s practice");
  });

  it("lets the learner override the placement suggestion with any grade", () => {
    scaffold();
    const inst = app.boot({ document, storage: fakeStore(), now: () => NOW, seed: "place-override" });
    runPlacement();
    const picker = document.querySelector(".placement-result .grade-picker");
    expect(picker).toBeTruthy();
    [...picker.querySelectorAll(".grade-pick")][6].click(); // Grade 7, overriding the suggestion
    expect(inst.store.settings().grade).toBe(7);
    expect(inst.store.settings().gradeChosen).toBe(true);
    expect(document.querySelector("#main h1").textContent).toBe("Today’s practice");
  });
});

describe("DOM - adaptive placement", () => {
  function startPlacement(seed, anchors) {
    scaffold();
    const inst = app.boot({ document, storage: fakeStore(), now: () => NOW, seed });
    if (anchors) inst.ctx.placementAnchors = anchors;
    document.querySelector("#placement-cta button").click();
    return inst;
  }

  it.each([
    [5, ["harmony.cadence.identify", "intervals.compound"], false],
    [6, ["harmony.non-chord-notes", "terminology.terms.g6"], true],
  ])("says that a check reaching Grade %i leaves out some of the exam only where it does", (grade, ids, partial) => {
    startPlacement("place-partial", { [grade]: ids });
    for (let i = 0; i < 2; i++) {
      document.querySelector(".placement-skip").click();
      [...document.querySelectorAll("#main .btn")].pop().click();
    }
    expect(/this checks only chords and terms/.test(document.querySelector(".placement-result").textContent)).toBe(partial);
  });

  it("ends after two 'not learnt yet' answers, keeps the cards new and shows the evidence", () => {
    const inst = startPlacement("place-beginner");
    expect(inst.router.getCurrent()).toBe("placement");
    expect(document.activeElement).toBe(document.querySelector(".placement-view h1"));
    expect(document.querySelector(".placement-progress").textContent).toMatch(/^Question 1, about \d+ more to go/);
    for (let i = 0; i < 2; i++) {
      if (i === 1) expect(document.querySelector(".placement-progress").textContent).toBe("Question 2, may be the last");
      document.querySelector(".placement-skip").click();
      expect(document.querySelector(".reveal").textContent).toMatch(/Not learnt yet/);
      [...document.querySelectorAll("#main .btn")].pop().click();
    }
    const result = document.querySelector(".placement-result");
    expect(result).toBeTruthy();
    expect(result.querySelector("h1").textContent).toBe("We suggest practising at Grade 1");
    expect(document.activeElement).toBe(result.querySelector("h1"));
    expect(result.querySelector(".placement-summary").textContent).toBe("Most likely Grade 1.");
    const row = result.querySelector(".breakdown-row");
    expect(row.textContent).toMatch(/Grade 1: Not yet/);
    expect(row.textContent).toMatch(/2 not learnt yet/);
    const strands = [...row.querySelectorAll(".placement-strand")];
    expect(strands.length).toBe(2);
    strands.forEach((el) => expect(el.querySelector(".sr-only").textContent).toBe(": missed"));
    expect(inst.store.get().totalAnswered).toBe(0);
    expect(Object.keys(inst.store.srsMap())).toEqual([]);
  });

  it("asks a constructed staff answer when the anchor is a build task", () => {
    startPlacement("place-build", { 1: ["notation.note.construct", "rhythm.note-values.g1"] });
    const view = document.querySelector(".placement-view");
    expect(view.querySelector(".build-panel")).toBeTruthy();
    expect(view.querySelector(".choice")).toBeFalsy();
    const check = [...view.querySelectorAll(".build-actions .btn")].find((b) => /Check answer/.test(b.textContent));
    check.click();
    expect(view.querySelector(".reveal")).toBeTruthy();
    expect(check.disabled).toBe(true);
    expect(view.querySelector(".placement-skip").disabled).toBe(true);
  });

  it("leaves cleanly through the Home tab mid-check, dropping its number-key shortcuts", () => {
    const live = new Set();
    const add = vi.spyOn(document, "addEventListener").mockImplementation(function (type, fn, o) {
      if (type === "keydown") live.add(fn);
      return EventTarget.prototype.addEventListener.call(this, type, fn, o);
    });
    const remove = vi.spyOn(document, "removeEventListener").mockImplementation(function (type, fn, o) {
      if (type === "keydown") live.delete(fn);
      return EventTarget.prototype.removeEventListener.call(this, type, fn, o);
    });
    try {
      const inst = startPlacement("place-leave");
      expect(document.querySelector(".placement-view .choice")).toBeTruthy();
      const duringPlacement = live.size;
      document.querySelector('[data-tab="home"]').click();
      expect(inst.router.getCurrent()).toBe("home");
      expect(document.querySelector(".placement-view")).toBeFalsy();
      expect(document.querySelector("#placement-cta button")).toBeTruthy();
      expect(live.size).toBe(duringPlacement - 1);
    } finally {
      add.mockRestore();
      remove.mockRestore();
    }
  });
});

describe("DOM - reset", () => {
  it("clears progress back to defaults (keeping preferences)", () => {
    // Do some practice first.
    instance.router.navigate("quiz");
    answerCurrent();
    expect(instance.store.get().totalAnswered).toBe(1);

    const origConfirm = window.confirm;
    window.confirm = () => true;
    try {
      instance.router.navigate("data");
      document.getElementById("reset").click();
    } finally {
      window.confirm = origConfirm;
    }
    expect(instance.store.get().totalAnswered).toBe(0);
    expect(Object.keys(instance.store.srsMap()).length).toBe(0);
    expect(instance.store.settings().grade).toBe(4); // preference kept
  });
});

describe("DOM - progress view", () => {
  const card = (box, seen, correct) => ({ box, seen, correct, streak: correct, lapses: seen - correct, avgMs: 1500, lastSeen: 0, dueAt: 0 });
  const SEEDED = {
    stateVersion: 2,
    totalAnswered: 30,
    streak: 3,
    settings: { grade: 4, gradeChosen: true, sound: true, theme: "system" },
    srs: {
      "g1-notes": card(5, 8, 8),
      "g1-rhythm": card(5, 8, 8),
      "g1-keys": card(4, 8, 7),
      "g4-key-signatures": card(0, 6, 1), // weak
    },
  };

  it("renders a skill bar per grade and strand, and leads to what to practise next", () => {
    scaffold();
    const inst = app.boot({ document, storage: fakeStore(SEEDED), now: () => NOW, seed: "p" });
    inst.router.navigate("progress");
    const text = document.querySelector("#main").textContent;
    expect(document.querySelector("#main h1").textContent).toMatch(/Your progress/);
    expect(text).toMatch(/Theory skills/);
    expect(text).toMatch(/Grade 1/);
    expect(document.querySelectorAll(".grade-row").length).toBeGreaterThanOrEqual(4); // grades 1-4
    document.querySelectorAll(".grade-row").forEach((row) => expect(row.querySelectorAll("summary .skill-bar")).toHaveLength(1));
    expect(text).toMatch(/By strand/);
    expect(text.match(/What does secure mean\?/g)).toHaveLength(1);
    [...document.querySelectorAll("#main button")].find((b) => b.textContent === "See what to practise next").click();
    expect(inst.router.getCurrent()).toBe("home");
    expect(document.activeElement.textContent).toBe("Practise next");
  });

  describe("opening a bar", () => {
    const { content, session, topics } = globalThis.MTT;
    const { secure, due, weak, weakAndDue } = cardStates(NOW);
    const KINDS = [secure, due, weak, weakAndDue, null];
    const everyObjective = topics.list(content, { quizable: true }).flatMap((t) => t.objectives);
    const mixed = Object.fromEntries(everyObjective.map((o, i) => [o.id, KINDS[i % KINDS.length]]).filter(([, c]) => c));

    function bootProgress(srsMap = mixed) {
      scaffold();
      const state = { stateVersion: 3, totalAnswered: 30, settings: { grade: 8, gradeChosen: true, sound: false }, srs: srsMap };
      const inst = app.boot({ document, storage: fakeStore(state), now: () => NOW, seed: "open" });
      inst.router.navigate("progress");
      return inst;
    }
    const rows = () => [...document.querySelectorAll(".grade-row")];
    const nameOf = (row) => row.querySelector(".grade-row-name").textContent;

    it("lists the skills each bar counts, for every grade and strand in theory and aural", async () => {
      bootProgress();
      const names = rows().map(nameOf);
      ["Theory skills, Grade 1", "Theory skills, Intervals", "Aural skills, Initial Grade", "Aural skills, Grade 8", "Aural skills, Pitch & memory"]
        .forEach((name) => expect(names).toContain(name));
      expect(document.querySelector(".skill-list")).toBeNull();
      await openProgressBars();
      rows().forEach((row) => {
        const levels = [...row.querySelectorAll(".skill-level")].map((h) => {
          const [, level, count] = h.textContent.match(/^(.+) \((\d+)\)$/);
          expect(h.nextElementSibling.children, nameOf(row)).toHaveLength(Number(count));
          return `${count} ${level.toLowerCase()}`;
        });
        const key = [...row.querySelectorAll(".skill-key > span")].map((part) => part.textContent);
        expect(levels.sort(), nameOf(row)).toEqual(key.sort());
        const due = Number((row.querySelector("summary").textContent.match(/(\d+) to review/) || [0, 0])[1]);
        expect(row.querySelectorAll(".skill-list .status-due"), nameOf(row)).toHaveLength(due);
      });
    });

    it("lists a skill once in a row, with due ones first and a button that names it", async () => {
      bootProgress();
      await openProgressBars();
      rows().forEach((row) => {
        const labels = [...row.querySelectorAll(".skill-list button")].map((b) => b.getAttribute("aria-label"));
        expect(new Set(labels).size, nameOf(row)).toBe(labels.length);
        row.querySelectorAll(".skill-list").forEach((list) => {
          const due = [...list.children].map((item) => !!item.querySelector(".status-due"));
          expect(due, nameOf(row)).toEqual(due.slice().sort((a, b) => b - a));
        });
      });
    });

    it("does not list the skills again when a bar is closed and reopened", async () => {
      bootProgress();
      await openProgressBars();
      const [row] = rows();
      const count = row.querySelectorAll("li").length;
      for (const open of [false, true]) {
        const toggled = new Promise((resolve) => { row.addEventListener("toggle", resolve, { once: true }); });
        row.open = open;
        await toggled;
      }
      expect(row.querySelectorAll("li")).toHaveLength(count);
    });

    it("practises the skill pressed", async () => {
      const inst = bootProgress();
      await openProgressBars();
      const go = vi.spyOn(inst.router, "navigate");
      const item = rows().find((row) => nameOf(row) === "Aural skills, Grade 3").querySelector("li");
      const title = item.querySelector(".skill-title").textContent;
      item.querySelector("button").click();
      const [view, { single }] = go.mock.calls[0];
      expect(view).toBe("quiz");
      expect(single.scheduledObjective.title).toBe(title);
      expect(single.grade).toBe(3);
      expect(inst.router.getCurrent()).toBe("quiz");
    });

    it("has a drill for every skill it can list", () => {
      topics.list(content, { quizable: true }).forEach((t) => t.objectives.forEach((o) => {
        expect(session.unitFor(content, { topicId: t.id, objectiveId: o.id }).scheduledObjectiveId, o.id).toBe(o.id);
      }));
    });

    it("shows a bar for Initial Grade only once it has been practised", () => {
      const initial = content.auralGrades.find((g) => g.grade === 0).topics.flatMap((t) => t.objectives || [])[0];
      bootProgress({ [initial.id]: secure });
      expect(rows().map(nameOf)).toContain("Aural skills, Initial Grade");
      const later = content.auralGrades.find((g) => g.grade === 1).topics.flatMap((t) => t.objectives || [])[0];
      bootProgress({ [later.id]: secure });
      expect(rows().map(nameOf)).toContain("Aural skills, Grade 1");
      expect(rows().map(nameOf)).not.toContain("Aural skills, Initial Grade");
    });
  });

  it("Home shows the recent practice days on record", () => {
    scaffold();
    const today = globalThis.MTT.srs.dayKey(NOW);
    const inst = app.boot({ document, storage: fakeStore(Object.assign({}, SEEDED, { lastDay: today })), now: () => NOW, seed: "p6" });
    inst.router.navigate("home");
    expect(document.querySelector(".day-grid-card p").textContent).toBe("3 of the last 3 days practised, today included");
    expect(document.querySelectorAll(".day.done")).toHaveLength(3);
  });

  it("the Progress tab opens the progress view and is marked current", () => {
    scaffold();
    const inst = app.boot({ document, storage: fakeStore(SEEDED), now: () => NOW, seed: "p2" });
    const tab = document.querySelector('[data-tab="progress"]');
    tab.click();
    expect(inst.router.getCurrent()).toBe("progress");
    expect(tab.getAttribute("aria-current")).toBe("page");
  });

  it("surfaces aural practice in its own mastery section, separate from theory", () => {
    scaffold();
    const auralSeeded = Object.assign({}, SEEDED, {
      srs: Object.assign({}, SEEDED.srs, { "g1-aural-time": card(3, 5, 4) }),
    });
    const inst = app.boot({ document, storage: fakeStore(auralSeeded), now: () => NOW, seed: "p4" });
    inst.router.navigate("progress");
    const text = document.querySelector("#main").textContent;
    expect(text).toMatch(/Aural skills/);
  });

  it("shows an empty state before any practice", () => {
    scaffold();
    const inst = app.boot({ document, storage: fakeStore(RETURNING), now: () => NOW, seed: "p3" });
    inst.router.navigate("progress");
    expect(document.querySelector("#main").textContent).toMatch(/No data yet/);
  });

  it("counts conservatively migrated evidence, and Home suggests that skill", () => {
    scaffold();
    const migrated = {
      stateVersion: 3,
      totalAnswered: 8,
      settings: { grade: 5, gradeChosen: true, sound: true, theme: "system" },
      srs: {
        "harmony.cadence.identify": Object.assign(card(0, 0, 0), { evidence: 0.5, earned: 0.25 }),
      },
    };
    const inst = app.boot({ document, storage: fakeStore(migrated), now: () => NOW, seed: "p5" });
    inst.router.navigate("progress");
    const text = document.querySelector("#main").textContent;
    expect(text).not.toMatch(/No data yet/);
    inst.router.navigate("home");
    expect(document.querySelector("#practise-next").textContent).toMatch(/Identify cadence types/);
  });
});

describe("DOM - reference", () => {
  it("a search keeps each table row's sign with its row", () => {
    const { reference: view } = globalThis.MTT.ui.views;
    const values = globalThis.MTT.content.reference.find((s) => s.id === "values");
    const hit = view.matches(values, "sixteenth");
    expect(hit.rows.map((r) => r[0])).toEqual(["Semiquaver (sixteenth)"]);
    expect(hit.glyphs[hit.rows[0][0]]).toBe("semiquaver");
  });

  it("renders a grouped menu and shows the first section by default", () => {
    instance.router.navigate("reference");
    expect(document.querySelector("#main h1").textContent).toMatch(/Reference/);
    expect(document.querySelector("#ref-search")).toBeTruthy();
    // Menu lists many sections, grouped.
    expect(document.querySelectorAll(".ref-menu-item").length).toBeGreaterThan(10);
    expect(document.querySelector(".ref-menu-group")).toBeTruthy();
    // The first section (key signatures) is shown in the content pane.
    const content = document.getElementById("ref-content").textContent;
    expect(content).toMatch(/Relative minor/);
    expect(document.querySelector("#ref-content .ref-table")).toBeTruthy();
  });

  it("selecting a menu item swaps the content pane", () => {
    instance.router.navigate("reference");
    const tempo = [...document.querySelectorAll(".ref-menu-item")].find((b) => b.textContent === "Tempo");
    expect(tempo).toBeTruthy();
    tempo.click(); // navigates + re-renders
    const content = document.getElementById("ref-content").textContent;
    expect(content).toMatch(/Allegro/);
    expect(content).not.toMatch(/Relative minor/); // the key-signature section is hidden
    // The re-rendered menu marks the chosen section active.
    expect(document.querySelector(".ref-menu-item.active").textContent).toBe("Tempo");
  });

  it("search filters across all sections", () => {
    instance.router.navigate("reference");
    const input = document.getElementById("ref-search");
    input.value = "dolce";
    input.dispatchEvent(new window.Event("input"));
    const content = document.getElementById("ref-content").textContent;
    expect(content).toMatch(/Dolce/);
    expect(content).not.toMatch(/Allegro/); // unrelated entries filtered out
    expect(content).not.toMatch(/Relative minor/);
  });

  const visible = () => document.getElementById("ref-content").textContent;
  const chooseGrade = (value) => {
    const select = /** @type {HTMLSelectElement} */ (document.getElementById("ref-grade"));
    select.value = value;
    select.dispatchEvent(new window.Event("change"));
  };

  it("choosing a grade opens its summary, and leaves later entries out of each section", () => {
    instance.router.navigate("reference");
    chooseGrade("4");
    expect(window.location.hash).toBe("#reference/grade-4");
    expect(document.activeElement.id).toBe("ref-grade");
    expect(visible()).toMatch(/Grade 4 at a glance/);
    expect(visible()).toMatch(/alto clef/);
    const menu = [...document.querySelectorAll(".ref-menu-item")];
    expect(document.querySelector(".ref-menu-item.active").textContent).toBe("At a glance");
    expect(menu.map((b) => b.textContent)).not.toContain("Figured bass");
    menu.find((b) => b.textContent === "Clefs").click();
    expect(window.location.hash).toBe("#reference/grade-4.clefs");
    expect(visible()).toMatch(/Alto \(C\)/);
    expect(visible()).not.toMatch(/Tenor \(C\)/);
    expect(document.querySelector(".ref-grade.is-new .sr-only").textContent).toBe("new at Grade 4");
  });

  it("changing the grade keeps the section, where that grade has it", () => {
    instance.router.navigate("reference", "grade-6.figured");
    chooseGrade("7");
    expect(window.location.hash).toBe("#reference/grade-7.figured");
    chooseGrade("3");
    expect(visible()).toMatch(/Grade 3 at a glance/);
    instance.router.navigate("reference", "clefs");
    chooseGrade("5");
    chooseGrade("");
    expect(window.location.hash).toBe("#reference/clefs");
  });

  it("search covers every grade, whichever is chosen", () => {
    instance.router.navigate("reference", "grade-1");
    const input = /** @type {HTMLInputElement} */ (document.getElementById("ref-search"));
    input.value = "neapolitan";
    input.dispatchEvent(new window.Event("input"));
    expect(visible()).toMatch(/Neapolitan 6th/);
    input.value = "";
    input.dispatchEvent(new window.Event("input"));
    expect(visible()).toMatch(/Grade 1 at a glance/);
  });

  it("Learn links to the summary of the grade shown", () => {
    instance.router.navigate("learn");
    /** @type {HTMLElement} */ (document.querySelector('.grade-intro [aria-label$="at a glance"]')).click();
    expect(window.location.hash).toMatch(/^#reference\/grade-\d$/);
  });

  it("the content pane is not itself a live region (search would otherwise re-announce whole tables on every keystroke)", () => {
    instance.router.navigate("reference");
    expect(document.getElementById("ref-content").hasAttribute("aria-live")).toBe(false);
  });
});

describe("DOM - linkable pages (hash routing)", () => {
  it("navigating updates the URL hash, including the section id", () => {
    instance.router.navigate("reference", "scales");
    expect(window.location.hash).toBe("#reference/scales");
    instance.router.navigate("play");
    expect(window.location.hash).toBe("#play");
  });

  it("booting with a hash opens that page directly", () => {
    window.location.hash = "#explore/harmonic-series";
    scaffold();
    const inst = app.boot({ document, storage: fakeStore(RETURNING), now: () => NOW, seed: "h" });
    expect(inst.router.getCurrent()).toBe("explore");
    // The explainer page itself is shown, not the list.
    expect(document.querySelector("#main h1").textContent).toMatch(/harmonic series/i);
    window.location.hash = "";
  });

  it("a deep link to a lesson opens that topic", () => {
    window.location.hash = "#learn/g4-key-signatures";
    scaffold();
    const inst = app.boot({ document, storage: fakeStore(RETURNING), now: () => NOW, seed: "h2" });
    expect(inst.router.getCurrent()).toBe("learn");
    expect(document.querySelector("#main h1").textContent).toMatch(/Keys up to 5 sharps/);
    window.location.hash = "";
  });

  it("a lesson plays the stave whose button is pressed", () => {
    window.location.hash = "#learn/g1-triad";
    scaffold();
    app.boot({ document, storage: fakeStore(RETURNING), now: () => NOW, seed: "h6" });
    const events = vi.spyOn(globalThis.MTT.audio, "events").mockImplementation(() => {});
    const figure = document.querySelector("#main .lesson-example");
    expect(figure.querySelector(".staff[data-staff]")).not.toBeNull();
    figure.querySelector(".audio-btn").click();
    expect(events.mock.calls[0][0].map((e) => e.notes.length)).toEqual([1, 1, 1, 3]);
    events.mockRestore();
    window.location.hash = "";
  });

  it("an aural lesson labels its reason, its history and the exam requirement separately", () => {
    window.location.hash = "#aural/g6-aural-cadence";
    scaffold();
    const inst = app.boot({ document, storage: fakeStore(RETURNING), now: () => NOW, seed: "h4" });
    expect(inst.router.getCurrent()).toBe("aural");
    const box = document.querySelector("#main .why-box");
    expect(box.querySelector(".why-reason").textContent).toMatch(/^Why:/);
    expect(box.querySelector(".why-history")).toBeNull();
    expect(document.querySelector("#main .why-history").textContent).toMatch(/^History:/);
    expect(box.querySelector(".exam-note")).toBeNull();
    expect(document.querySelector("#main .exam-note").textContent).toMatch(/^In the exam:/);
    buttonByText(/Back/).click();
    expect(inst.router.getCurrent()).toBe("aural");
    window.location.hash = "";
  });

  it("an aural topic card opens its lesson under Aural", () => {
    window.location.hash = "#aural";
    scaffold();
    const inst = app.boot({ document, storage: fakeStore(RETURNING), now: () => NOW, seed: "h5" });
    const card = document.querySelector('[data-curriculum-topic="g4-aural-time"]');
    [...card.querySelectorAll("button")].find((b) => b.textContent === "Lesson").click();
    expect(inst.router.getCurrent()).toBe("aural");
    expect(window.location.hash).toBe("#aural/g4-aural-time");
    expect(document.querySelector("#main .exam-note")).not.toBeNull();
    window.location.hash = "";
  });

  it("a malformed percent-escape in the hash opens the page without its section", () => {
    window.location.hash = "#learn/%E0%A4%A";
    scaffold();
    const inst = app.boot({ document, storage: fakeStore(RETURNING), now: () => NOW, seed: "h3" });
    expect(inst.router.getCurrent()).toBe("learn");
    expect(inst.router.getParam()).toBeNull();
    expect(document.querySelector("#main").children.length).toBeGreaterThan(0);
    window.location.hash = "";
  });
});

describe("DOM - aural echo-sing feedback on a mismatched attempt", () => {
  afterEach(() => { vi.useRealTimers(); });

  it("shows the actual note/interval score, not the self-report sentinel as 'the answer'", async () => {
    const ai = globalThis.MTT.audioInput;
    const realIsAvailable = ai.isAvailable;
    const realStart = ai.startPitchDetection;

    // Fix the generated question so the test knows exactly how many notes to
    // "sing" per phrase. The echo task now generates three phrases.
    const topic = instance.ctx.content.auralGrades
      .flatMap((ag) => ag.topics).find((t) => t.id === "g1-aural-sing");
    const fixedQuestion = topic.questions(globalThis.MTT.rng.create("fixed-echo"));
    // Multi-echo: each phrase descriptor lives in micTask.phrases[i].
    const targetCount = fixedQuestion.micTask.phrases[0].targets.length;
    const fixedTopic = Object.assign({}, topic, { questions: () => fixedQuestion });

    let capturedCallback = null;
    ai.isAvailable = () => true;
    ai.startPitchDetection = async (cb) => { capturedCallback = cb; return () => {}; };

    // Simulate singing one wrong phrase: click start, advance the auto-play
    // delay, feed wrong notes then trailing silence, then click "Score it".
    // Returns the per-phrase score button text so the caller can advance.
    async function singPhrase() {
      vi.useFakeTimers();
      document.querySelector(".mic-start-btn").click();
      await vi.advanceTimersByTimeAsync(15000); // past the lead-in and the phrase, to the open mic
      vi.useRealTimers();

      expect(capturedCallback).toBeTruthy();
      // F#4 (pitch class 6) — G1 phrases only ever use C/D/E (0/2/4), all
      // more than a semitone away, so every note is a guaranteed mismatch.
      for (let i = 0; i < targetCount + 3; i++) capturedCallback({ midi: 66, cents: 0, clarity: 0.9 });
      // One held note is less than the phrase, so only a long silence ends the take.
      for (let i = 0; i < 63; i++) capturedCallback({ midi: null, cents: 0, clarity: 0 });

      // Click the phrase-level "Score it" button.
      const phraseScoreBtn = [...document.querySelectorAll(".seq-btn-row button")]
        .find((b) => /Score it/.test(b.textContent));
      expect(phraseScoreBtn).toBeTruthy();
      phraseScoreBtn.click();
    }

    try {
      instance.router.navigate("quiz", { single: fixedTopic });

      // Phrase 1 — sing wrong, score, then advance to phrase 2.
      await singPhrase();
      const toPhrase2 = [...document.querySelectorAll(".seq-btn-row button")]
        .find((b) => /Phrase 2/.test(b.textContent));
      expect(toPhrase2).toBeTruthy();
      toPhrase2.click();

      // Phrase 2 — sing wrong, score, then advance to phrase 3.
      await singPhrase();
      const toPhrase3 = [...document.querySelectorAll(".seq-btn-row button")]
        .find((b) => /Phrase 3/.test(b.textContent));
      expect(toPhrase3).toBeTruthy();
      toPhrase3.click();

      // Phrase 3 — sing wrong, score, then click the final "Score it".
      await singPhrase();
      const finalScoreBtn = [...document.querySelectorAll(".seq-btn-row button")]
        .find((b) => /Score it/.test(b.textContent));
      expect(finalScoreBtn).toBeTruthy();
      finalScoreBtn.click();

      const revealText = document.querySelector(".reveal").textContent;
      expect(revealText).toMatch(/Not quite/);
      // The score detail string includes per-phrase note counts; check that the
      // self-report sentinel answer never leaks into the reveal feedback.
      expect(revealText).not.toMatch(/I sang all three phrases/);
      expect(document.querySelectorAll(".reveal .staff-wrap")).toHaveLength(3);
    } finally {
      ai.isAvailable = realIsAvailable;
      ai.startPitchDetection = realStart;
    }
  });
});

function auralTopicById(id) {
  return instance.ctx.content.auralGrades.flatMap((ag) => ag.topics).find((t) => t.id === id);
}

describe("DOM - sight-singing clef choice", () => {
  const M = globalThis.MTT.music;
  const octaveLower = (names) => names.replace(/-?\d+/g, (o) => String(Number(o) - 1));
  const shownNotes = () => JSON.parse(document.querySelector(".clef-picker .staff").getAttribute("data-staff")).notes;
  const pickClef = (clef) => document.querySelector(`.clef-picker button[data-clef="${clef}"]`).click();
  const open = (topicId, q) => openQuestion(instance, topicId, () => q);

  for (const accidentalType of ["flat", "sharp"]) {
    it(`renders the same ${accidentalType}-key phrase correctly in treble and bass clef`, () => {
      const topic = auralTopicById("g7-aural-sight-sing");
      const r = globalThis.MTT.rng.create(`clef-choice-${accidentalType}`);
      let fixed = null;
      for (let i = 0; i < 1000 && !fixed; i++) {
        const q = topic.questions(r);
        const sig = q.micTask.reading.written.keySignature;
        const hasWrittenAccidental = q.micTask.reading.written.notes.some((note) => note.accidental !== 0);
        if (sig.type === accidentalType && sig.count !== 0 && hasWrittenAccidental) fixed = q;
      }
      expect(fixed).toBeTruthy();

      const fixedTopic = Object.assign({}, topic, { questions: () => fixed });
      instance.router.navigate("quiz", { single: fixedTopic });

      const picker = document.querySelector(".clef-picker");
      const buttons = [...picker.querySelectorAll("button")];
      const treble = buttons.find((button) => button.dataset.clef === "treble");
      const bass = buttons.find((button) => button.dataset.clef === "bass");
      expect(treble.getAttribute("aria-pressed")).toBe("true");
      const trebleLabel = picker.querySelector(".staff").getAttribute("aria-label");

      bass.click();
      expect(bass.getAttribute("aria-pressed")).toBe("true");
      expect(treble.getAttribute("aria-pressed")).toBe("false");
      const bassLabel = picker.querySelector(".staff").getAttribute("aria-label");

      expect(trebleLabel).toMatch(/^Treble clef/);
      expect(bassLabel).toMatch(/^Bass clef/);
      expect(bassLabel.split(". Notes: ")[1]).toBe(octaveLower(trebleLabel.split(". Notes: ")[1]));
      const expectedNames = fixed.micTask.targets.map((target) => target.name).join(" ");
      if (accidentalType === "flat") {
        expect(expectedNames).toContain("♭");
        expect(expectedNames).not.toContain("♯");
      } else {
        expect(expectedNames).toContain("♯");
        expect(expectedNames).not.toContain("♭");
      }
    });
  }

  for (const topicId of [4, 5, 6, 7, 8].map((grade) => `g${grade}-aural-sight-sing`)) {
    it(`${topicId}: bass clef shows the line an octave lower, on the bass staff`, () => {
      const topic = auralTopicById(topicId);
      const r = globalThis.MTT.rng.create(`bass-register-${topicId}`);
      // Two ledger lines above the bass staff (E4) and the space above them.
      const bassCeiling = M.diatonic(M.spelled("F", 0, 4));
      const bassFloor = M.diatonic(M.spelled("G", 0, 2)) - 5;
      let highestTreble = -Infinity;
      for (let i = 0; i < 200; i++) {
        const { treble, bass } = topic.questions(r).micTask.reading.byClef;
        bass.notes.forEach((note, n) => {
          expect(M.spelledToMidi(note)).toBe(M.spelledToMidi(treble.notes[n]) - 12);
          expect(M.diatonic(note)).toBeLessThanOrEqual(bassCeiling);
          expect(M.diatonic(note)).toBeGreaterThanOrEqual(bassFloor);
        });
        highestTreble = Math.max(highestTreble, ...treble.notes.map(M.diatonic));
      }
      // The same notes drawn unmoved in bass clef would sit far above it.
      expect(highestTreble).toBeGreaterThan(bassCeiling);

      const q = open(topicId, topic.questions(r));
      expect(shownNotes()).toEqual(q.micTask.reading.byClef.treble.notes);
      pickClef("bass");
      expect(shownNotes()).toEqual(q.micTask.reading.byClef.bass.notes);
    });
  }

  it.each([4, 5])("plays the tonic and key chord in the chosen register at Grade %i", (grade) => {
    const topicId = `g${grade}-aural-sight-sing`;
    const q = open(topicId, auralTopicById(topicId).questions(globalThis.MTT.rng.create("free-register")));
    const chord = q.lead.chord;
    const note = vi.spyOn(globalThis.MTT.audio, "note").mockImplementation(() => {});
    try {
      pickClef("bass");
      q.audio();
      expect(note.mock.calls.map(([midi]) => midi)).toEqual([chord[0] - 12]);
      expect(q.lead.chord).toEqual(chord.map((n) => n - 12));
      expect(q.lead.note).toBeNull();
    } finally { note.mockRestore(); }
  });

  it.each(["g1-aural-sing", "g4-aural-memory", "g6-aural-sing-echo-two-part"])("keeps the hidden notes of a missed phrase (%s)", (topicId) => {
    const topic = instance.ctx.content.auralGrades.flatMap((ag) => ag.topics).find((t) => t.id === topicId);
    const q = open(topicId, topic.questions(globalThis.MTT.rng.create("missed-phrase")));
    buttonByText(/^I couldn't/).click();
    const [miss] = instance.ctx.store.get().misses;
    expect(miss.staves).toHaveLength((q.micTask.phrases || [q]).length);
  });

  it.each([4, 5, 6, 7, 8])("keeps a missed Grade %i line, in the clef it was read in", (grade) => {
    const topicId = `g${grade}-aural-sight-sing`;
    const q = open(topicId, auralTopicById(topicId).questions(globalThis.MTT.rng.create("missed-line")));
    pickClef("bass");
    buttonByText(/couldn't manage it/).click();
    const [miss] = instance.ctx.store.get().misses;
    expect(miss.staves).toHaveLength(1);
    expect(miss.staves[0]).toMatchObject({ clef: "bass", notes: q.micTask.reading.byClef.bass.notes });
  });

  it("plays the key chord, starting note and accompaniment in the chosen register", () => {
    const q = open("g7-aural-sight-sing", auralTopicById("g7-aural-sight-sing").questions(globalThis.MTT.rng.create("bass-register-sound")));
    const trebleLead = { chord: q.lead.chord, note: q.lead.note };
    const heard = () => {
      const a = globalThis.MTT.audio;
      const played = [];
      const spies = [
        vi.spyOn(a, "note").mockImplementation((midi) => { played.push(midi); }),
        vi.spyOn(a, "sequenceRhythm").mockImplementation((notes) => { played.push(...notes); }),
        vi.spyOn(a, "after").mockImplementation((fn) => { fn(); }),
      ];
      try { q.audio(); } finally { spies.forEach((s) => s.mockRestore()); }
      return played;
    };
    const trebleSound = heard();
    expect(trebleLead.note).toBe(q.micTask.targets[0].midi);

    pickClef("bass");
    expect(q.lead.note).toBe(trebleLead.note - 12);
    expect(q.lead.chord).toEqual(trebleLead.chord.map((n) => n - 12));
    expect(heard()).toEqual(trebleSound.map((n) => n - 12));

    pickClef("treble");
    expect(q.lead.note).toBe(trebleLead.note);
  });

  it("grades a bass-clef take against the bass-clef octave", async () => {
    const topic = auralTopicById("g6-aural-sight-sing");
    const r = globalThis.MTT.rng.create("bass-register-grade");
    let q = null;
    // Repeated pitches would merge into one sung note without timing.
    for (let i = 0; i < 200 && !q; i++) {
      const c = topic.questions(r);
      const midis = c.micTask.targets.map((t) => t.midi);
      if (midis.every((m, k) => k === 0 || m !== midis[k - 1])) q = c;
    }
    expect(q).toBeTruthy();
    const ai = globalThis.MTT.audioInput;
    const realIsAvailable = ai.isAvailable;
    const realStart = ai.startPitchDetection;
    let sing = null;
    ai.isAvailable = () => true;
    ai.startPitchDetection = async (cb) => { sing = cb; return () => {}; };
    try {
      open("g6-aural-sight-sing", q);
      const treble = q.micTask.targets;
      pickClef("bass");
      document.querySelector(".mic-start-btn").click();
      await new Promise((res) => setTimeout(res, 0));
      treble.forEach((t, k) => {
        for (let f = 0; f < 4 * q.micTask.durations[k]; f++) sing({ midi: t.midi - 12, cents: 0, clarity: 0.95 });
        sing({ midi: null, cents: 0, clarity: 0 });
      });
      for (let i = 0; i < 18; i++) sing({ midi: null, cents: 0, clarity: 0 });

      const result = document.querySelector(".mic-seq-result:not(.piano-practice-result)");
      const expected = [...result.querySelectorAll(".seq-row:first-child .seq-note")].map((n) => n.textContent);
      const sung = [...result.querySelectorAll(".seq-row:nth-child(2) .seq-note")];
      expect(expected).toEqual(treble.map((t) => octaveLower(t.name)));
      expect(sung.map((n) => n.classList.contains("miss"))).toEqual(treble.map(() => false));
      expect(result.querySelector(".seq-score").textContent).toMatch(`All ${treble.length} notes correct`);
      expect(result.querySelector(".seq-feedback").textContent).not.toMatch(/wrong octave/);
    } finally {
      ai.isAvailable = realIsAvailable;
      ai.startPitchDetection = realStart;
    }
  });
});

describe("DOM - tap-the-pulse interaction (needs no mic)", () => {
  afterEach(() => { vi.useRealTimers(); });

  it("renders a pulse panel, captures keyboard taps, and scores without leaking the sentinel", async () => {
    const topic = auralTopicById("g0-aural-pulse");
    const fixed = topic.questions(globalThis.MTT.rng.create("pulse-fixed"));
    const fixedTopic = Object.assign({}, topic, { questions: () => fixed });

    vi.useFakeTimers();
    instance.router.navigate("quiz", { single: fixedTopic });
    expect(document.querySelector(".mic-pulse-panel")).toBeTruthy();

    document.querySelector(".mic-start-btn").click();
    for (let i = 0; i < 6; i++) {
      document.dispatchEvent(new window.KeyboardEvent("keydown", { code: "Space", key: " " }));
    }
    document.dispatchEvent(new window.KeyboardEvent("keydown", { code: "KeyA", key: "a" }));

    const playMs = fixed.micTask.beatMs * fixed.micTask.totalBeats;
    await vi.advanceTimersByTimeAsync(playMs + 700);
    expect(document.querySelectorAll(".seq-btn-row")).toHaveLength(1);
    document.querySelector(".mic-pulse-panel .mic-start-btn").click();
    await vi.advanceTimersByTimeAsync(0);
    expect(document.querySelectorAll(".seq-btn-row")).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(playMs + 700);
    vi.useRealTimers();

    const scoreBtn = [...document.querySelectorAll(".seq-btn-row button")].find((b) => /Score it/.test(b.textContent));
    expect(scoreBtn).toBeTruthy();
    scoreBtn.click();

    const reveal = document.querySelector(".reveal");
    expect(reveal).toBeTruthy();
    expect(reveal.textContent).not.toMatch(/I tapped the pulse/);
  });

  it("removes its document key handler on teardown so taps can't outlive the view", () => {
    const topic = auralTopicById("g0-aural-pulse");
    const fixed = topic.questions(globalThis.MTT.rng.create("pulse-teardown"));
    const fixedTopic = Object.assign({}, topic, { questions: () => fixed });
    instance.router.navigate("quiz", { single: fixedTopic });
    document.querySelector(".mic-start-btn").click();
    // Navigating away runs the view teardown; a lingering keydown must not throw.
    instance.router.navigate("home");
    expect(() => document.dispatchEvent(new window.KeyboardEvent("keydown", { code: "Space", key: " " }))).not.toThrow();
  });
});

describe("DOM - clap-back falls back to match-the-notation without a mic", () => {
  it("shows the fallback message and grades a picked notation pattern", () => {
    // jsdom exposes no navigator.mediaDevices, so audioInput.isAvailable() is false.
    const topic = auralTopicById("g4-aural-time");
    const fixed = topic.questions.forObjective("aural-rhythm.clap-metre.perform.g4", globalThis.MTT.rng.create("clap-fixed"));
    const fixedTopic = Object.assign({}, topic, { questions: () => fixed });
    instance.router.navigate("quiz", { single: fixedTopic });

    const panel = document.querySelector(".mic-clap-panel");
    expect(panel).toBeTruthy();
    expect(panel.textContent).toMatch(/Microphone not available/);

    // The notation choices render as HTML (glyphs), not literal tags.
    const buttons = [...document.querySelectorAll(".mic-self-report button")];
    expect(buttons.length).toBeGreaterThanOrEqual(2);
    const correct = buttons.find((b) => b._choice === fixed.answer);
    expect(correct).toBeTruthy();
    expect(correct.textContent).not.toMatch(/<b>/); // markup rendered, not shown literally

    correct.click();
    const reveal = document.querySelector(".reveal");
    expect(reveal.textContent).toMatch(/Correct/);
  });
});

// Drive one sung take: feed `readingMidis` as sung pitches then trailing
// silence, click "Score it", and report the reveal verdict plus the recorded
// SRS card. Widely-spaced targets keep note segmentation deterministic.
async function singTake(readingMidis, { topicId = "g4-aural-sight-sing", task } = {}) {
  scaffold();
  localStorage.removeItem(globalThis.MTT.quizResume.KEY);
  const inst = app.boot({ document, storage: fakeStore(RETURNING), now: () => NOW, seed: "sing-grade" });
  const topic = inst.ctx.content.auralGrades.flatMap((ag) => ag.topics)
    .find((t) => t.id === topicId);
  const base = topic.questions(globalThis.MTT.rng.create("sightsing-fixed"));
  const targets = [
    { midi: 60, name: "C4" }, { midi: 64, name: "E4" }, { midi: 67, name: "G4" },
    { midi: 71, name: "B4" }, { midi: 74, name: "D5" },
  ];
  const fixedQuestion = Object.assign({}, base, {
    micTask: Object.assign({}, base.micTask, { targets, reading: null, toleranceSemitones: 1.0 }, task),
  });
  const fixedTopic = Object.assign({}, topic, { questions: () => fixedQuestion });

  const ai = globalThis.MTT.audioInput;
  const realIsAvailable = ai.isAvailable;
  const realStart = ai.startPitchDetection;
  let capturedCallback = null;
  ai.isAvailable = () => true;
  ai.startPitchDetection = async (cb) => { capturedCallback = cb; return () => {}; };
  try {
    inst.router.navigate("quiz", { single: fixedTopic });
    document.querySelector(".mic-start-btn").click();
    await new Promise((r) => setTimeout(r, 0)); // let the mic open (beginListening)
    expect(capturedCallback).toBeTruthy();
    readingMidis.forEach((m) => capturedCallback({ midi: m, cents: 0, clarity: m == null ? 0.2 : 0.9 }));
    for (let i = 0; i < 63; i++) capturedCallback({ midi: null, cents: 0, clarity: 0 });

    const result = document.querySelector(".mic-seq-result:not(.piano-practice-result)");
    const rhythmCells = [...result.querySelectorAll(".seq-rhythm-row .seq-note")].map((n) => n.textContent);
    const feedback = result.querySelector(".seq-feedback")?.textContent;
    const scoreBtn = [...document.querySelectorAll(".seq-btn-row button")]
      .find((b) => /Score it/.test(b.textContent));
    expect(scoreBtn).toBeTruthy();
    scoreBtn.click();

    return {
      rhythmCells,
      feedback,
      revealText: document.querySelector(".reveal").textContent,
      card: inst.store.srsMap()[fixedQuestion.meta.objectiveId],
    };
  } finally {
    ai.isAvailable = realIsAvailable;
    ai.startPitchDetection = realStart;
  }
}

describe("DOM - graded singing credit (issue #47)", () => {
  afterEach(() => { vi.useRealTimers(); });

  it("a 4-of-5 take is credited as correct, unlike a take that matches nothing", async () => {
    // Four target pitches sung, one (the middle) off, final note landing.
    const four = [
      60, 60, 60, 60, 64, 64, 64, 64, 69, 69, 69, 69, 71, 71, 71, 71, 74, 74, 74, 74,
    ];
    const none = new Array(20).fill(69); // one off-key pitch throughout: 0 of 5

    const good = await singTake(four);
    const bad = await singTake(none);

    expect(good.revealText).toMatch(/Correct/);
    expect(good.card.correct).toBe(1);
    expect(good.card.streak).toBe(1);

    expect(bad.revealText).toMatch(/Not quite/);
    expect(bad.card.correct).toBe(0);
    expect(bad.card.lapses).toBe(1);
  });

  it("paints a within-tolerance-but-inexact note as close, not a full match", async () => {
    // Slot 4 sung a semitone sharp (75 vs 74): within ±1 tolerance yet inexact.
    const closeFinal = [
      60, 60, 60, 60, 64, 64, 64, 64, 67, 67, 67, 67, 71, 71, 71, 71, 75, 75, 75, 75,
    ];
    await singTake(closeFinal);
    const sung = [...document.querySelectorAll(".mic-seq-result .seq-note.close")];
    expect(sung.length).toBeGreaterThanOrEqual(1);
  });
});

describe("DOM - rhythm-aware singing grade (issue #73)", () => {
  // Five pitches sung with one unclear frame between notes; `beats` sets each
  // note's length at 6 frames per beat.
  function phrase(beats) {
    const pitches = [60, 64, 67, 71, 74];
    return pitches.flatMap((m, i) => [...Array(beats[i] * 6 - 1).fill(m), null]);
  }
  const durations = [2, 1, 1, 2, 2];

  // The plain start path, so the take is fed straight after opening the mic.
  const rhythmTake = (beats) => singTake(phrase(beats), {
    topicId: "g4-aural-memory",
    task: { durations, autoPlayAndRespondMs: undefined },
  });

  it("credits right pitches in the right rhythm and shows a separate rhythm row", async () => {
    const res = await rhythmTake(durations);
    expect(res.rhythmCells).toEqual(["✓", "✓", "✓", "✓", "–"]);
    expect(res.feedback).toBe("Pitch and rhythm matched.");
    expect(res.revealText).toMatch(/Correct/);
    expect(res.card.correct).toBe(1);
  });

  it("does not credit right pitches sung in the wrong rhythm", async () => {
    const res = await rhythmTake([1, 1, 1, 1, 1]);
    expect(res.rhythmCells.some((c) => c === "long" || c === "short")).toBe(true);
    expect(res.feedback).toMatch(/^Pitch shape matched;/);
    expect(res.revealText).toMatch(/Not quite/);
    expect(res.revealText).toMatch(/note lengths in time/);
    expect(res.card.correct).toBe(0);
  });
});

describe("DOM - focused curriculum dashboard", () => {
  it("shows objective-level progress for a practised topic and 'New' for an unpractised one", () => {
    const seeded = {
      stateVersion: 3,
      totalAnswered: 8,
      settings: { grade: 4, gradeChosen: true, sound: true, theme: "system" },
      srs: {
        "notation.note.read": { box: 3, seen: 8, correct: 6, streak: 1, lapses: 2, avgMs: 1200, lastSeen: 0, dueAt: NOW + 1000 },
      },
    };
    scaffold();
    const inst = app.boot({ document, storage: fakeStore(seeded), now: () => NOW, seed: "learn-chip" });
    inst.router.navigate("learn");
    document.querySelector('[data-curriculum-grade="1"]').click();
    const chips = [...document.querySelectorAll("#main .curriculum-progress")].map((c) => c.textContent.trim());
    expect(chips).toContain("1 of 4 skills started");
    expect(chips).toContain("New");
  });

  it("shows one grade at a time without changing the learner's target grade", () => {
    instance.router.navigate("learn");
    expect(document.querySelector(".learn-grade-heading h2").textContent).toBe("Grade 4");
    expect(document.querySelectorAll(".learn-grid").length).toBe(1);
    expect(document.querySelector('[data-curriculum-grade="4"]').getAttribute("aria-pressed")).toBe("true");

    document.querySelector('[data-curriculum-grade="2"]').click();
    expect(document.querySelector(".learn-grade-heading h2").textContent).toBe("Grade 2");
    expect(document.querySelector('[data-curriculum-grade="2"]').getAttribute("aria-pressed")).toBe("true");
    expect(instance.store.settings().grade).toBe(4);
  });

  it("searches collapsed grades without changing the target grade", () => {
    instance.router.navigate("learn");
    const search = document.querySelector(".curriculum-search");
    search.value = "augmented 6th";
    search.dispatchEvent(new Event("input", { bubbles: true }));
    expect(document.querySelector(".curriculum-results .learn-grade-heading h2").textContent).toBe("Search results");
    expect(document.querySelector(".curriculum-grid").textContent).toMatch(/Augmented 6th chords/);
    expect(document.querySelector(".curriculum-grid").textContent).toMatch(/Grade 8/);
    expect(instance.store.settings().grade).toBe(4);
  });

  it("offers subject-specific strand filters", () => {
    instance.router.navigate("aural");
    const filters = [...document.querySelectorAll(".curriculum-strand-button > span:first-child")].map((label) => label.textContent);
    expect(filters).toContain("Pulse & rhythm");
    expect(filters).toContain("Pitch & memory");
    expect(filters).toContain("Singing from notation");
    expect(filters).toContain("Harmony & tonality");
    expect(filters).toContain("Musical features");
  });

  it("rings on the strand filters follow the grade being browsed", () => {
    instance.router.navigate("learn");
    const all = () => document.querySelector('[data-strand="all"] .sr-only').textContent;
    const atFour = all();
    expect(atFour).toMatch(/^, 0 of \d+ skills secure$/);
    document.querySelector('[data-curriculum-grade="1"]').click();
    expect(all()).not.toBe(atFour);
    expect(document.querySelector(".learn-grade-heading p").textContent).toMatch(new RegExp(`^\\d+ topics${all()}$`));
  });

  it("offers separate lesson and practice routes from a theory card", () => {
    instance.router.navigate("learn");
    let card = document.querySelector('[data-curriculum-topic="g4-intervals"]');
    expect(card.tagName).toBe("ARTICLE");
    expect([...card.querySelectorAll(".curriculum-card-action")].map((button) => button.textContent))
      .toEqual(["Lesson", "Practice", "Lab"]);

    card.querySelector('[aria-label^="Lesson:"]').click();
    expect(instance.router.getCurrent()).toBe("learn");
    expect(instance.router.getParam()).toBe("g4-intervals");

    instance.router.navigate("learn");
    card = document.querySelector('[data-curriculum-topic="g4-intervals"]');
    card.querySelector('[aria-label^="Practice:"]').click();
    expect(instance.router.getCurrent()).toBe("quiz");
  });

  it("opens a topic lab directly from its curriculum card", () => {
    instance.router.navigate("learn");
    const card = document.querySelector('[data-curriculum-topic="g4-intervals"]');
    card.querySelector('[aria-label^="Lab:"]').click();
    expect(document.querySelector(".explainer-modal-panel .music-lab")).toBeTruthy();
    expect(document.querySelector(".explainer-modal-panel h2").textContent).toMatch(/cents/i);
  });

  it("offers a direct practice action on listening cards, with the lesson beside it", () => {
    instance.router.navigate("aural");
    const card = document.querySelector('[data-curriculum-topic="g4-aural-time"]');
    expect([...card.querySelectorAll(".curriculum-card-action")].map((button) => button.textContent))
      .toEqual(["Lesson", "Practice"]);
    card.querySelector(".curriculum-card-action.primary").click();
    expect(instance.router.getCurrent()).toBe("quiz");
  });
});

describe("DOM - slower replay for singing/memory tasks (issue #54)", () => {
  function micTopicWithAudio(step, dur) {
    const baseTopic = instance.ctx.content.auralGrades.flatMap((ag) => ag.topics)[0];
    return Object.assign({}, baseTopic, {
      questions: () => testQuestion({
        prompt: "Listen and sing it back",
        choices: ["I sang it correctly", "I did not"],
        answer: "I sang it correctly",
        audio: () => globalThis.MTT.audio.sequence([60, 62, 64], step, dur),
        micTask: { type: "sequence", targets: [{ midi: 60, name: "C4" }] },
      }, "test.mic-replay"),
    });
  }

  it("offers a 'Replay slower' button next to 'Hear it' for a micTask question", () => {
    instance.router.navigate("quiz", { single: micTopicWithAudio(0.3, 0.4) });
    const hearIt = [...document.querySelectorAll(".audio-btn")].find((b) => /Hear it/.test(b.textContent));
    const slower = [...document.querySelectorAll(".audio-btn")].find((b) => /Replay slower/.test(b.textContent));
    expect(hearIt).toBeTruthy();
    expect(slower).toBeTruthy();
  });

  it("does not offer 'Replay slower' for a standard (non-micTask) audio question", () => {
    const baseTopic = instance.ctx.content.grades[0].topics[0];
    const fixedTopic = Object.assign({}, baseTopic, {
      questions: () => testQuestion({ prompt: "Listen", choices: ["A", "B"], answer: "A", audio: () => {} }),
    });
    instance.router.navigate("quiz", { single: fixedTopic });
    const slower = [...document.querySelectorAll(".audio-btn")].find((b) => /Replay slower/.test(b.textContent));
    expect(slower).toBeUndefined();
  });

  it("stretches the step/dur passed to the audio layer by 1.5x on 'Replay slower'", () => {
    const audio = globalThis.MTT.audio;
    const realSequence = audio.sequence;
    const calls = [];
    audio.sequence = (...args) => { calls.push(args); };
    try {
      instance.router.navigate("quiz", { single: micTopicWithAudio(0.3, 0.4) });
      calls.length = 0; // drop the automatic play-on-load call
      const slower = [...document.querySelectorAll(".audio-btn")].find((b) => /Replay slower/.test(b.textContent));
      slower.click();

      expect(calls.length).toBe(1);
      const [, step, dur] = calls[0];
      expect(step).toBeCloseTo(0.45); // 0.3 * 1.5
      expect(dur).toBeCloseTo(0.6); // 0.4 * 1.5
      // The stretch is scoped to the one replay call - a later normal "Hear it"
      // must go back to the original timing.
      calls.length = 0;
      const hearIt = [...document.querySelectorAll(".audio-btn")].find((b) => /Hear it/.test(b.textContent));
      hearIt.click();
      expect(calls[0][1]).toBeCloseTo(0.3);
      expect(calls[0][2]).toBeCloseTo(0.4);
    } finally {
      audio.sequence = realSequence;
    }
  });
});

describe("DOM - slower replay on the piano", () => {
  it("stretches the timing once", () => {
    const steps = [];
    const undo = readyPiano({ events: (list) => { steps.push(list[1].at - list[0].at); } });
    try {
      const base = instance.ctx.content.auralGrades.flatMap((ag) => ag.topics)[0];
      instance.router.navigate("quiz", { single: Object.assign({}, base, {
        questions: () => testQuestion({
          prompt: "Listen and sing it back",
          choices: ["I sang it correctly", "I did not"],
          answer: "I sang it correctly",
          audio: () => globalThis.MTT.audio.sequence([60, 62], 0.4, 0.4),
          micTask: { type: "sequence", targets: [{ midi: 60, name: "C4" }] },
        }, "test.mic-replay-piano"),
      }) });
      steps.length = 0;
      [...document.querySelectorAll(".audio-btn")].find((b) => /Replay slower/.test(b.textContent)).click();
      expect(steps).toHaveLength(1);
      expect(steps[0]).toBeCloseTo(0.6);
    } finally {
      undo();
    }
  });
});

describe("DOM - slower replay of multi-phase stimuli", () => {
  afterEach(() => { vi.useRealTimers(); });

  it("stretches a later phase's delay and its own timing", async () => {
    const audio = globalThis.MTT.audio;
    const realSequence = audio.sequence;
    const calls = [];
    audio.sequence = (...args) => { calls.push({ at: Date.now(), step: args[1] }); };
    const baseTopic = instance.ctx.content.auralGrades.flatMap((ag) => ag.topics)[0];
    const topic = Object.assign({}, baseTopic, {
      questions: () => testQuestion({
        prompt: "Listen and sing it back",
        choices: ["I sang it correctly", "I did not"],
        answer: "I sang it correctly",
        audio: () => {
          audio.sequence([60, 62], 0.4, 0.4);
          audio.after(() => audio.sequence([64, 65], 0.4, 0.4), 1000);
        },
        micTask: { type: "sequence", targets: [{ midi: 60, name: "C4" }] },
      }, "test.mic-replay-phases"),
    });
    vi.useFakeTimers();
    try {
      instance.router.navigate("quiz", { single: topic });
      audio.cancel();
      calls.length = 0;
      const t0 = Date.now();
      [...document.querySelectorAll(".audio-btn")].find((b) => /Replay slower/.test(b.textContent)).click();
      await vi.advanceTimersByTimeAsync(1400);
      expect(calls).toHaveLength(1);
      await vi.advanceTimersByTimeAsync(200);
      expect(calls).toHaveLength(2);
      expect(calls[1].at - t0).toBe(1500);
      expect(calls[1].step).toBeCloseTo(0.6);
    } finally {
      audio.sequence = realSequence;
    }
  });
});

describe("DOM - clap-back on the microphone", () => {
  afterEach(() => { vi.useRealTimers(); });

  function clapQuestion(targetIOIs) {
    const topic = auralTopicById("g4-aural-time");
    const base = topic.questions.forObjective("aural-rhythm.clap-metre.perform.g4", globalThis.MTT.rng.create("clap-mic"));
    const q = Object.assign({}, base, { micTask: Object.assign({}, base.micTask, { targetIOIs, autoPlayAndRespondMs: 1000 }) });
    return Object.assign({}, topic, { questions: () => q });
  }

  function withFakeMic(fn) {
    const ai = globalThis.MTT.audioInput;
    const real = { isAvailable: ai.isAvailable, start: ai.startOnsetDetection };
    const mic = { onFrame: null, opened: 0, stopped: 0 };
    ai.isAvailable = () => true;
    ai.startOnsetDetection = async (cb) => { mic.opened++; mic.onFrame = cb; return () => { mic.stopped++; }; };
    return Promise.resolve(fn(mic)).finally(() => {
      ai.isAvailable = real.isAvailable;
      ai.startOnsetDetection = real.start;
    });
  }

  // Opens the mic on a rhythm and returns a function that lets it hear claps
  // at the given times until `until`.
  async function listenTo(mic, gaps) {
    instance.router.navigate("quiz", { single: clapQuestion(gaps) });
    vi.useFakeTimers();
    document.querySelector(".mic-clap-panel .mic-start-btn").click();
    await vi.advanceTimersByTimeAsync(1010);
    let t = 0;
    return (clapAt, until) => {
      for (; t <= until; t += 16) mic.onFrame({ t, energy: clapAt.some((c) => t >= c && t < c + 32) ? 0.3 : 0.001 });
    };
  }
  const clapScore = () => document.querySelector(".mic-clap-panel .seq-score");

  it("waits out a minim inside the pattern instead of ending the take", () => withFakeMic(async (mic) => {
    const hear = await listenTo(mic, [500, 1000, 500]);
    hear([200, 700, 1700, 2200], 4000);
    expect(clapScore().textContent).toBe("Rhythm matched.");
  }));

  it("keeps listening after a knock before the rhythm, and does not count it", () => withFakeMic(async (mic) => {
    const hear = await listenTo(mic, [500, 500, 250, 250]);
    hear([200], 3000);
    expect(clapScore()).toBeNull();
    hear([3200, 3700, 4200, 4450, 4700], 6000);
    expect(clapScore().textContent).toBe("Rhythm matched. A sound apart from the rhythm was ignored.");
  }));

  it("ends a take with a clap missing after a long pause, or when told to", () => withFakeMic(async (mic) => {
    const claps = [200, 700, 1200, 1450];
    const waited = await listenTo(mic, [500, 500, 250, 250]);
    waited(claps, 6000);
    expect(clapScore()).toBeNull();
    waited(claps, 6600);
    expect(clapScore().textContent).toMatch(/note 5 was missed/);
    vi.useRealTimers();

    const told = await listenTo(mic, [500, 500, 250, 250]);
    told(claps, 2000);
    document.querySelector(".mic-clap-panel > .take-done").click();
    expect(clapScore().textContent).toMatch(/note 5 was missed/);
    expect(document.querySelector(".mic-clap-panel > .take-done").hidden).toBe(true);
  }));

  it("clears the last take's result and buttons when a new take starts", () => withFakeMic(async (mic) => {
    const hear = await listenTo(mic, [500, 500, 500]);
    hear([200, 700, 1200, 1700], 3500);
    const scoreButtons = () => [...document.querySelectorAll(".mic-clap-panel .seq-btn-row button")].filter((b) => /Score it/.test(b.textContent));
    expect(scoreButtons()).toHaveLength(1);
    document.querySelector(".mic-clap-panel .mic-start-btn").click();
    expect(scoreButtons()).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(1010);
    for (let t = 0; t <= 6500; t += 16) mic.onFrame({ t, energy: t >= 200 && t < 232 ? 0.3 : 0.001 });
    expect(scoreButtons()).toHaveLength(1);
  }));

  it("never opens the mic once the question has been left during playback", () => withFakeMic(async (mic) => {
    instance.router.navigate("quiz", { single: clapQuestion([500, 500]) });
    vi.useFakeTimers();
    document.querySelector(".mic-clap-panel .mic-start-btn").click();
    await vi.advanceTimersByTimeAsync(100);
    instance.router.navigate("home");
    await vi.advanceTimersByTimeAsync(2000);
    expect(mic.opened).toBe(0);
  }));
});

describe("DOM - 'session saved' cue on leaving a live quiz (issue #54)", () => {
  it("shows a saved cue when navigating away mid-session", () => {
    instance.router.navigate("quiz");
    answerCurrent();
    [...document.querySelectorAll("#main .btn")].pop().click(); // Next
    instance.router.navigate("home");
    expect(document.querySelector(".session-saved-toast")).toBeTruthy();
    expect(document.querySelector(".session-saved-toast").textContent).toMatch(/saved/i);
  });

  it("does not show the cue once the session has finished", () => {
    instance.router.navigate("quiz");
    finishSession();
    instance.router.navigate("home");
    expect(document.querySelector(".session-saved-toast")).toBeNull();
  });
});

describe("DOM - recent misses list on Progress (issue #54)", () => {
  it("records a miss on a wrong answer and lists it on the Progress view", () => {
    const baseTopic = instance.ctx.content.grades[0].topics[0];
    const fixedTopic = Object.assign({}, baseTopic, {
      questions: () => testQuestion({ prompt: "What is this?", choices: ["Right one", "Wrong one"], answer: "Right one" }),
    });
    instance.router.navigate("quiz", { single: fixedTopic });
    const wrongChoice = [...document.querySelectorAll(".choice")].find((b) => b.textContent.includes("Wrong one"));
    wrongChoice.click();

    expect(instance.store.get().misses.length).toBe(1);
    expect(instance.store.get().misses[0].prompt).toMatch(/What is this/);
    expect(instance.store.get().misses[0].yourAnswer).toMatch(/Wrong one/);
    expect(instance.store.get().misses[0].correctAnswer).toMatch(/Right one/);

    instance.router.navigate("progress");
    const text = document.querySelector("#main").textContent;
    expect(text).toMatch(/Recent misses/);
    expect(text).toMatch(/What is this/);
    expect(text).toMatch(/Wrong one/);
    expect(text).toMatch(/Right one/);
  });
});

describe("DOM - repeated misconceptions (issue #77)", () => {
  const keysigTopic = () => Object.assign({}, instance.ctx.content.grades[0].topics[0], {
    questions: () => testQuestion({
      prompt: "How many sharps or flats in D major?", choices: ["2 sharps", "2 flats"], answer: "2 sharps",
      meta: { type: "keysig", key: "D", mode: "major" },
    }),
  });
  const answerWrong = () => {
    instance.router.navigate("quiz", { single: keysigTopic() });
    [...document.querySelectorAll(".choice")].find((b) => b.textContent.includes("2 flats")).click();
  };

  it("diagnoses the slip, adds the rule when it repeats, and lists it on Progress", () => {
    answerWrong();
    expect(document.querySelector(".diag-line").textContent).toMatch(/You may have/);
    expect(document.querySelector(".diag-repeat")).toBeNull();

    answerWrong();
    expect(document.querySelector(".diag-repeat").textContent).toMatch(/come up 2 times/);
    expect(instance.store.get().misconceptionLog.map((e) => e.id)).toEqual(["keysig-direction", "keysig-direction"]);

    instance.router.navigate("progress");
    const card = document.querySelector(".patterns-card");
    expect(card.textContent).toMatch(/Key signatures: sharp keys and flat keys/);
    expect(card.textContent).toMatch(/2 times recently/);
    expect(card.textContent).not.toMatch(/test\.dom|keysig-direction/);
  });

  it("does not log a slip for 'I don't know'", () => {
    instance.router.navigate("quiz", { single: keysigTopic() });
    const idk = document.querySelector(".idk-btn");
    if (idk) idk.click();
    expect(instance.store.get().misconceptionLog).toEqual([]);
  });
});

describe("DOM - drilling one skill", () => {
  const BARLINES = ["rhythm.barlines.g1", "rhythm.barlines.g2", "rhythm.barlines.g3"];
  const skillRow = (re) => [...document.querySelectorAll(".skills-card .skill-row")].find((r) => re.test(r.textContent));
  const rowButton = (row, text) => [...row.querySelectorAll("button")].find((b) => b.textContent === text);
  const answeredIds = (inst) => Object.keys(inst.store.srsMap()).sort();

  it("lists a lesson's skills with their review status and drills just the one picked", () => {
    instance.router.navigate("learn", "g3-compound");
    const card = document.querySelector(".skills-card");
    expect(card.querySelector("h2.card-title").textContent).toBe("Skills in this topic");
    const row = skillRow(/Add bar lines in compound time/);
    expect(row.querySelector(".pill").textContent).toBe("New");
    rowButton(row, "Drill").click();
    expect(instance.router.getCurrent()).toBe("quiz");
    finishSession();
    expect(answeredIds(instance)).toEqual(["rhythm.barlines.g3"]);
  });

  it("shows an objective's own SRS status", () => {
    scaffold();
    const due = { box: 1, seen: 3, correct: 1, streak: 0, lapses: 2, avgMs: 1500, lastSeen: 0, dueAt: 0 };
    app.boot({ document, storage: fakeStore(Object.assign({}, RETURNING, { stateVersion: 3, srs: { "rhythm.barlines.g3": due } })), now: () => NOW, seed: "s" })
      .router.navigate("learn", "g3-compound");
    expect(skillRow(/Add bar lines in compound time/).querySelector(".pill").textContent).toBe("Due, needs work");
    expect(skillRow(/Beam/).querySelector(".pill").textContent).toBe("New");
  });

  it("drills a skill across the grades up to this one, and offers each missed objective again", () => {
    instance.router.navigate("learn", "g3-compound");
    const across = rowButton(skillRow(/Add bar lines in compound time/), "Across grades");
    expect(across.getAttribute("aria-label")).toMatch(/Grades 1-3: drill across grades$/);
    across.click();
    finishSession();
    expect(answeredIds(instance)).toEqual(BARLINES);

    const missed = document.querySelector(".miss-review");
    const rows = [...missed.querySelectorAll(".miss-review-row")];
    expect(rows.length).toBeGreaterThan(0);
    rows.forEach((row) => expect(row.querySelectorAll(":scope > button")).toHaveLength(1));
    const again = [...missed.querySelectorAll("button")].find((b) => /Add bar lines in simple time/.test(b.getAttribute("aria-label")));
    expect(again.textContent).toBe("Drill again");
    again.click();
    expect(instance.router.getCurrent()).toBe("quiz");
    expect(document.querySelector(".topic-label").textContent).toMatch(/^Grade 1/);
  });

  it("keeps a drill shorter than its grades to the nearest ones, and the skill it was opened from", () => {
    scaffold();
    instance = app.boot({ document, storage: fakeStore({ ...RETURNING, settings: { ...RETURNING.settings, sessionLength: 5 } }), now: () => NOW, seed: "s" });
    const { content, topics } = globalThis.MTT;
    const topic = topics.list(content, { quizable: true }).find((t) => t.objectives.some((o) => o.id === "keys.signature.g4"));
    instance.router.navigate("learn", topic.id);
    rowButton(skillRow(/Recognise Grade 4 key signatures/), "Across grades").click();
    finishSession();
    expect(answeredIds(instance).sort()).toEqual(["keys.signature.g4", "keys.signature.major.g2", "keys.signature.major.g3",
      "keys.signature.minor.g2", "keys.signature.minor.g3"]);
  });

  it("resumes a cross-grade drill with the same objectives, not their whole topics", () => {
    instance.router.navigate("learn", "g3-compound");
    rowButton(skillRow(/Add bar lines in compound time/), "Across grades").click();
    answerCurrent();
    [...document.querySelectorAll("#main .btn")].pop().click();

    scaffold();
    const reloaded = app.boot({ document, storage: fakeStore(instance.store.get()), now: () => NOW, seed: "other" });
    expect(document.querySelector("#main").textContent).toMatch(/Add bar lines in compound time, Grades 1-3/);
    buttonByText(/^Resume$/).click();
    expect(document.querySelector(".progress-count").textContent).toBe("2 / 10");
    finishSession();
    expect(answeredIds(reloaded)).toEqual(BARLINES);
  });

  it("offers a drill on an aural lesson's skills too", () => {
    instance.router.navigate("aural", "g4-aural-time");
    const rows = document.querySelectorAll(".skills-card .skill-row");
    expect(rows.length).toBeGreaterThan(0);
    rowButton(rows[0], "Drill").click();
    expect(instance.router.getCurrent()).toBe("quiz");
  });

  it("drills a recent miss's objective from Progress", () => {
    scaffold();
    const miss = {
      topicId: "g3-compound", topicTitle: "Compound time", objectiveId: "rhythm.barlines.g3",
      objectiveTitle: "Add bar lines in compound time", grade: 3, prompt: "Add the bar lines.",
      yourAnswer: "x", correctAnswer: "y", at: NOW, misconceptions: [],
    };
    const seen = { box: 1, seen: 1, correct: 0, streak: 0, lapses: 1, avgMs: 1500, lastSeen: 0, dueAt: NOW + 1e9 };
    const state = Object.assign({}, RETURNING, { stateVersion: 3, srs: { "rhythm.barlines.g3": seen }, misses: [miss] });
    const inst = app.boot({ document, storage: fakeStore(state), now: () => NOW, seed: "m" });
    inst.router.navigate("progress");
    const drill = document.querySelector(".misses-card button[aria-label='Drill Add bar lines in compound time']");
    drill.click();
    finishSession();
    expect(answeredIds(inst)).toEqual(["rhythm.barlines.g3"]);
  });
});
