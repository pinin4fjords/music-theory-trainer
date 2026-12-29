// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
// Composing a melody: what the marking finds, and the questions that use it.
import { describe, expect, it, vi } from "vitest";
import audio from "../src/audio.js";
import compose from "../src/content/generators/compose.js";
import instrumentsData from "../src/content/data/instruments.js";
import melodyCheck from "../src/melody-check.js";
import RM from "../src/rhythm-model.js";

const { rng, music: M, notation: N } = globalThis.MTT;
const pitch = (text) => M.parseSpelled(text.slice(0, -1), Number(text.at(-1)));
const FULL = { peak: "", middle: "", speed: "Moderato", start: "mf", second: "mf", third: "mf" };

// "G4 A4:8 R:h D5:h.~ | ..." as an editor's model: R is a rest, ~ a tie to the next note.
function model(text, { timeSignature = "4/4", plan = FULL } = {}) {
  const events = [];
  const barlines = [];
  text.split(" ").forEach((token) => {
    if (token === "|") { barlines.push(events.length - 1); return; }
    const [, name, duration = "q", dot, tie] = /^([^:~]+)(?::(\w+)(\.?))?(~?)$/.exec(token);
    const rest = name === "R";
    events.push({ notes: [pitch(rest ? "C5" : name)], duration, dots: dot ? 1 : 0, rest, tie: !!tie });
  });
  return { timeSignature, events, barlines, tuplets: [], plan };
}
const C = { key: "C", mode: "major", label: "C major" };
const toKey = (key, mode, signs, certain = true) => ({ key, mode, label: `${key} ${mode}`, sign: pitch(signs[0]), signs: signs.map(pitch), certain });
const G = toKey("G", "major", ["F♯4"]);
const F = toKey("F", "major", ["B♭4"]);
const spec = (phrases, options) => ({ home: C, limits: [pitch("B♭3"), pitch("A6")], given: 1, instrument: "oboe", low: pitch("B3"), high: pitch("D6"), bars: phrases.at(-1).last + 1, phrases, ...options });
const one = (goal, options) => spec([{ last: 1, goal }], options);
const rules = (s, text, options) => melodyCheck.check(s, model(text, options)).diagnostics.map((d) => d.rule);
const mark = (s, text, options) => melodyCheck.check(s, model(text, options));

describe("what a melody must do", () => {
  it("has its bars, full, before anything else is read", () => {
    expect(mark(one(C), "E4 F4 G4 | C4:w")).toMatchObject({ correct: false, diagnostics: [] });
    expect(mark(one(C), "E4 F4 G4 A4 | G4:w | C4:w")).toMatchObject({ correct: false, message: expect.stringContaining("has 3 bars and needs 2") });
    expect(mark(one(C), "E4 F4 G4 D4 | C4:w").correct).toBe(true);
  });

  it("is more than rests, or one note", () => {
    expect(rules(one(C), "E4 R R:h | R:w")).toEqual(["silent"]);
    expect(rules(one(C), "E4 C4 C4 C4 | C4:w")).toEqual(["one-note"]);
    expect(mark(one(C), "E4 D4 C4 C4 | C4 C4 C4:h").message).toContain("Nearly every note you have added is C");
    expect(rules(one(C), "E4 D4 C4 D4 | C4:h C4:h")).not.toContain("one-note");
  });

  it("counts bars by their bar lines, as a semibreve rest fills any bar", () => {
    const four = spec([{ last: 3, goal: C }]);
    expect(rules(four, "E4 F4 | R:w | E4 D4 | C4:h", { timeSignature: "2/4" })).toEqual(["silent-bar"]);
    expect(rules(four, "E4 F4 | R:w | E4 C4 | D4:h", { timeSignature: "2/4" })).toEqual(["close"]);
    expect(rules(four, "E4 F4 G4 | R:w | E4 D4 B3 | C4:h.", { timeSignature: "3/4" })).toEqual(["silent-bar"]);
  });

  it("is more than one note, however long", () => {
    expect(rules(spec([{ last: 2, goal: C }]), "E4:w | C4:w~ | C4:w")).toEqual(["one-note"]);
  });

  it("stays within the instrument", () => {
    expect(mark(one(C), "E4 F4 G4 A3 | C4:w")).toMatchObject({ correct: false, message: expect.stringContaining("out of reach here for the oboe") });
  });

  it("takes the instrument's lowest note however it is spelt", () => {
    const flat = { key: "E♭", mode: "major", label: "E♭ major" };
    const b = { key: "B", mode: "minor", label: "B minor" };
    expect(mark(one(flat, { home: flat, low: pitch("B♭3") }), "G4 F4 D4 A♯3 | E♭4:w").correct).toBe(true);
    expect(mark(one(b, { home: b }), "F♯4 D4 C♯4 A♯3 | B3:w").correct).toBe(true);
    expect(rules(one(b, { home: b }), "F♯4 D4 C♯4 A3 | B3:w")).toEqual(["range"]);
  });

  it("closes on a note of the tonic chord, and prefers the key note", () => {
    expect(rules(one(C), "E4 F4 G4 D4 | C4:w")).toEqual([]);
    expect(rules(one(C), "E4 F4 G4 D4 | E4:w")).toEqual(["gentle-close"]);
    expect(rules(one(C), "E4 F4 G4 E4 | D4:w")).toEqual(["close"]);
    expect(rules(one(C), "E4 F4 G4 D4 | R:w")).toEqual(["no-close"]);
  });

  it("may close on a note held over the bar line, or with a rest after it", () => {
    expect(rules(one(C), "E4 D4 C4:h~ | C4:w")).toEqual([]);
    expect(rules(one(C), "E4 F4 G4 D4 | C4:h R:h")).toEqual([]);
  });

  it("names a note that sounds right and is written wrongly", () => {
    const flats = { key: "E♭", mode: "major", label: "E♭ major" };
    expect(mark(one(flats, { home: flats }), "G4 F4 G4 F4 | D♯4:w").message).toContain("it is written E♭");
    expect(mark(one(F), "E4 G4 A♯4 G4 | F4:w").message).toContain("A♯ in bar 1 sounds right for the move, but in F major it is written B♭");
  });
});

