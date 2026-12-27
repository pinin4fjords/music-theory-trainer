// @vitest-environment jsdom
// Whatever a screen or question starts (number keys, timers, sound, the
// microphone) stops when it is left, replaced or covered.
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { bootApp, buttonByText, connectedPiano, finishSession, openQuestion, pageBody } from "./app-harness.js";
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

// Opens a performed question from the app's own aural topics.
const TASKS = {
  pulse: ["g1-aural-time", "aural-rhythm.pulse.perform.g1"],
  clap: ["g4-aural-time", "aural-rhythm.clap-metre.perform.g4"],
  sequence: ["g4-aural-memory", null],
};
function openTask(inst, type) {
  const [topicId, objectiveId] = TASKS[type];
  const r = rng.create("take");
  const q = openQuestion(inst, topicId, ({ questions }) => (objectiveId ? questions.forObjective(objectiveId, r) : questions(r)));
  expect(q.micTask.type).toBe(type);
}

// Starts the aural tests and goes to the first one that listens to the learner.
async function toPerformedTest(inst) {
  inst.router.navigate("aural-test");
  click(/^Start the tests$/);
  await settle();
  for (let guard = 0; guard < 20 && !buttonByText(PERFORM); guard++) {
    click(/^Next →$/);
    if (buttonByText(/^Yes, move on$/)) click(/^Yes, move on$/);
  }
}
const PERFORM = /Hear & (clap back|respond)/;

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

