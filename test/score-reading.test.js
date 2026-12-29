// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
// What Grades 6 to 8 ask of a score, each read from the stave by rules of this file's own:
// the answer has to be there to find, and no other choice may be true as well.
import { describe, expect, it } from "vitest";
import scoreDevices from "../src/content/generators/score-devices.js";
import directionsData from "../src/content/data/directions.js";
import foreignNames from "../src/content/data/foreign-names.js";
import RM from "../src/rhythm-model.js";

const { rng, content, notation: N, music: M } = globalThis.MTT;
const topics = content.grades.flatMap((g) => g.topics);
const DRAWS = 150;
const { DIRECTIONS } = directionsData;
const { INSTRUMENT_NAMES, NOTE_NAMES, LANGUAGES } = foreignNames;

const drawn = (id, n = DRAWS) => {
  const topic = topics.find((t) => t.objectives?.some((o) => o.id === id));
  const r = rng.create(`score-reading ${id}`);
  return Array.from({ length: n }, () => topic.questions.forObjective(id, r));
};
const textOf = N.plainText;
const midi = M.spelledToMidi;
const ticks = (n) => RM.valueTicks(n.duration, n.dots || 0);
const promptStave = (q) => N.staffSpecs(q.prompt)[0];

describe("writing out an ornament", () => {
  const questions = drawn("terminology.ornaments.realise");
  // Steps from the main note, and whether the first note is short.
  const SHAPES = {
    trill: [0, 1, 0, 1, 0, 1, 0], turn: [1, 0, -1, 0], invertedTurn: [-1, 0, 1, 0],
    upperMordent: [0, 1, 0], lowerMordent: [0, -1, 0],
  };
  const read = (q) => {
    const spec = promptStave(q);
    const at = spec.notes.findIndex((n) => n.ornament || n.grace);
    return { spec, at, main: spec.notes[at] };
  };
  // What replaces the main note in a written-out bar.
  const written = (html, at) => {
    const { notes } = N.staffSpecs(html)[0];
    return notes.slice(at, notes.length - (2 - at));
  };

  it("fills the bar in every choice", () => {
    for (const q of questions) for (const c of q.choices) {
      expect(N.staffSpecs(c)[0].notes.reduce((sum, n) => sum + ticks(n), 0)).toBe(RM.metre("3/4").bar);
    }
  });

  it("has one choice that plays the sign as printed, and it is the answer", () => {
    for (const q of questions) {
      const { spec, at, main } = read(q);
      const plays = (html) => {
        const notes = written(html, at);
        const steps = notes.map((n) => M.diatonic(n) - M.diatonic(main));
        if (main.grace?.notes) {
          return steps.length === main.grace.notes.length + 1 && steps.at(-1) === 0 && main.grace.notes.every(([g], i) => M.sameSpelling(g, notes[i]))
            && notes.slice(0, -1).every((n) => ticks(n) < ticks(notes.at(-1)) / 4);
        }
        if (main.grace) {
          return M.sameSpelling(main.grace.note, notes[0]) && steps[1] === 0 && notes.length === 2
            && (main.grace.slash ? ticks(notes[0]) < ticks(notes[1]) / 2 : ticks(notes[0]) === ticks(notes[1]));
        }
        const signs = main.ornamentSigns || {};
        return steps.join() === SHAPES[main.ornament].join()
          && notes.every((n, i) => {
            const sign = steps[i] > 0 ? signs.above : steps[i] < 0 ? signs.below : undefined;
            return n.accidental === (sign ?? M.noteInKey(M.diatonic(n), spec.keySignature).accidental);
          });
      };
      expect(q.choices.filter(plays), textOf(q.prompt)).toEqual([q.answer]);
    }
  });
  it("offers no note beside itself under another name", () => {
    for (const q of questions) for (const c of q.choices) {
      const { notes } = N.staffSpecs(c)[0];
      notes.slice(1).forEach((n, i) => expect(midi(n) === midi(notes[i]) && n.letter !== notes[i].letter, textOf(q.prompt)).toBe(false));
    }
  });

  it("asks every ornament, with and without a printed accidental", () => {
    expect(new Set(questions.map((q) => q.meta.about[0])).size).toBe(8);
    const withSign = questions.filter((q) => read(q).main.ornamentSigns).length;
    expect(withSign).toBeGreaterThan(DRAWS / 10);
    expect(withSign).toBeLessThan(DRAWS / 2);
  });
});

