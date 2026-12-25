// Grade 5 chords and cadences asked about within music.
import { describe, it, expect } from "vitest";
import cadenceMelody from "../src/content/generators/cadence-melody.js";
import fourParts from "../src/content/four-parts.js";
import RM from "../src/rhythm-model.js";
import { families } from "./choice-checks.js";

const { content, rng, music: M, notation: N, curriculum } = globalThis.MTT;
const byId = new Map(families(content.grades).map((f) => [f.id, f]));
const ask = (id, n, seed = id) => {
  const r = rng.create(seed);
  return Array.from({ length: n }, () => byId.get(id).topic.questions.forObjective(id, r));
};

const NUMERALS = ["I", "ii", "IV", "V"];
const CADENCES = ["V-I", "IV-I", "I-V", "ii-V", "IV-V"];
const tones = (key, numeral) => M.triad(key, "major", M.romanDegree(numeral)).map((n) => n.letter);

// Each phrase of a question as its bracketed groups of notes, by letter.
const phrasesOf = (q) => N.staffSpecs(q.prompt).map((stave) => stave.brackets
  .map(([from, to, letter]) => ({ letter, notes: stave.notes.slice(from, to + 1) })));

// The chords a careful learner could give a group: its first note has to belong, and any
// other either belongs or moves by step from the last note and on to the next.
function fits(key, notes) {
  const step = (a, b) => Math.abs(M.diatonic(a) - M.diatonic(b)) === 1;
  return NUMERALS.filter((numeral) => notes.every((n, i) => tones(key, numeral).includes(n.letter)
    || (i > 0 && step(notes[i - 1], n) && (i === notes.length - 1 || step(n, notes[i + 1])))));
}

describe("choosing chords for the cadences of a melody", () => {
  const qs = ask("harmony.cadence.chords-for-melody", 400);

  it("asks for five chords, in brackets lettered A to E over two phrases", () => {
    for (const q of qs) {
      expect(q.extract.parts).toHaveLength(5);
      const phrases = phrasesOf(q);
      expect(phrases.map((p) => p.length).sort()).toEqual([2, 3]);
      const letters = phrases.flat().map((g) => g.letter);
      expect(letters.join("")).toBe("ABCDE");
      q.extract.parts.forEach((part, i) => {
        expect(N.plainText(part.prompt)).toContain(`group ${letters[i]}`);
        expect(part.choices).toEqual(NUMERALS);
      });
      expect(curriculum.WRITTEN_SCOPE[5].cadenceKeys).toContain(q.meta.key);
    }
  });

  it("has one set of chords that fits the notes and closes each phrase with a cadence", () => {
    for (const q of qs) {
      let at = 0;
      for (const phrase of phrasesOf(q)) {
        const answers = q.extract.parts.slice(at, at += phrase.length).map((p) => p.answer);
        const solutions = phrase.reduce((rows, { notes }) => rows.flatMap((row) => fits(q.meta.key, notes).map((c) => [...row, c])), [[]])
          .filter((row) => CADENCES.includes(row.slice(-2).join("-")));
        expect(solutions, q.a11yText).toEqual([answers]);
      }
    }
  });

  it("fills every bar, and moves by no awkward interval", () => {
    for (const q of qs) {
      const staves = N.staffSpecs(q.prompt);
      const { timeSignature } = staves[0];
      for (const stave of staves) {
        const starts = [0, ...stave.barlines.map((i) => i + 1)];
        const bars = starts.map((from, i) => stave.notes.slice(from, starts[i + 1]).reduce((sum, n) => sum + RM.valueTicks(n.duration, n.dots), 0));
        expect(bars).toEqual(Array(4).fill(RM.metre(timeSignature).bar));
      }
      const notes = staves.flatMap((s) => s.notes);
      notes.slice(1).forEach((n, i) => expect(M.interval(notes[i], n).quality, q.a11yText).toMatch(/^(perfect|major|minor)$/));
    }
  });

  it("often has a passing note to set aside, and a chord only the cadence settles", () => {
    const groups = qs.flatMap((q) => {
      const answers = q.extract.parts.map((p) => p.answer);
      return phrasesOf(q).flat().map(({ notes }, i) => ({ notes, answer: answers[i], key: q.meta.key }));
    });
    const share = (test) => groups.filter(test).length / groups.length;
    expect(share(({ notes, answer, key }) => notes.some((n) => !tones(key, answer).includes(n.letter)))).toBeGreaterThan(0.15);
    expect(share(({ notes, key }) => fits(key, notes).length > 1)).toBeGreaterThan(0.15);
  });

  it("makes no one chord a good guess", () => {
    const counts = {};
    qs.forEach((q) => q.extract.parts.forEach((p) => { counts[p.answer] = (counts[p.answer] || 0) + 1; }));
    NUMERALS.forEach((c) => {
      expect(counts[c] / (qs.length * 5), c).toBeGreaterThan(0.1);
      expect(counts[c] / (qs.length * 5), c).toBeLessThan(0.4);
    });
  });

  it("allows a chord whatever a learner could hear as belonging to it", () => {
    expect(cadenceMelody.couldBe([0])).toEqual([1, 4]);
    expect(cadenceMelody.couldBe([6, 7, 8])).toEqual([5]);
    expect(cadenceMelody.couldBe([1, 3])).toEqual([2, 5]);
  });
});

