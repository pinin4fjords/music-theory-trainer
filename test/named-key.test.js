import { describe, it, expect, vi } from "vitest";
import audio from "../src/audio.js";
import { families, pcOf } from "./choice-checks.js";

const { content, rng, music: M, notation: N } = globalThis.MTT;

const KEY_NAME = /\b([A-G][♯♭]?) (major|minor)\b/gu;
const ascii = (name) => name.replace("♭", "b").replace("♯", "#");

// The first line of notes a question plays, or null when it plays chords.
function heard(q) {
  let line = null;
  const spies = ["sequence", "sequencePair", "sequenceRhythm"].map((play) =>
    vi.spyOn(audio, play).mockImplementation((notes) => { line = notes; }));
  q.audio();
  spies.forEach((spy) => spy.mockRestore());
  return line;
}

// The keys named in a question whose music is a melody, or a bar to transpose.
function keysNamed(q) {
  const text = N.plainText(`${q.prompt} ${q.explanation}`);
  if (q.extract || !/\bmelody\b|the same bar/.test(text)) return [];
  return [...text.matchAll(KEY_NAME)].map(([, tonic, mode]) => ({ tonic: ascii(tonic), mode }));
}

function faults(notes, { tonic, mode }) {
  const third = mode === "major" ? 4 : 3;
  const above = notes.map((n) => (pcOf(n) - M.pitchClass(tonic) + 12) % 12);
  return [
    above.at(-1) !== 0 && "ends away from the key note",
    !above.includes(third) && "never sounds the 3rd",
    notes.slice(1).some((n, i) => !/^(perfect|major|minor)$/.test(M.interval(notes[i], n).quality)) && "has an augmented or diminished interval",
  ].filter(Boolean);
}

describe("a written melody said to be in a key", () => {
  it("ends on its key note, sounds its 3rd and moves by no awkward interval, in every objective", () => {
    const reached = new Set();
    for (const { id, topic } of families(content.grades)) {
      if (id.startsWith("analysis.extract")) continue;
      for (let i = 0; i < 120; i++) {
        const q = topic.questions.forObjective(id, rng.create(`named-key-${id}-${i}`));
        const keys = keysNamed(q);
        // The last two notes of a melody, to be harmonised, play as chords.
        const notes = keys.length ? heard(q) : null;
        if (!notes) continue;
        reached.add(id);
        const found = keys.map((key) => faults(notes, key));
        expect(found.some((list) => !list.length), `${id} ${i}: ${N.plainText(q.prompt)} ${notes.map((n) => M.spelledName(n)).join(" ")}: ${found[0]}`).toBe(true);
      }
    }
    expect([...reached]).toEqual(expect.arrayContaining(["keys.signature.g1", "keys.signature.minor.g2", "keys.signature.minor.g3", "keys.signature.g4",
      "keys.identify.g5", "notation.rewrite.octave.g3", "notation.rewrite.clef.g4", "notation.rewrite.clef.g5", "notation.transpose.melody", "notation.transpose.instrument"]));
  }, 30000);
});

describe("choices of which notes need, or do not need, an accidental", () => {
  it("never differ over the last note, which is always the key note", () => {
    let asked = 0;
    for (const { id, topic } of families(content.grades).filter((f) => /^keys\.(signature|identify)/.test(f.id))) {
      for (let i = 0; i < 150; i++) {
        const q = topic.questions.forObjective(id, rng.create(`last-note-${id}-${i}`));
        if (!/^accidentals-/.test(q.meta?.examForm || "")) continue;
        asked += 1;
        expect(new Set(q.choices.map((c) => /6th/.test(c))).size, q.choices.join(" | ")).toBe(1);
      }
    }
    expect(asked).toBeGreaterThan(50);
  });
});
