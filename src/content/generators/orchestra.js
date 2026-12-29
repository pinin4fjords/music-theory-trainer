// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* content/generators/orchestra.js - question generators for reading an orchestral
 * score: directions to the players, and the names of instruments and notes in Italian,
 * French and German.
 *
 * Default export: the module's API object.
 *   directionQuestion(rng, grade), instrumentNameQuestion(rng, grade),
 *   noteNameQuestion(rng) -> a Question (see core/validate.js)
 *   directionFacts(grade), nameFacts(grade), noteFacts() -> what each has to be known
 *        by heart, as a lesson's `facts`
 */
import M from "../../music.js";
import rngApi from "../../core/rng.js";
import helpers from "../helpers.js";
import directionsData from "../data/directions.js";
import foreignNames from "../data/foreign-names.js";

const { pick, asked, cap, revision, phrase, tieredChoices, newItemFromSet, withNotes, keyName } = helpers;
const { DIRECTIONS } = directionsData;
const { INSTRUMENT_NAMES, NOTE_NAMES, LANGUAGES } = foreignNames;

const upTo = (list, grade) => list.filter((x) => x.lvl <= grade);
const addedAt = (list, grade) => list.filter((x) => x.lvl === grade);

// --- Directions -----------------------------------------------------------

const alike = (a, b) => a.meaning === b.meaning || (a.near || []).includes(b.term);
// With a capital, a2 would read as the note A2.
const titleOf = (d) => (d.term === "a2" ? d.term : cap(d.term));
const directionIs = (d) => `<b>${titleOf(d)}</b>${d.full ? `, for <i>${d.full}</i>,` : ""} means: ${d.meaning}.`;
const isDrawn = (d) => !!d.spec;

// A direction to ask about, with choices all of one grade's kind. Directions that could be
// taken for each other never share a set.
function pickDirection(rng, pool, grade, field) {
  const { item, list } = newItemFromSet(rng, pool, addedAt(pool, grade), (d) => d[field], (d) => {
    const set = [d];
    const others = rng.shuffle(pool);
    for (const x of [...others.filter((o) => o.group === d.group), ...others]) {
      if (set.length < 4 && set.every((s) => !alike(s, x))) set.push(x);
    }
    return rng.shuffle(set.map((x) => x[field]));
  });
  return { d: item, list };
}

function onStave(rng, d) {
  if (d.spec) return d.spec(rng);
  const notes = phrase(rng, 4);
  return { clef: "treble", timeSignature: "4/4", notes: [{ ...notes[0], text: d.printed || d.term }, ...notes.slice(1)] };
}

// How often a direction that is a sign is asked: less where a grade adds none.
const drawnShare = (grade) => (addedAt(DIRECTIONS, grade).some(isDrawn) ? 0.4 : 0.15);

function directionQuestion(rng, grade) {
  // Signs and words have choices of their own kind: beside the other, each stands out.
  const drawn = rng.bool(drawnShare(grade));
  const pool = upTo(DIRECTIONS, grade).filter((d) => isDrawn(d) === drawn);
  const wrong = (field) => (c) => directionIs(pool.find((x) => x[field] === c));
  if (!drawn && rng.bool()) {
    const { d, list } = pickDirection(rng, pool, grade, "term");
    return withNotes({
      prompt: `Which direction means: <b>${d.meaning}</b>?`,
      choices: list,
      answer: d.term,
      explanation: `${directionIs(d)} ${d.note}`,
      meta: { about: [d.term, d.meaning], ...revision(d, grade) },
    }, wrong("term"));
  }
  const { d, list } = pickDirection(rng, pool, grade, "meaning");
  // Naming the part or the language for a direction in words would point to the few that
  // it can have.
  const ask = d.spec ? "This is from a violin part. What does the notation mean?"
    : `What does the direction <b>${d.printed || d.term}</b> mean?`;
  return withNotes({
    ...asked(ask, onStave(rng, d)),
    choices: list,
    answer: d.meaning,
    explanation: `${directionIs(d)} ${d.note}`,
    meta: { about: [d.term, d.meaning], ...revision(d, grade) },
  }, wrong("meaning"));
}

// --- Instruments ----------------------------------------------------------

const namesIn = (i) => `${i.Italian} (Italian), ${i.French} (French) and ${i.German} (German)`;
const nameWhy = (i) => `<b>${cap(i.name)}</b>: ${namesIn(i)}.${i.also ? ` ${i.also}` : ""}`;
// A name spelled as in English, or beginning the same way, can be guessed.
const isGuessable = (i, lang) => i[lang].toLowerCase().slice(0, 4) === i.name.slice(0, 4);
const HARD_SHARE = 0.75;

