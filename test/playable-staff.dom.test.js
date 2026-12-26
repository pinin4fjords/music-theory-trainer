// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import C from "../src/ui/components.js";
import audio from "../src/audio.js";
import M from "../src/music.js";
import playableStaff from "../src/ui/playable-staff.js";
import motif from "../src/content/welcome-motif.js";

function mount(playing = true, extra = {}) {
  const listeners = { cut: [], playing: [] };
  const fake = {
    events: vi.fn(),
    isPlaying: () => playing,
    onCut: (fn) => { listeners.cut.push(fn); return () => {}; },
    onPlayingChange: (fn) => { listeners.playing.push(fn); return () => {}; },
  };
  const node = playableStaff.button({ C, audio: fake }, { ...motif, ...extra });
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

  it("plays another kind of sound when given one, and reads a caption's markup as text", () => {
    const play = vi.fn();
    const { node, fake } = mount(true, { play, caption: "A <b>motif</b>" });
    node.click();
    expect(play).toHaveBeenCalledOnce();
    expect(fake.events).not.toHaveBeenCalled();
    expect(node.getAttribute("aria-label")).toMatch(/^Hear it: A motif\. /);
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
