// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from "vitest";
import { bootApp, buttonByText, finishSession } from "./app-harness.js";
import { masterUpTo } from "./srs-fixtures.js";

const { session, content } = globalThis.MTT;

function boot() {
  return bootApp({
    seed: "grade-suggest",
    now: () => 1700000000000,
    state: {
      stateVersion: 3,
      srs: masterUpTo(session.quizableTopics(content), 4),
      settings: { grade: 2, gradeChosen: true, sound: false, sessionLength: 5, autoGrade: false },
    },
  });
}

function playSession(inst, arg) {
  inst.router.navigate("quiz", arg);
  const tags = [];
  finishSession(() => {
    if (document.querySelector(".stretch-tag")) tags.push(document.querySelector(".topic-label").textContent);
  });
  expect(document.querySelector(".finish-card")).toBeTruthy();
  return tags;
}

let inst;
beforeEach(() => { inst = boot(); });

describe("grade suggestion", () => {
  it("offers to move up at the end of a session, and switches only when accepted", () => {
    playSession(inst);
    const card = document.querySelector(".grade-suggestion");
    expect(card.querySelector("h2").textContent).toBe("Ready for Grade 5?");
    expect(inst.store.settings().grade).toBe(2);

    buttonByText(/Switch to Grade 5/).click();
    expect(inst.store.settings().grade).toBe(5);
    expect(document.getElementById("grade-select").value).toBe("5");
    expect(card.textContent).toMatch(/now practising at Grade 5/);
  });

  it("remembers a declined suggestion at session end, but still shows it on Progress", () => {
    playSession(inst);
    buttonByText(/Stay on Grade 2/).click();
    expect(document.querySelector(".grade-suggestion")).toBeNull();
    expect(inst.store.settings().gradeSuggestionDismissed).toEqual({ from: 2, to: 5 });

    playSession(inst);
    expect(document.querySelector(".grade-suggestion")).toBeNull();

    inst.router.navigate("progress");
    expect(document.querySelector(".grade-suggestion h2").textContent).toBe("Ready for Grade 5?");
    buttonByText(/Switch to Grade 5/).click();
    expect(inst.store.settings().grade).toBe(5);
    expect(inst.store.settings().gradeSuggestionDismissed).toBeNull();
    expect(document.querySelector("#main h1").textContent).toBe("Your progress");
    expect(document.querySelector(".grade-suggestion")).toBeNull();
  });

  it("leaves single-topic practice alone", () => {
    const topic = content.grades[0].topics[0];
    playSession(inst, { single: topic });
    expect(document.querySelector(".grade-suggestion")).toBeNull();
  });
});

const mastered = (grade) => masterUpTo(session.quizableTopics(content), grade);
const ones = (n) => Array(n).fill(1);

function bootAuto(settings, gradeHistory, srs = {}) {
  return bootApp({
    seed: "auto-grade",
    now: () => 1700000000000,
    state: {
      stateVersion: 3,
      srs,
      gradeHistory,
      settings: Object.assign({ gradeChosen: true, sound: false, sessionLength: 5 }, settings),
    },
  });
}

