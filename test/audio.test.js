// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, it, expect, beforeEach, afterEach, afterAll, vi } from "vitest";
import { standIn } from "./stand-in.js";

const { audio } = globalThis.MTT;

let ready;
let failed;
let played;
let stopped;
const fakePiano = {
  PLAYERS: globalThis.MTT.audioSampler.PLAYERS,
  preload() {},
  isReady: () => ready,
  hasFailed: () => failed,
  note: (n) => played.push(n),
  events: (list) => played.push(list.flatMap((e) => e.notes)),
  cancel() { stopped++; },
};

let restorePiano = () => {};
const loading = [];
const unsubscribe = audio.onLoadingChange((on) => loading.push(on));

beforeEach(() => {
  vi.useFakeTimers();
  ready = false;
  failed = false;
  played = [];
  stopped = 0;
  loading.length = 0;
  restorePiano = standIn(globalThis.MTT.audioSampler, fakePiano);
  globalThis.AudioContext = class {};
  audio.setEnabled(true);
});

afterEach(() => {
  audio.cancel();
  vi.useRealTimers();
  restorePiano();
});

afterAll(() => {
  unsubscribe();
  delete globalThis.AudioContext;
});

describe("sound notifications", () => {
  it("tells subscribers each time a sound starts, until they unsubscribe", async () => {
    ready = true;
    let heard = 0;
    const stop = audio.onSound(() => heard++);
    audio.sequence([60, 64]);
    audio.after(() => audio.note(67), 100);
    await vi.advanceTimersByTimeAsync(150);
    expect(heard).toBe(2);
    stop();
    audio.note(60);
    expect(heard).toBe(2);
  });

  it("stays quiet while sound is off", () => {
    ready = true;
    let heard = 0;
    const stop = audio.onSound(() => heard++);
    audio.setEnabled(false);
    audio.note(60);
    stop();
    expect(heard).toBe(0);
  });
});

describe("one sound at a time", () => {
  const PLAYS = {
    note: () => audio.note(60),
    sequence: () => audio.sequence([60, 62]),
    sequenceRhythm: () => audio.sequenceRhythm([60, 62], [1, 1]),
    sequencePair: () => audio.sequencePair([60], [62]),
    chord: () => audio.chord([60, 64]),
    events: () => audio.events([{ at: 0, beats: 1, notes: [60] }]),
    freqSequence: () => audio.freqSequence([220, 440]),
    freqChord: () => audio.freqChord([220, 440]),
  };
  const NOT_PROMPTS = ["START_LEAD_SEC", "key", "after", "cancel", "setEnabled", "isEnabled", "isPlaying", "retune", "ensure", "unlock", "preload", "isAvailable", "ready",
    "onLoadingChange", "onPlayingChange", "onCut", "onSound", "onEnabledChange", "isReady"];

  it("covers every play call", () => {
    expect(Object.keys(audio).filter((name) => !NOT_PROMPTS.includes(name)).sort()).toEqual(Object.keys(PLAYS).sort());
  });

  it.each(Object.keys(PLAYS))("%s stops the sound before it, and the phases that sound had to come", async (name) => {
    ready = true;
    audio.sequence([40]);
    audio.after(() => audio.sequence([41]), 1000);
    played = [];
    stopped = 0;
    PLAYS[name]();
    expect(stopped).toBe(1);
    await vi.advanceTimersByTimeAsync(2000);
    expect(played).not.toContainEqual([41]);
  });

  it("adds later phases and on-screen keys to the sound under way", async () => {
    ready = true;
    audio.sequence([60]);
    audio.after(() => { audio.sequence([62]); audio.after(() => audio.sequence([64]), 100); }, 100);
    stopped = 0;
    audio.key(72);
    await vi.advanceTimersByTimeAsync(300);
    expect(played).toEqual([[60], 72, [62], [64]]);
    expect(stopped).toBe(0);
  });

  it("holds a sound's later phases with it while the piano loads, whatever keys are pressed", async () => {
    audio.sequence([60]);
    audio.after(() => audio.sequence([62]), 200);
    audio.key(72);
    await vi.advanceTimersByTimeAsync(1000);
    expect(played).toEqual([]);
    ready = true;
    await vi.advanceTimersByTimeAsync(100);
    expect(played).toEqual([[60]]);
    await vi.advanceTimersByTimeAsync(200);
    expect(played).toEqual([[60], [62]]);
  });
});

describe("whether a sound is playing", () => {
  let changes;
  let stop;
  beforeEach(() => { changes = []; stop = audio.onPlayingChange((on) => changes.push(on)); });
  afterEach(() => stop());

  it("lasts from the press to the end of the last phase, gaps and loading included", async () => {
    audio.sequence([60, 62], 1, 1);
    audio.after(() => audio.sequence([64], 1, 1), 5000);
    expect(audio.isPlaying()).toBe(true);
    await vi.advanceTimersByTimeAsync(1000);
    ready = true;
    await vi.advanceTimersByTimeAsync(100);
    await vi.advanceTimersByTimeAsync(5900);
    expect(changes).toEqual([true]);
    await vi.advanceTimersByTimeAsync(200);
    expect(changes).toEqual([true, false]);
  });

  it("ends at once when silenced, and stays off for a key or with sound off", () => {
    ready = true;
    audio.sequence([60]);
    audio.cancel();
    expect(changes).toEqual([true, false]);
    audio.key(60);
    audio.setEnabled(false);
    audio.sequence([60]);
    expect(changes).toEqual([true, false]);
  });
});

