// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from "vitest";
import { buttonByText, giveUp, openPage } from "./app-harness.js";
import buildTasks from "../src/content/build-tasks.js";
import build from "../src/ui/quiz/build.js";

const { content, rng } = globalThis.MTT;
const M = globalThis.MTT.music;

const note = (letter, accidental, octave) => ({ letter, accidental, octave });
const press = (el, k) => el.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true }));

const RETURNING = { stateVersion: 4, srs: {}, settings: { grade: 1, gradeChosen: true, sound: true, theme: "system" } };

// A single-topic session whose every question is the given build task.
function buildTopic(buildTask) {
  return {
    id: "build-test",
    grade: 1,
    title: "Build test",
    questions: () => ({
      prompt: "Build the note.",
      choices: ["Correct", "Not yet"],
      answer: "Correct",
      meta: { objectiveId: "test.build", taskKind: "construct", strand: "notation", difficulty: 1 },
      buildTask,
    }),
  };
}

function renderBuild(instance, buildTask) {
  const main = document.getElementById("main");
  globalThis.MTT.ui.views.quiz.render(main, instance.ctx, { single: buildTopic(buildTask) });
  return main;
}

const resetBtn = () => buttonByText(/^Reset$/);
const checkBtn = (main) => [...main.querySelectorAll("button")].find((b) => b.textContent.includes("Check answer"));

let instance;
beforeEach(() => {
  window.location.hash = "";
  localStorage.removeItem(globalThis.MTT.quizResume.KEY);
  instance = openPage({ state: RETURNING, seed: "build-seed" });
});

