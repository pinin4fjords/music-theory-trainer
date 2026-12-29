// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import { bootApp, finishSession, buttonByText } from "./app-harness.js";
import audio from "../src/audio.js";
import excerpts from "../src/content/aural/excerpts.js";
import printedScore from "../src/ui/printed-score.js";

afterEach(() => vi.restoreAllMocks());
const card = () => document.querySelector("#main .encore-card");
function finish(options) {
  const inst = bootApp({ seed: "encore", ...options });
  inst.router.navigate("quiz");
  finishSession();
  return inst;
}

describe("the encore at the end of a session", () => {
  it("credits its piece, comes after the score, and plays only when asked", () => {
    const events = vi.spyOn(audio, "events").mockImplementation(() => {});
    finish({ sound: true });
    const before = events.mock.calls.length;
    expect(document.querySelector("#main .finish-card").compareDocumentPosition(card()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(card().querySelector(".excerpt-credit").textContent).toMatch(/\(\d{4}-\d{4}\)/);
    card().querySelector(".audio-btn").click();
    expect(events.mock.calls.length).toBe(before + 1);
  });

  it("shows the melody beside the button, or the button alone where there is no melody to show", () => {
    finish();
    expect(card().querySelector(".playable-staff .melody-lines .staff")).toBeTruthy();
    vi.spyOn(printedScore, "melodySpecs").mockReturnValue(null);
    finish();
    expect(card().querySelector(".melody-lines")).toBeNull();
    expect(card().querySelector(".audio-row > .audio-btn")).toBeTruthy();
  });

  it("leads to finishing a tune in the Playground", () => {
    finish();
    card().querySelector(".dig-deeper").click();
    expect(window.location.hash).toBe("#play/finish-tune");
  });

  it("offers to turn sound on when it is off", () => {
    const events = vi.spyOn(audio, "events").mockImplementation(() => {});
    finish({ sound: false });
    card().querySelector(".audio-btn").click();
    expect(events).not.toHaveBeenCalled();
    expect(card().querySelector(".sound-off-note")).toBeTruthy();
  });

  it("is missing, and the summary complete, when the music could not load", () => {
    vi.spyOn(excerpts, "matching").mockReturnValue([]);
    finish();
    expect(card()).toBeNull();
    expect(buttonByText(/^Back home$/)).toBeTruthy();
  });
});
