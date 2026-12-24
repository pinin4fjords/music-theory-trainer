// The music composed for an aural question has in it what the question says it
// has, and neither its length nor its source gives the answer away.
import { describe, it, expect } from "vitest";
import auralData from "../src/content/aural/data.js";
import auralHelpers from "../src/content/aural/helpers.js";
import excerpts from "../src/content/aural/excerpts.js";
import exam from "../src/content/aural/exam.js";
import featuresGen from "../src/content/aural/generators/features.js";
import performance from "../src/content/aural/performance.js";
import topicsApi from "../src/core/topics.js";

const { auralGen, rng, content, music: M } = globalThis.MTT;
const { MELODY_SPECS, MULTI_PART_SPEC } = auralData;
const sum = (list) => list.reduce((a, b) => a + b, 0);
const share = (list, test) => list.filter(test).length / list.length;
const width = (line) => Math.max(...line) - Math.min(...line);

describe("composed melodies", () => {
  const drawn = (id, count = 400) => {
    const spec = MELODY_SPECS[id];
    const r = rng.create("composed-" + id);
    const make = spec.metres ? auralHelpers.metredMelody : auralGen.generateMelody;
    return Array.from({ length: count }, () => make(r, spec));
  };

  it.each(Object.keys(MELODY_SPECS))("%s: never stays on one note, and fills its bars", (id) => {
    drawn(id).forEach((m) => {
      expect(width(m.notes)).toBeGreaterThan(0);
      expect(sum(m.durations)).toBe(m.bars * m.beatsPerBar);
    });
  });

  it.each(["g6SightSing", "g7SightSing", "g8SightSing"])("%s: sounds the key note and ends on a note of the key chord", (id) => {
    drawn(id).forEach(({ degrees }) => {
      expect(degrees.some((d) => (d + 7) % 7 === 0), degrees.join(" ")).toBe(true);
      expect([0, 2, 4]).toContain((degrees.at(-1) + 7) % 7);
    });
  });

  it("has enough notes to be worth remembering, in more than one time, and more at each stage", () => {
    const fewest = { g1Echo: 4, g2Echo: 5, g3Echo: 5, g1Change: 4, g3Change: 7, g4Memory: 7, g5Memory: 9 };
    const mean = {};
    Object.entries(fewest).forEach(([id, least]) => {
      const melodies = drawn(id);
      expect(Math.min(...melodies.map((m) => m.notes.length)), id).toBeGreaterThanOrEqual(least);
      expect(new Set(melodies.map((m) => m.beatsPerBar)).size, id).toBeGreaterThan(1);
      expect(melodies.some((m) => m.durations.includes(0.5)), id).toBe(true);
      mean[id] = sum(melodies.map((m) => m.notes.length)) / melodies.length;
    });
    expect(mean.g2Echo).toBeGreaterThan(mean.g1Echo);
    expect(mean.g3Echo).toBeGreaterThan(mean.g2Echo);
    expect(mean.g4Memory).toBeGreaterThan(mean.g3Echo);
    expect(mean.g5Memory).toBeGreaterThan(mean.g4Memory + 1);
  });

  it("uses the range its grade adds", () => {
    expect(share(drawn("g2Echo"), (m) => m.degrees.includes(4))).toBeGreaterThan(0.65);
    expect(share(drawn("g4Memory"), (m) => width(m.notes) > 7)).toBeGreaterThan(0.45);
    expect(share(drawn("g5Memory"), (m) => width(m.notes) > 7)).toBeGreaterThan(0.75);
    const r = rng.create("composed-parts");
    const upper = Array.from({ length: 200 }, () => auralGen.generateParts(r, MULTI_PART_SPEC, 2).melody);
    expect(share(upper, (m) => width(m.notes) > 7)).toBeGreaterThan(0.4);
    expect(upper.some((m) => m.durations.includes(1.5))).toBe(true);
  });

  it("keeps a set of echoes in the time that is counted in", () => {
    const r = rng.create("composed-echo-time");
    ["g1", "g2", "g3"].forEach((grade) => {
      const topic = topicsApi.list(content, { quizable: true }).find((t) => t.id === `${grade}-aural-sing`);
      const times = new Set();
      for (let i = 0; i < 40; i++) {
        const { lead, micTask } = topic.questions(r);
        micTask.phrases.forEach((p) => expect(p.durationBeats).toBe(lead.beats));
        times.add(lead.beats / 2);
      }
      expect(times, grade).toEqual(new Set([2, 3, 4]));
    });
  });
});