describe("DOM - build-task quiz questions", () => {
  const base = { clef: "treble", editableCols: [0], ignoreOctave: true, range: { minMidi: M.noteToMidi("C4"), maxMidi: M.noteToMidi("C6") } };

  it("renders an interactive staff editor and a Check button instead of choices", () => {
    const main = renderBuild(instance, Object.assign({ columns: [[note("C", 0, 4)]], target: [note("C", 0, 4)] }, base));
    expect(main.querySelector(".staff-editor")).toBeTruthy();
    expect(main.querySelector(".note-slot")).toBeTruthy();
    expect(checkBtn(main)).toBeTruthy();
    expect(main.querySelector(".choice")).toBeNull();
  });

  it("puts Check straight after the staff's tools, ahead of the piano", () => {
    const main = renderBuild(instance, Object.assign({ columns: [[note("C", 0, 4)]], target: [note("C", 0, 4)] }, base));
    const panel = main.querySelector(".build-panel");
    const order = [...panel.children].map((c) => c.classList[0]);
    expect(order).toEqual(["staff-editor", "build-actions", "build-piano"]);
  });

  it("marks a matching build correct", () => {
    const main = renderBuild(instance, Object.assign({ columns: [[note("C", 0, 4)]], target: [note("C", 0, 4)] }, base));
    checkBtn(main).click();
    const reveal = main.querySelector(".reveal");
    expect(reveal.classList.contains("good")).toBe(true);
    expect(reveal.textContent).toMatch(/Correct/);
  });

  it("marks a non-matching build wrong", () => {
    const main = renderBuild(instance, Object.assign({ columns: [[note("C", 0, 4)]], target: [note("G", 0, 4)] }, base));
    checkBtn(main).click();
    giveUp();
    const reveal = main.querySelector(".reveal");
    expect(reveal.classList.contains("bad")).toBe(true);
    expect(reveal.textContent).toMatch(/Not quite/);
  });

  it("passes once the learner nudges the note to the target", () => {
    const main = renderBuild(instance, Object.assign({ columns: [[note("C", 0, 4)]], target: [note("D", 0, 4)] }, base));
    press(main.querySelector(".note-slot"), "ArrowUp"); // C4 -> D4
    checkBtn(main).click();
    expect(main.querySelector(".reveal").classList.contains("good")).toBe(true);
  });

  it("marks notes right or wrong only once the answer is checked", () => {
    const main = renderBuild(instance, Object.assign({ columns: [[note("C", 0, 4)]], target: [note("E", 0, 4)] }, base));
    const marked = () => main.querySelectorAll(".note-slot.ok, .note-slot.error, .validity-mark").length;
    press(main.querySelector(".note-slot"), "ArrowUp");
    expect(marked()).toBe(0);
    checkBtn(main).click();
    expect(main.querySelector(".note-slot.error")).toBeTruthy();
    expect(main.querySelector(".validity-mark")).toBeTruthy();
  });

  it("disables Check answer and puts the piano away once answered", () => {
    const main = renderBuild(instance, Object.assign({ columns: [[note("C", 0, 4)]], target: [note("G", 0, 4)] }, base));
    checkBtn(main).click();
    giveUp();
    expect(checkBtn(main).disabled).toBe(true);
    expect(main.querySelector(".build-piano").hidden).toBe(true);
    expect(main.querySelector(".staff-editor").classList.contains("locked")).toBe(true);
    expect([...main.querySelectorAll(".staff-editor-controls button")].every((b) => b.disabled)).toBe(true);
  });

  it("resets the staff to the question's own, before or after a wrong try, until answered", () => {
    const main = renderBuild(instance, Object.assign({ columns: [[note("C", 0, 4)]], target: [note("G", 0, 4)] }, base));
    const label = () => main.querySelector(".note-slot").getAttribute("aria-label");
    press(main.querySelector(".note-slot"), "ArrowUp");
    resetBtn().click();
    expect(label()).toBe("C4");
    press(main.querySelector(".note-slot"), "ArrowUp");
    checkBtn(main).click();
    expect(main.querySelector(".note-slot.error")).toBeTruthy();
    resetBtn().click();
    expect(label()).toBe("C4");
    expect(main.querySelector(".note-slot.error")).toBeNull();
    giveUp();
    expect(resetBtn().disabled).toBe(true);
  });

  it("reveals the answer when the learner gives up", () => {
    const main = renderBuild(instance, Object.assign({ columns: [[note("C", 0, 4)]], target: [note("G", 0, 4)] }, base));
    [...main.querySelectorAll("button")].find((b) => /don't know/.test(b.textContent)).click();
    expect(main.querySelector(".reveal.idk")).toBeTruthy();
  });
});

describe("DOM - build tasks answered on a piano", () => {
  const triad = {
    clef: "treble", editableCols: [0], ignoreOctave: true,
    range: { minMidi: M.noteToMidi("A3"), maxMidi: M.noteToMidi("C6") },
    columns: [[note("C", 0, 4), note("E", 0, 4), note("G", 0, 4)]],
    target: [note("F", 0, 4), note("A", 0, 4), note("C", 0, 5)],
  };

  async function showPiano(main) {
    [...main.querySelectorAll("button")].find((b) => /Show piano/.test(b.textContent)).click();
    await Promise.resolve();
    return main.querySelector(".build-piano .kb");
  }

  function tap(kb, m) {
    const k = kb.querySelector(`.kb-key[data-midi="${m}"]`);
    k.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true, button: 0 }));
    k.dispatchEvent(new MouseEvent("pointerup", { bubbles: true, button: 0 }));
  }

  it("takes a chord from a connected MIDI keyboard", async () => {
    const port = { id: "kbd", name: "Piano", state: "connected", onmidimessage: null };
    const midi = globalThis.MTT.midiInput.create({
      navigator: { requestMIDIAccess: () => Promise.resolve({ inputs: new Map([["kbd", port]]), onstatechange: null }) },
    });
    await midi.connect();
    instance.ctx.midi = midi;
    const main = renderBuild(instance, triad);
    expect(main.querySelector(".build-piano").textContent).toMatch(/Play the chord on your piano/);

    vi.useFakeTimers();
    [65, 69, 72].forEach((m, i) => port.onmidimessage({ data: Uint8Array.from([0x90, m, 70]), timeStamp: 1000 + i * 10 }));
    await vi.advanceTimersByTimeAsync(100);
    vi.useRealTimers();

    checkBtn(main).click();
    expect(main.querySelector(".reveal").classList.contains("good")).toBe(true);
  });

  it("takes over from the on-screen piano when a keyboard connects part-way through a question", async () => {
    const port = { id: "kbd", name: "Piano", state: "connected", onmidimessage: null };
    const midi = globalThis.MTT.midiInput.create({
      navigator: { requestMIDIAccess: () => Promise.resolve({ inputs: new Map([["kbd", port]]), onstatechange: null }) },
    });
    instance.ctx.midi = midi;
    const main = renderBuild(instance, triad);
    const onScreenPiano = await showPiano(main);
    await midi.connect();
    expect(onScreenPiano.closest("[hidden]")).toBeTruthy();
    [65, 69, 72].forEach((m) => port.onmidimessage({ data: Uint8Array.from([0x90, m, 70]), timeStamp: 1000 }));
    await new Promise((resolve) => setTimeout(resolve, 120));
    expect([...main.querySelectorAll(".note-slot")].map((s) => s.getAttribute("aria-label"))).toEqual(["F4", "A4", "C5"]);
    midi.disconnect();
    expect([...main.querySelectorAll("button")].find((b) => /Show piano/.test(b.textContent)).closest("[hidden]")).toBeNull();
    instance.ctx.midi = undefined;
  });

  it("pops up the on-screen piano and takes taps on it", async () => {
    const main = renderBuild(instance, triad);
    expect(main.querySelector(".build-piano .kb")).toBeNull();
    const kb = await showPiano(main);
    expect(kb).toBeTruthy();
    [65, 69, 72, 60, 64, 67].forEach((m) => tap(kb, m));

    checkBtn(main).click();
    expect(main.querySelector(".reveal").classList.contains("good")).toBe(true);
  });

  it("keeps a single-note answer to one note however many keys are tapped", async () => {
    const q = buildTasks.buildIntervalAboveQuestion(rng.create("piano-one"), 3);
    const main = renderBuild(instance, q.buildTask);
    const kb = await showPiano(main);
    [72, 74, 76].forEach((m) => tap(kb, m));
    expect(main.querySelectorAll(".note-slot").length).toBe(2);
  });
});

