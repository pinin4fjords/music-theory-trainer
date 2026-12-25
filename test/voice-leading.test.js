// What the four-part engine finds, and what it lets pass.
import { describe, expect, it } from "vitest";
import VL from "../src/voice-leading.js";
import partCheck from "../src/part-check.js";
import fourParts from "../src/content/four-parts.js";
import partWriting from "../src/content/generators/part-writing.js";

const { music: M, curriculum, rng, notation: N, content } = globalThis.MTT;
const { chordOf, setChords } = fourParts;
const chord = (text) => text.split(" ").map((x) => (x === "-" ? null : M.parseSpelled(x.slice(0, -1), Number(x.at(-1)))));
const found = (texts, harmony = [], profile = undefined) =>
  VL.diagnose(texts.map((t, i) => ({ notes: chord(t), chord: harmony[i] })), { profile });
const rules = (...args) => found(...args).map((d) => d.rule);
const errors = (...args) => VL.errorsIn(found(...args)).map((d) => d.rule);
const inC = (...degrees) => degrees.map((d) => chordOf("C", "major", ...[].concat(d)));
const inA = (...degrees) => degrees.map((d) => chordOf("A", "minor", ...[].concat(d)));

describe("moves between chords", () => {
  it("finds parallel 5ths and octaves between any two parts, and says which", () => {
    expect(found(["F2 C3 C4 A4", "G2 D3 B3 G4"])).toEqual([
      { rule: "parallel-fifths", level: "error", profile: "chorale", parts: [0, 1], at: [0, 1], misconception: "parallels" },
    ]);
    for (const pair of [[0, 1], [0, 2], [0, 3], [1, 2], [1, 3], [2, 3]]) {
      // Only the pair moves, from Cs to Ds.
      const parts = (letter) => ["E", "F", "A", "B"].map((other, i) => `${pair.includes(i) ? letter : other}${3 + i}`).join(" ");
      expect(found([parts("C"), parts("D")]).filter((d) => d.rule.startsWith("parallel")).map((d) => [d.rule, d.parts])).toEqual([["parallel-octaves", pair]]);
    }
  });

  it("counts a 5th that moves to a 12th, but not a 5th that stays or a diminished one", () => {
    expect(errors(["G2 D3 B3 G4", "C2 G3 C4 E4"])).toContain("parallel-fifths");
    expect(errors(["C3 G3 E4 C5", "C3 G3 E4 C5"])).toEqual([]);
    expect(errors(["B2 F3 D4 B4", "C3 G3 E4 G4"])).not.toContain("parallel-fifths");
  });

  it("wants the leading note to rise, unless it is in an inner part and falls to the dominant", () => {
    const home = inC(5, 1);
    expect(rules(["G2 D3 G3 B4", "C3 E3 G3 G4"], home)).toContain("unresolved-leading-note");
    expect(errors(["G2 D3 B3 G4", "C3 E3 C4 G4"], home)).toEqual([]);
    const inner = found(["G2 D4 B4 G5", "C3 E4 G4 G5"], home);
    expect(inner.map((d) => [d.rule, d.level])).toContainEqual(["leading-note-falls", "advice"]);
  });

  it("asks nothing of a leading note when the next chord has no tonic, or keeps the note", () => {
    expect(errors(["G2 D3 B3 G4", "G2 D3 B3 G4"], inC(5, 5))).toEqual([]);
    expect(rules(["G2 D3 B3 G4", "D3 D3 A3 F4"], inC(5, 2))).not.toContain("unresolved-leading-note");
  });

  it("wants a 7th and a cadential 6/4 to fall by step", () => {
    const seventh = [chordOf("C", "major", 5, 0, true), chordOf("C", "major", 1)];
    expect(errors(["G2 D3 B3 F4", "C3 C3 C4 E4"], seventh)).toEqual([]);
    expect(errors(["G2 D3 B3 F4", "C3 E3 C4 G4"], seventh)).toEqual(["unresolved-seventh"]);
    const cadential = inC([1, 2], 5);
    expect(errors(["G2 G3 C4 E4", "G2 G3 B3 D4"], cadential)).toEqual([]);
    expect(errors(["G2 G3 C4 E4", "G2 G3 D4 B4"], cadential)).toContain("unresolved-six-four");
  });

  it("finds an augmented 2nd in a minor key, and lets a chromatic semitone pass", () => {
    expect(errors(["D3 A3 D4 F4", "E3 B3 E4 G#4"], inA(4, 5))).toContain("augmented-leap");
    expect(errors(["C3 G3 C4 E4", "C3 G3 C4 Eb4"])).toEqual([]);
  });

  it("only advises against overlapping, exposed 5ths and octaves, and wide leaps", () => {
    const levels = (...args) => Object.fromEntries(found(...args).map((d) => [d.rule, d.level]));
    expect(levels(["C3 E3 G3 C4", "F3 A3 C4 F4"])).toMatchObject({ overlap: "advice" });
    expect(levels(["C3 G3 E4 C5", "D3 F3 D4 A4"]).exposed).toBeUndefined();
    expect(levels(["C3 G3 C4 E4", "D3 F3 D4 A4"])).toMatchObject({ exposed: "advice" });
    expect(levels(["C3 G3 C4 E4", "C3 G3 C4 C5"])).toMatchObject({ "wide-leap": "advice" });
  });
});

