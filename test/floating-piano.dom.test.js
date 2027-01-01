// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach, beforeAll } from "vitest";
import { bootApp, button, connectedPiano, giveUp, handInMock, main, openQuestion, tapKey } from "./app-harness.js";
import playground from "../src/ui/views/playground.js";
import strands from "../src/core/strands.js";
import content from "../src/content/index.js";
import rng from "../src/core/rng.js";
import audio from "../src/audio.js";
import music from "../src/music.js";

afterEach(() => { vi.restoreAllMocks(); });

const region = () => document.getElementById("piano");
const dock = () => region().querySelector(".piano-dock");
const opener = () => region().querySelector(".piano-open");
const tap = (midi) => tapKey(dock(), midi);
const staff = () => main().querySelector(".staff-editor").innerHTML;

describe("the floating piano", () => {
  it("can be opened on every page", () => {
    const { router } = bootApp();
    for (const route of ["home", "learn", "aural", "exams", "explore", "play", "progress", "reference", "data", "about", "credits"]) {
      router.navigate(route);
      expect(region().hidden, route).toBe(false);
    }
  });

  it("is away during a mock paper, and back as it was left for the review", () => {
    bootApp({ seed: "piano" }).router.navigate("mock");
    opener().click();
    button(/^Start the paper$/).click();
    expect(region().hidden).toBe(true);
    [...main().querySelectorAll("button")].find((b) => /overview/i.test(b.textContent)).click();
    handInMock();
    expect(region().hidden).toBe(false);
    expect(dock().hidden).toBe(false);
  });

  it("is away during the aural test", () => {
    const { router } = bootApp({ seed: "piano", sound: true });
    router.navigate("aural-test");
    expect(region().hidden).toBe(false);
    button(/^Start/).click();
    expect(region().hidden).toBe(true);
    router.navigate("home");
    expect(region().hidden).toBe(false);
  });

  it("is away in the level check until it suggests a grade, and a connected piano is not heard", async () => {
    const { midi } = await connectedPiano();
    bootApp({ midi, seed: "piano" }).router.navigate("placement");
    let staffQuestions = 0;
    for (let n = 0; n < 60 && !main().querySelector(".placement-result"); n++) {
      expect(region().hidden).toBe(true);
      expect(main().querySelector(".build-piano")).toBeNull();
      const build = main().querySelector(".build-panel");
      if (build) staffQuestions++;
      const right = [...main().querySelectorAll(".choice")].find((b) => b._choice);
      (build ? main().querySelector(".placement-skip") : right).click();
      button(/^Next$/).click();
    }
    expect(staffQuestions).toBeGreaterThan(0);
    expect(main().querySelector(".placement-result")).toBeTruthy();
    expect(region().hidden).toBe(false);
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

  describe("in practice", () => {
    const topics = [...content.grades, ...content.auralGrades].flatMap((g) => g.topics);
    let inst;
    beforeAll(() => { inst = bootApp({ seed: "piano" }); });

    it.each(topics.map((t) => [t.id, t]))("is away in %s only for a listening question", (id, topic) => {
      const q = openQuestion(inst, id, () => topic.questions(rng.create("piano")));
      expect(main().querySelector(".quiz-prompt")).toBeTruthy();
      expect(region().hidden).toBe(strands.needsSound(q));
    });

    it("comes back once a listening question is answered, not after a first wrong try", () => {
      let wrong = null;
      for (const topic of content.auralGrades.flatMap((g) => g.topics)) {
        const q = openQuestion(inst, topic.id, () => topic.questions(rng.create("piano")));
        const choices = [...main().querySelectorAll(".choice")];
        wrong = choices.length > 2 && choices.find((b) => b._choice !== q.answer);
        if (wrong) break;
      }
      wrong.click();
      expect(region().hidden).toBe(true);
      giveUp();
      expect(region().hidden).toBe(false);
    });
  });

  it.each(playground.ACTIVITIES.map(({ id }) => id))("is away in %s only if it is played or sung by ear", (id) => {
    const { router } = bootApp();
    router.navigate("play", id);
    expect(region().hidden).toBe(["call-response", "sing-in-tune"].includes(id));
    router.navigate("play");
    expect(region().hidden).toBe(false);
  });

  it("comes back in Call and response once the tune is shown", async () => {
    const { midi, press } = await connectedPiano();
    vi.spyOn(audio, "events").mockImplementation(() => {});
    vi.spyOn(audio, "after").mockImplementation((fn) => { fn(); });
    bootApp({ midi, seed: "piano", sound: true }).router.navigate("play", "call-response");
    const [, start] = /starts on (\S+)\./.exec(main().textContent);
    button(/Start/).click();
    // A semitone above the first note is wrong in any octave.
    press(music.pitchClass(start) + 25);
    expect(main().querySelector(".echo-reveal").hidden).toBe(false);
    expect(region().hidden).toBe(false);
    button(/^Try it again$/).click();
    expect(region().hidden).toBe(true);
  });

  it.each([["play", "finish-tune"], ["explore", "build-triads"], ["explore", "three-minors"], ["explore", "keyboard"]])("writes on the staff in %s/%s", (section, id) => {
    bootApp({ seed: "piano" }).router.navigate(section, id);
    opener().click();
    const before = staff();
    tap(68);
    tap(73);
    expect(staff()).not.toBe(before);
  });

  it("adds a note and takes it away in Build, and checks one against a scale", () => {
    bootApp().router.navigate("play", "scales-chords");
    opener().click();
    button(/^Build$/).click();
    const slots = () => main().querySelectorAll(".staff-editor .note-slot").length;
    const before = slots();
    tap(74);
    expect(slots()).toBe(before + 1);
    tap(74);
    expect(slots()).toBe(before);
    button(/^Scale$/).click();
    tap(61);
    expect(main().querySelector(".pg-played").textContent).toMatch(/not in this scale/);
  });

  it("goes back to the question's staff when an explainer over it closes", () => {
    const { ctx } = bootApp();
    const heard = [];
    ctx.piano.listen({ hint: "question", play: () => heard.push("question") });
    const stop = ctx.piano.listen({ hint: "explainer", play: () => heard.push("explainer") });
    opener().click();
    tap(60);
    stop();
    tap(60);
    expect(heard).toEqual(["explainer", "question"]);
    expect(dock().querySelector(".piano-dock-hint").textContent).toBe("question");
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
