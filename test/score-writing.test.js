// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
// Writing over a given harmony: what the marking finds, and the questions that use it.
import { describe, expect, it, vi } from "vitest";
import audio from "../src/audio.js";
import composing from "../src/content/generators/compose.js";
import harmonise from "../src/content/generators/harmonise.js";
import harmonyCheck from "../src/harmony-check.js";
import scoreCheck from "../src/score-check.js";
import scoreWriting from "../src/content/generators/score-writing.js";
import RM from "../src/rhythm-model.js";
import { eventOf, modelAnswer, startOf } from "./written-answers.js";

const { rng, music: M } = globalThis.MTT;
const pitch = (text) => M.parseSpelled(text.slice(0, -1), Number(text.at(-1)));

// "G4 A4:8 C4+E4 D5:h.~ | ..." as an editor's model, in 4/4. A note in brackets was given.
function model(text) {
  const events = [];
  const barlines = [];
  const editable = [];
  text.split(" ").forEach((token) => {
    if (token === "|") { barlines.push(events.length - 1); return; }
    const [, open, name, duration = "q", dot, tie] = /^(\[?)([^:~\]]+)(?::(\w+)(\.?))?(~?)\]?$/.exec(token);
    const rest = name === "R";
    events.push({ notes: (rest ? "C5" : name).split("+").map(pitch), duration, dots: dot ? 1 : 0, rest, tie: !!tie });
    editable.push(!open);
  });
  return { timeSignature: "4/4", events, barlines, tuplets: [], editable };
}
const BAR = RM.metre("4/4").bar;
const chord = (label, notes, from, to) => ({ label, notes: notes.map((n) => pitch(`${n}4`)), from: from * BAR, to: to * BAR });
const I = (from, to) => chord("the C major chord", ["C", "E", "G"], from, to);
const V = (from, to) => chord("the G major chord", ["G", "B", "D"], from, to);
const line = (name) => ({ name, instrument: "violin", low: pitch("G3"), high: pitch("D6"), limits: [pitch("G3"), pitch("E7")], isSung: true });
const spec = (chords, options) => ({ check: "lines", home: { key: "C", mode: "major", label: "C major" }, bars: chords.at(-1).to / BAR, chords, lines: [line("violin I")], ...options });
const mark = (s, ...lines) => scoreCheck.check(s, { timeSignature: "4/4", lines: lines.map(model) });
const kinds = (s, text) => mark(s, text).found.map((f) => f.kind);
const errors = (result) => result.diagnostics.filter((d) => d.level === "error").map((d) => d.rule);

