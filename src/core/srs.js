/** core/srs.js - spaced-repetition scheduling (Leitner + response signals).
 *
 * One card of state per learning-objective id. A correct answer promotes it to a
 * higher Leitner box (seen less often); a miss demotes it. A miss, or a due card's
 * answer short of a full pass, brings it back by the next day, whatever its box, and
 * only an answer on a later day puts it right (itemMemory.recentFrom).
 * Each box maps to a review interval that roughly doubles, so well-known objectives
 * fade into the background while weak ones keep coming back.
 *
 * A skill missed on most of its last few days is stuck (isStuck). Asking it daily teaches
 * nothing, so it waits an extra day between tries until it is right again.
 *
 * Beyond pass/fail, cards track accuracy, over all answers and over recent ones, and a rolling response time, so the
 * session builder can resurface genuinely weak or hesitant objectives first - not
 * just whatever is nominally "due".
 *
 * Review intervals count local calendar days: a card due in one day comes due at
 * the start of tomorrow, whatever time it was answered today. A correct answer
 * promotes only a card that is due, so a box climbs at most once a day however
 * many times the objective comes up in one sitting.
 *
 * Deterministic: callers pass `now` (ms epoch); nothing reads the clock. Day
 * boundaries follow the runtime's local timezone.
 *
 * A card also keeps which of the skill's items have been asked (core/item-memory.js).
 *
 * Default export: the module's API object.
 *
 * @typedef {{ box: number, seen: number, correct: number, streak: number,
 *   lapses: number, avgMs: number|null, lastSeen: number|null,
 *   dueAt: number|null, evidence: number, earned: number,
 *   recentEvidence?: number, recentEarned?: number, recentAsOf?: number,
 *   promotionCredit: number, assisted: number, items: Record<string, number>, recent: string,
 *   confirmedBefore?: boolean }} Card `recent` has a digit for each of the last days
 *   asked, latest last: 1 if that day's first answer was right, 0 if it was a miss.
 *   `recentEvidence` and `recentEarned` are `evidence` and `earned` with older answers fading out,
 *   and `recentAsOf` is what `evidence` was when they were worked out.
 *   `confirmedBefore` marks a skill confirmed before its items were recorded.
 */
import itemMemory from "./item-memory.js";

// Goes up by one with any change to when skills come due, so that answers logged under
// different rules can be told apart (core/answer-log.js).
const SCHEDULE = 2;

const MAX_BOX = 5;
const DAY = 86400000;

// Review interval for each Leitner box, in days. Box 0 is due immediately
// (still in the active rotation); higher boxes wait days, roughly doubling.
const BOX_DAYS = [0, 1, 2, 4, 8, 16];
const BOX_INTERVAL = BOX_DAYS.map((d) => d * DAY);

// A skill from a grade below the learner's own that they have always got right is most likely
// known, so a promotion takes it at least this far.
const KNOWN_BOX = 3;

// Response times above this are treated as "walked away", not slow recall.
const MAX_RESPONSE_MS = 60000;

// Guess guard: a brand-new topic (box 0) must be answered correctly twice in a
// row to graduate when the answer looks like a coin-flip - a sub-second reply
// (likely a misclick or lucky stab) or a question with very few options, where
// a blind guess already carries a high chance of landing. Cards past box 0 have
// survived earlier reviews, so a single lucky answer there matters far less.
const GUESS_MS = 900;
const GUESS_MAX_CHOICES = 2;
const CONFIRM_STREAK = 2;

// Graded quality bands (used when a caller passes a 0..1 `quality`): a full
// success promotes, a near miss holds the box (neither reward nor punish the
// schedule), and a poor attempt demotes like an outright miss.
const QUALITY_PASS = 0.8;
const QUALITY_HOLD = 0.5;
const CONFIRMED_EVIDENCE = 2;

// Recent accuracy counts each answer this much for every full-confidence one given after it.
// The counts then add up to RECENT_WEIGHT at most.
const RECENT_DECAY = 0.8;
const RECENT_WEIGHT = 1 / (1 - RECENT_DECAY);

