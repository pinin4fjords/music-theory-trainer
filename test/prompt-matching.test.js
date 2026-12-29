// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
// No question may be answered by matching a choice to what the prompt shows:
// a letter, a word or a printed sign.
import { describe, it, expect } from "vitest";
import gradeScope from "../src/content/grade-scope.js";
import termsData from "../src/content/data/terms.js";
import signsData from "../src/content/data/signs.js";
import harmonyForms from "../src/content/generators/harmony-forms.js";
import helpers from "../src/content/helpers.js";
import givesAway from "../src/core/gives-away.js";
import { answerable, families } from "./question-families.js";
import questionScope from "../src/core/question-scope.js";

const { keyOf, valuesDrawn } = questionScope;

const { content, rng, notation: N } = globalThis.MTT;
const plain = (s) => N.plainText(s, true);

// Words that carry no clue: function words, and those a kind of choice always uses.
const COMMON = new Set(("the are its and with for from this that which what how many than note sign play player tell bar music mean"
  + " term beat each major minor position inversion").split(" "));
const clues = (a, b) => givesAway.sharedWords(...[a, b].map((s) => s.replace(/\b(\d+)(?:st|nd|rd|th)s?\b/g, "$1")))
  .filter((w) => (w.length > 2 || /^\d+$/.test(w)) && !COMMON.has(w));

// Matches that win this often, over at least this share of the draws, are a shortcut.
const isShortcut = ({ right, asked }, draws) => asked >= draws / 50 && right / asked > 0.8;
// An extract asks many kinds of question, so each draw says less about any one.
const drawsOf = (id) => (id.startsWith("analysis.extract") ? 1000 : 250);

describe("a choice that repeats a word, number or note value of the prompt", () => {
  it.each(families(content.grades.concat(content.auralGrades)).map((f) => [f.id, f.topic]))("is not reliably the answer: %s", (id, topic) => {
    const r = rng.create("prompt-matching");
    const tallies = new Map();
    // `matches` holds what each choice repeats of the prompt.
    const tally = (p, matches) => {
      const most = Math.max(...matches.map((m) => m.length));
      const best = p.choices.filter((_, i) => matches[i].length === most);
      if (!most || best.length > 1) return;
      const what = matches[p.choices.indexOf(best[0])].join(" ");
      const seen = tallies.get(what) || { right: 0, asked: 0, example: plain(p.prompt) };
      seen.asked++;
      if (best[0] === p.answer) seen.right++;
      tallies.set(what, seen);
    };
    for (let i = 0; i < drawsOf(id); i++) {
      const q = topic.questions.forObjective(id, r);
      for (const p of answerable(q)) {
        if (!p.choices || p.choices.length < 3 || p.choices.some(N.isStaffHTML)) continue;
        const prompt = plain(p.prompt);
        tally(p, p.choices.map((c) => clues(plain(c), prompt)));
        if (q.extract || !p.choices.every(N.isValueName)) continue;
        const printed = [...valuesDrawn(q, false), ...valuesDrawn(q, true)];
        tally(p, p.choices.map((c) => (printed.includes(c) ? ["a printed value"] : [])));
      }
    }
    expect([...tallies].filter(([, seen]) => isShortcut(seen, drawsOf(id)))).toEqual([]);
  });

  it("is never a word only the term or sign described has in its name", () => {
    const named = (list, name) => list.flatMap((x) => clues(x.meaning, x[name])
      .filter((w) => !list.some((y) => y !== x && clues(w, y[name]).length)).map((w) => `${x[name]}: ${w}`));
    expect(named(termsData.TERMS, "term")).toEqual([]);
    expect(named(signsData.SIGNS, "name")).toEqual([]);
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
  const keyNote = (q) => helpers.keyName(keyOf(q).key);
  const onKeyNote = (q) => q.choices.filter((c) => c.split("-")[0] === keyNote(q));
  const triadIds = [1, 2, 3].map((g) => `harmony.tonic-triad.identify.g${g}`);

  it.each(triadIds)("%s offers only triads on the key note, each wrong one with its mistake explained", (id) => {
    const qs = draw(id, "triad-letters").filter((q) => spellings(q).length);
    expect(qs.length).toBeGreaterThan(50);
    qs.forEach((q) => {
      expect(q.choices).toHaveLength(4);
      expect(onKeyNote(q), q.choices.join(" ")).toHaveLength(4);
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
    const labels = gradeScope.gradeKeys(grade).map(gradeScope.keyLabel);
    for (let i = 0; i < 200; i++) {
      const q = harmonyForms.triadKeyQuestion(r, grade);
      const sameLetter = labels.filter((l) => l[0] === q.answer[0]);
      expect(q.choices.filter((c) => c[0] === q.answer[0])).toHaveLength(Math.min(4, sameLetter.length));
    }
  });
});

describe("the sign in a key's name", () => {
  it.each(families(content.grades).filter((f) => f.id.startsWith("keys.signature")).map((f) => [f.id, f.topic]))("does not pick out its signature: %s", (id, topic) => {
    const r = rng.create("signature-signs");
    for (let i = 0; i < 300; i++) {
      const q = topic.questions.forObjective(id, r);
      const sign = /How many sharps or flats .*[A-G]([♯♭])/u.exec(plain(q.prompt))?.[1];
      if (!sign) continue;
      const kind = sign === "♯" ? "sharp" : "flat";
      expect(q.choices.filter((c) => c.includes(kind)).length, plain(q.prompt)).toBeGreaterThan(1);
    }
  });
});
