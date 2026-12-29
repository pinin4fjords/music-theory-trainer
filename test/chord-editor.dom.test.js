// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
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
  return chordEditor.create({ home: { key: "C", mode }, timeSignature: "4/4", picks, spec: { check: "harmony", menu: harmonise.menuOf({ key: "C", mode }), slots, ends: [3], given }, ...options });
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

describe("writing a figured bass instead", () => {
  const home = { key: "A", mode: "minor" };
  // A cadence question, whose first chords are given.
  const topic = globalThis.MTT.content.grades.flatMap((g) => g.topics).find((t) => t.id === "g6-harmony-write");
  const asked = (id, wanted = () => true) => {
    const r = globalThis.MTT.rng.create(`own bass ${id}`);
    for (;;) { const q = topic.questions.forObjective(`harmony.melody.${id}`, r); if (wanted(q)) return q.buildTask.harmony; }
  };
  const start = (harmony, options) => {
    const ed = chordEditor.create({ ...harmony, ...options });
    if (!ed.getModel().bass) button(ed, "Answer with a figured bass").click();
    return ed;
  };
  const inKey = (id) => asked(id, (q) => q.meta.key === home.key && q.meta.mode === home.mode);
  const choices = (ed) => [...ed.el.querySelectorAll(".figure-choices button")].map((b) => b.textContent);
  const at = (ed, i) => ed.el.querySelector(`[data-at="${i}"]`).getAttribute("aria-label").replace(/^.*?: /, "");
  const written = (ed) => ed.getModel().bass.map((n) => (n ? M.spelledNoteName(n) : "-"));

  it("is offered only where the question allows it", () => {
    expect(button(create(), "Answer with a figured bass")).toBeNull();
    expect(button(chordEditor.create(asked("phrase")), "Answer with a figured bass")).toBeTruthy();
  });

  it("takes a note, then the figures of the chords that can stand on it", () => {
    const ed = start(inKey("phrase"));
    expect(choices(ed)).toEqual([]);
    press(ed, "ArrowUp");
    expect(written(ed)[0]).toBe("C3");
    expect(at(ed, 0)).toBe("bass C3, figured 5 3");
    expect(choices(ed)).toEqual(expect.arrayContaining(["5 3", "6"]));
    press(ed, "2");
    expect(at(ed, 0)).toBe("bass C3, figured 6");
    expect(labels(ed).split(" ")[0]).toBe("ib");
    // Moved, it keeps figures that make a chord there too, and drops them where they do not.
    press(ed, "ArrowDown");
    expect(at(ed, 0)).toBe("bass B2, figured 6");
    press(ed, "s");
    expect([at(ed, 0), choices(ed)]).toEqual(["bass B sharp 2, no figures", []]);
    expect(ed.el.textContent).toContain("None of the chords offered here has B♯ in the bass");
    press(ed, "Delete");
    expect(at(ed, 0)).toBe("empty");
  });

  it("signs the raised leading note of a minor key", () => {
    const ed = start(inKey("phrase"));
    press(ed, "ArrowUp", "ArrowUp", "ArrowUp");
    expect(written(ed)[0]).toBe("E3");
    expect(at(ed, 0)).toBe("bass E3, no figures");
    expect(choices(ed)).toContain("♯");
    expect(choices(ed)).not.toContain("5 3");
    press(ed, "ArrowUp", "ArrowUp", "s");
    expect(written(ed)[0]).toBe("G♯3");
    expect(choices(ed)).toContain("6");
  });

  it("starts with the bass of the chords that are given, which cannot be changed", () => {
    const harmony = asked("cadence");
    const { given } = harmony.spec;
    const ed = start(harmony);
    const { picks, bass } = ed.getModel();
    given.forEach((i) => {
      expect(picks[i]).toEqual(harmony.picks[i]);
      expect(M.sameName(bass[i], harmonyCheck.notesOf(harmony.spec.menu, picks[i])[0])).toBe(true);
    });
    press(ed, "ArrowLeft", "ArrowUp");
    expect(ed.getModel().bass.slice(0, given.length)).toEqual(bass.slice(0, given.length));
    expect(ed.getModel().bass[given.length]).not.toBeNull();
  });

  it("keeps what is written each way, and takes both up again", () => {
    const onChange = vi.fn();
    const harmony = asked("phrase");
    const ed = chordEditor.create({ ...harmony, onChange });
    press(ed, "5");
    button(ed, "Answer with a figured bass").click();
    expect(onChange).toHaveBeenCalledTimes(1);
    press(ed, "ArrowUp", "1");
    const [bass, saved] = [written(ed), JSON.parse(JSON.stringify(ed.snapshot()))];
    const again = chordEditor.create({ ...harmony, restore: saved });
    expect([again.restored, written(again)]).toEqual([true, bass]);
    button(again, "Answer by naming chords").click();
    expect(labels(again)).toBe(labels(chordEditor.create({ ...harmony, restore: saved.other })));
    expect(labels(again)).toMatch(/^V /);
    expect(again.getModel().bass).toBeUndefined();
    // A reset clears only the way in use.
    again.reset();
    button(again, "Answer with a figured bass").click();
    expect(written(again)).toEqual(bass);
  });

  it("answers with the names again once the bass is taken away", () => {
    const ed = chordEditor.create(asked("phrase"));
    press(ed, "5");
    const named = ed.snapshot();
    button(ed, "Answer with a figured bass").click();
    expect(ed.snapshot()).toEqual(named);
    press(ed, "ArrowUp");
    expect(ed.snapshot()).toMatchObject({ bass: expect.anything(), other: named });
    press(ed, "Delete");
    expect(ed.snapshot()).toEqual(named);
  });

  it("takes up only a bass that fits the question", () => {
    const harmony = asked("phrase");
    const empty = harmony.picks.map(() => null);
    const saved = (n, pick) => ({ picks: empty.with(0, pick), bass: empty.with(0, n) });
    const { pick, low } = harmony.spec.figuring[0];
    expect(chordEditor.create({ ...harmony, restore: saved({ ...low, octave: 3 }, pick) }).restored).toBe(true);
    for (const restore of [saved(null, pick), saved({ letter: "H", accidental: 0, octave: 3 }, null), saved({ ...low, octave: 20000 }, pick), { picks: empty, bass: [] }, { picks: empty, bass: "x" }]) {
      expect(chordEditor.create({ ...harmony, restore }).restored, JSON.stringify(restore)).toBe(false);
    }
    expect(create({ restore: { picks: [TONIC, null, null, null], bass: [pitch("C3"), null, null, null] } }).restored).toBe(false);
  });
});