// A skill is stuck once this many of its last RECENT_DAYS days were misses, the latest
// among them. Asking for fewer misses would catch many learners who are slowly improving.
const RECENT_DAYS = 7;
const STUCK_MISSES = 5;
const STUCK_WAIT = 2; // days between tries

function clamp01(x) {
  return Math.max(0, Math.min(1, x));
}

function defaultCard() {
  return {
    box: 0, seen: 0, correct: 0, streak: 0, lapses: 0,
    avgMs: null, lastSeen: null, dueAt: null,
    evidence: 0, earned: 0, recentEvidence: 0, recentEarned: 0, recentAsOf: 0, promotionCredit: 0,
    skipped: 0, // boxes jumped over on the way to KNOWN_BOX, until the next promotion bears them out
    assisted: 0, // how many of `seen` were answered with help
    items: {},
    recent: "",
  };
}

function normalizeCard(card) {
  const source = card || {};
  const defaults = defaultCard();
  const c = Object.assign({}, defaults, source);
  Object.keys(defaults).forEach((k) => {
    if (k !== "items" && k !== "recent" && !Number.isFinite(c[k])) c[k] = defaults[k];
  });
  if (!c.items || typeof c.items !== "object") c.items = {};
  if (typeof c.recent !== "string" || !/^[01]*$/.test(c.recent)) c.recent = "";
  c.recent = c.recent.slice(-RECENT_DAYS);
  c.box = clampBox(Math.floor(c.box));
  if (typeof source.evidence !== "number" || source.evidence < 0 || (source.evidence === 0 && c.seen > 0)) {
    c.evidence = c.seen || 0;
  }
  if (typeof source.earned !== "number" || source.earned < 0 || (source.earned === 0 && c.correct > 0)) {
    c.earned = c.correct || 0;
  }
  // An older copy of the app adds to the totals alone, so recent sums that don't go with them
  // start again from the accuracy they give.
  if (c.recentAsOf !== c.evidence) {
    c.recentEvidence = Math.min(c.evidence, RECENT_WEIGHT);
    c.recentEarned = c.evidence ? c.recentEvidence * Math.min(1, c.earned / c.evidence) : 0;
    c.recentAsOf = c.evidence;
  }
  // A whole credit is always spent on a promotion, so only a fraction can carry over.
  if (c.promotionCredit < 0 || c.promotionCredit >= 1) c.promotionCredit = 0;
  return c;
}

function clampBox(b) {
  return Math.max(0, Math.min(MAX_BOX, b));
}

function intervalMs(box) {
  return BOX_INTERVAL[clampBox(box)];
}

function startOfDay(ms, addDays) {
  const d = new Date(ms);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + (addDays || 0)).getTime();
}

// Local calendar date (YYYY-MM-DD) for day-keyed records such as streaks.
/** The day of a dayKey as a number, one more for each day. */
const dayNumber = (key) => Date.parse(key) / DAY; // a date alone is read as UTC, where every day is as long

function dayKey(ms) {
  const d = new Date(ms);
  const pad = (n) => String(n).padStart(2, "0");
  return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
}

function isDayKey(v) {
  return typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));
}

// When a card answered at `now` into `box` next comes due: immediately for box
// 0, otherwise the start of the local day `intervalMs(box)` days on.
function dueFrom(now, box) {
  const days = BOX_DAYS[clampBox(box)];
  return days ? startOfDay(now, days) : now;
}

