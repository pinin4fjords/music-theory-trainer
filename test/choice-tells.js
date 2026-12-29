// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
// No question may be answered without the skill it tests: by comparing the choices
// with each other (the one the wrong answers were altered from, the plainest, or
// the one that repeats itself), or from habit, by the choices that are usually
// or never right.
import { describe, it, expect } from "vitest";
import excerpts from "../src/content/aural/excerpts.js";
import RM from "../src/rhythm-model.js";
import { entryFor } from "./choice-checks.js";
import { answerable, families } from "./question-families.js";

const { content, rng, notation: N } = globalThis.MTT;
export const plain = (s) => N.plainText(s, true).replace(/&nbsp;/g, " ");

// A choice as a list of parts: its words, or what its stave shows in order.
function partsOf(choice) {
  if (!N.isStaffHTML(choice)) return plain(choice).split(/[\s,|:-]+/).filter(Boolean);
  return N.staffSpecs(choice).flatMap((spec) => {
    const joined = RM.joinSet(spec.beams || []);
    const { notes = [], signature = [], tuplets = [], clef, timeSignature } = spec;
    return [clef, timeSignature, ...notes.map((n, i) => JSON.stringify([n, joined.has(i)])),
      ...signature.map((n) => JSON.stringify(n)), ...tuplets.map(String)];
  });
}

// How many parts to add, drop or change to turn one list into the other.
function distance(a, b) {
  let row = Array.from({ length: b.length + 1 }, (_, j) => j);
  a.forEach((x, i) => {
    const next = [i + 1];
    b.forEach((y, j) => next.push(Math.min(row[j + 1] + 1, next[j] + 1, row[j] + (x === y ? 0 : 1))));
    row = next;
  });
  return row[b.length];
}

const likeness = (parts) => parts.map((a) => -parts.reduce((sum, b) => sum + distance(a, b), 0));
const kinds = (parts) => parts.map((a) => new Set(a).size);
const size = (parts) => parts.map((a) => a.length);
const fewest = (score) => (parts, list) => score(parts, list).map((x) => -x);

// How many sharps and flats a choice shows.
const signs = (parts, list) => list.map((c) => (N.isStaffHTML(c)
  ? N.staffSpecs(c).flatMap(({ notes = [], signature = [] }) => [...notes, ...signature]).filter((n) => n.accidental).length
  : (plain(c).match(/[♯♭]/gu) || []).length));

// Adds up `count(notes, beams)` over the staves of each choice, 0 for one in words.
const onStaves = (count) => (parts, list) => list.map((c) => (!N.isStaffHTML(c) ? 0
  : N.staffSpecs(c).reduce((sum, { notes = [], beams = [] }) => sum + count(notes, beams), 0)));
// How many notes with flags a choice leaves unbeamed.
export const flagged = onStaves((notes, beams) => {
  const joins = RM.joinSet(beams);
  return notes.filter((n, i) => n.duration && RM.beamable(n) && !joins.has(i) && !joins.has(i - 1)).length;
});
export const joined = onStaves((notes, beams) => RM.joinSet(beams).size);
export const beamed = onStaves((notes, beams) => beams.length);

// Whether a choice is a bar that fills its own time signature.
const fills = (parts, list) => list.map((c) => {
  const [spec] = N.isStaffHTML(c) ? N.staffSpecs(c) : [];
  if (!spec?.timeSignature || !spec.notes || spec.barlines?.length) return 0;
  const ticks = spec.notes.map((n) => RM.valueTicks(n.duration, n.dots || 0));
  (spec.tuplets || []).forEach(([from, to, time]) => { for (let i = from; i <= to; i++) ticks[i] *= time / (to - from + 1); });
  return Math.abs(ticks.reduce((a, b) => a + b, 0) - RM.metre(spec.timeSignature).bar) < 1e-6 ? 1 : 0;
});

// Whether a choice has its beams over the same notes as the bar the question prints.
const beamsOf = (html) => N.staffSpecs(html).map(({ beams = [] }) => beams.join(" ")).join();
const beamedAsPrinted = (parts, list, prompt) => list.map((c) => (N.isStaffHTML(c) && beamsOf(c) === beamsOf(prompt) ? 1 : 0));

