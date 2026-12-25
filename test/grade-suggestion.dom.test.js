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
  it.each([[4, false], [6, true]])("moving up from Grade %i says whether the exam asks for more: %s", (grade, more) => {
    playSession(bootAuto({ grade }, { [grade]: ones(20), [grade + 1]: ones(12) }, mastered(grade)));
    const card = document.querySelector(".grade-change");
    expect(card.querySelector("h2").textContent).toContain(`moved up to Grade ${grade + 1}`);
    expect(card.textContent.includes(`The Grade ${grade} exam asks for more than is practised here`)).toBe(more);
  });

  it("mixes in tagged next-grade questions and moves up, with a way back", () => {
    const app = bootAuto({ grade: 2 }, { 2: ones(20), 3: ones(12) }, mastered(2));
    const tags = playSession(app);
    expect(tags).toHaveLength(2);
    tags.forEach((label) => expect(label).toMatch(/^Grade 3 ·.*stretch$/));

    const card = document.querySelector(".grade-change");
    expect(card.querySelector("h2").textContent).toBe("🎉 You've moved up to Grade 3");
    expect(card.textContent).toMatch(/You've tried every Grade 2 theory skill practised here, and got/);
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
    expect(document.querySelector(".grade-change").textContent).toMatch(/try every Grade 2 theory skill practised here once, right or wrong: \d+ of \d+ tried so far\./);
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
    const [skills, ...scores] = lines()[0].slice(2);
    expect(skills).toBe("To move up, try every Grade 4 theory skill practised here once, right or wrong: 0 of 30 tried so far.");
    expect(scores.join(" ")).toMatch(/Grade 5 questions/);
    scores.forEach((score) => expect(score).not.toMatch(/last 0|0 of 0|skill/));
    const next = history[5] || [];
    if (next.length) expect(scores.join(" ")).toMatch(new RegExp(`${next.filter(Boolean).length} (?:of your last|right out of) ${next.length}\\b`));
  });

  it.each([[1, "1 extra skill the"], [5, "3 extra skills the"]])("says how many extras Grade %i leaves out", (grade, words) => {
    bootAuto({ grade }, {}).router.navigate("progress");
    expect(lines()[0][2]).toContain(`This leaves out ${words} exam doesn't ask about.`);
  });

  it("matches the bar's count for every grade, once skills that go past the grade are allowed for", () => {
    for (let grade = 1; grade < 8; grade++) {
      bootAuto({ grade }, {}, mastered(1)).router.navigate("progress");
      const [, total] = lines()[0][2].match(/(?:of|all) (\d+)/);
      const [, extra] = lines()[0][2].match(/leaves out (\d+) extra/) || [0, 0];
      const row = [...document.querySelectorAll(".grade-row")].find((r) => r.textContent.includes(`Grade ${grade}`));
      expect(row.textContent).toContain(`of ${Number(total) + Number(extra)} secure`);
    }
  });

  it.each([
    ["ready", ones(20), "You're getting enough Grade 3 questions right: 20 of your last 20."],
    ["part way", [1, 0, 1], "Then score 80% over your last 20 Grade 3 questions in theory sessions, or as few as 12 (2 right out of 3 so far)."],
    ["not started", [], "Grade 3 questions then join in: score 80% on those too."],
  ])("says when working-grade results hold the move up, with the next grade %s", (_, next, line) => {
    bootAuto({ grade: 2 }, { 2: Array(20).fill(0), 3: next }, mastered(2)).router.navigate("progress");
    expect(lines()[0].slice(3)).toEqual([
      "To move up, score 75% over your last 20 Grade 2 questions in theory sessions, or as few as 10 (0 right out of 20 so far).", line,
    ]);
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
    expect(lines()[1][2]).toMatch(/This level goes up to Grade 6 at most\. Much of what the exam asks for from Grade 7 has no questions here yet\.$/);
    app.store.chooseGrade(4);
    app.router.refresh();
    expect(lines()[1][2]).not.toMatch(/at most/);
  });

  it("says how a stretch is going", () => {
    const app = bootAuto({ grade: 2 }, { 2: ones(20), 3: [1, 0] }, mastered(2));
    app.router.navigate("progress");
    expect(lines()[0].slice(2)).toEqual([
      "You've tried all 23 Grade 2 theory skills practised here.",
      "To move up, score 80% over your last 20 Grade 3 questions in theory sessions, or as few as 12 (1 right out of 2 so far). They now come up among your Grade 2 ones.",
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
