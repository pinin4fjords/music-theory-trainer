// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
// Grade 6 harmony: triads on every degree, figures with their signs, cadences and the
// cadential 6/4 in every key, and modulation from major and minor keys.
import { describe, expect, it } from "vitest";
import chordsInKey from "../src/content/chords-in-key.js";
import modulation from "../src/content/generators/modulation.js";

const { rng, content, curriculum, music: M, notation: N } = globalThis.MTT;
const topics = content.grades.flatMap((g) => g.topics);
const drawn = new Map();
const ask = (objective, n = 2000) => {
  if (!drawn.has(objective)) {
    const r = rng.create("g6-" + objective);
    const topic = topics.find((t) => t.objectives?.some((o) => o.id === objective));
    drawn.set(objective, Array.from({ length: n }, () => topic.questions.forObjective(objective, r)));
  }
  return drawn.get(objective);
};
const plain = (html) => N.plainText(html).trim();
const askText = (q) => plain(q.prompt.split('<div class="staff-wrap">')[0]);
const specOf = (q) => N.staffSpecs(q.prompt)[0];
const keysOf = (qs) => new Set(qs.filter((q) => q.meta.key).map((q) => `${q.meta.key} ${q.meta.mode}`));
const name = (n) => M.spelledName(n);
const scope = curriculum.WRITTEN_SCOPE[6];
// The four notes of each chord of a grand staff, from the bass up.
const chordsOf = ({ staves: [upper, lower] }) => lower.notes.map((notes, i) => [...notes, ...upper.notes[i]]);
const letters = (notes) => [...new Set(notes.map(name))].sort();

describe("the triads of a key", () => {
  it("are the seven of a major key, and those of both minor scales", () => {
    const romans = (key, mode) => chordsInKey.triadsIn(key, mode).map((t) => t.roman);
    expect(romans("D", "major")).toEqual(["I", "ii", "iii", "IV", "V", "vi", "vii°"]);
    expect(romans("A", "minor").sort()).toEqual(["III", "III+", "IV", "V", "VI", "VII", "i", "ii", "ii°", "iv", "v", "vi°", "vii°"].sort());
  });

  it("are all asked, in every position", () => {
    const answers = new Set(ask("harmony.chord.function-inversion.g6", 4000).map((q) => q.answer));
    for (const roman of ["I", "ii", "iii", "IV", "V", "vi", "vii°", "i", "ii°", "III", "III+", "iv", "v", "VI", "vi°", "VII"]) {
      for (const position of ["a", "b", "c"]) expect(answers).toContain(roman + position);
    }
  });
});

describe("the figures of a chord", () => {
  const { figureFor, figureText, figuresGive, triadsIn } = chordsInKey;
  const keys = [...scope.majorKeys.map((key) => [key, "major"]), ...scope.minorKeys.map((key) => [key, "minor"])];
  const chordsIn = (key, mode) => [...triadsIn(key, mode), { roman: "V7", notes: M.seventh(key, mode, 5) }, { roman: "ii7", notes: M.seventh(key, mode, 2) }]
    .flatMap(({ roman, notes }) => notes.map((_, inv) => {
      const turned = M.invert(notes, inv);
      return { label: roman + chordsInKey.POSITION_LETTER[inv], notes: turned, figures: figureFor(turned, inv, M.keySignature(key, mode)) };
    }));

  it("put a sign on any note the key signature does not give, alone where it is the 3rd", () => {
    const expected = { "A minor V": "♯", "A minor Vb": "6", "A minor Vc": "6♯/4", "A minor IV": "♯", "A minor III+b": "6/♯", "A minor vii°b": "6♯",
      "C minor V": "♮", "G# minor V": "𝄪", "C major I": "", "C major iiib": "6", "C major vii°": "",
      "A minor V7": "7/♯", "A minor V7c": "6♯/4/3", "A minor V7d": "4♯/2", "C major V7b": "6/5", "A minor ii7b": "6/5" };
    for (const [name_, figure] of Object.entries(expected)) {
      const [key, mode, label] = name_.split(" ");
      expect(figureText(chordsIn(key, mode).find((c) => c.label === label).figures), name_).toBe(figure);
    }
  });

  it("give one chord to each bass note", () => {
    for (const [key, mode] of keys) {
      const readings = chordsIn(key, mode).map((c) => `${name(c.notes[0])} ${figureText(c.figures)}`);
      expect(new Set(readings).size, `${key} ${mode}`).toBe(readings.length);
    }
  });

  it("are right with a sign to spare, but not with a wrong one", () => {
    const [bMajor, aMinor] = [M.triad("B", "major", 5), M.triad("A", "minor", 5)];
    expect(figuresGive(["♯"], bMajor, M.keySignature("B", "major"))).toBe(true);
    expect(figuresGive(["♮"], bMajor, M.keySignature("B", "major"))).toBe(false);
    expect(figuresGive([], aMinor, M.keySignature("A", "minor"))).toBe(false);
  });
});

