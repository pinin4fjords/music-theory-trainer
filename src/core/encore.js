// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* core/encore.js - the real piece a finished practice session ends on.
 *
 * choose({ session, excerpts, rng }) -> { practised, passage, listen, excerpt }
 * or null. `session` is the questions asked, [{ q, correct }]; `excerpts` the
 * loaded corpus. The piece has something a question practised, read from the
 * excerpt's checked facts or its printed markings: skills answered correctly are
 * tried first, and with no true match there is no encore. A piece the session
 * already played or printed is passed over.
 *
 *   practised  what was practised, for "You practised ..."
 *   passage    what the piece is, for "Here is ..., from a song by ..."
 *   listen     one thing to listen for
 *
 * A listening or terms question says what it practised in meta.practised, under
 * the name an excerpt's facts use: { metre, dynamics, articulation, tempoChange,
 * tonality, texture, period, cadence }, or { term: { names, meaning, cat } }.
 * A written question's key and metre are read by core/question-scope.js.
 *
 * Default export: the module's API object.
 */
import M from "../music.js";
import notation from "../notation.js";
import questionScope from "./question-scope.js";

// The fastest beat, a minute, that is comfortable to count along with.
const COUNTABLE = 160;

const change = (d) => d && (d.change || d.level);
const FACTS = {
  metre: {
    of: (ex) => (ex.tempo.bpm / ex.beatUnit <= COUNTABLE ? ex.facts.metre : null),
    "2/4": ["2/4", "a passage in 2/4", "Count two beats in each bar."],
    "3/4": ["3/4", "a passage in 3/4", "Count three beats in each bar."],
    "4/4": ["4/4", "a passage in 4/4", "Count four beats in each bar."],
    "6/8": ["6/8", "a passage in 6/8", "Count two beats in each bar, each dividing into three."],
  },
  cadence: {
    of: (ex) => ex.facts.cadence && ex.facts.cadence.type,
    perfect: ["the perfect cadence", "a passage with a perfect cadence", "Listen for the dominant chord moving to the key chord, which sounds finished."],
    imperfect: ["the imperfect cadence", "a passage with an imperfect cadence", "Listen for it stopping on the dominant chord, which sounds unfinished."],
    plagal: ["the plagal cadence", "a passage with a plagal cadence", "Listen for the subdominant chord moving to the key chord."],
    interrupted: ["the interrupted cadence", "a passage with an interrupted cadence", "Listen for the dominant chord moving somewhere other than the key chord."],
  },
  dynamics: {
    of: (ex) => change(ex.facts.dynamics),
    f: ["forte (loud)", "a loud passage", "It is loud throughout."],
    p: ["piano (quiet)", "a quiet passage", "It is quiet throughout."],
    cresc: ["crescendo", "a passage with a crescendo", "Listen for the music growing louder."],
    dim: ["diminuendo", "a passage with a diminuendo", "Listen for the music growing quieter."],
    sudden: ["sudden changes of loudness", "a passage that changes suddenly", "Listen for the moment it jumps."],
  },
  tempoChange: {
    of: (ex) => ex.facts.tempoChange && ex.facts.tempoChange.change,
    rit: ["getting slower", "a passage that slows down", "Listen for the beat stretching out."],
    accel: ["getting faster", "a passage that speeds up", "Listen for the beats coming sooner."],
  },
  articulation: {
    of: (ex) => ex.facts.articulation,
    legato: ["legato", "a legato passage", "Listen for each note joining the next."],
    staccato: ["staccato", "a staccato passage", "Listen for the gap after each note."],
  },
  tonality: {
    of: (ex) => ex.facts.tonality,
    major: ["major and minor", "a passage in a major key", "Listen for the major chord it settles on."],
    minor: ["major and minor", "a passage in a minor key", "Listen for the minor chord it settles on."],
  },
  texture: {
    of: (ex) => ex.facts.texture,
    single: ["texture", "a single melodic line", "Nothing accompanies the tune."],
    twoLines: ["texture", "a passage in two independent lines", "Follow the lower line as well as the upper one."],
    accompanied: ["texture", "a melody with accompaniment", "Follow the tune, then listen again for what is under it."],
  },
  period: {
    of: (ex) => ex.facts.period && ex.facts.period.name,
    ...Object.fromEntries(["Baroque", "Classical", "Romantic"].map((name) => [name, [`${name} style`, `a ${name} passage`, "Listen for what gives its period away."]])),
    "Twentieth century": ["twentieth-century style", "a passage of twentieth-century music", "Listen for what gives its period away."],
  },
};