// The bars of a stave, as { steps, values } with steps counted from the first note.
const barsOf = (stave) => [0, ...stave.barlines.map((i) => i + 1)].map((from, i) => stave.notes.slice(from, stave.barlines[i] === undefined ? undefined : stave.barlines[i] + 1))
  .map((notes) => ({ notes, steps: notes.map((n) => (n.rest ? null : M.diatonic(n) - M.diatonic(notes[0]))), values: notes.map(ticks) }));
const isFigure = ({ notes }) => notes.length > 2 && !notes[0].rest;
const pitches = (notes) => notes.map(midi).join();

describe("what happens to a tune", () => {
  const FINDS = {
    sequence: ([a, b]) => isFigure(a) && a.steps.join() === b.steps.join() && a.values.join() === b.values.join() && M.diatonic(a.notes[0]) !== M.diatonic(b.notes[0]),
    imitation: ([a], lower) => lower.some((b) => isFigure(b) && b.steps.join() === a.steps.join() && b.values.join() === a.values.join()),
    augmentation: ([a, b, c]) => pitches(a.notes) === pitches([...b.notes, ...c.notes]) && [...b.values, ...c.values].every((v, i) => v === 2 * a.values[i]),
    diminution: ([a, b, c]) => pitches(c.notes) === pitches([...a.notes, ...b.notes]) && [...a.values, ...b.values].every((v, i) => v === 2 * c.values[i]),
    syncopation: ([a, b]) => [a, b].some(({ values }) => {
      let at = 0;
      return values.some((v) => { const off = at % RM.valueTicks("q") !== 0 && v > RM.valueTicks("8"); at += v; return off; });
    }),
    inversion: ([a, b]) => isFigure(a) && b.steps.join() === a.steps.map((s) => -s || 0).join() && a.values.join() === b.values.join(),
  };
  it.each(["harmony.tune-devices.g6", "harmony.tune-devices.g7"])("shows the answer and no other device: %s", (id) => {
    for (const q of drawn(id)) {
      const [upper, lower] = promptStave(q).staves.map(barsOf);
      expect(Object.keys(FINDS).filter((name) => FINDS[name](upper, lower)), textOf(q.prompt)).toEqual([q.answer]);
      for (const bar of [...upper, ...lower]) expect(bar.values.reduce((a, b) => a + b, 0)).toBe(RM.metre("4/4").bar);
    }
  });
});

describe("the lower part under a tune", () => {
  const questions = drawn("harmony.tune-devices.g6", 1500);
  // The share each answer has among the questions whose lower part fits.
  const mostLikely = (fits) => {
    const counts = {};
    const list = questions.filter((q) => fits(promptStave(q).staves[1].notes));
    list.forEach((q) => { counts[q.answer] = (counts[q.answer] || 0) + 1; });
    return Math.max(...Object.values(counts)) / list.length;
  };
  it("does not tell the device by resting, or by moving", () => {
    expect(mostLikely((notes) => notes[0].rest)).toBeLessThan(0.4);
    expect(mostLikely((notes) => new Set(notes.filter((n) => !n.rest).map(midi)).size > 1)).toBeLessThan(0.4);
  });

  it("moves in no consecutive 5ths or octaves with the tune", () => {
    const soundingAt = (notes, time) => {
      let end = 0;
      return notes.find((n) => { end += ticks(n); return time < end; });
    };
    for (const q of questions) {
      const parts = promptStave(q).staves.map((stave) => stave.notes).reverse();
      const step = RM.valueTicks("8");
      const pairs = Array.from({ length: 24 }, (_, i) => parts.map((notes) => soundingAt(notes, i * step)));
      pairs.slice(1).forEach((to, i) => {
        if (![...pairs[i], ...to].some((n) => n.rest)) expect(M.consecutives(pairs[i], to), textOf(q.prompt)).toEqual([]);
      });
    }
  });
});

