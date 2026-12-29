// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { bootApp, buttonByText, drill, giveUp, openQuestion } from "./app-harness.js";
import { readyPiano } from "./stand-in.js";
import leadIn from "../src/ui/quiz/lead-in.js";
import question from "../src/ui/quiz/question.js";

const { audio, content, rng } = globalThis.MTT;

const topics = content.auralGrades.flatMap((g) => g.topics);
const objectives = topics.flatMap((t) => t.objectives.map((o) => [o.id, t]));
const draw = (topic, id) => topic.questions.forObjective(id, rng.create("lead"));
const withLead = objectives.filter(([id, t]) => draw(t, id).lead);
const reading = objectives.filter(([id]) => id.includes(".sight-sing"));
const state = (grade) => ({ stateVersion: 4, srs: {}, settings: { grade, gradeChosen: true, sound: true, sessionLength: 5 } });
const settled = () => new Promise((resolve) => { setTimeout(resolve); });
const answer = () => { document.querySelector(".choice, .mic-self-report button").click(); giveUp(); };

let restore;
let inst;
let events;
beforeEach(() => {
  restore = readyPiano();
  inst = bootApp({ seed: "aural-hearing", state: state(8) });
  events = vi.spyOn(audio, "events").mockImplementation(() => {});
  vi.spyOn(audio, "sequenceRhythm").mockImplementation(() => {});
  vi.spyOn(audio, "note").mockImplementation(() => {});
});
afterEach(() => { audio.cancel(); restore(); vi.restoreAllMocks(); });

describe("the lead-in in practice", () => {
  it("belongs to every sung test, every change to spot and every modulation", () => {
    const expected = objectives.filter(([id]) => /\.(echo|sight-sing|memory|change|spot|modulation)/.test(id) && !/chord/.test(id)).map(([id]) => id);
    expect(withLead.map(([id]) => id)).toEqual(expect.arrayContaining(expected));
  });

  it.each(withLead)("%s: comes before the music", async (id, topic) => {
    const q = openQuestion(inst, topic.id, (t) => t.questions.forObjective(id, rng.create("lead")));
    events.mockClear();
    const after = vi.spyOn(audio, "after");
    buttonByText(/Hear & |Hear it/).click();
    await settled();
    const { list, ms } = leadIn.schedule(q.lead);
    expect(events.mock.calls[0]).toEqual([list, 1]);
    expect(after.mock.calls.some(([, wait]) => wait === ms)).toBe(true);
  });

  it("can be left out", async () => {
    const [id, topic] = withLead.find(([o]) => o.includes("change"));
    drill(inst, topic.id, id);
    events.mockClear();
    buttonByText(/Music only/).click();
    await settled();
    expect(events).not.toHaveBeenCalled();
    expect(audio.sequenceRhythm).toHaveBeenCalledTimes(1);
  });

  it("can be heard on its own before a part sung against another", async () => {
    drill(inst, "g7-aural-sight-sing", "aural-pitch.sight-sing-upper.perform.g7");
    events.mockClear();
    buttonByText(/Key chord and starting note/).click();
    await settled();
    expect(events.mock.lastCall[0]).toHaveLength(2);
  });
});

describe("the clef changed while the lead-in sounds", () => {
  it.each(reading)("%s: leaves the music in the octave of the lead-in", (id, topic) => {
    const q = draw(topic, id);
    vi.spyOn(audio, "after").mockImplementation((fn) => { q.micTask.reading.clef = "bass"; fn(); });
    const sounded = () => [...audio.note.mock.calls.map(([n]) => n), ...audio.sequenceRhythm.mock.calls.flatMap(([n]) => n)];
    q.audio();
    const wanted = sounded();
    audio.note.mockClear();
    audio.sequenceRhythm.mockClear();
    leadIn.before(audio, q).audio();
    expect(sounded()).toEqual(wanted);
  });
});

describe("after an answer", () => {
  it("a modulation is looked back at from its key chord", async () => {
    const q = draw(topics.find((t) => t.id === "g7-aural-modulation"), "aural-harmony.modulation.g7");
    const row = question.soundRow(inst.ctx, q);
    row.querySelector("button").click();
    await settled();
    expect(events.mock.calls[0][0].map((e) => e.notes)).toEqual([q.lead.chord]);
  });

  it.each(reading)("%s: the phrase can be heard, and not before", async (id, topic) => {
    drill(inst, topic.id, id);
    expect(buttonByText(/Hear the phrase/)).toBeUndefined();
    answer();
    audio.sequenceRhythm.mockClear();
    buttonByText(/Hear the phrase/).click();
    await settled();
    expect(audio.sequenceRhythm).toHaveBeenCalledTimes(1);
  });

  it("each playing of a changed phrase can be heard", () => {
    const [id, topic] = objectives.find(([o]) => o.includes("change") && o.endsWith("g2"));
    drill(inst, topic.id, id);
    expect(buttonByText(/second playing/)).toBeUndefined();
    answer();
    expect(buttonByText(/first playing/)).toBeTruthy();
    expect(buttonByText(/second playing/)).toBeTruthy();
  });
});
