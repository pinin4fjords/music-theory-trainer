// No question may be answered by matching a choice to what the prompt shows:
// a letter, a word or a printed sign.
import { describe, it, expect } from "vitest";
import RM from "../src/rhythm-model.js";
import buildTasks from "../src/content/build-tasks.js";
import termsData from "../src/content/data/terms.js";
import signsData from "../src/content/data/signs.js";
import harmonyForms from "../src/content/generators/harmony-forms.js";
import givesAway from "../src/core/gives-away.js";
import { answerable, families } from "./choice-checks.js";
import { keyOf, stavesOf } from "./scope-checks.js";

const { content, rng, music, notation: N } = globalThis.MTT;
const plain = (s) => N.plainText(s.replace(/<div class="(?:staff|kb)-wrap">[\s\S]*?<\/div>/g, " "));

// Words that carry no clue: function words, and those a kind of choice always uses.
const COMMON = new Set(("a an the of in on at to is are it its and or as with by for from this that which what how many than be"
  + " note sign play player tell bar music mean term beat each major minor position inversion").split(" "));
const clues = (a, b) => givesAway.sharedWords(a, b).filter((w) => w.length > 2 && !COMMON.has(w));

// Matches that win this often, over at least this many questions, are a shortcut.
const isShortcut = ({ right, asked }) => asked >= 5 && right / asked > 0.8;

describe("a choice that repeats a word of the prompt", () => {
  it.each(families(content.grades.concat(content.auralGrades)).map((f) => [f.id, f.topic]))("is not reliably the answer: %s", (id, topic) => {
    const r = rng.create("shared-words");
    const byWord = new Map();
    for (let i = 0; i < 250; i++) {
      for (const p of answerable(topic.questions.forObjective(id, r))) {
        if (!p.choices || p.choices.length < 3 || p.choices.some(N.isStaffHTML)) continue;
        const repeated = p.choices.map((c) => clues(plain(c), plain(p.prompt)));
        const only = repeated.filter((w) => w.length);
        if (only.length !== 1) continue;
        const tally = byWord.get(only[0].join(" ")) || { right: 0, asked: 0, example: plain(p.prompt) };
        tally.asked++;
        if (p.choices[repeated.indexOf(only[0])] === p.answer) tally.right++;
        byWord.set(only[0].join(" "), tally);
      }
    }
    expect([...byWord].filter(([, tally]) => isShortcut(tally))).toEqual([]);
  });

  it("is never the name of the term or sign a meaning describes", () => {
    const named = (list, name) => list.map((x) => [x[name], clues(x.meaning, x[name])])
      .filter(([, shared]) => shared.length);
    expect(named(termsData.TERMS, "term")).toEqual([]);
    expect(named(signsData.SIGNS, "name")).toEqual([]);
  });
});

describe("a note value to name", () => {
  it("is not reliably the only one printed, where choices show their signs", () => {
    const shortcuts = families(content.grades).filter(({ id, topic }) => {
      const r = rng.create("printed-values");
      const tally = { right: 0, asked: 0 };
      for (let i = 0; i < 200; i++) {
        const q = topic.questions.forObjective(id, r);
        if (q.extract || !q.choices || !q.choices.every(N.isValueName)) continue;
        const printed = new Set(stavesOf(q).flatMap((s) => s.notes || []).flat().filter((n) => n.duration && !n.gap)
          .map((n) => RM.valueName({ duration: n.duration, dots: n.dots || 0, rest: !!n.rest })));
        const matching = q.choices.filter((c) => printed.has(c));
        if (matching.length !== 1) continue;
        tally.asked++;
        if (matching[0] === q.answer) tally.right++;
      }
      return isShortcut(tally);
    });
    expect(shortcuts.map((f) => f.id)).toEqual([]);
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
  const keyNote = (q) => music.spelledName(music.parseSpelled(keyOf(q).key));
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
      return alone.length > 0 && right / alone.length > 0.5;
    });
    expect(shortcuts.map((f) => f.id)).toEqual([]);
  });

  it.each([1, 2, 3, 4, 5])("Grade %i mostly keeps the right root in a false statement about a triad", (grade) => {
    const r = rng.create("triad-statement-roots");
    const wrong = Array.from({ length: 400 }, () => harmonyForms.triadStatementQuestion(r, grade)).filter((q) => q.answer === "False");
    const kept = wrong.filter((q) => {
      const [, right, shown] = /is <b>([^<]+)<\/b>, and this one is ([^.]+)\./.exec(q.explanation);
      expect(shown).not.toBe(right);
      return shown.split("-")[0] === right.split("-")[0];
    });
    expect(kept.length / wrong.length).toBeGreaterThan(0.6);
    expect(kept.length).toBeLessThan(wrong.length);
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