export const BEAM_TELLS = {
  "fewest flags": fewest(flagged),
  "most flags": flagged,
  "fewest notes joined": fewest(joined),
  "most notes joined": joined,
  "fewest beams": fewest(beamed),
  "most beams": beamed,
  "beamed most like the others": (parts, list) => {
    const counts = [flagged, joined, beamed].map((count) => count(parts, list));
    return list.map((_, i) => counts.reduce((sum, of) => sum + of.filter((n) => n === of[i]).length, 0));
  },
};

// Each scores the choices; a learner would pick the highest, or guess among equals.
const TELLS = {
  "most like the others": likeness,
  "least like the others": fewest(likeness),
  "fewest kinds of part": fewest(kinds),
  "most kinds of part": kinds,
  "fewest parts": fewest(size),
  "most parts": size,
  "fewest sharps and flats": fewest(signs),
  "most sharps and flats": signs,
  "letters a 3rd apart": (parts, list) => list.map((c) => {
    const letters = /^([A-G][♯♭]?-){2}[A-G][♯♭]?$/u.test(plain(c)) ? plain(c).split("-").map((n) => "CDEFGAB".indexOf(n[0])) : [];
    return letters.length && letters.slice(1).every((x, i) => (x - letters[i] + 7) % 7 === 2) ? 1 : 0;
  }),
  "as many sharps and flats as the others": (parts, list) => signs(parts, list).map((n, _, all) => all.filter((x) => x === n).length),
  ...BEAM_TELLS,
  "beamed as printed": beamedAsPrinted,
  "a bar that fills its time signature": fills,
  "both bars the same": (parts, list) => list.map((c) => {
    const bars = plain(c).replace(/^\S+:/, "").split("|").map((b) => b.trim());
    return bars.length === 2 && bars[0] === bars[1] ? 1 : 0;
  }),
};

// Questions worded alike are judged together, whatever term, key or number they ask about.
const without = (text, names) => names.reduce((rest, name) => rest.split(name).join(""), text);
const wording = (q, p) => (q.meta?.examForm || without(plain(p.prompt.replace(/<staff-|<(b|i|strong)>.*?<\/\1>/g, "")), q.meta?.about || [])
  .replace(/\([A-Z][a-z]+\.\)/, "").replace(/[A-G][♯♭]?(?![a-z])|\d+/gu, "").replace(/\ban\b/g, "a").replace(/\s+/g, " ").slice(0, 40));

// A part of an extract, by its topic, whether its answers are numbers, and whether the
// set says the music is real, since each tells a learner what to expect.
const partName = (q, p) => `${p.kind}${p.choices.every((c) => /^\d+$/.test(c)) ? " number" : ""}${q.meta.excerpt ? ", real music" : ""}`;

// What picking the choice that scores highest earns, guessing among equals.
export function earned(scores, choices, answer) {
  const best = choices.filter((_, k) => scores[k] === Math.max(...scores));
  return best.includes(answer) ? 1 / best.length : 0;
}

const HABIT = "habit";
const WHOLE_SET = "the set offered";
// Draws are made a batch at a time until every question an objective asks is clearly
// over or under the limit on every count, or there have been MOST_DRAWS.
const BATCH = 400;
const MOST_DRAWS = 4000;
// Extracts are slow to draw, and nearly always have some question close to its limit.
const MOST_EXTRACTS = 2400;
const ENOUGH = 60;
// A question asked less often than this is not waited for.
const RARE = 1 / 100;
// A shortcut wins well over half as often again as a guess. Of two choices, a guess
// is right half the time, so habit is held closer.
const limitOf = (tell, chance) => ((tell === HABIT || tell === WHOLE_SET) && chance === 1 / 2 ? 1.3 : 1.6) * chance;
// How far a share of `n` questions may be out by luck.
const luck = (share, n) => 2 * Math.sqrt((share * (1 - share)) / n);