describe("audio waits for the sampled piano", () => {
  it("holds a sound until the piano is ready, showing the loading state meanwhile", async () => {
    audio.sequence([60, 64]);
    expect(played).toEqual([]);
    expect(loading).toEqual([true]);

    ready = true;
    await vi.advanceTimersByTimeAsync(150);
    expect(played).toEqual([[60, 64]]);
    expect(loading).toEqual([true, false]);
  });

  it("plays only the latest of several sounds requested while loading", async () => {
    audio.sequence([60]);
    audio.sequence([62]);
    ready = true;
    await vi.advanceTimersByTimeAsync(150);
    expect(played).toEqual([[62]]);
  });

  it("keeps every part of a layered sound requested while loading", async () => {
    audio.events([{ at: 0, beats: 2, notes: [48, 55] }, { at: 0, beats: 1, notes: [64] }, { at: 2, beats: 2, notes: [43, 50] }]);
    ready = true;
    await vi.advanceTimersByTimeAsync(150);
    expect(played).toEqual([[48, 55, 64, 43, 50]]);
  });

  it("does not wait for the piano where there is no Web Audio to play it", async () => {
    delete globalThis.AudioContext;
    await expect(audio.ready()).resolves.toBe(true);
    expect(loading).toEqual([]);
  });

  it("plays straight away once the piano is ready", () => {
    ready = true;
    audio.sequence([67]);
    expect(played).toEqual([[67]]);
    expect(loading).toEqual([]);
  });

  it("resolves ready() when the piano is, and false when cancelled first", async () => {
    const first = audio.ready();
    ready = true;
    await vi.advanceTimersByTimeAsync(150);
    await expect(first).resolves.toBe(true);

    ready = false;
    const second = audio.ready();
    audio.cancel();
    await expect(second).resolves.toBe(false);
  });

  it("drops a waiting sound on cancel", async () => {
    audio.sequence([60]);
    audio.cancel();
    expect(loading[loading.length - 1]).toBe(false);
    ready = true;
    await vi.advanceTimersByTimeAsync(150);
    expect(played).toEqual([]);
  });

  it("gives up as soon as the piano's script fails to load", async () => {
    const fresh = (await import("../src/audio.js?piano-failure")).default;
    const states = [];
    fresh.onLoadingChange((on) => states.push(on));
    fresh.setEnabled(true);
    fresh.sequence([60]);
    failed = true;
    await vi.advanceTimersByTimeAsync(200);
    expect(states[states.length - 1]).toBe(false);
    fresh.sequence([62]);
    expect(played).toEqual([]);
    fresh.cancel();
  });

  it("gives up on a piano that never loads and stops waiting for it", async () => {
    audio.sequence([60]);
    await vi.advanceTimersByTimeAsync(10100);
    expect(loading[loading.length - 1]).toBe(false);
    await expect(audio.ready()).resolves.toBe(true);
    audio.sequence([62]);
    expect(played).toEqual([]);
    ready = true;
    audio.sequence([64]);
    expect(played).toEqual([[64]]);
  });
});

describe("sounds on other instruments", () => {
  let loaded;
  let lost;
  let asked;
  beforeEach(() => {
    loaded = new Set(["piano"]);
    lost = new Set();
    asked = [];
    Object.assign(globalThis.MTT.audioSampler, {
      preload: (names) => asked.push(...names), isReady: (name = "piano") => loaded.has(name), hasFailed: (name) => lost.has(name),
      events: (list) => played.push(list.map((e) => e.player || "piano")),
    });
  });
  const duet = () => audio.events([{ at: 0, beats: 1, notes: [72], player: "viola" }, { at: 0, beats: 1, notes: [48], player: "tuba" }]);

  it("wait for every instrument they name, and for no other", async () => {
    duet();
    loaded.add("viola");
    await vi.advanceTimersByTimeAsync(200);
    expect(played).toEqual([]);
    loaded.add("tuba");
    await vi.advanceTimersByTimeAsync(100);
    expect(played).toEqual([["viola", "tuba"]]);
    expect(new Set(asked)).toEqual(new Set(["piano", "viola", "tuba"]));
  });

  it("wait as long for a second instrument as for the first", async () => {
    audio.events([{ at: 0, beats: 1, notes: [72], player: "flute" }]);
    await vi.advanceTimersByTimeAsync(9000);
    audio.events([{ at: 0, beats: 1, notes: [72], player: "violin" }]);
    await vi.advanceTimersByTimeAsync(5000);
    expect(played).toEqual([]);
    loaded.add("violin");
    await vi.advanceTimersByTimeAsync(100);
    expect(played).toEqual([["violin"]]);
  });

  it("leave the on-screen piano playing while they load", () => {
    const keys = [];
    globalThis.MTT.audioSampler.note = (n) => keys.push(n);
    duet();
    audio.key(60);
    expect(keys).toEqual([60]);
  });

  it("are the piano for an instrument there is no sound for", () => {
    audio.events([{ at: 0, beats: 1, notes: [65], player: "cor anglais" }]);
    expect(played).toEqual([["piano"]]);
  });

  it("go ahead without one that fails to load, at once the next time", async () => {
    loaded.add("viola");
    lost.add("tuba");
    duet();
    await vi.advanceTimersByTimeAsync(100);
    expect(played).toHaveLength(1);
    duet();
    expect(played).toHaveLength(2);
  });

  it("ask for nothing with sound off, and for no instrument where only the piano plays", () => {
    audio.sequence([60]);
    expect(new Set(asked)).toEqual(new Set(["piano"]));
    asked = [];
    audio.setEnabled(false);
    duet();
    expect(asked).toEqual([]);
  });
});