describe.each(["harmony.figured-bass.in-key", "harmony.figured-bass.g7"])("figured bass: %s", (id) => {
  const qs = ask(id);
  const figured = qs.filter((q) => /How is it figured/.test(askText(q)));
  const chordIn = (q) => {
    const [, roman, seventh, letter = ""] = /chord ([iv]+[°ø+]?)(7?)([abcd]?)\./i.exec(askText(q));
    const { key, mode } = q.meta;
    const degree = M.ROMAN_NUMERALS.indexOf(roman.replace(/[°ø+]/, "").toUpperCase()) + 1;
    const notes = seventh ? M.seventh(key, mode, degree) : chordsInKey.triadsIn(key, mode).find((t) => t.roman === roman).notes;
    const inv = letter ? "abcd".indexOf(letter) : 0;
    return { notes: M.invert(notes, inv), inv };
  };

  it("offers one right figure", () => {
    expect(figured.length).toBeGreaterThan(500);
    for (const q of figured) {
      const { notes, inv } = chordIn(q);
      const sig = M.keySignature(q.meta.key, q.meta.mode);
      const right = q.choices.filter((c) => {
        const figures = c.startsWith("5/3") ? [] : c.split("/");
        const intervals = notes.map((n) => String(M.diatonic(n) - M.diatonic(notes[0]) + 1));
        const plain = { 3: [[], ["6"], ["6", "4"]], 4: [["7"], ["6", "5"], ["4", "3"], ["4", "2"]] }[notes.length][inv];
        const fits = plain.every((n) => figures.some((f) => f.startsWith(n))) && figures.every((f) => plain.includes(f)
          || (/\D$/.test(f) && intervals.includes(/\d/.exec(f)?.[0] || "3")));
        return fits && chordsInKey.figuresGive(figures, notes, sig);
      });
      expect(right, askText(q)).toContain(q.answer);
      expect(right.filter((c) => c !== q.answer), askText(q)).toEqual([]);
      expect(specOf(q).figures).toBeUndefined();
    }
  });

  it("asks for 7th chords as well as triads", () => {
    expect(new Set(figured.map((q) => chordIn(q).notes.length))).toEqual(new Set([3, 4]));
  });

  it("covers every key", () => {
    expect(keysOf(qs).size).toBe(scope.majorKeys.length + scope.minorKeys.length);
  });
});

describe("figured bass: harmony.figured-bass.positions", () => {
  it("asks for the supertonic 7th in root position and first inversion only", () => {
    const seen = new Set();
    for (const q of ask("harmony.figured-bass.positions").filter((x) => x.meta.key)) {
      const [chord] = specOf(q).notes;
      const degree = [2, 5].find((d) => letters(M.seventh(q.meta.key, "major", d)).join() === letters(chord).join());
      if (degree) seen.add(`${degree} ${M.seventh(q.meta.key, "major", degree).findIndex((n) => name(n) === name(chord[0]))}`);
    }
    expect([...seen].sort()).toEqual(["2 0", "2 1", "5 0", "5 1", "5 2", "5 3"]);
  });
});

describe("Grade 6 cadences", () => {
  const cadences = ask("harmony.cadence.identify.g6", 2000);
  const sixFour = ask("harmony.cadence.six-four", 2000);
  const CLOSE = { perfect: [[5], 1], plagal: [[4], 1], imperfect: [[1, 2, 4], 5], interrupted: [[5], 6] };
  // The degree of the triad, or 7th chord, that has all of `notes`, which may lack its 5th.
  const degreesOf = (key, mode, notes) => [1, 2, 3, 4, 5, 6, 7].filter((d) => letters(notes).every((n) => letters(M.seventh(key, mode, d)).includes(n)));

  it("ask for all four in every major and minor key", () => {
    expect(new Set(cadences.map((q) => q.answer))).toEqual(new Set(scope.cadences));
    expect(keysOf(cadences).size).toBe(30);
    expect(keysOf(sixFour).size).toBe(30);
  });

  it("draw the chords of the cadence named", () => {
    for (const q of cadences) {
      const { key, mode } = q.meta;
      const [first, last] = chordsOf(specOf(q)).slice(1);
      const [from, to] = CLOSE[q.answer];
      expect(degreesOf(key, mode, first).some((d) => from.includes(d)), q.a11yText).toBe(true);
      expect(degreesOf(key, mode, last), q.a11yText).toContain(to);
      expect(name(last[0])).toBe(name(M.triad(key, mode, to)[0]));
    }
  });

  it("have a 6/4 with a 6th and 4th that fall by step over a dominant bass", () => {
    const drawn = sixFour.filter((q) => /^ic/i.test(q.answer));
    expect(drawn.length).toBeGreaterThan(300);
    for (const q of drawn) {
      const [six, five] = chordsOf(specOf(q));
      const [dominant, tonic, third] = M.triad(q.meta.key, q.meta.mode, 1, 2).map(name);
      expect([name(six[0]), name(five[0])]).toEqual([dominant, dominant]);
      six.forEach((n, i) => { if ([tonic, third].includes(name(n))) expect(M.diatonic(five[i]) - M.diatonic(n), q.a11yText).toBe(-1); });
    }
  });

  it("never put a figure on V that leaves out its raised 3rd", () => {
    const figures = sixFour.filter((q) => /question mark/.test(askText(q)));
    for (const q of figures) {
      const { key, mode } = q.meta;
      const leading = M.triad(key, mode, 5)[1];
      const given = leading.accidental === M.keyAccidental(M.keySignature(key, mode), leading.letter);
      expect(q.answer).toBe(given ? "5/3" : leading.accidental ? "5/♯" : "5/♮");
    }
  });
});

