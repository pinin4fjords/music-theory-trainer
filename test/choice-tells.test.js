// No question may be answered without the skill it tests: by comparing the choices
// with each other (the one the wrong answers were altered from, the plainest, or
// the one that repeats itself), or from habit, by the choices that are usually
// or never right. Nor may a statement about printed music be judged from its claim.
import { describe, it, expect } from "vitest";
import excerpts from "../src/content/aural/excerpts.js";
import helpers from "../src/content/helpers.js";
import RM from "../src/rhythm-model.js";
import { answerable, families } from "./choice-checks.js";

const { content, rng, notation: N } = globalThis.MTT;
const plain = (s) => N.plainText(s, true).replace(/&nbsp;/g, " ");

// A choice as a list of parts: its words, or what its stave shows in order.
function partsOf(choice) {
  if (!N.isStaffHTML(choice)) return plain(choice).split(/[\s,|:-]+/).filter(Boolean);
  return N.staffSpecs(choice).flatMap((spec) => {
    const joined = RM.joinSet(spec.beams || []);
    const { notes = [], signature = [], tuplets = [], clef, timeSignature } = spec;
    return [clef, timeSignature, ...notes.map((n, i) => JSON.stringify([n, joined.has(i)])),
      ...signature.map((n) => JSON.stringify(n)), ...tuplets.map(String)];
  });
}

// How many parts to add, drop or change to turn one list into the other.
function distance(a, b) {
  let row = Array.from({ length: b.length + 1 }, (_, j) => j);
  a.forEach((x, i) => {
    const next = [i + 1];
    b.forEach((y, j) => next.push(Math.min(row[j + 1] + 1, next[j] + 1, row[j] + (x === y ? 0 : 1))));
    row = next;
  });
  return row[b.length];
}

const likeness = (parts) => parts.map((a) => -parts.reduce((sum, b) => sum + distance(a, b), 0));
const kinds = (parts) => parts.map((a) => new Set(a).size);
const size = (parts) => parts.map((a) => a.length);
const fewest = (score) => (parts, list) => score(parts, list).map((x) => -x);

// How many sharps and flats a choice shows.
const signs = (parts, list) => list.map((c) => (N.isStaffHTML(c)
  ? N.staffSpecs(c).flatMap(({ notes = [], signature = [] }) => [...notes, ...signature]).filter((n) => n.accidental).length
  : (plain(c).match(/[♯♭]/gu) || []).length));

// How many notes with flags a choice leaves unbeamed.
const flagged = (parts, list) => list.map((c) => (!N.isStaffHTML(c) ? 0 : N.staffSpecs(c).reduce((sum, { notes = [], beams = [] }) => {
  const joins = RM.joinSet(beams);
  return sum + notes.filter((n, i) => n.duration && RM.beamable(n) && !joins.has(i) && !joins.has(i - 1)).length;
}, 0)));

// Whether a choice is a bar that fills its own time signature.
const fills = (parts, list) => list.map((c) => {
  const [spec] = N.isStaffHTML(c) ? N.staffSpecs(c) : [];
  if (!spec?.timeSignature || !spec.notes || spec.barlines?.length) return 0;
  const ticks = spec.notes.map((n) => RM.valueTicks(n.duration, n.dots || 0));
  (spec.tuplets || []).forEach(([from, to, time]) => { for (let i = from; i <= to; i++) ticks[i] *= time / (to - from + 1); });
  return Math.abs(ticks.reduce((a, b) => a + b, 0) - RM.metre(spec.timeSignature).bar) < 1e-6 ? 1 : 0;
});

// Each scores the choices; a learner would pick the highest, or guess among equals.
const TELLS = {
  "most like the others": likeness,
  "least like the others": fewest(likeness),
  "fewest kinds of part": fewest(kinds),
  "most kinds of part": kinds,
  "fewest parts": fewest(size),
  "most parts": size,
  "fewest sharps and flats": fewest(signs),
  "most sharps and flats": signs,
  "fewest flags": fewest(flagged),
  "most flags": flagged,
  "a bar that fills its time signature": fills,
  "both bars the same": (parts, list) => list.map((c) => {
    const bars = plain(c).replace(/^\S+:/, "").split("|").map((b) => b.trim());
    return bars.length === 2 && bars[0] === bars[1] ? 1 : 0;
  }),
};

// Questions worded alike are judged together, whatever term, key or number they ask about.
const wording = (q, p) => (q.meta?.examForm || plain(p.prompt.replace(/<staff-|<(b|i|strong)>.*?<\/\1>/g, ""))
  .replace(/[A-G][♯♭]?(?![a-z])|\d+/gu, "").replace(/\ban\b/g, "a").slice(0, 40));

const DRAWS = 800;
// An extract asks many kinds of question, so each draw says less about any one.
const drawsOf = (id) => (id.startsWith("analysis.extract") ? 2 * DRAWS : DRAWS);
const ENOUGH = 60;
// A tell that wins well over half as often again as a guess is a shortcut. The
// margin allows for luck in a small sample.
const isShortcut = (won, chance) => won > 1.6 * chance + 2.5 * Math.sqrt(chance);
// Of two choices, a guess is right half the time, so the margin is smaller.
const isHabit = (won, chance, asked) => (chance === asked / 2 ? won > 1.3 * chance + 1.25 * Math.sqrt(chance) : isShortcut(won, chance));

