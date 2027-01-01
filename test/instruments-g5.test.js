// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, it, expect } from "vitest";
import data from "../src/content/data/instruments.js";
import { families } from "./question-families.js";

const { notation, rng, validate, content } = globalThis.MTT;
const { INSTRUMENTS, INSTRUMENT_GRADES, VOICES, FAMILIES, FAMILY_SOUND, LIKE_SOUNDS } = data;
const byName = Object.fromEntries(INSTRUMENTS.map((i) => [i.name, i]));
const sorted = (list) => [...list].sort((a, b) => a.localeCompare(b));

// The Instruments row of the specification's Grades 4 and 5 columns.
const SPEC_INSTRUMENTS = {
  4: ["violin", "viola", "cello", "double bass", "flute", "oboe", "clarinet", "bassoon", "trumpet", "horn", "trombone",
    "tuba", "timpani", "side drum", "bass drum", "cymbals"],
  5: ["harp", "piccolo", "cor anglais", "piano", "triangle", "tambourine", "castanets", "tam-tam", "xylophone",
    "marimba", "glockenspiel", "vibraphone", "celesta", "tubular bells"],
};

describe("instrument lists follow the specification", () => {
  it.each([4, 5])("Grade %i instruments are exactly the specification's", (grade) => {
    expect(sorted(INSTRUMENTS.filter((i) => i.lvl === grade).map((i) => i.name))).toEqual(sorted(SPEC_INSTRUMENTS[grade]));
  });

  it("places every instrument in one grade", () => {
    const placed = Object.values(INSTRUMENT_GRADES).flat();
    expect(sorted(placed)).toEqual(sorted(INSTRUMENTS.map((i) => i.name)));
    expect(new Set(placed).size).toBe(placed.length);
  });

  it("gives percussion a pitch and every pitched part a clef or two staves", () => {
    INSTRUMENTS.forEach((i) => {
      expect(!!i.pitch, i.name).toBe(i.family === "percussion");
      if (i.pitch !== "indefinite") expect(!!(i.clef || i.staves), i.name).toBe(true);
    });
  });
});

describe("Grade 5 instruments and voices", () => {
  const id = "terminology.instruments-voices";
  const topic = families(content.grades).find((f) => f.id === id).topic;
  const r = rng.create("instruments-g5");
  const qs = Array.from({ length: 1500 }, () => topic.questions.forObjective(id, r));
  const named = (q) => notation.plainText(/<b>(.+?)<\/b>/.exec(q.prompt)[1]);
  const rank = (name) => VOICES.findIndex((v) => v.name === name);

  it("answers every kind of question correctly", () => {
    qs.forEach((q) => {
      expect(validate.validateQuestion(q).errors).toEqual([]);
      if (/^What is the family/.test(q.prompt)) {
        expect(q.answer).toBe(byName[named(q)].family);
        expect(FAMILIES).toContain(q.answer);
      } else if (/^How is the sound/.test(q.prompt)) {
        const inst = byName[named(q)];
        expect(q.answer).toBe(inst.sound || FAMILY_SOUND[inst.family]);
        const like = LIKE_SOUNDS.filter((group) => group.includes(q.answer)).flat();
        q.choices.filter((c) => c !== q.answer).forEach((c) => expect(like, c).not.toContain(c));
      } else if (q.prompt.startsWith("Which clef")) {
        expect(q.answer).toBe(`${byName[named(q)].clef} clef`);
      } else if (/two staves/.test(q.prompt)) {
        q.choices.forEach((c) => expect(!!byName[c].staves, c).toBe(c === q.answer));
      } else if (/transposing/.test(q.prompt)) {
        q.choices.forEach((c) => {
          expect(!!byName[c].transposes, c).toBe(c === q.answer);
          expect(byName[c].octave, c).toBeFalsy();
        });
      } else if (/^Are the sounds/.test(q.prompt)) {
        expect(q.answer).toBe(`${byName[named(q)].pitch} pitch`);
      } else if (/percussion instruments/.test(q.prompt)) {
        const want = /<b>(\w+) pitch<\/b>/.exec(q.prompt)[1];
        q.choices.forEach((c) => expect(byName[c].pitch === want, c).toBe(c === q.answer));
      } else if (/Which of these voices/.test(q.prompt)) {
        const ranks = q.choices.map(rank).sort((a, b) => a - b);
        const place = ["highest", "second highest", "second lowest", "lowest"].indexOf(/<b>([^<]+)<\/b>/.exec(q.prompt)[1]);
        expect(rank(q.answer)).toBe(ranks[place]);
      }
    });
  });

  it("gives a plural name a plural verb, and any other a singular one", () => {
    const names = INSTRUMENTS.map((i) => i.name).join("|");
    const verbs = { singular: /^(does|is|sounds|makes|reads|normally reads)$/, plural: /^(do|are|sound|make|read|normally read)$/ };
    const verb = `(do|does|is|are|sounds?|makes?|normally reads?)`;
    const uses = new RegExp(`${verb} the (${names})(?= (?:produce|play|belong|called))|(?<!(?:for|of|and) )the (${names}) ${verb}\\b`, "gi");
    const more = ["terminology.instruments.percussion", "terminology.instrument-names.g6", "terminology.instrument-names.g7", "terminology.instruments.passage"]
      .flatMap((other) => { const f = families(content.grades).find((x) => x.id === other); return f ? Array.from({ length: 300 }, () => f.topic.questions.forObjective(other, r)) : []; });
    const plural = new Set();
    [...qs, ...more].forEach((q) => {
      const said = [q.prompt, q.explanation, ...Object.values(q.meta.choiceNotes || {})].join(" ").replace(/<[^>]+>/g, "");
      [...said.matchAll(uses)].forEach(([text, before, a, b, after]) => {
        const name = (a || b).toLowerCase();
        expect((before || after).toLowerCase(), text).toMatch(verbs[byName[name].plural ? "plural" : "singular"]);
        if (byName[name].plural) plural.add(name);
      });
    });
    expect(sorted([...plural])).toEqual(["castanets", "cymbals", "timpani", "tubular bells"]);
  });

  it("reaches every Grade 5 instrument and every voice type", () => {
    const seen = new Set(qs.flatMap((q) => [named(q), q.answer]));
    SPEC_INSTRUMENTS[5].forEach((name) => expect(seen.has(name), name).toBe(true));
    VOICES.forEach((v) => expect(seen.has(v.name), v.name).toBe(true));
  });
});