describe("automatic grading", () => {
  it("mixes in tagged next-grade questions and moves up, with a way back", () => {
    const app = bootAuto({ grade: 2 }, { 2: ones(20), 3: ones(12) }, mastered(2));
    const tags = playSession(app);
    expect(tags).toHaveLength(2);
    tags.forEach((label) => expect(label).toMatch(/^Grade 3 ·.*stretch$/));

    const card = document.querySelector(".grade-change");
    expect(card.querySelector("h2").textContent).toBe("🎉 You've moved up to Grade 3");
    expect(card.textContent).toMatch(/You've tried every Grade 2 theory skill, and got/);
    expect(app.store.settings().grade).toBe(3);
    expect(document.getElementById("grade-select").value).toBe("3");
    expect(document.querySelector(".grade-suggestion")).toBeNull();

    buttonByText(/Stay on Grade 2 for now/).click();
    expect(app.store.settings().grade).toBe(2);
    expect(app.store.get().gradeHistory[3]).toBeUndefined();
    expect(card.textContent).toMatch(/Staying on Grade 2/);
  });

  it("reports stretch progress when the move up is not yet earned", () => {
    const app = bootAuto({ grade: 2 }, { 2: ones(20) });
    playSession(app);
    expect(app.store.settings().grade).toBe(2);
    expect(document.querySelector(".grade-change h2").textContent).toBe("Grade 3 stretch");
  });

  it("keeps a grade the learner picks after a move, until fresh results call for another", () => {
    const app = bootAuto({ grade: 3 }, { 2: ones(20), 3: ones(20) }, mastered(3));
    app.store.chooseGrade(2);
    playSession(app);
    expect(app.store.settings().grade).toBe(2);

    const up = bootAuto({ grade: 2 }, { 2: ones(20), 3: Array(20).fill(0) }, mastered(3));
    up.store.chooseGrade(3);
    playSession(up);
    expect(up.store.settings().grade).toBe(3);
  });

  it("holds a move up until every skill in the grade has come up", () => {
    const app = bootAuto({ grade: 2 }, { 2: ones(20), 3: ones(20) }, mastered(1));
    playSession(app);
    expect(app.store.settings().grade).toBe(2);
    expect(document.querySelector(".grade-change").textContent).toMatch(/try every Grade 2 theory skill at least once, right or wrong: \d+ of \d+ tried so far\./);
    expect(document.querySelector(".grade-change").textContent).toMatch(/enough Grade 3 questions right: \d+ of your last 20\./);
  });

  it("steps down after a run of poor answers", () => {
    const app = bootAuto({ grade: 3 }, { 3: Array(12).fill(0) });
    expect(playSession(app)).toHaveLength(0);
    expect(document.querySelector(".grade-change h2").textContent).toBe("Back to Grade 2 for a while");
    expect(app.store.settings().grade).toBe(2);
    buttonByText(/Keep Grade 3/).click();
    expect(app.store.settings().grade).toBe(3);
    expect(app.store.get().gradeHistory[3]).toBeUndefined();
  });

  it("does nothing on its own when switched off", () => {
    const app = bootAuto({ grade: 2, autoGrade: false }, { 2: ones(20), 3: ones(12) });
    expect(playSession(app)).toHaveLength(0);
    expect(app.store.settings().grade).toBe(2);
    expect(document.querySelector(".grade-change")).toBeNull();
  });

  it("leaves single-topic practice out of the results", () => {
    const app = bootAuto({ grade: 2 }, {});
    playSession(app, { single: content.grades[0].topics[0] });
    expect(app.store.get().gradeHistory).toEqual({});
    expect(document.querySelector(".grade-change")).toBeNull();
  });

});

describe("Your level card on Progress", () => {
  const lines = () => [...document.querySelectorAll(".level-card dl > div")]
    .map((line) => [...line.children].map((part) => part.textContent));

  it("tells the grade practised at from the level results suggest", () => {
    const app = bootAuto({ grade: 4 }, {}, mastered(2));
    app.router.navigate("progress");
    const [practising, results] = lines();
    expect(practising.slice(0, 2)).toEqual(["Practising at", "Grade 4 (adjusts automatically)"]);
    expect(results.slice(0, 2)).toEqual(["Your results suggest", "Solid through Grade 2"]);
  });

  it("opens the level check, with or without results", () => {
    [{}, mastered(2)].forEach((srs) => {
      const app = bootAuto({ grade: 2 }, {}, srs);
      app.router.navigate("progress");
      buttonByText(/^Check my level$/).click();
      expect(app.router.getCurrent()).toBe("placement");
    });
  });

  it.each([
    ["no answers", 4, {}],
    ["too few answers", 4, { 4: ones(4) }],
    ["a stretch just starting", 4, { 4: ones(20) }],
    ["a stretch under way", 4, { 4: ones(20), 5: [1, 0] }],
    ["a stretch going well", 4, { 4: ones(20), 5: ones(20) }],
    ["results that have slipped", 4, { 4: Array(20).fill(0), 5: ones(20) }],
  ])("puts the skills tried first and the score apart, with %s", (_, grade, history) => {
    bootAuto({ grade }, history).router.navigate("progress");
    const [skills, score, ...rest] = lines()[0].slice(2);
    expect(skills).toBe("To move up, try every Grade 4 theory skill at least once, right or wrong: 0 of 29 tried so far.");
    expect(score).toMatch(/^[A-Z][^.]*\.$/);
    expect(score).toMatch(/Grade 5 (questions|ones)/);
    expect(score).not.toMatch(/last 0|skill/);
    expect(score.length).toBeLessThan(130);
    expect(rest).toEqual([]);
  });

  it("matches the bar's count for every grade, once skills that go past the grade are allowed for", () => {
    for (let grade = 1; grade < 8; grade++) {
      bootAuto({ grade }, {}, mastered(1)).router.navigate("progress");
      const [, total] = lines()[0][2].match(/of (\d+)/);
      const [, extra] = lines()[0][2].match(/The (\d+) that go past/) || [0, 0];
      const row = [...document.querySelectorAll(".grade-row")].find((r) => r.textContent.includes(`Grade ${grade}`));
      expect(row.textContent).toContain(`of ${Number(total) + Number(extra)} secure`);
    }
  });

  it("says when working-grade results are what holds the move up", () => {
    bootAuto({ grade: 2 }, { 2: Array(20).fill(0), 3: ones(20) }, mastered(2)).router.navigate("progress");
    expect(lines()[0][3]).toBe("To move up, score 75% on 10 or more Grade 2 questions in theory sessions "
      + "(0 right of your last 20 so far), then do well on Grade 3 ones.");
  });

  it("says a move is one session away when everything is in place", () => {
    bootAuto({ grade: 2 }, { 2: ones(20), 3: ones(12) }, mastered(2)).router.navigate("progress");
    expect(lines()[0][3]).toBe("You're getting enough Grade 3 questions right: 12 of your last 12. Keep it up in your next theory session to move up.");
  });

  it("says there is nowhere higher to go at the top grade", () => {
    bootAuto({ grade: 8 }, {}).router.navigate("progress");
    expect(lines()[0].slice(2)).toEqual([expect.stringMatching(/^There is no higher grade/)]);
  });

  it("says how high the results line goes to a learner practising above it", () => {
    const app = bootAuto({ grade: 7 }, {}, mastered(2));
    app.router.navigate("progress");
    expect(lines()[1][2]).toMatch(/It goes up to Grade 5 at most\.$/);
    app.store.chooseGrade(4);
    app.router.refresh();
    expect(lines()[1][2]).not.toMatch(/at most/);
  });

  it("says how a stretch is going", () => {
    const app = bootAuto({ grade: 2 }, { 2: ones(20), 3: [1, 0] }, mastered(2));
    app.router.navigate("progress");
    expect(lines()[0].slice(2)).toEqual([
      "You've tried every Grade 2 theory skill: 21 of 21.",
      "To move up, score 80% on 12 or more Grade 3 questions in theory sessions (1 right of your last 2 so far).",
    ]);
  });

  it("follows the automatic grading switch while the page is open", () => {
    const app = bootAuto({ grade: 2 }, {}, mastered(4));
    app.router.navigate("progress");
    expect(document.querySelector(".grade-suggestion")).toBeNull();
    app.store.setSetting("autoGrade", false);
    expect(lines()[0].slice(1)).toEqual(["Grade 2", "Your grade changes only when you change it."]);
    expect(document.querySelector(".grade-suggestion h2").textContent).toBe("Ready for Grade 5?");
    buttonByText(/^Stay on Grade 2$/).click();
    expect(document.querySelector(".grade-suggestion")).toBeNull();
    app.store.setSetting("autoGrade", true);
    app.router.navigate("home");
    app.store.setSetting("autoGrade", false);
    expect(document.querySelector(".level-card")).toBeNull();
  });
});
