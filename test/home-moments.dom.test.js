// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { answerCurrent, bootApp, finishSession, main } from "./app-harness.js";
import audio from "../src/audio.js";
import quizResume from "../src/core/quiz-resume.js";
import srs from "../src/core/srs.js";
import momentStaves from "../src/ui/moment-staves.js";
import question from "../src/ui/quiz/question.js";

const NOW = new Date(2026, 2, 14, 21).getTime();
const progress = (extra) => ({ stateVersion: 4, srs: {}, totalAnswered: 400, settings: { grade: 4, gradeChosen: true, sound: true }, ...extra });

afterEach(() => { vi.restoreAllMocks(); audio.setEnabled(true); });

describe("Home when the day's practice is done", () => {
  it.each([[12, "12 days in a row"], [1, "Day one"], [0, "Day one"], [undefined, "Day one"], ["<b>7</b>", "Day one"]])("copes with a saved streak of %s", (streak, text) => {
    bootApp({ state: progress({ streak, lastDay: srs.dayKey(NOW) }), now: () => NOW });
    expect(main().querySelector("h1").textContent).toBe("Done for today");
    expect(main().querySelector(".done-streak").textContent).toContain(text);
    expect(main().querySelector(".streak-notes")).toBeTruthy();
  });

  it("starts the next day afresh in an app left open", () => {
    let now = NOW;
    bootApp({ state: progress({ streak: 3, lastDay: srs.dayKey(NOW) }), now: () => now });
    const look = () => document.dispatchEvent(new Event("visibilitychange"));
    const before = main().firstElementChild;
    look();
    expect(main().firstElementChild).toBe(before);
    now += 10 * 3600000;
    look();
    expect(main().querySelector("h1").textContent).toBe("Today’s practice");
    expect(main().querySelector(".moment")).toBeNull();
  });
});

describe("the end of a session", () => {
  function finish({ sound = true, good = true } = {}) {
    vi.spyOn(audio, "isReady").mockReturnValue(true);
    const inst = bootApp({ seed: "moments", now: () => NOW, state: progress({ settings: { grade: 4, gradeChosen: true, sound } }) });
    inst.router.navigate("quiz");
    answerCurrent();
    const saved = JSON.parse(localStorage.getItem(quizResume.KEY));
    // The later answers are all wrong, so the good session is put near its end with a high score.
    if (good) Object.assign(saved, { idx: saved.total - 1, score: saved.total - 1, missedQuestions: [] });
    inst.router.navigate("home");
    localStorage.setItem(quizResume.KEY, JSON.stringify(saved));
    const events = vi.spyOn(audio, "events").mockImplementation(() => {});
    inst.router.navigate("quiz", { resume: true });
    finishSession();
    return events;
  }

  it("has a tune and a cadence after a good one", () => {
    const events = finish();
    expect(main().querySelector(".finish-card.moment .session-tune .staff")).toBeTruthy();
    const chords = events.mock.calls.at(-1)[0];
    expect(chords.map((event) => event.notes.length)).toEqual([4, 4]);
  });

  it("has neither after a hard one", () => {
    const events = finish({ good: false });
    expect(main().querySelector(".finish-card")).toBeTruthy();
    expect(main().querySelector(".moment, .session-tune")).toBeNull();
    expect(events.mock.calls.filter(([sound]) => sound.length === 2 && sound.every((e) => e.notes.length === 4))).toEqual([]);
  });

  it("has no note in its tune for a question that could not be shown, even after a resume", () => {
    const inst = bootApp({ seed: "moments", now: () => NOW, state: progress() });
    vi.spyOn(question, "mount").mockImplementationOnce(() => { throw new Error("cannot be shown"); });
    inst.router.navigate("quiz");
    answerCurrent();
    inst.router.navigate("home");
    const saved = JSON.parse(localStorage.getItem(quizResume.KEY));
    localStorage.setItem(quizResume.KEY, JSON.stringify({ ...saved, score: saved.total - 1 }));
    const tune = vi.spyOn(momentStaves, "session");
    inst.router.navigate("quiz", { resume: true });
    finishSession();
    expect(tune.mock.calls[0][1]).toHaveLength(saved.total - 1);
  });
});
