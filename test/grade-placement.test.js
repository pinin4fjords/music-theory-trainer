// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
// What each grade is asked, and how it is written, follows that grade's syllabus.
import { describe, expect, it } from "vitest";
import { families } from "./question-families.js";
import realMusic from "../src/content/real-music.js";
import scoreAnalysis from "../src/content/generators/score-analysis.js";
import scoreReading from "../src/content/score-reading.js";

const { rng, content, curriculum, music: M, notation: N } = globalThis.MTT;
const SCOPE = curriculum.WRITTEN_SCOPE;
const draw = (family, count) => {
  const r = rng.create(`placement-${family.id}`);
  return Array.from({ length: count }, () => family.topic.questions.forObjective(family.id, r));
};
const askedAt = (id, count) => draw(families(content.grades).find((f) => f.id === id), count);
const plain = (html) => N.plainText(String(html));
// Everything a question says or prints, but for the drawing of a staff.
const wordsOf = (q) => [q.prompt, ...(q.choices || []), q.explanation, ...Object.values(q.meta.choiceNotes || {})]
  .map((html) => plain(html) + N.staffSpecs(String(html)).flatMap((s) => [...(s.brackets || []).map(([, , text]) => ` ${text} `)]).join("")).join(" | ");
const SMALL_NUMERAL = /(?<![\w'’-])(i|ii|iii|iv|vi|vii)(°|[abc](?![\w])|(?![\w]))/;

describe("chords up to Grade 5", () => {
  const harmony = families(content.grades.filter((g) => g.grade >= 4 && g.grade <= 5)).filter((f) => f.id.startsWith("harmony."));

  it.each(harmony.map((f) => [f.id, f]))("%s names every chord with capitals", (_id, family) => {
    for (const q of draw(family, 150)) expect(wordsOf(q)).not.toMatch(SMALL_NUMERAL);
  });

  it("are written with capitals in the lessons", () => {
    const topics = content.grades.filter((g) => g.grade === 4 || g.grade === 5).flatMap((g) => g.topics).filter((t) => /triads|chords/.test(t.id));
    expect(topics.length).toBeGreaterThan(1);
    topics.forEach((t) => expect(plain(t.what).replace("such as ii and iv", ""), t.id).not.toMatch(SMALL_NUMERAL));
  });
});

describe("suspensions", () => {
  it("are not named before Grade 7", () => {
    for (const q of askedAt("harmony.non-chord-notes", 400)) expect(wordsOf(q)).not.toMatch(/suspension/i);
  });
});

describe("transposing by an interval", () => {
  it("uses each interval of the grade's transposing instruments, and no other", () => {
    const named = askedAt("notation.transpose.interval", 400).map((q) => /<b>(\w+ \w+)<\/b>\. What/.exec(q.prompt)[1]);
    expect([...new Set(named)].sort()).toEqual(["major 2nd", "minor 3rd", "perfect 5th"]);
    expect(SCOPE[5].transposingKeys).toHaveLength(3);
  });

  it("offers another note on the answer's letter, and no two that sound the same", () => {
    const questions = askedAt("notation.transpose.interval", 400);
    const lone = questions.filter((q) => q.choices.filter((c) => c[0] === q.answer[0]).length < 2);
    expect(lone.length).toBeLessThan(questions.length / 20);
    for (const q of questions) expect(new Set(q.choices.map((c) => M.spelledToMidi(M.parseSpelled(c, 4)) % 12)).size).toBe(4);
  });
});

describe("the form of a minor scale at Grade 3", () => {
  const TYPES = { "harmonic minor": "harmonicMinor", "melodic minor": "melodicMinor" };
  const questions = askedAt("keys.minor-scale.forms", 600);

  it("is harmonic, melodic or neither, as the notes going that way show", () => {
    for (const q of questions) {
      const notes = N.staffSpecs(q.prompt)[0].notes.flat();
      const root = M.spelledName(notes[0], { unicode: false });
      const descending = M.spelledToMidi(notes[0]) > M.spelledToMidi(notes[7]);
      const spelled = (list) => list.map((n) => M.spelledName(n)).join(" ");
      const fits = Object.keys(TYPES).filter((label) => spelled(M.scaleInDirection(root, TYPES[label], descending)) === spelled(notes));
      expect(q.answer, q.a11yText).toBe(fits[0] || "neither of them");
      expect(q.choices).toEqual([...Object.keys(TYPES), "neither of them"]);
    }
  });

  it("explains why each wrong choice is wrong", () => {
    for (const q of questions) expect(Object.keys(q.meta.choiceNotes).sort()).toEqual(q.choices.filter((c) => c !== q.answer).sort());
  });

  it("is each of the three about as often, going up and coming down", () => {
    const count = (list) => list.reduce((map, x) => map.set(x, (map.get(x) || 0) + 1), new Map());
    const ways = count(questions.map((q) => `${q.answer} ${/going up/.test(q.prompt)}`));
    expect(ways.size).toBe(6);
    ways.forEach((n, way) => expect(n, way).toBeGreaterThan(60));
  });
});

describe("7th chords heard in a score", async () => {
  await realMusic.load();

  it("are written half-diminished on the supertonic of a minor key", () => {
    const [b, d, f, a] = ["B", "D", "F", "A"].map((n) => M.parseSpelled(n, 4));
    const chord = { root: b, notes: [b, d, f, a], seventh: a, quality: "diminished", inversion: 0 };
    expect(scoreReading.numeral(chord, { key: "A", mode: "minor" })).toBe("iiø7");
  });

  it("keep the supertonic 7th to root position and first inversion at Grade 6", () => {
    const r = rng.create("score-sevenths");
    const found = { 6: new Set(), 7: new Set() };
    for (const grade of [6, 7]) {
      for (const score of scoreAnalysis.passages(7)) {
        for (let i = 0; i < 6; i++) {
          scoreAnalysis.partsFor(r, score, grade).filter((p) => p.kind === "chord" && /^ii.?7/.test(p.answer))
            .forEach((p) => p.choices.filter((c) => /^ii.?7/.test(c)).forEach((c) => found[grade].add(c.replace(/^ii.?7/, "") || "a")));
        }
      }
    }
    expect([...found[6]].filter((x) => !["a", "b"].includes(x))).toEqual([]);
    expect(found[7].size).toBe(4);
  });
});
