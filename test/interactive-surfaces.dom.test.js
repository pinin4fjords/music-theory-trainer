// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from "vitest";

const { app, audio } = globalThis.MTT;

function scaffold() {
  document.body.innerHTML = `
    <header class="appbar"><nav class="tabs">
      <button type="button" data-tab="explore">Explainers</button>
      <button type="button" data-tab="play">Playground</button>
    </nav>
      <select id="grade-select"></select>
      <span id="level">·</span><span id="streak">0</span>
      <input type="checkbox" id="sound-toggle" checked>
      <button id="theme-toggle" type="button">🌗</button>
      <select id="session-length-select"><option value="10">10</option></select>
    </header>
    <main id="main" tabindex="-1"></main>`;
}

function fakeStore(seed) {
  const m = new Map();
  if (seed) m.set("mtt.v1", JSON.stringify(seed));
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
}

const RETURNING = { stateVersion: 2, srs: {}, settings: { grade: 5, gradeChosen: true, sound: false, theme: "system" } };

let instance;
beforeEach(() => {
  window.location.hash = "";
  scaffold();
  instance = app.boot({ document, storage: fakeStore(RETURNING), now: () => 1700000000000, seed: "surf" });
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