describe("DOM - rhythm build tasks", () => {
  const C4 = note("C", 0, 4);
  const task = {
    clef: "treble", timeSignature: "2/4", editableCols: [], allowAccidentals: false,
    columns: [[C4], [C4], [C4], [C4]], rhythm: [{ duration: "q" }, { duration: "q" }, { duration: "h" }, { duration: "h" }],
    barlines: [], beams: [], tuplets: [], tools: ["barline"], check: { check: "barlines" }, answerText: "bar lines", piano: false,
  };
  const slotAt = (main, i) => main.querySelectorAll(".note-slot")[i];

  it("grades the rhythm model and says what is wrong", () => {
    const main = renderBuild(instance, task);
    press(slotAt(main, 0), "b");
    checkBtn(main).click();
    giveUp();
    const reveal = main.querySelector(".reveal");
    expect(reveal.classList.contains("good")).toBe(false);
    expect(reveal.textContent).toMatch(/2 bar lines are missing and 1 is in the wrong place/);
    expect(main.querySelectorAll(".rhythm-marks .validity-mark").length).toBe(3);
  });

  it("marks correct bar lines correct", () => {
    const main = renderBuild(instance, task);
    press(slotAt(main, 1), "b");
    press(slotAt(main, 2), "b");
    checkBtn(main).click();
    expect(main.querySelector(".reveal").classList.contains("good")).toBe(true);
  });

  it("asks before resetting only once there is a lot to lose", () => {
    const ask = vi.fn(() => false);
    vi.stubGlobal("confirm", ask);
    try {
      const main = renderBuild(instance, task);
      const barred = () => /bar line/.test(slotAt(main, 0).getAttribute("aria-label"));
      press(slotAt(main, 0), "b");
      resetBtn().click();
      expect(ask).not.toHaveBeenCalled();
      expect(barred()).toBe(false);
      for (let i = 0; i < 13; i++) press(slotAt(main, 0), "b");
      resetBtn().click();
      expect(ask).toHaveBeenCalledTimes(1);
      expect(barred()).toBe(true);
      ask.mockReturnValue(true);
      resetBtn().click();
      expect(barred()).toBe(false);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("offers no piano when the task turns it off", () => {
    const main = renderBuild(instance, task);
    expect(main.querySelector(".build-piano")).toBeNull();
  });

  const hearBtn = (main) => [...main.querySelectorAll("button")].find((b) => b.textContent.includes("Hear your bar"));

  it("plays the learner's bar as it stands when the task asks for it", () => {
    const playAttempt = vi.fn();
    const main = renderBuild(instance, Object.assign({}, task, { playAttempt }));
    press(slotAt(main, 1), "b");
    hearBtn(main).click();
    expect(playAttempt).toHaveBeenCalledTimes(1);
    expect(playAttempt.mock.calls[0][0].barlines).toEqual([1]);
  });

  it("offers no bar playback otherwise", () => {
    expect(hearBtn(renderBuild(instance, task))).toBeUndefined();
  });
});

describe("DOM - answers written in a quiet sitting", () => {
  const ask = (id) => {
    const topic = content.grades.flatMap((g) => g.topics).find((t) => t.id === (id.startsWith("harmony.melody") ? "g6-harmony-write" : "g6-part-writing"));
    return topic.questions.forObjective(id, rng.create("quiet"));
  };

  it.each([["harmony.melody.cadence", ".chord-slot.active", "5"], ["harmony.four-part.chord", ".part-slot.active", "ArrowUp"]])("%s is kept as it is written, taken up again, and marked afterwards", (id, slot, key) => {
    const q = ask(id);
    const results = [];
    const sit = (restore) => {
      const view = document.createElement("div");
      build.render(view, q, globalThis.MTT.ui.components, instance.ctx, (...result) => results.push(result), null, { quiet: true, restore });
      return view;
    };
    const first = sit();
    press(first.querySelector(slot), key);
    const [credit, detail, kept] = results.at(-1);
    expect(credit).toBeLessThan(1);
    expect(detail).toBeNull();
    expect(first.querySelectorAll(".validity-mark")).toHaveLength(0);
    expect(first.textContent).not.toContain("Check answer");

    const saved = JSON.parse(JSON.stringify(kept));
    const labels = (view) => [...view.querySelectorAll("[data-at]")].map((s) => s.getAttribute("aria-label").replace(/ \(.*\)$/, ""));
    expect(labels(sit(saved))).toEqual(labels(first));
    const marked = build.marked(q, saved);
    expect(labels(marked.el)).toEqual(labels(first));
    expect(marked.credit.share).toBe(credit);
    expect(marked.credit.lost).not.toEqual([]);
    expect(marked.el.querySelectorAll(".validity-mark").length).toBeGreaterThan(0);
  });

  it("keeps the music in the list of recent misses when the learner gives up", () => {
    const topic = content.grades.flatMap((g) => g.topics).find((t) => t.id === "g6-harmony-write");
    const question = topic.questions.forObjective("harmony.melody.whole", rng.create("miss"));
    const only = { ...topic, questions: () => question };
    globalThis.MTT.ui.views.quiz.render(document.getElementById("main"), instance.ctx, { single: only });
    buttonByText(/^I don't know/).click();
    const [miss] = instance.store.get().misses;
    expect(miss.attempt).toBeNull();
    expect(miss.staves.flatMap((s) => s.systems).flatMap((s) => s.staves[0].notes).length).toBeGreaterThanOrEqual(8);
    expect(miss.correctAnswer).toMatch(/such as [iIvV]+.* - /);
  });

  it.each(["harmony.writing.decoration", "harmony.writing.solo", "harmony.writing.trio", "harmony.writing.keyboard"])("keeps every bar of %s among the recent misses", (id) => {
    const topic = content.grades.flatMap((g) => g.topics).find((t) => t.objectives.some((o) => o.id === id));
    const barsIn = (systems) => systems.flatMap((s) => s.staves[0].barlines).length + systems.length;
    for (let i = 0; i < 6; i += 1) {
      const question = topic.questions.forObjective(id, rng.create(`miss-${i}`));
      const only = { ...topic, questions: () => question };
      globalThis.MTT.ui.views.quiz.render(document.getElementById("main"), instance.ctx, { single: only });
      const gaveUp = i % 2;
      buttonByText(gaveUp ? /^I don't know/ : /^Check answer/).click();
      if (!gaveUp) buttonByText(/^Show me/).click();
      const [miss] = instance.store.get().misses;
      expect(miss.objectiveId || id).toBe(id);
      const kept = gaveUp ? miss.staves[0] : miss.attempt;
      expect(barsIn(kept.systems)).toBeGreaterThanOrEqual(8);
    }
  });

  it.each(["harmony.melody.cadence", "harmony.four-part.chord"])("%s does not take up an answer to another question", (id) => {
    const q = ask(id);
    for (const staff of [{}, { picks: [], chords: [] }, { picks: "x", chords: 3 }, { picks: [{ name: "I" }], chords: [[1]] }]) expect(build.marked(q, staff)).toBeNull();
  });
});

describe("DOM - pitch build tasks", () => {
  const N = globalThis.MTT.notation;

  it("grades a written key signature sign by sign", () => {
    const target = N.keySignatureNotes(M.keySignature("D", "major"), "treble");
    const task = {
      clef: "treble", columns: [], editableCols: [], tools: ["keysig"],
      check: { check: "signature", target, label: "D major" }, answerText: "2 sharps: F♯, C♯",
    };
    const main = renderBuild(instance, task);
    press(main.querySelector(".staff"), "#");
    checkBtn(main).click();
    giveUp();
    const reveal = main.querySelector(".reveal");
    expect(reveal.classList.contains("good")).toBe(false);
    expect(reveal.textContent).toMatch(/D major has 2 sharps: F♯, C♯/);
    expect(main.querySelectorAll(".rhythm-marks .validity-mark").length).toBeGreaterThan(0);
  });

  it("accepts the signature at its standard places", () => {
    const target = N.keySignatureNotes(M.keySignature("F", "major"), "bass");
    const task = {
      clef: "bass", columns: [], editableCols: [], tools: ["keysig"],
      check: { check: "signature", target, label: "F major" }, answerText: "1 flat: B♭",
    };
    const main = renderBuild(instance, task);
    press(main.querySelector(".staff"), "b");
    const sign = () => main.querySelector(".key-sign-slot");
    for (let i = 0; i < 2; i++) press(sign(), "ArrowDown");
    checkBtn(main).click();
    expect(main.querySelector(".reveal").classList.contains("good")).toBe(true);
  });
});