describe("one chord", () => {
  it("finds parts that cross, stand too far apart or leave their range", () => {
    expect(found(["C3 E4 C4 G4"])[0]).toMatchObject({ rule: "crossing", parts: [1, 2], at: [0] });
    expect(found(["C3 G3 C4 E5"])[0]).toMatchObject({ rule: "spacing", parts: [2, 3] });
    expect(rules(["E2 G4 C5 E5"])).toEqual([]);
    expect(rules(["C3 G3 E4 A5"])).toContain("out-of-range");
  });

  it("finds a doubled leading note or 7th, whichever chord has it", () => {
    expect(found(["G2 B3 G4 B4"], inC(5))).toMatchObject([{ rule: "no-fifth" }, { rule: "doubled-leading-note", parts: [1, 3] }]);
    expect(rules(["D3 B3 F4 B4"], inC([7, 1]))).toContain("doubled-leading-note");
    expect(errors(["G2 F3 B3 F4"], [chordOf("C", "major", 5, 0, true)])).toEqual(["doubled-seventh"]);
  });

  it("lets the 5th be left out, and nothing else", () => {
    expect(errors(["C3 E3 C4 C5"], inC(1))).toEqual([]);
    expect(errors(["C3 G3 C4 C5"], inC(1))).toEqual(["missing-note"]);
    expect(found(["C3 G3 C4 C5"], inC(1))[0].expected).toMatchObject({ letter: "E" });
  });

  it("passes over a part with nothing written", () => {
    expect(rules(["C3 - - E4"], inC(1))).toEqual([]);
  });
});

describe("spelling", () => {
  const neapolitan = { root: M.parseSpelled("Db", 4), notes: ["F", "Ab", "Db"].map((n) => M.parseSpelled(n, 4)), tends: [] };
  const german = { root: M.parseSpelled("F#", 4), notes: ["Ab", "C", "Eb", "F#"].map((n) => M.parseSpelled(n, 4)), tends: [] };
  const flatSix = { root: M.parseSpelled("Ab", 4), notes: ["Ab", "C", "Eb"].map((n) => M.parseSpelled(n, 4)), tends: [] };

  it("tells the wrong name from the wrong note, in chromatic chords too", () => {
    expect(rules(["F2 F3 Ab3 Db4"], [neapolitan])).toEqual([]);
    expect(found(["F2 F3 Ab3 C#4"], [neapolitan])[0]).toMatchObject({ rule: "misspelt", parts: [3], expected: { letter: "D", accidental: -1 } });
    expect(rules(["Ab2 Eb3 C4 F#4"], [german]).filter((r) => VL.INVARIANT.includes(r))).toEqual([]);
    expect(found(["Ab2 Eb3 C4 Gb4"], [german])[0]).toMatchObject({ rule: "misspelt", expected: { letter: "F", accidental: 1 } });
    expect(rules(["Ab2 Eb3 C4 G4"], [flatSix])).toContain("wrong-note");
  });

  it("is judged alike under every profile, and belongs to none", () => {
    for (const profile of Object.keys(VL.PROFILES)) {
      expect(found(["F2 F3 Ab3 C#4"], [neapolitan], profile)[0]).toMatchObject({ rule: "misspelt", level: "error", profile: null });
    }
  });
});

