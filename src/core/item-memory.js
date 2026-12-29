// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* core/item-memory.js - which items of a skill have been asked, and which to ask next.
 *
 * A skill's card (core/srs.js) keeps, for each item met (core/practice-items.js), when it
 * was last asked, in minutes, negative if it was got wrong. A skill that carries on at
 * another grade shares what was met there, as most of its items are the same.
 *
 * Default export: the module's API object.
 *   note(items, labels, missed, now) -> `items` with an answer's labels added
 *   recentFrom(now)      -> the time (ms) from which a miss is too recent for an answer at `now` to put right
 *   missedFrom(items, time) -> labels of the items last got wrong at `time` (ms) or later
 *   normalize(items)     -> a clean copy of stored items
 *   isTooSoon(missed, later), merge(a, b) -> for combining two devices' progress
 *   progress(srsMap, id) -> { met, total, missed: [label], unmet: [label] }
 *   learnt(srsMap, id)   -> { right, needed }: how many items were right when last asked, up to the number a skill needs to be secure
 *   isCovered(srsMap, id) -> whether enough items were right when last asked for a skill to be secure
 *   summary(srsMap, id)  -> "34 of 79 terms", by kind of item; "" if none is met or there is only one
 *   missedSince(srsMap, id) -> when the miss longest left to put right was made, in ms, or null
 *   planner(srsMap)      -> chooses between questions while a session is built
 */
import music from "../music.js";
import manifest from "./curriculum-manifest.js";
import objectives from "./objectives.js";
import practiceItems from "./practice-items.js";
import lists from "./practice-item-lists.js";

const MINUTE = 60000;
const APART = 6 * 60 * MINUTE;

const when = (stamp) => Math.abs(stamp);

function note(items, labels, missed, now) {
  const at = Math.max(1, Math.floor(now / MINUTE));
  return { ...items, ...Object.fromEntries(labels.map((label) => [label, missed.includes(label) ? -at : at])) };
}

// An answer puts a miss right on a later day, and hours later, so not just after midnight.
const recentFrom = (now) => Math.min(new Date(now).setHours(0, 0, 0, 0), now - APART);

const missedFrom = (items, time) => Object.keys(items).filter((label) => -items[label] * MINUTE >= time);

/** Whether an answer at `later` came too soon after a miss at `missed` (both ms) to put it right, on any device's calendar. */
const isTooSoon = (missed, later) => later - missed < APART;

/** The items of two copies of a card, each with the later of its stamps. */
function merge(a, b) {
  const out = { ...a, ...b };
  const inB = new Set(Object.keys(b));
  Object.keys(a).filter((label) => inB.has(label)).forEach((label) => {
    const right = Math.max(a[label], b[label]), miss = Math.min(a[label], b[label]);
    if (miss < 0 && right > 0) out[label] = isTooSoon(-miss * MINUTE, right * MINUTE) ? miss : right;
    else out[label] = right > 0 ? right : miss;
  });
  return out;
}

function normalize(items) {
  if (!items || typeof items !== "object" || Array.isArray(items)) return {};
  return Object.fromEntries(Object.entries(items).filter(([, at]) => Number.isInteger(at) && at !== 0));
}

// Each skill's ids at every grade, as one shared list. Ids are linked as in session.gradeLadder.
const FAMILY = new Map();
function join(a, b) {
  const [to, from] = [FAMILY.get(a) || [a], FAMILY.get(b) || [b]];
  if (to !== from) to.push(...from);
  to.forEach((id) => FAMILY.set(id, to));
}
const firstWith = {};
Object.keys(lists).forEach((id) => {
  join(firstWith[objectives.stem(id)] ??= id, id);
  (manifest.CARRIES_ON[id] || []).forEach((below) => join(id, below));
});
const familyOf = (id) => FAMILY.get(id) || [id];

const itemsByGrade = (srsMap, id) => familyOf(id).map((other) => srsMap && srsMap[other] && srsMap[other].items).filter(Boolean);

// The latest of the stamps an item has, or 0. A miss at one grade outlasts a right answer
// at another that came too soon to put it right.
function latest(records, label) {
  const stamps = records.map((items) => items[label] || 0);
  const right = Math.max(0, ...stamps), miss = Math.min(0, ...stamps);
  return miss && (-miss >= right || -miss * MINUTE >= recentFrom(right * MINUTE)) ? miss : right;
}

