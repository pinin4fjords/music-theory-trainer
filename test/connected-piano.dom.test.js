// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { bootApp, buttonByText, connectedPiano, fakePiano, main, tapKey } from "./app-harness.js";
import tunes from "../src/content/tunes.js";
import rng from "../src/core/rng.js";
import playground from "../src/ui/views/playground.js";
import explainers from "../src/ui/explainers/registry.js";
import digDeeper from "../src/ui/dig-deeper.js";
import content from "../src/content/index.js";

beforeEach(() => { vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] }); });
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

const text = (selector) => main().querySelector(selector).textContent;
const hint = () => [...main().querySelectorAll(".piano-hint")].filter((el) => !el.closest("[hidden]"));
const slots = () => [...main().querySelectorAll(".staff-editor .note-slot")].map((s) => s.getAttribute("aria-label"));

async function open(...where) {
  const { midi, press } = await connectedPiano();
  const inst = bootApp({ midi, seed: "connected" });
  inst.router.navigate(...where);
  const strike = (...notes) => { notes.forEach((n) => press(n)); vi.advanceTimersByTime(100); };
  return { inst, midi, strike };
}
async function openBuild() {
  const opened = await open("play", "scales-chords");
  buttonByText(/^Build$/).click();
  return opened;
}

const TAKES_NOTES = ["four-clefs", "finish-tune", "scales-chords", "keyboard", "build-triads", "three-minors"];

