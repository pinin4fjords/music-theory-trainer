// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
// @vitest-environment jsdom
// Writing several lines of a score, with the given parts around them.
import { describe, expect, it, vi } from "vitest";
import scoreEditor from "../src/score-editor.js";
import chordEditor from "../src/chord-editor.js";
import harmonise from "../src/content/generators/harmonise.js";

const { music: M, notation: N, rng } = globalThis.MTT;
const pitch = (text) => M.parseSpelled(text.slice(0, -1), Number(text.at(-1)));
const crotchets = (text) => text.split(" ").map((n) => [pitch(n)]);
const part = (name, text) => ({ name, clef: "treble", timeSignature: "4/4", columns: crotchets(text), editableCols: [4, 5, 6, 7], rhythm: text.split(" ").map(() => ({ duration: "q" })), barlines: [3], tools: ["duration", "insert", "barline"] });
const bass = { clef: "bass", name: "bass", notes: ["C3", "G2"].map((n) => ({ ...pitch(n), duration: "w" })), barlines: [0], timeSignature: "4/4" };
const UPPER = "E5 F5 G5 E5 D5 D5 D5 D5";
const LOWER = "C5 D5 E5 C5 B4 B4 B4 B4";
const create = (options) => {
  const ed = scoreEditor.create({ lines: [part("violin I", UPPER), part("violin II", LOWER)], given: { below: [bass] }, label: "Two violins", ...options });
  document.body.replaceChildren(ed.el);
  return ed;
};
const shown = (ed) => [...ed.el.querySelectorAll(".staff-editor")].filter((e) => !e.hidden);
const tab = (ed, name) => ed.el.querySelector(`button[aria-label="Write the ${name}"]`);
const written = (ed) => ed.getModel().lines.map(({ events }) => events.map(({ notes: [n] }) => N.noteName(n)).join(" "));

describe("the score editor", () => {
  it("opens one line at a time, and says which", () => {
    const ed = create();
    expect(shown(ed)).toHaveLength(1);
    expect(tab(ed, "violin I").getAttribute("aria-pressed")).toBe("true");
    tab(ed, "violin II").click();
    expect(shown(ed)).toHaveLength(1);
    expect(tab(ed, "violin II").getAttribute("aria-pressed")).toBe("true");
    ed.play([72]);
    expect(written(ed)).toEqual([UPPER, "C5 D5 E5 C5 C5 B4 B4 B4"]);
  });

  it("has no tabs for a single line", () => {
    expect(create({ lines: [part("violin", UPPER)] }).el.querySelector(".score-editor-parts")).toBeNull();
  });

  it("keeps an answer through a snapshot, and refuses a corrupt one", () => {
    const ed = create();
    ed.play([72]);
    const saved = JSON.parse(JSON.stringify(ed.snapshot()));
    const again = create({ restore: saved });
    expect(again.restored).toBe(true);
    expect(written(again)).toEqual(written(ed));
    saved.lines[1].events = "?";
    const broken = create({ restore: saved });
    expect(broken.restored).toBe(false);
    expect(written(broken)).toEqual([UPPER, LOWER]);
  });

  it("opens the line with the first mark", () => {
    const ed = create();
    ed.setMarks({ lines: [{ columns: {} }, { columns: { 5: "does not fit" } }] }, "Look again.");
    expect(tab(ed, "violin II").getAttribute("aria-pressed")).toBe("true");
    expect(shown(ed)[0].querySelector('.note-slot[data-col="5"]').getAttribute("aria-label")).toContain("does not fit");
    ed.reset();
    expect(tab(ed, "violin I").getAttribute("aria-pressed")).toBe("true");
  });

  it("prints every part, broken together at bar lines", () => {
    const { systems } = create().getStaffSpec();
    expect(systems[0].staves.map(({ name }) => name)).toEqual(["violin I", "violin II", "bass"]);
    const narrow = N.wrap({ staves: systems.length > 1 ? [] : systems[0].staves }, 4);
    expect(narrow.map(({ ranges }) => ranges)).toEqual([[[0, 3], [0, 3], [0, 0]], [[4, 7], [4, 7], [1, 1]]]);
  });

  it("stacks notes into chords for a hand, by button, key or piano", () => {
    const hand = { ...part("right hand", UPPER), tools: ["duration", "insert", "chord", "barline"], maxNotes: 3 };
    const ed = create({ lines: [hand] });
    const chords = () => ed.getModel().lines[0].events.slice(4).map(({ notes }) => notes.map((n) => N.noteName(n)).join("+"));
    const press = (label) => ed.el.querySelector(`button[aria-label="${label}"]`).click();
    press("Add a note to this chord");
    press("Add a note to this chord");
    press("Add a note to this chord");
    expect(chords()).toEqual(["D5+F5+A5", "D5", "D5", "D5"]);
    press("Remove this note");
    expect(chords()).toEqual(["D5+F5", "D5", "D5", "D5"]);
    press("Remove this note");
    press("Remove this note");
    expect(chords()).toEqual(["D5", "D5", "D5"]);
    ed.play([60, 64, 67]);
    ed.play([65]);
    expect(chords()).toEqual(["C4+E4+G4", "F4", "D5"]);
    const again = create({ lines: [hand], restore: JSON.parse(JSON.stringify(ed.snapshot())) });
    expect(again.restored).toBe(true);
    // Without the tool, a chord played is a run of single notes.
    const single = create();
    single.play([72, 76]);
    expect(written(single)[0]).toBe("E5 F5 G5 E5 C5 E5 D5 D5");
  });

  it("tells the question of each change", () => {
    const onChange = vi.fn();
    create({ onChange }).play([72]);
    expect(onChange).toHaveBeenCalledTimes(1);
  });
});

