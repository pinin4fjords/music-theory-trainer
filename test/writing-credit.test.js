import { describe, expect, it } from "vitest";
import staffCheck from "../src/staff-check.js";
import writingCredit from "../src/writing-credit.js";
import { families } from "./choice-checks.js";
import { modelAnswer, startOf } from "./written-answers.js";

const { rng, content, mock } = globalThis.MTT;
const SAMPLES = 25;
const WRITTEN = Object.values(mock.BLUEPRINT).flatMap((plan) => plan.sections).filter((s) => s.write).map((s) => s.write);

const byId = new Map(families(content.grades).map((f) => [f.id, f]));
const drawn = new Map(WRITTEN.map((id) => {
  const r = rng.create(id);
  return [id, Array.from({ length: SAMPLES }, () => byId.get(id).topic.questions.forObjective(id, r))];
}));

describe.each(WRITTEN)("part marks for %s", (id) => {
  const asked = drawn.get(id);
  it("are all given for the model answer, and none for one left as it was", () => {
    asked.forEach((q) => {
      const answer = modelAnswer(q);
      expect(staffCheck.check(q.buildTask.check, answer).correct, q.a11yText).toBe(true);
      const { share, lost } = writingCredit.assess(q.buildTask, answer);
      expect({ share, lost }, q.a11yText).toEqual({ share: 1, lost: [] });
      expect(writingCredit.assess(q.buildTask, startOf(q.buildTask)).share, q.a11yText).toBe(0);
    });
  });
});

describe("what a slip costs", () => {
  const of = (id) => drawn.get(id);
  const share = (q, answer) => writingCredit.assess(q.buildTask, answer).share;
  const MUSIC = WRITTEN.filter((id) => !startOf(of(id)[0].buildTask).chords && !startOf(of(id)[0].buildTask).picks);
  // Applies `change` to the line of music in a melody's answer, or to the first of several.
  const inFirstLine = (answer, change) => (answer.lines ? { ...answer, lines: answer.lines.map((line, l) => (l ? line : change(line))) } : { ...answer, ...change(answer) });

  it("is one note's share for a note left out of four-part writing", () => {
    of("harmony.four-part.passage").forEach((q) => {
      const answer = modelAnswer(q);
      const chords = answer.chords.map((notes, i) => (i === 2 ? notes.with(2, null) : notes));
      expect(share(q, { chords })).toBeCloseTo(11 / 12, 9);
    });
  });

  it.each(["harmony.melody.whole", "harmony.writing.figures"])("is one chord's share for a gap in %s", (id) => {
    of(id).forEach((q) => {
      const { picks } = modelAnswer(q);
      const own = picks.length - q.buildTask.check.given.length;
      expect(share(q, { picks: picks.with(-3, null) })).toBeCloseTo(1 - 1 / own, 9);
    });
  });

  it.each(MUSIC)("is no more than its bar for a wrong length in %s", (id) => {
    of(id).forEach((q) => {
      const changed = inFirstLine(modelAnswer(q), (line) => {
        const at = line.editable.lastIndexOf(true);
        return { ...line, events: line.events.with(at, { ...line.events[at], dots: line.events[at].dots ? 0 : 1 }) };
      });
      const got = share(q, changed);
      expect(got, q.a11yText).toBeLessThan(1);
      expect(got, q.a11yText).toBeGreaterThanOrEqual(0.7);
    });
  });

  it.each(MUSIC)("is everything for a silent answer in %s", (id) => {
    of(id).forEach((q) => {
      const hush = (line) => ({ ...line, events: line.events.map((e, i) => (line.editable[i] ? { ...e, rest: true, tie: false } : e)) });
      const answer = modelAnswer(q);
      expect(share(q, answer.lines ? { ...answer, lines: answer.lines.map(hush) } : { ...answer, ...hush(answer) })).toBe(0);
    });
  });

  it.each(WRITTEN)("is always explained in %s", (id) => {
    const r = rng.create(`slips ${id}`);
    of(id).forEach((q) => {
      const answer = modelAnswer(q);
      const wrong = answer.chords ? { chords: answer.chords.map((notes, i) => (i === 3 ? notes.with(3, notes[1]) : notes)) }
        : answer.picks ? { picks: answer.picks.map((p, i) => (q.buildTask.check.given.includes(i) ? p : answer.picks[0])) }
          : inFirstLine(answer, (line) => ({ ...line, events: line.events.map((e, i) => (line.editable[i] ? { ...e, notes: r.pick(line.events).notes } : e)) }));
      const { share: got, lost } = writingCredit.assess(q.buildTask, wrong);
      expect(got < 1, q.a11yText).toBe(lost.length > 0);
      expect(got).toBeGreaterThanOrEqual(0);
    });
  });
});