/**
 * Apply an answer to a card, returning a NEW card (no mutation).
 *
 * `quality` (optional, 0..1) grades a partial attempt - e.g. a sung phrase
 * where most but not all notes matched - so a near miss holds the card's box
 * rather than being scored as an outright failure. When omitted the boolean
 * `correct` decides the outcome, exactly as a two-way answer does.
 *
 * `choices` (optional) is the number of options the answer was picked from; a
 * small count feeds the guess guard on brand-new cards.
 *
 * `untimed` (optional) marks an answer whose time says nothing of hesitation,
 * such as one given while reading a lesson. It stays out of the average, but
 * the guess guard still applies.
 *
 * `assisted` (optional) marks an answer given with practice help. It earns half
 * credit at most, which holds the card in its box, and a due card comes back by the
 * next day, whatever its box, for the skill to be shown unaided.
 *
 * `below` (optional) marks a skill of a lower grade than the learner is working at.
 *
 * `items` (optional) are the labels of what the question was on (core/practice-items.js),
 * and `missedItems` those of them got wrong. If not given, that is all or none, by `correct`.
 *
 * @param {Card} card
 * @param {{ correct: boolean, responseMs?: number, now: number,
 *   quality?: number, choices?: number, confidence?: number, untimed?: boolean, assisted?: boolean,
 *   below?: boolean, items?: string[], missedItems?: string[] }} result
 * @returns {Card}
 */
function update(card, result) {
  const c = normalizeCard(card);
  const now = result.now;
  const wasDue = isDue(c, now);
  const confidence = typeof result.confidence === "number" && isFinite(result.confidence)
    ? clamp01(result.confidence) : 1;

  const graded = typeof result.quality === "number" && isFinite(result.quality);
  const full = graded ? clamp01(result.quality) : result.correct ? 1 : 0;
  const quality = result.assisted ? Math.min(full, QUALITY_HOLD) : full;
  const outcome = quality >= QUALITY_PASS ? "pass" : quality >= QUALITY_HOLD ? "hold" : "miss";

  const responseMs = (typeof result.responseMs === "number" && result.responseMs >= 0)
    ? Math.min(result.responseMs, MAX_RESPONSE_MS) : null;

  const recent = itemMemory.recentFrom(now);
  if (result.items && result.items.length) {
    if (isConfirmed(c) && !Object.keys(c.items).length) c.confirmedBefore = true;
    const missed = result.missedItems || (result.correct ? [] : result.items);
    c.items = itemMemory.note(c.items, result.items, missed.concat(itemMemory.missedFrom(c.items, recent)), now);
  }
  const askedToday = c.seen > 0 && c.lastSeen >= recent;
  const justFellShort = askedToday && c.streak === 0;
  // A right answer that needed help says neither.
  const missedIt = outcome === "miss" || !result.correct;
  if (!askedToday && (missedIt || outcome === "pass")) c.recent = (c.recent + (missedIt ? "0" : "1")).slice(-RECENT_DAYS);

  c.seen += 1;
  c.evidence += confidence;
  c.earned += confidence * quality;
  const fade = RECENT_DECAY ** confidence;
  c.recentEvidence = c.recentEvidence * fade + confidence;
  c.recentEarned = c.recentEarned * fade + confidence * quality;
  c.recentAsOf = c.evidence;
  if (result.assisted) c.assisted += 1;

  if (outcome === "pass") {
    c.correct += 1;
    if (!justFellShort) c.streak += 1;
    if (wasDue && !justFellShort) {
      const fewChoices = typeof result.choices === "number" && result.choices <= GUESS_MAX_CHOICES;
      const looksLikeGuess = (responseMs != null && responseMs < GUESS_MS) || fewChoices;
      const unconfirmedNewCard = c.box === 0 && c.streak < CONFIRM_STREAK;
      if (!(unconfirmedNewCard && looksLikeGuess)) c.promotionCredit += confidence;
      if (c.promotionCredit >= 1) {
        c.box = clampBox(c.box + 1);
        c.skipped = result.below && c.correct === c.seen ? Math.max(0, KNOWN_BOX - c.box) : 0;
        c.box += c.skipped;
        c.promotionCredit -= 1;
      }
    }
  } else if (outcome === "hold") {
    c.streak = 0;
    c.promotionCredit = 0;
  } else {
    c.streak = 0;
    c.lapses += 1;
    c.promotionCredit = 0;
    if (confidence >= 1) {
      c.box = c.box <= 1 ? 0 : clampBox(c.box - 1);
      c.skipped = 0;
    }
  }

  if (responseMs != null && !result.untimed) {
    c.avgMs = c.avgMs == null ? responseMs : Math.round(c.avgMs * 0.7 + responseMs * 0.3);
  }

  c.lastSeen = now;
  if (wasDue || outcome === "miss") {
    c.dueAt = isStuck(c) ? startOfDay(now, STUCK_WAIT)
      : dueFrom(now, outcome !== "pass" ? Math.min(c.box, 1) : justFellShort ? 1 : c.box);
  }
  return c;
}

