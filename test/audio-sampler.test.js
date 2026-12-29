// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, it, expect, beforeAll, beforeEach, afterAll } from "vitest";
const PRESET = "_piano_salamander";
const CLARINET = "_tone_0710_FluidR3_GM_sf2_file";

const created = [];
const adjusted = [];
const queued = [];
const heardOn = [];
const levels = [];

class FakeContext {
  constructor() { this.state = "suspended"; this.currentTime = 0; this.destination = {}; created.push(this); }
  createGain() { return { gain: { value: 1 }, connect() {} }; }
  createDynamicsCompressor() {
    const param = () => ({ value: 0 });
    return { threshold: param(), knee: param(), ratio: param(), attack: param(), release: param(), connect() {} };
  }
  resume() { this.state = "running"; return Promise.resolve(); }
}

class FakeDecoder {
  constructor(channels, length, rate) { this.rate = rate; }
}

function FakePlayer() {
  this.adjustPreset = (ctx, preset) => adjusted.push({ rate: ctx.rate, preset });
  this.queueWaveTable = (ctx, dest, preset, when, pitch, secs, level) => { queued.push(pitch); heardOn.push(preset); levels.push(level); };
}

let sampler;
beforeAll(async () => {
  globalThis.AudioContext = FakeContext;
  globalThis.WebAudioFontPlayer = FakePlayer;
  globalThis.OfflineAudioContext = FakeDecoder;
  globalThis[PRESET] = { level: 2, layers: [1, 2, 3].map(() => ({ zones: [{ file: "mp3" }] })) };
  globalThis[CLARINET] = { zones: [{ keyRangeLow: 0, keyRangeHigh: 60, ahdsr: true }, { keyRangeLow: 61, keyRangeHigh: 90, ahdsr: true }] };
  sampler = (await import("../src/audio-sampler.js")).default;
});

beforeEach(() => { [queued, heardOn, levels].forEach((list) => { list.length = 0; }); });

afterAll(() => {
  delete globalThis.AudioContext;
  delete globalThis.OfflineAudioContext;
  delete globalThis.WebAudioFontPlayer;
  delete globalThis[PRESET];
  delete globalThis[CLARINET];
});

describe("piano readiness", () => {
  it("starts decoding on the first readiness check but is not ready until every recording is decoded", () => {
    expect(sampler.isReady()).toBe(false);
    expect(sampler.isReady()).toBe(false);
    expect(created).toHaveLength(1);
    const { layers } = globalThis[PRESET];
    expect(adjusted).toEqual(layers.map((preset) => ({ rate: 32000, preset })));
    const zones = layers.flatMap((layer) => layer.zones);
    expect(zones.some((zone) => "file" in zone)).toBe(false);

    zones[0].buffer = {};
    zones[1].buffer = {};
    expect(sampler.isReady()).toBe(false);
    zones[2].buffer = {};
    expect(sampler.isReady()).toBe(true);
    expect(created).toHaveLength(1);
  });

  it("plays a note on recordings struck as hard as its loudness asks", () => {
    const [soft, firm, hard] = globalThis[PRESET].layers;
    sampler.events([0.1, 0.35, 0.64, 0.65, 1].map((vel) => ({ at: 0, secs: 1, notes: [60], vel })));
    expect(heardOn).toEqual([soft, firm, firm, hard, hard]);
    expect(levels).toEqual([0.2, 0.7, 1.28, 1.3, 2]);
  });

  it("plays a note with no loudness of its own on the firm recordings", () => {
    sampler.note(60, 1);
    sampler.events([{ at: 0, secs: 1, notes: [60] }, { at: 0, secs: 1, notes: [60], isChord: true }]);
    expect(new Set(heardOn)).toEqual(new Set([globalThis[PRESET].layers[1]]));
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
  const firmPiano = () => globalThis[PRESET].layers[1];
  const playedOn = () => { heardOn.length = 0; sampler.events(twoParts); return heardOn; };

  it("are played by the piano until they are ready", () => {
    expect(playedOn()).toEqual([firmPiano(), firmPiano()]);
    globalThis[CLARINET].zones.forEach((zone) => { zone.buffer = {}; });
    expect(playedOn()).toEqual([globalThis[CLARINET], firmPiano()]);
  });

  it("hold a note for its whole length, and play the highest notes on their top zone", () => {
    const { zones } = globalThis[CLARINET];
    expect(zones.map((zone) => zone.ahdsr)).toEqual([false, false]);
    expect(zones.map((zone) => zone.keyRangeHigh)).toEqual([60, 127]);
  });
});
