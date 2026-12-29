// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { bootApp, main } from "./app-harness.js";

const choose = (id, value) => {
  const field = document.getElementById(id);
  field.value = value;
  field.dispatchEvent(new Event("change", { bubbles: true }));
};
const chips = () => [...main().querySelectorAll(".deg-chip")].map((c) => c.textContent);
const staff = () => main().querySelector("#pg-stage .staff-wrap").innerHTML;

describe("a scale in Scales and chords", () => {
  beforeEach(() => {
    bootApp({ seed: "scales" }).router.navigate("play", "scales-chords");
    choose("pg-root", "A");
  });

  it("numbers the degrees, down as well as up", () => {
    choose("pg-type", "melodicMinorAsc");
    expect(chips()).toEqual(["A 1", "B 2", "C 3", "D 4", "E 5", "F♯ 6", "G♯ 7", "A 1"]);
    choose("pg-type", "melodicMinorDesc");
    expect(chips()).toEqual(["A 1", "G 7", "F 6", "E 5", "D 4", "C 3", "B 2", "A 1"]);
  });

  it("names a 7th degree a tone below the tonic the subtonic", () => {
    const box = [...main().querySelectorAll(".pg-toggle")].find((l) => /degree names/.test(l.textContent)).querySelector("input");
    choose("pg-type", "naturalMinor");
    box.click();
    expect(chips()[6]).toBe("G 7 subtonic");
    choose("pg-type", "harmonicMinor");
    expect(chips()[6]).toBe("G♯ 7 leading note");
    box.click();
  });

  it("marks the semitones, and not in a chromatic scale", () => {
    choose("pg-type", "major");
    expect(staff()).toMatch(/notes 3-4.*notes 7-8/s);
    choose("pg-type", "chromatic");
    expect(chips()).toEqual([]);
    expect(main().querySelectorAll("#pg-kb .active").length).toBe(13);
  });
});
