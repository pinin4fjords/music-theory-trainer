/* core/item-memory.js - which items of a skill have been asked, and which to ask next.
 *
 * A skill's card (core/srs.js) keeps, for each item met (core/practice-items.js), when it
 * was last asked, in minutes, negative if that answer was a miss. A skill taught again at
 * a higher grade shares what was met below, as most of its items are the same.
 *
 * Default export: the module's API object.
 *   note(items, labels, missed, now) -> `items` with an answer's labels added
 *   normalize(items)     -> a clean copy of stored items
 *   progress(srsMap, id) -> { met, total, missed: [label], unmet: [label] }
 *   isCovered(srsMap, id) -> whether enough of a skill's items are met to call it secure
 *   summary(srsMap, id)  -> "34 of 79 terms", by kind of item, or "" for a skill with one item
 *   hasMissBefore(srsMap, id, before) -> whether an item missed before then is still to be put right
 *   planner(srsMap)      -> chooses between questions while a session is built
 */
import music from "../music.js";
import objectives from "./objectives.js";
import practiceItems from "./practice-items.js";
import lists from "./practice-item-lists.js";

const MINUTE = 60000;
const SECURE_SHARE = 0.5;

const when = (stamp) => Math.abs(stamp);

function note(items, labels, missed, now) {
  const at = Math.max(1, Math.floor(now / MINUTE));
  return { ...items, ...Object.fromEntries(labels.map((label) => [label, missed.includes(label) ? -at : at])) };
}

function normalize(items) {
  if (!items || typeof items !== "object" || Array.isArray(items)) return {};
  return Object.fromEntries(Object.entries(items).filter(([, at]) => Number.isInteger(at) && at !== 0));
}

// The ids of one skill at every grade that has it.
const GRADES_OF = new Map();
Object.keys(lists).forEach((id) => {
  const stem = objectives.stem(id);
  GRADES_OF.set(stem, (GRADES_OF.get(stem) || []).concat(id));
});

/** What is remembered of the items skill `id` can ask, from whichever grade asked last. */
function remembered(srsMap, id) {
  const latest = {};
  (GRADES_OF.get(objectives.stem(id)) || [id]).forEach((other) => {
    const { items = {} } = (srsMap && srsMap[other]) || {};
    Object.entries(items).forEach(([label, at]) => {
      if (!(label in latest) || when(at) > when(latest[label])) latest[label] = at;
    });
  });
  return Object.fromEntries(practiceItems.listFor(id).filter((label) => label in latest).map((label) => [label, latest[label]]));
}

function progress(srsMap, id) {
  const known = remembered(srsMap, id);
  const all = practiceItems.listFor(id);
  return {
    met: Object.keys(known).length,
    total: all.length,
    missed: Object.keys(known).filter((label) => known[label] < 0),
    unmet: all.filter((label) => !(label in known)),
  };
}

// A skill confirmed before its items were recorded keeps that standing.
function isCovered(srsMap, id) {
  const card = srsMap && srsMap[id];
  if (!card || card.confirmedBefore || !Object.keys(card.items || {}).length) return true;
  const { met, total } = progress(srsMap, id);
  return met >= total * SECURE_SHARE;
}

function summary(srsMap, id) {
  const { unmet, total } = progress(srsMap, id);
  if (total < 2) return "";
  const kinds = new Map();
  practiceItems.listFor(id).forEach((label) => {
    const { noun } = practiceItems.KINDS[practiceItems.kindOf(label)];
    const count = kinds.get(noun) || { met: 0, all: 0 };
    count.all++;
    if (!unmet.includes(label)) count.met++;
    kinds.set(noun, count);
  });
  const plural = (noun) => (noun.startsWith("kind of ") ? noun.replace("kind", "kinds") : noun.endsWith("s") ? noun : `${noun}s`);
  return music.andList([...kinds].map(([noun, { met, all }]) => `${met} of ${all} ${all === 1 ? noun : plural(noun)}`));
}

// What a set on one piece of music asks depends on the music, so a miss there can't be
// brought back at will.
function hasMissBefore(srsMap, id, before) {
  const known = remembered(srsMap, id);
  return Object.keys(known).some((label) => known[label] < 0 && when(known[label]) * MINUTE < before && practiceItems.kindOf(label) !== "part");
}

// How many questions to draw in search of the one most needed. A skill with a long list
// needs many, and its questions are quick to make; the slowest vary only in their key.
const MOST_DRAWS = 400;
const drawsFor = (id) => (/^(analysis|harmony\.(compose|four-part|melody|writing))\./.test(id)
  ? 8 : Math.min(MOST_DRAWS, Math.max(20, 5 * practiceItems.listFor(id).length)));

// A learner could guess at what they last missed, or have not yet met, from a short list, as
// the item is often the answer. So a kind of item with this few is left to chance, which soon
// brings them all round, and one with rather more steers the choice only half the time.
const LEFT_TO_CHANCE = 3;
const HALF_THE_TIME = 12;

// Whether each of skill `id`'s kinds of item steers the choice of one question.
function steering(id, rng) {
  const counts = {};
  practiceItems.listFor(id).forEach((label) => { const kind = practiceItems.kindOf(label); counts[kind] = (counts[kind] || 0) + 1; });
  const steers = Object.fromEntries(Object.entries(counts)
    .map(([kind, n]) => [kind, n > HALF_THE_TIME || (n > LEFT_TO_CHANCE && rng.bool())]));
  return (label) => !!steers[practiceItems.kindOf(label)];
}

/**
 * Judges the questions drawn for a session. `forSkill(id, rng, aim)` gives what to look for in
 * one question: `draws`, the most to draw, and `need(q)`, from 0 to 1, where 1 ends the search.
 * Wanted first is an item last missed, then one never asked, then one not asked lately;
 * an `aim` of "new" puts items never asked first. `asked(q)` keeps later questions off its items.
 */
function planner(srsMap) {
  const memory = new Map();
  const memoryOf = (id) => {
    const stem = objectives.stem(id);
    if (!memory.has(stem)) memory.set(stem, {});
    return memory.get(stem);
  };
  function forSkill(id, rng, aim) {
    const steers = steering(id, rng);
    const known = { ...remembered(srsMap, id), ...memoryOf(id) };
    const listed = practiceItems.listFor(id).filter(steers);
    // The half of `labels` asked longest ago. Not strictly the oldest, which could be foreseen.
    const oldest = (labels) => {
      const times = labels.map((label) => when(known[label])).sort((x, y) => x - y);
      return labels.filter((label) => when(known[label]) <= times[Math.floor((times.length - 1) / 2)]);
    };
    const missed = oldest(listed.filter((label) => known[label] < 0));
    const unmet = listed.filter((label) => !(label in known));
    const wanted = (aim === "new" ? [unmet, missed] : [missed, unmet]).filter((labels) => labels.length);
    if (!wanted.length) wanted.push(oldest(listed));
    const need = (q) => {
      const labels = practiceItems.of(q).filter(steers);
      const at = wanted.findIndex((group) => labels.some((label) => group.includes(label)));
      return at < 0 ? 0 : 1 / (at + 1);
    };
    return listed.length ? { draws: drawsFor(id), need } : { draws: 1, need: () => 1 };
  }
  function asked(q) {
    const known = memoryOf(q.meta.objectiveId);
    practiceItems.of(q).forEach((label) => { known[label] = Infinity; });
  }
  return { forSkill, asked };
}

const api = { SECURE_SHARE, note, normalize, progress, isCovered, summary, hasMissBefore, planner };

export default api;