describe("decoration in a line over given chords", () => {
  const over = spec([I(0, 1), V(1, 2), I(2, 3)]);
  it.each([
    ["E5 F5 G5 E5 | D5:h B4:h | C5:w", ["passing note"]],
    ["E5 F5 E5 C5 | D5:h B4:h | C5:w", ["auxiliary note"]],
    ["E5 E5 D5 C5~ | C5 B4 D5:h | C5:w", ["accented passing note", "suspension"]],
    ["E5 E5 D5 C5 | C5 B4 D5:h | C5:w", ["accented passing note", "suspension"]],
    ["E5:h G5:h | E5 D5 B4:h | C5:w", ["appoggiatura"]],
    ["E5:h C5:h | G4 B4 D5 C5 | C5:w", ["anticipation"]],
    ["E5:h E5 C5 | B4 D5 D5 E5 | C5:w", ["changing note"]],
    ["E5:h E5 C5 | B4:h C♯5 D5 | C5:w", ["accented passing note"]],
    ["E5:h C5:h~ | C5 A4:8 B4:8 D5:h | C5:w", ["suspension", "decorating note"]],
    ["E5:h C5:h~ | C5 D5:8 B4:8 D5:h | C5:w", ["suspension"]],
    ["E5:h C5:h | C5:8 C5:8 B4 D5:h | C5:w", ["suspension"]],
    ["E5:h F5:8 F5:8 G5 | D5:h B4:h | C5:w", ["accented passing note"]],
    ["C5 B4 G4 A4 | B4:h D5:h | C5:w", ["changing note", "passing note"]],
    ["E5 F5 D5 E5 | D5:h B4:h | C5:w", ["auxiliary note", "auxiliary note"]],
    ["E5:h F5 G5 | D5:h B4:h | C5:w", ["accented passing note"]],
    ["C5:q. A4:8 G4:h | D5:h B4:h | C5:w", ["decorating note"]],
    ["E5:q. F5:8 C5:h | D5:h B4:h | C5:w", ["changing note"]],
  ])("names it in %s", (text, expected) => {
    expect(mark(over, text)).toMatchObject({ correct: true });
    expect(kinds(over, text)).toEqual(expected);
  });

  it.each([
    ["E5:h A5 C5 | D5:h B4:h | C5:w", "a note leapt to and from"],
    ["E5:h E5 C5~ | C5 G4 D5:h | C5:w", "a held note that leaps away"],
    ["C5:8 C♯5:8 D5:8 D♯5:8 F5:8 F♯5:8 G5 | D5:h B4:h | C5:w", "a climb through every semitone"],
    ["E5:h F5 A4 | D5:h B4:h | C5:w", "two notes that lead nowhere"],
  ])("finds nothing to explain in %s: %s", (text) => {
    const result = mark(over, text);
    expect(result.correct).toBe(false);
    expect(new Set(errors(result))).toEqual(new Set(["clash"]));
    expect(result.message).toContain("nothing explains it as decoration");
  });

  it("takes a piano's spelling, and says how the note is written", () => {
    const sharp = spec([I(0, 1), chord("the E7 chord", ["E", "G♯", "B", "D"], 1, 2), I(2, 3)]);
    const result = mark(sharp, "E5 D5 C5:h | B4:h A♭4:h | G4:w");
    expect(result.correct).toBe(true);
    expect(result.message).toContain("in the E7 chord it is written G♯");
  });
});

describe("notes that overlap no chord they clash with", () => {
  it("reads a line that runs on past the last chord", () => {
    const over = spec([I(0, 1), V(1, 2), I(2, 3)]);
    const long = { timeSignature: "4/4", lines: [model("E5:h E5:h | D5:h B4:h | C5:w D5 A4")] };
    expect(() => scoreCheck.diagnose(over, long)).not.toThrow();
  });

  it("names the chord that a note repeated into it clashes with", () => {
    const over = spec([I(0, 1), V(1, 2), I(2, 3)]);
    const text = "E5 G4 C5 E5 | G5 B4 A5 A5 | A5 D5 C5:h";
    expect(() => mark(over, text)).not.toThrow();
    expect(() => mark(over, "E5:h G4 C5 | C5 F5 D5:h | C5:w")).not.toThrow();
  });
});

