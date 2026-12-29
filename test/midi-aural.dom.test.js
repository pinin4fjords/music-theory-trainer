// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from "vitest";

import { bootApp, connectedPiano, fakePiano, openQuestion, buttonByText } from "./app-harness.js";
import leadIn from "../src/ui/quiz/lead-in.js";

const { midiInput } = globalThis.MTT;

const bootWith = (midi) => bootApp({ seed: "midi-aural", midi, sound: true });

const FAKED = ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date", "performance"];

function tapKey(root, midi) {
  const key = root.querySelector(`.kb-key[data-midi="${midi}"]`);
  key.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true, button: 0 }));
  key.dispatchEvent(new MouseEvent("pointerup", { bubbles: true, button: 0 }));
}


describe("piano practice on sing-back tasks", () => {
  afterEach(() => { vi.useRealTimers(); });

  it("pops up the on-screen piano when no MIDI keyboard is connected", async () => {
    const inst = bootWith(midiInput.create({ navigator: {} }));
    const q = openQuestion(inst, "g4-aural-sight-sing", (t) => t.questions(globalThis.MTT.rng.create("s")));
    const box = document.querySelector(".piano-practice");
    expect(box.querySelector(".kb")).toBe(null);

    vi.useFakeTimers({ toFake: FAKED });
    buttonByText(/Practise it on the piano/).click();
    await vi.advanceTimersByTimeAsync(10);
    expect(box.querySelector(".kb")).toBeTruthy();
    for (const t of q.micTask.targets) {
      tapKey(box, t.midi);
      await vi.advanceTimersByTimeAsync(500);
    }
    await vi.advanceTimersByTimeAsync(2500);

    const result = box.querySelector(".piano-practice-result");
    expect(result.querySelectorAll(".seq-note.match")).toHaveLength(q.micTask.targets.length);
    expect(Object.keys(inst.store.srsMap())).toHaveLength(0);
  });

  it("shows what was played but never scores the question", async () => {
    const { midi, press } = await connectedPiano();
    const inst = bootWith(midi);
    const q = openQuestion(inst, "g4-aural-sight-sing", (t) => t.questions(globalThis.MTT.rng.create("s")));
    const box = document.querySelector(".piano-practice");
    expect(box.querySelector(".piano-practice-note")).toBeNull();

    vi.useFakeTimers();
    buttonByText(/Practise it on the piano/).click();
    await vi.advanceTimersByTimeAsync(10);
    q.micTask.targets.forEach((t, i) => press(t.midi, 70, 1000 + i * 500));
    await vi.advanceTimersByTimeAsync(2500);

    const result = box.querySelector(".piano-practice-result");
    expect(result.hidden).toBe(false);
    expect(result.textContent).toMatch(/You played/);
    expect(result.querySelectorAll(".seq-note.match")).toHaveLength(q.micTask.targets.length);
    expect(result.textContent).toMatch(/Practice only/);
    expect(box.querySelector(".seq-btn-row")).toBe(null);
    expect(document.querySelector(".reveal")).toBe(null);
    expect(Object.keys(inst.store.srsMap())).toHaveLength(0);
  });
});

