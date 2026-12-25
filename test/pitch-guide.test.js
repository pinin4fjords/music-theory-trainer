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
    expect(g.feed(60.1).moved).toBe(true);
    expect([g.place(), g.held()]).toEqual([1, 0]);
    feed(g, 60, 20);
    expect(g.place()).toBe(1);
    feed(g, 62, 7);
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
      feed(g, 72 + octave, 7);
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

  it("says which way to go, and how the line was tuned", () => {
    expect(guide.wayTo(0.2)).toBe("In tune. Hold it.");
    expect(guide.wayTo(-0.4)).toBe("Go up a little.");
    expect(guide.wayTo(1.1)).toBe("Go down about a semitone.");
    expect(guide.wayTo(-2)).toBe("Go up about a tone.");
    expect(guide.wayTo(-4)).toBe("Go up about 4 semitones.");
    expect(guide.wayTo(12)).toBe("Go down about an octave.");
    expect(guide.remark([0.02, -0.05])).toMatch(/close to its centre/);
    expect(guide.remark([-0.2, -0.3])).toMatch(/a little flat.*higher/);
    expect(guide.remark([0.3])).toMatch(/a little sharp.*lower/);
    expect(guide.remark([0.3, -0.3])).toMatch(/didn't lean/);
    expect([-0.01, 0, 0.12].map(guide.centsText)).toEqual(["1 cent flat", "exact", "12 cents sharp"]);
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
