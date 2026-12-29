// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { bootApp, buttonByText, main } from "./app-harness.js";
import { readyPiano } from "./stand-in.js";

const { audio, audioInput, content, rng } = globalThis.MTT;
const status = () => main().querySelector(".sing-status").textContent;
const spoken = vi.spyOn(globalThis.MTT.ui.components, "announce");

let mic, played, restorePiano;
beforeEach(() => {
  vi.useFakeTimers();
  restorePiano = readyPiano();
  spoken.mockClear();
  played = vi.spyOn(audio, "sequence");
  mic = { open: 0, onPitch: null, fail: null };
  vi.spyOn(audioInput, "isAvailable").mockReturnValue(true);
  vi.spyOn(audioInput, "startPitchDetection").mockImplementation(async (cb) => {
    if (mic.fail) throw mic.fail;
    mic.open++;
    mic.onPitch = cb;
    return () => { mic.open--; };
  });
});
afterEach(() => {
  restorePiano();
  vi.useRealTimers();
  [played, audioInput.isAvailable, audioInput.startPitchDetection].forEach((spy) => spy.mockRestore());
});

function openActivity(exercise = 0, options = { sound: true }) {
  const inst = bootApp(options);
  inst.router.navigate("play", "sing-in-tune");
  choose("sing-voice", "middle");
  choose("sing-exercise", String(exercise));
  return inst;
}
function choose(id, value) {
  const select = /** @type {HTMLSelectElement} */ (document.getElementById(id));
  select.value = value;
  select.dispatchEvent(new window.Event("change"));
}
async function begin() {
  buttonByText(/then sing|Carry on/).click();
  await vi.advanceTimersByTimeAsync(0);
  expect(mic.open).toBe(0);
  await vi.advanceTimersByTimeAsync(10000);
  expect(mic.open).toBe(1);
}
const sing = (midi, frames) => { for (let i = 0; i < frames; i++) mic.onPitch({ midi, cents: 0, exact: midi, clarity: 0.95 }); };

