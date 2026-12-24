// A teaching step asks only about what it or an earlier step has taught, and
// shows every sign and name it goes on to ask for.
import { describe, it, expect } from "vitest";
import teach from "../src/core/teach.js";
import questionScope from "../src/core/question-scope.js";
import microLessons from "../src/content/micro-lessons.js";
import ornamentsData from "../src/content/data/ornaments.js";

const { content, curriculum, notation: N, rng } = globalThis.MTT;
const { FIRST_TAUGHT, WRITTEN_FACTS, WRITTEN_SCOPE, firstTaughtBy } = curriculum;
const { FACTS, namedValues } = questionScope;

const DRAWS = 80;
// Enough to judge a share by.
const MANY = 400;
const steps = content.grades.flatMap(({ grade }) => teach.chapters(content, grade)
  .flatMap(({ topic, steps: list }) => list.map((step) => ({ ...step, grade, topic }))));
const asking = steps.filter((s) => s.check);
const skills = asking.filter((s) => !s.words);
const id = (s) => [`${s.objectiveId}${s.words ? ` (${s.title})` : ""}`, s];
const draw = (s, ask, n = DRAWS) => {
  const r = rng.create(`taught-${s.title}`);
  return Array.from({ length: n }, () => ask(r));
};
const checks = new Map(asking.map((s) => [s, draw(s, s.check)]));

const taughtBy = new Map();
const soFar = Object.fromEntries(WRITTEN_FACTS.map((fact) => [fact, []]));
for (const s of steps) {
  Object.entries(firstTaughtBy(s.objectiveId, s.grade)).forEach(([fact, values]) => { soFar[fact] = [...new Set([...soFar[fact], ...values])]; });
  taughtBy.set(s, { ...soFar });
}

// Values no lesson teaches, so no step may ask about them.
const LEFT_TO_PRACTICE = {
  4: { rests: ["breve rest", "dotted minim rest"] },
  6: { majorKeys: ["C#", "Cb"], minorKeys: ["A#", "Ab"], chords: ["III", "VII"], cadenceKeys: WRITTEN_SCOPE[6].added.cadenceKeys },
};

describe("what each skill is the first to teach", () => {
  it("names real skills, each with something its grade adds", () => {
    for (const [family, facts] of Object.entries(FIRST_TAUGHT)) {
      expect(steps.some((s) => s.objectiveId === family), family).toBe(true);
      for (const fact of Object.keys(facts)) expect(WRITTEN_FACTS, family).toContain(fact);
    }
  });

  it.each(content.grades.map((g) => g.grade))("covers everything Grade %i adds, or leaves it to practice", (grade) => {
    const known = taughtBy.get(steps.filter((s) => s.grade === grade).at(-1));
    for (const fact of WRITTEN_FACTS) {
      const missing = WRITTEN_SCOPE[grade].added[fact].filter((value) => !known[fact].includes(value));
      expect(missing, fact).toEqual(LEFT_TO_PRACTICE[grade]?.[fact] || []);
    }
  });
});

