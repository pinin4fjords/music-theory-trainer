import { describe, it, expect } from "vitest";

import { counterpointFaults } from "./choice-checks.js";

const { labs, content, music } = globalThis.MTT;

describe("music lab models", () => {
  it("provides six shared lab definitions with complete evidence boundaries", () => {
    expect(labs.definitions).toHaveLength(6);
    labs.definitions.forEach((lab) => {
      expect(lab.controls.length).toBeGreaterThan(0);
      expect(lab.lenses.mechanism).toBeTruthy();
      expect(lab.lenses.history).toBeTruthy();
      expect(lab.lenses.practice).toBeTruthy();
      expect(lab.boundaries.measured).toBeTruthy();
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
    expect(beats.visual).toEqual({ kind: "beats", first: 440, second: 443, beats: 3 });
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

  it("keeps metre groupings and playback values deterministic", () => {
    const result = labs.byId("metric-entrainment").calculate({ metre: "7/8", pulseMs: "300" });
    expect(result.headline).toBe("7/8: 2+2+3");
    expect(result.audio.kind).toBe("note-sequence");
    expect(result.audio.notes).toEqual(["A4", "A4", "A4", "A4", "A4", "A4", "A4"]);
    expect(result.audio.velocities).toEqual([1, 0.45, 1, 0.45, 1, 0.45, 0.45]);
    expect(result.values[2][1]).toBe("2.1 seconds");
    expect(result.visual).toEqual({ kind: "metre", metre: "7/8", groups: [2, 2, 3], pulseMs: 300 });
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
      expect(both.audio.events.filter((e) => e.at === 0)).toHaveLength(2);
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

  it("links curriculum topics to labs through their matching explainers", () => {
    const topics = [...content.grades, ...content.auralGrades].flatMap((grade) => grade.topics);
    const linked = topics.filter((topic) => topic.lab);
    expect(linked.length).toBeGreaterThanOrEqual(12);
    linked.forEach((topic) => {
      const lab = labs.byId(topic.lab);
      expect(lab).toBeTruthy();
      expect(topic.explainer).toBe(lab.explainer);
    });
  });
});
