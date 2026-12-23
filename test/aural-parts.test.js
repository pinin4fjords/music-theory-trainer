import { describe, it, expect, vi } from "vitest";
import M from "../src/music.js";
import audio from "../src/audio.js";
import features from "../src/content/aural/generators/features.js";
import phraseEngine from "../src/content/aural/phrase-engine.js";
import { families, leadingFaults } from "./choice-checks.js";

const { content, rng } = globalThis.MTT;
const { pcOf } = globalThis.MTT.auralGen;

const CONSONANT = [0, 3, 4, 7, 8, 9];
const PERFECT = [0, 7];

// The lines a question sounds together at its first playing, top first, and
// how many times it plays them.
function linesOf(q) {
  const playings = [[]];
  const line = vi.spyOn(audio, "sequenceRhythm").mockImplementation((notes) => { playings.at(-1).push(notes); });
  const after = vi.spyOn(audio, "after").mockImplementation((fn) => { playings.push([]); fn(); return 0; });
  const others = ["note", "chord", "events", "sequence", "sequencePair"].filter((name) => audio[name])
    .map((name) => vi.spyOn(audio, name).mockImplementation(() => {}));
  q.audio();
  [line, after, ...others].forEach((spy) => spy.mockRestore());
  return { lines: playings[0], playings };
}

// What is wrong with two or three lines said to be in a key.
function faults(lines, key, mode) {
  const tonic = M.pitchClass(key);
  const above = (n) => pcOf(n - tonic);
  const out = [];
  const say = (bad, text) => { if (bad) out.push(text); };
  say(above(lines[0].at(-1)) !== 0, "the top line ends away from the key note");
  say(above(lines.at(-1).at(-1)) !== 0, "the lowest line ends away from the key note");
  say(!lines[0].map(above).includes(mode === "major" ? 4 : 3), "the top line lacks the 3rd");
  lines.forEach((line, i) => {
    say(line.length < 4, `line ${i} is too short to remember`);
    say(new Set(line).size === 1, `line ${i} is one repeated note`);
    say(Math.max(...line) - Math.min(...line) > 12, `line ${i} is wider than an octave`);
    out.push(...phraseEngine.melodicFaults(line, tonic, mode));
    if (mode === "minor") out.push(...leadingFaults(line, tonic));
    lines.slice(i + 1).forEach((lower) => {
      const apart = line.map((n, k) => n - lower[k]);
      say(apart.some((semis) => semis < 0), "lines cross");
      say(apart.some((semis) => !CONSONANT.includes(semis % 12)), "lines clash");
      say(apart.some((semis, k) => k > 0 && PERFECT.includes(semis % 12) && semis % 12 === apart[k - 1] % 12
        && (line[k] - line[k - 1]) * (lower[k] - lower[k - 1]) > 0), "parallel 5ths or octaves");
    });
  });
  return out;
}

describe("music in two or three parts settles in its key, with lines that fit together", () => {
  it("in every aural objective that has a line to pick out", () => {
    const reached = {};
    for (const { id, topic } of families(content.auralGrades)) {
      const draw = (i) => topic.questions.forObjective(id, rng.create(`parts-${id}-${i}`));
      if (!draw(0).audio || !draw(0).micTask || linesOf(draw(0)).lines.length < 2) continue;
      const lengths = new Set();
      const keys = new Set();
      for (let i = 0; i < 400; i++) {
        const q = draw(i);
        const { lines, playings } = linesOf(q);
        const [key, mode] = q.micTask.key.split(" ");
        const shown = `${id} ${i}, ${q.micTask.key}: ${lines.map((l) => l.join(" ")).join(" / ")}`;
        expect(faults(lines, key, mode), shown).toEqual([]);
        const sung = q.micTask.targets.map((t) => t.midi);
        expect(lines, shown).toContainEqual(sung);
        expect(pcOf(sung.at(-1)), shown).toBe(M.pitchClass(key));
        expect(playings, shown).toEqual([lines, lines]);
        lengths.add(sung.length);
        keys.add(q.micTask.key);
      }
      reached[id] = { lengths: [...lengths].sort(), keys: keys.size };
    }
    const expected = { lengths: [4, 5, 6, 7, 8], keys: 14 };
    expect(reached).toEqual({
      "aural-pitch.echo-upper.perform.g6": expected,
      "aural-pitch.echo-lower.perform.g7": expected,
      "aural-pitch.echo-lowest.perform.g8": expected,
    });
  });

  it("in a texture piece for two lines", () => {
    const r = rng.create("parts-texture");
    const pieces = Array.from({ length: 600 }, () => features.piece(r, 7, ["texture", "tonality"], ["2/4", "3/4", "4/4"]))
      .filter((p) => p.stim.source.kind !== "excerpt" && p.facts.texture === "twoLines");
    expect(pieces.length).toBeGreaterThan(20);
    for (const p of pieces) {
      const lines = ["melody", "inner"].map((voice) => p.stim.score.events.filter((e) => e.voice === voice).map((e) => e.notes[0]));
      expect(faults(lines, p.facts.key, p.facts.mode)).toEqual([]);
    }
  });
});
