/* Chooses the passages that written extracts for Grades 1 to 5 print, and writes
 * src/content/data/extracts.js.
 *   node scripts/choose-extracts.mjs lines.json
 * (the candidates come from scripts/excerpts/score_extracts.py lines). Each grade needs so
 * many in each of its metres, keys, clefs and kinds, printed as their edition has them
 * where that can be found. The scarcest need is met first, by the most tuneful passage that
 * brings a composer and a piece the others lack.
 */
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import curriculum from "../src/core/curriculum-manifest.js";
import realMusic from "../src/content/real-music.js";
import real from "../src/content/generators/extract-real.js";

const OUT = fileURLToPath(new URL("../src/content/data/extracts.js", import.meta.url));
const GRADES = [1, 2, 3, 4, 5];
const KINDS = { 1: ["melody"], 2: ["melody"], 3: ["melody"], 4: ["melody", "passage"], 5: ["piano", "passage"] };
const WANTED = { metre: 16, key: 8, clef: 48, instrument: 40, piano: 60 };
const MOST_OF_A_WORK = 2;
const MOST_OF_A_COMPOSER = 30;
const LEAST_TUNEFUL = 0.65;

const slug = (s) => s.toLowerCase().normalize("NFD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const idOf = (ex) => `extract-${slug(ex.composer)}-${slug(ex.work)}-${ex.first}-${ex.staves.length > 1 ? "piano" : ex.part + 1}`;
// Two parts often play one tune, so passages are compared by the steps between their notes.
const shapeOf = (c) => steps(c).join();
const pitches = (c) => c.melody.filter((e) => e.p !== null).map((e) => e.p);
const steps = (c) => pitches(c).slice(1).map((p, i, later) => p - (i ? later[i - 1] : pitches(c)[0]));

/** How like a tune a line is, up to 1: it moves mostly by step, visits several notes and more than
 * one value, seldom repeats a note or a bar, and has few rests. An inner part seldom has the tune. */
function tunefulness(c) {
  const moves = steps(c);
  const share = (test) => moves.filter(test).length / moves.length;
  const values = new Set(c.melody.map((e) => `${e.duration}${e.dots}`)).size;
  const bars = new Set(c.bars.map((bar) => bar.flat().map((e) => `${e.src.p}${e.duration}`).join())).size;
  const resting = c.melody.reduce((t, e) => t + (e.p === null ? e.ticks : 0), 0) / c.melody.reduce((t, e) => t + e.ticks, 0);
  return share((m) => m !== 0) * 0.3 + share((m) => Math.abs(m) > 0 && Math.abs(m) < 3) * 0.2 + Math.min(1, new Set(pitches(c)).size / 8) * 0.15
    + Math.min(1, values / 3) * 0.1 + (bars / c.bars.length) * 0.25 - resting - (c.ex.part ? 0.1 : 0);
}

const clefOf = (c) => c.ex.staves[0].clef;
/** What a passage gives each grade that can read it, as { need: how many are wanted }. */
function needsOf(c) {
  const out = {};
  for (const grade of GRADES) {
    for (const kind of KINDS[grade]) {
      if ((c.ex.staves.length > 1) !== (kind === "piano") || !real.suits(c, grade, kind)) continue;
      const asPrinted = real.asPrinted(c, grade);
      out[`${grade} ${kind} metre ${c.ex.metre}`] = WANTED.metre;
      if (kind === "piano") out[`${grade} piano`] = WANTED.piano;
      if (asPrinted) {
        out[`${grade} ${kind} key ${c.tonic} ${c.mode}`] = WANTED.key;
        if (kind !== "piano") out[`${grade} ${kind} clef ${clefOf(c)}`] = WANTED.clef;
        if (kind === "passage") out[`${grade} instrument ${c.ex.instrument}`] = WANTED.instrument;
      }
    }
  }
  return out;
}

await realMusic.load();
const inUse = new Set(realMusic.data().extracts.EXTRACTS.map((ex) => ex.id));
const pool = JSON.parse(fs.readFileSync(process.argv[2], "utf8")).map((ex) => ({ ...ex, id: idOf(ex) }))
  .map(real.qualify).filter(Boolean).map((c) => ({ ...c, needs: needsOf(c), worth: tunefulness(c), shape: shapeOf(c) }))
  .filter((c) => Object.keys(c.needs).length && (c.worth >= LEAST_TUNEFUL || inUse.has(c.ex.id)));

const chosen = [];
const met = {};
const count = (test) => chosen.filter(test).length;
function take(c) {
  chosen.push(c);
  Object.keys(c.needs).forEach((n) => { met[n] = (met[n] || 0) + 1; });
}
const workOf = (c) => `${c.ex.composer} ${c.ex.work.replace(/, movement \d+$/, "")}`;
const overlaps = (a, b) => a.ex.work === b.ex.work && Math.abs(a.ex.first - b.ex.first) < real.BARS;
const isFree = (c) => !chosen.some((o) => o === c || o.shape === c.shape || overlaps(o, c))
  && count((o) => workOf(o) === workOf(c)) < MOST_OF_A_WORK && count((o) => o.ex.composer === c.ex.composer) < MOST_OF_A_COMPOSER;

pool.filter((c) => inUse.has(c.ex.id)).forEach(take);
const supply = {};
pool.forEach((c) => Object.keys(c.needs).forEach((n) => { supply[n] = (supply[n] || 0) + 1; }));
const wanted = Object.assign({}, ...pool.map((c) => c.needs));
for (const need of Object.keys(wanted).sort((a, b) => supply[a] - supply[b] || (a < b ? -1 : 1))) {
  while ((met[need] || 0) < wanted[need]) {
    const free = pool.filter((c) => need in c.needs && isFree(c));
    if (!free.length) break;
    const value = (c) => c.worth - 0.1 * Math.min(5, count((o) => o.ex.composer === c.ex.composer)) - 0.2 * count((o) => workOf(o) === workOf(c));
    take(free.reduce((a, b) => (value(b) > value(a) ? b : a)));
  }
}

const list = chosen.map(({ ex: { id, part: _part, ...ex } }) => ({ id, ...ex })).sort((a, b) => (a.id < b.id ? -1 : 1));
const body = list.map((ex) => JSON.stringify(ex)).join(",\n");
let hash = 5381;
for (const ch of body) hash = (hash * 33 + ch.charCodeAt(0)) >>> 0;
fs.writeFileSync(OUT, `/* content/data/extracts.js - eight-bar passages for written extracts, generated by
 * scripts/choose-extracts.mjs; do not edit by hand. From Mutopia Project and OpenScore
 * editions dedicated to the public domain (CC0 1.0), named in each \`provenance\`.
 * content/score-reading.js reads the notation. */

const VERSION = "${hash.toString(16)}";

const EXTRACTS = [
${body},
];

const api = { VERSION, EXTRACTS };

export default api;
`);
console.log(`${list.length} of ${pool.length} passages, ${Math.round(fs.statSync(OUT).size / 1024)} KB, ${new Set(list.map((ex) => ex.composer)).size} composers`);
for (const need of Object.keys(wanted).sort()) if ((met[need] || 0) < wanted[need]) console.log(`  ${need}: ${met[need] || 0} of ${wanted[need]}`);
for (const grade of GRADES) {
  const missing = curriculum.WRITTEN_SCOPE[grade].timeSignatures.filter((t) => !KINDS[grade].some((k) => met[`${grade} ${k} metre ${t}`]));
  if (missing.length) console.log(`  Grade ${grade} has nothing in ${missing.join(", ")}`);
}
