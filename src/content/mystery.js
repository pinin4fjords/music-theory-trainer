// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* content/mystery.js - the Playground's daily mystery piece.
 *
 * Default export: the module's API object.
 *   pieceFor(day, excerpts)  -> the day's excerpt, the same for everyone on
 *        that date, or null. `day` is a local date, "YYYY-MM-DD". Each run of
 *        four days has one piece from each period, and a work returns only
 *        when all of its period's works have been heard.
 *   clues(excerpt, excerpts) -> what can be heard in it, one sentence each,
 *        and last the two periods it could be from
 *   heard(excerpt), habitsOf(period, excerpts)
 */
import M from "../music.js";
import rngApi from "../core/rng.js";
import srs from "../core/srs.js";
import auralData from "./aural/data.js";
import excerptsApi from "./aural/excerpts.js";

const { PERIODS } = auralData;
// Seconds of music it takes to judge a style.
const MIN_LENGTH = 6;

const ARTICULATION = {
  legato: "The tune is marked to be played smoothly.",
  staccato: "The tune is marked to be played detached.",
};
// The kinds that say something about the piece.
const KINDS = ["a song", "a string quartet"];

function heard(ex) {
  const { articulation, texture, cadence, character } = ex.facts;
  const kind = excerptsApi.kindOf(ex);
  return [
    ARTICULATION[articulation],
    texture === "twoLines" && "Two lines each go their own way.",
    cadence && `It has ${M.aOrAn(cadence.type)} ${cadence.type} cadence.`,
    character && `The score is marked “${character.keyword}”: ${character.meaning}.`,
    KINDS.includes(kind) && `It is from ${kind}.`,
  ].filter(Boolean);
}

/** What music of a period often has. */
const habitsOf = (period, excerpts) => excerpts.find((ex) => ex.facts.period.name === period).facts.period.evidence;

// The last clue leaves two periods, side by side in time, and says what tells them apart.
function choiceOfTwo(ex, excerpts) {
  const at = PERIODS.indexOf(ex.facts.period.name);
  const other = rngApi.create(ex.id).pick([at - 1, at + 1].filter((i) => PERIODS[i]));
  const [first, second] = [at, other].sort((a, b) => a - b).map((i) => PERIODS[i]);
  return `It is ${first} or ${second}. ${first} music often has ${habitsOf(first, excerpts)}. ${second} music often has ${habitsOf(second, excerpts)}.`;
}

const clues = (ex, excerpts) => heard(ex).concat(choiceOfTwo(ex, excerpts));

function suits(ex) {
  const events = excerptsApi.events(ex);
  const beats = Math.max(...events.map((e) => e.at + e.beats)) / ex.beatUnit;
  return new Set(events.map((e) => e.voice)).size > 1 && beats * 60 / ex.tempo.bpm >= MIN_LENGTH;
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
  const number = srs.dayNumber(day);
  const round = Math.floor(number / PERIODS.length);
  const period = rngApi.create(`mystery-round-${round}`).shuffle(PERIODS.slice())[number % PERIODS.length];
  const pool = onePerWork(excerpts.filter((ex) => ex.facts.period.name === period && suits(ex)));
  return pool.length ? rngApi.create(`mystery-${period}`).shuffle(pool)[round % pool.length] : null;
}

const api = { pieceFor, clues, heard, habitsOf };

export default api;
