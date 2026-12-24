// @vitest-environment jsdom
// Naming intervals, chords and progressions by ear: what sounds is what the
// answer names, and nothing on the page gives it away first.
import { afterEach, describe, it, expect, vi } from "vitest";
import { bootApp, buttonByText, openQuestion } from "./app-harness.js";

const { analytics, audio, content, curriculum, notation: N, rng, strands, topics } = globalThis.MTT;
const TASKS = curriculum.EAR_TRAINING.map((task) => [task.id, task]);
const DRAWS = 200;

const SEMITONES = { "minor 2nd": 1, "major 2nd": 2, "minor 3rd": 3, "major 3rd": 4, "perfect 4th": 5, tritone: 6, "perfect 5th": 7,
  "minor 6th": 8, "major 6th": 9, "minor 7th": 10, "major 7th": 11, "perfect octave": 12, "2nd": 2, "3rd": 4, "5th": 7, octave: 12 };
const SHAPES = { major: "0 4 7", minor: "0 3 7", diminished: "0 3 6", augmented: "0 4 8", "dominant 7th": "0 4 7 10", "major 7th": "0 4 7 11",
  "minor 7th": "0 3 7 10", "half-diminished 7th": "0 3 6 10", "diminished 7th": "0 3 6 9" };
const ABOVE_TONIC = { I: [0, 4, 7], ii: [2, 5, 9], IV: [5, 9, 0], V: [7, 11, 2], vi: [9, 0, 4] };

const midi = (note) => (typeof note === "number" ? note : globalThis.MTT.music.spelledToMidi(note));
const above = (notes, from) => [...new Set(notes.map((n) => (((n - from) % 12) + 12) % 12))].sort((a, b) => a - b).join(" ");
const topicOf = (id) => topics.list(content, { curriculum: "aural" }).find((t) => t.objectives.some((o) => o.id === id));

const played = vi.spyOn(audio, "events").mockImplementation(() => {});
afterEach(() => played.mockClear());
function soundOf(play) {
  played.mockClear();
  play();
  return played.mock.calls[0][0].map((e) => ({ ...e, notes: e.notes.map(midi) }));
}

const NAMED_BY = {
  interval: (heard) => { const all = heard.flatMap((e) => e.notes); return Math.max(...all) - Math.min(...all); },
  "chord-quality": ([{ notes }]) => notes.map((n) => n - Math.min(...notes)).join(" "),
  progression: (heard) => {
    const starts = [...new Set(heard.map((e) => Math.round(e.at * 10)))].sort((a, b) => a - b);
    const chords = starts.map((at) => heard.filter((e) => Math.round(e.at * 10) === at).flatMap((e) => e.notes));
    const tonic = Math.min(...chords[0]);
    return chords.map((notes) => `${(((Math.min(...notes) - tonic) % 12) + 12) % 12}: ${above(notes, tonic)}`).join(" | ");
  },
};
const EXPECTED = {
  interval: (answer) => SEMITONES[answer],
  "chord-quality": (answer) => SHAPES[answer],
  progression: (answer) => answer.split(" - ").map((roman) => `${ABOVE_TONIC[roman][0]}: ${[...ABOVE_TONIC[roman]].sort((a, b) => a - b).join(" ")}`).join(" | "),
};
const kindOf = (id) => id.split(".")[1];

describe("ear training", () => {
  it.each(TASKS)("%s sounds what its answer names, and asks for every answer", (id, { params }) => {
    const r = rng.create(id);
    const asked = new Set();
    for (let i = 0; i < DRAWS; i++) {
      const q = topicOf(id).questions.forObjective(id, r);
      asked.add(q.answer);
      expect(NAMED_BY[kindOf(id)](soundOf(q.audio)), q.answer).toBe(EXPECTED[kindOf(id)](q.answer));
      expect(N.staffSpecs(q.prompt)).toEqual([]);
      expect(N.staffSpecs(q.explanation)).toHaveLength(1);
      Object.values(q.meta.choiceNotes).forEach((note) => expect(note).toMatch(/would be|In that progression/));
    }
    expect(asked).toEqual(new Set(params.answers));
  });

  it.each(TASKS)("%s offers a neighbour of every choice's kind beside the answer", (id, { params }) => {
    const r = rng.create(`close-${id}`);
    for (let i = 0; i < DRAWS; i++) {
      const places = topicOf(id).questions.forObjective(id, r).choices.map((c) => params.answers.indexOf(c));
      expect(places.slice(1).some((p, k) => p - places[k] === 1), places.join()).toBe(true);
    }
  });

  it("is an extra, with a strand of its own", () => {
    TASKS.forEach(([id]) => expect(curriculum.isEnrichment(id), id).toBe(true));
    curriculum.LISTENING.forEach(({ id }) => expect(curriculum.isEnrichment(id), id).toBe(false));
    const aural = analytics.uniqueObjectives(topics.list(content, { curriculum: "aural" }));
    expect(aural.filter((o) => strands.ofObjective(o) === "ear-training").map((o) => o.id).sort()).toEqual(TASKS.map(([id]) => id).sort());
  });

  it("lets a lesson play every interval and chord its questions ask for, and links to the same names on the page", () => {
    TASKS.forEach(([id, { params }]) => {
      const topic = topicOf(id);
      const captions = topic.examples.map((x) => N.plainText(x.caption).toLowerCase());
      if (kindOf(id) !== "progression") params.answers.forEach((name) => expect(captions.some((c) => c.startsWith(name)), `${id} ${name}`).toBe(true));
      topic.examples.forEach((x) => expect(x.sound.length).toBeGreaterThan(1));
      const [, written] = /href="#learn\/([^"]+)"/.exec(topic.what);
      expect(topics.find(content, written, { curriculum: "written", quizable: true }), written).toBeTruthy();
    });
  });

  it("can be replayed, more slowly too, and answered from the keyboard", () => {
    const id = "aural-pitch.interval.identify.g4";
    const inst = bootApp({ sound: true });
    const q = openQuestion(inst, topicOf(id).id, (t) => t.questions.forObjective(id, rng.create("replay")));
    const beat = (label) => { played.mockClear(); buttonByText(label).click(); return played.mock.calls[0][1]; };
    expect(beat(/Replay slower/)).toBeCloseTo(beat(/Hear it/) * 1.5);
    expect(document.querySelector("#main .staff")).toBeNull();
    document.dispatchEvent(new KeyboardEvent("keydown", { key: String(q.choices.indexOf(q.answer) + 1), bubbles: true }));
    expect(document.querySelector("#main .reveal.good .staff")).toBeTruthy();
  });
});
