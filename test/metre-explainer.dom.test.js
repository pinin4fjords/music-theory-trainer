// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import RM from "../src/rhythm-model.js";
import page from "../src/ui/explainers/metre.js";
import { bootApp, main } from "./app-harness.js";

describe("the metre page's music", () => {
  it.each(page.METRES.map((m) => [m.sig, m]))("fills whole bars of %s, with a strong beat after each bar line", (sig, m) => {
    for (const upbeat of [false, true]) {
      const { model, placed } = page.row(m, upbeat);
      const size = RM.metre(sig).bar / RM.valueTicks("8", 0);
      expect(m.beats.reduce((a, b) => a + b)).toBe(size);
      const first = placed.flatMap(({ beat }, i) => (beat === 1 ? [i] : []));
      expect(first).toEqual([...(upbeat ? [] : [0]), ...model.barlines.map((i) => i + 1)]);
      first.forEach((i) => expect(placed[i].vel).toBe(Math.max(...placed.map((p) => p.vel))));
      model.beams.forEach(([a, b]) => model.barlines.forEach((line) => expect(line < a || line >= b).toBe(true)));
    }
  });

  it("beams 3/4 in twos and 6/8 in threes", () => {
    const beams = (sig) => page.row(page.METRES.find((m) => m.sig === sig), false).model.beams.slice(0, 2);
    expect(beams("3/4")).toEqual([[0, 1], [2, 3]]);
    expect(beams("6/8")).toEqual([[0, 2], [3, 5]]);
    expect(beams("5/8")).toEqual([[0, 2], [3, 4]]);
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

  it("changes the row and the bar to fill with the time signature", () => {
    named("6/8").click();
    expect(named("6/8").getAttribute("aria-pressed")).toBe("true");
    expect(text()).toContain("Fill a bar of 6/8");
    expect(text()).toContain("Room for 6 more quavers.");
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
    expect(main().querySelectorAll(".staff-wrap")[1].innerHTML).toMatch(/Beamed groups: notes 1-[23], notes [34]-5/);
  });

  it("explains an upbeat when one is added", () => {
    main().querySelector('.pg-toggle input').click();
    expect(text()).toContain("the last bar is shorter");
  });
});