/** What is remembered of the items skill `id` can ask, from whichever grade asked last. */
function remembered(srsMap, id) {
  const records = itemsByGrade(srsMap, id);
  if (!records.length) return {};
  return Object.fromEntries(practiceItems.listFor(id).map((label) => [label, latest(records, label)]).filter(([, at]) => at));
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

// A list to learn needs half its items right, and a rule this many different cases.
const RULE_CASES = 4;

function learnt(srsMap, id) {
  const all = practiceItems.listFor(id);
  const half = Math.ceil(all.length / 2);
  const needed = practiceItems.isMemorised(id) ? half : Math.min(half, RULE_CASES);
  const records = itemsByGrade(srsMap, id);
  let right = 0;
  for (let i = 0; i < all.length && right < needed; i++) if (latest(records, all[i]) > 0) right++;
  return { right, needed };
}

// A rule confirmed before its items were recorded keeps that standing. A list doesn't, as
// answers on a few of its items say little about the rest.
function isCovered(srsMap, id) {
  const card = srsMap && srsMap[id];
  if (!card) return true;
  if (!practiceItems.isMemorised(id) && (card.confirmedBefore || !Object.keys(card.items || {}).length)) return true;
  const { right, needed } = learnt(srsMap, id);
  return right >= needed;
}

function summary(srsMap, id) {
  const known = remembered(srsMap, id);
  const all = practiceItems.listFor(id);
  if (all.length < 2 || !Object.keys(known).length) return "";
  const plural = (noun) => (noun.startsWith("kind of ") ? noun.replace("kind", "kinds") : `${noun}s`);
  return music.andList([...new Set(all.map(practiceItems.kindOf))].map((kind) => {
    const labels = all.filter((label) => practiceItems.kindOf(label) === kind);
    const { noun } = practiceItems.KINDS[kind];
    return `${labels.filter((label) => label in known).length} of ${labels.length} ${labels.length === 1 ? noun : plural(noun)}`;
  }));
}

// What a set on one piece of music asks depends on the music, so a miss there can't be
// brought back at will.
function missedSince(srsMap, id) {
  const known = remembered(srsMap, id);
  const misses = Object.keys(known).filter((label) => known[label] < 0 && practiceItems.kindOf(label) !== "part");
  return misses.length ? Math.min(...misses.map((label) => when(known[label]))) * MINUTE : null;
}

// A kind with this few items is left to chance, which soon brings them all round. The
// answer often follows from the item, so seeking one of so few would give it away.
const LEFT_TO_CHANCE = 3;

/**
 * Judges the questions drawn for a session. `forSkill(id, aim)` gives what to look for in one
 * question: `need(q)`, from 0 to 1, or -1 to repeat an item of a list; `enough`, the need that ends the search; and `draws`, the
 * most to draw, which is few where a question takes long to compose. Wanted first is an item last
 * missed, then one never asked, then one not asked lately; an `aim` of "new" puts items
 * never asked first. `asked(q)` keeps later questions off its items.
 *
 * Where the answer names the item, any question that offers it will do. If only one it
 * answered would, a learner could pick whichever choice they last missed. A second
 * question on one item of a list is the last resort, as the first would answer it.
 */
function planner(srsMap) {
  const memory = new Map();
  const askedIn = (id) => {
    const family = familyOf(id);
    if (!memory.has(family)) memory.set(family, {});
    return memory.get(family);
  };
  function forSkill(id, aim) {
    const known = { ...remembered(srsMap, id), ...askedIn(id) };
    const all = practiceItems.listFor(id);
    const kinds = all.map(practiceItems.kindOf);
    const listed = all.filter((label, i) => kinds.filter((kind) => kind === kinds[i]).length > LEFT_TO_CHANCE);
    if (!listed.length) return ANY;
    // The half of `labels` asked longest ago. Not strictly the oldest, which could be foreseen.
    const oldest = (labels) => {
      const times = labels.map((label) => when(known[label])).sort((x, y) => x - y);
      return labels.filter((label) => when(known[label]) <= times[Math.floor((times.length - 1) / 2)]);
    };
    const missed = oldest(listed.filter((label) => known[label] < 0));
    const unmet = listed.filter((label) => !(label in known));
    const wanted = (aim === "new" ? [unmet, missed] : [missed, unmet]).filter((labels) => labels.length);
    if (!wanted.length) wanted.push(oldest(listed));
    const groups = wanted.map((labels) => new Set(labels.map((label) => label.toLowerCase())));
    const isList = practiceItems.isMemorised(id);
    const isRepeat = (q) => isList && practiceItems.of(q).every((label) => known[label] === Infinity);
    const need = (q) => {
      if (isRepeat(q)) return -1;
      const offered = practiceItems.offered(q).map((label) => label.toLowerCase());
      const at = groups.findIndex((group) => offered.some((label) => group.has(label)));
      return at < 0 ? 0 : 1 / (at + 1);
    };
    return practiceItems.isSlow(id) ? { need, draws: 4, enough: 0.5 }
      : { need, draws: Math.min(400, Math.max(20, 5 * all.length)), enough: 1 };
  }
  function asked(q) {
    const known = askedIn(q.meta.objectiveId);
    practiceItems.of(q).forEach((label) => { known[label] = Infinity; });
  }
  return { forSkill, asked };
}

/** What `forSkill` gives when any question will do. */
const ANY = { need: () => 1, draws: 1, enough: 1 };

const api = { ANY, note, recentFrom, missedFrom, normalize, isTooSoon, merge, progress, learnt, isCovered, summary, missedSince, planner };

export default api;
