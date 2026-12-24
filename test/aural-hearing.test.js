import { describe, it, expect, vi, afterEach } from "vitest";
import lessonExamples from "../src/content/aural/lesson-examples.js";
import RM from "../src/rhythm-model.js";

const { audio, content, notation: N, music: M, rng } = globalThis.MTT;
const { EXAMPLES } = lessonExamples;

const topics = content.auralGrades.flatMap((g) => g.topics);
const all = Object.entries(EXAMPLES).flatMap(([id, list]) => list.map((x, i) => [`${id} #${i + 1}`, x]));
const stavesOf = (spec) => spec.staves || [spec];
const voicesOf = (stave) => stave.voices || [stave.notes];
const draws = (topic, objectiveId, n = 25) => Array.from({ length: n }, (_, i) => topic.questions.forObjective(objectiveId, rng.create(`${objectiveId}-${i}`)));
const objectives = topics.flatMap((t) => t.objectives.map((o) => [o.id, t]));

afterEach(() => vi.restoreAllMocks());

describe("aural lesson examples", () => {
  it("let the learner hear something in every lesson", () => {
    topics.forEach((t) => expect((t.examples || []).filter((x) => x.sound).length, t.id).toBeGreaterThan(0));
    Object.keys(EXAMPLES).forEach((id) => expect(topics.find((t) => t.id === id)?.examples, id).toBe(EXAMPLES[id]));
  });

  it.each(all)("%s has a caption, a text alternative and playable sound", (_id, { caption, spec, sound }) => {
    expect(N.plainText(caption)).toBeTruthy();
    expect(N.describe(spec)).toBeTruthy();
    sound.forEach((e) => {
      expect(e.beats).toBeGreaterThan(0);
      expect(e.notes.length).toBeGreaterThan(0);
      e.notes.forEach((n) => expect(Number.isFinite(typeof n === "number" ? n : M.spelledToMidi(n))).toBe(true));
    });
  });

  it.each(all.filter(([, x]) => stavesOf(x.spec)[0].timeSignature))("%s fills its bars", (_id, { spec }) => {
    const totals = stavesOf(spec).flatMap((stave) => voicesOf(stave).map((voice) => {
      const { bar } = RM.metre(stave.timeSignature);
      const heads = voice.map((c) => [].concat(c)[0]);
      const spans = RM.spans({ events: heads.map((n) => ({ duration: n.duration || "q", dots: n.dots || 0 })) });
      const ends = [...stave.barlines, heads.length - 1];
      ends.forEach((end, i) => expect(spans[end][1] - spans[i ? ends[i - 1] + 1 : 0][0], `bar ${i + 1}`).toBe(bar));
      return spans[heads.length - 1][1];
    }));
    expect(new Set(totals).size).toBe(1);
  });

  it.each(all.filter(([, x]) => (x.spec.staves || [])[1]?.figures))("%s has no consecutive 5ths or octaves", (_id, { spec }) => {
    const [upper, lower] = spec.staves.map((s) => s.notes.map((c) => [].concat(c)));
    const chords = lower.map((b, i) => M.byPitch([...b, ...upper[i]]));
    chords.slice(1).forEach((chord, i) => expect(M.consecutives(chords[i], chord), `chord ${i + 2}`).toEqual([]));
  });
});

describe("sounds for after an answer", () => {
  const sightSinging = objectives.filter(([id]) => id.includes(".sight-sing"));
  const changes = objectives.filter(([id]) => /\.(spot-change|change-type)|change/.test(id));

  it("cover Grades 4 to 8 for sight-singing and 1 to 3 for changes", () => {
    expect(sightSinging).toHaveLength(5);
    expect(changes).toHaveLength(3);
  });

  it.each(sightSinging)("%s: the line sung can be heard, in the clef chosen", (id, topic) => {
    const heard = vi.spyOn(audio, "sequenceRhythm").mockImplementation(() => {});
    draws(topic, id, 8).forEach((q) => {
      ["bass", "treble"].forEach((clef) => {
        q.micTask.reading.choose?.(clef);
        q.afterwards[0].play();
        const targets = q.micTask.targets.map((t) => t.midi);
        const notes = heard.mock.lastCall[0];
        expect(notes.map((n) => n - notes[0])).toEqual(targets.map((n) => n - targets[0]));
        expect(notes[0] % 12).toBe(targets[0] % 12);
      });
    });
  });

  it.each(sightSinging)("%s: the key chord and the first note to sing come first", (id, topic) => {
    const note = vi.spyOn(audio, "note").mockImplementation(() => {});
    vi.spyOn(audio, "sequenceRhythm").mockImplementation(() => {});
    draws(topic, id).forEach((q) => {
      q.audio();
      expect(q.lead.note ?? note.mock.lastCall[0]).toBe(q.micTask.targets[0].midi);
      expect(q.lead.chord).toHaveLength(3);
    });
  });

  it.each(changes)("%s: both playings can be heard apart, and what changed is marked", (id, topic) => {
    const heard = vi.spyOn(audio, "sequenceRhythm").mockImplementation(() => {});
    draws(topic, id).forEach((q) => {
      const [first, second] = q.afterwards.map(({ play }) => { play(); return heard.mock.lastCall.slice(0, 2); });
      const differ = first[0].map((n, i) => n !== second[0][i] || first[1][i] !== second[1][i]);
      const specs = [...q.explanation.matchAll(/data-staff="([^"]*)"/g)].map((m) => JSON.parse(m[1].replace(/&quot;/g, "\"").replace(/&amp;/g, "&")));
      expect(specs).toHaveLength(2);
      const marks = specs.map((s) => s.notes.map((n) => !!n.mark));
      expect(marks).toEqual([differ, differ]);
      expect(specs.map((s) => s.notes.map((n) => M.spelledToMidi(n) % 12))).toEqual([first[0], second[0]].map((l) => l.map((n) => n % 12)));
    });
  });
});