describe("what lines of music must do", () => {
  const over = spec([I(0, 1), V(1, 2), I(2, 3)]);
  it("has its bars, then its notes, then a close", () => {
    expect(mark(over, "E5 F5 G5 | D5:w | C5:w")).toMatchObject({ correct: false, diagnostics: [] });
    expect(errors(mark(over, "E5 E5 E5 E5 | E5 E5 E5 E5 | E5:w"))).toContain("one-note");
    expect(errors(mark(over, "E5 F5 G5 E5 | D5:h B4:h | R:w"))).toEqual(["no-close"]);
  });

  it("wants more than rests, or two notes to and fro", () => {
    const long = spec([I(0, 1), V(1, 2), I(2, 3), V(3, 4), I(4, 5), I(5, 6)]);
    expect(errors(mark(long, "E5 F5 G5 E5 | R:w | R:w | R:w | R:w | E5:h C5:h"))).toEqual(["silent"]);
    expect(mark(long, "E5 F5 G5 E5 | D5:w | R:w | B4:w | D5:h C5:h | C5:w").correct).toBe(true);
    const still = mark(long, "E5:h G5:h | G5:w | G5:h E5:h | G5:w | E5:h G5:h | E5:w");
    expect(still.message).toContain("keeps to two notes");
  });

  it("does not mark the question's own notes", () => {
    expect(errors(mark(over, "[E5:h] [A5] [C5] | D5:h B4:h | C5:w"))).toEqual([]);
  });

  it("counts the decoration a task asks for", () => {
    const wanting = { ...over, needs: { suspensions: 1, others: 1 } };
    expect(mark(wanting, "E5 E5 D5 C5~ | C5 B4 D5:h | C5:w").correct).toBe(true);
    const short = mark(wanting, "E5 F5 G5 E5 | D5:h B4:h | C5:w");
    expect(short).toMatchObject({ correct: false, message: "The passage needs at least 1 suspension (you have 0)." });
  });

  it("marks parallels where the style forbids them, and only remarks on them elsewhere", () => {
    const bass = model("C3:w | G2:w | C3:w");
    const text = "G5:h E5:h | D5:h B4 D5 | C5:w";
    const strict = mark({ ...over, bass, isStrict: true }, "E5:h G4:h | D4:h B4 D5 | C5:w");
    expect(errors(strict)).toEqual(["parallels"]);
    expect(mark({ ...over, bass }, "E5:h G4:h | D4:h B4 D5 | C5:w")).toMatchObject({ correct: true });
    expect(errors(mark({ ...over, bass, isStrict: true }, text))).toEqual([]);
  });

  it("says which of two lines is at fault, and marks that one", () => {
    const pair = { ...over, lines: [line("violin I"), line("violin II")] };
    const result = mark(pair, "G5:h E5:h | D5:h D5:h | E5:w", "E5:h A4 C5 | B4:h B4:h | C5:w");
    expect(result.message).toContain("A in bar 1 in the violin II");
    expect(result.marks.lines.map((m) => Object.keys(m.columns))).toEqual([[], ["1"]]);
  });
});

