// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* Chooses the score passages the app prints from every printable one, and writes
 * src/content/data/scores.js.
 *   node scripts/choose-scores.mjs candidates.json
 * (the candidates come from scripts/excerpts/score_extracts.py). A passage needs no
 * note beyond the ledger lines the app uses, no crowded bars and no horn in the bass clef,
 * which older scores write an octave too low. Of those, each work (or, for OpenScore, each
 * composer) gives the few whose questions add most to the answers the others have, none
 * overlapping.
 */
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import curriculum from "../src/core/curriculum-manifest.js";
import rngApi from "../src/core/rng.js";
import reading from "../src/content/score-reading.js";
import analysis from "../src/content/generators/score-analysis.js";
import { slug } from "./slug.mjs";
import realMusic from "../src/content/real-music.js";

const OUT = fileURLToPath(new URL("../src/content/data/scores.js", import.meta.url));
const EACH = { quartet: 2, piano: 4, song: 4, orchestra: 6 };
const PLACES = new Set(curriculum.WRITTEN_SCOPE[6].pitches);
const MOST_NOTES = { 2: 14, 3: 12, 4: 10 };
const FEWEST_KINDS = 4;
const SCARCE = { imitation: 8, chord: 4, key: 4, "sounds-as": 4, doubling: 3 }; // what a passage is worth having for
// OpenScore has hundreds of works, so there the limit is for each composer, and higher for
// those of the twentieth century, whose music the others lack.
const EACH_COMPOSER = { quartet: 4, song: 2 };
const EACH_MODERN = 10;
const METRES = new Set(curriculum.WRITTEN_SCOPE[6].timeSignatures);
const MOST_COMPARED = 200; // passages of one group
const MOST_SHARED = 2; // bars that a passage may have in common with one already chosen

function suits(score) {
  const sounding = score.parts.filter((p) => p.line.some((e) => e.notes.length));
  return METRES.has(score.metre) && score.parts.every((p) => p.instrument && !(p.instrument.name === "horn" && p.clef === "bass")) && sounding.length >= Math.min(4, score.parts.length)
    && score.parts.every((p) => p.line.length / score.bars <= (MOST_NOTES[score.parts.length] || 8)
      && p.line.every((e) => e.duration !== "32" && e.duration !== "breve" && e.notes.every((n) => PLACES.has(`${p.clef} ${n.letter}${n.octave}`))));
}

const idOf = (c) => `${slug(c.composer)}-${slug(c.work)}-${c.first}`;
// A passage in use stays, as a learner's missed questions name it.
await realMusic.load(); // which the composer questions also read
const inUse = new Set(realMusic.data().scores.SCORES.map((s) => s.id));
const candidates = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
/** The group of passages one is chosen from, how many the group gives, and whether each must be from another work. */
function limitsOf(c) {
  if (!c.corpus) return { group: c.work, most: EACH[c.kind], onePerWork: false };
  if (c.evidence) return { group: `${c.kind} ${c.composer}`, most: EACH_MODERN, onePerWork: false };
  return { group: `${c.kind} ${c.composer}`, most: EACH_COMPOSER[c.kind], onePerWork: true };
}
const groupOf = (c) => limitsOf(c).group;
const isApart = (a, b) => a.work !== b.work || (!limitsOf(a).onePerWork && Math.abs(a.first - b.first) >= 8);
// Two editions may name one work differently, so its bars are compared by the notes of the top stave.
const barsOf = (c) => c.staves[0].music.split(" | ").map((bar) => bar.replace(/[^A-Grwhq0-9#b/ +]/g, "")).filter((bar) => bar.split(" ").length > 2);
const barsChosen = new Set();
const isRepeat = (c) => c.corpus && barsOf(c).filter((bar) => barsChosen.has(`${c.composer} ${bar}`)).length > MOST_SHARED;
const suitable = new Map();
for (const c of candidates) if (suits(reading.read(c))) suitable.set(groupOf(c), [...(suitable.get(groupOf(c)) || []), c]);
const works = new Map();
for (const c of [...suitable.values()].flatMap((list) => list.filter((c, i) => i % Math.ceil(list.length / MOST_COMPARED) === 0 || inUse.has(idOf(c))))) {
  const score = analysis.printed(reading.read(c));
  const parts = [1, 2, 3].flatMap((k) => analysis.partsFor(rngApi.create(`${c.work}|${c.first}|${k}`), score, 8));
  const kinds = new Set(parts.map((p) => p.kind));
  const answers = new Map(parts.map((p) => [`${p.kind}|${p.answer}`, p.kind]));
  const wasted = c.corpus && c.evidence && !kinds.has("composer"); // too close to one key for its question
  if ((kinds.size >= FEWEST_KINDS && !wasted) || inUse.has(idOf(c))) works.set(groupOf(c), [...(works.get(groupOf(c)) || []), { c, answers }]);
}
const chosen = [];
const seen = new Map(); // how many of the passages chosen so far have each answer
for (const [, list] of works) {
  const taken = [];
  const take = ({ c, answers }) => {
    answers.forEach((_, a) => seen.set(a, (seen.get(a) || 0) + 1));
    barsOf(c).forEach((bar) => barsChosen.add(`${c.composer} ${bar}`));
    taken.push(c);
  };
  list.filter(({ c }) => inUse.has(idOf(c))).forEach(take);
  const worth = ({ answers }) => [...answers].reduce((t, [a, kind]) => t + (SCARCE[kind] || 1) / (1 + (seen.get(a) || 0)), 0);
  while (taken.length < limitsOf(list[0].c).most) {
    const free = list.filter(({ c }) => taken.every((t) => isApart(t, c)) && !isRepeat(c));
    if (!free.length) break;
    take(free.reduce((a, b) => (worth(b) > worth(a) + 1e-9 ? b : a)));
  }
  chosen.push(...taken.sort((a, b) => (a.work === b.work ? a.first - b.first : 0)));
}
const scores = chosen.map(({ ly: _ly, ...c }) => ({ id: idOf(c), ...c }));
fs.writeFileSync(OUT, `// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* content/data/scores.js - passages of real scores, generated by scripts/choose-scores.mjs;
 * do not edit by hand. From Mutopia Project and OpenScore editions dedicated to the public
 * domain (CC0 1.0), named in each \`source\`. content/score-reading.js reads the notation. */

const SCORES = [
${scores.map((s) => JSON.stringify(s)).join(",\n")},
];

const api = { SCORES };

export default api;
`);
const tally = (of) => scores.reduce((t, s) => ({ ...t, [of(s)]: (t[of(s)] || 0) + 1 }), {});
console.log(`${scores.length} passages, ${Math.round(fs.statSync(OUT).size / 1024)} KB`, tally((s) => s.kind), tally((s) => s.period));