describe("playing test A back on the piano from Grade 4", () => {
  afterEach(() => { vi.useRealTimers(); });

  async function playBack(q, press, notes) {
    vi.useFakeTimers();
    buttonByText(/Hear & play it back/).click();
    await vi.advanceTimersByTimeAsync(leadIn.schedule(q.lead).ms + q.micTask.autoPlayAndRespondMs + 10);
    let t = performance.now() + 100;
    notes.forEach((midi, i) => { press(midi, 70, t); t += q.micTask.durations[i] * 500; });
    await vi.advanceTimersByTimeAsync(t - performance.now() + 2500);
    vi.useRealTimers();
  }

  it("scores a melody played back from memory like a sung one", async () => {
    const { midi, press } = await connectedPiano();
    const inst = bootWith(midi);
    const q = openQuestion(inst, "g4-aural-memory", (t) => t.questions(globalThis.MTT.rng.create("memory")));
    expect(q.micTask.mayPlay).toBe(true);
    const box = document.querySelector(".piano-practice");
    expect(box.textContent).toMatch(/instead of singing/);
    expect(box.textContent).toContain(`It is in ${globalThis.MTT.music.prettyAccidentals(q.micTask.key)}`);

    await playBack(q, press, q.micTask.targets.map((t) => t.midi + 12));
    const result = document.querySelector(".mic-seq-result:not(.piano-practice-result)");
    expect(result.textContent).toMatch(/You played/);
    expect(result.querySelector(".seq-score.ok").textContent).toMatch(`All ${q.micTask.targets.length} notes correct`);
    expect(result.textContent).toMatch(/note lengths in time/);
    buttonByText(/Score it/).click();
    expect(document.querySelector(".reveal").textContent).toMatch(/Correct/);
    expect(Object.keys(inst.store.srsMap())).toContain("aural-pitch.memory.perform.g4");
  });

  it("names a raised 7th as the key spells it, even where the key has flats", async () => {
    const { midi, press } = await connectedPiano();
    const inst = bootWith(midi);
    const inDMinor = (q) => q.micTask.key === "D minor" && q.micTask.targets.some((t) => t.pitchName === "C♯");
    const q = openQuestion(inst, "g4-aural-memory", (t) => {
      const r = globalThis.MTT.rng.create("raised");
      for (let i = 0; i < 5000; i++) {
        const drawn = t.questions(r);
        if (inDMinor(drawn)) return drawn;
      }
      throw new Error("No D minor melody with a raised 7th");
    });
    await playBack(q, press, q.micTask.targets.map((t) => t.midi + 12));
    const played = document.querySelectorAll(".mic-seq-result:not(.piano-practice-result) .seq-row")[1].textContent;
    expect(played).toContain("C♯");
    expect(played).not.toContain("D♭");
  });

  it("waits through a pause part-way, and shows an extra note where it was played", async () => {
    const { midi, press } = await connectedPiano();
    const inst = bootWith(midi);
    const q = openQuestion(inst, "g4-aural-memory", (t) => t.questions(globalThis.MTT.rng.create("memory")));
    vi.useFakeTimers();
    buttonByText(/Hear & play it back/).click();
    await vi.advanceTimersByTimeAsync(leadIn.schedule(q.lead).ms + q.micTask.autoPlayAndRespondMs + 10);
    const { targets } = q.micTask;
    const play = (note) => press(note, 70, performance.now());
    play(targets[0].midi);
    await vi.advanceTimersByTimeAsync(3000);
    play(targets[0].midi + 6);
    for (const t of targets.slice(1, -1)) {
      await vi.advanceTimersByTimeAsync(500);
      play(t.midi);
    }
    await vi.advanceTimersByTimeAsync(3000);
    play(targets.at(-1).midi);
    await vi.advanceTimersByTimeAsync(2100);
    vi.useRealTimers();
    const result = document.querySelector(".mic-seq-result:not(.piano-practice-result)");
    expect(result.textContent).toContain(`All ${targets.length} notes correct, plus 1 extra`);
    expect(result.textContent).toContain("xtra note after note 1");
    const played = result.querySelectorAll(".seq-row")[1].querySelectorAll(".seq-note");
    expect([...played].map((e) => e.classList.contains("miss"))).toEqual([false, true, ...targets.slice(1).map(() => false)]);
  });

  it("marks a wrongly played line as a miss", async () => {
    const { midi, press } = await connectedPiano();
    const inst = bootWith(midi);
    const q = openQuestion(inst, "g7-aural-sing-echo-two-part", (t) => t.questions(globalThis.MTT.rng.create("lower")));
    await playBack(q, press, q.micTask.targets.map((t) => t.midi + 1));
    buttonByText(/Score it/).click();
    expect(document.querySelector(".reveal").textContent).toMatch(/Not quite/);
  });

  it("is offered on the on-screen piano when no MIDI keyboard is connected", () => {
    const inst = bootWith(midiInput.create({ navigator: {} }));
    openQuestion(inst, "g8-aural-sing-echo-three-part", (t) => t.questions(globalThis.MTT.rng.create("lowest")));
    expect(buttonByText(/Hear & play it back/)).toBeTruthy();
    expect(document.querySelector(".mic-sequence-panel").textContent).not.toMatch(/Only singing is scored/);
  });

  it("records a played take under exam conditions", async () => {
    const { midi, press } = await connectedPiano();
    const inst = bootApp({ seed: "play-exam", midi, state: { stateVersion: 4, srs: {}, settings: { grade: 4, gradeChosen: true, sound: true } } });
    inst.router.navigate("aural-test");
    buttonByText(/^Start the tests$/).click();
    expect(document.querySelector("h1").textContent).toBe("Sing or play the melody back");
    vi.useFakeTimers();
    buttonByText(/Hear & play it back/).click();
    await vi.advanceTimersByTimeAsync(20000);
    const t = performance.now();
    [60, 62, 64].forEach((n, i) => press(n, 70, t + i * 500));
    await vi.advanceTimersByTimeAsync(5000);
    vi.useRealTimers();
    expect(document.querySelector(".mic-sequence-panel").textContent).toMatch(/Take recorded/);
    expect(buttonByText(/Hear & play it back/).disabled).toBe(true);
    expect(document.querySelector(".seq-compare")).toBe(null);
  });
});