describe("two hands whose harmony the learner chooses", () => {
  const near = (label, notes, need, falls) => ({ label, need, notes: notes.map((n) => pitch(`${n}4`)), ...(falls && { falls: pitch(`${falls}4`) }) });
  const menu = [near("the C major chord", ["C", "E", "G"], 2), near("the D minor chord", ["D", "F", "A"], 2), near("the F major chord", ["F", "A", "C"], 2), near("the G major chord", ["G", "B", "D"], 2),
    near("the A minor chord", ["A", "C", "E"], 2), near("the G7 chord", ["G", "B", "D", "F"], 2, "F"), near("the D7 chord", ["D", "F♯", "A", "C"], 3, "C"), near("the 7th chord on C", ["C", "E", "G", "B"], 3, "B")];
  const hand = (name, isSung) => ({ ...line(name), instrument: name, isHand: true, isSung, low: pitch("C2"), high: pitch("C6"), limits: [pitch("C2"), pitch("C6")] });
  const cadence = { label: "the G7 chord", notes: menu[5].notes };
  // One reading of the outline, I - ii - V - I, whose first two bars of tune are given.
  const free = { ...spec([I(0, 1), chord("the D minor chord", ["D", "F", "A"], 1, 2), V(2, 3), I(3, 4)]), lines: [hand("right hand", true), hand("left hand", false)], menu, cadence };
  const TUNE = "[E5:h] [G5:h] | [A5:h] [F5:h] | D5:h B4:h | C5:w";

  it.each([
    ["the chords it was made from", "C3:h E3+G3:h | D3:h F3+A3:h | G2:h D3+F3:h | C3+G3:w"],
    ["another chord that has the given notes", "C3:h E3+G3:h | F2:h C3+F3:h | G2:h D3+F3:h | C3+G3:w"],
    ["a chord for part of a bar, heard in full", "C3:h E3+G3:h | F2:h D3+F3+A3:h | G2:h D3+F3:h | C3+G3:w"],
  ])("takes %s", (_, left) => {
    const result = mark(free, TUNE, left);
    expect(result.message).not.toContain("makes no chord");
    expect(result.correct).toBe(true);
  });

  it("finds a note in any part of a chord that makes no chord with the given tune", () => {
    const result = mark(free, TUNE, "C3:h E3+G3:h | D3+F3+G♯3:w | G2:h D3+F3:h | C3+G3:w");
    expect(errors(result)).toContain("clash");
    expect(result.message).toMatch(/G♯ in bar 2 in the left hand makes no chord with the notes around it/);
    expect(result.marks.lines.map((m) => Object.keys(m.columns))).toEqual([[], ["2"]]);
  });

  it("follows each note of a chord to see how it is left", () => {
    const held = mark(free, TUNE, "C3:h E3+G3:h | F2:h F3+C4:h | G3+C4:h G3+B3:h | C3+G3:w");
    expect(held.correct).toBe(true);
    expect(held.found.map(({ kind }) => kind)).toContain("suspension");
    expect(mark(free, TUNE, "C3:h E3+G3:h | F2:h F3+C4:h | G3+C4:h G3+F3:h | C3+G3:w").correct).toBe(false);
  });

  it("does not take the key chord throughout for harmony", () => {
    const result = mark(free, TUNE, "C3:h E3+G3:h | C3:h E3+G3:h | C3:h E3+G3:h | C3+G3:w");
    expect(errors(result)).toContain("clash");
  });

  it("wants the dominant chord heard before the close", () => {
    const plain = "[E5:h] [G5:h] | [A5:h] [F5:h] | A4:h C5:h | C5:w";
    const result = mark(free, plain, "C3:h E3+G3:h | D3:h F3+A3:h | F2:h A2+C3:h | C3+G3:w");
    expect(errors(result)).toEqual(["no-cadence"]);
    expect(result.message).toContain("let its 3rd, B, be heard");
    expect(errors(mark(free, "[E5:h] [G5:h] | [A5:h] [F5:h] | G4:w | C5:w", "C3:h E3+G3:h | D3:h F3+A3:h | G2:h G3:h | C3+G3:w"))).toEqual(["no-cadence"]);
  });

  it.each([
    ["a 6-4 chord and V in one bar", "[E5:h] [G5:h] | [A5:h] [F5:h] | E5:h D5:h | C5:w", "C3:h E3+G3:h | F2:h C3+F3:h | G2+C3:h G2+B2:h | C3+E3:w"],
    ["ii and V7 in one bar", "[E5:h] [G5:h] | [A5:h] [F5:h] | A4:h B4:h | C5:w", "C3:h E3+G3:h | F2:h C3+F3:h | D3+F3+A3:h G2+D3+F3:h | C3+E3:w"],
    ["V and I both in the last bar", "[E5:h] [G5:h] | [A5:h] [F5:h] | A4:h C5:h | B4:h C5:h", "C3:h E3+G3:h | F2:h C3+F3:h | F2:h A2+C3:h | G2:h C3:h"],
  ])("takes %s", (_, tune, left) => {
    expect(errors(mark(free, tune, left))).toEqual([]);
  });

  it("wants the last chord in root position, and only advises it for the dominant", () => {
    const closing = (end) => mark(free, TUNE, `C3:h E3+G3:h | D3:h F3+A3:h | ${end}`);
    const open = closing("G2:h D3+F3:h | E3+G3:w");
    expect(errors(open)).toEqual(["no-cadence"]);
    expect(open.message).toContain("Put C in the bass.");
    const weak = closing("B2:h D3+F3:h | C3+G3:w");
    expect(weak.correct).toBe(true);
    expect(weak.message).toContain("firmer with the G7 chord in root position");
  });

  it("does not let a cluster explain itself", () => {
    expect(errors(mark(free, TUNE, "C3:h E3+G3:h | C3+D3+E3+F3+G3:w | G2:h D3+F3:h | C3+G3:w"))).toContain("clash");
  });

  it("remarks on a chord too wide for a hand", () => {
    const wide = mark(free, TUNE, "C3:h E3+G3:h | D3:h F3+A3:h | G2+D4:h D3+F3:h | C3+G3:w");
    expect(wide.correct).toBe(true);
    expect(wide.message).toContain("wider than a 10th");
  });
});

