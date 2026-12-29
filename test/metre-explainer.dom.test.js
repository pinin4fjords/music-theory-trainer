// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import RM from "../src/rhythm-model.js";
import staffSound from "../src/staff-sound.js";
import excerpts from "../src/content/aural/excerpts.js";
import examples from "../src/content/metre-examples.js";
import realMusic from "../src/content/real-music.js";
import reading from "../src/content/score-reading.js";
import page from "../src/ui/explainers/metre.js";
import { bootApp, main } from "./app-harness.js";

// A stave's bars without slurs, dynamics or ties that go outside the passage.
function plain(music) {
  const bars = music.split(" | ").slice(0, 4).join(" | ");
  return bars.replace(/\{.*?\}|%../g, "").split(" ")
    .map((token) => (token === "|" ? token : token.replace(/[=()'!_^"@<>|]/g, ""))).join(" ").replace(/~$/, "");
}

describe("the metre page's music", () => {
  const each = it.each(examples.METRES.flatMap(({ beats, written, real }) => [["written", written, beats], ...(real ? [["real", real, beats]] : [])])
    .map(([kind, example, beats]) => [example.metre, kind, example, beats]));
  const barTicks = (sig) => RM.metre(sig).bar;
  const inBar = (notes, sig, b) => notes.filter(({ at }) => at >= b * barTicks(sig) && at < (b + 1) * barTicks(sig));

  each("fills every bar of %s (%s), and starts it with a bass note", (sig, _kind, example, beats) => {
    const score = reading.read(example);
    expect(beats.reduce((a, b) => a + b) * RM.valueTicks("8", 0)).toBe(barTicks(sig));
    score.parts.forEach(({ voices }) => voices.forEach((voice) => {
      for (let b = 0; b < score.bars; b++) expect(voice.filter((e) => e.bar === b).reduce((sum, e) => sum + e.ticks, 0)).toBe(barTicks(sig));
    }));
    const bass = reading.heard(score).filter(({ part }) => part === score.parts.length - 1);
    for (let b = 0; b < score.bars; b++) expect(bass.some(({ at }) => at === b * barTicks(sig)), `bar ${b + 1}`).toBe(true);
  });

  each("prints %s (%s) on two lines at most, and lights every note it plays", (_sig, _kind, example, beats) => {
    expect(examples.specsOf(example, beats).length).toBeLessThanOrEqual(2);
    const { sound, starts } = examples.followOf(example, beats);
    sound.forEach(({ at }) => expect(starts).toContain(at));
    const beat = examples.followOf(example, beats, true);
    expect(beat.sound.length).toBeLessThan(sound.length);
    expect(beat.starts).toHaveLength(starts.length);
    expect(beat.starts).toContain(null);
  });

  it.each(examples.METRES.map((m) => [m.metre, m]))("marks beat 1 of %s with the bar's only low notes, its loudest, and a new chord", (sig, { written, beats }) => {
    const notes = reading.heard(reading.read(written)).filter(({ part }) => part === 1);
    const { sound } = examples.followOf(written, beats, true);
    const bars = Array.from({ length: excerpts.bars(written) }, (_, b) => inBar(notes, sig, b));
    bars.forEach((bar, b) => {
      const [first, others] = [bar.filter(({ at }) => at === b * barTicks(sig)), bar.filter(({ at }) => at > b * barTicks(sig))];
      expect(Math.max(...first.map(({ midi }) => midi))).toBeLessThan(Math.min(...others.map(({ midi }) => midi)));
      if (b % 4) expect(Math.min(...first.map(({ midi }) => midi)) % 12).not.toBe(Math.min(...bars[b - 1].map(({ midi }) => midi)) % 12);
    });
    const loud = (wanted) => sound.filter(({ at }) => (at % (barTicks(sig) / RM.TICKS_PER_CROTCHET) === 0) === wanted).map(({ vel }) => vel);
    expect(Math.min(...loud(true))).toBeGreaterThan(1.5 * Math.max(...loud(false)));
  });

  it("beams uneven beats one by one", () => {
    const beams = (sig) => { const { written, beats } = examples.byMetre(sig); return examples.specsOf(written, beats)[0].staves[1].beams; };
    expect(beams("5/8")).toEqual([[2, 3], [6, 7]]);
    expect(beams("7/8").slice(0, 4)).toEqual([[0, 1], [2, 3], [4, 6], [7, 8]]);
  });

  it("brackets the beats that hold several quavers", () => {
    const brackets = (sig) => { const { written, beats } = examples.byMetre(sig); return examples.specsOf(written, beats)[0].staves[1].brackets; };
    expect(brackets("7/8").slice(0, 4)).toEqual([[0, 1, "1"], [2, 3, "2"], [4, 6, "3"], [7, 8, "1"]]);
    expect(brackets("6/8").slice(0, 2)).toEqual([[0, 1, "1"], [2, 3, "2"]]);
    expect(brackets("3/8")).toBeUndefined();
  });

  it("plays beat 3 of 4/4 more strongly than beats 2 and 4", () => {
    const { written, beats } = examples.byMetre("4/4");
    const loudAt = (at) => examples.followOf(written, beats, true).sound.find((event) => event.at === at).vel;
    expect(loudAt(2)).toBeGreaterThan(loudAt(1));
    expect(loudAt(3)).toBe(loudAt(1));
  });

  it("quotes the real passages note for note", () => {
    const real = examples.METRES.flatMap((m) => m.real || []);
    expect(real).toHaveLength(6);
    real.forEach((example) => {
      const source = excerpts.byId(example.from) || realMusic.data().scores.SCORES.find(({ id }) => id === example.from);
      expect(source, example.from).toBeTruthy();
      expect([source.composer, source.lifespan, source.metre]).toEqual([example.composer, example.lifespan, example.metre]);
      const staves = source.staves.map(({ music }) => plain(music));
      // A song's printed tune can double the piano's top stave.
      expect(example.staves.map(({ music }) => music)).toEqual(staves.slice(-example.staves.length));
    });
  });

  it("counts long and short beats", () => {
    expect(examples.beatStarts([3, 2], 2)).toEqual([0, 1.5, 2.5, 4]);
  });

  it("beams 3/4 in twos and 6/8 in threes", () => {
    expect(page.SIXES.map(({ spec }) => spec.beams.slice(0, 2))).toEqual([[[0, 1], [2, 3]], [[0, 2], [3, 5]]]);
  });

  it("takes the upbeat out of the last bar", () => {
    page.UPBEAT.spec.staves.forEach((stave) => {
      const ends = staffSound.soundOf(stave).map(({ at, beats }) => at + beats);
      expect(Math.max(...ends)).toBe(12);
      expect(stave.barlines).toHaveLength(4);
    });
  });

  it.each(page.SPLITS.map((s) => [s.id, s]))("fits a %s into one beat", (_id, s) => {
    const { model } = page.splitRow(s);
    const { beat } = RM.metre(s.sig);
    expect(RM.totalTicks(model)).toBe(4 * beat);
    RM.spans(model).forEach(([start], i) => { if (!model.beams.some(([a, b]) => i > a && i <= b)) expect(start % beat).toBe(0); });
  });
});

describe("the metre page", () => {
  beforeEach(() => { bootApp({ seed: "metre" }).router.navigate("explore", "metre"); });
  const text = () => main().textContent;
  const named = (name) => [...main().querySelectorAll("button")].find((b) => b.textContent === name);

  it("changes the music and the bar to fill with the time signature", () => {
    named("6/8").click();
    expect(named("6/8").getAttribute("aria-pressed")).toBe("true");
    expect(text()).toContain("Chopin");
    expect(text()).toContain("Fill a bar of 6/8");
    expect(text()).toContain("Room for 6 more quavers.");
  });

  it("counts the quavers of 7/8 inside its beats, and only beats in 3/4", () => {
    const beats = () => [...main().querySelector(".beat-count").querySelectorAll(".beat")].map((beat) => [...beat.querySelectorAll("b, i")].map((n) => n.textContent).join(""));
    expect(beats()).toEqual(["1", "2", "3"]);
    named("7/8").click();
    expect(beats()).toEqual(["112", "234", "3567"]);
  });

  it("shows real music only where there is some", () => {
    const real = () => main().querySelector(".metre-real");
    named("6/8").click();
    expect(real().hidden).toBe(false);
    named("5/8").click();
    expect(real().hidden).toBe(true);
  });

  it("takes only notes that fit, says when the bar is full, and undoes", () => {
    named("minim").click();
    expect(text()).toContain("Room for 2 more quavers.");
    expect(named("minim").getAttribute("aria-disabled")).toBe("true");
    named("minim").click();
    expect(text()).toContain("Room for 2 more quavers.");
    named("crotchet").click();
    expect(text()).toContain("The bar is full.");
    named("Undo").click();
    expect(text()).toContain("Room for 2 more quavers.");
  });

  it("beams an uneven bar in groups", () => {
    named("5/8").click();
    for (let i = 0; i < 5; i++) named("quaver").click();
    expect(main().querySelector(".fill-bar").innerHTML).toMatch(/Beamed groups: notes 1-[23], notes [34]-5/);
  });
});
