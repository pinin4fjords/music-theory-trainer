import { describe, it, expect } from "vitest";
import buildTasks from "../src/content/build-tasks.js";
import harmonyForms from "../src/content/generators/harmony-forms.js";
import { families, ownForm } from "./choice-checks.js";

const { content, session, rng, music } = globalThis.MTT;

const topics = session.quizableTopics(content);
const topic = (id) => topics.find((t) => t.id === id);
const ask = (topicId, objectiveId, seed, n = 300) => {
  const r = rng.create(seed);
  return Array.from({ length: n }, () => ownForm(() => topic(topicId).questions.forObjective(objectiveId, r)));
};
const plain = (s) => s.replace(/<[^>]*>/g, " ");

describe("objectives test their own grade's scope", () => {
  it("no two objectives share an identical generator", () => {
    const objectives = content.grades.flatMap((g) => g.topics
      .filter((t) => typeof t.questions === "function")
      .flatMap((t) => (t.objectives || []).map((o) => ({ id: o.id, topic: t }))));
    const fingerprint = (f) => {
      const r = rng.create("same-generator");
      return Array.from({ length: 12 }, () => {
        const q = f.topic.questions.forObjective(f.id, r);
        return q.prompt + "\u0000" + q.answer;
      }).join("\u0001");
    };
    const seen = new Map();
    const clashes = [];
    objectives.forEach((f) => {
      const key = fingerprint(f);
      if (seen.has(key)) clashes.push(`${seen.get(key)} = ${f.id}`);
      else seen.set(key, f.id);
    });
    expect(clashes).toEqual([]);
  });

  it("Grade 4 intervals include the diatonic augmented and diminished ones", () => {
    const qs = ask("g4-intervals", "intervals.quality.identify.g4", "g4-intervals");
    const answers = new Set(qs.map((q) => q.answer));
    ["augmented 2nd", "augmented 4th", "diminished 5th", "diminished 7th", "minor 2nd"].forEach((name) => expect(answers).toContain(name));
    qs.forEach((q) => expect(q.choices).toContain(q.answer));
  });

  it("Grade 4 interval construction asks for augmented and diminished intervals", () => {
    const qs = ask("g4-intervals", "intervals.quality.construct.g4", "g4-build");
    const qualities = new Set(qs.map((q) => q.meta.quality));
    expect(qualities).toContain("augmented");
    expect(qualities).toContain("diminished");
    qs.forEach((q) => {
      const [low, high] = q.buildTask.target;
      const iv = music.interval(low, high);
      expect(q.meta).toMatchObject({ number: iv.number, quality: iv.quality });
    });
  });

  it("Grade 3 metres stop at Grade 3 time signatures; Grade 4 adds the rest", () => {
    const sig = (q) => plain(q.prompt).match(/signature\s+(\d+\/\d+)/)[1];
    const g3 = new Set(ask("g3-compound", "rhythm.metre.simple-compound", "g3-metre").map(sig));
    const g4 = new Set(ask("g4-time", "rhythm.metre.simple-compound.g4", "g4-metre").map(sig));
    ["6/4", "9/4", "4/8", "6/16", "9/16", "12/16"].forEach((s) => {
      expect(g3.has(s), s).toBe(false);
      expect(g4.has(s), s).toBe(true);
    });
  });

  it("Grade 2 note values ask about the dotted semibreve and dotted rests", () => {
    const text = ask("g2-rhythm", "rhythm.note-values.g2", "g2-values").map((q) => plain(q.prompt) + q.answer).join(" ");
    expect(text).toContain("dotted semibreve");
    expect(text).toContain("dotted crotchet rest");
    expect(text).toContain("dotted quaver rest");
  });

  it("Grade 6 dominant 7th identification reads the position from the stave, not a figure", () => {
    const labels = ["V7", "V7b", "V7c", "V7d"];
    ask("g6-chords", "harmony.dominant-seventh.identify", "g6-v7").forEach((q) => {
      expect(plain(q.prompt)).not.toMatch(/figured/);
      expect(labels).toContain(q.answer.split(" ")[0]);
    });
  });
});