const GENERATORS = { ...scoreWriting, longQuestion: composing.longQuestion };
const drawn = (make, count = 12) => Array.from({ length: count }, (_, i) => make(rng.create(`score-writing-${i}`)));

describe.each(Object.keys(GENERATORS))("%s", (name) => {
  it("gives a task that can be done, and shows an answer that its own marking accepts", () => {
    drawn(GENERATORS[name]).forEach((q) => {
      const { check, score } = q.buildTask;
      if (!score) { expect(check.bars).toBe(12); return; }
      const result = scoreCheck.check(check, modelAnswer(q));
      expect({ message: result.correct ? "" : result.message, prompt: q.prompt }).toEqual({ message: "", prompt: q.prompt });
      // Something is left to write in each line, and the start is not an answer already.
      score.lines.forEach((l) => expect(l.editableCols.length).toBeGreaterThan(0));
      expect(scoreCheck.check(check, startOf(q.buildTask)).correct).toBe(false);
    });
  });

  it("plays what is given, and what has been written with it", () => {
    const events = vi.spyOn(audio, "events").mockImplementation(() => {});
    const [q] = drawn(GENERATORS[name], 1);
    q.audio();
    expect(events.mock.calls[0][0].length).toBeGreaterThan(0);
    events.mockRestore();
  });
});

it("gives a plain passage to decorate, one note to a chord and no ties", () => {
  drawn(scoreWriting.decorationQuestion).forEach(({ buildTask: { check, score } }) => {
    expect(score.lines[0].rhythm.some(({ tie }) => tie)).toBe(false);
    expect(score.lines[0].columns).toHaveLength(check.chords.length);
  });
});

describe("the outline of a keyboard piece", () => {
  const all = drawn(scoreWriting.keyboardQuestion, 60);
  it("prints two hands and leaves the chords to be worked out", () => {
    all.forEach(({ prompt, a11yText, buildTask: { score } }) => {
      expect(score.given).toEqual({});
      expect(score.lines.map(({ name }) => name)).toEqual(["right hand", "left hand"]);
      expect(`${prompt} ${a11yText}`).not.toMatch(/\b(V7|ii|vi|IV)\b|♭II/);
    });
  });

  it("may close on the major chord in a minor key", () => {
    const minor = all.filter((q) => q.buildTask.check.home.mode === "minor");
    expect(minor.length).toBeGreaterThan(5);
    minor.forEach((q) => {
      const { check, score } = q.buildTask;
      const [root, third] = M.chordTriad(check.chords[0].notes[0], "major");
      const answer = modelAnswer(q);
      const minorThird = check.chords[0].notes[1];
      const lines = answer.lines.map((line) => {
        const last = line.barlines[line.barlines.length - 1];
        return { ...line, events: line.events.map((e, i) => (i > last ? { ...e, notes: e.notes.map((n) => (M.sameName(n, minorThird) ? { ...n, accidental: third.accidental } : n)) } : e)) };
      });
      expect(score.lines).toHaveLength(2);
      expect(M.sameName(root, check.chords[0].notes[0])).toBe(true);
      expect(scoreCheck.check(check, { ...answer, lines }).correct).toBe(true);
    });
  });

  it("comes in several styles, most of them with chords in a hand", () => {
    expect(new Set(all.map(({ prompt }) => /in the style of (.*?)\. Bars/.exec(prompt)[1])).size).toBe(4);
    const together = all.filter(({ buildTask: { score } }) => score.lines.some((l) => l.columns.some((notes) => notes.length > 1)));
    expect(together.length).toBeGreaterThan(all.length / 3);
  });

  it("keeps the right hand above the left", () => {
    all.forEach((q) => {
      const { chords } = q.buildTask.check;
      const [right, left] = modelAnswer(q).lines.map(({ events }) => chords.map(({ from, to }) => {
        const spans = RM.spans({ events });
        return events.filter((_, i) => spans[i][0] < to && spans[i][1] > from).flatMap(({ notes }) => notes.map(M.spelledToMidi));
      }));
      // Within one chord either hand may move, so the check is on where each settles.
      right.forEach((notes, i) => expect(Math.max(...notes)).toBeGreaterThan(Math.max(...left[i])));
    });
  });

  it("can be played, with no chord wider than a 10th, and asks for no more than five notes in a hand", () => {
    all.forEach((q) => modelAnswer(q).lines.forEach(({ events }) => events.forEach(({ notes }) => {
      const heard = notes.map(M.spelledToMidi);
      expect(Math.max(...heard) - Math.min(...heard)).toBeLessThanOrEqual(16);
      expect(notes.length).toBeLessThanOrEqual(5);
    })));
  });
});