describe("moving to another key", () => {
  it("needs a note the first key does not have", () => {
    expect(rules(one(G), "E4 D4 F♯4 A4 | G4:w")).toEqual([]);
    const { correct, message, hint } = mark(one(G), "E4 D4 E4 A4 | G4:w");
    expect(correct).toBe(false);
    expect(message).toContain("F♯");
    expect(hint).not.toContain("F♯");
  });

  it("takes any note that is new, not only the leading note", () => {
    const home = { key: "A", mode: "minor", label: "A minor" };
    const d = toKey("D", "minor", ["C♯5", "B♭4"]);
    expect(rules(one(d, { home }), "A4 B♭4 G4 E4 | D4:w")).toEqual([]);
    expect(rules(one(d, { home }), "A4 C♯5 D5 E5 | D5:w")).toEqual([]);
    expect(rules(one(d, { home }), "A4 B4 G4 E4 | D4:w")).toEqual(["no-move"]);
  });

  it("is not shown by the home key's own raised 6th", () => {
    const home = { key: "A", mode: "minor", label: "A minor" };
    const e = toKey("E", "minor", ["D♯4", "F♯4"]);
    expect(rules(one(e, { home }), "E5 D5 G4 F♯4 | E4:w")).not.toContain("no-move");
    expect(rules(one(e, { home }), "E4 F♯4 G♯4 A4 | E4:w")).toEqual(["no-move"]);
  });

  it("may repeat its new note in a short answer", () => {
    expect(mark(one(F, { home: F, given: 1 }), "C5 E4 E4 E4 | F4:w").diagnostics.map((d) => d.rule)).not.toContain("one-note");
  });

  it("is weakened by the old form of that note, unless the line slides through it", () => {
    expect(mark(one(G), "E4:8 F♯4:8 G4 F4 A4 | G4:w")).toMatchObject({ correct: true, message: expect.stringContaining("F♮ in bar 1 comes after F♯") });
    expect(rules(one(G), "G4 F♯4 F4 A4 | G4:w")).toEqual([]);
    expect(rules(one(toKey("A", "minor", ["G♯4"])), "E4 G♯4 A4 G4 | A4:w")).toEqual([]);
  });

  it("is only advised to show the relative major, which has no new note", () => {
    const relative = toKey("C", "major", ["G4"], false);
    expect(mark(one(relative), "A4 B4 E4 D4 | C4:w")).toMatchObject({ correct: true, message: expect.stringContaining("would be clearer with G♮") });
  });

  it("is advised to undo the move before the end", () => {
    const back = (second) => rules(spec([{ last: 1, goal: G }, { last: 3, goal: C }]), `E4 D4 F♯4 A4 | G4:w | ${second}`);
    expect(back("G4 F4 E4 D4 | C4:w")).toEqual([]);
    expect(back("G4 F♯4 E4 D4 | C4:w")).toEqual(["not-back"]);
    expect(back("G4 A4 E4 D4 | C4:w")).toEqual(["not-back"]);
  });
});

