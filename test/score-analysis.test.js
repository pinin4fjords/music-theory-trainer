// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
// Questions on real scores, answered again from the printed notes by rules of this
// file's own, so that a slip in reading a score can't mark a learner wrong.
import { describe, expect, it } from "vitest";
import generator from "../src/content/generators/score-analysis.js";
import scoresData from "../src/content/data/scores.js";
import modulation from "../src/content/generators/modulation.js";

const { rng, notation: N, session, content } = globalThis.MTT;
const { SCORES } = scoresData;
const GRADES = [6, 7, 8];
const STAVES = { 6: 10, 7: 14, 8: 24 };

// --- Reading a score ---------------------------------------------------------
const STEP = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const LETTERS = "CDEFGAB";
// Semitones and lines from a written note to its sound, by the name on the stave.
const MOVES = {
  "clarinet in B♭": [-2, -1], "clarinet in A": [-3, -2], "horn in G": [-5, -3], "horn in F": [-7, -4], "horn in E": [-8, -5],
  "horn in E♭": [-9, -5], "horn in D": [-10, -6], "trumpet in D": [2, 1], "trumpet in F": [5, 3], "double bass": [-12, -7],
  "horn in A": [-3, -2], "horn in C": [-12, -7], "solo horn in E♭": [-9, -5],
};
const LENGTH = { breve: 8, w: 4, h: 2, q: 1, 8: 1 / 2, 16: 1 / 4, 32: 1 / 8 };
const pitch = (n) => ({ midi: STEP[n.letter] + n.accidental + 12 * (n.octave + 1), line: LETTERS.indexOf(n.letter) + 7 * n.octave });

// The staves as printed, each a list of { bar, at, beats, notes, sounds, mark }.
function printed(q) {
  const systems = N.staffSpecs(q.prompt);
  const [beats, unit] = systems[0].staves[0].timeSignature.split("/").map(Number);
  const barBeats = (beats * 4) / unit;
  const parts = systems[0].staves.map((s) => ({ name: s.name, events: [] }));
  let first = 0;
  systems.forEach(({ staves }) => {
    staves.forEach((stave, i) => {
      let at = 0, bar = first;
      stave.notes.forEach((column, c) => {
        const heads = [column].flat();
        const alone = (!c || stave.barlines.includes(c - 1)) && (c === stave.notes.length - 1 || stave.barlines.includes(c));
        const long = heads[0].rest && heads[0].duration === "w" && alone ? barBeats : LENGTH[heads[0].duration] * (2 - 0.5 ** (heads[0].dots || 0));
        const notes = heads[0].rest ? [] : heads.map(pitch);
        const [semis, lines] = MOVES[stave.name] || [0, 0];
        parts[i].events.push({ bar, at: bar * barBeats + at, beats: long, notes, sounds: notes.map((n) => ({ midi: n.midi + semis, line: n.line + lines })), mark: !!heads[0].mark, letter: heads[0].letter });
        at += long;
        if (stave.barlines.includes(c)) { expect(at, `${stave.name} bar ${bar + 1}`).toBeCloseTo(barBeats); at = 0; bar += 1; }
      });
    });
    first += staves[0].barlines.length + 1;
  });
  return { parts, barBeats, beats, unit };
}
const beatOf = ({ beats, unit }) => (beats > 3 && beats % 3 === 0 ? 12 : 4) / unit;
const inBar = (part, bar) => part.events.filter((e) => e.bar === bar);
const partNamed = (score, name) => {
  const found = score.parts.filter((p) => p.name.toLowerCase() === name.toLowerCase());
  expect(found, name).toHaveLength(1);
  return found[0];
};
const numberIn = (text, word) => Number(new RegExp(`${word} (\\d+)`, "i").exec(text)[1]) - 1;
const SIZES = { "minor 2nd": [1, 1], "major 2nd": [1, 2], "minor 3rd": [2, 3], "major 3rd": [2, 4], "perfect 4th": [3, 5], "perfect 5th": [4, 7], "minor 6th": [5, 8], "major 6th": [5, 9],
  "minor 7th": [6, 10], "major 7th": [6, 11], "perfect octave": [7, 12], "augmented 2nd": [1, 3], "augmented 4th": [3, 6], "diminished 5th": [4, 6], "diminished 7th": [6, 9], "augmented 5th": [4, 8],
  "diminished 4th": [3, 4], "augmented 6th": [5, 10], "diminished 3rd": [2, 2], "augmented 3rd": [2, 5], "diminished 6th": [5, 7], "augmented unison": [0, 1], "augmented octave": [7, 13], "diminished octave": [7, 11], "augmented 7th": [6, 12] };
