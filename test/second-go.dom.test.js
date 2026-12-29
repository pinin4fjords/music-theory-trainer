// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { answerCurrent, bootApp, buttonByText, finishSession, giveUp, main } from "./app-harness.js";
import momentStaves from "../src/ui/moment-staves.js";

const { answerLog, content, practiceItems, quizResume, rng, secondGo, session, srs, storage } = globalThis.MTT;

const NOW = new Date(2026, 0, 5, 19).getTime();
const DUE_LIST = "terminology.terms.g1";
const known = (dueAt, box = 4) => ({ ...srs.defaultCard(), box, seen: 6, correct: 6, streak: 6, evidence: 6, earned: 6, lastSeen: NOW - 3 * srs.DAY, dueAt });

// Every skill known and every item met, with only the list of terms due.
function state(settings) {
  const cards = session.scheduleUnits(session.gradeTopics(content, 1)).map((unit) => {
    const id = session.cardKey(unit);
    const items = Object.fromEntries(practiceItems.listFor(id).map((label) => [label, 1000]));
    return [id, { ...known(id === DUE_LIST ? NOW - 1 : NOW + 5 * srs.DAY, id === DUE_LIST ? 1 : 4), items }];
  });
  return { stateVersion: storage.CURRENT_VERSION, srs: Object.fromEntries(cards),
    settings: { grade: 1, gradeChosen: true, sound: false, sessionLength: 10, autoGrade: false, logAnswers: true, ...settings } };
}

const label = () => document.querySelector(".topic-label").textContent;
const isSecondGo = () => !!document.querySelector(".second-go-note");
const prompt = () => document.querySelector(".quiz-prompt").innerHTML;
const next = () => [...main().querySelectorAll(".btn")].pop().click();
const saved = () => quizResume.load(localStorage, NOW);
const summary = () => main().querySelector(".finish-card");
const boot = (seed, from) => bootApp({ seed, now: () => NOW, state: from || state() });

// The first seed whose session, answered wrong from the start, gives a second go.
const SEED = Array.from({ length: 30 }, (_, i) => `second-go-${i}`).find((seed) => {
  const picks = session.build({ content, settings: { grade: 1 }, srsMap: state().srs, rng: rng.create(seed), now: NOW, length: 10 });
  const at = picks.findIndex(({ q }) => practiceItems.isMemorised(q.meta.objectiveId));
  return at >= 0 && at < 5 && !practiceItems.isTrueOrFalse(picks[at].q);
});

const missAndMoveOn = () => {
  const idk = document.querySelector(".idk-btn:not(:disabled)");
  if (idk) idk.click();
  else answerCurrent();
  next();
};

function untilSecondGo() {
  for (let n = 0; n < 10 && !isSecondGo() && !summary(); n++) missAndMoveOn();
  expect(isSecondGo()).toBe(true);
}

describe("DOM - a second go", () => {
  let inst, planned;
  const answerSecondGo = (wanted) => {
    const { answer } = planned.mock.results.find(({ value }) => value).value.pick.q;
    [...document.querySelectorAll(".choice")].find((b) => (b._choice === answer) === wanted).click();
  };
  afterEach(() => vi.restoreAllMocks());
  beforeEach(() => {
    localStorage.clear();
    planned = vi.spyOn(secondGo, "plan");
    inst = boot(SEED);
    inst.router.navigate("quiz");
  });

  it.each([true, false])("answered right (%s), it is logged and changes nothing else", (wanted) => {
    untilSecondGo();
    expect(label()).toContain("second go");
    const before = structuredClone(inst.store.get());
    const progress = saved();
    answerSecondGo(wanted);
    giveUp();
    expect(main().querySelector(".reveal").textContent).toContain("Second goes don't count.");
    expect(main().querySelector(".reveal").textContent).not.toContain("still counts as a miss");
    const after = inst.store.get();
    const row = answerLog.parse(after.answerLog.at(-1));
    expect(row).toMatchObject({ why: "second-go", score: wanted ? 100 : 0 });
    expect(after.answerLog).toHaveLength(before.answerLog.length + 1);
    const unlogged = ({ answerLog: _log, savedAt: _at, versions: _versions, ...rest }) => rest;
    expect(unlogged(after)).toEqual(unlogged(before));
    expect(saved()).toMatchObject({ idx: progress.idx + 1, score: progress.score, tally: progress.tally, missedQuestions: progress.missedQuestions });
  });

  it("keeps the session's length and is left out of the score", () => {
    untilSecondGo();
    expect(document.querySelector(".progress-count").textContent).toMatch(/ \/ 10$/);
    finishSession(() => { document.documentElement.scrollTop = 500; });
    expect(document.documentElement.scrollTop, "the summary opens at its top").toBe(0);
    expect(document.activeElement).toBe(summary().querySelector("h1"));
    expect(summary().querySelector(".finish-score").textContent).toContain("/ 9");
    expect(summary().textContent).toContain("left out of your score");
    expect(inst.store.get().totalAnswered).toBe(9);
  });

  it("is at the same place, asking the same, when the session is resumed", () => {
    while (!saved().secondGoes.length) missAndMoveOn();
    const kept = localStorage.getItem(quizResume.KEY);
    const rest = () => {
      const seen = [];
      finishSession(() => seen.push([label(), prompt(), isSecondGo()]));
      return seen;
    };
    const expected = rest();
    expect(expected.some(([, , second]) => second)).toBe(true);
    const progress = inst.store.get();
    inst = boot("another-seed", structuredClone(progress));
    localStorage.setItem(quizResume.KEY, kept);
    inst.router.navigate("quiz", { resume: true });
    expect(rest()).toEqual(expected);
  });

  it.each([true, false])("answered right (%s), it has its own note in the tune of a session finished later", (wanted) => {
    untilSecondGo();
    const { idx } = saved();
    answerSecondGo(wanted);
    const kept = saved();
    inst = boot("another-seed", structuredClone(inst.store.get()));
    // Only a session with a good score has a tune.
    localStorage.setItem(quizResume.KEY, JSON.stringify({ ...kept, score: 9 }));
    const tune = vi.spyOn(momentStaves, "session");
    inst.router.navigate("quiz", { resume: true });
    finishSession();
    const [, answers] = tune.mock.calls[0];
    expect(answers).toHaveLength(10);
    expect(answers[idx]).toBe(wanted);
  });

  it("is not logged when no log is kept", () => {
    inst = boot(SEED, state({ logAnswers: false }));
    inst.router.navigate("quiz");
    untilSecondGo();
    const before = structuredClone(inst.store.get());
    answerCurrent();
    expect(inst.store.get()).toEqual(before);
    expect(buttonByText(/^(Next|Finish)$/)).toBeTruthy();
  });
});
