// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
// A teaching step asks only about what it or an earlier step has taught, and
// shows every sign and name it goes on to ask for.
import { signsDrawn } from "./signs-drawn.js";
import { describe, it, expect } from "vitest";
import teach from "../src/core/teach.js";
import syllabusSkills from "../src/syllabus/skills.js";
import questionScope from "../src/core/question-scope.js";
import microLessons from "../src/content/micro-lessons.js";
import ornamentsData from "../src/content/data/ornaments.js";

const { content, curriculum, notation: N, objectives, rng } = globalThis.MTT;
const { FIRST_TAUGHT, WRITTEN_FACTS, WRITTEN_SCOPE, emptyScope, firstTaughtBy, isEnrichment, practisedBy } = curriculum;
const { FACTS, namedValues, valuesUsed } = questionScope;

const DRAWS = 80;
const steps = content.grades.flatMap(({ grade }) => teach.chapters(content, grade)
  .flatMap(({ topic, steps: list }) => list.map((step) => ({ ...step, grade, topic }))));
const asking = steps.filter((s) => s.check);
const skills = asking.filter((s) => !s.words);
const practised = skills.filter((s) => s.topic.questions);
const id = (s) => [`${s.objectiveId}${s.words ? ` (${s.title})` : ""}`, s];
const draw = (s, ask, n = DRAWS) => {
  const r = rng.create(`taught-${s.title}`);
  return Array.from({ length: n }, () => ask(r));
};
const checks = new Map(asking.map((s) => [s, draw(s, s.check)]));

const taughtBy = new Map();
const soFar = emptyScope();
for (const s of steps) {
  Object.entries(firstTaughtBy(s.objectiveId, s.grade)).forEach(([fact, values]) => { soFar[fact] = [...new Set([...soFar[fact], ...values])]; });
  taughtBy.set(s, { ...soFar });
}

// Values no lesson teaches, so no step may ask about them.
const LEFT_TO_PRACTICE = {
  6: { majorKeys: ["C#", "Cb"], minorKeys: ["A#", "Ab"] },
};

