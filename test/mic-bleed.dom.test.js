// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

import { bootApp, connectedPiano, openQuestion as openWith, buttonByText } from "./app-harness.js";
import { standIn } from "./stand-in.js";
import leadIn from "../src/ui/quiz/lead-in.js";

const { audio } = globalThis.MTT;

function openQuestion(inst, topicId, objectiveId) {
  const rng = globalThis.MTT.rng.create("bleed");
  return openWith(inst, topicId, (t) => (objectiveId ? t.questions.forObjective(objectiveId, rng) : t.questions(rng)));
}

const replayButtons = () => [...document.querySelectorAll(".audio-btn")];

const piano = { cancelled: 0, preload() {}, isReady: () => true, note() {}, sequence() {}, sequenceRhythm() {}, events() {}, cancel() { this.cancelled++; } };

let mic;
let restorePiano;
const ai = globalThis.MTT.audioInput;
const real = { isAvailable: ai.isAvailable, pitch: ai.startPitchDetection, onset: ai.startOnsetDetection };

beforeEach(() => {
  globalThis.AudioContext = class {};
  restorePiano = standIn(globalThis.MTT.audioPiano, piano);
  piano.cancelled = 0;
  mic = { onPitch: null, onFrame: null, stopped: 0 };
  ai.isAvailable = () => true;
  const m = mic;
  ai.startPitchDetection = async (cb) => { m.onPitch = cb; return () => { m.stopped++; }; };
  ai.startOnsetDetection = async (cb) => { m.onFrame = cb; return () => { m.stopped++; }; };
});

afterEach(() => {
  vi.useRealTimers();
  ai.isAvailable = real.isAvailable;
  ai.startPitchDetection = real.pitch;
  ai.startOnsetDetection = real.onset;
  audio.cancel();
  restorePiano();
  delete globalThis.AudioContext;
});

const boot = (midi) => bootApp({ seed: "mic-bleed", midi, sound: true });

async function startSinging() {
  document.querySelector(".mic-sequence-panel .mic-start-btn").click();
  await vi.waitFor(() => expect(document.querySelector(".mic-sequence-panel > .mic-status").textContent).toMatch(/Sing the whole phrase/));
}

const takeResult = () => document.querySelector(".mic-sequence-panel > .mic-seq-result");

