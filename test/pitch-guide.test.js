// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, it, expect } from "vitest";
import guide from "../src/core/pitch-guide.js";
import ladder from "../src/content/vocal-ladder.js";
import M from "../src/music.js";
import audioInput from "../src/audio-input.js";

const HOLD = 5 * audioInput.PITCH_HOP_MS;
const feed = (g, midi, n) => Array.from({ length: n }, () => g.feed(midi)).at(-1);

describe("the pitch guide", () => {
  it("moves on once a note has been held in tune, and not before", () => {
    const g = guide.create([60, 62], HOLD);
    feed(g, 60, 4);
    expect([g.place(), g.held()]).toEqual([0, 0.8]);
    expect(g.feed(60).moved).toBe(true);
    expect([g.place(), g.held()]).toEqual([1, 0]);
    feed(g, 60, 20);
    expect(g.place()).toBe(1);
    feed(g, 62, 8);
    expect(g.place()).toBe(2);
    expect(g.feed(62)).toBeNull();
  });

  it("never passes a note a semitone away", () => {
    for (const away of [-1, -0.5, 0.5, 1]) {
      const g = guide.create([60], HOLD);
      expect(feed(g, 60 + away, 50).inTune).toBe(false);
      expect(g.place()).toBe(0);
    }
  });

  it("takes the line in the octave of its first note, and keeps to it", () => {
    for (const octave of [-24, -12, 0, 12]) {
      const g = guide.create([60, 72], HOLD);
      feed(g, 60 + octave, 5);
      expect(g.place()).toBe(1);
      expect(feed(g, 60 + octave, 20).away).toBe(-12);
      expect(g.place()).toBe(1);
      expect(g.octave()).toBe(octave);
      feed(g, 72 + octave, 8);
      expect(g.place()).toBe(2);
    }
  });

  it("lets a wobble or a breath cost a little, and one misread octave nothing", () => {
    const g = guide.create([60], 10 * audioInput.PITCH_HOP_MS);
    feed(g, 60, 5);
    g.feed(null);
    expect(g.held()).toBe(0.4);
    feed(g, 60, 2);
    expect(g.feed(48).inTune).toBe(true);
    expect(g.held()).toBe(0.7);
  });

  // Swings either side of the note, in semitones, at rates sung vibrato has.
  const swing = (midi, depth, rate, phase) => (i) => midi + depth * Math.sin(2 * Math.PI * rate * i * audioInput.PITCH_HOP_MS / 1000 + phase);

  it("follows the centre of a voice with vibrato", () => {
    for (const depth of [0.3, 0.5, 0.7, 1]) for (const rate of [5, 5.5, 6, 6.25, 6.5]) for (const phase of [0, 1, 2, 3, 4, 5]) {
      const sung = swing(60, depth, rate, phase);
      const passes = (holdMs) => {
        const g = guide.create([60], holdMs);
        let i = 0;
        while (i < 250 && !g.place()) g.feed(sung(i++));
        return i * audioInput.PITCH_HOP_MS;
      };
      const which = `${depth} semitones at ${rate} Hz from ${phase}`;
      expect(passes(480), which).toBeLessThan(2000);
      expect(passes(2000), which).toBeLessThan(5000);
    }
  });

  it("does not take vibrato around a note a semitone away for the right one", () => {
    for (const depth of [0.3, 0.5, 0.7]) for (const rate of [5, 5.5, 6, 6.5]) {
      const g = guide.create([60], 480);
      const sung = swing(61, depth, rate, 0);
      for (let i = 0; i < 250; i++) g.feed(sung(i));
      expect(g.place(), `${depth} at ${rate} Hz`).toBe(0);
    }
  });

  it("sets the octave from the whole of the first note, not a misreading at its end", () => {
    const g = guide.create([60, 62], HOLD);
    feed(g, 60, 3);
    feed(g, 72, 2);
    expect([g.place(), g.octave()]).toEqual([1, 0]);
  });

  it("reports how the note was held, not earlier touches of it", () => {
    const g = guide.create([60], 2 * HOLD);
    for (let i = 0; i < 12; i++) {
      feed(g, 60.33, 3);
      feed(g, 60.8, 8);
    }
    feed(g, null, 10);
    expect([g.place(), g.held()]).toEqual([0, 0]);
    feed(g, 60, 10);
    expect(g.offsets()).toEqual([0]);
  });

  it("says which way to go, and how the line was tuned", () => {
    const way = (away) => guide.wayTo(away).text;
    expect(way(0.2)).toBe("In tune. Hold it.");
    expect(way(-0.4)).toBe("Go up a little.");
    expect(way(1.1)).toBe("Go down about a semitone.");
    expect(way(-2)).toBe("Go up about a tone.");
    expect(way(-4)).toBe("Go up about 4 semitones.");
    expect(way(12)).toBe("Go down about an octave.");
    expect(guide.remark([0.02, -0.05])).toMatch(/well in tune/);
    expect(guide.remark([-0.2, -0.3])).toMatch(/a little flat.*higher/);
    expect(guide.remark([0.3])).toMatch(/a little sharp.*lower/);
    expect([-0.3, 0, 0.12, 0.3].map(guide.offsetText)).toEqual(["a little flat", "in tune", "in tune", "a little sharp"]);
  });
});

describe("the singing exercises", () => {
  const lines = ladder.EXERCISES.flatMap((e) => ladder.VOICES.flatMap(({ starts }) => starts.map((s) => [e, s, ladder.notes(e, s)])));

  it("start on their starting note and never repeat a note at once, which a held one would pass", () => {
    lines.forEach(([, start, notes]) => {
      expect(M.spelledNoteName(notes[0])).toBe(start);
      const midis = notes.map(M.spelledToMidi);
      midis.slice(1).forEach((m, i) => expect(m).not.toBe(midis[i]));
    });
  });

  it("stay in the range the microphone reads, and need no double sharps or flats", () => {
    const [lowest, highest] = [audioInput.hzToMidi(65), audioInput.hzToMidi(1050)];
    lines.forEach(([, , notes]) => notes.forEach((n) => {
      expect(Math.abs(n.accidental)).toBeLessThan(2);
      expect(M.spelledToMidi(n)).toBeGreaterThan(lowest);
      expect(M.spelledToMidi(n)).toBeLessThan(highest);
    }));
  });

  it("write the notes their titles name", () => {
    const written = (title) => ladder.notes(ladder.EXERCISES.find((e) => e.title === title), "C4").map(M.spelledNoteName).join(" ");
    expect(written("Down a semitone and back")).toBe("C4 B3 C4");
    expect(written("The start of a minor scale")).toBe("C4 D4 E♭4 D4 C4");
    expect(written("Down a perfect 4th and back")).toBe("C4 G3 C4");
    expect(written("A whole octave by step")).toBe("C4 D4 E4 F4 G4 A4 B4 C5");
  });
});
