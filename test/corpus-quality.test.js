// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, it, expect } from "vitest";
import { plain, soundOf, SPELLING_IS_THE_SKILL } from "./choice-checks.js";
import { answerable, families } from "./question-families.js";

const { content, music, rng } = globalThis.MTT;

const SAMPLES = 400;
const MIN_DISTINCT = 10;
const MAX_ANSWER_SHARE = 0.6;
const POSITION_TOLERANCE = 0.4;
// How far, in standard deviations, a small count may stray by chance.
const CHANCE_SPREAD = 3;

// Pools bounded by the syllabus itself, where every possible question is
// already generated. Each entry names the bound; it fails if the pool grows
// past the gate so the list cannot go stale.
const SMALL_POOLS = {
  "terminology.instruments.percussion": "the four Grade 4 percussion instruments, asked both ways",
};

const written = families(content.grades);
const all = written.concat(families(content.auralGrades || []));

const samples = new Map();
function sample(family) {
  if (!samples.has(family.id)) {
    const r = rng.create("corpus-" + family.id);
    samples.set(family.id, Array.from({ length: SAMPLES }, () => family.topic.questions.forObjective(family.id, r)));
  }
  return samples.get(family.id);
}

function picked(family) {
  return sample(family).flatMap(answerable);
}

// Built answers and sung or tapped self-reports are not picked from a list.
const chosen = all.filter((f) => f.taskKind !== "perform"
  && !f.topic.questions.forObjective(f.id, rng.create("probe-" + f.id)).buildTask);

// A build task's item is the staff it starts from as well as its prompt.
function itemKey(q) {
  const bt = q.buildTask;
  const staff = bt ? JSON.stringify([bt.columns, bt.rhythm, bt.timeSignature, bt.barlines, bt.beams]) : "";
  return q.prompt + "\u0000" + q.answer + "\u0000" + staff;
}

function distinctItems(family) {
  return new Set(sample(family).map(itemKey)).size;
}

describe("corpus quality - pool depth", () => {
  it.each(written.map((f) => [f.id, f]))("%s: has enough distinct questions", (id, family) => {
    const distinct = distinctItems(family);
    if (SMALL_POOLS[id]) {
      expect(distinct, `${id} clears the gate; drop it from SMALL_POOLS`).toBeLessThan(MIN_DISTINCT);
      return;
    }
    expect(distinct, `${id}: ${distinct} distinct questions in ${SAMPLES} samples`).toBeGreaterThanOrEqual(MIN_DISTINCT);
  });

  it("names only real objectives in the small-pool list", () => {
    const ids = new Set(written.map((f) => f.id));
    Object.keys(SMALL_POOLS).forEach((id) => expect(ids.has(id), id).toBe(true));
  });
});

describe("corpus quality - distractor validity", () => {
  it.each(chosen.map((f) => [f.id, f]))("%s: no distractor is another way of writing the answer", (id, family) => {
    for (const q of picked(family)) {
      const answerText = plain(q.answer);
      const answerSound = soundOf(q.answer);
      for (const c of q.choices) {
        if (c === q.answer) continue;
        expect(plain(c), `${id}: "${c}" beside "${q.answer}"`).not.toBe(answerText);
        if (answerSound !== null && !SPELLING_IS_THE_SKILL.has(id)) {
          expect(soundOf(c), `${id}: "${c}" sounds the same as "${q.answer}"`).not.toBe(answerSound);
        }
      }
    }
  });
});

// How large an answer is, where a learner judges it by eye or ear: an interval's number,
// a degree of the scale or a count of things on the page. Null for other answers.
function sizeOf(choice, isNumber) {
  const name = plain(choice);
  if (isNumber) return /^\d+$/.test(name) ? Number(name) : null;
  return name === "tritone" ? 4 : music.parseIntervalName(name)?.number ?? music.parseOrdinal(name) ?? null;
}
const isTally = (q) => q.kind && q.kind !== "worth" && /how many|the number of/i.test(q.prompt);
const FARTHEST = 4;
const WHOLE_LIST = {
  "aural-pitch.interval.identify.g2": "the grade hears four intervals, and all are offered",
  "aural-pitch.interval.identify.g3": "the grade hears five intervals, and four are offered",
};

