// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import { bootApp, buttonByText, learnerRecord, main } from "./app-harness.js";
import audio from "../src/audio.js";
import excerpts from "../src/content/aural/excerpts.js";
import realExtracts from "../src/content/generators/extract-real.js";
import playground from "../src/ui/views/playground.js";

afterEach(() => vi.restoreAllMocks());
const key = (k) => main().querySelector(".staff-editor .note-slot").dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true }));
let seed = 0;
function openTune(options) {
  const inst = bootApp({ seed: `tune-${++seed}`, ...options });
  inst.store.chooseGrade(1 + seed % 5);
  inst.router.navigate("play", "finish-tune");
  return inst;
}

describe("the Playground", () => {
  it("lists its activities, and each opens by its own link and leads back", () => {
    const inst = bootApp();
    inst.router.navigate("play");
    for (const { id, title } of playground.ACTIVITIES) {
      buttonByText(new RegExp(title)).click();
      expect(window.location.hash).toBe(`#play/${id}`);
      expect(main().querySelector("h1").textContent).toBe(title);
      buttonByText(/← Playground/).click();
      expect(main().querySelector("h1").textContent).toBe("Playground");
    }
  });

  it("shows the list for a link to an activity that does not exist", () => {
    bootApp().router.navigate("play", "nonsense");
    expect(main().querySelector("h1").textContent).toBe("Playground");
  });
});

describe("Finish the tune", () => {
  it("keeps the composer's ending back until asked", () => {
    openTune();
    const comparison = main().querySelector(".ending-comparison");
    expect(comparison.hidden).toBe(true);
    buttonByText(/Compare with the composer/).click();
    expect(comparison.hidden).toBe(false);
  });

  it("comments on yours without showing the composer's", () => {
    openTune();
    buttonByText(/What works in mine/).click();
    expect(main().querySelector(".ending-notes").textContent).toContain("You haven't written anything yet");
    key("ArrowUp");
    expect(main().querySelector(".ending-comparison").hidden).toBe(true);
    expect(main().querySelectorAll(".ending-notes li b").length).toBeGreaterThan(0);
  });

  it("plays the opening, your ending and the composer's as one tune each", () => {
    const events = vi.spyOn(audio, "events").mockImplementation(() => {});
    openTune({ sound: true });
    buttonByText(/Compare with the composer/).click();
    const played = [/Hear the opening/, /Hear it with my ending/, /Hear the composer's/].map((label) => {
      buttonByText(label).click();
      return events.mock.calls.at(-1);
    });
    const [opening, mine, composers] = played.map(([list]) => list);
    for (const whole of [mine, composers]) {
      expect(whole.slice(0, opening.length)).toEqual(opening);
      expect(whole.length).toBeGreaterThan(opening.length);
    }
    expect(new Set(played.map(([, beatSec]) => beatSec)).size).toBe(1);
  });

  it("keeps your ending when you leave and come back, and offers a different tune", () => {
    const inst = openTune();
    key("ArrowUp");
    const drawn = () => main().querySelector(".staff-editor svg").getAttribute("aria-label") || main().querySelector(".staff-editor").textContent;
    const credit = () => main().querySelector(".excerpt-credit").textContent;
    const [before, tune] = [drawn(), credit()];
    inst.router.navigate("home");
    inst.router.navigate("play", "finish-tune");
    expect([drawn(), credit()]).toEqual([before, tune]);
    buttonByText(/Another tune/).click();
    expect(credit()).not.toBe(tune);
  });

  it("treats Start again as nothing written, and keeps each grade's tune", () => {
    const inst = openTune();
    const { grade } = inst.store.settings();
    const credit = () => main().querySelector(".about-music").textContent;
    const tune = credit();
    key("ArrowUp");
    buttonByText(/Start again/).click();
    buttonByText(/What works in mine/).click();
    expect(main().querySelector(".ending-notes").textContent).toContain("You haven't written anything yet");
    inst.store.chooseGrade(grade === 5 ? 1 : grade + 1);
    inst.router.refresh();
    inst.store.chooseGrade(grade);
    inst.router.refresh();
    expect(credit()).toBe(tune);
  });

  it("leaves the learner's record alone", () => {
    const inst = openTune();
    const before = learnerRecord(inst);
    key("ArrowUp");
    buttonByText(/Compare with the composer/).click();
    buttonByText(/Another tune/).click();
    expect(learnerRecord(inst)).toBe(before);
  });

  it("keeps its heading and the way back while the music loads", async () => {
    let loaded;
    vi.spyOn(excerpts, "settled").mockReturnValue(false);
    vi.spyOn(excerpts, "load").mockReturnValue(new Promise((resolve) => { loaded = resolve; }));
    openTune();
    const page = () => [main().querySelector("h1")?.textContent, !!buttonByText(/← Playground/)];
    expect(page()).toEqual(["Finish the tune", true]);
    expect(main().textContent).toContain("Loading");
    loaded();
    await vi.waitFor(() => expect(main().querySelector(".staff-editor")).toBeTruthy());
    expect(page()).toEqual(["Finish the tune", true]);
    expect(main().textContent).not.toContain("Loading");
  });

  it("says so when the music could not load", () => {
    vi.spyOn(realExtracts, "candidates").mockReturnValue([]);
    const inst = bootApp();
    inst.store.chooseGrade(6);
    inst.router.navigate("play", "finish-tune");
    expect(main().textContent).toContain("could not be loaded");
  });
});
