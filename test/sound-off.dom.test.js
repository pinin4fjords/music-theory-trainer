// @vitest-environment jsdom
// With sound off, a question says so only when it cannot be answered without it.
import { describe, it, expect } from "vitest";
import { bootApp } from "./app-harness.js";

const { content, rng, topics } = globalThis.MTT;

const note = () => document.querySelector("#main .sound-off-note");
const drillable = topics.list(content, { quizable: true });

function ask(inst, objectiveId) {
  const topic = drillable.find((t) => t.objectives.some((o) => o.id === objectiveId));
  const q = topic.questions.forObjective(objectiveId, rng.create("sound-off"));
  inst.router.navigate("quiz", { single: { ...topic, questions: () => q } });
  return q;
}

const WRITTEN = ["harmony.tonic-triad.construct.g2", "notation.note.read", "analysis.extract.g3"];
const LISTENING = ["aural-features.articulation.g1", "aural-pitch.sight-sing.perform.g4", "aural-pitch.memory.perform.g4"];
// These play their music from their own controls.
const SELF_PLAYED = ["aural-rhythm.pulse.perform.g1", "aural-pitch.echo.perform.g1"];

describe("with sound off", () => {
  it.each(WRITTEN)("%s offers its sound without asking for it", (id) => {
    expect(ask(bootApp({ sound: false }), id).audio).toBeTypeOf("function");
    expect(note()).toBeNull();
    expect(document.querySelector("#main .audio-btn").textContent).toMatch(/Hear it/);
  });

  it.each([...LISTENING, ...SELF_PLAYED])("%s says it needs sound, and turns it on", (id) => {
    const inst = bootApp({ sound: false });
    ask(inst, id);
    expect(note().textContent).toContain("you need it for this question");
    note().querySelector("button").click();
    expect(note()).toBeNull();
    expect(inst.store.settings().sound).toBe(true);
  });

  it.each(SELF_PLAYED)("%s has no replay button of its own", (id) => {
    expect(ask(bootApp({ sound: false }), id).audio).toBeUndefined();
    expect(document.querySelector("#main .audio-btn")).toBeNull();
  });
});
