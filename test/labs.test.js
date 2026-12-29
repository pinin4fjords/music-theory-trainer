// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, it, expect } from "vitest";

import { counterpointFaults } from "./melody-faults.js";

const { labs, music } = globalThis.MTT;

describe("music lab models", () => {
  it("provides six shared lab definitions with complete evidence boundaries", () => {
    expect(labs.definitions).toHaveLength(6);
    labs.definitions.forEach((lab) => {
      expect(lab.controls.length).toBeGreaterThan(0);
      expect(lab.lenses.mechanism).toBeTruthy();
      expect(lab.lenses.history).toBeTruthy();
      expect(lab.lenses.practice).toBeTruthy();
      expect(lab.boundaries.inferred).toBeTruthy();
      expect(lab.boundaries.convention).toBeTruthy();
      expect(lab.sources.length).toBeGreaterThan(0);
    });
  });

  it("calculates ratios, cents and beat rates deterministically", () => {
    expect(labs.centsBetween(220, 440)).toBeCloseTo(1200, 10);
    expect(labs.centsBetween(440, 550)).toBeCloseTo(386.3137, 4);
    expect(labs.beatFrequency(440, 443)).toBe(3);

    const result = labs.byId("frequency-cents").calculate({ base: "220", ratio: "1.5" });
    expect(result.headline).toBe("220 Hz → 330 Hz");
    expect(result.values[1][1]).toBe("701.96 cents");
    expect(result.visual).toMatchObject({ kind: "pitch-ratio", lower: 220, upper: 330 });

    const beats = labs.byId("beating").calculate({ base: "440", offset: "3" });
    expect(beats.visual).toEqual({ kind: "beats", note: "A4", beats: 3 });
    labs.byId("beating").controls[0].options.forEach(({ value }) => expect(music.midiToFreq(music.noteToMidi(labs.byId("beating").calculate({ base: value, offset: "0" }).visual.note))).toBeCloseTo(Number(value), 6));
  });

  it("uses the ideal-string equation with SI units", () => {
    expect(labs.stringFrequency(0.5, 100, 0.01)).toBeCloseTo(100, 10);
    const result = labs.byId("string-pitch").calculate({ length: "50", tension: "100", density: "10" });
    expect(result.headline).toBe("Fundamental ≈ 100 Hz");
    expect(result.visual).toEqual({
      kind: "string",
      fraction: 0.5 / 1.2,
      label: "41.7 percent of the full string is vibrating.",
    });
  });

  it("describes an absent fundamental without adding it to the spectrum", () => {
    const result = labs.byId("harmonic-spectrum").calculate({ fundamental: "110", spectrum: "missing" });
    expect(result.audio.frequencies).toEqual([220, 330, 440, 550, 660]);
    expect(result.headline).toMatch(/absent but implied/);
    expect(result.text).toMatch(/110 hertz itself is missing/);
    expect(result.visual).toEqual({ kind: "spectrum", fundamental: 110, partialNumbers: [2, 3, 4, 5, 6] });
  });

  it("follows either line, and softens the other one", () => {
    const lab = labs.byId("auditory-streaming");
    const soft = (follow) => lab.calculate({ follow, gap: "close", other: "softer", movement: "together", heard: "both" })
      .visual.lines.filter((l) => l.softer).map((l) => l.name);
    expect(soft("lower")).toEqual(["upper"]);
    expect(soft("upper")).toEqual(["lower"]);
  });

  it("plays two well-made lines in every streaming setting, and only the lines asked for", () => {
    const lab = labs.byId("auditory-streaming");
    const optionsOf = (id) => lab.controls.find((c) => c.id === id).options.map((o) => o.value);
    const cMajor = music.scale("C", "major").map((n) => music.spelledToMidi(n) % 12);
    for (const gap of optionsOf("gap")) for (const movement of optionsOf("movement")) for (const other of optionsOf("other")) {
      const play = (heard, follow = "lower") => lab.calculate({ follow, gap, movement, other, heard });
      const both = play("both");
      const [high, low] = both.visual.lines.map((l) => l.notes);
      expect(counterpointFaults(high, low), `${gap} ${movement}`).toEqual([]);
      expect([...high, ...low].every((n) => cMajor.includes(n % 12))).toBe(true);
      expect(both.audio.events[0]).toMatchObject({ at: 0, notes: [low[0]] });
      expect(both.audio.events.filter((e) => e.at === 2)).toHaveLength(2);
      expect(both.audio.starts).toEqual(both.audio.events.slice(1).map((e) => e.at));
      expect(play("follow").audio.events.map((e) => e.notes[0])).toEqual(low);
      expect(play("follow", "upper").audio.events.map((e) => e.notes[0])).toEqual(high);
    }
  });

  it("gives each streaming step one kind of help, and the last none", () => {
    const lab = labs.byId("auditory-streaming");
    const steps = lab.presets.map((p) => lab.calculate({ follow: "lower", ...p.values }));
    const [, , opposite, none] = steps.map((s) => parseFloat(s.values[0][1]));
    expect(opposite).toBeLessThanOrEqual(none);
    expect(steps.map((s) => s.headline)).toEqual([
      "Help: a wide gap", "Help: a softer upper line", "Help: opposite movement",
      "No help: close, equally loud, moving together",
    ]);
  });

  describe("the rules of harmony", () => {
    const lab = labs.byId("break-the-rules");
    const play = (version, heard = "all") => lab.calculate({ version, heard });
    const notesOf = (version) => play(version).audio.events.map((e) => e.notes);
    const pc = (n) => n % 12;
    // Every fault in a passage in C major, found from its notes alone.
    function faults(version) {
      const chords = notesOf(version);
      const out = [];
      chords.forEach((now, i) => {
        if (now.some((n, p) => p > 0 && n < now[p - 1])) out.push("parts cross");
        const before = chords[i - 1];
        if (!before) return;
        for (let low = 0; low < 4; low++) for (let high = low + 1; high < 4; high++) {
          const [was, is] = [before, now].map((c) => (c[high] - c[low]) % 12);
          if (was === is && [0, 7].includes(is) && now[low] !== before[low]) out.push(`parallel ${is ? "5ths" : "octaves"} ${low}-${high}`);
        }
        before.forEach((n, p) => {
          if (pc(n) === 11 && now[p] !== n + 1) out.push("leading note");
          if (pc(before[0]) === 7 && pc(n) === 5 && ![1, 2].includes(n - now[p])) out.push("7th");
        });
      });
      if (chords[3].some((n) => ![0, 4, 7].includes(pc(n)))) out.push("last chord");
      return out;
    }

    it.each([
      ["rules", []],
      ["parallel", ["parallel 5ths 0-3"]],
      ["leading", ["leading note"]],
      ["ending", ["last chord"]],
    ])("has in the %s version only the fault it names", (version, expected) => {
      expect(faults(version)).toEqual(expected);
    });

    it("picks out notes that are there, on a bracket over the chords they are in", () => {
      for (const { value } of lab.controls[0].options) {
        const { visual: { chords, marked, bracket }, audio, text } = play(value);
        marked.forEach(([chord, note]) => expect(chords[chord]).toContain(note));
        expect(marked.map(([chord]) => chord)).toEqual(marked.length ? expect.arrayContaining(bracket.span.slice(0, 2)) : []);
        expect(play(value, "outer").audio.events.map((e) => e.notes)).toEqual(notesOf(value).map((c) => [c[0], c[3]]));
        expect(audio.starts).toEqual([0, 1, 2, 3, 0, 1, 2, 3]);
        expect(text.length).toBeGreaterThan(40);
      }
    });
  });

});