/** The share of answers right, with older ones counting for less, or null if there are none. */
function recentAccuracy(card) {
  const c = normalizeCard(card);
  return c.recentEvidence ? c.recentEarned / c.recentEvidence : null;
}

function evidence(card) {
  return card ? normalizeCard(card).evidence : 0;
}

function isConfirmed(card) {
  return evidence(card) >= CONFIRMED_EVIDENCE;
}

function isDue(card, now) {
  if (!card || card.dueAt == null) return true; // never scheduled => due
  return card.dueAt <= now;
}

/** Whether a skill keeps being missed, day after day. A right answer on a later day ends it. */
function isStuck(card) {
  const { recent } = normalizeCard(card);
  return recent.endsWith("0") && recent.replaceAll("1", "").length >= STUCK_MISSES;
}

/**
 * Whether practice should leave a skill alone for now, because it is stuck and was tried lately.
 * A due date further off than that comes from a clock that was wrong, so it is ignored.
 */
function isResting(card, now) {
  return isStuck(card) && !isDue(card, now) && card.dueAt <= startOfDay(now, STUCK_WAIT);
}

/**
 * Where a card stands in the schedule. "missed" is a due card whose latest
 * answer was not a full pass.
 * @returns {"unseen"|"missed"|"due"|"later"}
 */
function tier(card, now) {
  const c = normalizeCard(card);
  if (!c.seen) return "unseen";
  if (!isDue(c, now)) return "later";
  return c.streak === 0 ? "missed" : "due";
}

/**
 * Urgency score: higher means "practise sooner". Tiers, in order:
 *   never-seen  >  due (missed or not)  >  not yet due.
 * Due cards rank by  low box  >  poor recent accuracy  >  overdue  >  slow/hesitant.
 * Not-yet-due cards rank by how far through their interval they are (the
 * least recently practised for their box first), then poor recent accuracy, so the
 * spare slots they fill rotate rather than repeating the same few.
 */
function priority(card, now) {
  const c = normalizeCard(card);
  const at = tier(c, now);
  if (at === "unseen") return 1e12;
  const box = clampBox(c.box);
  const acc = recentAccuracy(c);
  const slow = c.avgMs != null ? Math.min(c.avgMs, MAX_RESPONSE_MS) / MAX_RESPONSE_MS : 0;
  const tail = (1 - acc) * 1e6 + slow * 100;
  if (at === "later") {
    const since = c.lastSeen == null ? c.dueAt : c.lastSeen;
    const progress = c.dueAt > since ? Math.max(0, now - since) / (c.dueAt - since) : 0;
    return Math.min(1, progress) * 1e8 + tail;
  }
  const overdue = c.dueAt == null ? DAY : Math.max(0, now - c.dueAt);
  return 1e10
    + (MAX_BOX - box) * 1e8 // weakest boxes dominate
    + Math.min(overdue / DAY, 1e3) * 1e3
    + tail;
}

// A 0..1 "needs work" score for analytics/weak-area surfacing.
function weakness(card) {
  const c = normalizeCard(card);
  if (!c.evidence) return 0.5; // unknown: neutral-high
  const acc = recentAccuracy(c);
  const boxFactor = 1 - clampBox(c.box) / MAX_BOX;
  return Math.max(0, Math.min(1, 0.6 * (1 - acc) + 0.4 * boxFactor));
}

const api = {
  SCHEDULE, MAX_BOX, BOX_INTERVAL, DAY, CONFIRMED_EVIDENCE, QUALITY_PASS,
  defaultCard, normalizeCard, update, intervalMs, dueFrom, dayKey, dayNumber, isDayKey, startOfDay, recentAccuracy, evidence, isConfirmed,
  isDue, isStuck, isResting, tier, priority, weakness, clampBox,
};

export default api;