describe("rule profiles", () => {
  it("each apply their own rules and sign their advice", () => {
    const wide = ["C3 G3 C4 E5"];
    expect(rules(wide, [], "chorale")).toContain("spacing");
    expect(rules(wide, [], "tonal")).toEqual([]);
    expect(rules(wide, [], "keyboard")).toEqual([]);
    expect(found(["C3 E3 C4 C5"], inC(1), "keyboard")).toMatchObject([{ rule: "no-fifth", level: "advice", profile: "keyboard" }]);
    expect(rules(["C3 E3 C4 C5"], inC(1), "tonal")).toEqual([]);
  });

  it("list only rules that have words and a misconception", () => {
    const used = new Set([...VL.INVARIANT, ...Object.values(VL.PROFILES).flatMap(Object.keys)]);
    expect([...used].sort()).toEqual(Object.keys(VL.MISCONCEPTION).sort());
    for (const rule of used) {
      const between = /parallel|unresolved|falls|leap|exposed|overlap/.test(rule);
      expect(partCheck.explain({ rule, parts: [1, 2], at: between ? [0, 1] : [0], note: M.parseSpelled("C", 4) })).toMatch(/chord 1/i);
    }
  });
});

const scope = curriculum.WRITTEN_SCOPE[6];
const homes = [...scope.majorKeys.map((key) => ({ key, mode: "major" })), ...scope.minorKeys.map((key) => ({ key, mode: "minor" }))];

describe("the settings the app makes", () => {
  it("break no rule, in any key the grade has", () => {
    for (const home of homes) {
      partWriting.passagesIn(home.mode).forEach((degrees, i) => {
        const chords = partWriting.chordsFor(home, degrees);
        const set = setChords(rng.create(`set-${home.key}-${i}`), chords);
        const wrong = VL.errorsIn(VL.diagnose(set.map((notes, k) => ({ notes, chord: chords[k] }))));
        expect(wrong.map((d) => d.rule), `${home.key} ${home.mode} ${chords.map((c) => c.roman)}`).toEqual([]);
      });
    }
  });
});