describe("Grade 6 modulation", () => {
  const qs = ask("harmony.modulation.principles", 3000);
  const passages = qs.filter((q) => /breaks off/.test(askText(q)));
  const pivots = qs.filter((q) => /pivot/.test(askText(q)));

  it("starts in major and minor keys, and goes to every closely related one", () => {
    const relations = { major: new Set(), minor: new Set() };
    for (const q of passages) {
      const home = { key: q.meta.key, mode: q.meta.mode };
      relations[home.mode].add(modulation.relatedKeys(home).find((k) => k.label === q.answer).relation);
    }
    expect([...relations.major].sort()).toEqual(["dominant", "relative minor", "relative minor of the dominant", "relative minor of the subdominant", "subdominant"]);
    expect([...relations.minor].sort()).toEqual(["dominant", "relative major", "relative major of the dominant", "relative major of the subdominant", "subdominant"]);
  });

  it("never offers the home key", () => {
    for (const q of qs) {
      const home = q.meta.key && `${M.spelledName(M.parseSpelled(q.meta.key))} ${q.meta.mode}`;
      expect(q.choices).not.toContain(home || /of (\S+ (?:major|minor))/.exec(askText(q))[1]);
    }
  });

  it("ends each passage on the dominant 7th of its answer and of no other choice", () => {
    for (const q of passages) {
      const last = letters(chordsOf(specOf(q)).at(-1));
      const fits = q.choices.filter((c) => { const [key, mode] = c.split(" "); return letters(M.seventh(key, mode, 5)).join() === last.join(); });
      expect(fits).toEqual([q.answer]);
    }
  });

  it("asks for pivot chords that belong to both keys", () => {
    for (const q of pivots) {
      const target = /What is it in (\S+) (major|minor)/.exec(askText(q));
      const chord = chordsInKey.triadsIn(target[1], target[2]).find((t) => t.roman === q.answer);
      expect(chord.notes.map(name)).toEqual(specOf(q).notes[0].map(name));
      expect(q.choices.length).toBe(4);
      const isMinor = (roman) => roman === roman.toLowerCase();
      expect(q.choices.filter((c) => isMinor(c) === isMinor(q.answer)).length, askText(q)).toBe(2);
    }
  });
});

describe("chords set in four parts", () => {
  it("move without consecutive 5ths or octaves, or an awkward leap, and resolve the leading note and 7th", () => {
    const qs = ["harmony.cadence.identify.g6", "harmony.cadence.six-four", "harmony.modulation.principles"].flatMap((id) => ask(id))
      .filter((q) => specOf(q)?.staves);
    expect(qs.length).toBeGreaterThan(2000);
    for (const q of qs) {
      const { key, mode } = q.meta;
      const chords = chordsOf(specOf(q));
      const [leading, tonic] = [M.triad(key, mode, 5)[1], M.triad(key, mode, 1)[0]].map(name);
      const seventh = name(M.seventh(key, mode, 5)[3]);
      const dominant = letters(M.triad(key, mode, 5));
      chords.slice(1).forEach((to, i) => {
        const from = chords[i];
        expect(M.consecutives(from, to), q.a11yText).toEqual([]);
        expect(Math.abs(M.diatonic(to[0]) - M.diatonic(from[0])), q.a11yText).not.toBe(6);
        const isV = dominant.every((n) => letters(from).includes(n));
        from.forEach((n, part) => {
          if (part) expect(Math.abs(M.spelledToMidi(to[part]) - M.spelledToMidi(n)), q.a11yText).toBeLessThanOrEqual(5);
          if (isV && name(n) === leading && letters(to).includes(tonic)) expect(name(to[part]), q.a11yText).toBe(tonic);
          if (isV && name(n) === seventh) expect(M.diatonic(to[part]) - M.diatonic(n), q.a11yText).toBe(-1);
        });
        const spare = from.map(name).filter((n, at, all) => all.indexOf(n) !== at);
        if (isV) expect(spare).not.toContain(leading);
      });
    }
  });
});
