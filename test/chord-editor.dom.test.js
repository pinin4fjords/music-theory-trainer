// @vitest-environment jsdom
// Choosing chords for a melody, by keyboard, buttons and taps.
import { describe, expect, it, vi } from "vitest";
import chordEditor from "../src/chord-editor.js";
import harmonyCheck from "../src/harmony-check.js";
import harmonise from "../src/content/generators/harmonise.js";

const { music: M, notation: N } = globalThis.MTT;
const pitch = (text) => ({ ...M.parseSpelled(text.slice(0, -1), Number(text.at(-1))), duration: "h", dots: 0 });
const TONIC = { name: "I", inversion: 0, seventh: false };

function create({ mode = "major", picks = [TONIC, null, null, null], ...options } = {}) {
  const slots = ["E4", "F4", "D4", "C4"].map((n, i) => ({ notes: [pitch(n)], weight: 1 - (i % 2), bar: Math.floor(i / 2), duration: "h", dots: 0 }));
  const given = picks.flatMap((p, i) => (p ? [i] : []));
  return chordEditor.create({ home: { key: "C", mode }, timeSignature: "4/4", slots, picks, spec: { check: "harmony", menu: harmonise.menuOf({ key: "C", mode }), slots, ends: [3], given }, ...options });
}
const labels = (ed) => ed.getModel().picks.map((p) => (p ? harmonyCheck.labelOf(p) : "-")).join(" ");
const active = (ed) => ed.el.querySelector(".chord-slot.active");
const press = (ed, ...keys) => keys.forEach((key) => active(ed).dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true })));
const button = (ed, name) => ed.el.querySelector(`button[aria-label="${name}"]`);

describe("the chord editor", () => {
  it("names each place, with one box to tab to and the given chord fixed", () => {
    const ed = create();
    expect([...ed.el.querySelectorAll(".chord-slot")].map((s) => s.getAttribute("aria-label"))).toEqual([
      "Chord 1, bar 1, under E4: I", "Chord 2, bar 1, under F4: empty", "Chord 3, bar 2, under D4: empty", "Chord 4, bar 2, under C4: empty"]);
    expect([...ed.el.querySelectorAll('.chord-slot[tabindex="0"]')]).toEqual([active(ed)]);
    expect(active(ed).dataset.at).toBe("1");
  });

  it("takes a chord, its position and its 7th from the keyboard", () => {
    const ed = create();
    press(ed, "4", "ArrowRight", "5", "s", "d");
    expect(labels(ed)).toBe("I IV V7d -");
    press(ed, "s");
    expect(labels(ed)).toBe("I IV V -");
    press(ed, "d");
    expect(labels(ed)).toBe("I IV V -");
    press(ed, "Delete", "ArrowLeft", "B");
    expect(labels(ed)).toBe("I IVb - -");
  });

  it("steps through the triads on a degree that has two, in a minor key", () => {
    const ed = create({ mode: "minor", picks: [null, null, null, null] });
    const on = harmonise.menuOf({ key: "C", mode: "minor" }).filter(({ degree }) => degree === 7).map(({ name }) => name);
    expect(on).toHaveLength(2);
    const chosen = [0, 1, 2].map(() => { press(ed, "7"); return labels(ed).split(" ")[0]; });
    expect(chosen).toEqual([on[0], on[1], on[0]]);
  });

  it("does the same with buttons, and turns off those that do not apply", () => {
    const ed = create();
    expect(button(ed, "First inversion").disabled).toBe(true);
    button(ed, "Chord V, on the 5th degree").click();
    expect(button(ed, "Third inversion").disabled).toBe(true);
    button(ed, "Add or take away the 7th").click();
    button(ed, "Third inversion").click();
    expect(labels(ed)).toBe("I V7d - -");
    button(ed, "Next chord").click();
    button(ed, "Chord IV, on the 4th degree").click();
    expect(button(ed, "Add or take away the 7th").disabled).toBe(true);
    button(ed, "Remove chord").click();
    expect(labels(ed)).toBe("I V7d - -");
    expect(button(ed, "Previous chord").disabled).toBe(false);
    button(ed, "Previous chord").click();
    expect(button(ed, "Previous chord").disabled).toBe(true);
  });

  it("writes the bass that follows, and gives it as its notes", () => {
    const ed = create();
    press(ed, "4", "b");
    expect(ed.getNotes().map((n) => n.letter)).toEqual(["C", "A"]);
    expect(ed.getStaffSpec().systems.flatMap((s) => N.voicesOf(s.staves[1]).flat(2)).filter((n) => n.letter).map((n) => n.text)).toEqual(["I", "IVb"]);
  });

  it("shows marks until the next edit, and stops when the question is answered", () => {
    const onChange = vi.fn();
    const ed = create({ onChange });
    ed.setMarks({ slots: { 1: "no chord yet" } });
    expect(ed.el.querySelector('[data-at="1"]').getAttribute("aria-label")).toMatch(/empty \(no chord yet\)$/);
    press(ed, "4");
    expect(ed.el.querySelectorAll(".validity-mark")).toHaveLength(0);
    expect(onChange).toHaveBeenCalledTimes(1);
    ed.reset();
    expect(labels(ed)).toBe("I - - -");
    ed.destroy();
    button(ed, "Chord V, on the 5th degree").click();
    expect(labels(ed)).toBe("I - - -");
    expect([...ed.el.querySelectorAll("button")].every((b) => b.disabled)).toBe(true);
  });

  it("takes up only an answer that fits the question", () => {
    const ed = create();
    press(ed, "5", "s", "c");
    const again = create({ restore: JSON.parse(JSON.stringify(ed.snapshot())) });
    expect([again.restored, labels(again)]).toEqual([true, "I V7c - -"]);
    const V = { name: "V", inversion: 0, seventh: false };
    for (const picks of [[V, null, null, null], [TONIC, null], [TONIC, { ...V, inversion: 3 }, null, null], [TONIC, { ...V, name: "X" }, null, null]]) {
      expect(create({ restore: { picks } }).restored).toBe(false);
    }
  });
});
