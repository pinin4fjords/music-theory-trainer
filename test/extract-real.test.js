// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, it, expect } from "vitest";
import RM from "../src/rhythm-model.js";
import excerpts from "../src/content/aural/excerpts.js";
import extractsData from "../src/content/data/extracts.js";
import reading from "../src/content/score-reading.js";
import extractGen from "../src/content/generators/extract.js";
import realExtracts from "../src/content/generators/extract-real.js";

const { rng, music: M, curriculum, notation } = globalThis.MTT;
const SCOPE = curriculum.WRITTEN_SCOPE;
const SETS = 150;
const TICK = RM.TICKS_PER_CROTCHET / excerpts.TPQ;
const byId = new Map(excerpts.matching("metre").concat(extractsData.EXTRACTS).map((ex) => [ex.id, ex]));

const drawn = new Map();
function setsOf(grade) {
  if (!drawn.has(grade)) {
    const r = rng.create(`real-extract-${grade}`);
    drawn.set(grade, Array.from({ length: SETS }, () => extractGen.extractQuestion(r, grade)));
  }
  return drawn.get(grade);
}
const realSets = (grade) => setsOf(grade).filter((q) => q.meta.excerpt);

const head = (c) => (Array.isArray(c) ? c[0] : c);

// A stave's notes as struck notes, [onset in corpus ticks, MIDI number], tied
// continuations joined to the note they continue.
function struck(staves) {
  const notes = staves.flatMap((s) => s.notes);
  const out = [];
  let at = 0;
  let tied = false;
  notes.forEach((c) => {
    const n = head(c);
    if (!n.rest && !tied) out.push([at, M.spelledToMidi(n)]);
    tied = !!n.tieToNext;
    at += RM.valueTicks(n.duration, n.dots) / TICK;
  });
  return out;
}

// The printed voice over the first eight bars, the lowest note of each onset
// of its lowest part, as [onset, MIDI number].
function source(ex, voice) {
  const end = realExtracts.BARS * RM.metre(ex.metre).bar / TICK;
  const { voices } = reading.read(ex).parts[excerpts.voicesOf(ex).indexOf(voice)];
  const lowestIn = voices[0].map((e) => e.bar).reduce((m, b) => m.set(b, voices.filter((v) => v.some((e) => e.bar === b && e.notes.length)).at(-1)), new Map());
  const out = [];
  let tied = false;
  [...lowestIn].flatMap(([b, line]) => (line || []).filter((e) => e.bar === b)).forEach((e) => {
    if (e.notes.length && !tied) out.push([e.at / TICK, M.spelledToMidi(e.notes[0])]);
    tied = e.tie;
  });
  return out.filter(([at]) => at < end);
}

describe.each([1, 2, 3, 4, 5])("Grade %i real extracts", (grade) => {
  const sets = realSets(grade);

  it("make up a good part of the grade's sets, seldom the same one twice", () => {
    expect(sets.length).toBeGreaterThan(SETS * (grade > 3 ? 0.1 : 0.45));
    expect(new Set(sets.map((q) => q.meta.excerpt)).size).toBeGreaterThan(sets.length * 0.35);
  });

  it("print the excerpt's own rhythm and intervals, moved to a key of the grade", () => {
    sets.forEach((q) => {
      const ex = byId.get(q.meta.excerpt);
      const systems = notation.staffSpecs(q.prompt);
      const lines = q.meta.kind === "piano" ? [["melody", 0], ["bass", 1]] : [["melody", 0]];
      expect(ex.metre).toBe(systems[0].timeSignature || systems[0].staves[0].timeSignature);
      expect(SCOPE[grade][q.meta.mode === "minor" ? "minorKeys" : "majorKeys"]).toContain(q.meta.key);
      lines.forEach(([voice, k]) => {
        const printed = struck(systems.map((sys) => (sys.staves ? sys.staves[k] : sys)));
        const heard = source(ex, voice);
        expect(printed.map(([at]) => at), q.meta.excerpt).toEqual(heard.map(([at]) => at));
        const shift = printed[0][1] - heard[0][1];
        expect(printed.map(([, p]) => p - shift), `${q.meta.excerpt} ${voice}`).toEqual(heard.map(([, p]) => p));
      });
    });
  });

  it("say the music is real, and credit it only once the set is finished", () => {
    sets.forEach((q) => {
      const ex = byId.get(q.meta.excerpt);
      expect(q.prompt).toContain("real piece");
      expect(q.a11yText).toContain("real piece");
      expect(q.extract.credit).toContain(`${ex.composer} (${ex.lifespan}): ${ex.work}.`);
      expect(q.extract.credit).toContain("From the <a href=");
      if (ex.provenance.analysis) expect(q.extract.credit).toContain("When in Rome");
      [q.prompt, ...q.extract.parts.flatMap((p) => [p.prompt, p.explanation])].forEach((text) => {
        expect(text).not.toContain(ex.composer);
        expect(text).not.toContain("excerpt-credit");
        expect(text).not.toContain("transposed to");
      });
    });
  });

  it("ask nothing that reads the phrase engine's plan", () => {
    sets.forEach((q) => q.extract.parts.forEach((p) => expect(["phrase", "cadence", "halves"]).not.toContain(p.kind)));
  });
});

