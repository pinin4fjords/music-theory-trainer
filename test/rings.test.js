// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
// What is ringed on the music once a question is answered, read back from the printed staves.
import { describe, expect, it } from "vitest";
import analysis from "../src/content/generators/score-analysis.js";
import extractGen from "../src/content/generators/extract.js";
import { families } from "./question-families.js";

const { rng, music: M, notation: N, content } = globalThis.MTT;
const DRAWS = 25;
const GRADES = [1, 2, 3, 4, 5];

const stavesIn = (prompt) => N.staffSpecs(prompt).map((spec) => spec.staves || [spec]);
const columnAt = (staves, [staff, stave, voice, column]) => [N.voicesOf(staves[staff][stave])[voice][column]].flat();
const notesAt = (staves, place) => (place.length > 4 ? [columnAt(staves, place)[place[4]]] : columnAt(staves, place));

const asked = families(content.grades)
  .map(({ id, topic }) => ({ id, questions: Array.from({ length: DRAWS }, (_, i) => topic.questions.forObjective(id, rng.create(`rings-${i}`))) }));
const all = asked.flatMap(({ id, questions }) => questions.flatMap((q) => [q, ...(q.extract ? q.extract.parts : [])]
  .filter((x) => x.rings).map((x) => ({ id, ...x, staves: stavesIn(q.prompt) }))));

// A stave with at least this many notes is a passage to look through.
const PASSAGE = 3;
const isPassage = (q) => stavesIn(q.prompt).flat().some((s) => N.voicesOf(s)[0].length >= PASSAGE);
// Questions that no particular notes answer, or that point to the place themselves.
const NOTHING_TO_FIND = [
  /What is the \w+ note\?|Which sign must be written/, // a note the prompt names, whose sign is explained in words unless an earlier one gives it
  /marked|under the bracket|at the question mark|In bar 2|the rest in bar 2|the last two chords|first bar of this melody/, // the prompt says where
  /^terminology\.(terms|directions|instruments)/, // a word or an instrument
  /last as long as|lasts as long as|completes this bar|^rhythm.*(Which time signature|rewritten)/, // the whole bar counts
  /rewritten|Bar [ABC] is/, // whole melodies or bars compared, note by note
  /fill the gaps|Which clef makes/, // the explanation prints the full scale
  /which three chords close|Which ending/, // the whole of a short phrase
  /one mistake/, // rings a wrong note, but a wrong key signature is not a note
  /chromatic scale/, // rings a fault, and a right scale has none
];

describe("rings", () => {
  it("are each on a note or rest that is printed, and say what they mark", () => {
    expect(all.length).toBeGreaterThan(500);
    all.forEach(({ id, rings, staves }) => {
      expect(rings.some((r) => !r.isNear), id).toBe(true);
      rings.forEach(({ says, at }) => {
        expect(says.replace(/, not counted$/, ""), id).toMatch(/\S/);
        expect(at.length, id).toBeGreaterThan(0);
        at.forEach((group) => {
          expect(group.length, `${id}: ${says}`).toBeGreaterThan(0);
          group.forEach((place) => notesAt(staves, place).forEach((n) => expect(n && !n.gap && !!n.letter, `${id}: ${says} ${place}`).toBe(true)));
        });
      });
    });
  });

  it("never mark the same notes as both the answer and a mistake for it", () => {
    all.forEach(({ id, rings }) => {
      const [right, near] = [false, true].map((isNear) => rings.filter((r) => !!r.isNear === isNear).flatMap((r) => r.at.map((group) => JSON.stringify(group))));
      expect(right.filter((group) => near.includes(group)), id).toEqual([]);
    });
  });

  it("say more of a named note or bar than the question does", () => {
    const names = /\b(notes?|bars?|cadence)\b/;
    const words = (html) => N.plainText(html).toLowerCase();
    all.forEach(({ id, prompt, rings }) => rings.forEach(({ says }) => {
      if (names.test(says)) expect(words(prompt), id).not.toContain(words(says));
    }));
  });

  it("come with every question on a passage, unless there is nothing to find in it", () => {
    const bare = asked.flatMap(({ id, questions }) => questions
      .filter((q) => !q.extract && !q.buildTask && !q.rings && isPassage(q)).map((q) => `${id}: ${N.plainText(q.prompt.replace(/<div class="staff-wrap">.*/, ""))}`))
      .filter((text) => !NOTHING_TO_FIND.some((re) => re.test(text)));
    expect([...new Set(bare)]).toEqual([]);
  });
});

// Parts that the notes do not settle, whose notes are starred from the start, or that ask about whole bars they name.
const WITHOUT = ["tempo", "dynamic", "time", "marked", "cadence", "halves", "octave", "same-sound", "scaled-rhythm"];
const isBare = ({ kind, prompt, answer }) => WITHOUT.includes(kind) || (kind === "instrument" && !/bars \d-\d/.test(prompt))
  || (/Every note in/.test(prompt) && answer !== "False");

