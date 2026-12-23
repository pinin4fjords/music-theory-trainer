// No question may be answered by comparing the choices with each other: the
// one the wrong answers were altered from, the plainest, or the one that
// repeats itself.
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
  .replace(/[A-G][♯♭]?(?![a-z])|\d+/gu, "").slice(0, 40));

const DRAWS = 400;
const ENOUGH = 40;
// A tell that wins well over half as often again as a guess is a shortcut. The
// margin allows for luck in a small sample.
const isShortcut = (won, chance) => won > 1.6 * chance + 2.5 * Math.sqrt(chance);

// Questions whose answers are few and uneven, so that a tell is only the shape
// of the commonest one, by topic and the start of their wording.
const FEW_ANSWERS = [
  ["keys.signature.minor.g2", "How many sharps or flats", "one of the three keys has no sharps or flats"],
  ["harmony.supertonic-seventh.identify", "In , this supertonic", "the grade covers root position and first inversion only"],
  ["aural-features.describe-multiple.g8", "Texture", "most of the music has a melody with chords"],
  ["aural-harmony.modulation.g8", "Listen: this passage starts", "most minor pieces modulate to the relative major"],
];
const hasFewAnswers = (id, name) => FEW_ANSWERS.some(([topic, start]) => topic === id && name.startsWith(start));

describe("a choice that stands out from the others", async () => {
  await excerpts.load();
  it.each(families(content.grades.concat(content.auralGrades)).map((f) => [f.id, f.topic]))("is not reliably the answer: %s", (id, topic) => {
    const r = rng.create("choice-tells");
    const groups = {};
    for (let i = 0; i < DRAWS; i++) {
      const q = topic.questions.forObjective(id, r);
      for (const p of answerable(q)) {
        if (!p.choices || p.choices.length < 3) continue;
        const parts = p.choices.map(partsOf);
        const group = (groups[p.kind || wording(q, p)] ||= { asked: 0, chance: 0, answers: new Set(), won: {}, example: p.choices.map(plain).join(" / ") });
        group.asked++;
        group.chance += 1 / p.choices.length;
        group.answers.add(p.answer);
        for (const [tell, score] of Object.entries(TELLS)) {
          const scores = score(parts, p.choices);
          const best = p.choices.filter((_, k) => scores[k] === Math.max(...scores));
          group.won[tell] = (group.won[tell] || 0) + (best.includes(p.answer) ? 1 / best.length : 0);
        }
      }
    }
    // A question with one possible answer is a fact to learn, whatever is beside it.
    const shortcuts = Object.entries(groups).filter(([name, g]) => g.asked >= ENOUGH && g.answers.size > 1 && !hasFewAnswers(id, name))
      .flatMap(([name, g]) => Object.entries(g.won).filter(([, won]) => isShortcut(won, g.chance))
        .map(([tell, won]) => `${tell}: ${name}: ${Math.round((100 * won) / g.asked)}% of ${g.asked}, by chance ${Math.round((100 * g.chance) / g.asked)}%: ${g.example}`));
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
