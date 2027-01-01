// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from "vitest";
import { openPage } from "./app-harness.js";

const { audio } = globalThis.MTT;

const RETURNING = { stateVersion: 4, srs: {}, settings: { grade: 5, gradeChosen: true, sound: false, theme: "system" } };

let instance;
beforeEach(() => {
  window.location.hash = "";
  instance = openPage({ state: RETURNING, seed: "surf" });
});

function up(slot) { slot.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowUp", bubbles: true })); }

describe("DOM - interactive editors in explainers", () => {
  it("build-triads explainer renders an editor and names the triad as it changes", () => {
    instance.router.navigate("explore", "build-triads");
    const main = document.getElementById("main");
    const editor = main.querySelector(".staff-editor");
    expect(editor).toBeTruthy();
    expect(main.textContent).toMatch(/major triad/i); // default C E G is major
    // Lower the third (middle note) and the caption updates.
    const before = main.querySelector(".iv-display, .deg-row") ? main.querySelector(".iv-display, .deg-row").textContent : main.textContent;
    up(editor.querySelector(".note-slot"));
    expect(main.querySelector(".staff-editor")).toBeTruthy();
    expect(main.textContent).not.toBe(before);
  });

  it("the keyboard (intervals) explainer includes a staff builder", () => {
    instance.router.navigate("explore", "keyboard");
    const main = document.getElementById("main");
    expect(main.querySelector(".staff-editor")).toBeTruthy();
    expect(main.textContent).toMatch(/build it on the staff/i);
  });

  it("the keyboard (intervals) explainer sounds each key as it is pressed", () => {
    const key = vi.spyOn(audio, "key").mockImplementation(() => {});
    instance.router.navigate("explore", "keyboard");
    const keys = document.querySelectorAll("#main .kb-key");
    keys[0].click();
    keys[7].click();
    expect(key.mock.calls).toEqual([[60], [67]]);
    key.mockRestore();
  });

  it("the interval builder names C up to D double-flat a diminished 2nd, not a unison", () => {
    instance.router.navigate("explore", "keyboard");
    const main = document.getElementById("main");
    const top = () => [...main.querySelectorAll(".staff-editor")].pop().querySelectorAll(".note-slot")[1];
    const caption = () => [...main.querySelectorAll(".iv-display")].pop().textContent;
    expect(caption()).toMatch(/^C up to E:/);
    const key = (k) => top().dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true }));
    key("ArrowDown");
    key("f");
    key("f");
    expect(caption()).toMatch(/diminished 2nd \(0 semitones\)/);
    expect(caption()).not.toMatch(/unison/);
  });

  it("the three-minors explainer lets you raise the 7th", () => {
    instance.router.navigate("explore", "three-minors");
    const main = document.getElementById("main");
    expect(main.querySelector(".staff-editor")).toBeTruthy();
    expect(main.textContent).toMatch(/Raise the 7th yourself/i);
    const seventh = () => [...main.querySelectorAll(".staff-editor")].pop().querySelectorAll(".note-slot")[6];
    const caption = () => [...main.querySelectorAll(".iv-display")].pop().textContent;
    const press = (k) => seventh().dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true }));
    expect(caption()).toMatch(/G, a whole tone below A/);
    press("s");
    expect(caption()).toMatch(/leading note/);
    press("ArrowUp");
    expect(caption()).toMatch(/now A♯/);
    expect(caption()).not.toMatch(/whole tone/);
  });
});

describe("DOM - Playground build mode", () => {
  it("switches to a free-compose staff and updates as notes move", () => {
    instance.router.navigate("play", "scales-chords");
    const main = document.getElementById("main");
    const buildSeg = [...main.querySelectorAll(".seg button")].find((b) => b.textContent === "Build");
    expect(buildSeg).toBeTruthy();
    buildSeg.click();
    const editor = document.getElementById("main").querySelector(".staff-editor");
    expect(editor).toBeTruthy();
    // Moving a note re-renders without error and keeps the keyboard in sync.
    up(editor.querySelector(".note-slot"));
    expect(document.getElementById("main").querySelector("#pg-kb .kb-key.active")).toBeTruthy();
  });
});

describe("DOM - key names", () => {
  it("are written with signs on the circle of fifths, and read aloud in words", () => {
    instance.router.navigate("explore", "circle-of-fifths");
    const flat = /** @type {HTMLElement} */ (document.querySelector('.cof-key[data-key="Bb"]'));
    expect(flat.textContent).toBe("B♭");
    expect(flat.getAttribute("aria-label")).toBe("B flat");
    flat.click();
    expect(flat.getAttribute("aria-pressed")).toBe("true");
    expect(document.querySelector(".cof-info h2").textContent).toBe("B♭ major");
  });

  it("are written with signs in the Playground's root menu", () => {
    instance.router.navigate("play", "scales-chords");
    /** @type {HTMLElement[]} */ ([...document.querySelectorAll("#main .seg button")]).find((b) => b.textContent === "Scale").click();
    const root = /** @type {HTMLOptionElement} */ (document.querySelector('#main option[value="F#"]'));
    expect(root.textContent).toBe("F♯");
  });

  it.each(["bb major", "B♭ major"])("are found in the Reference by typing %s", (typed) => {
    instance.router.navigate("reference");
    const input = /** @type {HTMLInputElement} */ (document.getElementById("ref-search"));
    input.value = typed;
    input.dispatchEvent(new window.Event("input"));
    expect([...document.querySelectorAll(".ref-key")].map((cell) => cell.textContent)).toContain("B♭ major");
  });
});

describe("a piano on a page", () => {
  it.each(["play/scales-chords", "play/find-interval", "play/chords-in-key", "explore/keyboard", "explore/four-clefs"])("in %s ignores a touch that goes on to scroll the page, and takes a tap", (route) => {
    instance.router.navigate(...route.split("/"));
    const main = document.getElementById("main");
    if (route === "play/scales-chords") [...main.querySelectorAll("button")].find((b) => b.textContent === "Build").click();
    const before = main.innerHTML;
    const key = main.querySelector('.kb-key[data-midi="61"]:not(.active)') || main.querySelector('.kb-key[data-midi="63"]');
    const send = (type) => key.dispatchEvent(new MouseEvent(type, { bubbles: true, button: 0 }));
    send("pointerdown");
    send("pointercancel");
    expect(main.innerHTML).toBe(before);
    send("pointerdown");
    send("pointerup");
    expect(main.innerHTML).not.toBe(before);
  });
});