function isInterval(name, a, b) {
  const octaves = Math.floor(Math.abs(a.line - b.line) / 7);
  const size = SIZES[name.replace("compound ", "")];
  const [low, high] = a.line < b.line || (a.line === b.line && a.midi < b.midi) ? [a, b] : [b, a];
  if (!size) return null;
  const extra = name.startsWith("compound ") || octaves > 1 ? octaves - (size[0] === 7 ? 1 : 0) : 0;
  return high.line - low.line === size[0] + 7 * extra && high.midi - low.midi === size[1] + 12 * extra;
}
const NATURAL = /^([A-G])([♭♯]?)/u;
const pc = (name) => { const [, l, s] = NATURAL.exec(name); return (STEP[l] + (s === "♯" ? 1 : s === "♭" ? -1 : 0) + 12) % 12; };
const SCALE = { major: [0, 2, 4, 5, 7, 9, 11], minor: [0, 2, 3, 5, 7, 8, 9, 10, 11] };
const heard = (score, from, to) => score.parts.flatMap((p) => p.events.filter((e) => e.at < to - 1e-9 && e.at + e.beats > from + 1e-9).flatMap((e) => e.sounds));
const plain = (html) => N.plainText(html, true).replace(/\s+/g, " ");
// How a listener would know a figure again: its rhythm, and whether it rises or falls.
const shapeOf = (list) => list.slice(1).map((e, i) => `${list[i].beats}:${Math.sign(e.notes[0].line - list[i].notes[0].line)}`).join();

