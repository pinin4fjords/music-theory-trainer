/* core/mystery.js - the Playground's daily mystery piece.
 *
 * Default export: the module's API object.
 *   PERIODS                  -> the periods to choose from, in order
 *   pieceFor(day, excerpts)  -> the day's excerpt, the same for everyone on
 *        that date, or null. `day` is a local date, "YYYY-MM-DD". Each run of
 *        four days has one piece from each period, and none returns until its
 *        period's pieces have all been used.
 *   clues(excerpt)           -> what can be heard in it, or read about it, one
 *        sentence each, the most telling last
 */
import rngApi from "./rng.js";

const PERIODS = ["Baroque", "Classical", "Romantic", "Twentieth century"];
const MIN_HEARD = 1;
const DAY_MS = 24 * 60 * 60 * 1000;

const CLUES = {
  tonality: { major: "It is in a major key.", minor: "It is in a minor key." },
  articulation: { legato: "The tune is marked to be played smoothly.", staccato: "The tune is marked to be played detached." },
  texture: {
    single: "One line sounds with nothing underneath.",
    accompanied: "A tune is accompanied by chords.",
    twoLines: "Two lines each go their own way.",
  },
};

function heard({ facts }) {
  const out = Object.keys(CLUES).map((fact) => CLUES[fact][facts[fact]]);
  if (facts.cadence) out.push(`It has ${/^[aeiou]/.test(facts.cadence.type) ? "an" : "a"} ${facts.cadence.type} cadence.`);
  if (facts.character) out.push(`The score is marked “${facts.character.keyword}”: ${facts.character.meaning}.`);
  return out.filter(Boolean);
}

const clues = (ex) => heard(ex).concat(`The composer was born in ${ex.lifespan.slice(0, 4)}.`);

function pieceFor(day, excerpts) {
  const [y, m, d] = day.split("-").map(Number);
  const number = Math.round(Date.UTC(y, m - 1, d) / DAY_MS);
  const round = Math.floor(number / PERIODS.length);
  const period = rngApi.create(`mystery-round-${round}`).shuffle(PERIODS.slice())[number % PERIODS.length];
  const pool = excerpts.filter((ex) => ex.facts.period.name === period && heard(ex).length >= MIN_HEARD);
  return pool.length ? rngApi.create(`mystery-${period}`).shuffle(pool)[round % pool.length] : null;
}

const api = { PERIODS, pieceFor, clues };

export default api;