describe("advice", () => {
  const style = (text, options, s = one(C)) => rules(s, text, options);

  it("never makes a melody wrong", () => {
    expect(mark(one(C), "E4 B4 C4 B4 | D4 E4 C4 C5:8 C5:8")).toMatchObject({ correct: true });
  });

  it("is about leaps, the leading note and the last note", () => {
    expect(style("E4 F4 B4 D4 | C4:w")).toContain("hard-leap");
    expect(style("C4 G4 C5 D5 | C5:w")).toContain("no-turn");
    expect(style("E4 F4 G4 B4 | E4:w")).toContain("leading-note");
    expect(style("E4 F4 B4 D5 | C5:w")).not.toContain("leading-note");
    expect(style("E4 F4 G4 D4 | E4:h E4 C4")).toContain("weak-close");
    expect(style("E4 F4 G4 D4 | E4:h E4 E4:8 C4:8")).toContain("short-close");
  });

  it("says when a melody hardly moves", () => {
    expect(style("E4 D4 D4 E4 | C4 C4 C4 C4")).toContain("still");
    expect(style("E4 E4 F4 F4 | D4 D4 C4:h")).not.toContain("still");
  });

  it("judges a leap by the note a piano meant, and says how to write it", () => {
    const c = { key: "C", mode: "minor", label: "C minor" };
    const { correct, message } = mark(one(c, { home: c }), "G4 C4 D♯4 D4 | C4:w");
    expect(correct).toBe(true);
    expect(message).toBe("D♯ in bar 1 sounds right, but in C minor it is written E♭.");
  });

  it("is about the learner's notes, not those they were given", () => {
    expect(style("B4:8 E4:8 D4 F4 D4 | C4:w", undefined, one(C, { given: 2 }))).toEqual([]);
  });

  it("compares the melody with the learner's plan", () => {
    const eight = spec([{ last: 1, goal: null }, { last: 3, goal: C }], { isPlanned: true });
    const planned = (plan) => style("E4 F4 G4 A4 | G4:w | E4 G4 C5 G4 | C4:w", { plan: { ...FULL, ...plan } }, eight);
    expect(planned({ peak: "3", middle: "open" })).toEqual([]);
    expect(planned({ peak: "1" })).toContain("off-plan");
    expect(planned({ middle: "closed" })).toContain("ajar");
    expect(planned({ speed: "" })).toEqual(["unmarked"]);
  });
});

const KINDS = { continuationQuestion: 100, answerQuestion: 60, moveQuestion: 60, wholeQuestion: 60 };
const drawn = Object.fromEntries(Object.entries(KINDS).map(([kind, n]) => {
  const r = rng.create(`compose-${kind}`);
  return [kind, Array.from({ length: n }, () => compose[kind](r))];
}));
const tasks = ["answerQuestion", "moveQuestion", "wholeQuestion"].flatMap((kind) => drawn[kind]);
// The events a task starts from.
const seed = ({ buildTask: t }) => ({
  timeSignature: t.timeSignature, barlines: t.barlines, tuplets: [],
  events: t.columns.map((notes, i) => ({ notes, ...t.rhythm[i], rest: false, tie: false })),
});