describe("four-part questions", () => {
  const topic = content.grades.flatMap((g) => g.topics).find((t) => t.id === "g6-part-writing");
  const ask = (id, n) => {
    const r = rng.create(`ask-${id}`);
    return Array.from({ length: n }, () => topic.questions.forObjective(`harmony.four-part.${id}`, r));
  };
  const modelOf = (q) => {
    const { staves: [upper, lower] } = N.staffSpecs(q.explanation).at(-1);
    return lower.voices[1].map((bass, i) => [bass, lower.voices[0][i], upper.voices[1][i], upper.voices[0][i]]
      .map(({ letter, accidental, octave }) => M.spelled(letter, accidental, octave)));
  };

  it.each(["chord", "join", "passage"])("%s starts unsolved, and its own model and other good settings are right", (id) => {
    for (const q of ask(id, 80)) {
      const { check, parts } = q.buildTask;
      expect(partCheck.check(check, { chords: parts.chords })).toMatchObject({ correct: false });
      const model = modelOf(q);
      expect(partCheck.check(check, { chords: model }).correct, q.a11yText).toBe(true);
      parts.chords.forEach((notes, i) => notes.forEach((n, p) => { if (n) expect(M.sameSpelling(n, model[i][p])).toBe(true); }));
    }
  });

  it("set only triads, as the grade writes no 7ths", () => {
    for (const q of [...ask("chord", 100), ...ask("passage", 100)]) for (const c of q.buildTask.check.chords) expect(c.notes).toHaveLength(3);
  });

  it("figure the bass so that the figures and key signature give each chord", () => {
    for (const q of ask("passage", 100)) {
      const { extra: { figures } } = q.buildTask.parts;
      q.buildTask.check.chords.forEach((c, i, all) => {
        const afterSixFour = i > 0 && all[i - 1].degree === 1 && all[i - 1].inversion === 2;
        expect(figures[i].length, c.roman).toBeGreaterThanOrEqual(afterSixFour ? 2 : c.inversion);
      });
    }
  });

  it("show one fault each, and none of the others offered", () => {
    for (const q of ask("faults", 300)) {
      const { staves: [upper, lower] } = N.staffSpecs(q.prompt)[0];
      const degrees = upper.voices[0].map((n) => n.text);
      const chords = lower.voices[1].map((bass, i) => ({ notes: [bass, lower.voices[0][i], upper.voices[1][i], upper.voices[0][i]],
        chord: [1, 2, 4, 5, 6].flatMap((d) => [0, 1].map((inv) => chordOf(q.meta.key, q.meta.mode, d, inv))).find((c) => c.roman === degrees[i]) }));
      const wrong = VL.errorsIn(VL.diagnose(chords));
      expect(wrong, q.answer).toHaveLength(1);
      expect(q.choices).toHaveLength(4);
      expect(partCheck.explain(wrong[0])).toBe(N.plainText(q.explanation, true).split(". Here the same")[0]);
    }
  });

  it("can set every fault it may offer, so that each is as likely as the next", () => {
    for (const { degrees, rules: cases } of partWriting.faultCases()) {
      for (const [mode, rule] of cases) {
        const r = rng.create(`${degrees}-${mode}-${rule}`);
        const made = Array.from({ length: 40 }).some(() => partWriting.withFault(r, partWriting.chordsFor({ key: r.pick(scope[`${mode}Keys`]), mode }, degrees), rule));
        expect(made, `${degrees} ${mode} ${rule}`).toBe(true);
      }
    }
  });
});

describe("marking", () => {
  const chords = inC(4, 5);
  const mark = (first, second, given = 1) => partCheck.check({ chords, given }, { chords: [chord(first), chord(second)] });

  it("goes from empty parts to notes to moves, a stage at a time", () => {
    expect(mark("F2 C3 C4 A4", "G2 - B3 G4")).toMatchObject({ correct: false, message: "1 note is still to write.", marks: { parts: { "1-1": "nothing written yet" } } });
    const notes = mark("F2 C3 C4 A4", "G2 D3 C4 G4");
    expect(notes.message).toContain("the alto's C is not in the chord");
    expect(notes.message).not.toContain("parallel");
    const moves = mark("F2 C3 C4 A4", "G2 D3 B3 G4");
    expect(moves.message).toBe("From chord 1 to chord 2, the bass and tenor make parallel 5ths.");
    expect(moves.marks.links).toEqual([[0, 0], [0, 1]]);
  });

  it("does not mark the learner on notes the question wrote", () => {
    // Soprano and alto of the first chord are too far apart, but they were given.
    expect(mark("F2 A3 C4 F5", "G2 G3 D4 D5").message).not.toContain("chord 1, ");
  });

  it("gives a right answer, with advice where its style could be better", () => {
    expect(mark("F2 C4 A4 F5", "G2 B3 G4 D5")).toMatchObject({ correct: true, message: "" });
    expect(partCheck.check({ chords: inC(1), given: 0 }, { chords: [chord("C3 E3 C4 C5")] })).toMatchObject({ correct: true, message: expect.stringContaining("no 5th") });
  });
});
