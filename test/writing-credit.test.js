// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import RM from "../src/rhythm-model.js";
import staffCheck from "../src/staff-check.js";
import harmonyCheck from "../src/harmony-check.js";
import writingCredit from "../src/writing-credit.js";
import { families } from "./question-families.js";
import { modelAnswer, startOf } from "./written-answers.js";

const { rng, content, mock, music: M } = globalThis.MTT;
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

  it("is one note and the moves on each side of it for a note left out of four-part writing", () => {
    of("harmony.four-part.whole").forEach((q) => {
      const answer = modelAnswer(q);
      const chords = answer.chords.map((notes, i) => (i === 2 ? notes.with(2, null) : notes));
      expect(share(q, { chords })).toBeCloseTo(1 - 0.5 / (3 * chords.length) - 0.5 * 2 / (chords.length - 1), 9);
    });
  });

  it.each(["harmony.melody.whole", "harmony.writing.figures"])("is some of the marks, but few, for a gap in %s", (id) => {
    of(id).forEach((q) => {
      const { picks } = modelAnswer(q);
      const got = share(q, { picks: picks.with(-3, null) });
      expect(got).toBeLessThan(1);
      expect(got).toBeGreaterThanOrEqual(0.65);
    });
  });

  it.each(WRITTEN.filter((id) => !MUSIC.includes(id)))("is never more for a mistake than for a gap in %s", (id) => {
    const r = rng.create(`gaps ${id}`);
    of(id).forEach((q) => {
      const { parts, harmony, check } = q.buildTask;
      const answer = modelAnswer(q);
      for (let n = 0; n < 8; n++) {
        const at = r.pick((answer.chords || answer.picks).flatMap((_, i) => (parts ? i >= parts.given : !harmony.picks[i]) ? [i] : []));
        const put = parts ? (note) => { const part = r.int(1, 3); return { note, part }; } : null;
        const { part } = put ? put() : {};
        const wrongNote = put && { ...answer.chords[at][part], letter: r.pick("ABCDEFG".split("")), accidental: 0 };
        const wrongPick = !put && (check.figures ? r.pick(check.figures[at]).pick : { name: r.pick(check.menu).name, inversion: r.int(0, 2), seventh: false });
        const fill = (x) => (put ? { chords: answer.chords.with(at, answer.chords[at].with(part, x)) } : { picks: answer.picks.with(at, x) });
        expect(share(q, fill(put ? wrongNote : wrongPick)), q.a11yText).toBeGreaterThanOrEqual(share(q, fill(null)) - 1e-9);
      }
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

describe("answers that take no thought", () => {
  const PASS = 0.66;
  const of = (id) => drawn.get(id);
  const share = (q, answer) => writingCredit.assess(q.buildTask, answer).share;

  it("are no pass in four parts with one chord copied, or the bass in every part, and seldom with one shape moved in parallel", () => {
    const above = (n, low) => [2, 3, 4, 5, 6].map((octave) => ({ ...n, octave })).find((x) => M.spelledToMidi(x) >= low);
    const stacked = (names, low) => names.reduce((list, n) => [...list, above(n, list.length ? M.spelledToMidi(list.at(-1)) + 1 : low)], []);
    for (const [style, low] of [["voices", 50], ["keyboard", 59]]) {
      const parallel = of("harmony.four-part.whole").map((q) => {
        const { chords: given } = q.buildTask.parts;
        const { chords: asked } = q.buildTask.check;
        const shapeOf = ({ notes, inversion }) => { const [root, third, fifth] = M.invert(notes, (3 - inversion) % 3); return [third, fifth, root]; };
        const answers = (upper) => share(q, { style, chords: given.map(([bass], i) => [bass, ...upper(bass, i)]) });
        expect(answers(() => stacked(shapeOf(asked[0]), low)), q.a11yText).toBeLessThan(PASS);
        expect(answers((bass) => [above(bass, 52), above(bass, 60), above(bass, 60)]), q.a11yText).toBeLessThan(PASS);
        return answers((_, i) => stacked(shapeOf(asked[i]), low));
      });
      expect(parallel.filter((x) => x >= PASS).length, style).toBeLessThan(parallel.length / 3);
    }
  });

  it("are no pass with the tonic chord throughout, or a bass with no figures", () => {
    of("harmony.melody.whole").forEach((q) => {
      const picks = q.buildTask.harmony.picks.map((p) => p || { name: q.buildTask.check.menu[0].name, inversion: 0, seventh: false });
      expect(share(q, { picks }), q.a11yText).toBeLessThan(PASS);
      expect(share(q, { picks, bass: harmonyCheck.placeBass(q.buildTask.check, picks) }), q.a11yText).toBeLessThan(PASS);
    });
    of("harmony.writing.figures").forEach((q) => {
      const { check, harmony } = q.buildTask;
      const picks = harmony.picks.map((p, i) => p || check.figures[i][0].pick);
      expect(share(q, { picks }), q.a11yText).toBeLessThan(PASS);
    });
  });

  it("are no pass with the key chord throughout a keyboard piece", () => {
    const shares = of("harmony.writing.keyboard").map((q) => {
      const { key, mode } = q.buildTask.check.home;
      const answer = modelAnswer(q);
      const lines = answer.lines.map((line, l) => ({ ...line, events: line.events.map((e, i) => (line.editable[i] ? { ...e, notes: [M.triad(key, mode, 1, 0, l ? 2 : 4)[i % 3]] } : e)) }));
      return share(q, { ...answer, lines });
    }).sort((a, b) => a - b);
    // A tune made of notes of the key chord can go with it for a bar or two.
    expect(shares[Math.floor(shares.length * 0.8)]).toBeLessThan(PASS);
  });

  it("are no pass with one long note to a bar in a keyboard piece", () => {
    of("harmony.writing.keyboard").forEach((q) => {
      const { key, mode } = q.buildTask.check.home;
      const answer = modelAnswer(q);
      const { bar } = RM.metre(answer.timeSignature);
      const long = [["w", 0], ["h", 1], ["h", 0]].find(([value, dots]) => RM.valueTicks(value, dots) === bar);
      const [tonic, leading] = [M.triad(key, mode, 1)[0], M.triad(key, mode, 5)[1]];
      const lines = answer.lines.map((line, l) => {
        const events = []; const editable = []; const barlines = [];
        let from = 0;
        [...line.barlines, line.events.length - 1].forEach((to, b, { length }) => {
          const own = line.editable[from];
          const note = { ...(b === length - 1 ? tonic : l ? M.triad(key, mode, 5)[0] : leading), octave: l ? 3 : 4 };
          const whole = own ? [{ ...line.events[from], notes: [note], duration: long[0], dots: long[1], rest: false, tie: false }] : line.events.slice(from, to + 1);
          events.push(...whole); editable.push(...whole.map(() => own));
          if (b < length - 1) barlines.push(events.length - 1);
          from = to + 1;
        });
        return { ...line, events, editable, barlines, tuplets: [], beams: [] };
      });
      expect(share(q, { ...answer, lines })).toBeLessThan(PASS);
    });
  });

  it.each(["harmony.compose.whole", "harmony.compose.twelve"])("are no pass with a note to a bar, or two notes in turn, in %s", (id) => {
    of(id).forEach((q) => {
      const start = startOf(q.buildTask);
      const { key, mode } = q.buildTask.check.home;
      const triad = M.triad(key, mode, 1).map((n) => ({ ...n, octave: start.events[0].notes[0].octave }));
      const given = start.editable.indexOf(true);
      const { bar } = RM.metre(start.timeSignature);
      const long = RM.valueOfTicks(bar);
      const build = (events) => ({ ...start, events, editable: events.map((_, i) => i >= given), barlines: RM.expectedBarlines({ timeSignature: start.timeSignature, events }), plan: modelAnswer(q).plan });
      const own = q.buildTask.check.bars - start.events.slice(0, given).reduce((n, _, i) => n + (start.barlines.includes(i) ? 1 : 0), 0);
      const slow = build([...start.events.slice(0, given), ...Array.from({ length: own }, (_, i) => ({ notes: [triad[i % 3]], ...long, rest: false, tie: false }))]);
      const two = build(start.events.map((e, i) => (i < given ? e : { ...e, notes: [triad[i % 2]] })));
      [slow, two].forEach((answer) => expect(share(q, answer), q.a11yText).toBeLessThan(PASS));
    });
  });
});

it("every kind of advice on music is judged either to cost marks or to be a matter of taste", () => {
  const TASTE = ["silent-bar", "gentle-close", "weak-close", "faint-move", "undone", "no-turn", "not-back", "off-plan", "many-peaks", "early-peak",
    "ajar", "shut", "early-close", "parallels", "no-suspension", "stretch", "weak-cadence"];
  const source = ["melody-check", "score-check"].map((name) => readFileSync(new URL(`../src/${name}.js`, import.meta.url), "utf8")).join("");
  const rules = new Set([...source.matchAll(/advice\("([\w-]+)"/g)].map(([, rule]) => rule));
  // An error, but one of spelling.
  rules.add("misspelt-move");
  expect([...writingCredit.CRAFT, ...writingCredit.THINNESS, ...TASTE].sort()).toEqual([...rules].sort());
});

it.each(["solo", "trio", "keyboard", "decoration"])("harmony.writing.%s is marked with notes too many or bars too long", (name) => {
  drawn.get(`harmony.writing.${name}`).forEach((q) => {
    const start = startOf(q.buildTask);
    start.lines.forEach((line, l) => {
      const at = line.editable.lastIndexOf(true);
      const extra = { ...line, events: [...line.events, { ...line.events[at] }], editable: [...line.editable, true] };
      const long = { ...line, events: line.events.with(at, { ...line.events[at], duration: "w" }) };
      [extra, long].forEach((changed) => {
        const { share } = writingCredit.assess(q.buildTask, { ...start, lines: start.lines.with(l, changed) });
        expect(share).toBeGreaterThanOrEqual(0);
        expect(share).toBeLessThan(0.66);
      });
    });
  });
});