describe("Sing in tune", () => {
  it("plays the line with the microphone closed, then follows the voice to the end", async () => {
    const inst = openActivity(1);
    const before = JSON.stringify(inst.store.get());
    await begin();
    expect(played.mock.calls[0][0]).toEqual([55, 57, 55]);
    expect(status()).toBe("Note 1 of 3: sing G, in any octave.");
    sing(53, 4);
    expect(status()).toBe("Go up about a tone.");
    sing(55, 12);
    expect(main().querySelectorAll(".sing-note.done")).toHaveLength(1);
    sing(57, 12);
    sing(55, 12);
    expect(status()).toContain("You sang all 3 notes. Every note was well in tune");
    expect([...main().querySelectorAll(".sing-notes li")].map((li) => li.textContent)).toEqual(["G in tune", "A in tune", "G in tune"]);
    expect(mic.open).toBe(0);
    expect(JSON.stringify(inst.store.get())).toBe(before);
  });

  it("plays the note being sung again and carries on from it", async () => {
    openActivity(1);
    await begin();
    sing(55, 12);
    buttonByText(/Hear this note/).click();
    expect(mic.open).toBe(0);
    await vi.advanceTimersByTimeAsync(10000);
    expect(played.mock.calls.at(-1)[0]).toEqual([57]);
    expect(mic.open).toBe(1);
    expect(status()).toBe("Note 2 of 3: sing A.");
    sing(55, 3);
    expect(status()).toBe("Go up about a tone.");
  });

  it("plays a note again in the octave the learner is singing in", async () => {
    openActivity(1);
    await begin();
    sing(67, 6);
    buttonByText(/Hear this note/).click();
    expect(played.mock.calls.length).toBe(1);
    await vi.advanceTimersByTimeAsync(10000);
    expect(played.mock.calls.at(-1)[0]).toEqual([69]);
    sing(69, 6);
    expect(status()).toBe("Note 3 of 3: sing G.");
  });

  it("keeps the place when the microphone closes after a quiet", async () => {
    openActivity(1);
    await begin();
    sing(55, 6);
    vi.advanceTimersByTime(20000);
    expect(mic.open).toBe(0);
    buttonByText(/Carry on/).click();
    await vi.advanceTimersByTimeAsync(10000);
    expect(status()).toBe("Note 2 of 3: sing A.");
    expect(main().querySelectorAll(".sing-note.done")).toHaveLength(1);
  });

  it("withdraws a request for the microphone that is still waiting", async () => {
    const withdraw = vi.spyOn(audioInput, "stop");
    openActivity(1);
    audioInput.startPitchDetection.mockImplementation(() => new Promise(() => {}));
    buttonByText(/then sing/).click();
    await vi.advanceTimersByTimeAsync(10000);
    withdraw.mockClear();
    buttonByText(/^Stop$/).click();
    expect(withdraw).toHaveBeenCalled();
    withdraw.mockRestore();
  });

  it("speaks a change of direction, not every change of distance", async () => {
    openActivity(1);
    await begin();
    spoken.mockClear();
    for (const midi of [50, 51, 52, 53]) {
      vi.advanceTimersByTime(2500);
      sing(midi, 8);
    }
    expect(spoken.mock.calls).toEqual([["Go up"]]);
  });

  it("is not stopped by a double click, and keeps the focus on what was pressed", async () => {
    openActivity(1);
    const button = buttonByText(/then sing/);
    button.dispatchEvent(new MouseEvent("click", { detail: 1, bubbles: true }));
    button.dispatchEvent(new MouseEvent("click", { detail: 2, bubbles: true }));
    await vi.advanceTimersByTimeAsync(10000);
    expect(mic.open).toBe(1);
    const hear = buttonByText(/Hear this note/);
    hear.focus();
    hear.click();
    expect(document.activeElement).toBe(hear);
    expect(hear.disabled).toBe(false);
  });

  it("closes the microphone on Stop, on another exercise, on leaving and after a long quiet", async () => {
    const inst = openActivity(1);
    const ends = [
      () => buttonByText(/^Stop$/).click(),
      () => buttonByText(/Next exercise/).click(),
      () => buttonByText(/another note/).click(),
      () => vi.advanceTimersByTime(20000),
      () => inst.router.navigate("home"),
    ];
    for (const end of ends) {
      await begin();
      end();
      expect(mic.open).toBe(0);
    }
  });

  it("does not listen forever to a room that is never quiet", async () => {
    openActivity(1);
    await begin();
    for (let i = 0; i < 20 && mic.open; i++) {
      mic.onPitch({ midi: 50, cents: 0, exact: 50, clarity: 0.95 });
      vi.advanceTimersByTime(10000);
    }
    expect(mic.open).toBe(0);
    expect(status()).toContain("microphone is off");
  });

  it("stops before it listens if asked to while the line plays", async () => {
    openActivity(1);
    buttonByText(/then sing/).click();
    await vi.advanceTimersByTimeAsync(500);
    buttonByText(/^Stop$/).click();
    await vi.advanceTimersByTimeAsync(10000);
    expect(mic.open).toBe(0);
    expect(buttonByText(/then sing/)).toBeTruthy();
  });

  it("explains a blocked microphone, and offers to turn sound on", async () => {
    openActivity();
    mic.fail = Object.assign(new Error("no"), { name: "NotAllowedError" });
    buttonByText(/then sing/).click();
    await vi.advanceTimersByTimeAsync(10000);
    expect(status()).toMatch(/Microphone blocked.*try again\.$/);
    openActivity(0, { sound: false });
    buttonByText(/then sing/).click();
    expect(main().querySelector(".sound-off-note")).toBeTruthy();
  });

  it("can still be heard without a microphone", () => {
    audioInput.isAvailable.mockReturnValue(false);
    openActivity();
    expect(buttonByText(/then sing/)).toBeUndefined();
    expect(status()).toContain("no microphone");
    buttonByText(/Hear it/).click();
    expect(played).toHaveBeenCalled();
  });

  it("is linked from every lesson with something to sing, and no other", () => {
    const r = rng.create("sung");
    for (const topic of content.auralGrades.flatMap((g) => g.topics)) {
      const sung = topic.questions.objectives.some(({ id }) => {
        const { micTask } = topic.questions.forObjective(id, r);
        return !!micTask && !!(micTask.targets || (micTask.phrases && micTask.phrases[0].targets));
      });
      expect(topic.what.includes('href="#play/sing-in-tune"'), topic.id).toBe(sung);
    }
  });
});
