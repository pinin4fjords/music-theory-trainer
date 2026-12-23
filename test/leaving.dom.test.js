// @vitest-environment jsdom
// Whatever a screen or question starts (number keys, timers, sound, the
// microphone) stops when it is left, replaced or covered.
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { bootApp, buttonByText, connectedPiano, finishSession, openQuestion } from "./app-harness.js";
import { standIn } from "./stand-in.js";

const { audio, audioInput, audioPiano, rng, quizResume } = globalThis.MTT;

const main = () => document.getElementById("main");
const pressKey = (key) => {
  const e = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
  document.body.dispatchEvent(e);
  return e;
};
const settle = () => new Promise((r) => setTimeout(r, 0));
const answered = (inst) => Object.keys(inst.store.srsMap());
const click = (re) => {
  const b = buttonByText(re);
  if (!b) throw new Error(`No button ${re}`);
  b.click();
};

const question = (extra) => Object.assign({
  prompt: "Pick one.",
  choices: ["one", "two", "three"],
  answer: "one",
  meta: { objectiveId: "test.leaving", taskKind: "recognise", strand: "notation", difficulty: 1 },
}, extra);
const topicOf = (questions, extra) => Object.assign({ id: "leaving-test", grade: 1, title: "Leaving", questions }, extra);

let played;
let loaded;
let restorePiano;
beforeEach(() => {
  globalThis.AudioContext = class {};
  played = [];
  loaded = true;
  const record = (name) => () => { played.push(name); };
  restorePiano = standIn(audioPiano, {
    preload() {}, isReady: () => loaded, hasFailed: () => false, cancel() { played.push("cancel"); },
    note: record("note"), chord: record("chord"), sequence: record("sequence"), sequenceRhythm: record("sequenceRhythm"),
    sequencePair: record("sequencePair"), sequenceAt: record("sequenceAt"), events: record("events"),
  });
});
afterEach(() => {
  vi.useRealTimers();
  audio.cancel();
  restorePiano();
  vi.restoreAllMocks();
  delete globalThis.AudioContext;
});

const sounds = () => played.filter((p) => p !== "cancel");

describe("leaving a practice session", () => {
  it("lets go of the keys and says the place is saved, however the session was started", () => {
    const starts = {
      "a first session": () => {},
      "Practise again": () => { finishSession(); click(/^Practise again$/); },
    };
    Object.entries(starts).forEach(([name, begin]) => {
      document.querySelectorAll(".session-saved-toast").forEach((t) => t.remove());
      const inst = bootApp({ seed: "leaving" });
      inst.router.navigate("quiz", { single: topicOf(() => question()) });
      begin();
      expect(main().querySelector(".choice"), name).toBeTruthy();
      const before = JSON.stringify(inst.store.srsMap());
      const place = localStorage.getItem(quizResume.KEY);

      inst.router.navigate("home");
      pressKey("1");
      expect(JSON.stringify(inst.store.srsMap()), name).toBe(before);
      expect(localStorage.getItem(quizResume.KEY), name).toBe(place);
      expect(document.querySelectorAll(".session-saved-toast"), name).toHaveLength(1);
    });
  });

  it("practises the same thing again", () => {
    const inst = bootApp({ seed: "leaving" });
    inst.router.navigate("quiz", { single: topicOf(() => question()) });
    finishSession();
    click(/^Practise again$/);
    expect(main().textContent).toContain("Leaving");
    inst.router.navigate("quiz", { curriculum: "aural" });
    finishSession();
    click(/^Practise again$/);
    expect(inst.router.getArg()).toEqual({ curriculum: "aural" });
  });
});

describe("moving on inside a session", () => {
  it("stops the last question's sound, and any phrase of it still to come", () => {
    vi.useFakeTimers();
    let n = 0;
    const phrased = question({ audio: () => { audio.sequence(["C4", "D4"]); audio.after(() => audio.sequence(["E4", "F4"]), 3000); } });
    const inst = bootApp({ seed: "leaving", sound: true });
    inst.router.navigate("quiz", { single: topicOf(() => (n++ ? question({ prompt: `Pick ${n}.` }) : phrased)) });
    expect(sounds()).toHaveLength(1);
    pressKey("1");
    click(/^Next$/);
    vi.advanceTimersByTime(5000);
    expect(sounds()).toHaveLength(1);
    expect(played.at(-1)).toBe("cancel");
  });
});