describe("what happens in four parts", () => {
  const chordsOf = ({ staves: [upper, lower] }) => lower.notes.map((notes, i) => [...notes, ...upper.notes[i]]);
  const contradicted = (a, b) => a.some((n, i) => b.some((m, j) => i !== j && n.letter === m.letter && n.accidental !== m.accidental && a[j].letter !== n.letter && b[i].letter !== n.letter));
  const FINDS = {
    "tonic pedal": (chords, key) => chords.every(([bass]) => M.spelledName(bass) === M.spelledName(M.parseSpelled(key.key))),
    "dominant pedal": (chords, key) => chords.every(([bass]) => M.spelledName(bass) === M.spelledName(M.keyScale(key.key, key.mode)[4])),
    "harmonic sequence": (chords) => {
      const by = (i, part) => M.diatonic(chords[i + 2][part]) - M.diatonic(chords[i][part]);
      return by(0, 0) !== 0 && [0, 1, 2, 3].every((i) => [0, 1, 2, 3].every((part) => by(i, part) === by(0, 0)));
    },
    "false relation": (chords) => chords.slice(1).some((to, i) => contradicted(chords[i], to)),
    "Tierce de Picardie": (chords, key) => key.mode === "minor" && chords[5].some((n) => midi(n) % 12 === (M.pitchClass(key.key) + 4) % 12),
  };
  const keyIn = (q) => {
    const [, key, mode] = /in (\S+) (major|minor)\./.exec(textOf(q.prompt));
    return { key, mode };
  };
  it.each(["harmony.passage-features.g6", "harmony.passage-features.g7"])("shows the answer and nothing else offered: %s", (id) => {
    for (const q of drawn(id)) {
      const chords = chordsOf(promptStave(q));
      expect(Object.keys(FINDS).filter((name) => FINDS[name](chords, keyIn(q))), textOf(q.prompt)).toEqual([q.answer]);
    }
  });

  it("has no consecutive 5ths or octaves, and no part above the next", () => {
    for (const id of ["harmony.passage-features.g6", "harmony.passage-features.g7"]) for (const q of drawn(id)) {
      const chords = chordsOf(promptStave(q));
      chords.slice(1).forEach((to, i) => expect(M.consecutives(chords[i], to), textOf(q.prompt)).toEqual([]));
      for (const notes of chords) notes.slice(1).forEach((n, i) => expect(midi(n), textOf(q.prompt)).toBeGreaterThanOrEqual(midi(notes[i])));
    }
  });

  it("keeps a pedal on one note, and ends a dominant pedal on V", () => {
    for (const q of drawn("harmony.passage-features.g6").filter((x) => x.answer.endsWith("pedal"))) {
      const chords = chordsOf(promptStave(q));
      expect(new Set(chords.map(([bass]) => midi(bass))).size, textOf(q.prompt)).toBe(1);
      if (q.answer === "dominant pedal") expect(chords[5].map((n) => n.letter)).toContain(M.keyScale(keyIn(q).key, keyIn(q).mode)[6].letter);
    }
  });

  it("moves sequences up as well as down, with no 7ths in the bass and no diminished chords", () => {
    const passages = drawn("harmony.passage-features.g6", 400).filter((q) => q.answer === "harmonic sequence").map((q) => chordsOf(promptStave(q)));
    expect(new Set(passages.map((chords) => Math.sign(midi(chords[2][0]) - midi(chords[0][0])))).size).toBe(2);
    for (const chords of passages) {
      chords.slice(1).forEach(([bass], i) => expect(Math.abs(M.diatonic(bass) - M.diatonic(chords[i][0]))).not.toBe(6));
      for (const notes of chords) expect(notes.some((a) => notes.some((b) => (midi(a) - midi(b) + 120) % 12 === 6))).toBe(false);
    }
  });

  it("offers a Tierce de Picardie only in a minor key, where it is no likelier than the rest", () => {
    const offered = drawn("harmony.passage-features.g7", 1000).filter((q) => q.choices.includes("Tierce de Picardie"));
    expect(offered.every((q) => keyIn(q).mode === "minor")).toBe(true);
    expect(offered.filter((q) => q.answer === "Tierce de Picardie").length / offered.length).toBeLessThan(0.33);
  });

  it("finds a contradicted note only in another part", () => {
    const n = (name, octave) => M.parseSpelled(name, octave);
    expect(scoreDevices.crossRelations([n("A", 2), n("C", 4)], [n("C#", 3), n("E", 4)])).toEqual([[1, 0]]);
    expect(scoreDevices.crossRelations([n("A", 2), n("C", 4)], [n("A", 2), n("C#", 4)])).toEqual([]);
  });
});