describe("figures in the chord editor", () => {
  it("are chosen by button or number, for the bass note of the box", () => {
    const { harmony } = harmonise.figuringQuestion(rng.create("figures")).buildTask;
    const ed = chordEditor.create(harmony);
    document.body.replaceChildren(ed.el);
    const choices = () => [...ed.el.querySelectorAll(".figure-choices button")];
    expect(choices().map((b) => b.textContent)).toEqual(harmony.spec.figures[0].map(({ figures }) => figures.join(" ") || "5 3"));
    choices()[1].click();
    expect(ed.getModel().picks[0]).toEqual(harmony.spec.figures[0][1].pick);
    expect(choices()[1].getAttribute("aria-pressed")).toBe("true");
    ed.el.querySelector(".chord-slot.active").dispatchEvent(new KeyboardEvent("keydown", { key: "1", bubbles: true }));
    expect(ed.getModel().picks[0]).toEqual(harmony.spec.figures[0][0].pick);
  });

  it("offer a suspension by name, take 0 for the tenth choice, and come back from a saved answer", () => {
    const { harmony } = harmonise.figuringQuestion(rng.create("figures")).buildTask;
    const at = harmony.spec.figures.findIndex((list) => list.length > 9);
    const ed = chordEditor.create(harmony);
    document.body.replaceChildren(ed.el);
    for (let i = 0; i < at; i++) ed.el.querySelector('button[aria-label="Next chord"]').click();
    const held = harmony.spec.figures[at].find((option) => option.held);
    expect(ed.el.querySelector(`.figure-choices button[aria-label="Suspension ${held.figures.join(" ")}"]`)).not.toBeNull();
    ed.el.querySelector(".chord-slot.active").dispatchEvent(new KeyboardEvent("keydown", { key: "0", bubbles: true }));
    expect(ed.getModel().picks[at]).toEqual(harmony.spec.figures[at][9].pick);
    ed.el.querySelector(`.figure-choices button[aria-label="Suspension ${held.figures.join(" ")}"]`).click();
    expect(ed.getModel().picks[at]).toEqual(held.pick);
    expect(ed.el.querySelector(".chord-slot.active").getAttribute("aria-label")).toContain(`figured ${held.figures.join(" ")}`);
    expect(chordEditor.create({ ...harmony, restore: ed.snapshot() })).toMatchObject({ restored: true });
    const elsewhere = { picks: ed.snapshot().picks.map((_, i) => (i ? null : held.pick)) };
    expect(chordEditor.create({ ...harmony, restore: elsewhere })).toMatchObject({ restored: false });
  });
});