// What a learner scores on `asked` questions, each { choices, answer, about }, by
// picking the choice that has most often been right when offered. Each half of the
// questions is answered from what the other half taught. A choice met too seldom to
// remember teaches nothing, nor does one that goes with one question of several,
// or is right for only one, since knowing it is knowing the answer to that question.
const MET = 1 / 20;
function habitScore(asked) {
  const several = new Set(asked.map((q) => q.about)).size > 1;
  const halves = [0, 1].map((half) => asked.filter((_, i) => i % 2 === half));
  return halves.reduce((total, taught, half) => {
    const seen = new Map();
    taught.forEach(({ choices, answer, about }) => choices.forEach((c) => {
      if (!seen.has(c)) seen.set(c, { right: 0, offered: 0, about: new Set(), rightFor: new Set() });
      const s = seen.get(c);
      s.right += Number(c === answer);
      s.offered += 1;
      s.about.add(about);
      if (c === answer) s.rightFor.add(about);
    }));
    return total + halves[1 - half].reduce((sum, { choices, answer }) => {
      const rates = choices.map((c) => {
        const s = seen.get(c);
        return !s || s.offered < MET * taught.length || (several && (s.about.size === 1 || s.rightFor.size === 1)) ? 1 / choices.length : (s.right + 1) / (s.offered + choices.length);
      });
      return sum + earned(rates, choices, answer);
    }, 0);
  }, 0);
}
// The same from remembering which answer goes with each set of choices, as a wrong
// answer made from the right one can show which it is. A set that goes with one
// question of several is not counted, since knowing it is knowing the question.
const SET_MET = 4;
function setScore(asked) {
  const several = new Set(asked.map((q) => q.about)).size > 1;
  const setOf = ({ choices }) => [...choices].sort().join("|");
  const halves = [0, 1].map((half) => asked.filter((_, i) => i % 2 === half));
  return halves.reduce((total, taught, half) => {
    const seen = new Map();
    taught.forEach((q) => {
      const set = setOf(q);
      if (!seen.has(set)) seen.set(set, { met: 0, about: new Set(), right: new Map() });
      const s = seen.get(set);
      s.met += 1;
      s.about.add(q.about);
      s.right.set(q.answer, (s.right.get(q.answer) || 0) + 1);
    });
    return total + halves[1 - half].reduce((sum, q) => {
      const s = seen.get(setOf(q));
      const known = s && s.met >= SET_MET && !(several && s.about.size === 1);
      return sum + earned(q.choices.map((c) => (known && s.right.get(c)) || 0), q.choices, q.answer);
    }, 0);
  }, 0);
}
// The answers most often right, to show what the habit is.
function commonest(asked) {
  const count = new Map();
  asked.forEach(({ answer }) => count.set(answer, (count.get(answer) || 0) + 1));
  return [...count].sort((x, y) => y[1] - x[1]).slice(0, 3).map(([c, n]) => `${plain(c)} ${n}`).join(", ");
}

// Questions whose answers the syllabus or the music makes few or uneven, by the start
// of the topic and of the wording, with the most that a shortcut may score.
const FEW_ANSWERS = [
  ["keys.", "signature-choice", 0.65, "the skill is also how a signature is written, and one badly written is never right"],
  ["harmony.tonic-triad.identify", "Which three notes form", 0.55, "the skill is to stack 3rds with the key's own signs, and where those are few a wrong triad that keeps the stack adds some"],
  ["rhythm.metre.", "simple-compound", 0.55, "the skill is to split each beat as the printed bar does and to fill the new one, and a slip in either is wrong for only one of the two"],
  ["rhythm.metre.irregular", "Which of these is a", 1, "the skill is knowing which time signatures are irregular"],
  ["analysis.extract.g5", "highest number, real music", 0.55, "few real pieces fit the grade, so the same bars come round again"],
  ["analysis.extract.g5", "instrument", 0.55, "the skill is knowing how high and low each instrument plays, and those in the middle can play most piano parts"],
  ["analysis.score.", "sounds-as", 0.8, "real horn and clarinet parts keep to a few notes, so the same ones come round again"],
  ["analysis.score.", "key", 0.65, "few real passages stay clearly in one key, so the same ones come round again"],
  ["analysis.score.", "chord", 0.65, "dominant 7ths are mostly in root position or first inversion"],
  ["analysis.score.", "", 0.6, "real music favours some answers, such as the violin for the highest part"],
  ["terminology.instruments-voices", "Which of these is a instrument", 1, "the skill is knowing which instruments transpose"],
  ["terminology.instruments-voices", "Which of these instruments regularly", 1, "the skill is knowing which instruments use the tenor clef"],
  ["terminology.instruments-voices", "Which of these instruments normally", 1, "the skill is knowing which instruments read two staves"],
  ["terminology.instruments.passage", "This passage is for the . The is a", 0.65, "the skill is knowing which of a family sound highest and lowest, so the rest are never right"],
  ["terminology.terms", "Which of these is the", 0.6, "the skill is to put the terms in order, so the same ones are always the slowest or the loudest"],
  ["aural-features.describe-multiple.g8", "Texture", 0.8, "most of the music has a melody with chords"],
];
const allowed = (id, name) => (entryFor(FEW_ANSWERS, id, name) || [])[2];