// The fewest pieces each grade must have, so that a change to the corpus or the eligibility
// rules cannot quietly empty a pool.
const FEWEST = [
  [1, "melody", 100], [2, "melody", 180], [3, "melody", 200], [4, "melody", 200], [4, "passage", 80], [5, "piano", 40], [5, "passage", 80],
];

describe("real extracts", () => {
  it.each(FEWEST)("have a Grade %i %s pool of at least %i", (grade, kind, fewest) => {
    expect(realExtracts.candidates(grade, kind).length).toBeGreaterThanOrEqual(fewest);
  });

  it("leave a composed set without a credit or a claim to be real", () => {
    const composed = setsOf(3).filter((q) => !q.meta.excerpt);
    expect(composed.length).toBeGreaterThan(0);
    composed.forEach((q) => {
      expect(q.extract.credit).toBeUndefined();
      expect(q.prompt).not.toContain("real piece");
    });
  });

  it("print a named instrument's passage from its own part", () => {
    const passages = [4, 5].flatMap(realSets).filter((q) => q.meta.kind === "passage");
    expect(passages.length).toBeGreaterThan(0);
    passages.forEach((q) => {
      const { instrument } = byId.get(q.meta.excerpt);
      expect(q.prompt).toContain(`for the <b>${instrument}</b>, from a real piece`);
      expect(q.extract.credit).toContain(`The ${instrument}'s part`);
    });
  });

  it("are built the same from the same seed", () => {
    const run = () => {
      const r = rng.create("real-extract-repeat");
      return Array.from({ length: 30 }, () => extractGen.extractQuestion(r, 3)).map((q) => q.prompt + JSON.stringify(q.extract.parts));
    };
    expect(run()).toEqual(run());
  });

  it("are left out at a grade that lacks an excerpt's metre or note values", () => {
    [1, 2, 3, 4, 5].forEach((grade) => ["melody", "piano"].forEach((kind) => realExtracts.candidates(grade, kind).forEach((c) => {
      expect(SCOPE[grade].timeSignatures).toContain(c.ex.metre);
      c.bars.flat(2).forEach((e) => expect(SCOPE[grade][e.rest ? "rests" : "noteValues"]).toContain(RM.valueName(e)));
    })));
  });
});

describe("a real extract's parts", () => {
  const partsOf = (kinds) => [1, 2, 3, 4, 5].flatMap(realSets).flatMap((q) => q.extract.parts.filter((p) => kinds.includes(p.kind)).map((p) => ({ q, p })));

  it("call only the raised 7th of a minor key its leading note", () => {
    partsOf(["degree", "count-pitch"]).forEach(({ p }) => {
      const [, key] = /\b([A-G](?:♯|♭|#|b| sharp| flat)?) minor/.exec(p.prompt) || [];
      const isLeading = `${p.prompt} ${p.explanation}`.includes("leading note") && (p.kind === "count-pitch" || p.answer === "leading note");
      if (!key || !isLeading) return;
      const [, name] = /(?:leading note of [^,]*, | is )([A-G](?:♯|♭|𝄪|#+|b+)?)/.exec(p.explanation.replace(/<[^>]*>/g, ""));
      const ascii = (s) => s.replace(/♯| sharp/, "#").replace(/♭| flat/, "b").replace("𝄪", "##");
      expect((M.pitchClass(ascii(key)) - M.pitchClass(ascii(name)) + 12) % 12, p.explanation).toBe(1);
    });
  });

  it("don't ask for a note that another part's explanation names", () => {
    [1, 2, 3, 4, 5].flatMap(realSets).forEach((q) => {
      const place = (kind) => /the \w+ note of bar \d+/.exec(q.extract.parts.find((p) => p.kind === kind)?.prompt || "")?.[0];
      if (place("name")) expect(place("degree"), q.meta.excerpt).not.toBe(place("name"));
    });
  });
});

describe("real music and the syllabus", () => {
  // Drawing evenly gives each of `n` an equal share; under half of that is more than luck.
  const isEven = (values, all) => all.forEach((x) => expect(values.filter((v) => v === x).length / values.length, x).toBeGreaterThan(0.4 / all.length));

  it.each([1, 2, 3, 4, 5])("Grade %i practises each of its metres and keys, and every kind of part", (grade) => {
    const r = rng.create(`syllabus ${grade}`);
    const sets = Array.from({ length: 1200 }, () => extractGen.extractQuestion(r, grade));
    const top = (q) => notation.staffSpecs(q.prompt).map((s) => (s.staves ? s.staves[0] : s))[0];
    isEven(sets.map((q) => top(q).timeSignature), SCOPE[grade].timeSignatures);
    ["major", "minor"].forEach((mode) => isEven(sets.filter((q) => q.meta.mode === mode).map((q) => q.meta.key), SCOPE[grade][`${mode}Keys`]));
    const share = (kind) => sets.filter((q) => q.extract.parts.some((p) => p.kind === kind)).length / sets.length;
    const signs = ["articulation", "hairpin", "dynamic", "tempo", "curve", "phrase", "halves", ...(grade > 3 ? ["ornament"] : [])];
    // The rarest kinds come up in about 5% of sets, and 1,200 draws vary by 0.6% either way.
    signs.concat("highest", "lowest", "name", "degree", "key", "time", "values", "worth", "marked", "count-pitch").forEach((kind) => expect(share(kind), kind).toBeGreaterThan(0.03));
  });
});
