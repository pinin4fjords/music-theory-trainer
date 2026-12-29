// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import M from "../src/music.js";
import notation from "../src/notation.js";
import staffSound from "../src/staff-sound.js";
import game from "../src/ui/playground/find-interval.js";
import metre from "../src/ui/explainers/metre.js";
import { bootApp, main } from "./app-harness.js";

const open = (...to) => bootApp({ seed: "count" }).router.navigate(...to);
const key = (midi) => main().querySelector(`.kb-key[data-midi="${midi}"]`);
const marks = () => [...main().querySelectorAll(".kb-key[data-mark]")].map((k) => [Number(k.dataset.midi), k.dataset.mark]);

describe("intervals are counted in letters", () => {
  it("numbers every letter from the lower key to the higher, whichever is tapped first", () => {
    open("explore", "keyboard");
    for (let low = 60; low < 84; low++) {
      for (let high = low + 1; high <= 84; high += 3) {
        key(high).click();
        key(low).click();
        const [a, b] = M.spellTogether([low, high]);
        const { number, name } = M.interval(a, b);
        expect(marks().map(([, text]) => Number(text)), `${low} to ${high}`).toEqual(Array.from({ length: number }, (_, i) => i + 1));
        expect(main().querySelector(".iv-display").textContent).toContain(`${name}, `);
      }
    }
  });

  it("numbers one letter for each step of every interval to find", () => {
    for (const grade of [3, 4, 5, 8]) {
      for (let at = 0; at < 200; at++) {
        const asked = game.challenge("count", at, grade);
        const [low, high] = M.byPitch([asked.given, asked.wanted]);
        expect(game.counted(asked)).toHaveLength(M.interval(low, high).number);
      }
    }
  });

  it("counts up the scale to the answer at the grades that name intervals by number", () => {
    for (const grade of [1, 2]) {
      for (let at = 0; at < 200; at++) {
        const asked = game.challenge("count", at, grade);
        const steps = game.counted(asked);
        expect(`${steps.length}`).toBe(asked.name.replace(/\D/g, "") || "8");
        expect(steps[0]).toMatchObject(asked.given);
        expect(steps.at(-1)).toMatchObject(asked.wanted);
        steps.forEach((n) => expect(asked.scale.notes.some((s) => s.letter === n.letter && s.accidental === n.accidental)).toBe(true));
      }
    }
  });
});

describe("clefs start from the piano", () => {
  it("writes the key pressed in every clef, with middle C marked", () => {
    open("explore", "four-clefs");
    expect(marks()).toEqual([[60, "C"]]);
    key(55).click();
    const notes = [...main().querySelectorAll(".four-clefs .staff")].map((s) => JSON.parse(s.getAttribute("data-staff")));
    expect(notes.map(({ clef }) => clef)).toEqual(["treble", "bass", "alto", "tenor"]);
    notes.forEach((spec) => expect(M.spelledToMidi(spec.notes[0])).toBe(55));
  });
});

describe("the split beat", () => {
  it.each(metre.SPLITS.map((s) => s.label))("writes the beats under a %s", (label) => {
    open("explore", "metre");
    [...main().querySelectorAll("button")].find((b) => b.textContent === label).click();
    const staff = [...main().querySelectorAll(".staff")].pop();
    const spec = JSON.parse(staff.getAttribute("data-staff"));
    const [upper, beats] = spec.voices.map((voice, v) => staffSound.soundOf({ ...spec, voices: v ? [[], voice] : [voice] }));
    expect(beats).toHaveLength(4);
    expect(beats.every(({ at }) => upper.some((event) => Math.abs(event.at - at) < 1e-9))).toBe(true);
  });
});

describe("the notes light as they sound", () => {
  const press = (name) => [...main().querySelectorAll("button")].filter((b) => b.textContent.includes(name)).pop().click();

  it.each([
    ["the ends of a counted interval", "keyboard", () => { key(60).click(); key(67).click(); }, "In turn", 2],
    ["the beat under a split", "metre", () => press("Triplet"), "Hear it", 12],
    ["a bar of crotchets", "note-values", () => {}, "1 beat each", 4],
    ["both notes of a tie", "note-values", () => press("Dotted minim"), "Hear it", 3],
  ])("%s", async (_, page, prepare, name, count) => {
    const { router, ctx: { audio } } = bootApp({ seed: "lit", sound: true });
    vi.spyOn(audio, "events").mockImplementation(() => {});
    vi.spyOn(audio, "after").mockImplementation((fn) => fn());
    router.navigate("explore", page);
    prepare();
    await notation.hydrate(main());
    press(name);
    expect(main().querySelectorAll(".sounded")).toHaveLength(count);
  });
});