describe("an explainer opened over a question", () => {
  const open = (sound) => {
    const inst = bootApp({ seed: "leaving", sound });
    const topic = inst.ctx.content.grades.flatMap((g) => g.topics).find((t) => t.explainer && t.questions);
    inst.router.navigate("quiz", { single: topicOf(() => question(), { explainer: topic.explainer, why: "Because." }) });
    main().querySelector(".new-topic-actions .dig-deeper").click();
    expect(document.querySelector(".explainer-modal-overlay")).toBeTruthy();
    return inst;
  };

  it("keeps the number keys off the question until it closes", () => {
    const inst = open();
    pressKey("1");
    expect(answered(inst)).toEqual([]);
    document.querySelector(".explainer-modal-close").click();
    pressKey("1");
    expect(answered(inst)).toEqual(["test.leaving"]);
  });

  it("takes its sound with it when it closes", () => {
    open(true);
    audio.sequence(["C4"]);
    document.querySelector(".explainer-modal-close").click();
    expect(played.at(-1)).toBe("cancel");
  });
});

describe("a take waiting for the piano to load", () => {
  // A question from the app's own aural topics whose task is of `type`.
  function openTask(inst, type) {
    const r = rng.create("leaving-task");
    for (const topic of inst.ctx.content.auralGrades.flatMap((g) => g.topics)) {
      for (let i = 0; topic.questions && i < 20; i++) {
        const q = topic.questions(r);
        if (q.micTask && q.micTask.type === type && (type !== "sequence" || q.micTask.autoPlayAndRespondMs)) {
          openQuestion(inst, topic.id, () => q);
          return;
        }
      }
    }
    throw new Error(`No ${type} task`);
  }

  const buttons = [
    ["clapping", /Hear & clap back/, "clap"],
    ["singing", /Hear & respond/, "sequence"],
    ["tapping", /Play pulse & tap along/, "pulse"],
    ["tapping a rhythm on the piano", /tap it on the piano/, "clap"],
    ["playing a phrase on the piano", /Hear & (play it back|find it on the piano)/, "sequence"],
  ];
  it("can be started again when the wait is cut short", async () => {
    const inst = bootApp({ seed: "leaving", sound: true });
    openTask(inst, "pulse");
    loaded = false;
    click(/Play pulse & tap along/);
    audio.cancel();
    await settle();
    expect(buttonByText(/Play pulse & tap along/).disabled).toBe(false);
    expect(main().textContent).not.toContain("Loading piano sound");
  });

  it.each(buttons)("%s: starts no sound, keys or microphone if the question was answered meanwhile", async (_, label, type) => {
    vi.spyOn(audioInput, "isAvailable").mockReturnValue(true);
    const mic = vi.fn(async () => () => {});
    vi.spyOn(audioInput, "startPitchDetection").mockImplementation(mic);
    vi.spyOn(audioInput, "startOnsetDetection").mockImplementation(mic);
    const { midi } = await connectedPiano();
    const inst = bootApp({ seed: "leaving", midi, sound: true });
    openTask(inst, type);
    audio.cancel();
    played = [];
    vi.useFakeTimers();
    loaded = false;
    click(label);
    main().querySelector(".mic-self-report button").click();
    const listeners = vi.spyOn(midi, "subscribe");
    loaded = true;
    await vi.advanceTimersByTimeAsync(60000);
    expect(sounds()).toEqual([]);
    expect(mic).not.toHaveBeenCalled();
    expect(listeners).not.toHaveBeenCalled();
    expect(pressKey(" ").defaultPrevented).toBe(false);
  });
});

describe("leaving the aural tests while the microphone is being checked", () => {
  const saved = () => JSON.parse(localStorage.getItem(quizResume.AURAL_TEST_KEY));

  it.each([["allowed", null], ["refused", new DOMException("No", "NotAllowedError")]])("changes nothing when it is then %s", async (_, outcome) => {
    vi.spyOn(audioInput, "isAvailable").mockReturnValue(true);
    let answer;
    const probe = vi.spyOn(audioInput, "probe").mockResolvedValue(null);
    const inst = bootApp({ seed: "leaving", sound: true });
    inst.router.navigate("aural-test");
    click(/^Start the tests$/);
    await settle();
    for (let guard = 0; guard < 20 && !buttonByText(/Hear & (clap back|respond)/); guard++) {
      click(/^Next →$/);
      if (buttonByText(/^Yes, move on$/)) click(/^Yes, move on$/);
    }
    probe.mockImplementation(() => new Promise((r) => { answer = r; }));
    click(/Hear & (clap back|respond)/);
    await vi.waitFor(() => expect(answer).toBeTruthy());
    const before = saved();
    inst.router.navigate("home");
    const home = main().innerHTML;
    played = [];
    answer(outcome);
    await settle();
    expect(sounds()).toEqual([]);
    expect(saved()).toEqual(before);
    expect(main().innerHTML).toBe(home);
  });
});
