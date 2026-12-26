// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import C from "../src/ui/components.js";
import audio from "../src/audio.js";
import M from "../src/music.js";
import playableStaff from "../src/ui/playable-staff.js";
import motif from "../src/content/welcome-motif.js";

function mount(playing = true) {
  const listeners = { cut: [], playing: [] };
  const fake = {
    events: vi.fn(),
    isPlaying: () => playing,
    onCut: (fn) => { listeners.cut.push(fn); return () => {}; },
    onPlayingChange: (fn) => { listeners.playing.push(fn); return () => {}; },
  };
  const node = playableStaff.button({ C, audio: fake }, motif);
  document.body.replaceChildren(node);
  return { node, fake, listeners };
}

afterEach(() => audio.setEnabled(true));

describe("a stave that plays when pressed", () => {
  it("is a named button that plays the music and is coloured until it ends", () => {
    const { node, fake, listeners } = mount();
    expect(node.tagName).toBe("BUTTON");
    expect(node.getAttribute("aria-label")).toMatch(/^Hear it: .*Beethoven's Fifth\. Treble clef/);
    node.click();
    expect(fake.events).toHaveBeenCalledWith(motif.sound, motif.beatSec);
    expect(node.classList.contains("playing")).toBe(true);
    listeners.playing.forEach((fn) => fn(false));
    expect(node.classList.contains("playing")).toBe(false);
  });

  it("loses its colour when another sound cuts it off, and has none where nothing can play", () => {
    const { node, listeners } = mount();
    node.click();
    listeners.cut.forEach((fn) => fn());
    expect(node.classList.contains("playing")).toBe(false);
    const silent = mount(false).node;
    silent.click();
    expect(silent.classList.contains("playing")).toBe(false);
  });

  it("offers to turn sound on first", () => {
    audio.setEnabled(false);
    const { node, fake } = mount();
    node.click();
    expect(fake.events).not.toHaveBeenCalled();
    [...document.querySelectorAll("button")].find((b) => b.textContent === "Turn sound on").click();
    expect(fake.events).toHaveBeenCalledOnce();
  });
});

describe("the welcome motif", () => {
  it("sounds three quaver Gs after a quaver rest, then a held E flat", () => {
    expect(motif.sound.map((e) => [e.at, e.notes.map((n) => M.spelledName(n) + n.octave).join()]))
      .toEqual([[0.5, "G4"], [1, "G4"], [1.5, "G4"], [2, "E♭4"]]);
  });
});

describe("decorative staves", () => {
  it("all take their lines from the one rule that draws five", () => {
    const css = fs.readFileSync("styles.css", "utf8");
    expect(css.match(/repeating-linear-gradient\(to bottom/g)).toHaveLength(1);
    expect(css).toMatch(/height: calc\(4 \* var\(--stave-gap\) \+ 1px\);\s*background: repeating-linear-gradient\(to bottom/);
  });
});