// What each shortcut scores on a group of questions worded alike, with its limit.
function scoresOf(id, name, { asked, chance, won }) {
  return Object.entries({ ...won, [HABIT]: habitScore(asked), [WHOLE_SET]: setScore(asked) }).map(([tell, n]) => {
    const share = n / asked.length;
    return { tell, share, limit: allowed(id, name) || limitOf(tell, chance / asked.length), margin: luck(share, asked.length) };
  });
}
const isOver = ({ share, limit, margin }) => share > limit + margin;
const isClear = ({ share, limit, margin }) => limit === 1 || Math.abs(share - limit) > margin;
// A question with one possible answer is a fact to learn, whatever is beside it.
const hasAnswers = ({ asked }) => new Set(asked.map((q) => q.answer)).size > 1;

function addDraw(groups, q) {
  for (const p of answerable(q)) {
    if (!p.choices) continue;
    const group = (groups[p.kind ? partName(q, p) : wording(q, p)] ||= { asked: [], chance: 0, won: {}, example: p.choices.map(plain).join(" / ") });
    group.asked.push({ choices: p.choices, answer: p.answer, about: plain(p.prompt.split('<div class="staff-wrap">')[0]) });
    group.chance += 1 / p.choices.length;
    if (p.choices.length < 3) continue;
    const parts = p.choices.map(partsOf);
    for (const [tell, score] of Object.entries(TELLS)) {
      group.won[tell] = (group.won[tell] || 0) + earned(score(parts, p.choices, p.prompt), p.choices, p.answer);
    }
  }
}

// Extracts take most of the time, so they are tested in files of their own, which
// run side by side.
function groupOf(id) {
  if (!id.startsWith("analysis.extract")) return "skills";
  return Number(id.match(/\.g(\d)/)[1]) <= 3 ? "extracts to Grade 3" : "extracts from Grade 4";
}

// Defines a test for each objective in one group.
export const testTells = (name) => describe("a choice that gives itself away", async () => {
  await excerpts.load();
  const cases = families(content.grades.concat(content.auralGrades)).filter((f) => groupOf(f.id) === name);
  it.each(cases.map((f) => [f.id, f.topic]))("is not reliably the answer: %s", (id, topic) => {
    const r = rng.create("choice-tells");
    const groups = {};
    const most = id.startsWith("analysis.extract") ? MOST_EXTRACTS : MOST_DRAWS;
    let drawn = 0;
    const isUnclear = ([name, g]) => hasAnswers(g) && g.asked.length >= RARE * drawn
      && (g.asked.length < ENOUGH || !scoresOf(id, name, g).every(isClear));
    do {
      for (let i = 0; i < BATCH; i++) addDraw(groups, topic.questions.forObjective(id, r));
      drawn += BATCH;
    } while (drawn < most && Object.entries(groups).some(isUnclear));
    const shortcuts = Object.entries(groups).filter(([, g]) => hasAnswers(g) && g.asked.length >= ENOUGH).flatMap(([name, g]) => {
      const percent = (share) => `${Math.round(100 * share)}%`;
      return scoresOf(id, name, g).filter(isOver).map(({ tell, share }) => `${tell === HABIT ? `${HABIT} (${commonest(g.asked)})` : tell}: ${name}: `
        + `${percent(share)} of ${g.asked.length}, by chance ${percent(g.chance / g.asked.length)}: ${g.example}`);
    });
    expect(shortcuts).toEqual([]);
  });
});