describe("a header menu opened over a question", () => {
  it("keeps the number keys off the question", () => {
    const inst = bootApp({ seed: "leaving", body: pageBody });
    inst.router.navigate("quiz", { single: topicOf(() => question()) });
    document.getElementById("settings-toggle").click();
    const press = (el) => el.dispatchEvent(new KeyboardEvent("keydown", { key: "1", bubbles: true }));
    press(document.activeElement);
    expect(answered(inst)).toEqual([]);
    press(document.body);
    expect(answered(inst)).toEqual(["test.leaving"]);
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

  it("keeps a connected piano off the staff until it closes", async () => {
    const { midi, press } = await connectedPiano();
    const inst = bootApp({ seed: "leaving", midi });
    const topic = inst.ctx.content.grades.flatMap((g) => g.topics).find((t) => t.explainer && t.questions);
    const buildTask = { clef: "treble", count: 1, target: [{ letter: "E", accidental: "", octave: 4 }] };
    const q = question({ choices: ["Correct", "Not yet"], answer: "Correct", buildTask });
    inst.router.navigate("quiz", { single: topicOf(() => q, { explainer: topic.explainer }) });
    const staff = () => main().querySelector(".build-panel").innerHTML;
    const before = staff();
    main().querySelector(".new-topic-actions .dig-deeper").click();
    vi.useFakeTimers();
    press(67);
    vi.advanceTimersByTime(200);
    expect(staff()).toBe(before);
    document.querySelector(".explainer-modal-close").click();
    press(67);
    vi.advanceTimersByTime(200);
    expect(staff()).not.toBe(before);
  });

  it("stops the sound of the page it covers", () => {
    const inst = bootApp({ seed: "leaving", sound: true });
    const topic = inst.ctx.content.grades.flatMap((g) => g.topics).find((t) => t.explainer && t.questions);
    inst.router.navigate("learn", topic.id);
    audio.sequence(["C4"]);
    main().querySelector(".dig-deeper").click();
    expect(played.at(-1)).toBe("cancel");
  });

  it("takes its sound with it when it closes", () => {
    open(true);
    audio.sequence(["C4"]);
    document.querySelector(".explainer-modal-close").click();
    expect(played.at(-1)).toBe("cancel");
  });
});

describe("a take waiting for the piano to load", () => {
  const buttons = [
    ["clapping", /Hear & clap back/, "clap"],
    ["singing", /Hear & respond/, "sequence"],
    ["tapping", /Play pulse & tap along/, "pulse"],
    ["tapping a rhythm on the piano", /tap it on the piano/, "clap"],
    ["playing a phrase on the piano", /Hear & (play it back|practise it on the piano)/, "sequence"],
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
    expect(main().querySelector(".mic-start-btn")).toBeNull();
    expect(main().querySelector(".mic-panel").textContent).not.toContain("Loading");
    expect(mic).not.toHaveBeenCalled();
    expect(listeners).not.toHaveBeenCalled();
    expect(pressKey(" ").defaultPrevented).toBe(false);
  });
});

describe("changing from one kind of take to another while the piano loads", () => {
  it.each([
    ["clap", /tap it on the piano/, /Hear & clap back/],
    ["sequence", /Hear & play it back/, /Hear & respond/],
  ])("%s: only the last one starts", async (type, first, second) => {
    vi.spyOn(audioInput, "isAvailable").mockReturnValue(true);
    vi.spyOn(audioInput, "startPitchDetection").mockResolvedValue(() => {});
    vi.spyOn(audioInput, "startOnsetDetection").mockResolvedValue(() => {});
    const { midi } = await connectedPiano();
    const inst = bootApp({ seed: "leaving", midi, sound: true });
    openTask(inst, type);
    audio.cancel();
    played = [];
    vi.useFakeTimers();
    loaded = false;
    click(first);
    click(second);
    loaded = true;
    await vi.advanceTimersByTimeAsync(500);
    expect(sounds()).toHaveLength(1);
    expect(buttonByText(first).disabled).toBe(true);
  });
});

describe("reporting an aural test answer yourself during a take", () => {
  it("ends the take, so that the report stands", async () => {
    vi.spyOn(audioInput, "isAvailable").mockReturnValue(true);
    vi.spyOn(audioInput, "probe").mockResolvedValue(null);
    const mic = vi.spyOn(audioInput, "startOnsetDetection").mockResolvedValue(() => {});
    const inst = bootApp({ seed: "leaving", sound: true });
    await toPerformedTest(inst);
    const pitch = vi.spyOn(audioInput, "startPitchDetection").mockResolvedValue(() => {});
    vi.useFakeTimers();
    click(PERFORM);
    await vi.advanceTimersByTimeAsync(10);
    main().querySelector(".aural-test-self .choice").click();
    const stored = () => JSON.parse(localStorage.getItem(quizResume.AURAL_TEST_KEY)).responses;
    const reported = stored();
    expect(JSON.stringify(reported)).toContain('"self":true');
    await vi.advanceTimersByTimeAsync(120000);
    expect(mic).not.toHaveBeenCalled();
    expect(pitch).not.toHaveBeenCalled();
    expect(stored()).toEqual(reported);
  });
});

describe("leaving the aural tests while the microphone is being checked", () => {
  const saved = () => JSON.parse(localStorage.getItem(quizResume.AURAL_TEST_KEY));

  it.each([["allowed", null], ["refused", new DOMException("No", "NotAllowedError")]])("changes nothing when it is then %s", async (_, outcome) => {
    vi.spyOn(audioInput, "isAvailable").mockReturnValue(true);
    let answer;
    const probe = vi.spyOn(audioInput, "probe").mockResolvedValue(null);
    const inst = bootApp({ seed: "leaving", sound: true });
    await toPerformedTest(inst);
    probe.mockImplementation(() => new Promise((r) => { answer = r; }));
    click(PERFORM);
    await vi.waitFor(() => expect(answer).toBeTruthy());
    const before = saved();
    inst.router.navigate("home");
    await vi.waitFor(() => expect(main().querySelector(".staff:not([data-rendered])")).toBeNull());
    const home = main().innerHTML;
    played = [];
    answer(outcome);
    await settle();
    expect(sounds()).toEqual([]);
    expect(saved()).toEqual(before);
    expect(main().innerHTML).toBe(home);
  });
});
