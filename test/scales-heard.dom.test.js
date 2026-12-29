// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import M from "../src/music.js";
import notation from "../src/notation.js";
import modes from "../src/ui/explainers/modes.js";
import { bootApp, main } from "./app-harness.js";

let inst, events;
const open = (...to) => {
  inst = bootApp({ seed: "scales" });
  inst.ctx.audio.setEnabled(true);
  events = vi.spyOn(inst.ctx.audio, "events").mockImplementation(() => {});
  inst.router.navigate(...to);
};
const specs = () => [...main().querySelectorAll(".playable-staff .staff")].map((s) => JSON.parse(s.getAttribute("data-staff")));
const names = (list) => list.map((n) => M.spelledName(n));
const heard = () => names(events.mock.lastCall[0].map((e) => e.notes[0]));
const button = (text) => [...main().querySelectorAll("button")].find((b) => b.textContent === text);

describe("scale pages show what they play", () => {
  it.each(modes.MODES.filter((m) => m.near).map((m) => [m.name, m]))("%s is marked where it differs from its neighbour, and nowhere else", (_name, { root, type, near, marks }) => {
    for (const tonic of [root, "C"]) {
      const [mode, other] = [type, near].map((t) => names(M.scale(tonic, t)));
      expect(mode.flatMap((n, i) => (n === other[i] ? [] : [i]))).toEqual(marks.map(([at]) => at));
    }
  });

  it("plays a mode when it is chosen, beside the scale nearest to it", () => {
    open("explore", "modes");
    button("G Mixolydian").click();
    expect(heard()).toEqual(names(M.scale("G", "mixolydian")));
    expect(specs().map(({ notes }) => names(notes))).toEqual([names(M.scale("G", "mixolydian")), names(M.scale("G", "major"))]);
  });

  it("plays melodic minor down as well as up", () => {
    open("explore", "three-minors");
    main().querySelector('[aria-label="Hear it: Melodic minor"]').click();
    expect(heard()).toEqual([..."ABCDE", "F♯", "G♯", "A", "A", ..."GFEDCBA"]);
  });

  it("plays a key when it is tapped on the circle", () => {
    open("explore", "circle-of-fifths");
    expect(events).not.toHaveBeenCalled();
    main().querySelector('[data-key="Eb"]').click();
    expect(heard()).toEqual(names(M.scale("Eb", "major")));
  });

  it("marks each note of a stave to be lit, but not its rests", async () => {
    const host = document.createElement("div");
    host.innerHTML = notation.staffHTML({ clef: "treble", notes: [{ ...M.parseSpelled("C", 5), duration: "q" }, { rest: true, duration: "q" }, { ...M.parseSpelled("D", 5), duration: "q" }] });
    await notation.hydrate(host);
    expect(host.querySelectorAll(".staff-sounding")).toHaveLength(2);
  });
});

describe("a staff editor with one note to change", () => {
  it("offers no way to move between notes", () => {
    open("explore", "three-minors");
    const editor = main().querySelector(".staff-editor");
    expect(editor.querySelector('[aria-label="Next note"]')).toBeNull();
    expect(editor.querySelector('[aria-label="Add a note"]')).toBeNull();
    expect(editor.querySelector(".staff-editor-help").textContent).not.toMatch(/between notes|a note to select/);
  });
});

describe("Scales and chords in each clef", () => {
  beforeEach(() => open("play", "scales-chords"));
  const choose = (id, value) => {
    const field = main().querySelector(`#${id}`);
    field.value = value;
    field.dispatchEvent(new Event("change", { bubbles: true }));
  };
  const MIDDLE = { treble: "B4", bass: "D3", alto: "C4", tenor: "A3" };

  it.each(Object.entries(MIDDLE))("keeps every scale near the %s stave, and on the keys shown", (clef, middle) => {
    choose("pg-clef", clef);
    for (const root of [...main().querySelector("#pg-root").options].map((o) => o.value)) {
      choose("pg-root", root);
      const [{ notes }] = specs();
      const place = (n) => n.octave * 7 + "CDEFGAB".indexOf(n.letter);
      const centre = place(M.parseSpelled(middle[0], Number(middle[1])));
      expect(Math.max(...notes.map((n) => Math.abs(place(n) - centre))), `${root} in the ${clef}`).toBeLessThanOrEqual(8);
      expect(main().querySelectorAll("#pg-kb .kb-key.active")).toHaveLength(8);
    }
  });
});
