// @vitest-environment jsdom
// Writing in four parts on two staves, by keyboard, buttons, taps and piano.
import { describe, expect, it, vi } from "vitest";
import partEditor from "../src/part-editor.js";

const { music: M, notation: N } = globalThis.MTT;
const chord = (text) => text.split(" ").map((x) => (x === "-" ? null : M.parseSpelled(x.slice(0, -1), Number(x.at(-1)))));
const create = (options = {}) => partEditor.create({
  home: { key: "G", mode: "major" }, chords: [chord("G2 B3 G4 D5"), chord("C3 - - -")], given: 1, lengths: ["h", "h"], ...options,
});
const written = (ed, at = 1) => ed.getModel().chords[at].map((n) => (n ? N.noteName(n) : "-")).join(" ");
const press = (ed, key, extra = {}) => ed.el.querySelector(".part-slot.active").dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, ...extra }));
const button = (ed, name) => ed.el.querySelector(`button[aria-label="${name}"]`);
const selected = (ed) => ed.el.querySelector(".part-slot.active").getAttribute("aria-label");

// Maps client coordinates 1:1 onto the drawing, and taps a line or space of a stave.
function tap(ed, at, clef, pitch) {
  const svg = ed.el.querySelector("svg");
  const [, , width, height] = svg.getAttribute("viewBox").split(" ").map(Number);
  svg.getBoundingClientRect = () => ({ left: 0, top: 0, width, height });
  // Chords are spread across the stave, the first given one left of every box.
  const box = ed.el.querySelector(`.part-slot[data-at="${at}"] rect`);
  const x = box ? Number(box.getAttribute("x")) + 10 : 0;
  const tops = [...ed.el.querySelectorAll(".vf-stave")].map((stave) => Number(/^M[\d.]+ ([\d.]+)/.exec(stave.querySelector("path").getAttribute("d"))[1]));
  const y = Math.floor(tops[clef === "treble" ? 0 : 1]) + 5 * (N.topLine(clef) - M.diatonic(chord(pitch)[0]));
  svg.dispatchEvent(new MouseEvent("click", { bubbles: true, clientX: x, clientY: y }));
}

describe("the four-part editor", () => {
  it("offers a slot for each part the learner writes, and none for what is given", () => {
    const ed = create();
    expect([...ed.el.querySelectorAll(".part-slot")].map((s) => s.getAttribute("aria-label")))
      .toEqual(["Soprano, chord 2: empty", "Alto, chord 2: empty", "Tenor, chord 2: empty"]);
    expect(ed.el.querySelectorAll('.part-slot[tabindex="0"]')).toHaveLength(1);
  });

  it("writes and moves notes with the arrow keys, in the key", () => {
    const ed = create();
    press(ed, "ArrowUp");
    expect(written(ed)).toBe("C3 - - C5");
    for (let i = 0; i < 3; i++) press(ed, "ArrowUp");
    expect(written(ed)).toBe("C3 - - F#5");
    press(ed, "n");
    expect(written(ed)).toBe("C3 - - F5");
    press(ed, "Delete");
    expect(written(ed)).toBe("C3 - - -");
  });

  it("moves between parts and chords, but not to a given chord", () => {
    const ed = create({ chords: [chord("G2 B3 G4 D5"), chord("C3 - - -"), chord("D3 - - -")], lengths: ["h", "h", "h"] });
    press(ed, "ArrowDown", { shiftKey: true });
    expect(selected(ed)).toBe("Alto, chord 2: empty");
    press(ed, "ArrowRight");
    expect(selected(ed)).toBe("Alto, chord 3: empty");
    press(ed, "ArrowLeft");
    press(ed, "ArrowLeft");
    expect(selected(ed)).toBe("Alto, chord 2: empty");
    button(ed, "Write the tenor").click();
    expect(selected(ed)).toBe("Tenor, chord 2: empty");
    expect(button(ed, "Write the tenor").getAttribute("aria-pressed")).toBe("true");
  });

  it("gives two taps on the treble stave to soprano and alto by height, in either order", () => {
    for (const order of [["E5", "G4"], ["G4", "E5"]]) {
      const ed = create();
      order.forEach((pitch) => tap(ed, 1, "treble", pitch));
      tap(ed, 1, "bass", "E3");
      expect(written(ed), order.join()).toBe("C3 E3 G4 E5");
    }
  });

  it("selects a written note that is tapped, and then moves that one", () => {
    const ed = create({ chords: [chord("G2 B3 G4 D5"), chord("C3 E3 G4 E5")] });
    tap(ed, 1, "treble", "G4");
    expect(selected(ed)).toBe("Alto, chord 2: G4");
    tap(ed, 1, "treble", "B4");
    expect(written(ed)).toBe("C3 E3 B4 E5");
  });

  it("never changes a given chord, however it is tapped", () => {
    const ed = create();
    const before = ed.getModel();
    ["E5", "A4", "D4"].forEach((pitch) => tap(ed, 0, "treble", pitch));
    tap(ed, 0, "bass", "E3");
    expect(ed.getModel()).toEqual(before);
  });

  it("takes the upper parts from a piano, together or one at a time", () => {
    const ed = create();
    ed.play([64, 67, 76]);
    expect(written(ed)).toBe("C3 E4 G4 E5");
    ed.reset();
    [76, 67, 52].forEach((midi) => ed.play([midi]));
    expect(written(ed)).toBe("C3 E3 G4 E5");
    ed.reset();
    ed.play([78]);
    expect(written(ed)).toBe("C3 - - F#5");
  });

  it("moves on after a chord from the piano, and gives two notes struck together to parts by height", () => {
    const ed = create({ chords: [chord("G2 B3 G4 D5"), chord("C3 - - -"), chord("D3 - - -")], lengths: ["h", "h", "h"] });
    ed.play([60, 65, 69]);
    ed.play([62, 67, 71]);
    expect([written(ed, 1), written(ed, 2)]).toEqual(["C3 C4 F4 A4", "D3 D4 G4 B4"]);
    ed.reset();
    ed.play([67, 76]);
    expect(written(ed)).toBe("C3 - G4 E5");
    ed.play([103]);
    expect(written(ed)).toBe("C3 G4 G4 E5");
  });

  it("marks notes with their reason until the next edit, and joins those of a bad move", () => {
    const ed = create({ chords: [chord("G2 D3 B3 G4"), chord("C3 G3 C4 E4")] });
    ed.setMarks({ parts: { "0-1": "parallel 5ths", "1-1": "parallel 5ths" }, links: [[0, 0], [0, 1]] });
    expect(ed.el.querySelectorAll(".part-link")).toHaveLength(2);
    expect(ed.el.querySelector('.part-slot[data-part="1"]').getAttribute("aria-label")).toBe("Tenor, chord 2: G3 (parallel 5ths)");
    press(ed, "ArrowUp");
    expect(ed.el.querySelectorAll(".part-link, .validity-mark")).toHaveLength(0);
  });

  it("reports edits, goes back to the start, and stops when the question is answered", () => {
    const onChange = vi.fn();
    const ed = create({ onChange });
    button(ed, "Move up a line or space").click();
    expect(onChange).toHaveBeenCalledTimes(1);
    ed.reset();
    expect(written(ed)).toBe("C3 - - -");
    ed.destroy();
    button(ed, "Move up a line or space").click();
    ed.play([60]);
    expect(written(ed)).toBe("C3 - - -");
    expect(ed.el.querySelectorAll(".part-slot.active")).toHaveLength(0);
  });
});