const CHECKS = {
  "interval-between": (score, p, choice) => { const [a, b] = score.parts.flatMap((x) => x.events.filter((e) => e.mark)); return isInterval(choice, a.sounds[0], b.sounds[0]); },
  "interval-melodic": (score, p, choice) => { const [a, b] = score.parts.flatMap((x) => x.events.filter((e) => e.mark)); return isInterval(choice, a.notes[0], b.notes[0]); },
  "sounds-as": (score, p, choice) => {
    const [, name] = /does (?:the )?(.+?) sound/.exec(plain(p.prompt));
    const notes = inBar(partNamed(score, name), numberIn(p.prompt, "bar")).filter((e) => e.notes.length);
    const asked = notes.at(/its first note/.test(p.prompt) ? 0 : -1);
    const [, letter, sign, octave] = /^([A-G])(\S*?)(\d)$/u.exec(choice);
    const shift = { "": 0, "♯": 1, "♭": -1, "𝄪": 2, "𝄫": -2 }[sign];
    return STEP[letter] + shift + 12 * (Number(octave) + 1) === asked.sounds[0].midi && LETTERS.indexOf(letter) + 7 * octave === asked.sounds[0].line;
  },
  key: (score, p, choice) => {
    const [, a, b] = /bars (\d+) and (\d+)/.exec(p.prompt).map(Number);
    const tonic = pc(choice), notes = new Set(heard(score, (a - 1) * score.barBeats, b * score.barBeats).map((n) => n.midi % 12));
    const scale = SCALE[choice.split(" ")[1]].map((x) => (x + tonic) % 12);
    return [...notes].every((n) => scale.includes(n)) && notes.has((tonic + 11) % 12) && notes.has((tonic + 5) % 12);
  },
  chord: (score, p, choice) => {
    const text = plain(p.prompt);
    const [, tonicName, mode] = /in ([A-G][♭♯]?) (major|minor)/u.exec(text);
    const [, beat, bar] = /beat (\S+) of bar (\d+)/.exec(text).map(Number);
    const [, numeral, sign, seventh, position] = /^([ivIV]+)([°ø]?)(7?)([bcd]?)$/u.exec(choice);
    const degree = ["i", "ii", "iii", "iv", "v", "vi", "vii"].indexOf(numeral.toLowerCase());
    const steps = mode === "major" ? [0, 2, 4, 5, 7, 9, 11] : [0, 2, 3, 5, 7, 8, degree === 6 ? 11 : 10];
    const third = numeral === numeral.toUpperCase() ? 4 : 3, fifth = sign ? 6 : 7;
    const chord = [0, third, fifth, ...(seventh ? [10] : [])].map((x) => (x + steps[degree] + pc(tonicName)) % 12);
    const length = beatOf(score);
    const at = (bar - 1) * score.barBeats + (beat - 1) * length;
    const struck = heard(score, at, at + 1e-3).map((n) => n.midi);
    const sounding = new Set(heard(score, at, at + length).map((n) => n.midi % 12));
    return struck.every((n) => chord.includes(n % 12)) && [chord[0], chord[1]].every((n) => sounding.has(n))
      && chord["_bcd".indexOf(position || "_")] === Math.min(...struck) % 12;
  },
  doubling: (score, p, choice) => {
    const [, b, a] = /does (?:the )?(.+?) double (?:the )?(.+), playing/.exec(plain(p.prompt));
    const tune = inBar(partNamed(score, a), numberIn(choice, "Bar")).filter((e) => e.notes.length);
    // A bar with the tune among other notes would be a fair answer too.
    return tune.length > 0 && tune.every((e) => partNamed(score, b).events.some((f) => f.at <= e.at && f.at + f.beats > e.at && f.sounds.some((n) => (n.midi - e.sounds[0].midi) % 12 === 0)));
  },
  "extreme-part": (score, p, choice) => {
    const way = /highest/.test(p.prompt) ? 1 : -1, bar = numberIn(p.prompt, "bar");
    const reach = (part) => Math.max(...inBar(part, bar).flatMap((e) => e.sounds.map((n) => way * n.midi)));
    const top = reach(partNamed(score, choice));
    // A stave for cellos and basses sounds an octave lower as well as where it is written.
    if (way < 0 && score.parts.some((x) => x.name === "cello and double bass" && inBar(x, bar).some((e) => e.notes.length))) return false;
    return score.parts.every((x) => x.name === partNamed(score, choice).name || reach(x) < top);
  },
  crossing: (score, p, choice) => {
    const [, lower, upper] = /does (?:the )?(.+) go above (?:the )?(.+)\?/.exec(plain(p.prompt));
    const [b, a] = [lower, upper].map((x) => inBar(partNamed(score, x), numberIn(choice, "Bar")));
    return a.some((e) => b.some((f) => f.at < e.at + e.beats && e.at < f.at + f.beats && f.sounds.some((n) => e.sounds.some((m) => n.midi > m.midi))));
  },
  imitation: (score, p, choice) => {
    const [, name, beat, bar] = /(?:The )?(.+) has a figure that starts on beat (\S+) of bar (\d+)/i.exec(plain(p.prompt));
    const length = beatOf(score);
    const { events } = partNamed(score, name);
    const from = events.findIndex((e) => Math.abs(e.at - ((bar - 1) * score.barBeats + (beat - 1) * length)) < 1e-6);
    const figure = shapeOf(events.slice(from, from + 3));
    const other = partNamed(score, /does (?:the )?(.+) begin/.exec(plain(p.prompt))[1]).events;
    return other.some((e, i) => e.bar === numberIn(choice, "Bar") && other.slice(i, i + 3).length === 3 && other.slice(i, i + 3).every((x) => x.notes.length) && shapeOf(other.slice(i, i + 3)) === figure);
  },
  "same-rhythm": (score, p, choice) => {
    const [, name, bar] = /Look at (?:the )?(.+) in bar (\d+)/.exec(plain(p.prompt));
    const rhythm = (n) => inBar(partNamed(score, name), n).map((e) => `${e.beats}${e.notes.length ? "" : "r"}`).join();
    return rhythm(bar - 1) === rhythm(numberIn(choice, "Bar"));
  },
};

describe.each(GRADES)("a Grade %i set on a score", (grade) => {
  const draws = Array.from({ length: 150 }, (_, i) => generator.scoreQuestion(rng.create(`score-${grade}-${i}`), grade));

  it("has one right answer to each part, by the notes printed", () => {
    const seen = new Set();
    const wrong = [];
    draws.forEach((q) => {
      const score = printed(q);
      q.extract.parts.filter((p) => p.kind !== "composer").forEach((p) => {
        seen.add(p.kind);
        const right = p.choices.filter((c) => CHECKS[p.kind](score, p, c));
        if (right.join() !== p.answer) wrong.push(`${q.meta.excerpt}: ${plain(p.prompt)} ${p.choices.join(" / ")}: ${p.answer}, not ${right.join(" or ") || "any"}`);
      });
    });
    expect(wrong).toEqual([]);
    expect([...seen].sort()).toEqual(Object.keys(CHECKS).sort());
  });

  it("prints no more staves than the grade allows, and names every one", () => {
    draws.forEach((q) => N.staffSpecs(q.prompt).forEach(({ staves }) => {
      expect(staves.length).toBeLessThanOrEqual(STAVES[grade]);
      const names = staves.map((s) => s.name);
      expect(names.every(Boolean) && new Set(names).size === names.length, names.join()).toBe(true);
    }));
  });

  it("ends with a question that is not marked, and says so", () => {
    draws.forEach(({ extract }) => {
      expect(extract.review.items.length).toBeGreaterThan(1);
      expect(extract.review.intro).toContain("isn't marked");
      expect(extract.review).not.toHaveProperty("answer");
    });
  });

  it("does not ask in one part what another gives away", () => {
    draws.forEach(({ extract: { parts } }) => {
      expect(parts.filter((p) => p.kind === "extreme-part" || p.kind === "crossing").length).toBeLessThan(2);
      expect(parts.filter((p) => p.kind === "key" || p.kind === "chord").length).toBeLessThan(2);
      expect(parts.filter((p) => /marked \*/.test(p.prompt)).length).toBeLessThan(2);
    });
  });
});