describe("what each skill is the first to teach", () => {
  it("names real skills, each with something its grade adds", () => {
    for (const [family, facts] of Object.entries(FIRST_TAUGHT)) {
      expect(steps.some((s) => s.objectiveId === family), family).toBe(true);
      for (const fact of Object.keys(facts)) expect(WRITTEN_FACTS, family).toContain(fact);
    }
  });

  it("names real skills where it says what a skill is about, or whose rule an exam form asks", () => {
    const ids = steps.map((s) => s.objectiveId);
    expect(Object.keys(syllabusSkills.ABOUT_ADDED).filter((family) => !ids.includes(family))).toEqual([]);
    const stems = ids.map(objectives.stem);
    expect(Object.values(syllabusSkills.FORM_SKILLS).filter((stem) => !stems.includes(stem))).toEqual([]);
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
    for (const q of checks.get(s)) for (const c of q.choices) {
      const offered = N.isStaffHTML(c) ? N.staffSpecs(c).flatMap(signsDrawn).map((sign) => sign.name) : [N.plainText(c)];
      offered.forEach((words) => expect(met, q.prompt).toContain(words.toLowerCase()));
    }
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

  // What each step's questions have to be about, if not everything they ask is new.
  const about = (s) => {
    const isNew = !steps.some((x) => x.grade < s.grade && x.objectiveId && objectives.stem(x.objectiveId) === objectives.stem(s.objectiveId));
    const scope = { ...emptyScope(), ...practisedBy(s.objectiveId, s.grade, isNew) };
    // A signature named by its size may be an earlier key's too.
    return Object.entries(FACTS).filter(([fact]) => fact !== "keySignatures").map(([fact, { allowed }]) => [fact, allowed(scope)]).filter(([, values]) => values.length);
  };
  const usesOneOf = (fresh, q) => {
    const used = valuesUsed(q);
    return fresh.some(([fact, values]) => (fact !== "timeSignatures" || q.meta.strand === "rhythm") && used[fact].some((v) => values.includes(v)));
  };
  it.each(practised.filter((s) => about(s).length).map(id))("on %s always uses something the step teaches", (_id, s) => {
    const fresh = about(s);
    for (const q of checks.get(s)) expect(usesOneOf(fresh, q), N.plainText(q.prompt)).toBe(true);
  });

  it("covers every skill a lower grade also has, and every one that is the first to teach something", () => {
    const stems = practised.map((s) => objectives.stem(s.objectiveId));
    const needed = practised.filter((s, i) => stems.indexOf(stems[i]) < i || Object.keys(FIRST_TAUGHT[s.objectiveId] || {}).length);
    const drawsOf = (skill, n) => draw(skill, (r) => skill.topic.questions.forObjective(skill.objectiveId, r), n);
    const subjectOf = (q) => N.plainText(String(q.meta.about?.[0] ?? q.answer));
    // A skill can mark each question on what a lower grade asks instead: a step passes
    // those over. Then nothing it leaves unmarked may be asked lower down.
    const marksRevision = (s) => {
      const lower = practised.filter((x) => x.grade < s.grade && objectives.stem(x.objectiveId) === objectives.stem(s.objectiveId));
      const known = new Set(lower.flatMap((x) => drawsOf(x, 300)).map(subjectOf));
      const own = drawsOf(s, 150);
      return lower.length > 0 && own.some((q) => q.meta.revises) && own.every((q) => q.meta.revises || !known.has(subjectOf(q)));
    };
    // Each set on a score is about music not seen before, whatever its grade.
    const scores = ["analysis.score.g7", "analysis.score.g8"];
    expect(needed.filter((s) => !about(s).length && !marksRevision(s)).map((s) => s.objectiveId)).toEqual(["notation.enharmonic.double-accidentals", "harmony.primary-triads.function", ...scores]);
  });

  it("never only goes over a lower grade's work", () => {
    for (const s of practised) expect(checks.get(s).filter((q) => q.meta.revises), s.objectiveId).toEqual([]);
    const asked = (skill) => checks.get(steps.find((s) => s.objectiveId === skill)).map((q) => N.plainText(q.prompt));
    expect(asked("harmony.chromatic-chords.g7").filter((text) => /form the (dominant|supertonic) 7th/.test(text))).toEqual([]);
    expect(asked("harmony.modulation.principles").filter((text) => /^Which key is the/.test(text))).toEqual([]);
  });

  it("shows no sharp or flat before Grade 1 has taught them", () => {
    const signs = checks.get(steps.find((s) => s.objectiveId === "notation.note.read"))
      .flatMap((q) => N.staffSpecs(q.prompt)).flatMap((spec) => N.voicesOf(spec).flat(2)).filter((n) => n.accidental);
    expect(signs).toEqual([]);
  });

  it("asks which metres are simple as well as which are compound", () => {
    const answers = checks.get(steps.find((s) => s.objectiveId === "rhythm.metre.simple-compound")).map((q) => String(q.answer));
    for (const kind of ["simple", "compound"]) expect(answers.some((a) => a.startsWith(kind)), kind).toBe(true);
  });

  it("does not count what only a wrong choice names, unless every clef offered has to be tried", () => {
    const melody = { prompt: "Which key is this melody in?", choices: ["D minor", "B major"], answer: "D minor", meta: {} };
    expect(namedValues(melody).keys).toContain("B major");
    expect(valuesUsed(melody).keys).toEqual(["D minor", "D minor"]);
    const noClef = N.staffHTML({ clef: "treble", hideClef: true, notes: [{ letter: "B", accidental: 0, octave: 4 }] });
    expect(valuesUsed({ prompt: noClef, choices: ["treble clef", "tenor clef"], answer: "treble clef", meta: {} }).clefs).toContain("tenor");
  });

  it("waits for a later skill that the question rests on", () => {
    const families = new Set(practised.map((s) => objectives.stem(s.objectiveId)));
    for (const s of practised) {
      const later = practised.slice(practised.indexOf(s) + 1).filter((x) => x.grade === s.grade).map((x) => objectives.stem(x.objectiveId));
      for (const { meta } of checks.get(s)) {
        if (!meta.restsOn) continue;
        expect(families).toContain(meta.restsOn);
        expect(later, `${s.objectiveId} asks for ${meta.restsOn}`).not.toContain(meta.restsOn);
      }
    }
  });

  // Where a question has one of a few answers, passing over those the step's
  // stave would give away must not rule one of them out.
  it.each(practised.map(id))("on %s can have any answer practice gives it", (_id, s) => {
    const fresh = about(s);
    const answers = (list) => list.filter((q) => q.choices && !N.isStaffHTML(q.answer)).map((q) => N.plainText(q.answer));
    const inPractice = answers(draw(s, (r) => s.topic.questions.forObjective(s.objectiveId, r), 120).filter((q) => !q.meta.revises && (!fresh.length || usesOneOf(fresh, q))));
    const kinds = [...new Set(inPractice)];
    if (kinds.length > 8) return;
    const missingFrom = (questions) => kinds.filter((a) => inPractice.filter((x) => x === a).length > 6 && !answers(questions).includes(a));
    if (missingFrom(checks.get(s)).length) expect(missingFrom(draw(s, s.check, 300))).toEqual([]);
  });
});

describe("the order of a chapter's steps", () => {
  it.each(content.grades.map((g) => g.grade))("puts extras after what the exam asks, at Grade %i", (grade) => {
    for (const { topic, steps: list } of teach.chapters(content, grade)) {
      const extras = list.map((s) => isEnrichment(s.objectiveId));
      expect(extras, topic.id).toEqual([...extras].sort((a, b) => Number(a) - Number(b)));
    }
  });

  it("names each step in a learner's words", () => {
    expect(steps.map((s) => s.title).filter((title) => /\bstage\b/i.test(title))).toEqual([]);
  });
});

describe("the Grade 7 figured-bass step", () => {
  it("can have chord vi as its answer, in any position", () => {
    const s = steps.find((x) => x.objectiveId === "harmony.figured-bass.g7");
    const answers = new Set(draw(s, s.check, 1000).map((q) => N.plainText(q.answer).toLowerCase()));
    expect([...answers]).toEqual(expect.arrayContaining(["via", "vib", "vic"]));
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
      const staves = (lesson.examples || []).flatMap(({ caption, spec }) => [caption, spec ? spec.label || N.describe(spec) : ""]);
      [s.title, lesson.point, lesson.html, ...facts, ...staves].filter(Boolean).flatMap(wordsOf).forEach((w) => met.add(w));
      const asked = (checks.get(s) || []).filter((q) => q.choices && !N.isStaffHTML(q.answer)).flatMap((q) => wordsOf(q.answer));
      expect([...new Set(asked)].filter((w) => !met.has(w)), s.objectiveId || s.title).toEqual([]);
    }
  });
});