/** @param {string[]} words @param {(ex: any) => boolean} fits */
const claim = ([practised, passage, listen], fits) => ({ practised, passage, listen, fits });
function factClaim(fact, value) {
  const { of, [value]: words } = FACTS[fact];
  return words && claim(words, (ex) => of(ex) === value);
}

function keyClaim({ key, mode }) {
  const name = `${M.prettyAccidentals(key)} ${mode}`;
  return claim([name, `a passage in ${name}`, `Hum the note it settles on. That is ${M.prettyAccidentals(key)}.`],
    ({ facts }) => !!facts.key && facts.key.key === key && facts.key.mode === mode);
}

const plain = (text) => text.toLowerCase().replace(/\.$/, "");
const NUMERAL = /^[IVX]+\.$/;
// The term as it is printed at the very start, or undefined. A second heading
// there, such as another speed, would leave open which of them the music follows.
function openingTerm(ex, names, cat) {
  const opening = ex.marks.texts.filter(([at]) => at === 0).map(([, text]) => text);
  const isTerm = (text) => names.includes(plain(text));
  if (cat === "tempo" && (!isTerm(ex.tempo.marking || "")
    || opening.some((text) => !isTerm(text) && !NUMERAL.test(text) && !/^[a-z]/.test(text)))) return undefined;
  return opening.find(isTerm);
}

// Speeds and moods are the terms a whole passage can carry.
function termClaim({ names, meaning, cat }) {
  if (cat !== "tempo" && cat !== "expression") return null;
  const known = names.map(plain);
  const words = [known[0], `a passage marked ${known[0]}`, `It means ${meaning}.${cat === "expression" ? " How would you play it?" : ""}`];
  return claim(words, (ex) => !!openingTerm(ex, known, cat));
}

// A question may record a key it never tells the learner.
const names = (q, { key, mode }) => notation.plainText(`${q.prompt} ${q.answer}`).includes(`${M.prettyAccidentals(key)} ${mode}`);

function claimsBy(q) {
  const { objectiveId = "", practised } = q.meta || {};
  if (practised) {
    const { term, ...facts } = practised;
    const heard = Object.entries(facts).map(([fact, value]) => factClaim(fact, value));
    return heard.length ? heard : [termClaim(term)];
  }
  if (objectiveId.startsWith("rhythm.")) return [factClaim("metre", questionScope.metreOf(q))];
  const key = /^(keys|harmony)\./.test(objectiveId) && questionScope.keyOf(q);
  return [key && names(q, key) && keyClaim(key)];
}

function claimsOf(questions) {
  const claims = questions.flatMap(({ q }) => claimsBy(q)).filter(Boolean);
  return [...new Map(claims.map((c) => [c.passage, c])).values()];
}

const heardIn = ({ q: { meta } }) => meta && (meta.excerpt || (meta.stimulus && meta.stimulus.excerptId));

function choose({ session, excerpts, rng }) {
  const ids = new Set(session.map(heardIn));
  const works = new Set(excerpts.filter((ex) => ids.has(ex.id)).map((ex) => ex.work));
  const fresh = excerpts.filter((ex) => !works.has(ex.work));
  for (const correct of [true, false]) {
    for (const { fits, ...words } of rng.shuffle(claimsOf(session.filter((x) => x.correct === correct)))) {
      const fitting = fresh.filter(fits);
      if (fitting.length) return { ...words, excerpt: rng.pick(fitting) };
    }
  }
  return null;
}

const api = { FACTS, choose };

export default api;
