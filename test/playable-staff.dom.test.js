// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import C from "../src/ui/components.js";
import audio from "../src/audio.js";
import M from "../src/music.js";
import notation from "../src/notation.js";
import playableStaff from "../src/ui/playable-staff.js";
import motif from "../src/content/welcome-motif.js";

function mount(playing = true, options = {}) {
  const listeners = { cut: [], playing: [], after: [] };
  const fake = {
    isPlaying: () => playing,
    after: (fn, ms) => { listeners.after.push({ fn, ms }); },
    onCut: (fn) => { listeners.cut.push(fn); return () => {}; },
    onPlayingChange: (fn) => { listeners.playing.push(fn); return () => {}; },
  };
  const play = vi.fn();
  const node = playableStaff.node({ C, audio: fake }, notation.staffHTML(motif.spec), { name: "Hear it: the motif", play, ...options });
  document.body.replaceChildren(node);
  return { node, play, listeners, press: () => node.querySelector(".audio-btn").click() };
}

afterEach(() => audio.setEnabled(true));

describe("a stave that plays when pressed", () => {
  it("keeps the stave's own description beside a short-named button", () => {
    const { node } = mount();
    const button = node.querySelector("button");
    expect(button.getAttribute("aria-label")).toBe("Hear it: the motif");
    expect(button.querySelector(".staff")).toBeNull();
    expect(node.querySelector('.staff[role="img"]').getAttribute("aria-label")).toMatch(/^Treble clef/);
  });

  it("plays, and is coloured until the music ends or another sound cuts it off", () => {
    const { node, play, listeners, press } = mount();
    press();
    expect(play).toHaveBeenCalledOnce();
    expect(node.classList.contains("playing")).toBe(true);
    listeners.playing.forEach((fn) => fn(false));
    expect(node.classList.contains("playing")).toBe(false);
    press();
    listeners.cut.at(-1)();
    expect(node.classList.contains("playing")).toBe(false);
  });

  it("can show the staves alone, with a named button over them", () => {
    const { node, play, press } = mount(true, { bare: true });
    expect(node.querySelector("button").textContent).toBe("");
    expect(node.querySelector("button").getAttribute("aria-label")).toBe("Hear it: the motif");
    press();
    expect(play).toHaveBeenCalledOnce();
  });

  it("is not coloured where nothing can play", () => {
    const { node, press } = mount(false);
    press();
    expect(node.classList.contains("playing")).toBe(false);
  });

  it("lights each note as it sounds, and starts afresh when played again", async () => {
    const { node, listeners, press } = mount(true, { follow: motif });
    await notation.hydrate(node);
    const notes = [...node.querySelectorAll(".staff-sounding")];
    expect(notes).toHaveLength(motif.sound.length);
    const lit = () => notes.map((note) => note.classList.contains("sounded"));
    press();
    expect(listeners.after.map(({ ms }) => ms)).toEqual(motif.sound.map((e) => e.at * motif.beatSec * 1000));
    listeners.after.slice(0, 2).forEach(({ fn }) => fn());
    expect(lit()).toEqual([true, true, false, false]);
    press();
    expect(lit()).toEqual([false, false, false, false]);
  });

  it("offers to turn sound on first", () => {
    audio.setEnabled(false);
    const { play, press } = mount();
    press();
    expect(play).not.toHaveBeenCalled();
    [...document.querySelectorAll("button")].find((b) => b.textContent === "Turn sound on").click();
    expect(play).toHaveBeenCalledOnce();
  });
});

describe("the welcome motif", () => {
  it("sounds three quaver Gs after a quaver rest, then a held E flat", () => {
    expect(motif.sound.map((e) => [e.at, e.notes.map((n) => M.spelledName(n) + n.octave).join()]))
      .toEqual([[0.5, "G4"], [1, "G4"], [1.5, "G4"], [2, "E♭4"]]);
  });
});