// What a learner scores on `asked` questions, each { choices, answer, about }, by
// picking the choice that has most often been right when offered. Each half of the
// questions is answered from what the other half taught. A choice met too seldom to
// remember teaches nothing, nor does one that goes with one question of several,
// or is right for only one, since knowing it is knowing the answer to that question.
const MET = 1 / 20;
function habitScore(asked) {
  const several = new Set(asked.map((q) => q.about)).size > 1;
  const halves = [0, 1].map((half) => asked.filter((_, i) => i % 2 === half));
  return halves.reduce((total, taught, half) => {
    const seen = new Map();
    taught.forEach(({ choices, answer, about }) => choices.forEach((c) => {
      if (!seen.has(c)) seen.set(c, { right: 0, offered: 0, about: new Set(), rightFor: new Set() });
      const s = seen.get(c);
      s.right += Number(c === answer);
      s.offered += 1;
      s.about.add(about);
      if (c === answer) s.rightFor.add(about);
    }));
    return total + halves[1 - half].reduce((sum, { choices, answer }) => {
      const rates = choices.map((c) => {
        const s = seen.get(c);
        return !s || s.offered < MET * taught.length || (several && (s.about.size === 1 || s.rightFor.size === 1)) ? 1 / choices.length : (s.right + 1) / (s.offered + choices.length);
      });
      const best = choices.filter((_, i) => rates[i] === Math.max(...rates));
      return sum + (best.includes(answer) ? 1 / best.length : 0);
    }, 0);
  }, 0);
}
// The answers most often right, to show what the habit is.
function commonest(asked) {
  const count = new Map();
  asked.forEach(({ answer }) => count.set(answer, (count.get(answer) || 0) + 1));
  return [...count].sort((x, y) => y[1] - x[1]).slice(0, 3).map(([c, n]) => `${plain(c)} ${n}`).join(", ");
}

// Questions whose answers the syllabus or the music makes few or uneven, by the start
// of the topic and of the wording, with the most that habit may score.
const FEW_ANSWERS = [
  ["keys.", "signature-choice", 0.65, "the skill is also how a signature is written, and one badly written is never right"],
  ["rhythm.metre.irregular", "Which of these is a", 1, "the skill is knowing which time signatures are irregular"],
  ["terminology.instruments-voices", "Which of these is a instrument", 1, "the skill is knowing which instruments transpose"],
  ["analysis.extract", "time", 0.6, "most of the real pieces are in two or four crotchet beats"],
  ["aural-features.describe-multiple.g8", "Texture", 0.75, "most of the music has a melody with chords"],
];
const allowed = (id, name) => (FEW_ANSWERS.find(([topic, start]) => id.startsWith(topic) && name.startsWith(start)) || [])[2];

// Statements whose claim is the skill, as they are not about what the music shows,
// by the start of the topic and of the group.
const CLAIM_IS_THE_SKILL = [
  ["analysis.extract", "tempo", "the statement names the term it defines"],
  ["analysis.extract", "dynamic", "the statement names the term it defines"],
  ["keys.scale.check", "This is the scale", "the statement names the scale, and the steps of a named scale are a fact"],
];