describe("a connected piano", () => {
  it("moves the interval page's keys to what is played, up to two octaves apart", async () => {
    const { strike } = await open("explore", "keyboard");
    strike(36, 43);
    expect([...main().querySelectorAll(".kb-key[data-mark]")].map((k) => k.dataset.mark)).toEqual(["1", "2", "3", "4", "5"]);
    expect(text(".iv-display")).toContain("perfect 5th");
    strike(21, 108);
    expect(text(".iv-display")).toContain("more than two octaves");
  });

  const screens = [...playground.ACTIVITIES.map(({ id }) => ["play", id]), ...content.explainers.filter(({ id }) => explainers.get(id)).map(({ id }) => ["explore", id])];
  it.each(screens)("is heard on %s/%s if the screen has notes to place or keys to press", async (section, id) => {
    const { strike } = await open(section, id);
    const takesNotes = !!main().querySelector(".staff-editor, .kb");
    expect(takesNotes || !TAKES_NOTES.includes(id)).toBe(true);
    if (!takesNotes) return;
    const before = main().innerHTML;
    strike(66, 70);
    expect(main().innerHTML).not.toBe(before);
    expect(hint().length).toBeGreaterThan(0);
  });

  it("writes and names what is played in Build", async () => {
    const { strike } = await openBuild();
    strike(63, 67, 70);
    expect(text(".deg-chip")).toBe("E♭ - G - B♭ · major triad, root position");
    strike(60, 63);
    expect(text(".deg-chip")).toBe("C - E♭ · minor 3rd");
    strike(66);
    expect(text(".deg-chip")).toBe("F♯");
    strike(40, 60, 67);
    expect(text(".deg-chip")).toMatch(/ · major triad, first inversion$/);
    strike(60, 62, 67);
    expect(text(".deg-chip")).toContain("not a triad");
  });

  it("does with the keys on the page what it does with a connected piano", async () => {
    const { inst } = await openBuild();
    const tap = (midi) => tapKey(main().querySelector("#pg-kb"), midi);
    const before = text(".deg-chip");
    tap(75);
    expect(text(".deg-chip")).not.toBe(before);
    tap(75);
    expect(text(".deg-chip")).toBe(before);
    buttonByText(/^Scale$/).click();
    tap(61);
    expect(text(".pg-played")).toMatch(/not in this scale/);
    inst.router.navigate("play");
  });

  it("copes with an arm laid along the keys", async () => {
    const { strike } = await openBuild();
    strike(...Array.from({ length: 40 }, (_, i) => 48 + i));
    expect(slots().length).toBeLessThanOrEqual(6);
  });

  it("checks a note against the scale shown, spelled as the scale spells it", async () => {
    const { inst, strike } = await open("play", "scales-chords");
    buttonByText(/^Scale$/).click();
    const root = main().querySelector("#pg-root");
    root.value = "Eb";
    root.dispatchEvent(new Event("change", { bubbles: true }));
    strike(68);
    expect(text(".pg-played")).toBe("A♭ is in this scale");
    strike(69);
    expect(text(".pg-played")).toBe("A is not in this scale");
    root.value = "A";
    root.dispatchEvent(new Event("change", { bubbles: true }));
    expect(text(".pg-played")).toBe("");
    inst.router.navigate("play");
    expect(() => strike(60)).not.toThrow();
  });

  it("picks two notes in the interval explainer, together or in turn, and plays onto the staff once it is in use", async () => {
    const { strike } = await open("explore", "keyboard");
    const [picked, built] = [...main().querySelectorAll(".iv-display")];
    strike(60);
    strike(67);
    expect(picked.textContent).toContain("perfect 5th");
    strike(60, 63);
    expect(picked.textContent).toMatch(/minor 3rd.*C4 to E♭4/);
    expect(slots()).toEqual(["C4", "E4"]);
    main().querySelector(".staff-editor .note-slot").focus();
    strike(65, 68);
    expect(built.textContent).toContain("F up to A♭: minor 3rd");
    strike(62, 66);
    expect(built.textContent).toContain("D up to F♯: major 3rd");
    expect(picked.textContent).toContain("minor 3rd");
  });

  it("names a played triad, and says when the notes are not one", async () => {
    const { strike } = await open("explore", "build-triads");
    const caption = () => text(".iv-display");
    strike(60, 63, 67);
    expect(caption()).toContain("minor triad (root C)");
    strike(60, 64);
    expect(caption()).toContain("not a recognisable triad");
    strike(60, 64, 67, 70);
    expect(caption()).toContain("not a recognisable triad");
  });

  it("writes the raised 7th of a sharp minor key as the key does in Finish the tune", async () => {
    let tune = null;
    for (const piece of tunes.pieces(5)) {
      tune = tunes.build(rng.create("sharp-minor"), 5, piece);
      if (tune && tune.key === "F#" && tune.mode === "minor") break;
    }
    expect(tune.key).toBe("F#");
    vi.spyOn(tunes, "build").mockReturnValue(tune);
    const { strike } = await open("play", "finish-tune");
    buttonByText(/Another tune/).click();
    strike(65);
    expect(slots().some((name) => name.startsWith("E sharp"))).toBe(true);
  });

  it("stops listening when an explainer opened over a lesson closes", async () => {
    const { inst, midi, strike } = await open("home");
    const subscribe = vi.spyOn(midi, "subscribe");
    const topic = { page: "explore/keyboard" };
    const link = digDeeper.button(inst.ctx, topic);
    document.body.appendChild(link);
    link.click();
    const stopped = [];
    subscribe.mock.results.forEach(({ value }) => stopped.push(value));
    expect(stopped.length).toBeGreaterThan(0);
    const body = document.querySelector(".explainer-modal-body");
    document.querySelector(".explainer-modal-close").click();
    const before = body.innerHTML;
    strike(60);
    expect(body.innerHTML).toBe(before);
  });

  it.each([56, 68, 80])("raises the 7th of A minor with a G sharp in any octave (%i)", async (midi) => {
    const { strike } = await open("explore", "three-minors");
    strike(midi);
    expect(text(".iv-display")).toContain("leading note");
  });

  it("is offered as soon as it connects, and the on-screen piano when it goes", async () => {
    const { midi } = fakePiano();
    const inst = bootApp({ midi });
    inst.router.navigate("play", "scales-chords");
    expect(hint()).toHaveLength(0);
    await midi.connect();
    expect(hint()).toHaveLength(1);
    midi.disconnect();
    expect(hint()).toHaveLength(0);
  });
});
