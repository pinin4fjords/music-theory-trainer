// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
// @vitest-environment jsdom
// With sound off, a question says so only when it cannot be answered without it.
import { describe, it, expect, vi } from "vitest";
import { bootApp, buttonByText, openQuestion } from "./app-harness.js";

const { audio, content, rng, topics } = globalThis.MTT;

const note = () => document.querySelector("#main .sound-off-note");
const drillable = topics.list(content);

function ask(inst, objectiveId) {
  const topic = drillable.find((t) => t.objectives.some((o) => o.id === objectiveId));
  return openQuestion(inst, topic.id, (t) => t.questions.forObjective(objectiveId, rng.create("sound-off")));
}

const WRITTEN = ["harmony.tonic-triad.construct.g2", "notation.note.read", "analysis.extract.g3"];
const LISTENING = ["aural-features.articulation.g1", "aural-pitch.sight-sing.perform.g4", "aural-pitch.memory.perform.g4"];
// These play their music from their own controls.
const SELF_PLAYED = ["aural-rhythm.pulse.perform.g1", "aural-pitch.echo.perform.g1"];

describe("with sound off", () => {
  it.each(WRITTEN)("%s offers its sound without asking for it", (id) => {
    expect(ask(bootApp({ sound: false }), id).audio).toBeTypeOf("function");
    expect(note()).toBeNull();
    expect(document.querySelector("#main .audio-btn").textContent).toMatch(/Hear it/);
  });

  it.each([...LISTENING, ...SELF_PLAYED])("%s says it needs sound, and turns it on", (id) => {
    const inst = bootApp({ sound: false });
    ask(inst, id);
    expect(note().textContent).toContain("you need it for this question");
    note().querySelector("button").click();
    expect(note()).toBeNull();
    expect(inst.store.settings().sound).toBe(true);
  });

  it("drops the note when sound is turned on elsewhere", () => {
    const inst = bootApp({ sound: false });
    ask(inst, LISTENING[0]);
    inst.store.setSetting("sound", true);
    expect(note()).toBeNull();
  });

  it.each([["aural-rhythm.pulse.perform.g1", /Play pulse/], ["aural-rhythm.clap-metre.perform.g4", /tap it on the piano/]])(
    "%s does not start a take in silence", async (id, start) => {
      ask(bootApp({ sound: false }), id);
      buttonByText(start).click();
      await Promise.resolve();
      expect(buttonByText(start).disabled).toBe(false);
      expect(document.querySelector("#main .mic-panel .sound-off-note")).toBeTruthy();
      expect(document.querySelectorAll(".sound-off-note")).toHaveLength(1);
    });

  it("asks for no sound once the question is answered another way", async () => {
    ask(bootApp({ sound: false }), SELF_PLAYED[0]);
    buttonByText(/Play pulse/).click();
    await Promise.resolve();
    expect(note()).toBeTruthy();
    document.querySelector(".mic-self-report button").click();
    expect(document.querySelector("#main .reveal")).toBeTruthy();
    expect(note()).toBeNull();
  });

  it("a lesson's example offers to turn sound on, then plays", () => {
    const inst = bootApp({ sound: false });
    inst.router.navigate("learn", "g3-compound");
    const played = vi.spyOn(audio, "events").mockImplementation(() => {});
    document.querySelector("#main .lesson-example .audio-btn").click();
    expect(played).not.toHaveBeenCalled();
    note().querySelector("button").click();
    expect(played).toHaveBeenCalledTimes(1);
    played.mockRestore();
  });

  it("an aural test keeps its playings", () => {
    bootApp({ sound: false, seed: "sound-off" }).router.navigate("aural-test");
    buttonByText(/^Start the tests$/).click();
    for (let i = 0; i < 20 && !buttonByText(/^▶ Play$/); i++) {
      buttonByText(/^Next →$/).click();
      buttonByText(/^Yes, move on$/)?.click();
    }
    const left = () => document.querySelector(".aural-test-hearings").textContent;
    const before = left();
    buttonByText(/^▶ Play$/).click();
    expect(left()).toBe(before);
    expect(note()).toBeTruthy();
  });

  it.each(SELF_PLAYED)("%s has no replay button of its own", (id) => {
    expect(ask(bootApp({ sound: false }), id).audio).toBeUndefined();
    expect(document.querySelector("#main .audio-btn")).toBeNull();
  });
});
