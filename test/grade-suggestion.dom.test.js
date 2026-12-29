// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from "vitest";
import { bootApp, buttonByText, finishSession } from "./app-harness.js";
import { masterUpTo } from "./srs-fixtures.js";

const { content, srs, topics: topicsApi } = globalThis.MTT;

const NOW = 1700000000000;

function boot() {
  return bootApp({
    seed: "grade-suggest",
    now: () => NOW,
    state: {
      stateVersion: 4,
      srs: masterUpTo(topicsApi.list(content, { curriculum: "written" }), 4),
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

/** The checklist for moving up, each step as "label: value". */
const steps = (root = document) => [...root.querySelectorAll(".move-up li")]
  .map((li) => [...li.children].filter((part) => part.matches("span:not(.move-up-bar)")).map((part) => part.textContent).join(": "));

describe("grade suggestion", () => {
  it("offers to move up at the end of a session, and switches only when accepted", () => {
    playSession(inst);
    const card = document.querySelector(".grade-suggestion");
    expect(card.querySelector("h2").textContent).toBe("Ready for Grade 5?");
    expect(inst.store.settings().grade).toBe(2);

    buttonByText(/Switch to Grade 5/).click();
    expect(inst.store.settings().grade).toBe(5);
    expect(document.getElementById("grade-select").value).toBe("5");
    expect(card.textContent).toMatch(/now practising theory at Grade 5/);
    expect(document.activeElement).toBe(card.querySelector("h2"));
  });

  it("remembers a declined suggestion at session end, but still shows it on Progress", () => {
    playSession(inst);
    buttonByText(/Stay on Grade 2/).click();
    expect(document.querySelector(".grade-suggestion")).toBeNull();
    expect(inst.store.settings().gradeSuggestionDismissed).toEqual({ from: 2, to: 5 });
    expect(document.activeElement).toBe(document.querySelector("#main h1"));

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

const mastered = (grade) => masterUpTo(topicsApi.list(content, { curriculum: "written" }), grade);
/** The same with nothing due, so that there is no backlog to hold next-grade questions back. */
const keptUp = (grade) => Object.fromEntries(Object.entries(mastered(grade)).map(([id, card]) => [id, { ...card, lastSeen: NOW, dueAt: NOW + 5 * srs.DAY }]));
const ones = (n) => Array(n).fill(1);

function bootAuto(settings, gradeHistory, srsMap = {}) {
  return bootApp({
    seed: "auto-grade",
    now: () => NOW,
    state: {
      stateVersion: 4,
      srs: srsMap,
      gradeHistory,
      settings: Object.assign({ gradeChosen: true, sound: false, sessionLength: 5 }, settings),
    },
  });
}

describe("automatic grading", () => {
  it.each([[4, false], [6, true]])("moving up from Grade %i says whether the exam asks for more: %s", (grade, more) => {
    playSession(bootAuto({ grade }, { [grade]: ones(20), [grade + 1]: ones(12) }, mastered(grade)));
    const card = document.querySelector(".grade-change");
    expect(card.querySelector("h1").textContent).toContain(`moved up to Grade ${grade + 1}`);
    expect(card.textContent.includes(`The Grade ${grade} exam asks for more than is practised here`)).toBe(more);
  });

  it("mixes in tagged next-grade questions and moves up, with a way back", () => {
    const app = bootAuto({ grade: 2 }, { 2: ones(20), 3: ones(12) }, keptUp(2));
    const tags = playSession(app);
    expect(tags).toHaveLength(2);
    tags.forEach((label) => expect(label).toMatch(/^Grade 3 ·.*stretch$/));

    const card = document.querySelector(".grade-change");
    expect(card.querySelector("h1").textContent).toBe("🎉 You've moved up to Grade 3");
    expect(card.textContent).toMatch(/You've tried every Grade 2 theory skill practised here, know at least half of its terms and names, and got/);
    expect(app.store.settings().grade).toBe(3);
    expect(document.getElementById("grade-select").value).toBe("3");
    expect(document.querySelector(".grade-suggestion")).toBeNull();

    buttonByText(/Stay on Grade 2 for now/).click();
    expect(app.store.settings().grade).toBe(2);
    expect(app.store.get().gradeHistory[3]).toBeUndefined();
    expect(card.textContent).toMatch(/Staying on Grade 2/);
    expect(document.activeElement).toBe(card.querySelector("h1"));
  });

  it("tells a screen reader of an offered move", async () => {
    playSession(boot());
    await vi.waitFor(() => expect(document.querySelector("[aria-live=assertive]").textContent)
      .toMatch(/^Ready for Grade 5\? Session complete\./));
  });

  it("opens the summary with a move up, and tells a screen reader of it", async () => {
    playSession(bootAuto({ grade: 2 }, { 2: ones(20), 3: ones(12) }, keptUp(2)));
    const card = document.querySelector(".grade-change.promoted");
    expect(card.parentElement.firstElementChild).toBe(card);
    expect(document.querySelectorAll("#main h1")).toHaveLength(1);
    expect(document.activeElement).toBe(card.querySelector("h1"));
    expect(document.querySelectorAll("#main .moment")).toHaveLength(1);
    await vi.waitFor(() => expect(document.querySelector("[aria-live=assertive]").textContent)
      .toMatch(/^Moved up to Grade 3 in theory\. Session complete\./));
  });

  it.each([
    ["a move down", () => bootAuto({ grade: 3 }, { 3: Array(12).fill(0) }), ".grade-change"],
    ["an offered move", boot, ".grade-suggestion"],
  ])("puts %s straight after the score", (_, start, selector) => {
    playSession(start());
    expect(document.querySelector(".finish-card").nextElementSibling.matches(selector)).toBe(true);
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
    const [skills, , , next] = steps(document.querySelector(".grade-change"));
    expect(skills).toMatch(/^Grade 2 theory skills tried: \d+ of \d+$/);
    expect(next).toMatch(/^Grade 3 score, done: \d+%$/);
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

  it("leaves questions on lists less than half known out of the results", () => {
    const srsMap = Object.fromEntries(Object.entries(keptUp(2)).map(([id, card]) => [id, { ...card, items: {} }]));
    const app = bootAuto({ grade: 2, sessionLength: 10 }, {}, srsMap);
    playSession(app);
    const results = () => Object.values(app.store.get().gradeHistory).flat().length;
    expect(results()).toBeLessThanOrEqual(8);
    expect(results()).toBeGreaterThan(0);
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
    const [practising, results, aural] = lines();
    expect(practising.slice(0, 2)).toEqual(["Theory practice", "Grade 4 (adjusts automatically)"]);
    expect(aural).toEqual(["Aural practice", "Grade 4"]);
    expect(results.slice(0, 2)).toEqual(["Your theory results suggest", "Solid through Grade 2"]);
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
    ["no answers", {}, "needs 75%", "needs 80%"],
    ["too few answers", { 4: ones(4) }, "4 of 4 right, needs 75% over 10 answers", "needs 80%"],
    ["a stretch just starting", { 4: ones(20) }, "done: 100%", "needs 80%"],
    ["a stretch under way", { 4: ones(20), 5: [1, 0] }, "done: 100%", "1 of 2 right, needs 80% over 12 answers"],
    ["a stretch going well", { 4: ones(20), 5: ones(20) }, "done: 100%", "done: 100%"],
    ["a stretch going badly", { 4: ones(20), 5: [...ones(6), ...Array(6).fill(0)] }, "done: 100%", "50%, needs 80%"],
    ["results that have slipped", { 4: Array(20).fill(0), 5: ones(20) }, "0%, needs 75%", "done: 100%"],
  ])("puts the skills tried first and each score apart, with %s", (_, history, here, next) => {
    bootAuto({ grade: 4 }, history).router.navigate("progress");
    const score = (grade, value) => `Grade ${grade} score${value.startsWith("done") ? ", " : ": "}${value}`;
    expect(steps()).toEqual(["Grade 4 theory skills tried: 0 of 30", expect.stringMatching(/^Half of Grade 4 terms known: 0 of \d+$/), score(4, here), score(5, next)]);
    expect(document.querySelector(".move-up").textContent).not.toMatch(/All done/);
  });

  it("keeps what is left to do in sight, and folds away how it works", () => {
    bootAuto({ grade: 4 }, {}).router.navigate("progress");
    expect(document.querySelector(".move-up").closest("details")).toBeNull();
    const help = document.querySelector(".level-card .help-fold");
    expect(help.open).toBe(false);
    expect(help.textContent).toContain("right or wrong");
  });

  it("tells only a learner who can move down how that happens", () => {
    [[1, false], [2, true]].forEach(([grade, can]) => {
      bootAuto({ grade }, {}).router.navigate("progress");
      expect(/moves you down/.test(document.querySelector(".level-card .help-fold").textContent)).toBe(can);
    });
  });

  it.each([[1, "1 extra skill the"], [5, "3 extra skills the"]])("says how many extras Grade %i leaves out", (grade, words) => {
    bootAuto({ grade }, {}).router.navigate("progress");
    expect(document.querySelector(".level-card .help-fold").textContent).toContain(`This leaves out ${words} exam doesn't ask about.`);
  });

  it("matches the bar's count for every grade, once skills that go past the grade are allowed for", () => {
    for (let grade = 1; grade < 8; grade++) {
      bootAuto({ grade }, {}, mastered(1)).router.navigate("progress");
      const [, total] = steps()[0].match(/of (\d+)$/);
      const [, extra] = document.querySelector(".level-card .help-fold").textContent.match(/leaves out (\d+) extra/) || [0, 0];
      const row = [...document.querySelectorAll(".grade-row")].find((r) => r.textContent.includes(`Grade ${grade}`));
      const counted = [...row.querySelectorAll(".skill-key > span")].reduce((sum, part) => sum + parseInt(part.textContent, 10), 0);
      expect(counted).toBe(Number(total) + Number(extra));
    }
  });

  it("says a move is one session away when everything is in place", () => {
    bootAuto({ grade: 2 }, { 2: ones(20), 3: ones(12) }, mastered(2)).router.navigate("progress");
    expect(steps()).toEqual(["Grade 2 theory skills tried, done: 23 of 23", expect.stringMatching(/^Half of Grade 2 terms known, done: (\d+) of \1$/), "Grade 2 score, done: 100%", "Grade 3 score, done: 100%"]);
    expect(document.querySelector(".move-up").textContent).toContain("All done. Keep it up in your next theory session to move up.");
  });

  it("says there is nowhere higher to go at the top grade", () => {
    bootAuto({ grade: 8 }, {}).router.navigate("progress");
    expect(lines()[0].slice(2)).toEqual(["This is the highest grade."]);
    expect(steps()).toEqual([]);
    expect(document.querySelector(".level-card .help-fold").textContent).toContain("under 50% at Grade 8, from at least 12 answers, moves you down to Grade 7");
  });

  it("follows the automatic grading switch while the page is open", () => {
    const app = bootAuto({ grade: 2 }, {}, mastered(4));
    app.router.navigate("progress");
    expect(document.querySelector(".grade-suggestion")).toBeNull();
    app.store.setSetting("autoGrade", false);
    expect(lines()[0].slice(1)).toEqual(["Grade 2", "Your theory grade changes only when you change it."]);
    expect(document.querySelector(".grade-suggestion h2").textContent).toBe("Ready for Grade 5?");
    buttonByText(/^Stay on Grade 2$/).click();
    expect(document.querySelector(".grade-suggestion")).toBeNull();
    app.store.setSetting("autoGrade", true);
    app.router.navigate("home");
    app.store.setSetting("autoGrade", false);
    expect(document.querySelector(".level-card")).toBeNull();
  });
});
