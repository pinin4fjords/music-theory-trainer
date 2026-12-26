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
import validate from "./validate.js";

const LEAST_BETWEEN = 3;
const mostIn = (length) => (length > sessionApi.SESSION_LEN ? 2 : 1);

// How long to look for a question on the item, and how many of the same form as the missed
// one to pass over before taking it to have no other.
const MOST_DRAWS = 1000;
const MOST_ALIKE = 6;

const overlap = (a, b) => a.some((x) => b.includes(x));
const valueOf = (label) => label.slice(label.indexOf(":") + 1);
const isTrueOrFalse = (q) => /^(True|False)$/.test(q.answer);

// The text a learner has seen once `q` is answered, less its wrong choices and the labels of its staves.
function textOf(q) {
  const parts = q.extract ? [q, ...q.extract.parts] : [q];
  return parts.flatMap((part) => [part.prompt, part.answer, part.explanation]).filter(Boolean).map((html) => notation.plainText(html, true)).join(" ");
}

const KEY_NAME = /^[A-G][♯♭]? (major|minor)$/;
// What a prompt sets in bold is what it asks about, unless it is only the key of its music.
const askedAbout = (q) => [...q.prompt.matchAll(/<b>(.*?)<\/b>/g)].map(([, words]) => words).filter((words) => !KEY_NAME.test(words));

/** Whether the text of an answered question has all it takes to answer `q`: its item, what it asks about that and the answer. */
function teaches(text, q) {
  const facts = [valueOf(practiceItems.of(q)[0]), ...askedAbout(q), q.answer];
  return facts.filter((fact) => notation.plainText(fact, true)).every((answer) => givesAway.namesAnswer(text, { answer }));
}

// The places a second go could take, the easiest to spare first: a skill not yet due, then
// the one in the highest box, then the soonest.
function sparePlaces(session, missedAt, srsMap, now) {
  const isNeeded = ({ q, stretch, secondGo }) => {
    const id = q.meta.objectiveId;
    if (stretch || secondGo || ["unseen", "missed"].includes(srs.tier(srsMap[id], now))) return true;
    const { missed, unmet } = itemMemory.progress(srsMap, id);
    return overlap(practiceItems.of(q), missed.concat(unmet));
  };
  return session.map((pick, at) => ({ pick, at, card: srsMap[pick.q.meta.objectiveId] }))
    .filter(({ pick, at }) => at > missedAt + LEAST_BETWEEN && !isNeeded(pick))
    .sort((a, b) => Number(srs.isDue(a.card, now)) - Number(srs.isDue(b.card, now)) || b.card.box - a.card.box || a.at - b.at)
    .map(({ at }) => at);
}

function plan(session, missedAt, { srsMap, now, rng }) {
  const { topic, q: missed, secondGo } = session[missedAt];
  const id = missed.meta.objectiveId;
  if (secondGo || !practiceItems.isMemorised(id) || session.filter((pick) => pick.secondGo).length >= mostIn(session.length)) return null;
  const items = practiceItems.of(missed);
  const isOnItem = (q) => q.meta.objectiveId === id && overlap(practiceItems.of(q), items);
  if (session.some(({ q }, i) => i > missedAt && isOnItem(q))) return null;
  const places = sparePlaces(session, missedAt, srsMap, now);
  if (!places.length) return null;

  const texts = session.map(({ q }) => textOf(q));
  // Nothing in between may answer it, and it may not answer anything still to come.
  const placeFor = (q) => places.find((at) => !texts.slice(missedAt + 1, at).some((text) => teaches(text, q))
    && !session.slice(at + 1).some((later) => practiceItems.isMemorised(later.q.meta.objectiveId) && teaches(textOf(q), later.q)));
  const unit = sessionApi.objectiveUnit(topic, id) || topic;
  /** @type {{ at: number, rank: number, q: any } | null} */
  let best = null;
  const consider = (q, rank) => {
    if (best && best.rank >= rank) return;
    const at = placeFor(q);
    if (at != null) best = { at, rank, q };
  };
  // A true or false question is half right by luck. One on another fact about the
  // same instrument would not be a second go at what was missed.
  const isSuitable = (q) => isOnItem(q) && !isTrueOrFalse(q) && teaches(texts[missedAt], q) && validate.validateQuestion(q).ok;
  const form = practiceItems.formOf(missed);
  let alike = 0;
  for (let i = 0; i < MOST_DRAWS && alike < MOST_ALIKE && !(best && best.rank === 2); i++) {
    const q = sessionApi.generate(unit, rng);
    if (!isSuitable(q)) continue;
    const isAlike = practiceItems.formOf(q) === form;
    if (isAlike) alike++;
    consider(q, isAlike ? 1 : 2);
  }
  if (!best && !isTrueOrFalse(missed)) consider({ ...missed, choices: missed.choices && rng.shuffle(missed.choices) }, 0);
  return best && { at: best.at, pick: { topic, q: best.q, secondGo: true } };
}

const api = { plan };

export default api;
