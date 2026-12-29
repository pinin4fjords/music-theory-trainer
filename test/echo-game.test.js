// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, it, expect } from "vitest";
import echoGame from "../src/core/echo-game.js";
import phrases from "../src/content/phrases.js";
import gradeScope from "../src/content/grade-scope.js";
import excerpts from "../src/content/aural/excerpts.js";

const { music: M } = globalThis.MTT;
const TUNE = [60, 62, 64, 60];
const playAll = (game, midis) => midis.map((m) => game.play(m));

describe("the rounds of call and response", () => {
  it("grows by a note each round until the phrase is complete", () => {
    const game = echoGame.create(TUNE);
    expect(playAll(game, [60, 62])).toEqual(["on", "round"]);
    game.begin();
    expect(playAll(game, [60, 62, 64])).toEqual(["on", "on", "round"]);
    game.begin();
    expect(playAll(game, TUNE)).toEqual(["on", "on", "on", "won"]);
  });

  it("starts the round over without losing its length", () => {
    const game = echoGame.create(TUNE);
    playAll(game, [60, 62]);
    game.begin();
    game.play(60);
    game.begin();
    expect([game.place(), game.length()]).toEqual([0, 3]);
  });

  it("takes the phrase in any octave, set by the round's first note", () => {
    const game = echoGame.create(TUNE);
    expect(playAll(game, [72, 74])).toEqual(["on", "round"]);
    game.begin();
    expect(playAll(game, [48, 62])).toEqual(["on", "miss"]);
  });

  it("misses on a wrong first note, in any octave", () => {
    expect(echoGame.create(TUNE).play(61)).toBe("miss");
    expect(echoGame.create(TUNE).play(74)).toBe("miss");
  });
});

describe("phrases to play back", () => {
  it.each([1, 2, 3, 5, 8])("at Grade %i are singable, in a key of the grade, and true to the piece", (grade) => {
    const pieces = phrases.pieces(grade);
    expect(pieces.length).toBeGreaterThan(20);
    expect(new Set(pieces.map((p) => `${p.composer}|${phrases.build(8, p).notes.map((n) => n.midi)}`)).size).toBe(pieces.length);
    for (const piece of pieces) {
      const { key, mode, notes, chord, credit, beatSec } = phrases.build(grade, piece);
      const midis = notes.map((n) => n.midi);
      expect(notes).toHaveLength(phrases.LENGTH);
      expect(gradeScope.gradeKeys(grade)).toContainEqual(expect.objectContaining({ key, mode }));
      expect(Math.max(...midis) - Math.min(...midis)).toBeLessThanOrEqual(12);
      expect(notes.map((n) => M.spelledToMidi(n.note))).toEqual(midis);
      const original = excerpts.events(piece).filter((e) => e.voice === "melody").slice(0, phrases.LENGTH).map((e) => e.notes[0]);
      expect(new Set(midis.map((m, i) => m - original[i])).size, piece.id).toBe(1);
      expect(chord[0] % 12).toBe(M.pitchClass(key));
      expect(beatSec / (60 / piece.tempo.bpm / piece.beatUnit), piece.id).toBeLessThanOrEqual(1.5);
      expect(credit.includes("written here in")).toBe(key !== piece.facts.key.key);
    }
  });

  it("leave out a piece that opens in another key than the one it closes in", () => {
    expect(excerpts.matching("key", (ex) => ex.work.includes("Nussbaum")).length).toBeGreaterThan(0);
    expect(phrases.pieces(8).some((ex) => ex.work.includes("Nussbaum"))).toBe(false);
  });

  it("keep a piece in its own key where the grade has it, however that key is spelled", () => {
    const own = phrases.pieces(8).filter((p) => gradeScope.gradeKeys(8).some((k) => k.key === p.facts.key.key && k.mode === p.facts.key.mode));
    own.forEach((p) => expect(phrases.build(8, p).key).toBe(p.facts.key.key));
  });
});
