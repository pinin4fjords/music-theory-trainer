// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import M from "../src/music.js";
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
  it.each(metre.SPLITS.map((s) => [s.label, s.id]))("writes the beats under a %s", (label) => {
    open("explore", "metre");
    [...main().querySelectorAll("button")].find((b) => b.textContent === label).click();
    const staff = [...main().querySelectorAll(".staff")].pop();
    const [, beats] = JSON.parse(staff.getAttribute("data-staff")).voices;
    expect(beats).toHaveLength(4);
    expect(new Set(beats.map((n) => n.at)).size).toBe(4);
  });
});