describe("Grade 7 figured bass in a key", () => {
  const qs = ask("g7-figured-bass", "harmony.figured-bass.g7", "g7-figures", 1500);
  const figureOf = (q) => plain(q.prompt).match(/figured\s+(.+?)\s*\.\s*Which/)[1];
  const keyOf = (q) => plain(q.prompt).match(/In\s+(.+?)\s*,/)[1];

  it("raises the leading note with the right accidental in minor keys", () => {
    const seen = {};
    qs.forEach((q) => { seen[`${keyOf(q)} ${q.answer}`] = figureOf(q); });
    expect(seen["A minor V"]).toBe("♯");
    expect(seen["A minor Vc"]).toBe("♯6/4");
    expect(seen["A minor V7"]).toBe("7/♯");
    expect(seen["A minor V7c"]).toBe("♯6/4/3");
    expect(seen["A minor V7d"]).toBe("♯4/2");
    expect(seen["A minor Vb"]).toBe("6");
    expect(seen["C minor V"]).toBe("♮");
    expect(seen["C major V7b"]).toBe("6/5");
    expect(seen["C major I"]).toBe("no figure");
  });

  it("each bass note and figure names only one chord", () => {
    const byPrompt = new Map();
    qs.forEach((q) => {
      if (byPrompt.has(q.prompt)) expect(byPrompt.get(q.prompt)).toBe(q.answer);
      else byPrompt.set(q.prompt, q.answer);
    });
  });
});

describe("Grade 5 cadences", () => {
  it("names the cadence from the notation, without Roman numerals in the question", () => {
    ask("g5-chords", "harmony.cadence.identify", "g5-cadence-numerals").forEach((q) => {
      expect(plain(q.prompt)).not.toMatch(/\b(I|ii|IV|V|vi)\b/);
      expect(q.a11yText).not.toMatch(/\bchord (I|ii|IV|V|vi)\b/);
    });
  });

  it("any Grade 5 cadence pair can be the chosen chords, including IV - V and ii - V", () => {
    const answers = new Set(ask("g5-chords", "harmony.cadence.choose-chords", "g5-choose", 500).map((q) => q.answer));
    expect([...answers].sort()).toEqual(["I - V", "IV - I", "IV - V", "V - I", "ii - V"]);
  });
});

describe("chord questions need more than the key note's letter", () => {
  const harmony = families(content.grades).filter((f) => f.id.startsWith("harmony."));
  const draw = (id, seed, n = 300) => {
    const { topic: t } = harmony.find((f) => f.id === id);
    const r = rng.create(seed);
    return Array.from({ length: n }, () => t.questions.forObjective(id, r));
  };
  const spellings = (q) => q.choices.filter((c) => /^[A-G][♯♭𝄪𝄫]*(-[A-G][♯♭𝄪𝄫]*)+$/u.test(c));
  const keyNote = (q) => /\b([A-G][♯♭]?) (?:major|minor)/u.exec(plain(q.prompt))?.[1];
  const onKeyNote = (q) => q.choices.filter((c) => c.split("-")[0] === keyNote(q));
  const triadIds = [1, 2, 3].map((g) => `harmony.tonic-triad.identify.g${g}`);

  it.each(triadIds)("%s offers two wrong triads on the key note, each with its mistake explained", (id) => {
    const qs = draw(id, "triad-letters").filter((q) => spellings(q).length);
    expect(qs.length).toBeGreaterThan(50);
    qs.forEach((q) => {
      expect(q.choices).toHaveLength(4);
      expect(onKeyNote(q), q.choices.join(" ")).toHaveLength(3);
      expect(onKeyNote(q)).toContain(q.answer);
      expect(Object.keys(q.meta.choiceNotes).sort()).toEqual(q.choices.filter((c) => c !== q.answer).sort());
    });
  });

  it("no spelled chord is reliably the only choice on the key note", () => {
    const shortcuts = harmony.filter(({ id }) => {
      const alone = draw(id, "letter-shortcut", 200).filter((q) => q.choices && spellings(q).length && onKeyNote(q).length === 1);
      const right = alone.filter((q) => onKeyNote(q)[0] === q.answer).length;
      return alone.length > 0 && right / alone.length > 0.6;
    });
    expect(shortcuts.map((f) => f.id)).toEqual([]);
  });

  it.each([2, 3, 4, 5])("Grade %i names a triad's key beside every key on the same letter", (grade) => {
    const r = rng.create("triad-key-letters");
    const labels = buildTasks.gradeKeys(grade).map(buildTasks.keyLabel);
    for (let i = 0; i < 200; i++) {
      const q = harmonyForms.triadKeyQuestion(r, grade);
      const sameLetter = labels.filter((l) => l[0] === q.answer[0]);
      expect(q.choices.filter((c) => c[0] === q.answer[0])).toHaveLength(Math.min(4, sameLetter.length));
    }
  });
});
