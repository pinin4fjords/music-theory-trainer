// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* core/second-go.js - asking a missed term, sign or name once more in the same session.
 *
 * Seeing an answer is not the same as recalling it, so an item missed from a list to
 * memorise is asked again after a few other questions, in a different form where there is
 * one. It shows nothing of what will be remembered on another day, so it never counts
 * towards the score or the schedule. A skill that applies a rule gets no second go, as
 * its next question is a new problem (docs/learning-design.md).
 *
 * A second go takes the place of a later question that can best be spared, and there is
 * none if every one is needed. The outcome depends only on the arguments, so a resumed
 * session puts its second goes back by planning them again in the same order.
 *
 * Default export: the module's API object.
 *   plan(session, missedAt, { srsMap, now, rng }) -> { at, pick } or null: the place in
 *        `session` to use, and what to ask there, as an entry of session.build's list with
 *        `secondGo: true`. `srsMap` and `now` are those the session was built with.
 */
import notation from "../notation.js";
import givesAway from "./gives-away.js";
import itemMemory from "./item-memory.js";
import practiceItems from "./practice-items.js";
import sessionApi from "./session.js";
import srs from "./srs.js";

const LEAST_BETWEEN = 3;
const mostIn = (length) => (length > sessionApi.SESSION_LEN ? 2 : 1);

// How long to look for a question on the item, and how many of the same form as the missed
// one to pass over before taking it to have no other.
const MOST_DRAWS = 1000;
const MOST_ALIKE = 6;

const overlap = (a, b) => a.some((x) => b.includes(x));

// The text a learner has seen once `q` is answered, less its wrong choices and the labels of its staves.
function textOf(q) {
  const parts = q.extract ? [q, ...q.extract.parts] : [q];
  return parts.flatMap((part) => [part.prompt, part.answer, part.explanation]).filter(Boolean).map((html) => notation.plainText(html, true)).join(" ");
}

const KEY_NAME = /^[A-G][♯♭]? (major|minor)$/;
// What a prompt sets in bold is what it asks about, unless it is only the key of its music.
const askedAbout = (q) => [...q.prompt.matchAll(/<b>(.*?)<\/b>/g)].map(([, words]) => words).filter((words) => !KEY_NAME.test(words));

// Whether the text of an answered question may answer `q`: it has its item, what it asks
// about that and its answer, each with or without any abbreviation in brackets.
function mayTeach(text, q) {
  const facts = [practiceItems.valueOf(practiceItems.of(q)[0]), ...askedAbout(q), q.meta.answerName || q.answer].map((fact) => notation.plainText(fact, true).replace(/ \([^)]*\)/g, ""))
    .filter(Boolean); // an answer that is a stave has no words
  return facts.every((answer) => givesAway.namesAnswer(text, { answer }));
}

// The places a second go could take, the easiest to spare first: a skill not yet due, then
// the one in the highest box, then the soonest. A new or missed skill keeps its place,
// unless it is the skill of the second go, which has then been asked.
function sparePlaces(session, missedAt, srsMap, now) {
  const isNeeded = ({ q, stretch, secondGo }) => {
    const id = q.meta.objectiveId;
    if (stretch || secondGo) return true;
    if (id !== session[missedAt].q.meta.objectiveId && ["unseen", "missed"].includes(srs.tier(srsMap[id], now))) return true;
    const { missed, unmet } = itemMemory.progress(srsMap, id);
    return overlap(practiceItems.of(q), missed.concat(unmet));
  };
  return session.map((pick, at) => ({ pick, at, card: srs.normalizeCard(srsMap[pick.q.meta.objectiveId]) }))
    .filter(({ pick, at }) => at > missedAt + LEAST_BETWEEN && !isNeeded(pick))
    .sort((a, b) => Number(srs.isDue(a.card, now)) - Number(srs.isDue(b.card, now)) || b.card.box - a.card.box || a.at - b.at)
    .map(({ at }) => at);
}

function plan(session, missedAt, { srsMap, now, rng }) {
  const { topic, q: missed, secondGo } = session[missedAt];
  const id = missed.meta.objectiveId;
  if (secondGo || !practiceItems.isMemorised(id) || session.filter((pick) => pick.secondGo).length >= mostIn(session.length)) return null;
  const isSameFact = (q) => q.meta.objectiveId === id && practiceItems.factOf(q) === practiceItems.factOf(missed);
  if (session.some(({ q }, i) => i > missedAt && isSameFact(q))) return null;
  const places = sparePlaces(session, missedAt, srsMap, now);
  if (!places.length) return null;

  const texts = session.map(({ q }) => textOf(q));
  // Nothing in between may answer it, and it may not answer anything still to come.
  const inPlace = (q) => {
    const at = places.find((place) => !texts.slice(missedAt + 1, place).some((text) => mayTeach(text, q))
      && !session.slice(place + 1).some((later) => practiceItems.isMemorised(later.q.meta.objectiveId) && mayTeach(textOf(q), later.q)));
    return at == null ? null : { at, pick: { topic, q, secondGo: true } };
  };
  // A true or false question is half right by luck.
  const isSuitable = (q) => isSameFact(q) && !practiceItems.isTrueOrFalse(q) && givesAway.namesAnswer(texts[missedAt], q);
  const unit = sessionApi.objectiveUnit(topic, id) || topic;
  const form = practiceItems.formOf(missed);
  let sameForm = null;
  for (let i = 0, alike = 0; i < MOST_DRAWS && alike < MOST_ALIKE; i++) {
    const [drawn] = sessionApi.assemble([unit], 1, rng);
    if (!drawn) break;
    if (!isSuitable(drawn.q)) continue;
    if (practiceItems.formOf(drawn.q) !== form) {
      const found = inPlace(drawn.q);
      if (found) return found;
    } else {
      alike++;
      sameForm = sameForm || inPlace(drawn.q);
    }
  }
  if (sameForm || practiceItems.isTrueOrFalse(missed)) return sameForm;
  return inPlace({ ...missed, choices: rng.shuffle(missed.choices) });
}

const api = { plan };

export default api;
