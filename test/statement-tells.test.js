// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
// No true-or-false statement about printed music, an instrument or a term may be
// judged from its claim, by what has usually been true, without looking at the music
// or knowing what it names.
import { describe, it, expect } from "vitest";
import excerpts from "../src/content/aural/excerpts.js";
import instruments from "../src/content/data/instruments.js";
import { entryFor } from "./choice-checks.js";
import { answerable, families } from "./question-families.js";

const { content, rng, notation: N } = globalThis.MTT;
const plain = (s) => N.plainText(s, true).replace(/&nbsp;/g, " ");
const ENOUGH = 60;

// Statements about a term or a scale they name, so that the wording is the skill.
const CLAIM_IS_THE_SKILL = [
  ["analysis.extract", "tempo"],
  ["analysis.extract", "dynamic"],
  ["keys.scale.check", "as named"],
];

const NAMED = new Set([...instruments.INSTRUMENTS, ...instruments.VOICES].map((x) => x.name));

// A statement about an instrument or a voice, grouped with others that differ only in
// which it names and what they claim of it, to be judged by either.
function instrumentStatement(p) {
  const bold = [...p.prompt.matchAll(/<b>(.*?)<\/b>/g)].map((m) => m[1]);
  const claim = bold.find((x) => !NAMED.has(x));
  const group = plain(p.prompt.replace(/<b>.*?<\/b>/g, "…").replace(/Of the .*?, the/, "Of these, the"));
  const isTrue = p.answer === "True";
  return [{ group, claim, isTrue }, { group: `${group} by name`, claim: bold.filter((x) => NAMED.has(x)).join(), isTrue }];
}

// A statement of what a term means, to be judged by the meaning or by the term.
function termStatement(p) {
  const [term, meaning] = [...p.prompt.matchAll(/<b>(.*?)<\/b>/g)].map((m) => m[1]);
  return [{ group: "meaning", claim: meaning, isTrue: p.answer === "True" }, { group: "term", claim: term, isTrue: p.answer === "True" }];
}

// Two ways to group a true-or-false question about printed music with others like it,
// as { group, claim, isTrue }: by its words alone, and with the bars and notes it
// names, as either may be a clue. None for any other question.
function statementsOf(q, p) {
  if (p.choices?.join() !== "True,False") return [];
  if (q.meta?.examForm === "instrument-statement") return instrumentStatement(p);
  if (q.meta?.examForm === "term-statement") return termStatement(p);
  if (!(q.extract || N.isStaffHTML(p.prompt))) return [];
  const isTrue = p.answer === "True";
  const text = plain(p.prompt.split(/<p>|<div class="staff-wrap">/)[0]).replace("True or false? ", "").replace(/\ban\b/g, "a");
  const bare = (s) => s.replace(/\b[A-G][♯♭♮]?(?!\w)/gu, "");
  if (p.claim === undefined) {
    return [{ group: "words alone", claim: bare(text.split(". ").pop()), isTrue }, { group: "as named", claim: text, isTrue }];
  }
  const at = text.lastIndexOf(p.claim);
  const around = `${p.kind}: ${text.slice(0, at)}…${text.slice(at + p.claim.length)}`;
  const wordsAlone = bare(around).replace(/\d+/g, "").replace(/\b(first|second|third|last)\b/gi, "");
  // A statement in one group twice would be in both halves, and so teach its own answer.
  return [...new Set([wordsAlone, around])].map((group) => ({ group, claim: p.claim, isTrue }));
}

// What a learner scores by calling a claim true if it has mostly been true. Each half
// of the statements is judged from what the other half taught.
function claimScore(statements) {
  const halves = [0, 1].map((half) => statements.filter((_, i) => i % 2 === half));
  return halves.reduce((total, taught, half) => {
    const lean = new Map();
    taught.forEach(({ claim, isTrue }) => lean.set(claim, (lean.get(claim) || 0) + (isTrue ? 1 : -1)));
    return total + halves[1 - half].reduce((sum, { claim, isTrue }) => {
      const l = lean.get(claim) || 0;
      return sum + (l === 0 ? 0.5 : Number(l > 0 === isTrue));
    }, 0);
  }, 0);
}

// Enough for the statements a grade seldom makes.
const STATEMENT_DRAWS = 3000;
// Of two answers a guess is right half the time. The margin allows for luck, as many
// small groups are judged.
const isJudged = (won, asked) => won > 0.65 * asked + 1.5 * Math.sqrt(asked);

describe("a statement that can be judged from its claim", async () => {
  await excerpts.load();
  // Each skill has its own draws, so that changing one cannot move another's result.
  const drawsFor = (id) => rng.create(`statement-tells-${id}`);
  const cases = families(content.grades.concat(content.auralGrades)).filter(({ id, topic }) => {
    const r = drawsFor(id);
    return Array.from({ length: 60 }, () => topic.questions.forObjective(id, r)).some((q) => answerable(q).some((p) => statementsOf(q, p).length));
  });

  it("covers the extracts, the statements beside a stave and those about instruments", () => {
    const ids = cases.map((c) => c.id);
    expect(ids.filter((id) => id.startsWith("analysis.extract"))).toHaveLength(5);
    expect(ids).toEqual(expect.arrayContaining(["notation.transpose.octave", "terminology.instruments.passage", "terminology.instruments-voices"]));
  });

  it.each(cases.map((c) => [c.id, c.topic]))("is as often false as true: %s", (id, topic) => {
    const groups = {};
    const r = drawsFor(id);
    for (let i = 0; i < STATEMENT_DRAWS; i++) {
      const q = topic.questions.forObjective(id, r);
      answerable(q).flatMap((p) => statementsOf(q, p)).forEach((s) => (groups[s.group] ||= []).push(s));
    }
    const judged = Object.entries(groups).flatMap(([group, list]) => {
      if (list.length < ENOUGH || entryFor(CLAIM_IS_THE_SKILL, id, group)) return [];
      const score = claimScore(list);
      return isJudged(score, list.length) ? [`${group} ${Math.round((100 * score) / list.length)}% of ${list.length}`] : [];
    });
    expect(judged).toEqual([]);
  });
});