describe("corpus quality - choices near in size", () => {
  const byId = (id) => chosen.find((f) => f.id === id);
  const sizedIn = (family) => picked(family).flatMap((q) => {
    const isNumber = family.id.startsWith("keys.degree-number") || q.kind === "degree" || isTally(q);
    const sizes = q.choices.map((c) => sizeOf(c, isNumber));
    if (sizes.includes(null)) return [];
    const spread = Math.max(...sizes) - Math.min(...sizes);
    // An interval beside the same one an octave wider is a slip worth offering.
    const isOctaveSlip = spread === 7 && new Set(sizes).size === 2;
    return [{ q, spread: isOctaveSlip ? 0 : spread }];
  });

  it.each(chosen.filter((f) => !WHOLE_LIST[f.id]).map((f) => [f.id, f]))("%s: no interval, degree or count is too far from the answer to be mistaken for it", (id, family) => {
    const far = sizedIn(family).filter(({ spread }) => spread > FARTHEST).map(({ q }) => `${q.answer}: ${q.choices.join(", ")}`);
    expect(far).toEqual([]);
  });

  const MOST_SETS = 2000;
  it.each([1, 2, 3])("Grade %i extracts ask for the octave, which has few neighbours", (grade) => {
    const { topic, id } = byId(`analysis.extract.g${grade}`);
    const r = rng.create("octaves");
    const isOctave = (p) => p.kind === "marked" && /octave$/.test(p.answer);
    const asksIt = () => answerable(topic.questions.forObjective(id, r)).some(isOctave);
    let sets = 0;
    while (sets < MOST_SETS && !asksIt()) sets++;
    expect(sets).toBeLessThan(MOST_SETS);
  });

  it("finds the sizes in every kind of interval and degree question", () => {
    const sized = new Set(chosen.filter((f) => sizedIn(f).length).map((f) => f.id));
    ["intervals.number.g1", "intervals.quality.identify.g3", "intervals.compound", "keys.degree-number.g1", "aural-pitch.interval.identify.g5",
      "analysis.extract.g1", "analysis.extract.g5", "analysis.score.g6"].forEach((id) => expect(sized, id).toContain(id));
  });
});

// A described question lists each feature's answers in one fixed order.
const listed = chosen.filter((f) => !f.topic.questions.forObjective(f.id, rng.create("probe-" + f.id)).describe);

describe("corpus quality - balance", () => {
  it.each(listed.map((f) => [f.id, f]))("%s: the answer lands evenly across positions", (id, family) => {
    const seen = [];
    const expected = [];
    for (const q of picked(family)) {
      const at = q.choices.indexOf(q.answer);
      seen[at] = (seen[at] || 0) + 1;
      for (let i = 0; i < q.choices.length; i++) expected[i] = (expected[i] || 0) + 1 / q.choices.length;
    }
    expected.forEach((e, i) => {
      const allowed = Math.max(POSITION_TOLERANCE * e, CHANCE_SPREAD * Math.sqrt(e));
      expect(Math.abs((seen[i] || 0) - e), `${id}: position ${i + 1} holds the answer ${seen[i] || 0} times, expected about ${Math.round(e)}`)
        .toBeLessThanOrEqual(allowed);
    });
  });

  it.each(chosen.map((f) => [f.id, f]))("%s: no single answer dominates", (id, family) => {
    const counts = new Map();
    const items = picked(family);
    items.forEach((q) => counts.set(q.answer, (counts.get(q.answer) || 0) + 1));
    const [top, n] = [...counts].sort((a, b) => b[1] - a[1])[0];
    expect(n / items.length, `${id}: "${top}" is the answer ${n} times in ${items.length}`).toBeLessThanOrEqual(MAX_ANSWER_SHARE);
  });
});

describe("corpus quality - formatting", () => {
  const WRITTEN_ACCIDENTAL = /(?<![A-Za-z0-9#&])[A-G](?:bb?|##?|♯|♭|𝄪|𝄫)(?![A-Za-z])/u;
  it.each(all.map((f) => [f.id, f]))("%s: text read aloud spells accidentals as words", (id, family) => {
    for (const q of sample(family)) {
      if (q.a11yText) expect(q.a11yText, id).not.toMatch(WRITTEN_ACCIDENTAL);
    }
  });
});