describe("rings on an extract", () => {
  it("mark as near misses for a note value only the same sign with other dots", () => {
    const near = ofKind("values").filter((p) => p.rings.length > 1);
    expect(near.length).toBeGreaterThan(5);
    near.forEach((p) => {
      const [[right], others] = [namesIn(p, false).flat(), namesIn(p, true).flat()];
      others.forEach((n) => {
        expect(!!n.rest).toBe(!!right.rest);
        expect(n.dots || 0).not.toBe(right.dots || 0);
      });
    });
  });

  const sets = GRADES.flatMap((grade) => Array.from({ length: 120 }, (_, i) => extractGen.extractQuestion(rng.create(`ring-set-${i}`), grade)));
  const parts = sets.flatMap((q) => q.extract.parts.map((p) => ({ ...p, staves: stavesIn(q.prompt) })));
  const ofKind = (kind) => parts.filter((p) => p.kind === kind);
  const answerOf = (p) => (p.format === "trueFalse" ? (p.answer === "True" ? p.claim : null) : p.answer);
  const namesIn = (p, isNear) => p.rings.filter((r) => !!r.isNear === isNear).flatMap((r) => r.at.map((group) => group.flatMap((place) => notesAt(p.staves, place))));

  it("show the answer to every kind of part that the notes settle", () => {
    parts.filter((p) => !isBare(p)).forEach((p) => expect(p.rings, `${p.kind}: ${p.prompt}`).toBeDefined());
  });

  it("mark as many as the answer to a count", () => {
    const counts = [...ofKind("count-pitch"), ...ofKind("interval-count"), ...ofKind("values").filter((p) => !/bars|In which bar|is in bar/.test(p.prompt)), ...ofKind("articulation").filter((p) => /many|number/.test(p.prompt))]
      .filter((p) => answerOf(p) !== null);
    expect(counts.length).toBeGreaterThan(60);
    counts.forEach((p) => expect(String(p.rings.filter((r) => !r.isNear).flatMap((r) => r.at).length), p.prompt).toBe(answerOf(p)));
  });

  it("mark intervals of the size asked for, and as near misses those as wide on the stave but of another type", () => {
    const counted = ofKind("interval-count");
    expect(counted.some((p) => p.rings.length > 1)).toBe(true);
    counted.forEach((p) => {
      const [, asked] = /by an? (\w+ \w+) from/.exec(p.prompt);
      const name = (pair) => M.interval(...M.byPitch(pair)).name;
      namesIn(p, false).forEach((pair) => expect(name(pair)).toBe(asked));
      namesIn(p, true).forEach((pair) => {
        expect(name(pair)).not.toBe(asked);
        expect(name(pair).split(" ")[1]).toBe(asked.split(" ")[1]);
      });
    });
  });

  it("do not show what a later part of the set asks", () => {
    // What a part of each kind shows of the notes it rings, and what one asks of its own.
    const SHOWS = { "count-pitch": "pitch", highest: "pitch", lowest: "pitch", hand: "pitch", key: "pitch", values: "value", value: "value", worth: "value", "interval-count": "interval" };
    const ASKS = { name: "pitch", degree: "pitch", phrase: "pitch", value: "value", worth: "value", marked: "interval" };
    const column = (place) => place.slice(0, 4).join();
    const starred = (staves) => staves.flatMap((staff, s) => staff.flatMap((stave, v) => N.voicesOf(stave)[0].flatMap((c, i) => ([c].flat().some((n) => n.mark) ? [[s, v, 0, i].join()] : []))));
    let pairs = 0;
    sets.forEach((q) => q.extract.parts.forEach((later, k) => {
      if (!ASKS[later.kind]) return;
      const wanted = later.kind === "marked" ? starred(stavesIn(q.prompt)) : later.rings[0].at[0].map(column);
      expect(wanted.length).toBeGreaterThan(0);
      q.extract.parts.slice(0, k).filter((p) => p.rings && SHOWS[p.kind] === ASKS[later.kind]).forEach((p) => {
        pairs += 1;
        const shown = p.rings.flatMap((r) => r.at);
        expect(shown.some((group) => wanted.every((w) => group.map(column).includes(w))), `${p.prompt} then ${later.prompt}`).toBe(false);
      });
    }));
    expect(pairs).toBeGreaterThan(100);
  });

  it("mark the highest and lowest notes, and the next to them only on the same line or space", () => {
    [["highest", 1], ["lowest", -1]].forEach(([kind, way]) => ofKind(kind).forEach((p) => {
      const pitches = p.staves.flat().flatMap((s) => s.notes.flatMap((c) => [c].flat())).filter((n) => !n.rest).map((n) => way * M.spelledToMidi(n));
      const ranked = [...new Set(pitches)].sort((a, b) => b - a);
      const right = namesIn(p, false).flat();
      expect(right.map((n) => way * M.spelledToMidi(n))).toEqual(pitches.filter((x) => x === ranked[0]));
      namesIn(p, true).flat().forEach((n) => {
        expect(way * M.spelledToMidi(n)).toBe(ranked[1]);
        expect(M.diatonic(n)).toBe(M.diatonic(right[0]));
      });
    }));
  });

  it("do not show both forms of a letter beside a question on the key", () => {
    const many = [4, 5].flatMap((grade) => Array.from({ length: 700 }, (_, i) => extractGen.extractQuestion(rng.create(`rv${i}`), grade)));
    const shows = (p) => ["highest", "lowest"].includes(p.kind) && p.rings.some((r) => r.isNear);
    expect(many.some((q) => q.extract.parts.some(shows))).toBe(true);
    many.filter((q) => q.extract.parts.some((p) => p.kind === "key")).forEach((q) => expect(q.extract.parts.some(shows), q.prompt).toBe(false));
  });

  it("mark every kind of part on a real score whose notes are not starred", () => {
    [6, 7, 8].forEach((grade) => Array.from({ length: 40 }, (_, i) => analysis.scoreQuestion(rng.create(`ring-score-${i}`), grade)).forEach((q) => {
      q.extract.parts.filter((p) => !p.isMarked && p.kind !== "composer").forEach((p) => {
        expect(p.rings, p.kind).toBeDefined();
        // Each is in the bar or bars that the explanation or the question names.
        p.rings.flatMap((r) => r.at).flat().forEach((place) => notesAt(stavesIn(q.prompt), place).forEach((n) => expect(n.letter && !n.rest, p.kind).toBeTruthy()));
      });
    }));
  });
});