describe("a step's own question", () => {
  it("is read for every kind of thing a grade adds", () => {
    const all = WRITTEN_SCOPE[6];
    const read = (scope) => JSON.stringify(Object.values(FACTS).map(({ allowed }) => allowed(scope)));
    expect(WRITTEN_FACTS.filter((fact) => read({ ...all, [fact]: [] }) === read(all))).toEqual([]);
  });

  it.each(asking.filter((s) => s.words).map(id))("on %s offers only words met by then", (_id, s) => {
    const met = steps.slice(0, steps.indexOf(s) + 1).flatMap((x) => x.words || []).flatMap((w) => [w.name, w.meaning]).map((t) => N.plainText(t).toLowerCase());
    for (const q of checks.get(s)) for (const c of q.choices) expect(met, q.prompt).toContain(N.plainText(c).toLowerCase());
  });

  it("asks about grouping and rests only once their rules are taught", () => {
    const forms = (family) => new Set(checks.get(steps.find((s) => s.objectiveId === family)).map((q) => q.meta.examForm));
    for (const family of ["rhythm.time-signature.simple.g1", "rhythm.metre.simple-compound", "rhythm.metre.irregular"]) expect(forms(family), family).not.toContain("grouping");
    expect(forms("rhythm.time-signature.simple.g1")).not.toContain("rests");
    // Grades 2 and 3 have rules of their own on both, in later steps.
    for (const family of ["rhythm.time-signature.simple.g2", "rhythm.metre.simple-compound"]) for (const form of ["grouping", "rests"]) expect(forms(family), family).not.toContain(form);
    expect(forms("rhythm.metre.simple-compound.g4")).toContain("rests");
  });

  it("asks for each new key signature in the steps on writing them", () => {
    for (const grade of [4, 5]) {
      const s = steps.find((x) => x.objectiveId === `keys.signature.construct.g${grade}`);
      const { majorKeys, minorKeys } = WRITTEN_SCOPE[grade].added;
      expect(new Set(checks.get(s).map((q) => q.meta.about[0])).size).toBe(majorKeys.length + minorKeys.length);
    }
  });

  it.each(asking.map(id))("on %s needs nothing taught later", (_id, s) => {
    const later = Object.fromEntries(Object.entries(FACTS).map(([fact, { allowed }]) => {
      const known = allowed(taughtBy.get(s));
      return [fact, allowed(WRITTEN_SCOPE[s.grade]).filter((value) => !known.includes(value))];
    }));
    for (const q of checks.get(s)) {
      const named = namedValues(q);
      for (const fact of Object.keys(FACTS)) {
        // Outside rhythm a time signature is only printed: it answers nothing.
        if (fact === "timeSignatures" && q.meta.strand !== "rhythm") continue;
        expect(named[fact].filter((value) => later[fact].includes(value)), `${fact}: ${N.plainText(q.prompt)}`).toEqual([]);
      }
    }
  });

  // What a question can be set in, or be about.
  const SETTINGS = { keys: ["majorKeys", "minorKeys"], clefs: ["clefs"], timeSignatures: ["timeSignatures"], noteValues: ["noteValues"], tuplets: ["tuplets"] };
  const newSettings = (s) => Object.keys(SETTINGS).filter((fact) => SETTINGS[fact].some((f) => (FIRST_TAUGHT[s.objectiveId] || {})[f]));
  it.each(skills.filter((s) => newSettings(s).length).map(id))("on %s mostly practises what the step teaches", (_id, s) => {
    const nothing = Object.fromEntries(WRITTEN_FACTS.map((fact) => [fact, []]));
    const fresh = { ...nothing, ...firstTaughtBy(s.objectiveId, s.grade) };
    const onIt = draw(s, s.check, MANY).filter((q) => {
      const named = namedValues(q);
      return newSettings(s).some((fact) => named[fact].some((value) => FACTS[fact].allowed(fresh).includes(value)));
    });
    expect(onIt.length / MANY).toBeGreaterThan(0.4);
  });

  // Where a question has one of a few answers, passing over those the step's
  // stave would give away must not rule one of them out.
  it.each(skills.map(id))("on %s can have any answer practice gives it", (_id, s) => {
    const answers = (list) => list.filter((q) => q.choices && !N.isStaffHTML(q.answer)).map((q) => N.plainText(q.answer));
    const inPractice = answers(draw(s, (r) => s.topic.questions.forObjective(s.objectiveId, r), 120));
    const kinds = [...new Set(inPractice)];
    if (kinds.length > 8) return;
    const missingFrom = (questions) => kinds.filter((a) => inPractice.filter((x) => x === a).length > 6 && !answers(questions).includes(a));
    if (missingFrom(checks.get(s)).length) expect(missingFrom(draw(s, s.check, 300))).toEqual([]);
  });
});

describe("the Grade 7 figured-bass step", () => {
  it("can have chord vi as its answer, in any position", () => {
    const s = steps.find((x) => x.objectiveId === "harmony.figured-bass.g7");
    const answers = new Set(draw(s, s.check, 1000).map((q) => N.plainText(q.answer).toLowerCase()));
    expect([...answers]).toEqual(expect.arrayContaining(["vi", "vib", "vic"]));
  });
});

describe("what a step shows", () => {
  it("includes every example its topic has", () => {
    const { ORNAMENTS } = ornamentsData;
    const point = microLessons.LESSONS["g4-ornaments"]["terminology.ornaments.sound"].point;
    ORNAMENTS.forEach(({ name }) => expect(point).toContain(`${N.glyphBeside(name)} <b>${name}</b>`));

    const shown = new Set(skills.flatMap((s) => s.lesson.examples));
    const hidden = content.grades.flatMap((g) => g.topics).filter((t) => t.questions && t.id !== "g4-ornaments")
      .flatMap((t) => (t.examples || []).filter((x) => !shown.has(x)).map((x) => `${t.id}: ${N.plainText(x.caption)}`));
    expect(hidden).toEqual([]);
  });

  it("includes every word its answers use, unless an earlier step had it", () => {
    // Verdicts on what is written, in plain English.
    const PLAIN = ["true", "false", "correct", "correctly", "should", "changed", "short", "long", "right", "length"];
    const wordsOf = (html) => N.plainText(html).toLowerCase().split(/[^\p{L}]+/u).filter((w) => w.length > 3 || /^[iv]+$/.test(w)).map((w) => w.replace(/s$/, ""));
    const met = new Set(PLAIN);
    for (const s of steps) {
      const lesson = s.lesson || {};
      const facts = [...(lesson.facts || []), ...(s.words || [])].flatMap((w) => [w.name, w.meaning, w.note]);
      const staves = (lesson.examples || []).flatMap(({ caption, spec }) => [caption, spec.label || N.describe(spec)]);
      [s.title, lesson.point, lesson.html, ...facts, ...staves].filter(Boolean).flatMap(wordsOf).forEach((w) => met.add(w));
      const asked = (checks.get(s) || []).filter((q) => q.choices && !N.isStaffHTML(q.answer)).flatMap((q) => wordsOf(q.answer));
      expect([...new Set(asked)].filter((w) => !met.has(w)), s.objectiveId || s.title).toEqual([]);
    }
  });
});
