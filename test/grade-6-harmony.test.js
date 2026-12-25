// Grade 6 harmony: triads on every degree, figures with their signs, cadences and the
// cadential 6/4 in every key, and modulation from major and minor keys.
import { describe, expect, it } from "vitest";
import chordsInKey from "../src/content/chords-in-key.js";
import modulation from "../src/content/generators/modulation.js";
import { staffSpecsIn } from "./staff-specs.js";

const { rng, content, curriculum, music: M, notation: N } = globalThis.MTT;
const topics = content.grades.flatMap((g) => g.topics);
const ask = (objective, n = 1500) => {
  const r = rng.create("g6-" + objective);
  const topic = topics.find((t) => t.objectives?.some((o) => o.id === objective));
  return Array.from({ length: n }, () => topic.questions.forObjective(objective, r));
};
const plain = (html) => N.plainText(html).trim();
const askText = (q) => plain(q.prompt.split('<div class="staff-wrap">')[0]);
const specOf = (q) => staffSpecsIn(q.prompt)[0];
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
      for (const position of ["", "b", "c"]) expect(answers).toContain(roman + position);
    }
  });
});

describe.each(["harmony.figured-bass.triads", "harmony.figured-bass.g7"])("figured bass: %s", (id) => {
  const qs = ask(id, 12000);
  const named = qs.filter((q) => /call for/.test(askText(q)));
  const figured = qs.filter((q) => /How is it figured/.test(askText(q)));
  const figures = {};
  named.forEach((q) => { figures[`${q.meta.key} ${q.meta.mode} ${q.answer}`] = (specOf(q).figures[0] || []).join("/"); });

  it("puts a sign on any note the key signature does not give, alone where it is the 3rd", () => {
    const expected = { "A minor V": "♯", "A minor Vb": "6", "A minor Vc": "♯6/4", "A minor IV": "♯", "A minor III+b": "6/♯", "A minor vii°b": "♯6",
      "C minor V": "♮", "G# minor V": "𝄪", "C major I": "", "C major iiib": "6", "C major vii°": "" };
    if (id.endsWith("g7")) Object.assign(expected, { "A minor V7": "7/♯", "A minor V7c": "♯6/4/3", "A minor V7d": "♯4/2", "C major V7b": "6/5", "A minor iiø7b": "6/5" });
    for (const [chord, figure] of Object.entries(expected)) expect(figures[chord], chord).toBe(figure);
  });

  it("gives one chord to each bass note and figure", () => {
    const seen = new Map();
    named.forEach((q) => {
      if (seen.has(q.prompt)) expect(seen.get(q.prompt)).toBe(q.answer);
      else seen.set(q.prompt, q.answer);
    });
  });

  it("asks the other way round for the same figures", () => {
    expect(figured.length).toBeGreaterThan(1000);
    for (const q of figured) {
      const chord = /chord (\S+)/.exec(askText(q))[1];
      const figure = figures[`${q.meta.key} ${q.meta.mode} ${chord}`];
      if (figure !== undefined) expect(q.answer).toBe(figure || "5/3 (or no figure)");
      expect(specOf(q).figures).toBeUndefined();
    }
  });

  it("covers every key", () => {
    expect(keysOf(qs).size).toBe(scope.majorKeys.length + scope.minorKeys.length);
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
      const fits = q.choices.filter((c) => { const [key, mode] = c.split(" "); return letters(M.seventh(key.replace("♯", "#").replace("♭", "b"), mode, 5)).join() === last.join(); });
      expect(fits).toEqual([q.answer]);
    }
  });

  it("asks for pivot chords that belong to both keys", () => {
    for (const q of pivots) {
      const target = /What is it in (\S+) (major|minor)/.exec(askText(q));
      const chord = chordsInKey.triadsIn(target[1].replace("♯", "#").replace("♭", "b"), target[2]).find((t) => t.roman === q.answer);
      expect(chord.notes.map(name)).toEqual(specOf(q).notes[0].map(name));
      expect(q.choices.length).toBeGreaterThan(2);
    }
  });
});

describe("chords set in four parts", () => {
  it("move without consecutive 5ths or octaves, or an awkward leap, and resolve the leading note and 7th", () => {
    const qs = ["harmony.cadence.identify.g6", "harmony.cadence.six-four", "harmony.modulation.principles"].flatMap((id) => ask(id, 1500))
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
