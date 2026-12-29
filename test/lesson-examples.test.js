// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, it, expect } from "vitest";
import lessonExamples from "../src/content/lesson-examples.js";
import staffSound from "../src/staff-sound.js";
import RM from "../src/rhythm-model.js";

const { content, notation: N, music: M } = globalThis.MTT;
const { EXAMPLES } = lessonExamples;
const { soundOf } = staffSound;

const topics = content.grades.flatMap((g) => g.topics);
const all = Object.entries(EXAMPLES).flatMap(([id, list]) => list.map((x, i) => [`${id} #${i + 1}`, x]));
const stavesOf = (spec) => spec.staves || [spec];
const note = (letter, octave, extra) => ({ letter, accidental: 0, octave, ...extra });

describe("lesson examples", () => {
  it("each belong to a topic, which shows them", () => {
    for (const id of Object.keys(EXAMPLES)) expect(topics.find((t) => t.id === id)?.examples, id).toBe(EXAMPLES[id]);
  });

  it("illustrate every drillable topic outside terms and instruments", () => {
    const bare = topics.filter((t) => t.questions && !t.examples).map((t) => t.id);
    expect(bare.filter((id) => !/-(terms|instruments)$/.test(id))).toEqual([]);
  });

  it.each(all)("%s has a caption and a text alternative", (_id, { caption, spec }) => {
    expect(N.plainText(caption)).toBeTruthy();
    expect(spec.label || N.describe(spec)).toBeTruthy();
  });

  it.each(all.filter(([, x]) => stavesOf(x.spec).some((s) => /\d/.test(s.timeSignature || ""))))("%s fills its bars", (_id, { spec }) => {
    for (const stave of stavesOf(spec)) {
      const { bar } = RM.metre(stave.timeSignature);
      const heads = N.voicesOf(stave)[0].map(([head]) => head);
      const spans = RM.spans({ events: heads.map((n) => ({ duration: n.duration || "q", dots: n.dots || 0 })), tuplets: stave.tuplets });
      const ends = [...(stave.barlines || []), heads.length - 1];
      const bars = ends.map((end, i) => {
        const start = i ? ends[i - 1] + 1 : 0;
        const wholeBarRest = start === end && heads[start].rest && heads[start].duration === "w";
        return wholeBarRest ? bar : spans[end][1] - spans[start][0];
      });
      if (bars[0] < bar) bars.splice(0, 1, bars[0] + bars.pop());
      bars.forEach((length) => expect(length).toBeCloseTo(bar));
    }
  });
});

describe("chords that move, from Grade 6", () => {
  // A table of chords, each on its own.
  const LISTS = ["g6-triads", "g7-secondary-sevenths"];
  // Shown as what to avoid.
  const FAULTY = ["g6-part-writing #3", "g6-harmony-write #3"];
  const upper = content.grades.filter((g) => g.grade >= 6).flatMap((g) => g.topics.map((t) => t.id)).filter((id) => EXAMPLES[id] && !LISTS.includes(id));
  const shown = upper.flatMap((id) => EXAMPLES[id].map((x, i) => [`${id} #${i + 1}`, x.spec])).filter(([id]) => !FAULTY.includes(id));

  it.each(shown)("%s has no consecutive 5ths or octaves", (_id, spec) => {
    const sound = soundOf(spec);
    const times = [...new Set(sound.map((e) => e.at))].sort((a, b) => a - b);
    const chords = times.map((t) => M.byPitch(sound.filter((e) => e.at <= t && e.at + e.beats > t + 1e-6).flatMap((e) => e.notes)));
    chords.slice(1).forEach((chord, i) => {
      if (chords[i].length > 1 && chord.length > 1) expect(M.consecutives(chords[i], chord)).toEqual([]);
    });
  });

  it("prepare every suspension in the chord before", () => {
    const suspensions = upper.flatMap((id) => EXAMPLES[id]).filter((x) => /suspension|\d-\d<\/b>/.test(x.caption));
    expect(suspensions).toHaveLength(5);
    suspensions.forEach(({ spec: { staves: [{ notes }] } }) => {
      const at = notes.findIndex((n) => n.mark);
      expect(notes[at - 1].tieToNext).toBe(true);
      expect(M.sameSpelling(notes[at - 1], notes[at])).toBe(true);
      expect(M.diatonic(notes[at + 1])).toBe(M.diatonic(notes[at]) - 1);
    });
  });
});

describe("the sound of a stave", () => {
  it("holds a tie, keeps silent for a rest and squeezes a tuplet", () => {
    const events = soundOf({
      tuplets: [[3, 5, 2]],
      notes: [note("A", 4, { duration: "h", tieToNext: true }), note("A", 4), { rest: true, duration: "q" },
        note("C", 5, { duration: "8" }), note("D", 5, { duration: "8" }), note("E", 5, { duration: "8" })],
    });
    expect(events.map((e) => e.beats)).toEqual([3, expect.closeTo(1 / 3), expect.closeTo(1 / 3), expect.closeTo(1 / 3)]);
    expect(events[1].at).toBe(4);
  });

  it("rests a whole bar for a semibreve rest alone in it", () => {
    const [before, after] = soundOf({
      timeSignature: "3/4", barlines: [0, 1],
      notes: [note("A", 4, { duration: "h", dots: 1 }), { rest: true, duration: "w" }, note("C", 5)],
    });
    expect([before.at, after.at]).toEqual([0, 6]);
  });

  it("starts the staves of a system together", () => {
    const events = soundOf({ staves: [{ notes: [note("B", 4)] }, { clef: "bass", notes: [[note("G", 2), note("D", 3)]] }] });
    expect(events.map((e) => [e.at, e.notes.length])).toEqual([[0, 1], [0, 2]]);
  });
});

describe("signs beside note values", () => {
  it("adds a sign to each value named, with its dots", () => {
    const html = N.signValues("two double-dotted crotchets");
    expect(html).toContain(N.glyphBeside("double-dotted crotchet"));
    expect(N.plainText(html)).toBe("two double-dotted crotchets");
  });

  it("recognises choices that only name note values", () => {
    for (const text of ["minim", "dotted crotchet", "a minim rest and a crotchet rest", "two crotchet rests"]) expect(N.isValueName(text), text).toBe(true);
    for (const text of ["with a minim beat, two in a bar", "4", "two", "count four crotchet beats"]) expect(N.isValueName(text), text).toBe(false);
  });
});
