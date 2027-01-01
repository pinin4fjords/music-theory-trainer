// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import { bootApp, button, connectedPiano, learnerRecord, main, tapKey } from "./app-harness.js";
import M from "../src/music.js";
import audio from "../src/audio.js";
import curriculum from "../src/core/curriculum-manifest.js";
import game from "../src/ui/playground/find-interval.js";

const midiOf = M.spelledToMidi;
const GRADES = [1, 2, 3, 4, 5, 6, 7, 8];
const many = (grade, n = 400) => Array.from({ length: n }, (_, at) => game.challenge("find", at, grade));
const plain = (html) => html.replace(/<[^>]+>/g, "");

describe("the intervals to find", () => {
  it.each(GRADES)("are ones Grade %i names, on keys the keyboard has", (grade) => {
    const scope = curriculum.WRITTEN_SCOPE[Math.min(grade, 5)];
    const names = new Set();
    for (const { given, wanted, name, way, scale } of many(grade)) {
      const [low, high] = way === "above" ? [given, wanted] : [wanted, given];
      const iv = M.interval(low, high);
      names.add(name);
      expect(midiOf(high)).toBeGreaterThan(midiOf(low));
      expect(midiOf(high) - midiOf(low)).toBeLessThanOrEqual(25);
      expect(midiOf(low), "low enough to need another clef").toBeGreaterThanOrEqual(55);
      if (grade < 3) {
        expect(name).toBe(M.ordinal(iv.number));
        expect(scale.notes).toContainEqual(wanted);
      } else {
        expect(name).toBe(iv.name);
        expect(scope.intervals).toContain(name);
      }
      if (grade < 5) expect(way).toBe("above");
    }
    expect(names.size).toBeGreaterThan(5);
  });

  it.each(GRADES)("say something true about every other key at Grade %i", (grade) => {
    for (const asked of many(grade, 60)) {
      const { given, wanted, way, name } = asked;
      for (let midi = midiOf(given) - 24; midi <= midiOf(given) + 24; midi++) {
        if (midi === midiOf(wanted)) continue;
        const text = plain(game.missText(asked, midi));
        expect(text).not.toMatch(/undefined|NaN|null/);
        const right = way === "above" ? midi > midiOf(given) : midi < midiOf(given);
        if (midi !== midiOf(given)) expect(/Look (above|below) it/.test(text), `${name}: ${text}`).toBe(!right);
        const size = / (\d+) semitones?\. /.exec(text);
        if (size) expect(Number(size[1])).toBe(Math.abs(midi - midiOf(given)));
      }
    }
  });

  it("know a natural 7th as outside the harmonic minor, and count what the grade has not named", () => {
    const minor = { grade: 2, given: M.parseSpelled("A", 4), wanted: M.parseSpelled("G#", 5), name: "7th", way: "above", scale: { name: "A harmonic minor", notes: M.keyScale("A", "minor") } };
    expect(plain(game.missText(minor, 79))).toBe("That key is not in A harmonic minor. Go up its scale, counting A as 1.");
    const major = { grade: 3, given: M.parseSpelled("C", 4), wanted: M.parseSpelled("G", 4), name: "perfect 5th", way: "above", scale: null };
    expect(plain(game.missText(major, 66))).toBe("That is F♯: 6 semitones. A perfect 5th is 7 semitones.");
    expect(plain(game.missText({ ...major, grade: 4 }, 66))).toBe("That is F♯, an augmented 4th: 6 semitones. A perfect 5th is 7 semitones.");
  });

  it("explain a key that has another name, and only then", () => {
    const text = (given, wanted, name) => plain(game.answerText({ given: M.parseSpelled(given, 4), wanted: M.parseSpelled(wanted, 4), way: "above", name }));
    expect(text("C", "G#", "augmented 5th")).toBe("G♯ is an augmented 5th above C: 8 semitones. Written as C and A♭, the same keys make a minor 6th. Only the spelling tells them apart.");
    expect(text("C", "G", "perfect 5th")).toBe("G is a perfect 5th above C: 7 semitones.");
    expect(text("G", "A#", "augmented 2nd")).toContain("Written as G and B♭, the same keys make a minor 3rd.");
  });
});