describe("piano practice on multi-phrase echo without a microphone", () => {
  it("steps through each phrase with its own piano practice", async () => {
    const { midi } = await connectedPiano();
    const inst = bootWith(midi);
    const q = openQuestion(inst, "g1-aural-sing",
      (t) => t.questions.forObjective("aural-pitch.echo.perform.g1", globalThis.MTT.rng.create("echo")));
    expect(q.micTask.type).toBe("multiEcho");
    const panel = document.querySelector(".mic-multi-echo-panel");
    expect(panel.textContent).toMatch(`Phrase 1 of ${q.micTask.phrases.length}`);
    expect(panel.querySelector(".piano-practice")).toBeTruthy();

    buttonByText(/Phrase 2 of/).click();
    expect(panel.textContent).toMatch(`Phrase 2 of ${q.micTask.phrases.length}`);
    expect(panel.querySelector(".piano-practice")).toBeTruthy();
    expect(document.querySelectorAll(".mic-self-report button").length).toBeGreaterThan(0);
  });
});

describe("piano taps on rhythm tasks", () => {
  afterEach(() => { vi.useRealTimers(); });

  it("scores a clap-back tapped on the piano when no microphone is available", async () => {
    const { midi, press } = await connectedPiano();
    const inst = bootWith(midi);
    const q = openQuestion(inst, "g4-aural-time",
      (t) => t.questions.forObjective("aural-rhythm.clap-metre.perform.g4", globalThis.MTT.rng.create("clap")));
    expect(document.querySelector(".mic-clap-panel").textContent).toMatch(/tap it on the piano/);

    vi.useFakeTimers();
    buttonByText(/tap it on the piano/).click();
    await vi.advanceTimersByTimeAsync((q.micTask.autoPlayAndRespondMs || 1500) + 10);
    let t = 5000;
    press(60, 70, t);
    q.micTask.targetIOIs.forEach((gap) => { t += gap; press(60, 70, t); });
    await vi.advanceTimersByTimeAsync(Math.max(...q.micTask.targetIOIs) * 1.5 + 1000);
    vi.useRealTimers();

    buttonByText(/Score it/).click();
    expect(document.querySelector(".reveal").textContent).toMatch(/Correct/);
  });

  it("listens to a keyboard that connects while the rhythm plays, and starts the take again if it goes part-way", async () => {
    const { midi, press } = fakePiano();
    const inst = bootWith(midi);
    const q = openQuestion(inst, "g4-aural-time",
      (t) => t.questions.forObjective("aural-rhythm.clap-metre.perform.g4", globalThis.MTT.rng.create("clap")));
    const status = () => document.querySelector(".mic-clap-panel .mic-status").textContent;

    vi.useFakeTimers();
    buttonByText(/tap it on the piano/).click();
    await vi.advanceTimersByTimeAsync(100);
    expect(document.querySelector(".mic-clap-panel .kb")).toBeTruthy();
    await midi.connect();
    expect(document.querySelector(".mic-clap-panel .kb")).toBeNull();
    await vi.advanceTimersByTimeAsync((q.micTask.autoPlayAndRespondMs || 1500) + 10);
    press(60, 70, 5000);
    expect(status()).toBe("Tapping…");
    midi.disconnect();
    expect(status()).toMatch(/connected or disconnected during your take/);
    expect(buttonByText(/tap it on the piano/).disabled).toBe(false);
  });

  it("scores a clap-back tapped on the on-screen piano", async () => {
    const inst = bootWith(midiInput.create({ navigator: {} }));
    const q = openQuestion(inst, "g4-aural-time",
      (t) => t.questions.forObjective("aural-rhythm.clap-metre.perform.g4", globalThis.MTT.rng.create("clap")));
    const panel = document.querySelector(".mic-clap-panel");

    vi.useFakeTimers({ toFake: FAKED });
    buttonByText(/tap it on the piano/).click();
    await vi.advanceTimersByTimeAsync((q.micTask.autoPlayAndRespondMs || 1500) + 10);
    tapKey(panel, 60);
    for (const gap of q.micTask.targetIOIs) {
      await vi.advanceTimersByTimeAsync(gap);
      tapKey(panel, 60);
    }
    await vi.advanceTimersByTimeAsync(Math.max(...q.micTask.targetIOIs) * 1.5 + 1000);
    vi.useRealTimers();

    buttonByText(/Score it/).click();
    expect(document.querySelector(".reveal").textContent).toMatch(/Correct/);
  });

  it("reads a harder piano tap as the strong beat of the pulse", async () => {
    const { midi, press } = await connectedPiano();
    const inst = bootWith(midi);
    const q = openQuestion(inst, "g1-aural-time",
      (t) => t.questions.forObjective("aural-rhythm.pulse.perform.g1", globalThis.MTT.rng.create("pulse")));
    const { beatMs, totalBeats, beatsPerBar } = q.micTask;

    vi.useFakeTimers();
    document.querySelector(".mic-pulse-panel .mic-start-btn").click();
    await vi.advanceTimersByTimeAsync(0);
    expect(document.querySelector(".mic-pulse-panel .mic-status").textContent).toMatch(/harder on the first beat/);
    const t0 = performance.now();
    for (let i = 0; i < totalBeats; i++) press(60, i % beatsPerBar === 0 ? 100 : 50, t0 + i * beatMs);
    await vi.advanceTimersByTimeAsync(beatMs * totalBeats + 700);

    const strongRow = [...document.querySelectorAll(".mic-pulse-panel .seq-row")].find((r) => /Strong beat/.test(r.textContent));
    expect(strongRow.textContent).toMatch(/100%/);
  });
});

