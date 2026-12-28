/**
 * What each piece of music is heard on: the instrument it is written for, wherever one is
 * named, and the piano in anything the exam plays on one.
 */
import { describe, it, expect, beforeAll, afterEach, vi } from "vitest";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import instrumentsData from "../src/content/data/instruments.js";
import instrumentSounds from "../src/content/instrument-sounds.js";
import realMusic from "../src/content/real-music.js";
import scoreReading from "../src/content/score-reading.js";
import partLayout from "../src/part-layout.js";
import { read, root } from "./shipped-files.js";

const { audio, audioSampler, content, music: M, rng } = globalThis.MTT;
const DRAWS = 25;
const { PLAYERS } = audioSampler;

beforeAll(() => realMusic.load());
afterEach(() => vi.restoreAllMocks());

const topicOf = (id) => [...content.grades, ...content.auralGrades].flatMap((g) => g.topics).find((t) => (t.objectives || []).some((o) => o.id === id));

/** Questions on an objective, each with the events its sound plays. */
function heard(id) {
  const r = rng.create(`players ${id}`);
  const { questions } = topicOf(id);
  return Array.from({ length: DRAWS }, () => {
    const q = questions.forObjective(id, r);
    const list = [];
    vi.spyOn(audio, "events").mockImplementation((events) => { list.push(...events); });
    if (q.audio) q.audio();
    return { q, list, players: new Set(list.map((e) => e.player || "piano")) };
  });
}
const text = (q) => q.prompt.replace(/<div[\s\S]*$/, "").replace(/<[^>]+>/g, "");
const NAMES = instrumentsData.INSTRUMENTS.map((i) => i.name).filter((name) => PLAYERS.includes(name));

describe("music for a named instrument is heard on it", () => {
  it.each(["terminology.instruments.passage", "analysis.extract.g4", "analysis.extract.g5", "harmony.compose.twelve", "harmony.writing.trio"])("%s", (id) => {
    let named = 0;
    for (const { q, players } of heard(id)) {
      const isFor = /trio sonata/.test(q.prompt) ? ["violin", "cello"]
        : /passage is for the|for (?:<b>)?(?:viol|flute|oboe|cello|bassoon)/.test(q.prompt) ? NAMES.filter((name) => text(q).includes(name)) : null;
      if (!isFor) continue;
      named++;
      for (const player of players) expect(isFor, text(q)).toContain(player);
    }
    expect(named).toBeGreaterThan(0);
  });

  it("every part of every real score has a player, at a pitch that instrument has", () => {
    const { SOUNDING_RANGES } = instrumentsData;
    const SLACK = 12;
    for (const extract of realMusic.data().scores.SCORES) {
      const score = scoreReading.read(extract);
      for (const { midi, part } of scoreReading.heard(score)) {
        const { name, player } = score.parts[part].instrument;
        expect(PLAYERS, name).toContain(player);
        const range = SOUNDING_RANGES[player];
        if (!range) continue;
        const [low, high] = range.map(([n, octave]) => M.spelledToMidi(M.parseSpelled(n.replace("♭", "b"), octave)));
        expect(midi, `${extract.id} ${name}`).toBeGreaterThanOrEqual(low - SLACK);
        expect(midi, `${extract.id} ${name}`).toBeLessThanOrEqual(high + SLACK);
      }
    }
  });
});

describe("four-part writing", () => {
  it("gives each voice an instrument of its own, and keyboard style the piano", () => {
    const voices = partLayout.PLAYERS.voices.flat();
    expect(new Set(voices).size).toBe(4);
    for (const player of voices) expect(PLAYERS).toContain(player);
    const isKeyboard = ({ q }) => q.buildTask.parts.styles[0] === "keyboard";
    const drawn = ["chord", "join", "passage", "keyboard", "whole"].flatMap((kind) => heard(`harmony.four-part.${kind}`)).filter(({ q }) => q.buildTask && q.buildTask.parts);
    expect(drawn.length).toBeGreaterThan(0);
    for (const x of drawn) for (const player of x.players) {
      if (isKeyboard(x)) expect(player).toBe("piano");
      else expect(voices).toContain(player);
    }
  });
});

describe("aural questions", () => {
  const ids = content.auralGrades.flatMap((g) => g.topics).flatMap((t) => (t.objectives || []).map((o) => o.id));
  it.each(ids)("%s is played on the piano, as in the exam", (id) => {
    for (const { players } of heard(id)) for (const player of players) expect(player).toBe("piano");
  });
});

describe("the tune on each instrument", () => {
  it.each(instrumentSounds.NAMES)("%s has a sound and plays inside its range", (name) => {
    expect(PLAYERS).toContain(name);
    const range = instrumentsData.SOUNDING_RANGES[name];
    const midis = instrumentSounds.tuneOn(name).flatMap((e) => e.notes).map(M.spelledToMidi);
    expect(midis.length).toBeGreaterThan(3);
    if (!range) return;
    const [low, high] = range.map(([n, octave]) => M.spelledToMidi(M.parseSpelled(n.replace("♭", "b"), octave)));
    expect(Math.min(...midis)).toBeGreaterThanOrEqual(low);
    expect(Math.max(...midis)).toBeLessThanOrEqual(high);
  });
});

describe("vendored files", () => {
  it("are each in the notices with the hash of the file shipped", () => {
    const notices = read("THIRD_PARTY_NOTICES.md");
    const files = fs.readdirSync(path.join(root, "src/vendor"), { recursive: true }).map(String).filter((f) => f.endsWith(".js"));
    expect(files.length).toBeGreaterThan(PLAYERS.length);
    for (const file of files) {
      const hash = createHash("sha256").update(fs.readFileSync(path.join(root, "src/vendor", file))).digest("hex");
      expect(notices, file).toContain(path.basename(file));
      expect(notices, file).toContain(hash);
    }
  });
});