describe("Find the interval", () => {
  afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

  const status = () => main().querySelector(".iv-display").textContent;
  const keys = () => main().querySelector(".find-keys");
  const lit = () => [...keys().querySelectorAll(".kb-key.active")].map((k) => Number(k.dataset.midi));
  const shown = () => !main().querySelector(".staff-wrap").hidden;

  function open({ grade = 4, ...options } = {}) {
    const inst = bootApp({ seed: "find", state: { stateVersion: 4, srs: {}, settings: { grade, gradeChosen: true } }, ...options });
    inst.router.navigate("play", "find-interval");
    return inst;
  }
  // The key given and the one asked for above it, at a grade that names an interval in full.
  function answerKey() {
    const [given] = lit();
    const { number, quality } = M.parseIntervalName(/^Find the (.+) above /.exec(main().querySelector("h2").textContent)[1]);
    return { given, wanted: given + M.intervalSemitones(number, quality) };
  }

  it("says what a wrong key makes, waits for the right one, and then shows it on a staff", () => {
    open();
    const { given, wanted } = answerKey();
    const wrong = wanted === given + 1 ? given + 2 : given + 1;
    tapKey(keys(), wrong);
    expect(status()).toMatch(/^That is/);
    expect(shown()).toBe(false);
    tapKey(keys(), wanted);
    expect(status()).toMatch(/^Found it\./);
    expect(shown()).toBe(true);
    expect(lit().sort()).toEqual([given, wanted].sort());
    expect(keys().querySelectorAll(".iv-span")).toHaveLength(Math.abs(wanted - given) - 1);
    button(/^Next interval$/).click();
    expect(shown()).toBe(false);
    expect(lit()).toHaveLength(1);
  });

  it("silences the last interval before asking the next", () => {
    open();
    tapKey(keys(), answerKey().wanted);
    const cancel = vi.spyOn(audio, "cancel");
    button(/^Next interval$/).click();
    expect(cancel).toHaveBeenCalled();
  });

  it("does not take a swipe along the keys for an answer", () => {
    open();
    const key = [...keys().querySelectorAll(".kb-key:not(.active)")][0];
    const before = status();
    const send = (type, clientX) => key.dispatchEvent(new MouseEvent(type, { bubbles: true, button: 0, clientX }));
    send("pointerdown", 100);
    send("pointercancel", 100);
    expect(status(), "gone on to scroll the page").toBe(before);
    send("pointerdown", 100);
    send("pointerup", 160);
    expect(status(), "slid along the keys").toBe(before);
    send("pointerdown", 100);
    send("pointerup", 104);
    expect(status(), "an unsteady tap").not.toBe(before);
  });

  it("takes the answer from the floating piano, and from a connected one with the given note held", async () => {
    const { midi, press } = await connectedPiano();
    const inst = open({ midi });
    document.querySelector(".piano-open").click();
    tapKey(document.querySelector(".piano-dock"), answerKey().wanted);
    expect(status()).toMatch(/^Yes/);
    inst.router.navigate("play");
    inst.router.navigate("play", "find-interval");
    expect(shown(), "a finished interval was asked again").toBe(false);
    const { given, wanted } = answerKey();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    press(given);
    press(wanted);
    vi.advanceTimersByTime(100);
    expect(status()).toMatch(/^Yes/);
  });

  it("leaves the learner's results alone, and is linked with the interval explainer", () => {
    vi.spyOn(audio, "sequence").mockImplementation(() => {});
    const inst = open();
    const before = learnerRecord(inst);
    button(/^Show me$/).click();
    button(/^Next interval$/).click();
    expect(learnerRecord(inst)).toBe(before);
    button(/^How big is an interval/).click();
    expect(main().querySelector("h1").textContent).toBe("How big is an interval?");
    button(/^Play Find the interval$/).click();
    expect(main().querySelector("h1").textContent).toBe("Find the interval");
  });
});
