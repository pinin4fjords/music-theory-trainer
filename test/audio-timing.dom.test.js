// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
// @vitest-environment jsdom
/**
 * Exactly what each play call schedules, on the sampled piano and on the synth:
 * when each note starts, how long it sounds, its pitch and its loudness.
 */
import { describe, it, expect, beforeAll, beforeEach, afterEach, afterAll, vi } from "vitest";
import { bootApp, button } from "./app-harness.js";

const PRESET = "_piano_salamander";
const NOW = 10;
const LEAD = 0.04;

const { audio, audioSampler, music } = globalThis.MTT;
const midiOf = (hz) => 69 + 12 * Math.log2(hz / 440);

let scheduled;
let clicks;

class FakeContext {
  constructor() { this.state = "running"; this.currentTime = NOW; this.destination = {}; }
  createGain() {
    const points = [];
    const add = (value, at) => {
      if (![value, at].every(Number.isFinite)) throw new TypeError("non-finite");
      points.push({ value, at });
    };
    return { points, gain: { value: 1, setValueAtTime: add, linearRampToValueAtTime: add }, connect: (to) => to };
  }
  createDynamicsCompressor() {
    const param = () => ({ value: 0 });
    return { threshold: param(), knee: param(), ratio: param(), attack: param(), release: param(), connect() {} };
  }
  createOscillator() {
    const osc = {
      frequency: { value: 0 }, connect: (env) => { osc.env = env; return env; }, disconnect() {},
      start(when) {
        const { points } = osc.env;
        scheduled.push({ at: when, secs: points.at(-1).at - when, midi: midiOf(osc.frequency.value), level: Math.max(...points.map((p) => p.value)) });
      },
      stop() {},
    };
    return osc;
  }
  createBuffer(channels, length) { return { getChannelData: () => new Float32Array(length) }; }
  createBiquadFilter() { return { frequency: { value: 0 }, Q: { value: 0 }, connect() {} }; }
  createBufferSource() {
    const source = { connect() {}, disconnect() {}, start: (at) => { clicks.push({ at, source }); }, stop: vi.fn() };
    return source;
  }
}

function FakePlayer() {
  this.adjustPreset = () => {};
  this.cancelQueue = () => {};
  this.queueWaveTable = (ctx, out, preset, when, midi, secs, level) => scheduled.push({ at: when, secs, midi, level });
}

beforeAll(() => {
  globalThis.AudioContext = FakeContext;
  globalThis.OfflineAudioContext = class {};
  globalThis.WebAudioFontPlayer = FakePlayer;
  globalThis[PRESET] = { level: 1, layers: [{ zones: [{ buffer: {} }] }] };
});
afterAll(() => {
  delete globalThis.AudioContext;
  delete globalThis.OfflineAudioContext;
  delete globalThis.WebAudioFontPlayer;
  delete globalThis[PRESET];
});