// A true-or-false question about printed music as { group, claim, isTrue }: statements
// alike in all but their claim, bars and notes share a group. Null for any other question.
function statementOf(q, p) {
  if (p.choices?.join() !== "True,False" || !(q.extract || N.isStaffHTML(p.prompt))) return null;
  const text = plain(p.prompt.split(/<p>|<div class="staff-wrap">/)[0]).replace("True or false? ", "");
  const at = p.claim === undefined ? -1 : text.lastIndexOf(p.claim);
  const around = at < 0 ? text : `${text.slice(0, at)}…${text.slice(at + p.claim.length)}`;
  const alike = around.replace(/\ban\b/g, "a").replace(/\b[A-G][♯♭♮]?(?![\w])/gu, "").replace(/\d+/g, "").replace(/\b(first|second|third|last)\b/gi, "");
  const group = at < 0 ? alike.split(" ").slice(0, 4).join(" ") : `${p.kind}: ${alike}`;
  return { group, claim: at < 0 ? alike : p.claim, isTrue: p.answer === "True" };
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

describe("a statement that can be judged from its claim", async () => {
  await excerpts.load();
  const r = rng.create("statement-tells");
  const cases = families(content.grades.concat(content.auralGrades)).filter(({ id, topic }) => (
    Array.from({ length: 60 }, () => topic.questions.forObjective(id, r)).some((q) => answerable(q).some((p) => statementOf(q, p)))));

  it("covers the extracts and the statements beside a stave", () => {
    const ids = cases.map((c) => c.id);
    expect(ids.filter((id) => id.startsWith("analysis.extract"))).toHaveLength(5);
    expect(ids).toContain("notation.transpose.octave");
  });

  it.each(cases.map((c) => [c.id, c.topic]))("is as often false as true: %s", (id, topic) => {
    const groups = {};
    for (let i = 0; i < 2 * DRAWS; i++) {
      const q = topic.questions.forObjective(id, r);
      answerable(q).map((p) => statementOf(q, p)).filter(Boolean).forEach((s) => (groups[s.group] ||= []).push(s));
    }
    const judged = Object.entries(groups).filter(([group, list]) => list.length >= ENOUGH
      && !CLAIM_IS_THE_SKILL.some(([topicStart, start]) => id.startsWith(topicStart) && group.startsWith(start)))
      .filter(([, list]) => isHabit(claimScore(list), list.length / 2, list.length))
      .map(([group, list]) => `${group} ${Math.round((100 * claimScore(list)) / list.length)}% of ${list.length}`);
    expect(judged).toEqual([]);
  });
});

describe("a choice that gives itself away", async () => {
  await excerpts.load();
  const cases = families(content.grades.concat(content.auralGrades));
  it.each(cases.map((f) => [f.id, f.topic]))("is not reliably the answer: %s", (id, topic) => {
    const r = rng.create("choice-tells");
    const groups = {};
    for (let i = 0; i < drawsOf(id); i++) {
      const q = topic.questions.forObjective(id, r);
      for (const p of answerable(q)) {
        if (!p.choices) continue;
        const group = (groups[p.kind || wording(q, p)] ||= { asked: [], chance: 0, won: {}, example: p.choices.map(plain).join(" / ") });
        group.asked.push({ choices: p.choices, answer: p.answer, about: plain(p.prompt.split('<div class="staff-wrap">')[0]) });
        group.chance += 1 / p.choices.length;
        if (p.choices.length < 3) continue;
        const parts = p.choices.map(partsOf);
        for (const [tell, score] of Object.entries(TELLS)) {
          const scores = score(parts, p.choices);
          const best = p.choices.filter((_, k) => scores[k] === Math.max(...scores));
          group.won[tell] = (group.won[tell] || 0) + (best.includes(p.answer) ? 1 / best.length : 0);
        }
      }
    }
    const shortcuts = Object.entries(groups).flatMap(([name, { asked, chance, won, example }]) => {
      // A question with one possible answer is a fact to learn, whatever is beside it.
      if (asked.length < ENOUGH || new Set(asked.map((q) => q.answer)).size < 2) return [];
      const most = allowed(id, name);
      const over = (limit) => ([, n]) => (most ? n > most * asked.length : limit(n, chance, asked.length));
      const found = [...Object.entries(won).filter(over(isShortcut)),
        ...[[`habit (${commonest(asked)})`, habitScore(asked)]].filter(over(isHabit))];
      const percent = (n) => `${Math.round((100 * n) / asked.length)}%`;
      return found.map(([tell, n]) => `${tell}: ${name}: ${percent(n)} of ${asked.length}, by chance ${percent(chance)}: ${example}`);
    });
    expect(shortcuts).toEqual([]);
  });
});

describe("a clap-back rhythm chosen from its notation", () => {
  const LENGTH = { minim: 2, "dotted crotchet": 1.5, crotchet: 1, quaver: 0.5 };
  const barsOf = (choice) => plain(choice).replace(/^\S+:/, "").split("|")
    .map((bar) => bar.match(/dotted crotchet|minim|crotchet|quaver/g).map((name) => LENGTH[name]));

  it.each([4, 5, 6, 7])("Grade %i offers three different rhythms that fill their bars", (grade) => {
    const id = `aural-rhythm.clap-metre.perform.g${grade}`;
    const { topic } = families(content.auralGrades).find((f) => f.id === id);
    const r = rng.create(id);
    for (let i = 0; i < 300; i++) {
      const q = topic.questions.forObjective(id, r);
      const bars = q.choices.map(barsOf);
      expect(new Set(bars.map(String)).size).toBe(3);
      const beats = q.micTask.metre === "6/8" ? 3 : Number(q.micTask.metre[0]);
      bars.flat().forEach((bar) => expect(bar.reduce((a, b) => a + b), q.choices.join(" ")).toBe(beats));
    }
  });
});

describe("choices built from two changes", () => {
  it("gives every choice the same likeness to the rest", () => {
    const r = rng.create("crossed");
    const pool = ["a", "b", "c"].flatMap((x) => [1, 2, 3].map((y) => [x, y]));
    for (let i = 0; i < 50; i++) {
      const list = helpers.crossedPairs(r, ["b", 2], pool);
      expect(list[0]).toEqual(["b", 2]);
      expect(new Set(list.map(String)).size).toBe(4);
      const likeness = list.map(([x, y]) => list.filter(([p, q]) => p === x || q === y).length);
      expect(likeness).toEqual([3, 3, 3, 3]);
    }
    expect(helpers.crossedPairs(r, ["b", 2], [["b", 1], ["b", 2], ["a", 2]])).toBeNull();
  });
});