// "clarinette basse" gives itself away beside no other clarinet, so an instrument named
// after another is only ever offered with that one.
const isKindOf = (a, b) => a.name.endsWith(` ${b.name}`);
function relatives(i, known, pool) {
  const others = pool.filter((x) => !known.some((y) => isKindOf(x, y)));
  return [known.filter((x) => isKindOf(i, x) || isKindOf(x, i)), others.filter((x) => x.family === i.family), others];
}

function instrumentNameQuestion(rng, grade) {
  const lang = pick(rng, LANGUAGES);
  const known = upTo(INSTRUMENT_NAMES, grade).filter((i) => i[lang].toLowerCase() !== i.name);
  const hard = known.filter((i) => !isGuessable(i, lang));
  const pool = rng.bool(HARD_SHARE) ? hard : known;
  const toEnglish = rng.bool();
  const field = toEnglish ? "name" : lang;
  const { item: i, list } = newItemFromSet(rng, pool, addedAt(pool, grade), (x) => x[field],
    (x) => tieredChoices(rng, x[field], relatives(x, known, pool).map((tier) => tier.map((y) => y[field]))));
  return withNotes({
    prompt: toEnglish ? `A score in ${lang} has a part for <b>${i[lang]}</b>. Which instrument is that?`
      : `In a score in ${lang}, what is the name for the <b>${i.name}</b>?`,
    choices: list,
    answer: i[field],
    explanation: nameWhy(i),
    meta: { about: [i.name, i[lang]], ...revision(i, grade) },
  }, (c) => {
    const other = known.find((x) => x[field] === c);
    return `<b>${other[lang]}</b> is ${lang} for ${other.name}.`;
  });
}

// --- Notes ----------------------------------------------------------------

const noteWhy = {
  German: "In German, <b>H</b> is B natural and <b>B</b> is B♭. Adding <i>-is</i> makes a note sharp, and <i>-es</i> makes it flat, but E♭ is <i>Es</i> and A♭ is <i>As</i>.",
  French: "French uses <i>do, ré, mi, fa, sol, la, si</i> for C to B, with <i>dièse</i> for sharp and <i>bémol</i> for flat.",
  Italian: "Italian uses <i>do, re, mi, fa, sol, la, si</i> for C to B, with <i>diesis</i> for sharp and <i>bemolle</i> for flat.",
};
const isSame = (a, b) => M.pitchClass(a.note) === M.pitchClass(b.note);

function noteNameQuestion(rng) {
  const lang = pick(rng, ["German", "German", "French", "Italian"]);
  const first = pick(rng, NOTE_NAMES.filter((x) => x[lang] !== keyName(x.note)));
  // The same letter with another sign, and other letters with the same one, so that neither
  // half of the name is enough.
  const others = NOTE_NAMES.filter((x) => !isSame(x, first));
  const near = [others.filter((x) => x.note[0] === first.note[0]), others.filter((x) => x.note.slice(1) === first.note.slice(1)), others, others];
  const set = [first];
  near.forEach((tier) => {
    const x = rng.shuffle(tier).find((y) => set.every((s) => !isSame(s, y)));
    if (x && set.length < 4) set.push(x);
  });
  const english = (x) => keyName(x.note);
  // German D is just D, so it is only offered as a wrong answer.
  const n = pick(rng, set.filter((x) => x[lang] !== english(x)));
  const toEnglish = rng.bool(0.6);
  const shown = (x) => (toEnglish ? english(x) : x[lang]);
  return withNotes({
    prompt: toEnglish ? `Which note is <b>${n[lang]}</b> in ${lang}?` : `What is the note <b>${english(n)}</b> called in ${lang}?`,
    choices: rng.shuffle(set.map(shown)),
    answer: shown(n),
    explanation: `${lang} <b>${n[lang]}</b> is <b>${english(n)}</b>. ${noteWhy[lang]}`,
    meta: { about: [`${n[lang]} in ${lang}`] },
  }, (c) => {
    const x = set.find((y) => shown(y) === c);
    return `${english(x)} is <b>${x[lang]}</b> in ${lang}.`;
  });
}

// --- What has to be known by heart ------------------------------------------

const directionFacts = (grade) => addedAt(DIRECTIONS, grade).map((d) => ({ name: titleOf(d), meaning: d.meaning, note: d.note, spec: d.spec && d.spec(rngApi.create(d.term)) }));
const nameFacts = (grade) => addedAt(INSTRUMENT_NAMES, grade).map((i) => ({ name: cap(i.name), meaning: `${i.Italian}, ${i.French}, ${i.German}`, note: i.also || "" }));
const noteFacts = () => ["C", "D", "E", "F", "G", "A", "B", "Bb", "Eb", "Ab", "F#"].map((note) => NOTE_NAMES.find((n) => n.note === note))
  .map((n) => ({ name: keyName(n.note), meaning: `${n.German} in German, ${n.French} in French, ${n.Italian} in Italian`, note: "" }));

const api = { directionQuestion, instrumentNameQuestion, noteNameQuestion, directionFacts, nameFacts, noteFacts };

export default api;
