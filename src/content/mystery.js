/* content/mystery.js - the Playground's daily mystery piece.
 *
 * Default export: the module's API object.
 *   pieceFor(day, excerpts)  -> the day's excerpt, the same for everyone on
 *        that date, or null. `day` is a local date, "YYYY-MM-DD". Each run of
 *        four days has one piece from each period, and a work returns only
 *        when all of its period's works have been heard.
 *   clues(excerpt)           -> what can be heard in it, or read about it, one
 *        sentence each, the most telling last
 */
import M from "../music.js";
import rngApi from "../core/rng.js";
import auralData from "./aural/data.js";
import excerptsApi from "./aural/excerpts.js";

const { PERIODS } = auralData;
const DAY_MS = 24 * 60 * 60 * 1000;
// Seconds of music it takes to judge a style.
const MIN_LENGTH = 6;

const METRE = {
  "2/4": "It has two beats in a bar.",
  "3/4": "It has three beats in a bar.",
  "4/4": "It has four beats in a bar.",
  "6/8": "It has two beats in a bar, each dividing into three.",
};
const ARTICULATION = {
  legato: "The tune is marked to be played smoothly.",
  staccato: "The tune is marked to be played detached.",
};
// A Baroque source is named for its period, which would give the answer away.
const KINDS = ["a song", "a string quartet"];

function heard(ex) {
  const { articulation, texture, cadence, character } = ex.facts;
  const kind = excerptsApi.kindOf(ex);
  return [
    METRE[ex.facts.metre],
    ARTICULATION[articulation],
    texture === "twoLines" && "Two lines each go their own way.",
    cadence && `It has ${M.aOrAn(cadence.type)} ${cadence.type} cadence.`,
    character && `The score is marked “${character.keyword}”: ${character.meaning}.`,
    KINDS.includes(kind) && `It is from ${kind}.`,
  ].filter(Boolean);
}

const clues = (ex) => heard(ex).concat(`The composer lived from ${ex.lifespan.replace("-", " to ")}.`);

function suits(ex) {
  const events = excerptsApi.events(ex);
  const beats = Math.max(...events.map((e) => e.at + e.beats)) / ex.beatUnit;
  return heard(ex).length > 0 && new Set(events.map((e) => e.voice)).size > 1 && beats * 60 / ex.tempo.bpm >= MIN_LENGTH;
}

// One excerpt from each work, movements apart: the one with most to say.
function onePerWork(list) {
  const best = new Map();
  list.forEach((ex) => {
    const work = `${ex.composer}|${ex.work}`;
    if (!best.has(work) || heard(ex).length > heard(best.get(work)).length) best.set(work, ex);
  });
  return [...best.values()];
}

function pieceFor(day, excerpts) {
  const [y, m, d] = day.split("-").map(Number);
  const number = Math.round(Date.UTC(y, m - 1, d) / DAY_MS);
  const round = Math.floor(number / PERIODS.length);
  const period = rngApi.create(`mystery-round-${round}`).shuffle(PERIODS.slice())[number % PERIODS.length];
  const pool = onePerWork(excerpts.filter((ex) => ex.facts.period.name === period && suits(ex)));
  return pool.length ? rngApi.create(`mystery-${period}`).shuffle(pool)[round % pool.length] : null;
}

const api = { pieceFor, clues };

export default api;
