// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { bootApp, buttonByText, drill, finishSession, openQuestion, openProgressBars } from "./app-harness.js";
import { readyPiano } from "./stand-in.js";

const { audio, audioInput, content, topics } = globalThis.MTT;

const LINES = [
  ["g6-aural-sing-echo-two-part", "aural-pitch.echo-upper.perform.g6", "upper"],
  ["g7-aural-sing-echo-two-part", "aural-pitch.echo-lower.perform.g7", "lower"],
  ["g8-aural-sing-echo-three-part", "aural-pitch.echo-lowest.perform.g8", "lowest"],
];
const state = (grade) => ({ stateVersion: 4, srs: {}, settings: { grade, gradeChosen: true, sound: true, sessionLength: 5 } });
const help = () => document.querySelector(".line-help");
const settled = () => new Promise((resolve) => { setTimeout(resolve); });
const selfReport = (n) => document.querySelectorAll(".mic-self-report button")[n].click();

let restore;
beforeEach(() => { restore = readyPiano(); });
afterEach(() => { audio.cancel(); restore(); vi.restoreAllMocks(); });

describe("help with hearing one line", () => {
  it.each(LINES)("%s: singles out the line in practice, and says so in the record", async (topicId, objectiveId, which) => {
    const inst = bootApp({ seed: "line-help", state: state(8) });
    drill(inst, topicId, objectiveId);
    expect(help().querySelector("summary").textContent).toContain(`the ${which} line`);
    expect(help().open).toBe(false);

    const events = vi.spyOn(audio, "events");
    buttonByText(/line alone$/).click();
    await settled();
    expect(new Set(events.mock.lastCall[0].map((e) => e.at)).size).toBe(events.mock.lastCall[0].length);

    selfReport(0);
    expect(inst.store.cardFor(objectiveId)).toMatchObject({ seen: 1, assisted: 1, box: 0, streak: 0 });
    expect(document.querySelector(".reveal").textContent).toMatch(/half credit/);
    expect(help().textContent).not.toMatch(/half credit/);
    expect(buttonByText(/line alone$/).disabled).toBe(false);
  });

  it("names the key of a phrase to play back with a proper sign", () => {
    const inst = bootApp({ seed: "line-help", state: state(8) });
    const seen = new Set();
    for (let i = 0; i < 12; i++) {
      drill(inst, ...LINES[1]);
      seen.add(document.querySelector(".piano-practice-note").textContent.match(/in (\S+) (?:major|minor)/)[1]);
      inst.ctx.seed = `key-${i}`;
    }
    expect([...seen].some((key) => key.length > 1)).toBe(true);
    seen.forEach((key) => expect(key).toMatch(/^[A-G][♯♭]?$/));
  });

  it("does not count hearing every line evenly, or help after the answer", () => {
    const [topicId, objectiveId] = LINES[1];
    const inst = bootApp({ seed: "line-help", state: state(8) });
    drill(inst, topicId, objectiveId);
    buttonByText(/All lines, evenly/).click();
    selfReport(0);
    buttonByText(/line alone$/).click();
    expect(inst.store.cardFor(objectiveId)).toMatchObject({ seen: 1, assisted: 0, streak: 1 });
    expect(document.querySelector(".reveal").textContent).not.toMatch(/half credit/);
  });

  it.each([[false, 0], [true, 1]])("counts from the start of a sung take, not from comparing afterwards (help first: %s)", async (first, assisted) => {
    const [topicId, objectiveId] = LINES[1];
    vi.spyOn(audioInput, "isAvailable").mockReturnValue(true);
    let hear;
    vi.spyOn(audioInput, "startPitchDetection").mockImplementation(async (cb) => { hear = cb; return () => {}; });
    const inst = bootApp({ seed: "line-help", state: state(8) });
    const q = openQuestion(inst, topicId, (t) => ({ ...t.questions.forObjective(objectiveId, globalThis.MTT.rng.create("take")), lead: null }));
    q.micTask.autoPlayAndRespondMs = 1;
    const sing = async () => {
      hear = null;
      buttonByText(/Hear & respond/).click();
      await vi.waitFor(() => expect(buttonByText(/Sing now/)).toBeTruthy());
      q.micTask.targets.forEach((t, i) => {
        for (let n = 0; n < 6 * q.micTask.durations[i]; n++) hear({ midi: t.midi, cents: 0, exact: t.midi, clarity: 0.95 });
        hear({ midi: null, cents: 0, exact: null, clarity: 0 });
      });
      document.querySelector(".mic-sequence-panel > .take-done").click();
    };
    const compare = async () => { buttonByText(/line alone$/).click(); await settled(); };
    if (first) await compare();
    await sing();
    await compare();
    buttonByText(/^Score it$/).click();
    expect(inst.store.cardFor(objectiveId)).toMatchObject({ seen: 1, assisted });
  });

  it("does not count when the line never sounded", async () => {
    restore();
    let loaded = false;
    restore = readyPiano({ isReady: () => loaded });
    const [topicId, objectiveId] = LINES[1];
    const inst = bootApp({ seed: "line-help", state: state(8) });
    drill(inst, topicId, objectiveId);
    buttonByText(/line alone$/).click();
    audio.cancel();
    loaded = true;
    await settled();
    selfReport(0);
    expect(inst.store.cardFor(objectiveId)).toMatchObject({ seen: 1, assisted: 0 });
  });

  it("is remembered when a session is resumed, and halves its score", async () => {
    const [topicId, objectiveId] = LINES[1];
    const inst = bootApp({ seed: "line-help", state: state(8) });
    drill(inst, topicId, objectiveId);
    buttonByText(/line alone$/).click();
    await settled();
    inst.router.navigate("home");
    inst.router.navigate("quiz", { resume: true });
    selfReport(0);
    expect(inst.store.cardFor(objectiveId)).toMatchObject({ seen: 1, assisted: 1 });
    [...document.querySelectorAll("#main .btn")].pop().click();
    selfReport(0);
    expect(inst.store.cardFor(objectiveId)).toMatchObject({ seen: 2, assisted: 1 });
    [...document.querySelectorAll("#main .btn")].pop().click();
    finishSession();
    expect(document.querySelector(".finish-score b").textContent).toBe("4.5");
    expect(document.querySelector(".finish-card h1").textContent).not.toBe("Full marks");
  });

  it("is listed on Progress", async () => {
    const [topicId, objectiveId] = LINES[1];
    const inst = bootApp({ seed: "line-help", state: state(8) });
    drill(inst, topicId, objectiveId);
    buttonByText(/line louder$/).click();
    await settled();
    selfReport(0);
    inst.router.navigate("progress");
    await openProgressBars();
    const notes = [...document.querySelectorAll(".skill-note")].map((note) => note.textContent);
    // Once under its grade and once under its strand.
    expect(notes).toEqual([1, 2].map(() => expect.stringMatching(/^1 of \d+ starting notes met\. Help used in 1 of 1 answer$/)));
  });

  it("is there to compare lines when reviewing a miss", () => {
    const [topicId, objectiveId] = LINES[2];
    const inst = bootApp({ seed: "line-help", state: state(8) });
    drill(inst, topicId, objectiveId);
    finishSession(() => { selfReport(1); });
    const item = document.querySelector(".miss-review-item");
    item.open = true;
    item.dispatchEvent(new Event("toggle"));
    expect(item.textContent).toMatch(/Lowest line alone/);
  });

  it("is only on questions that ask for one line", () => {
    const inst = bootApp({ seed: "line-help", state: state(8) });
    const topic = topics.find(content, "g7-aural-sight-sing");
    drill(inst, topic.id, topic.objectives[0].id);
    expect(help()).toBeNull();
  });

  it.each([6, 7, 8])("is never offered in the Grade %i aural test", (grade) => {
    const inst = bootApp({ seed: "line-help", state: state(grade) });
    inst.router.navigate("aural-test");
    buttonByText(/^Start the tests$/).click();
    expect(document.querySelector("#main").textContent).toMatch(/(upper|lower|lowest) (line|part)/i);
    expect(document.querySelector(".aural-test-item")).toBeTruthy();
    expect(help()).toBeNull();
    expect(buttonByText(/line (alone|louder)$/)).toBeUndefined();
  });
});
