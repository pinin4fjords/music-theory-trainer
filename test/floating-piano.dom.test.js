// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import { bootApp, giveUp, main, openQuestion } from "./app-harness.js";
import playground from "../src/ui/views/playground.js";
import strands from "../src/core/strands.js";
import content from "../src/content/index.js";
import rng from "../src/core/rng.js";
import audio from "../src/audio.js";

afterEach(() => { vi.restoreAllMocks(); });

const region = () => document.getElementById("piano");
const dock = () => region().querySelector(".piano-dock");
const opener = () => region().querySelector(".piano-open");
const tap = (midi) => dock().querySelector(`[data-midi="${midi}"]`).dispatchEvent(new MouseEvent("pointerdown", { bubbles: true, button: 0 }));

describe("the floating piano", () => {
  it.each(["home", "learn", "aural", "exams", "explore", "play", "progress", "reference", "data", "about", "credits"])("can be opened on %s", (route) => {
    bootApp().router.navigate(route);
    expect(region().hidden).toBe(false);
  });

  it.each(["mock", "aural-test", "placement"])("is away on %s, and comes back as it was left", (route) => {
    const { router } = bootApp();
    opener().click();
    router.navigate(route);
    expect(region().hidden).toBe(true);
    router.navigate("learn");
    expect(region().hidden).toBe(false);
    expect(dock().hidden).toBe(false);
  });

  it("sounds its keys, stays open from screen to screen, and closes", () => {
    const { router } = bootApp({ sound: true });
    const key = vi.spyOn(audio, "key").mockImplementation(() => {});
    opener().click();
    expect(document.activeElement).toBe(region().querySelector(".piano-close"));
    router.navigate("reference");
    tap(60);
    expect(key).toHaveBeenCalledWith(60);
    region().querySelector(".piano-close").click();
    expect(dock().hidden).toBe(true);
    expect(document.activeElement).toBe(opener());
  });

  it("offers to turn the sound on if it is off", () => {
    bootApp();
    opener().click();
    dock().querySelector(".sound-off-note button").click();
    expect(audio.isEnabled()).toBe(true);
    expect(dock().querySelector(".sound-off-note")).toBeNull();
  });

  const topics = [...content.grades, ...content.auralGrades].flatMap((g) => g.topics);
  it.each(topics.map((t) => [t.id, t]))("is away in %s only for a listening question", (id, topic) => {
    const inst = bootApp({ seed: "piano" });
    const q = openQuestion(inst, id, () => topic.questions(rng.create("piano")));
    expect(main().querySelector(".quiz-prompt")).toBeTruthy();
    expect(region().hidden).toBe(strands.needsSound(q));
    inst.router.navigate("home");
    expect(region().hidden).toBe(false);
  });

  it("comes back once a listening question is answered, not after a first wrong try", () => {
    const inst = bootApp({ seed: "piano" });
    const wrong = content.auralGrades.flatMap((g) => g.topics).map((topic) => {
      const q = openQuestion(inst, topic.id, () => topic.questions(rng.create("piano")));
      const choices = [...main().querySelectorAll(".choice")];
      return choices.length > 2 && choices.find((b) => b._choice !== q.answer);
    });
    const at = wrong.findIndex(Boolean);
    const topic = content.auralGrades.flatMap((g) => g.topics)[at];
    const q = openQuestion(inst, topic.id, () => topic.questions(rng.create("piano")));
    [...main().querySelectorAll(".choice")].find((b) => b._choice !== q.answer).click();
    expect(region().hidden).toBe(true);
    giveUp();
    expect(region().hidden).toBe(false);
  });

  it.each(playground.ACTIVITIES.map(({ id }) => id))("is away in %s only if it is played or sung by ear", (id) => {
    const { router } = bootApp();
    router.navigate("play", id);
    expect(region().hidden).toBe(["call-response", "sing-in-tune"].includes(id));
    router.navigate("play");
    expect(region().hidden).toBe(false);
  });

  it("writes on the staff in Finish the tune", () => {
    bootApp({ seed: "piano" }).router.navigate("play", "finish-tune");
    opener().click();
    const before = main().querySelector(".staff-editor").innerHTML;
    tap(66);
    tap(73);
    expect(main().querySelector(".staff-editor").innerHTML).not.toBe(before);
  });

  it("leaves help out of the score", () => {
    const inst = bootApp({ seed: "piano" });
    const topic = content.grades.flatMap((g) => g.topics).find((t) => (t.questions(rng.create("piano")).choices || []).length);
    const q = openQuestion(inst, topic.id, () => topic.questions(rng.create("piano")));
    const recorded = vi.spyOn(inst.store, "recordAnswer");
    opener().click();
    tap(60);
    [...main().querySelectorAll(".choice")].find((b) => b._choice === q.answer).click();
    expect(recorded.mock.calls[0][1]).toMatchObject({ correct: true, assisted: false });
  });
});