describe("the writing questions", () => {
  it("give full bars that are not yet an answer", () => {
    tasks.forEach((q) => {
      const start = seed(q);
      expect(RM.checkBarTotals(start).correct, q.prompt).toBe(true);
      expect(start.barlines.length + 1, q.prompt).toBe(q.buildTask.check.bars);
      expect(melodyCheck.check(q.buildTask.check, start).diagnostics.map((d) => d.rule), q.prompt).toEqual(["one-note"]);
    });
  });

  it("start within a reach the instrument really has", () => {
    tasks.forEach(({ prompt, buildTask: { check, columns } }) => {
      const [low, high] = instrumentsData.SOUNDING_RANGES[check.instrument].map(([n, octave]) => M.spelledToMidi(M.parseSpelled(n, octave)));
      const reach = [check.low, check.high].map(M.spelledToMidi);
      expect(reach[0], prompt).toBeGreaterThanOrEqual(low);
      expect(reach[1], prompt).toBeLessThanOrEqual(high);
      columns.forEach(([n]) => expect(M.spelledToMidi(n) >= reach[0] && M.spelledToMidi(n) <= reach[1], prompt).toBe(true));
    });
  });

  it("show the move with a note that is in the melody printed", () => {
    const moving = drawn.moveQuestion.concat(drawn.wholeQuestion.filter((q) => q.buildTask.check.phrases[0].goal));
    moving.forEach((q) => {
      const [, sign, bar] = /do\. (\S+) in bar (\d) shows/.exec(N.plainText(q.explanation).replace("would do. ", "would do. "));
      expect(["3", "4"], q.prompt).toContain(bar);
      expect(q.buildTask.check.phrases[0].goal.signs.map(M.nameWithSign), q.prompt).toContain(sign);
    });
  });

  it("let every place on offer be used", () => {
    tasks.forEach(({ prompt, buildTask: { check, range, pianoRange } }) => {
      [check.low, check.high].forEach((n) => {
        [M.fromDiatonic(M.diatonic(n)), n].map(M.spelledToMidi).forEach((midi) => {
          expect(midi >= range.minMidi && midi <= range.maxMidi, prompt).toBe(true);
          expect(midi >= pianoRange.from && midi <= pianoRange.to, prompt).toBe(true);
        });
      });
    });
  });

  it("ask for every related key, and half or more of the long ones move", () => {
    const relations = new Set(tasks.map((q) => /the (dominant|subdominant|relative m\w+)<|, the (dominant|subdominant|relative m\w+),/.exec(q.prompt)?.slice(1).find(Boolean)));
    ["dominant", "subdominant", "relative major", "relative minor"].forEach((r) => expect([...relations]).toContain(r));
    const moving = drawn.wholeQuestion.filter((q) => q.buildTask.check.phrases[0].goal).length / drawn.wholeQuestion.length;
    expect(moving).toBeGreaterThan(0.45);
    expect(moving).toBeLessThan(0.75);
  });

  it("play the learner's melody", () => {
    const spy = vi.spyOn(audio, "events").mockImplementation(() => {});
    const [q] = drawn.wholeQuestion;
    q.buildTask.playAttempt({ ...seed(q), plan: { ...FULL, speed: "Allegro", start: "p", second: "f" } });
    const [sound] = spy.mock.calls[0];
    expect(sound[0].vel).toBeLessThan(sound.at(-1).vel);
    spy.mockRestore();
  });
});

describe("choosing an ending", () => {
  const read = (q) => q.choices.map((c) => {
    const text = N.plainText(c);
    const last = /Notes: (.*?)\. ?(?:Beamed|$)/.exec(text)[1].split(", ").filter((t) => !/bar line/.test(t)).at(-1);
    return { isAnswer: c === q.answer, last: last.replace(/ (\d|dotted|semi|minim|crotchet|quaver).*/, "").replace(/\d$/, ""), text };
  });

  it("has two endings on each key note, so that neither sign settles it alone", () => {
    drawn.continuationQuestion.forEach((q) => {
      const ends = read(q);
      const counts = {};
      ends.forEach(({ last }) => { counts[last] = (counts[last] || 0) + 1; });
      expect(Object.values(counts).sort(), q.prompt).toEqual([2, 2]);
      expect(new Set(ends.map(({ text }) => text)).size, q.prompt).toBe(4);
    });
  });

  it("moves to each key on offer often", () => {
    const to = drawn.continuationQuestion.map((q) => /, the (dominant|subdominant|relative minor),/.exec(q.prompt)?.[1]).filter(Boolean);
    ["dominant", "subdominant", "relative minor"].forEach((r) => expect(to.filter((x) => x === r).length / to.length, r).toBeGreaterThan(0.15));
  });

  it("asks about staying as often as about moving", () => {
    const stay = drawn.continuationQuestion.filter((q) => /stay there/.test(q.prompt)).length / KINDS.continuationQuestion;
    expect(stay).toBeGreaterThan(0.35);
    expect(stay).toBeLessThan(0.65);
  });
});