describe("a changed phrase", () => {
  const drawn = (id) => {
    const r = rng.create("composed-change-" + id);
    return Array.from({ length: 1500 }, () => auralGen.generateChangedPhrase(r, MELODY_SPECS[id], { allowRhythm: true }));
  };

  it.each(["g1Change", "g3Change"])("%s: a rhythm change keeps every bar full and the notes the same", (id) => {
    drawn(id).filter(({ change }) => change.kind === "rhythm").forEach(({ melody, change }) => {
      const { original, modified, index, longer } = change;
      expect(modified.notes).toEqual(original.notes);
      expect(modified.durations[index] > original.durations[index]).toBe(longer);
      expect(modified.durations.flatMap((d, i) => (d === original.durations[i] ? [] : [i]))).toEqual([index, index + 1]);
      const downbeats = (durations) => {
        let at = 0;
        const starts = new Set(durations.map((d) => { const start = at; at += d; return start; }));
        return Array.from({ length: melody.bars }, (_, bar) => starts.has(bar * melody.beatsPerBar)).concat(at);
      };
      expect(downbeats(modified.durations)).toEqual(downbeats(original.durations));
      expect(downbeats(modified.durations).every(Boolean)).toBe(true);
    });
  });

  it.each(["g1Change", "g3Change"])("%s: what changed, which way and where are each as likely", (id) => {
    const all = drawn(id).map((x) => x.change);
    const even = (list, test, what) => {
      expect(share(list, test), what).toBeGreaterThan(0.43);
      expect(share(list, test), what).toBeLessThan(0.57);
    };
    const [pitch, rhythm] = ["pitch", "rhythm"].map((kind) => all.filter((c) => c.kind === kind));
    even(all, (c) => c.kind === "pitch", "kind");
    even(all, (c) => c.position === "end", "place");
    even(pitch, (c) => c.direction === "up", "pitch direction");
    even(rhythm, (c) => c.longer, "rhythm direction");
  });

  it("is as long, on average, whichever kind of change follows", () => {
    ["g1Change", "g3Change"].forEach((id) => {
      const count = (kind) => {
        const some = drawn(id).filter((x) => x.change.kind === kind);
        return sum(some.map((x) => x.melody.notes.length)) / some.length;
      };
      expect(Math.abs(count("pitch") - count("rhythm")), id).toBeLessThan(0.3);
    });
  });
});

describe("composed style clips", () => {
  const device = (word) => featuresGen.DEVICES.find((d) => d.desc.includes(word));
  const clips = (word) => {
    const r = rng.create("composed-" + word);
    return Array.from({ length: 100 }, () => device(word).compose(r));
  };
  const line = (score, voice = "melody") => score.events.filter((e) => e.voice === voice);
  const pitches = (score) => line(score).map((e) => e.notes[0]);
  const steps = (notes) => notes.slice(1).map((n, i) => n - notes[i]);

  it.each(["turn", "Alberti", "chromatic", "whole-tone"])("%s: is different each time", (word) => {
    expect(new Set(clips(word).map(({ score }) => JSON.stringify(score.events))).size).toBeGreaterThan(12);
  });

  it("turn: every figure goes above and below its note, each starting a step lower", () => {
    clips("turn").forEach(({ score, perf }) => {
      const notes = pitches(score);
      const starts = [];
      for (let i = 0; i + 5 < notes.length; i += 5) {
        const [main, above, back, below, last] = notes.slice(i, i + 5);
        expect([back, last]).toEqual([main, main]);
        expect(above - main).toBeGreaterThan(0);
        expect(above - main).toBeLessThanOrEqual(2);
        expect(main - below).toBeGreaterThan(0);
        expect(main - below).toBeLessThanOrEqual(2);
        starts.push(main);
      }
      expect(starts.length).toBeGreaterThanOrEqual(3);
      steps(starts).forEach((s) => expect([-1, -2]).toContain(s));
      expect(perf.tempo.change).toBeUndefined();
    });
  });

  it("Alberti: a tune sounds above chords broken low, high, middle, high", () => {
    clips("Alberti").forEach(({ score }) => {
      const inner = line(score, "inner").filter((e) => e.notes.length === 1);
      expect(inner.length).toBe(24);
      for (let i = 0; i < inner.length; i += 4) {
        const [low, high, mid, again] = inner.slice(i, i + 4).map((e) => e.notes[0]);
        expect(low).toBeLessThan(mid);
        expect(mid).toBeLessThan(high);
        expect(again).toBe(high);
      }
      expect(new Set(pitches(score)).size).toBeGreaterThan(2);
      expect(Math.min(...pitches(score))).toBeGreaterThan(Math.max(...inner.map((e) => e.notes[0])));
    });
  });

  it("chromatic: a semitone fills a step of the tune, over a pulse that bends and a swell", () => {
    clips("chromatic").forEach(({ score, perf }) => {
      const scale = new Set(M.scale(score.key, "major").map((n) => M.spelledToMidi(n) % 12));
      const notes = pitches(score);
      const outside = notes.flatMap((n, i) => (scale.has(n % 12) ? [] : [i]));
      expect(outside.length).toBe(1);
      const [i] = outside;
      expect(Math.abs(notes[i + 1] - notes[i - 1])).toBe(2);
      expect(notes[i] * 2).toBe(notes[i - 1] + notes[i + 1]);

      const beats = performance.render({ ...score, events: Array.from({ length: 13 }, (_, at) => ({ at, beats: 1, notes: [60], voice: "melody" })) }, perf);
      const lengths = beats.map((e) => e.beats);
      expect(Math.max(...lengths) / Math.min(...lengths)).toBeGreaterThan(1.5);
      expect(Math.min(...lengths)).toBeGreaterThan(0);
      const loud = beats.map((e) => e.vel);
      expect(Math.max(...loud.slice(4, 9))).toBeGreaterThan(1.5 * Math.max(loud[0], loud.at(-1)));
    });
  });

  it("whole-tone: every step is a tone, and no two notes in a row are as long", () => {
    clips("whole-tone").forEach(({ score }) => {
      steps(pitches(score)).forEach((s) => expect(Math.abs(s)).toBe(2));
      line(score).slice(1).forEach((e, i) => expect(e.beats).not.toBe(line(score)[i].beats));
      expect(width(pitches(score))).toBeGreaterThanOrEqual(10);
    });
  });
});