describe("the enharmonic equivalent of a triad", () => {
  it("sounds the same with every note renamed, and no other choice does both", () => {
    for (const q of drawn("harmony.triad-respelling")) {
      const shown = promptStave(q).notes[0];
      const sounds = (notes) => notes.map((n) => midi(n) % 12).sort((a, b) => a - b).join();
      const triad = (name) => { const [root, quality] = name.split(" "); return M.chordTriad(M.parseSpelled(root), quality); };
      const letters = new Set(shown.map((n) => n.letter));
      const right = q.choices.filter((c) => sounds(triad(c)) === sounds(shown) && triad(c).some((n) => !letters.has(n.letter)));
      expect(right, textOf(q.prompt)).toEqual([q.answer]);
    }
  });
});

describe("V7, V9, V11 and V13", () => {
  it("asks for a chord's note by its number, as the larger chords can hold the smaller ones' notes", () => {
    const asked = drawn("harmony.extended-dominants", 400).filter((q) => !N.isStaffHTML(q.prompt));
    expect(asked.length).toBeGreaterThan(0);
    for (const q of asked) expect(textOf(q.prompt)).toMatch(/which note is the (9|11|13)th of V\1\?/);
  });

  const pictured = drawn("harmony.extended-dominants").filter((q) => N.isStaffHTML(q.prompt));
  it("is named by the highest note above the root", () => {
    for (const q of pictured) {
      const [upper, lower] = promptStave(q).staves;
      const [root] = lower.notes.flat();
      const above = upper.notes.flat().map((n) => ((n.letter.charCodeAt(0) - root.letter.charCodeAt(0) + 7) % 7) + 1);
      const extra = { V7: [], V9: [2], V11: [4], V13: [6] }[q.answer];
      expect(above.filter((x) => [2, 4, 6].includes(x)), textOf(q.prompt)).toEqual(extra);
      expect(above).toContain(7);
    }
  });

  it("goes to I without consecutive 5ths or octaves", () => {
    for (const q of pictured) {
      const { staves: [upper, lower] } = N.staffSpecs(q.explanation)[0];
      const [from, to] = [0, 1].map((i) => [lower.notes[i], upper.notes[i]].flat());
      expect(M.consecutives(from, to), textOf(q.prompt)).toEqual([]);
    }
  });
});

describe("directions and names", () => {
  it("never offers two directions that could both be right", () => {
    const clash = (a, b) => a !== b && (a.meaning === b.meaning || (a.near || []).includes(b.term) || (b.near || []).includes(a.term));
    for (const grade of [6, 7, 8]) for (const q of drawn(`terminology.directions.g${grade}`)) {
      const offered = q.choices.map((c) => DIRECTIONS.filter((d) => d.term === c || d.meaning === c));
      offered.forEach((a, i) => offered.slice(i + 1).forEach((b) => expect(a.some((x) => b.some((y) => clash(x, y))), q.choices.join()).toBe(false)));
    }
  });

  it("gives each instrument a name of its own in each language", () => {
    for (const lang of LANGUAGES) {
      const names = INSTRUMENT_NAMES.map((i) => i[lang].toLowerCase());
      expect(new Set(names).size, lang).toBe(names.length);
    }
  });

  it("offers one right note, by sound as well as by name", () => {
    for (const q of drawn("terminology.note-names")) {
      const [name, lang] = q.meta.about[0].split(" in ");
      const { note } = NOTE_NAMES.find((n) => n[lang] === name);
      const isForeign = / called in /.test(textOf(q.prompt));
      const offered = q.choices.map((c) => NOTE_NAMES.find((n) => (isForeign ? n[lang] : M.spelledName(M.parseSpelled(n.note))) === c));
      expect(new Set(offered.map((n) => M.pitchClass(n.note))).size, textOf(q.prompt)).toBe(4);
      expect(textOf(q.explanation)).toContain(M.spelledName(M.parseSpelled(note)));
    }
  });

  it("knows German B from H", () => {
    const german = (note) => NOTE_NAMES.find((n) => n.note === note).German;
    expect([german("B"), german("Bb"), german("Eb"), german("Ab")]).toEqual(["H", "B", "Es", "As"]);
  });
});
