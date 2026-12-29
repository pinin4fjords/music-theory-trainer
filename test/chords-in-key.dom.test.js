// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import M from "../src/music.js";
import chordsData from "../src/content/data/chords.js";
import game from "../src/ui/playground/chords-in-key.js";
import { bootApp, learnerRecord, main, tapKey } from "./app-harness.js";

const midis = (notes) => notes.map((n) => M.spelledToMidi(n));

describe("chords in a key", () => {
  it.each(game.KEYS.map((home) => [`${home.key} ${home.mode}`, home]))("names every chord of %s in every position", (_name, home) => {
    const chords = game.chordsOf(home);
    chords.forEach(({ notes, roman }, chord) => notes.forEach((_n, inversion) => {
      const played = midis(M.invert(notes, inversion));
      expect(game.chordPlayed(home, [...played].reverse()), roman).toEqual({ chord, inversion });
      expect(game.chordText(home, chords[chord], inversion)).not.toMatch(/undefined|NaN/);
    }));
    expect(new Set(chords.map((c) => c.roman)).size).toBe(chords.length);
  });

  it.each(game.ENDINGS.map((e) => [e.name, e]))("ends a phrase with a real %s cadence in every key", (name, ending) => {
    expect(chordsData.CADENCE_PAIRS).toContainEqual({ name, chords: ending.last });
    game.KEYS.forEach((home) => expect(game.phrase(home, ending).numerals).toHaveLength(4));
  });

  it("opens a phrase alike whatever its ending, so the opening gives nothing away", () => {
    game.KEYS.forEach((home) => ["a", "b"].forEach((variant) => {
      const openings = game.ENDINGS.map((e) => JSON.stringify(game.phrase(home, e, variant).spec.staves.map((s) => s.notes.slice(0, 2))));
      expect(new Set(openings).size, `${home.key} ${home.mode}`).toBe(1);
    }));
  });

  it("asks for every ending by ear", () => {
    const asked = new Set(Array.from({ length: 40 }, (_, i) => game.endingAt("seed", i).name));
    expect(asked.size).toBe(4);
  });
});

describe("the Chords in a key activity", () => {
  let inst;
  beforeEach(() => { inst = bootApp({ seed: "chords" }); inst.router.navigate("play", "chords-in-key"); });
  const named = (name, from = main()) => [...from.querySelectorAll("button")].find((b) => b.textContent === name);
  const cards = () => [...main().querySelectorAll(".card")];
  const says = () => cards()[0].querySelector(".iv-display").textContent;

  it("shows a chord in the position picked, and keeps the focus there", () => {
    named("V7").click();
    expect(says()).toContain("V7 in C major: G, B, D and F.");
    named("Third inversion").focus();
    named("Third inversion").click();
    expect(says()).toContain("V7d in C major: F, G, B and D.");
    expect(says()).toContain("Figured bass: 4/2.");
    expect(document.activeElement.textContent).toBe("Third inversion");
  });

  it("names a chord as its keys are tapped", () => {
    named("Clear the keys").click();
    [65, 69, 72].forEach((midi) => tapKey(main(), midi));
    expect(says()).toContain("IV in C major");
    tapKey(main(), 62);
    expect(says()).toContain("ii7 in C major: D, F, A and C.");
    tapKey(main(), 64);
    expect(says()).toContain("not one of the chords above");
  });

  it("lets a wrong answer by ear try again, and saves nothing", () => {
    const before = learnerRecord(inst);
    const card = cards()[2];
    const right = game.endingAt(inst.ctx.rng.create("chords").seed, 0).name;
    named(game.ENDINGS.find((e) => e.name !== right).name, card).click();
    expect(card.textContent).toContain("Not that one.");
    named(right, card).click();
    expect(card.textContent).toContain("Yes.");
    named(game.ENDINGS.find((e) => e.name !== right).name, card).click();
    expect(card.textContent).toContain("Yes.");
    named("Next", card).click();
    expect(card.textContent).toContain("Play the phrase, then choose");
    expect(learnerRecord(inst)).toEqual(before);
  });
});