// Checks on the music that is given or shown, which the marking of an answer would let by.
describe("the harmony of the questions", () => {
  const all = Object.entries(scoreWriting).flatMap(([name, make]) => drawn(make, 40).map((q) => ({ name, q })));
  const soundingAt = (events, chords) => {
    const spans = RM.spans({ events });
    return chords.map(({ from, to }) => events.filter((e, i) => !e.rest && spans[i][0] < to && spans[i][1] > from).flatMap(({ notes }) => notes));
  };
  const eventsOf = ({ notes }) => notes.map(eventOf);

  it("never sets a note against a chord that has the same letter with another sign", () => {
    all.forEach(({ q: { buildTask: { check, score } } }) => {
      score.lines.forEach((l) => {
        const events = l.columns.map((notes, i) => ({ notes, ...l.rhythm[i], rest: l.editableCols.includes(i) }));
        soundingAt(events, check.chords).forEach((notes, i) => notes.forEach((n) => check.chords[i].notes
          .forEach((c) => expect(n.letter === c.letter && n.accidental !== c.accidental).toBe(false))));
      });
    });
  });

  it("lets the 3rd and any 7th of each chord be heard in the piano part of a solo", () => {
    all.filter(({ name }) => name === "soloQuestion").forEach(({ q: { buildTask: { check, score } } }) => {
      const parts = score.given.below.map((stave) => soundingAt(eventsOf(stave), check.chords));
      check.chords.forEach(({ notes }, i) => [notes[1], notes[3]].filter(Boolean)
        .forEach((n) => expect(parts.flatMap((p) => p[i]).some((m) => M.sameName(m, n))).toBe(true)));
    });
  });

  it("names a new key where the numerals change to it", () => {
    const withMoves = all.filter(({ name, q }) => name === "decorationQuestion" && q.prompt.includes("They move to"));
    expect(withMoves.length).toBeGreaterThan(5);
    withMoves.forEach(({ q }) => {
      const texts = q.buildTask.score.given.below[0].notes.map(([n]) => n.text);
      expect(texts.filter((t) => t.includes(": ")).length).toBe(3);
    });
  });
});