describe("cadences in four parts", () => {
  const { setChords } = fourParts;
  const LINES = [[1, 5, 1], [2, 5, 1], [1, 4, 1], [1, 4, 5], [1, 2, 5], [4, 1, 5], [5, 1, 5], [4, 5, 6], [2, 5, 6], [1, 5, 6]];

  it.each(["C", "G", "D", "F"].flatMap((key) => LINES.map((line) => [key, line])))("%s major, %j: complete chords, well led", (key, line) => {
    const leading = M.scale(key, "major")[6];
    for (let i = 0; i < 25; i++) {
      const chords = setChords(rng.create(`${key}${line}${i}`), key, line);
      chords.forEach((notes, k) => {
        const triad = M.triad(key, "major", line[k]).map((n) => n.letter);
        expect(new Set(notes.map((n) => n.letter))).toEqual(new Set(triad));
        expect(notes[0].letter).toBe(triad[0]);
        expect(M.byPitch(notes)).toEqual(notes);
        if (!k) return;
        expect(M.consecutives(chords[k - 1], notes)).toEqual([]);
        chords[k - 1].forEach((n, part) => {
          if (line[k - 1] === 5 && n.letter === leading.letter) expect(M.spelledToMidi(notes[part]) - M.spelledToMidi(n)).toBe(1);
        });
      });
    }
  });

  it.each(["harmony.cadence.identify", "harmony.cadence.interrupted"])("%s asks about them on two staves as well as in block chords", (id) => {
    const grand = ask(id, 300).filter((q) => N.staffSpecs(q.prompt)[0].staves).length / 300;
    expect(grand).toBeGreaterThan(0.55);
    expect(grand).toBeLessThan(0.85);
  });
});

describe("naming chords by position", () => {
  const LABEL = /^(?:[iv]+°?|[IV]+)[abc]$/;

  it("puts a letter on every Grade 5 choice, right for the lowest note", () => {
    for (const q of ask("harmony.chord.function-inversion", 300).filter((x) => x.meta.type === "chordId")) {
      q.choices.forEach((c) => expect(c).toMatch(LABEL));
      expect(q.answer.slice(-1)).toBe("abc"[q.meta.inversion]);
    }
  });

  it("spreads a passage's chord between the staves or breaks it up, with every note there", () => {
    const passages = ask("harmony.chord.function-inversion", 600).filter((q) => /bar marked/.test(q.prompt));
    const textures = new Set();
    for (const q of passages) {
      q.choices.forEach((c) => expect(c).toMatch(LABEL));
      const [upper, lower] = N.staffSpecs(q.prompt)[0].staves;
      const bar = upper.notes.findIndex((n) => n.mark) / 2;
      const each = lower.notes.length / 3;
      const hand = lower.notes.slice(bar * each, (bar + 1) * each).flat();
      const [, numeral, letter] = /^(.+)([abc])$/.exec(q.answer);
      const { key, mode } = q.meta;
      const chord = M.triad(key, mode, M.romanDegree(numeral.replace("°", "")), "abc".indexOf(letter));
      const letters = (notes) => new Set(notes.map((n) => n.letter));
      expect(letters([...hand, upper.notes[bar * 2]])).toEqual(letters(chord));
      expect(M.byPitch([...hand, ...upper.notes])[0].letter).toBe(hand[0].letter);
      expect(hand[0].letter).toBe(chord[0].letter);
      textures.add(each > 1 ? "broken" : letters(hand).size);
    }
    expect(textures).toEqual(new Set(["broken", 2, 3]));
  });
});