describe("pulse tap buttons", () => {
  afterEach(() => { vi.useRealTimers(); });

  it("times a tap from the touch, not the lift", async () => {
    const inst = bootWith(midiInput.create({ navigator: {} }));
    const q = openQuestion(inst, "g1-aural-time",
      (t) => t.questions.forObjective("aural-rhythm.pulse.perform.g1", globalThis.MTT.rng.create("pulse")));
    const { beatMs, totalBeats } = q.micTask;

    vi.useFakeTimers({ toFake: FAKED });
    document.querySelector(".mic-pulse-panel .mic-start-btn").click();
    await vi.advanceTimersByTimeAsync(0);
    const tap = buttonByText(/Tap \(Space\)/);
    for (let i = 0; i < totalBeats; i++) {
      tap.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true, button: 0 }));
      await vi.advanceTimersByTimeAsync(i % 2 ? 250 : 50);
      tap.dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 1 }));
      await vi.advanceTimersByTimeAsync(beatMs - (i % 2 ? 250 : 50));
    }
    await vi.advanceTimersByTimeAsync(700);

    const steady = [...document.querySelectorAll(".mic-pulse-panel .seq-row")].find((r) => /Steadiness/.test(r.textContent));
    expect(steady.textContent).toMatch(/100%/);
  });
  it("times a tap from the input event when the handler runs late", async () => {
    const inst = bootWith(midiInput.create({ navigator: {} }));
    const q = openQuestion(inst, "g1-aural-time",
      (t) => t.questions.forObjective("aural-rhythm.pulse.perform.g1", globalThis.MTT.rng.create("pulse")));
    const { beatMs, totalBeats } = q.micTask;

    vi.useFakeTimers({ toFake: FAKED });
    document.querySelector(".mic-pulse-panel .mic-start-btn").click();
    await vi.advanceTimersByTimeAsync(0);
    const tap = buttonByText(/Tap \(Space\)/);
    for (let i = 0; i < totalBeats; i++) {
      const pressedAt = performance.now();
      const lag = i % 2 ? 120 : 0;
      await vi.advanceTimersByTimeAsync(lag);
      const down = new MouseEvent("pointerdown", { bubbles: true, button: 0 });
      Object.defineProperty(down, "timeStamp", { value: pressedAt });
      tap.dispatchEvent(down);
      await vi.advanceTimersByTimeAsync(beatMs - lag);
    }
    await vi.advanceTimersByTimeAsync(700);

    const steady = [...document.querySelectorAll(".mic-pulse-panel .seq-row")].find((r) => /Steadiness/.test(r.textContent));
    expect(steady.textContent).toMatch(/100%/);
  });
});

describe("accent detection from touch", () => {
  afterEach(() => { vi.useRealTimers(); });

  it("does not invent strong beats from an even touch", async () => {
    const { midi, press } = await connectedPiano();
    const inst = bootWith(midi);
    const q = openQuestion(inst, "g1-aural-time",
      (t) => t.questions.forObjective("aural-rhythm.pulse.perform.g1", globalThis.MTT.rng.create("pulse")));
    const { beatMs, totalBeats } = q.micTask;

    vi.useFakeTimers();
    document.querySelector(".mic-pulse-panel .mic-start-btn").click();
    await vi.advanceTimersByTimeAsync(0);
    const t0 = performance.now();
    for (let i = 0; i < totalBeats; i++) press(60, 64 + (i % 3), t0 + i * beatMs);
    await vi.advanceTimersByTimeAsync(beatMs * totalBeats + 700);
    vi.useRealTimers();

    const strongRow = [...document.querySelectorAll(".mic-pulse-panel .seq-row")].find((r) => /Strong beat/.test(r.textContent));
    expect(strongRow.textContent).toMatch(/(^|[^0-9])0%/);
  });
});