describe("sight-singing takes only score the singer", () => {
  it("silences the question audio and locks every playback control while the mic listens", async () => {
    const inst = await boot();
    openQuestion(inst, "g4-aural-sight-sing");
    expect(replayButtons().length).toBeGreaterThan(0);
    await startSinging();

    expect(piano.cancelled).toBeGreaterThan(0);
    expect(replayButtons().every((b) => b.disabled)).toBe(true);
    expect(buttonByText(/Practise it on the piano/).disabled).toBe(true);
  });

  it("voids a take during which the app played a sound", async () => {
    const inst = await boot();
    openQuestion(inst, "g4-aural-sight-sing");
    await startSinging();
    mic.onPitch({ midi: 64, cents: 0, clarity: 0.95 });
    audio.note(60);

    expect(takeResult().textContent).toMatch(/app played sound/);
    expect(buttonByText(/Score it/)).toBeUndefined();
    expect(buttonByText(/Try again/)).toBeTruthy();
    expect(mic.stopped).toBe(1);
    expect(replayButtons().every((b) => !b.disabled)).toBe(true);
  });

  it("voids a take during which the MIDI piano played a note", async () => {
    const { midi, press } = await connectedPiano();
    const inst = await boot(midi);
    openQuestion(inst, "g4-aural-sight-sing");
    await startSinging();
    press(64);

    expect(takeResult().textContent).toMatch(/piano sounded/);
    expect(buttonByText(/Score it/)).toBeUndefined();
    expect(Object.keys(inst.store.srsMap())).toHaveLength(0);
  });

  it("scores a clean take and unlocks playback afterwards", async () => {
    const inst = await boot();
    const q = openQuestion(inst, "g4-aural-sight-sing");
    vi.useFakeTimers();
    await startSinging();
    q.micTask.targets.forEach((t) => { for (let i = 0; i < 4; i++) mic.onPitch({ midi: t.midi, cents: 0, clarity: 0.95 }); });
    for (let i = 0; i < 16; i++) mic.onPitch({ midi: null, cents: 0, clarity: 0 });

    expect(buttonByText(/Score it/)).toBeTruthy();
    expect(replayButtons().every((b) => !b.disabled)).toBe(true);
    expect(buttonByText(/Practise it on the piano/).disabled).toBe(false);
  });

  const singNote = (t) => { for (let i = 0; i < 6; i++) mic.onPitch({ midi: t.midi, cents: 0, clarity: 0.95 }); };
  const rest = (n) => { for (let i = 0; i < n; i++) mic.onPitch({ midi: null, cents: 0, clarity: 0 }); };

  it.each(["g4-aural-sight-sing", "g5-aural-sight-sing", "g6-aural-sight-sing"])("waits through a pause part-way (%s)", async (topicId) => {
    const inst = await boot();
    const { targets } = openQuestion(inst, topicId).micTask;
    vi.useFakeTimers();
    await startSinging();
    targets.slice(0, 3).forEach((t) => { singNote(t); rest(1); });
    rest(40);
    expect(document.querySelector(".mic-sequence-panel > .mic-status").textContent).toMatch(/Sing on if there is more/);
    targets.slice(3).forEach((t) => { singNote(t); rest(1); });
    rest(16);
    expect(takeResult().textContent).toContain(`All ${targets.length} notes correct`);
  });

  it("does not cut off a slow take once it has begun", async () => {
    const inst = await boot();
    const { targets } = openQuestion(inst, "g4-aural-sight-sing").micTask;
    vi.useFakeTimers();
    await startSinging();
    for (const t of targets) {
      singNote(t);
      rest(50);
      await vi.advanceTimersByTimeAsync(5000);
    }
    expect(takeResult().textContent).toContain(`All ${targets.length} notes correct`);
  });

  it("ends an unfinished take after a longer silence, or at once on request", async () => {
    const inst = await boot();
    const { targets } = openQuestion(inst, "g4-aural-sight-sing").micTask;
    vi.useFakeTimers();
    await startSinging();
    const done = document.querySelector(".mic-sequence-panel > .take-done");
    expect(done.hidden).toBe(false);
    singNote(targets[0]);
    rest(63);
    expect(takeResult().hidden).toBe(false);
    expect(done.hidden).toBe(true);

    buttonByText(/Try again/).click();
    await startSinging();
    singNote(targets[0]);
    done.click();
    expect(takeResult().hidden).toBe(false);
    expect(document.activeElement).toBe(takeResult());
    expect(mic.stopped).toBe(2);
  });
});

describe("clap-back takes", () => {
  async function startClapping(q) {
    vi.useFakeTimers();
    document.querySelector(".mic-clap-panel .mic-start-btn").click();
    await vi.advanceTimersByTimeAsync(q.micTask.autoPlayAndRespondMs + 10);
    expect(mic.onFrame).toBeTruthy();
  }

  it("voids a take during which the app played a sound", async () => {
    const inst = await boot();
    const q = openQuestion(inst, "g4-aural-time", "aural-rhythm.clap-metre.perform.g4");
    await startClapping(q);
    expect(replayButtons().every((b) => b.disabled)).toBe(true);
    audio.note(60);

    expect(document.querySelector(".mic-clap-panel .seq-score").textContent).toMatch(/app played sound/);
    expect(buttonByText(/Score it/)).toBeUndefined();
    expect(replayButtons().every((b) => !b.disabled)).toBe(true);
  });

  it("keeps a take that a piano tap sounded in, since tapping is the rhythm", async () => {
    const { midi, press } = await connectedPiano();
    const inst = await boot(midi);
    const q = openQuestion(inst, "g4-aural-time", "aural-rhythm.clap-metre.perform.g4");
    await startClapping(q);
    press(60);

    expect(document.querySelector(".mic-clap-panel .seq-score")).toBe(null);
    expect(mic.stopped).toBe(0);
  });
});