describe("figuring a bass", () => {
  it("builds a minor key's tonic 7th on the key signature", () => {
    const seen = drawn(harmonise.figuringQuestion, 40).filter((q) => q.meta.mode === "minor").map(({ buildTask, meta }) => [meta.key, buildTask.check.menu.find(({ degree }) => degree === 1).seventh]);
    expect(seen.length).toBeGreaterThan(5);
    seen.forEach(([key, note]) => expect((M.spelledToMidi(note) - M.noteToMidi(`${key}4`) + 24) % 12).toBe(10));
  });

  it("offers only chords with the given bass note, and accepts its own answer", () => {
    drawn(harmonise.figuringQuestion, 20).forEach((q) => {
      const { spec: s, picks } = q.buildTask.harmony;
      const { figures } = s;
      expect(picks.every((p) => p === null)).toBe(true);
      figures.forEach((list, i) => {
        list.forEach(({ pick }) => expect(M.sameName(harmonyCheck.notesOf(s.menu, pick)[0], s.bass[i])).toBe(true));
        const texts = list.map(({ figures: f }) => f.join(" "));
        expect(new Set(texts).size).toBe(texts.length);
      });
      expect(harmonyCheck.check(s, modelAnswer(q))).toMatchObject({ correct: true, message: "" });
    });
  });

  const asked = drawn(harmonise.figuringQuestion, 150).map((q) => ({ q, spec: q.buildTask.check, picks: modelAnswer(q).picks }));
  const swapped = (picks, at, other) => picks.map((p, i) => (i === at ? other : p));

  it("has a suspension in every melody, which a bass note's plain figures do not answer", () => {
    asked.forEach(({ spec, picks }) => {
      const held = picks.flatMap((p, i) => (p.suspension ? [i] : []));
      expect(held.length).toBeGreaterThan(0);
      held.forEach((i) => {
        const plain = harmonyCheck.check(spec, { picks: swapped(picks, i, { ...picks[i], suspension: undefined }) });
        expect(plain).toMatchObject({ correct: false, message: expect.stringContaining("That is a suspension") });
      });
    });
    expect(new Set(asked.flatMap(({ picks }) => picks.flatMap((p) => p.suspension || []))).size).toBe(3);
  });

  it("needs the Neapolitan 6th or a diminished 7th in some, in major and minor keys", () => {
    const isDiminished = (spec, p) => harmonyCheck.labelOf({ ...p, inversion: 0 }, spec.menu) === "vii°7";
    const withChord = (isIt) => asked.flatMap(({ q, spec, picks }) => picks.flatMap((p, i) => (isIt(spec, p) ? [{ mode: q.meta.mode, spec, picks, i }] : [])));
    const neapolitan = withChord((_, p) => p.name === "♭II");
    for (const found of [neapolitan, withChord(isDiminished)]) expect(new Set(found.map(({ mode }) => mode)).size).toBe(2);
    neapolitan.forEach(({ spec, picks, i }) => spec.figures[i].filter(({ pick }) => pick.name !== "♭II")
      .forEach(({ pick }) => expect(harmonyCheck.check(spec, { picks: swapped(picks, i, pick) }).correct).toBe(false)));
    const share = asked.filter(({ spec, picks }) => picks.some((p) => p.name === "♭II" || isDiminished(spec, p))).length / asked.length;
    expect(share).toBeGreaterThan(0.2);
    expect(share).toBeLessThan(0.6);
  });

  it("plays a suspension in another part as the held note and then its resolution", () => {
    const heard = vi.spyOn(audio, "events").mockImplementation(() => {});
    const names = (e) => [e.notes].flat().map((n) => M.spelledName(n));
    asked.slice(0, 40).forEach(({ q, spec, picks }) => {
      q.buildTask.playAttempt({ picks });
      const all = heard.mock.lastCall[0].flatMap(names);
      picks.forEach((p) => harmonyCheck.notesOf(spec.menu, p).forEach((n) => expect(all).toContain(M.spelledName(n))));
    });
    // The first inner suspension that the marking accepts, in place of the plain chord.
    const inner = asked.flatMap(({ q, spec, picks }) => picks.flatMap((p, i) => spec.figures[i]
      .filter((option) => option.held && !M.sameName(spec.slots[i].notes[0], option.held) && harmonyCheck.check(spec, { picks: swapped(picks, i, option.pick) }).correct)
      .map((option) => ({ q, spec, picks: swapped(picks, i, option.pick), option, i }))))[0];
    inner.q.buildTask.playAttempt({ picks: inner.picks });
    const chords = heard.mock.lastCall[0].map(names);
    const [held, to] = [inner.option.held, inner.option.to].map((n) => M.spelledName(n));
    expect(chords.some((c) => c.length > 1 && c.includes(held) && !c.includes(to))).toBe(true);
    heard.mockRestore();
  });
});
