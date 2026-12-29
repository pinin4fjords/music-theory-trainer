// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
// @vitest-environment jsdom
// The printed score of an excerpt that has been heard, and what it is drawn from.
import { describe, it, expect, vi, beforeAll } from "vitest";
import excerpts from "../src/content/aural/excerpts.js";
import stimulus from "../src/content/aural/stimulus.js";
import M from "../src/music.js";
import N from "../src/notation.js";
import RM from "../src/rhythm-model.js";
import printedScore from "../src/ui/printed-score.js";

const ALL = excerpts.matching("metre");
const linesOf = (stave) => stave.voices || [stave.notes];

describe("the printed score of an excerpt", () => {
  it("has the bars of each stave whole, every voice in step", () => {
    ALL.forEach((ex) => {
      const { bar } = RM.metre(ex.metre);
      const systems = printedScore.specsOf(ex);
      const bars = systems.map(({ staves }) => {
        const counts = staves.map((s) => (s.barlines || []).length + 1);
        expect(new Set(counts).size, ex.id).toBe(1);
        expect(staves, ex.id).toHaveLength(ex.staves.length);
        return counts[0];
      });
      expect(bars.reduce((a, b) => a + b, 0), ex.id).toBe(excerpts.bars(ex));
      systems.forEach(({ staves }) => staves.filter((s) => s.voices).forEach((s) => linesOf(s).forEach((cols) => {
        const starts = cols.map((c) => (Array.isArray(c) ? c[0] : c).at);
        expect(starts.every((at, i) => !i || at > starts[i - 1]), ex.id).toBe(true);
        expect(starts[0] % bar, ex.id).toBe(0);
      })));
    });
  });

  it("prints only words that are directions, and none twice at once", () => {
    ALL.forEach((ex) => {
      const texts = ex.marks.texts.map(([at, text]) => `${at} ${text}`);
      expect(new Set(texts).size, ex.id).toBe(texts.length);
      ex.marks.texts.map(([, text]) => text).concat(ex.tempo.marking).forEach((w) => expect(w, ex.id).not.toMatch(/[0-9]|\($|[\uE000-\uF8FF]/));
    });
  });

  it("prints the dynamics and hairpins that its questions are about", () => {
    const hasSign = (ex, sign) => ex.staves.some(({ music }) => sign.test(music));
    const without = (of, sign) => ALL.filter((ex) => ex.marks[of].length && !hasSign(ex, sign)).map((ex) => ex.id);
    // A few dynamics stand after a stave's last note.
    expect(without("dynamics", /\{/).length).toBeLessThan(10);
    expect(without("hairpins", /[<>]/).length).toBeLessThan(5);
    ALL.filter((ex) => ex.facts.dynamics?.change === "sudden").forEach((ex) => expect(hasSign(ex, /\{/), ex.id).toBe(true));
  });
});

describe("See the score", () => {
  const box = document.createElement("div");
  beforeAll(() => { document.body.append(box); printedScore.install(document); });
  const show = (ex) => {
    box.innerHTML = stimulus.creditWithScore(ex);
    const details = box.querySelector("details");
    const open = (isOpen) => { details.open = isOpen; details.dispatchEvent(new Event("toggle")); };
    return { details, open };
  };

  it("draws nothing until it is opened, then draws the score once", async () => {
    const ex = ALL.find((e) => e.staves.length === 4);
    const { details, open } = show(ex);
    expect(details.querySelector(".staff")).toBeNull();
    open(true);
    await vi.waitFor(() => expect(details.querySelectorAll(".staff").length).toBe(printedScore.specsOf(ex).length));
    open(false);
    open(true);
    await Promise.resolve();
    expect(details.querySelectorAll(".full-score")).toHaveLength(1);
  });

  it("says so when the music stops before the last bar ends", async () => {
    const { details, open } = show(ALL.find((e) => e.stop));
    open(true);
    await vi.waitFor(() => expect(details.textContent).toContain("stops before the end of the last bar"));
  });

  it("follows the credit of a real piece, and nothing else", () => {
    const [ex] = ALL;
    expect(stimulus.credit(stimulus.excerptStimulus(ex))).toContain(`data-excerpt="${ex.id}"`);
    expect(stimulus.credit({ source: { kind: "generated" } })).toBe("");
  });
});

describe("a staff drawn from an excerpt", () => {
  const draw = (spec) => { const host = document.createElement("div"); return N.render(host, spec); };

  it("keeps the notes in order and clear of each other, however dense", () => {
    // One hand's semiquavers against another's gaps and long notes.
    const dense = ALL.filter((ex) => ex.staves.some((s) => / s\d+\//.test(s.music))).slice(0, 12);
    expect(dense.length).toBe(12);
    dense.forEach((ex) => printedScore.specsOf(ex).forEach((spec) => {
      const layout = draw(spec);
      layout.staves.forEach(({ voices }) => voices.forEach(({ columnX }) => {
        expect(columnX.every((x, i) => !i || x > columnX[i - 1]), ex.id).toBe(true);
        expect(Math.max(...columnX), ex.id).toBeLessThan(layout.width);
      }));
    }));
  });
});

describe("the melody of an excerpt alone", () => {
  const printed = ALL.map((ex) => [ex, printedScore.melodySpecs(ex)]).filter(([, specs]) => specs);

  it("is there for most pieces", () => {
    expect(printed.length / ALL.length).toBeGreaterThan(0.7);
  });

  it("has every bar, in up to four lines that fit a phone, closed by a bar line", () => {
    printed.forEach(([ex, specs]) => {
      expect(specs.length, ex.id).toBeLessThanOrEqual(4);
      expect(specs.reduce((bars, s) => bars + s.barlines.length + 1, 0), ex.id).toBe(excerpts.bars(ex));
      specs.forEach((s) => {
        expect(s.staves, ex.id).toBeUndefined();
        expect(linesOf(s)[0].length, ex.id).toBeLessThanOrEqual(12);
        expect(s.endBar, ex.id).toBeUndefined();
      });
    });
  });

  it("is left out where it would not match what is heard", () => {
    const shown = new Set(printed.map(([ex]) => ex));
    const fits = (test) => ALL.filter((ex) => test(ex) && shown.has(ex)).map((ex) => ex.id);
    expect(ALL.some((ex) => ex.stop)).toBe(true);
    expect(fits((ex) => ex.stop)).toEqual([]);
    expect(fits((ex) => ex.facts.texture === "twoLines")).toEqual([]);
    // The tune is below a tremolo in one of these and a repeated chord in the other.
    expect(fits((ex) => /smetana-string-quartet-no-1-m10-13$|op-17-sz-67-m2-m417-424$/.test(ex.id))).toEqual([]);
  });

  it("prints every pitch heard in the melody", () => {
    printed.forEach(([ex, specs]) => {
      const pitches = new Set(specs.flatMap(linesOf).flat(2).filter((n) => !n.rest && !n.gap).map(M.spelledToMidi));
      expect(excerpts.melody(ex).flatMap((e) => e.notes).filter((midi) => !pitches.has(midi)), ex.id).toEqual([]);
    });
  });
});

describe("the room above a stave", () => {
  const drawn = (spec) => {
    const host = document.createElement("div");
    const layout = N.render(host, spec);
    const [, top, , height] = host.querySelector("svg").getAttribute("viewBox").split(" ").map(Number);
    return { layout, top, height };
  };

  it("grows for a beam that rises past it, and the layout says by how much", () => {
    const all = printedScore.melodySpecs(excerpts.byId("mutopia-george-frideric-handel-sonatina-aylesford-pieces-m49-52")).map(drawn);
    expect(Math.max(...all.map(({ layout }) => layout.rise))).toBeGreaterThan(5);
    all.forEach(({ layout, top, height }) => expect([top, height]).toEqual([0 - layout.rise, layout.height]));
  });

  it("is the usual amount otherwise", () => {
    const { layout, top } = drawn({ clef: "treble", notes: [{ ...M.spelled("C", 0, 5), duration: "q" }] });
    expect([layout.rise, top]).toEqual([0, 0]);
  });
});
