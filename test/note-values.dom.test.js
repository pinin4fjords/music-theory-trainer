// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import RM from "../src/rhythm-model.js";
import page from "../src/ui/explainers/note-values.js";
import { bootApp, main } from "./app-harness.js";

describe("the note values page", () => {
  it("fills each bar with its value, lined up in time", () => {
    const places = page.VALUES.map((value) => {
      const holder = document.createElement("div");
      holder.innerHTML = page.barOf(value);
      const [, , , ...notes] = holder.querySelectorAll(".music-glyph-sign");
      expect(notes).toHaveLength(value.count);
      expect(RM.valueTicks({ semibreve: "w", minim: "h", crotchet: "q", quaver: "8", semiquaver: "16" }[value.name], 0) * value.count).toBe(RM.metre("4/4").bar);
      return notes.map((n) => n.getAttribute("transform").match(/translate\(([\d.]+)/)[1]);
    });
    places.slice(1).forEach((finer, i) => places[i].forEach((x) => expect(finer).toContain(x)));
  });

  it.each(page.DOTTED.map((d) => [d.label, d]))("writes the %s twice, with a dot and with a tie", (_label, d) => {
    const model = page.dottedBars(d);
    expect(model.barlines).toEqual(RM.expectedBarlines({ ...model, barlines: [] }));
    const starts = RM.spans(model).map(([start]) => start);
    const { bar } = RM.metre(d.sig);
    const sounding = (from, to) => starts.filter((s, i) => s >= from && s < to && !model.ties[i - 1]).map((s) => s - from);
    expect(sounding(bar, 2 * bar)).toEqual(sounding(0, bar));
  });

  it("names every value on a stave to tap", () => {
    bootApp({ seed: "values" }).router.navigate("explore", "note-values");
    expect([...main().querySelectorAll(".nv-row b")].map((b) => b.textContent)).toEqual(["Semibreve", "Minim", "Crotchet", "Quaver", "Semiquaver"]);
    expect(main().querySelectorAll(".nv-row svg")).toHaveLength(5);
  });

  it("keeps a beat under every stave and every dotted rhythm", () => {
    const inst = bootApp({ seed: "values" });
    inst.router.navigate("explore", "note-values");
    inst.ctx.audio.setEnabled(true);
    const events = vi.spyOn(inst.ctx.audio, "events").mockImplementation(() => {});
    const played = () => events.mock.lastCall[0];
    const low = () => played().filter((e) => e.notes[0].octave === 2).map((e) => e.at);
    main().querySelectorAll(".nv-row").forEach((row, i) => {
      row.click();
      expect(low()).toEqual([0, 1, 2, 3]);
      expect(played()).toHaveLength(4 + page.VALUES[i].count);
    });
    page.DOTTED.forEach(({ label, sig }) => {
      [...main().querySelectorAll("button")].find((b) => b.textContent === label).click();
      expect(low()).toHaveLength(2 * Number(sig[0]));
    });
  });

  it("offers to turn sound on when a stave is tapped with it off", () => {
    const inst = bootApp({ seed: "values" });
    inst.router.navigate("explore", "note-values");
    inst.ctx.audio.setEnabled(false);
    main().querySelectorAll(".nv-row")[2].click();
    expect(main().textContent).toContain("Sound is off");
    inst.ctx.audio.setEnabled(true);
  });
});