// A learner can tell real music from composed, so neither may rule an answer out.
describe("real and composed music", () => {
  const plain = (label) => label.replace(/<[^>]+>/g, "").replace(/ \([Vi]+-[iv]+\)/i, "");
  const objectives = topicsApi.list(content, { quizable: true })
    .flatMap((topic) => topic.objectives.map(({ id }) => ({ id, topic })))
    .filter(({ id }) => id.startsWith("aural-"));

  it.each(objectives.map(({ id, topic }) => [id, topic]))("%s: every choice is right about as often with either", (id, topic) => {
    const counts = {};
    for (let i = 0; i < 400; i++) {
      const q = topic.questions.forObjective(id, rng.create(`source-${i}`));
      if (!q.choices || q.micTask || !q.meta.stimulus) return;
      const { source } = q.meta.stimulus;
      const at = (counts[source] ||= {});
      q.choices.forEach((c) => {
        const k = plain(c);
        at[k] ||= { offered: 0, right: 0, of: q.choices.length };
        at[k].offered += 1;
        if (c === q.answer) at[k].right += 1;
      });
    }
    if (Object.keys(counts).length < 2) return;
    Object.entries(counts).forEach(([source, choices]) => Object.entries(choices).forEach(([choice, c]) => {
      if (c.offered < 40) return;
      expect(c.right / c.offered, `${choice} (${source})`).toBeGreaterThan(0.4 / c.of);
    }));
  });

  it("a test's piece may keep a steady tempo, real or not", () => {
    const steady = { excerpt: 0, generated: 0 };
    const asked = { excerpt: 0, generated: 0 };
    for (let i = 0; i < 300; i++) {
      const { tests } = exam.build(2, `steady-${i}`);
      const q = tests.find((t) => t.id === "D").parts[0].items[1];
      const { source } = q.meta.stimulus;
      asked[source] += 1;
      if (q.answer === "Staying the same") steady[source] += 1;
    }
    Object.keys(asked).forEach((source) => {
      expect(steady[source] / asked[source], source).toBeGreaterThan(0.2);
      expect(steady[source] / asked[source], source).toBeLessThan(0.47);
    });
  });

  it("calls a real tempo steady only where the score has no words to change it", () => {
    const r = rng.create("steady-words");
    for (let i = 0; i < 300; i++) {
      const q = featuresGen.tempoQuestion(7)(r);
      if (q.answer !== "Staying the same" || q.meta.stimulus.source !== "excerpt") continue;
      const ex = excerpts.matching("metre").find((e) => e.id === q.meta.stimulus.excerptId);
      expect(ex.marks.texts).toEqual([]);
    }
  });
});