it("offers no composer who is never the answer", () => {
  const answers = new Set(SCORES.filter((s) => s.evidence).map((s) => `${s.composer} (${s.period})`));
  GRADES.flatMap((grade) => Array.from({ length: 150 }, (_, i) => generator.scoreQuestion(rng.create(`composer-${grade}-${i}`), grade)))
    .flatMap((q) => q.extract.parts.filter((p) => p.kind === "composer").flatMap((p) => p.choices))
    .forEach((c) => expect([...answers]).toContain(c));
});

it("has no composer who is the answer too often to be worth guessing", () => {
  GRADES.forEach((grade) => {
    const answers = Array.from({ length: 400 }, (_, i) => generator.scoreQuestion(rng.create(`guess-${grade}-${i}`), grade))
      .flatMap((q) => q.extract.parts.filter((p) => p.kind === "composer").map((p) => p.answer));
    const counts = answers.reduce((m, a) => m.set(a, (m.get(a) || 0) + 1), new Map());
    expect(answers.length).toBeGreaterThan(40);
    expect(Math.max(...counts.values()) / answers.length, `Grade ${grade}: ${JSON.stringify([...counts])}`).toBeLessThan(0.55);
  });
});

it("a session has no two sets on one work", () => {
  GRADES.forEach((grade) => {
    const unit = session.unitFor(content, { topicId: `g${grade}-score`, objectiveId: `analysis.score.g${grade}` });
    const works = session.buildSingle([unit], rng.create(`works-${grade}`), 10).map(({ q }) => q.meta.work);
    expect(new Set(works).size).toBe(works.length);
  });
});

describe("the score passages", () => {
  it("have an id each, and a source of the edition named", () => {
    expect(new Set(SCORES.map((s) => s.id)).size).toBe(SCORES.length);
    SCORES.forEach((s) => expect(s.source).toMatch(s.corpus ? /^https:\/\/github\.com\/OpenScore\/(Lieder|StringQuartets)\/tree\/[0-9a-f]{40}\/scores\// : /^https:\/\/www\.mutopiaproject\.org\/ftp\//));
  });

  it("give a tempo in words, if any", () => {
    SCORES.forEach((s) => expect(s.tempo, s.id).not.toMatch(/[\ue000-\uf8ff=]|^(rall|rit|accel)/i));
  });

  it("have a twentieth-century composer to name, whose passages keep to no one key", () => {
    const draws = Array.from({ length: 400 }, (_, i) => generator.scoreQuestion(rng.create(`modern-${i}`), 6));
    const modern = draws.filter((q) => q.extract.parts.some((p) => p.answer.endsWith("(Twentieth century)")));
    expect(modern.length).toBeGreaterThan(2);
    modern.forEach((q) => {
      const score = printed(q);
      const bars = Math.max(...score.parts[0].events.map((e) => e.bar));
      for (let bar = 0; bar < bars; bar++) {
        const notes = heard(score, bar * score.barBeats, (bar + 2) * score.barBeats).map((n) => n.midi % 12);
        const fits = Object.values(SCALE).some((scale) => Array.from({ length: 12 }, (_, t) => scale.map((x) => (x + t) % 12)).some((s) => notes.every((n) => s.includes(n))));
        expect(fits, `${q.meta.excerpt} bar ${bar + 1}`).toBe(false);
      }
    });
  });
});

it("a move to an unrelated key offers no key that is closely related, or that shares the V7 printed", () => {
  const r = rng.create("unrelated");
  for (let i = 0; i < 200; i++) {
    const q = modulation.unrelatedQuestion(r);
    const near = modulation.relatedKeys({ key: q.meta.key, mode: q.meta.mode }).map((k) => k.label);
    q.choices.forEach((c) => expect(near).not.toContain(c));
    expect(q.choices.filter((c) => c.split(" ")[0] === q.answer.split(" ")[0])).toEqual([q.answer]);
  }
});