beforeEach(() => {
  vi.useFakeTimers();
  scheduled = [];
  clicks = [];
  audio.setEnabled(true);
});
afterEach(() => {
  audio.cancel();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

const useEngine = {
  piano: () => {},
  synth: () => {
    vi.spyOn(audioSampler, "isReady").mockReturnValue(false);
    vi.spyOn(audioSampler, "hasFailed").mockReturnValue(true);
    audio.note(60);
    vi.advanceTimersByTime(1000);
    audio.cancel();
    scheduled = [];
  },
};

const SYNTH = 0, PIANO = 1;
const FULL = [0.25, 1];
const CHORD = [0.18, 0.7];
const accent = (v) => [0.32 * v, v];
const EVENTS = [
  { at: 0, beats: 2, notes: [48, 55] },
  { at: 0.5, beats: 1, notes: [64] },
  { at: 1, beats: 1, notes: [], vel: 0.5 },
  { at: 2, beats: 1.5, notes: [65], vel: 0.5, sound: 0.4 },
  { at: 2, beats: 1, notes: [50, 53], vel: 0.25 },
  { at: 3, beats: 1, notes: [67], vel: 0, sound: 1 },
];

/*
 * name: [play, notes as [start after the lead, seconds sounding, pitch, [synth, piano] level],
 *        seconds isPlaying() lasts after the lead]
 */
const CALLS = {
  "sequence, by default": [() => audio.sequence([60, 64, 67]),
    [[0, 0.46, 60, FULL], [0.42, 0.46, 64, FULL], [0.84, 0.46, 67, FULL]], 1.3],
  "sequence, with timing": [() => audio.sequence([60, 62, 64], 0.5, 0.3),
    [[0, 0.3, 60, FULL], [0.5, 0.3, 62, FULL], [1, 0.3, 64, FULL]], 1.3],
  "sequence of one note": [() => audio.sequence([72], 0.5, 0.9), [[0, 0.9, 72, FULL]], 0.9],
  "sequence of named and spelled notes": [() => audio.sequence(["C4", music.parseSpelled("F#", 4)], 1, 1),
    [[0, 1, 60, FULL], [1, 1, 66, FULL]], 2],
  "sequence of nothing": [() => audio.sequence([], 0.2, 0.5), [], 0.3],
  "sequencePair, by default": [() => audio.sequencePair([60, 62], [64]),
    [[0, 0.46, 60, FULL], [0.42, 0.46, 62, FULL], [1.26, 0.46, 64, FULL]], 1.72],
  "sequencePair, with timing": [() => audio.sequencePair([60], [62, 64], 0.5, 0.25),
    [[0, 0.25, 60, FULL], [1, 0.25, 62, FULL], [1.5, 0.25, 64, FULL]], 1.75],
  "sequencePair with an empty second line": [() => audio.sequencePair([60, 62], [], 0.5, 0.25),
    [[0, 0.25, 60, FULL], [0.5, 0.25, 62, FULL]], 1.25],
  "sequenceRhythm, by default": [() => audio.sequenceRhythm([60, 62, 64], [1, 0.5, 2]),
    [[0, 0.44, 60, FULL], [0.5, 0.22, 62, FULL], [0.75, 0.88, 64, FULL]], 1.75],
  "sequenceRhythm with rests, the last one trailing": [() => audio.sequenceRhythm([60, null, 64, null], [1, 0.5, 1, 2], 0.6),
    [[0, 0.528, 60, FULL], [0.9, 0.528, 64, FULL]], 2.7],
  "sequenceRhythm with accents, rests keeping their place": [() => audio.sequenceRhythm([60, null, 64], [1, 1, 1], 1, [1, 0.4, 0.66]),
    [[0, 0.88, 60, accent(1)], [2, 0.88, 64, accent(0.66)]], 3],
  "sequenceRhythm with missing durations": [() => audio.sequenceRhythm([60, 62, 64], [2], 0.5),
    [[0, 0.88, 60, FULL], [1, 0.44, 62, FULL], [1.5, 0.44, 64, FULL]], 2],
  "sequenceRhythm with a duration of 0, which counts as one beat": [() => audio.sequenceRhythm([60, 62], [0, 1], 0.5),
    [[0, 0.44, 60, FULL], [0.5, 0.44, 62, FULL]], 1],
  "sequenceRhythm of nothing": [() => audio.sequenceRhythm([], [], 0.5), [], 0],
  "chord, by default": [() => audio.chord([60, 64, 67]),
    [[0, 1.1, 60, CHORD], [0, 1.1, 64, CHORD], [0, 1.1, 67, CHORD]], 1.1],
  "chord of one note, as loud as any chord": [() => audio.chord([60], 1.8), [[0, 1.8, 60, CHORD]], 1.8],
  "chord of nothing": [() => audio.chord([]), [], 1.1],
  "events, by default": [() => audio.events(EVENTS), [
    [0, 0.88, 48, CHORD], [0, 0.88, 55, CHORD], [0.25, 0.44, 64, FULL], [1, 0.3, 65, accent(0.5)],
    [1, 0.44, 50, accent(0.25)], [1, 0.44, 53, accent(0.25)], [1.5, 0.5, 67, accent(0)]], 2],
  "events, with a beat": [() => audio.events([{ at: 1, beats: 2, notes: [60] }], 0.8), [[0.8, 1.408, 60, FULL]], 2.4],
  "events, one with no sounding length": [() => audio.events([{ at: 0, beats: 1, notes: [60], sound: 0 }]), [[0, 0, 60, FULL]], 0.5],
  "events of nothing": [() => audio.events([]), [], 0],
};

function expectNotes(expected, engine, lead = LEAD) {
  expect(scheduled).toHaveLength(expected.length);
  expected.forEach(([at, secs, midi, level], i) => {
    const heard = scheduled[i];
    expect(heard.at, `start of note ${i}`).toBeCloseTo(NOW + lead + at, 9);
    expect(heard.secs, `length of note ${i}`).toBeCloseTo(secs, 9);
    expect(heard.midi, `pitch of note ${i}`).toBeCloseTo(midi, 9);
    expect(heard.level, `level of note ${i}`).toBeCloseTo(level[engine], 9);
  });
}

function secondsPlaying() {
  const from = Date.now();
  while (audio.isPlaying()) vi.advanceTimersToNextTimer();
  return (Date.now() - from) / 1000;
}

const synthOnly = {
  "freqSequence, by default": [() => audio.freqSequence([440, 880]), [[0, 0.5, 69, [0.25]], [0.5, 0.5, 81, [0.25]]], 1],
  "freqChord, by default": [() => audio.freqChord([440, 880]), [[0, 1.4, 69, [0.16]], [0, 1.4, 81, [0.16]]], 1.4],
};

describe.each([["piano", PIANO], ["synth", SYNTH]])("what the %s is given", (name, engine) => {
  beforeEach(() => useEngine[name]());

  it.each(Object.keys(CALLS))("%s", (call) => {
    const [play, notes, lasts] = CALLS[call];
    play();
    expectNotes(notes, engine);
    expect(secondsPlaying()).toBeCloseTo(LEAD + lasts, 2);
  });

  it.each(Object.keys(synthOnly))("%s, on the synth whichever engine is in use", (call) => {
    const [play, notes, lasts] = synthOnly[call];
    play();
    expectNotes(notes, SYNTH);
    expect(secondsPlaying()).toBeCloseTo(LEAD + lasts, 2);
  });

  it("a click sounds in time, with no note, and stops when playing is cancelled", () => {
    audio.events([{ at: 0, beats: 1, notes: [60] }, { at: 1, beats: 0.1, notes: [], click: true, vel: 1 }, { at: 2, beats: 0.1, notes: [], click: true, vel: 0.5 }]);
    expect(scheduled).toHaveLength(1);
    expect(clicks.map((c) => c.at)).toEqual([NOW + LEAD + 0.5, NOW + LEAD + 1].map((at) => expect.closeTo(at, 9)));
    audio.cancel();
    clicks.forEach(({ source }) => expect(source.stop).toHaveBeenCalled());
  });

  // The synth starts a single note at once; the piano gives it the usual lead.
  const lead = engine === PIANO ? LEAD : 0;

  it("note and key", () => {
    audio.note(60);
    audio.note(62, 1.5);
    audio.key(64);
    expectNotes([[0, 0.6, 60, FULL], [0, 1.5, 62, FULL], [0, 0.6, 64, FULL]], engine, lead);
  });

  // What "Replay slower" does to each call that is given its timing.
  const SLOWER = {
    sequence: [() => audio.sequence([60, 62], 0.4, 0.2), [[0, 0.3, 60, FULL], [0.6, 0.3, 62, FULL]]],
    sequencePair: [() => audio.sequencePair([60], [62], 0.4, 0.2), [[0, 0.3, 60, FULL], [1.2, 0.3, 62, FULL]]],
    sequenceRhythm: [() => audio.sequenceRhythm([60, null, 62], [1, 1, 0.5], 0.4), [[0, 0.528, 60, FULL], [1.2, 0.264, 62, FULL]]],
    chord: [() => audio.chord([60, 64], 1), [[0, 1.5, 60, CHORD], [0, 1.5, 64, CHORD]]],
    events: [() => audio.events([{ at: 1, beats: 1, notes: [60] }], 0.4), [[0.6, 0.528, 60, FULL]]],
    "note, in a later phase": [() => audio.after(() => audio.note(60, 1), 400), [[0, 1.5, 60, FULL]], lead],
  };

  it.each(Object.keys(SLOWER))("a slower replay of %s stretches its timing once", (call) => {
    const [play, notes, startLead = LEAD] = SLOWER[call];
    const app = bootApp({ sound: true });
    const topic = app.ctx.content.grades[0].topics[0];
    app.router.navigate("quiz", { single: { ...topic,
      questions: () => ({ prompt: "Listen", choices: ["A", "B"], answer: "A", slowReplay: true, audio: play,
        meta: { objectiveId: "test.slower", taskKind: "recognise", strand: "notation", difficulty: 1 } }) } });
    audio.cancel();
    scheduled = [];
    button(/Replay slower/).click();
    if (call.startsWith("note")) {
      vi.advanceTimersByTime(599);
      expect(scheduled).toEqual([]);
      vi.advanceTimersByTime(1);
    }
    expectNotes(notes, engine, startLead);
  });
});