describe("music stopped before a take has heard it", () => {
  const CUT = /music was stopped before the end/;

  it.each([
    ["g4-aural-memory", undefined, ".mic-sequence-panel", /Hear & (play it back|practise it on the piano)/],
    ["g4-aural-time", "aural-rhythm.clap-metre.perform.g4", ".mic-clap-panel", /tap it on the piano/],
  ])("calls the take off, by voice, clap or piano (%s)", async (topicId, objectiveId, panel, pianoLabel) => {
    const inst = await boot();
    openQuestion(inst, topicId, objectiveId);
    vi.useFakeTimers();
    const start = document.querySelector(`${panel} .mic-start-btn`);
    start.click();
    await vi.advanceTimersByTimeAsync(100);
    expect(start.disabled).toBe(true);
    audio.cancel();
    expect(start.disabled).toBe(false);
    expect(document.querySelector(panel).textContent).toMatch(CUT);
    await vi.advanceTimersByTimeAsync(60000);
    expect(mic.onPitch || mic.onFrame).toBe(null);

    const piano = buttonByText(pianoLabel);
    piano.click();
    await vi.advanceTimersByTimeAsync(100);
    expect(replayButtons().every((b) => b.disabled)).toBe(true);
    audio.cancel();
    expect(piano.disabled).toBe(false);
    expect(replayButtons().every((b) => !b.disabled)).toBe(true);
    await vi.advanceTimersByTimeAsync(60000);
    expect(document.querySelector(`${panel} .take-done:not([hidden])`)).toBe(null);
  });
});

describe("echo singing when the microphone fails", () => {
  const panel = () => document.querySelector(".mic-multi-echo-panel");
  const hearPhrase = async () => {
    panel().querySelector(".mic-start-btn").click();
    await vi.advanceTimersByTimeAsync(20000);
  };
  const refuse = async () => { throw new DOMException("No", "NotAllowedError"); };
  const nextButtons = () => [...panel().querySelectorAll("button")].filter((b) => /^Phrase \d of/.test(b.textContent));
  const open = async () => openQuestion(await boot(), "g1-aural-sing", "aural-pitch.echo.perform.g1");

  it("leads on through every phrase, and takes the learner's own report", async () => {
    ai.startPitchDetection = refuse;
    const { phrases } = (await open()).micTask;
    vi.useFakeTimers();
    await hearPhrase();
    expect(panel().textContent).toMatch(/Microphone blocked/);
    for (let i = 1; i < phrases.length; i++) {
      expect(nextButtons()).toHaveLength(1);
      nextButtons()[0].click();
      expect(panel().textContent).toContain(`Phrase ${i + 1} of ${phrases.length}`);
      expect(buttonByText(/Hear & practise/).disabled).toBe(false);
    }
    expect(nextButtons()).toHaveLength(0);
    buttonByText(/I sang all three phrases/).click();
    expect(document.querySelector(".reveal").textContent).toMatch(/Correct/);
  });

  it("still lets the learner try the microphone again", async () => {
    const working = ai.startPitchDetection;
    ai.startPitchDetection = refuse;
    const { lead, micTask: { phrases } } = await open();
    vi.useFakeTimers();
    await hearPhrase();
    await hearPhrase();
    expect(nextButtons()).toHaveLength(1);
    ai.startPitchDetection = working;
    panel().querySelector(".mic-start-btn").click();
    await vi.advanceTimersByTimeAsync(leadIn.schedule(lead).ms + phrases[0].autoPlayAndRespondMs + 100);
    expect(nextButtons()).toHaveLength(0);
    expect(panel().querySelector(".mic-sequence-panel > .mic-status").textContent).toMatch(/Sing the phrase/);
  });
});
