// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, it, expect, beforeAll, afterAll } from "vitest";
const PRESET = "_tone_0000_FluidR3_GM_sf2_file";
const CLARINET = "_tone_0710_FluidR3_GM_sf2_file";

const created = [];
const adjusted = [];
const queued = [];
const heardOn = [];

class FakeContext {
  constructor() { this.state = "suspended"; this.currentTime = 0; this.destination = {}; created.push(this); }
  createGain() { return { gain: { value: 1 }, connect() {} }; }
  resume() { this.state = "running"; return Promise.resolve(); }
}

function FakePlayer() {
  this.adjustPreset = (ctx, preset) => adjusted.push(preset);
  this.queueWaveTable = (ctx, dest, preset, when, pitch) => { queued.push(pitch); heardOn.push(preset); };
}

let sampler;
beforeAll(async () => {
  globalThis.AudioContext = FakeContext;
  globalThis.WebAudioFontPlayer = FakePlayer;
  globalThis[PRESET] = { zones: [{}, {}, {}] };
  globalThis[CLARINET] = { zones: [{ keyRangeLow: 0, keyRangeHigh: 60, ahdsr: true }, { keyRangeLow: 61, keyRangeHigh: 90, ahdsr: true }] };
  sampler = (await import("../src/audio-sampler.js")).default;
});

afterAll(() => {
  delete globalThis.AudioContext;
  delete globalThis.WebAudioFontPlayer;
  delete globalThis[PRESET];
  delete globalThis[CLARINET];
});

describe("piano readiness", () => {
  it("starts decoding on the first readiness check but is not ready until every zone has a buffer", () => {
    expect(sampler.isReady()).toBe(false);
    expect(created).toHaveLength(1);
    expect(adjusted).toEqual([globalThis[PRESET]]);

    const zones = globalThis[PRESET].zones;
    zones[0].buffer = {};
    zones[1].buffer = {};
    expect(sampler.isReady()).toBe(false);
    zones[2].buffer = {};
    expect(sampler.isReady()).toBe(true);
    expect(created).toHaveLength(1);
  });

  it("plays on the engine whose samples it decoded", () => {
    sampler.events([{ at: 0, secs: 1, notes: [60, 64, 67], isChord: true }]);
    expect(queued).toEqual([60, 64, 67]);
    expect(created).toHaveLength(1);
    expect(created[0].state).toBe("running");
  });
});

describe("other instruments", () => {
  const twoParts = [{ at: 0, secs: 1, notes: [62], player: "clarinet" }, { at: 0, secs: 1, notes: [48] }];
  const playedOn = () => { heardOn.length = 0; sampler.events(twoParts); return heardOn; };

  it("are played by the piano until they are ready", () => {
    expect(playedOn()).toEqual([globalThis[PRESET], globalThis[PRESET]]);
    globalThis[CLARINET].zones.forEach((zone) => { zone.buffer = {}; });
    expect(playedOn()).toEqual([globalThis[CLARINET], globalThis[PRESET]]);
  });

  it("hold a note for its whole length, and play the highest notes on their top zone", () => {
    const { zones } = globalThis[CLARINET];
    expect(zones.map((zone) => zone.ahdsr)).toEqual([false, false]);
    expect(zones.map((zone) => zone.keyRangeHigh)).toEqual([60, 127]);
  });
});
