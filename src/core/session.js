/* core/session.js - session assembly.
 *
 * Turns the curriculum + the learner's SRS state into a concrete list of
 * questions for one practice run. Responsibilities:
 *   - Filter one curriculum's topics (written theory or aural) to the chosen
 *     grade, plus lower grades as foundation review. A session never mixes the
 *     two curricula.
 *   - Order the candidate pool by SRS urgency (unseen, then weak / overdue), and
 *     where urgency ties, spread it over the strands and alternate
 *     writing-on-the-staff and choice objectives.
 *   - Keep a share of each session for items not yet met, or missed, in skills that
 *     are not due, and in every skill choose the question whose items need it most.
 *   - Keep places for terms, signs and names while a list of them is less than half known,
 *     whether or not it is due.
 *   - Give most of the places for items not yet met to reviews while more are due than
 *     sessions can hold (core/backlog.js).
 *   - Leave out stuck skills tried in the last day or so (srs.isResting).
 *   - Generate distinct questions (no repeat within a session).
 *   - Validate every generated question and SKIP invalid ones gracefully,
 *     logging a structured warning, so one bad generator never crashes practice.
 *
 * Deterministic: given the same content, state, seed and `now`, it builds the
 * same session - which is what the tests assert.
 *
 * Default export: the module's API object.
 */
import topicsApi from "./topics.js";
import validate from "./validate.js";
import srs from "./srs.js";
import objectivesApi from "./objectives.js";
import strands from "./strands.js";
import manifest from "./curriculum-manifest.js";
import itemMemory from "./item-memory.js";
import practiceItems from "./practice-items.js";
import analytics from "./analytics.js";
import backlog from "./backlog.js";

const SESSION_LEN = 10;

// Topic domains. Untagged written topics default to
// Theory and aural topics are always Aural (see core/topics.js).
// Physics/History are hand-tagged on the handful of existing topics whose
// content is genuinely acoustics or historical-fact flavour, not invented.
const DOMAINS = ["Theory", "Aural", "Physics", "History"];

// avgMs at/above this reads as "the learner visibly struggled or thought
// hard", not just normal recall time. srs.MAX_RESPONSE_MS (60s) is the
// outlier cap for the whole scale; this is a third of that.
const HIGH_EFFORT_MS = 20000;

// Overridable sink for structured warnings about invalid generated questions.
let warn = function (info) {
  if (typeof console !== "undefined" && console.warn) {
    console.warn("[content] invalid question skipped", info);
  }
};
function setWarn(fn) { warn = fn; }

// Written-theory topics; code that wants every topic across both curricula
// uses topics.js's list instead.
function allTopics(content) {
  return topicsApi.list(content, { curriculum: "written" });
}

/** @param {"written"|"aural"} [curriculum] defaults to written */
function quizableTopics(content, curriculum) {
  return topicsApi.list(content, { curriculum: curriculum || "written", quizable: true });
}

function auralTopics(content) {
  return quizableTopics(content, "aural");
}

/**
 * The practice pool for a grade: one curriculum's quizable topics at that grade
 * and below. Initial Grade (aural grade 0) is a standalone entry section, not
 * foundation review, so it has a pool of its own and is in no other.
 * @param {"written"|"aural"} [curriculum] defaults to written
 */
function gradeTopics(content, grade, curriculum) {
  return quizableTopics(content, curriculum)
    .filter((t) => (grade === 0 ? t.grade === 0 : t.grade > 0 && t.grade <= (grade || 4)));
}

function unitOf(topic, objective) {
  return Object.assign({}, topic, { scheduledObjectiveId: objective.id, scheduledObjective: objective });
}

/** The unit that drills only `objectiveId` of `topic`, or null if the topic has no such objective. */
function objectiveUnit(topic, objectiveId) {
  const objective = (topic.objectives || []).find((o) => o.id === objectiveId);
  return objective ? unitOf(topic, objective) : null;
}

/** A stored reference to a whole topic or one objective unit, as unitFor reads it back. */
function unitRef(unit) {
  return { topicId: unit.id, objectiveId: unit.scheduledObjectiveId || null };
}

/** The quizable topic, or objective unit, that `ref` names; null if content no longer has it. */
function unitFor(content, ref) {
  const topic = topicsApi.find(content, ref.topicId, { quizable: true });
  return topic && ref.objectiveId ? objectiveUnit(topic, ref.objectiveId) : topic;
}

function scheduleUnits(topics) {
  return (topics || []).flatMap((topic) => {
    if (topic.scheduledObjectiveId || !Array.isArray(topic.objectives) || !topic.objectives.length) return [topic];
    return topic.objectives.map((objective) => unitOf(topic, objective));
  });
}

/**
 * `unit` preceded by the units for the same skill at lower grades, from `minGrade` up to
 * `maxGrade`, lowest grade first. Initial Grade is left out by default, as it is from
 * the other grades' sessions. A skill is the same at another grade if its id differs
 * only in the grade, or the manifest's CARRIES_ON says so.
 */
function gradeLadder(content, unit, maxGrade, minGrade = 1) {
  const lower = scheduleUnits(topicsApi.list(content, { quizable: true }).filter((t) => t.grade >= minGrade && t.grade < unit.grade));
  const stems = new Set();
  const linked = new Set();
  const follow = (id) => {
    stems.add(objectivesApi.stem(id));
    (manifest.CARRIES_ON[id] || []).forEach((below) => linked.add(below));
  };
  follow(unit.scheduledObjectiveId);
  // Links only lead down, so from the highest grade one pass finds them all, including
  // those reached through a grade above `maxGrade`.
  const rungs = new Map();
  lower.sort((a, b) => b.grade - a.grade).forEach((u) => {
    const id = u.scheduledObjectiveId;
    // Some objectives are shared by two topics; drill each once.
    if (rungs.has(id) || !(linked.has(id) || stems.has(objectivesApi.stem(id)))) return;
    follow(id);
    rungs.set(id, u);
  });
  const within = [...rungs.values()].filter((u) => u.grade <= maxGrade);
  return [...within.sort((a, b) => a.grade - b.grade), unit];
}

/**
 * An easier skill to practise when `unit` is too hard: the first of those it builds on, then of
 * the same skill at lower grades, nearest first, that is neither secure nor stuck itself. Writing
 * on the staff is not easier than choosing. Null if there is none.
 */
function easierUnit(content, unit, srsMap) {
  const needed = manifest.prerequisitesOf(cardKey(unit));
  const builtOn = scheduleUnits(quizableTopics(content)).filter((u) => needed.includes(cardKey(u)));
  const lower = gradeLadder(content, unit, unit.grade, 0).slice(0, -1).reverse();
  return builtOn.concat(lower).find((u) => !analytics.isSecure(srsMap, cardKey(u)) && !srs.isStuck(srsMap[cardKey(u)])
    && (answersOnStaff(unit) || !answersOnStaff(u))) || null;
}

/** A session heading for drilling `units`: the skill, and its grade span when there are several. */
function drillLabel(units) {
  const last = units[units.length - 1];
  const title = (last.scheduledObjective || last).title;
  return units.length > 1 ? `${title}, Grades ${units[0].grade}-${last.grade}` : title;
}

// Objectives answered by writing on the staff rather than picking a choice.
const STAFF_ANSWER_KINDS = new Set(["construct", "transcribe"]);

function answersOnStaff(unit) {
  return !!(unit.scheduledObjective && STAFF_ANSWER_KINDS.has(unit.scheduledObjective.taskKind));
}

// One from each list in turn, `first` leading; the longer list's remainder follows.
function alternate(first, second) {
  const out = [];
  for (let k = 0; k < Math.max(first.length, second.length); k++) {
    if (k < first.length) out.push(first[k]);
    if (k < second.length) out.push(second[k]);
  }
  return out;
}

function strandOf(unit) {
  return unit.scheduledObjective && strands.ofObjective(unit.scheduledObjective);
}

// The unit of `left` to ask before `unit` can be: the one at the bottom of what
// it builds on, or itself.
function firstNeeded(left, unit, needs) {
  const needed = left.find((other) => needs(cardKey(unit)).includes(cardKey(other)));
  return needed ? firstNeeded(left, needed, needs) : unit;
}

/**
 * Equally urgent units in the order to ask them: staff answers and choices
 * alternate, staff first, and each place goes to the strand with the fewest
 * units so far, counting any in `practised`. Listing order settles the rest.
 * When a unit's turn comes before that of one it builds on, by `needs(cardKey)`,
 * the one it builds on takes the place.
 * The syllabus lists reading before writing, and terms, signs and extracts
 * last, so on its own it would hold those back until everything else was done.
 */
function spread(units, practised = [], needs = (_key) => []) {
  const counts = new Map();
  const countOf = (unit) => counts.get(strandOf(unit)) || 0;
  const tally = (unit) => counts.set(strandOf(unit), countOf(unit) + 1);
  practised.forEach(tally);
  const left = units.slice();
  const out = [];
  let written = 0;
  while (left.length) {
    const wantStaff = 2 * written <= out.length;
    const ofKind = left.filter((unit) => answersOnStaff(unit) === wantStaff);
    // Having something to ask first counts as one more of its strand.
    const cost = (unit) => countOf(unit) + (firstNeeded(left, unit, needs) === unit ? 0 : 1);
    const next = firstNeeded(left, (ofKind.length ? ofKind : left).reduce((best, unit) => (cost(unit) < cost(best) ? unit : best)), needs);
    left.splice(left.indexOf(next), 1);
    tally(next);
    if (answersOnStaff(next)) written++;
    out.push(next);
  }
  return out;
}

// Consecutive items for which sameRun holds, as arrays.
function runs(items, sameRun) {
  const out = [];
  for (const item of items) {
    const last = out[out.length - 1];
    if (last && sameRun(last[0], item)) last.push(item);
    else out.push([item]);
  }
  return out;
}

function cardKey(topic) {
  return topic.scheduledObjectiveId || topic.id;
}

function unitCard(srsMap, topic) {
  const map = srsMap || {};
  return map[cardKey(topic)] || map[topic.id];
}

// One unit per card: some objectives are shared by two topics. The higher
// grade's unit is kept, as orderPool would rank it first.
function uniqueUnits(units) {
  const byKey = new Map();
  for (const unit of units) {
    const kept = byKey.get(cardKey(unit));
    if (!kept || (unit.grade || 0) > (kept.grade || 0)) byKey.set(cardKey(unit), unit);
  }
  return [...byKey.values()];
}

// Order the candidate pool by urgency: unseen, then due, then not-yet-due
// objectives, weakest first within each (see srs.priority). Ties, such as a
// run of unseen objectives, go to the higher grade, nearest the one being
// studied, and within a grade to what the exam asks for, then are spread over the
// strands, those least practised at that grade first. Due misses are lifted to alternate with the
// unseen objectives: a grade can hold weeks of unseen ones, and a missed skill
// should come back within days without halting progress.
function orderPool(topics, srsMap, now) {
  const scored = uniqueUnits(scheduleUnits(topics)).map((t) => {
    const card = unitCard(srsMap, t);
    return { t, p: srs.priority(card, now), tier: srs.tier(card, now), grade: t.grade || 0, extra: Number(manifest.isEnrichment(cardKey(t))) };
  });
  scored.sort((a, b) => b.p - a.p || b.grade - a.grade || a.extra - b.extra);
  const tied = (a, b) => a.p === b.p && a.grade === b.grade && a.extra === b.extra;
  const tierOf = new Map(scored.map((x) => [x.t, x.tier]));
  const ranked = runs(scored, tied).flatMap((run) => {
    if (run.length === 1) return [run[0].t];
    const practised = scored.filter((x) => x.tier !== "unseen" && x.grade === run[0].grade && !tied(x, run[0]));
    return spread(run.map((x) => x.t), practised.map((x) => x.t), manifest.prerequisitesOf);
  });

  const missed = [], unseen = [], rest = [];
  for (const unit of ranked) {
    const tier = tierOf.get(unit);
    (tier === "missed" ? missed : tier === "unseen" ? unseen : rest).push(unit);
  }
  return alternate(missed, unseen).concat(rest);
}

// A question's wording and answer.
const wording = (q) => q.answer + "¦" + q.prompt;

// A stable signature so a session never shows the same question twice: its
// wording, with the notes it sets to write, sing, tap or name by ear. A real excerpt, or
// the work a score is from, is its own signature, as one question on it can give away the
// answer to another.
function qSig(q) {
  const { excerptId, heard = "" } = (q.meta && q.meta.stimulus) || {};
  const { work, excerpt } = q.meta || {};
  return work || excerptId || excerpt || [wording(q), heard, ...[q.buildTask, q.micTask].map((x) => JSON.stringify(x) || "")].join("¦");
}

// The bars an excerpt's signature names, as in "lieder-josephine-lang-abschied-m19-22".
const BARS = /^(.*)-m(\d+)-(\d+)(?:-[a-z]+)?$/;

/** Whether `sig` is in `seen`, or is an excerpt that shares bars with one that is: its score would show them. */
function isRepeat(sig, seen) {
  if (seen.has(sig)) return true;
  const [, piece, first, last] = BARS.exec(sig) || [];
  return !!piece && [...seen].some((other) => {
    const [, otherPiece, from, to] = BARS.exec(other) || [];
    return otherPiece === piece && +from <= +last && +to >= +first;
  });
}

// Whether a question plays a phrase composed for it that its signature does not
// show. A scaffolded stimulus is one of a fixed few, and a line or rhythm to
// perform is in the signature, but the music for a tapped pulse is not.
function playsNewMusic(q) {
  const stimulus = q.meta && q.meta.stimulus;
  return !!stimulus && stimulus.source === "generated" && !stimulus.heard && stimulus.class !== "scaffolded" && (!q.micTask || q.micTask.type === "pulse");
}

// How many times to go round a pool without finding a new question before
// taking it to have run out.
const DRY_PASSES = 10;

// How many times to try a topic for one valid question the session hasn't had.
const MOST_TRIES = 15;

function generate(topic, rng) {
  return topic.scheduledObjectiveId && typeof topic.questions.forObjective === "function"
    ? topic.questions.forObjective(topic.scheduledObjectiveId, rng)
    : topic.questions(rng);
}

// A valid question from `topic` that `isFresh` allows, or null. It is the one that `plan`
// (core/item-memory.js) needs most of several of the form first drawn: a search across
// forms would ask mostly the one with the most to look for.
function drawQuestion(topic, rng, isFresh, { need, draws, enough }) {
  let best = null, most = -Infinity, form;
  for (let i = 0; best ? i < draws && most < enough : i < MOST_TRIES; i++) {
    let q;
    try {
      q = generate(topic, rng);
    } catch (err) {
      warn({ topicId: topic.id, reason: "generator threw: " + (err && err.message) });
      break; // skip this topic this round
    }
    const result = validate.validateQuestion(q);
    if (!result.ok) {
      warn({ topicId: topic.id, reason: result.errors.join("; ") });
      continue; // try regenerating
    }
    if (!isFresh(q) || (form && practiceItems.formOf(q) !== form)) continue;
    const needed = need(q);
    if (needed > most) [best, most] = [q, needed];
    // A form with one item, once asked, has only repeats to offer.
    if (needed >= 0) form ??= draws > 1 && practiceItems.formOf(q);
  }
  return best;
}

// `topic` itself if it is a unit for one skill, or the unit for one of its skills, drawn as
// often as its questions are on it.
function skillUnit(topic, rng) {
  if (topic.scheduledObjectiveId || !topic.objectives) return topic;
  const { objectiveId } = topic.questions(rng).meta;
  return objectiveUnit(topic, objectiveId) || topic;
}

// Build distinct, valid questions by drawing topics round-robin from `pool`.
// An optional shared `seen` set lets several assemble() calls avoid producing
// the same question across pools (used when interleaving grades), and `sigOf`
// decides which questions are the same. `planner` chooses questions by their items.
function assemble(pool, n, rng, seen, sigOf = qSig, planner = null) {
  if (!pool.length) return [];
  seen = seen || new Set();
  const isFresh = (q) => !isRepeat(sigOf(q), seen) || playsNewMusic(q);
  const out = [];
  let i = 0, dry = 0;
  while (out.length < n && dry < pool.length * DRY_PASSES) {
    dry++;
    const topic = pool[i % pool.length];
    i++;
    const unit = planner ? skillUnit(topic, rng) : topic;
    const q = drawQuestion(unit, rng, isFresh, planner ? planner.forSkill(unit.scheduledObjectiveId, unit.aim) : itemMemory.ANY);
    if (!q) continue;
    seen.add(sigOf(q));
    if (planner) planner.asked(q);
    out.push({ topic, q });
    dry = 0;
  }
  return out;
}

// The most of a session to keep for items, so that a skill with a long list comes round
// often without crowding out the rest. No skill has more than half of it for new items.
const ITEM_SHARE = 0.3;

// How many of those places can go to items never asked while there is a backlog (core/backlog.js).
const NEW_ITEMS_WITH_BACKLOG = 1;

// A skill with this many items left can be asked for them daily, and one with fewer
// proportionally less often, so that a last item that is rarely drawn takes few places.
const DAILY_ITEMS = 7;

const isBegun = (srsMap, unit) => srs.tier(unitCard(srsMap, unit), 0) !== "unseen";

/** How many more items of a list have to be right for it to be secure, or 0 for a rule. */
function leftToLearn(srsMap, unit) {
  if (!practiceItems.isMemorised(cardKey(unit))) return 0;
  const { right, needed } = itemMemory.learnt(srsMap, cardKey(unit));
  return needed - right;
}

/** When the item of a skill longest left to put right was missed, or null if none was before today. */
function missedBefore(srsMap, unit, now) {
  const since = itemMemory.missedSince(srsMap, cardKey(unit));
  return since != null && since < srs.startOfDay(now) ? since : null;
}

/**
 * `n` places for new items, shared between skills by how many each has `left`, the highest grade
 * first and none with more than `most`.
 */
function claimPlaces(skills, n, most = Infinity) {
  const claims = skills.map((skill) => ({ ...skill, given: 0 }));
  const claim = ({ left, given }) => left / (given + 1);
  const out = [];
  while (out.length < n) {
    const [next] = claims.filter(({ left, given }) => given < Math.min(left, most))
      .sort((a, b) => b.unit.grade - a.unit.grade || claim(b) - claim(a));
    if (!next) break;
    next.given++;
    out.push({ ...next.unit, aim: "new" });
  }
  return out;
}

/**
 * Up to `n` skills already begun to ask again before they are due: up to half of them for
 * an item missed on an earlier day, longest left first, and the rest for items never
 * asked, most to those with the most left, at the working grade before those below. None
 * while there are skills still to begin, as those come first. `mostNew` limits those for items
 * never asked.
 */
function forItems(units, n, mostNew, srsMap, now) {
  const cardOf = (unit) => unitCard(srsMap, unit);
  if (!units.every((unit) => isBegun(srsMap, unit))) return [];
  const early = units.filter((unit) => !srs.isDue(cardOf(unit), now));
  const waiting = early.map((unit) => ({ unit, since: missedBefore(srsMap, unit, now) }))
    .filter(({ since }) => since != null)
    .sort((a, b) => a.since - b.since).slice(0, Math.ceil(n / 2));
  const unfinished = early.map((unit) => ({ unit, left: itemMemory.progress(srsMap, cardKey(unit)).unmet.length }))
    .filter(({ unit, left }) => left && cardOf(unit).lastSeen < srs.startOfDay(now, 1 - Math.ceil(DAILY_ITEMS / left)));
  return waiting.map(({ unit }) => ({ ...unit, aim: "missed" }))
    .concat(claimPlaces(unfinished, Math.min(n - waiting.length, mostNew), Math.ceil(n / 2)));
}

// The share of a session kept for lists to learn that aren't half known yet. A list has one
// card, so its own reviews would ask about one of its many items every few days.
const LIST_SHARE = 0.15;

/**
 * Up to `n` places for items of the lists that need more to be secure, most to those that need
 * most, the highest grade first. A list's first place is for an item missed on an earlier day,
 * if any. None while the working `grade` has skills still to begin, as those come first.
 */
function forLists(units, n, grade, srsMap, now) {
  if (n <= 0 || !units.every((unit) => unit.grade !== grade || isBegun(srsMap, unit))) return [];
  const behind = units.filter((unit) => practiceItems.isMemorised(cardKey(unit)) && isBegun(srsMap, unit))
    .map((unit) => ({ unit, left: leftToLearn(srsMap, unit) }));
  const owed = new Set(behind.map(({ unit }) => unit).filter((unit) => missedBefore(srsMap, unit, now) != null).map(cardKey));
  return claimPlaces(behind, n).map((unit) => (owed.delete(cardKey(unit)) ? { ...unit, aim: "missed" } : unit));
}

// Fraction of a higher-grade session reserved for lower-grade questions, so we
// always sample what the learner already knows - useful diagnostically when
// they're struggling with grade-level material.
const LOWER_GRADE_FRACTION = 0.3;

// Spread the (minority) lower-grade picks evenly through the current-grade
// picks, starting with a current-grade question. Deterministic.
function interleave(current, lower) {
  const out = [];
  const total = current.length + lower.length;
  let ai = 0, bi = 0;
  for (let i = 0; i < total; i++) {
    const wantLower = Math.round((i + 1) * lower.length / total);
    if (bi < wantLower && bi < lower.length) out.push(lower[bi++]);
    else if (ai < current.length) out.push(current[ai++]);
    else if (bi < lower.length) out.push(lower[bi++]);
  }
  return out;
}

// A pick counts as "high effort" when its objective's rolling avgMs (from SRS
// state) shows the learner visibly labouring over it.
function isHighEffort(topic, srsMap) {
  const card = topic && unitCard(srsMap, topic);
  return !!(card && typeof card.avgMs === "number" && card.avgMs >= HIGH_EFFORT_MS);
}

// Cognitive-load balancing: never stack two high-effort picks back to back.
// When one follows another, swap in the nearest later low-effort pick so the
// learner gets a break before the next grind. Pure reorder - the same
// questions come out, just resequenced - so it stays deterministic.
function loadBalance(picks, srsMap) {
  const out = picks.slice();
  for (let i = 0; i < out.length - 1; i++) {
    if (!isHighEffort(out[i].topic, srsMap) || !isHighEffort(out[i + 1].topic, srsMap)) continue;
    for (let j = i + 2; j < out.length; j++) {
      if (!isHighEffort(out[j].topic, srsMap)) {
        const swap = out[i + 1];
        out[i + 1] = out[j];
        out[j] = swap;
        break;
      }
    }
  }
  return out;
}

// With fewer skills than this left, a session would repeat them too much.
const LEAST_SKILLS = 3;

/** `units` without the stuck skills tried lately, or with only those tried longest ago if that leaves too few. */
function withoutResting(units, srsMap, now) {
  const cardOf = (unit) => unitCard(srsMap, unit);
  const resting = units.filter((unit) => srs.isResting(cardOf(unit), now)).sort((a, b) => cardOf(a).lastSeen - cardOf(b).lastSeen);
  const left = new Set(resting.slice(Math.max(0, LEAST_SKILLS - (units.length - resting.length))));
  return units.filter((unit) => !left.has(unit));
}

/**
 * Build a full practice session from one curriculum. The current grade is
 * ranked by SRS urgency; for grade >= 2 a ~30% diagnostic slice of lower-grade
 * questions is guaranteed alongside it. The result is passed through
 * cognitive-load balancing before it's returned.
 * `stretch` (0..1, default 0) is the share of the session to draw from the
 * grade above the working one, taking first the skills that build on nothing unmet
 * at the working grade. Those picks carry `stretch: true` and are never enrichment,
 * which says nothing about being ready for that grade.
 * @param {{ content, settings:{grade}, srsMap, rng, now, curriculum?: "written"|"aural", length?, stretch? }} opts
 * Other picks on a list still less than half known carry `learning: true`: most of its items are new, so
 * the answers say little about being ready for a grade.
 * @returns {Array<{ topic, q, stretch?: boolean, learning?: boolean }>}
 */
function build(opts) {
  const { content, settings, srsMap, rng, now, curriculum } = opts;
  const length = opts.length || SESSION_LEN;
  const grade = settings.grade;
  const all = withoutResting(uniqueUnits(scheduleUnits(gradeTopics(content, grade, curriculum))), srsMap, now);
  const seen = new Set();
  const planner = itemMemory.planner(srsMap);
  const take = (units, n) => assemble(units, n, rng, seen, qSig, planner);

  // At least one slot stays for the working grade.
  const stretchQuota = Math.min(length - 1, Math.round(length * (opts.stretch || 0)));
  const atGrade = new Set(all.filter((t) => t.grade === grade).map(cardKey));
  const unmet = (id) => atGrade.has(id) && !srs.evidence((srsMap || {})[id]);
  const waiting = (unit) => Number(manifest.prerequisitesOf(cardKey(unit)).some(unmet));
  const stretchTopics = stretchQuota > 0
    ? orderPool(quizableTopics(content, curriculum).filter((t) => t.grade === grade + 1), srsMap, now)
      .filter((unit) => !manifest.isEnrichment(unit.scheduledObjectiveId) && !srs.isResting(unitCard(srsMap, unit), now))
      .sort((a, b) => waiting(a) - waiting(b)) : [];
  const stretchPicks = take(stretchTopics, stretchQuota).map((p) => Object.assign(p, { stretch: true }));
  const withoutStretch = length - stretchPicks.length;
  // Skills missed and due again have first call on the session.
  const missed = all.filter((unit) => srs.tier(unitCard(srsMap, unit), now) === "missed").length;
  const hasBacklog = backlog.exists(srsMap, all.map((unit) => ({ id: cardKey(unit) })), length, now);
  const itemUnits = forItems(all, Math.max(0, Math.min(Math.floor(withoutStretch * ITEM_SHARE), withoutStretch - missed)),
    hasBacklog ? NEW_ITEMS_WITH_BACKLOG : Infinity, srsMap, now);
  const itemPicks = take(itemUnits, itemUnits.length);
  const listsAsked = itemPicks.filter(({ topic }) => practiceItems.isMemorised(cardKey(topic))).length;
  const listQuota = Math.round(length * LIST_SHARE) - listsAsked;
  const listUnits = forLists(all, Math.min(listQuota, withoutStretch - missed - itemPicks.length), grade, srsMap, now);
  itemPicks.push(...take(listUnits, listUnits.length));
  const coreLength = withoutStretch - itemPicks.length;

  const lowerTopics = orderPool(all.filter((t) => t.grade < grade), srsMap, now);
  const currentTopics = orderPool(all.filter((t) => t.grade === grade), srsMap, now);

  // Quotas take only objectives that are due (or new), at most once each;
  // spare slots then go to the rest of the pool by urgency.
  const takeDue = (units, n) => {
    const due = units.filter((t) => srs.isDue(unitCard(srsMap, t), now));
    return take(due, Math.min(n, due.length));
  };

  let picks;
  // No lower grades available (Grade 1, or nothing seen below): single pool.
  if (grade <= 1 || !lowerTopics.length || !currentTopics.length) {
    picks = takeDue(orderPool(all, srsMap, now), coreLength);
  } else {
    const lowerQuota = Math.min(coreLength - 1, Math.max(2, Math.round(coreLength * LOWER_GRADE_FRACTION)));
    const current = takeDue(currentTopics, coreLength - lowerQuota);
    const lower = takeDue(lowerTopics, coreLength - current.length);
    picks = interleave(current, lower);
  }
  if (picks.length < coreLength) {
    const asked = picks.concat(itemPicks).map((p) => cardKey(p.topic));
    const timesAsked = (t) => asked.filter((key) => key === cardKey(t)).length;
    const ranked = orderPool(all, srsMap, now).sort((a, b) => timesAsked(a) - timesAsked(b));
    // When the skills not yet asked can't fill the slots, those asked take turns with
    // them, so that a small pool's missed skills don't come up least.
    const rest = ranked.filter((t) => !timesAsked(t));
    const spare = coreLength - picks.length;
    picks = picks.concat(take(rest.length < spare ? ranked : rest, spare));
  }
  if (itemPicks.length) picks = interleave(picks, itemPicks);
  picks.forEach((p) => { if (leftToLearn(srsMap, { scheduledObjectiveId: p.q.meta.objectiveId }) > 0) p.learning = true; });
  picks = stretchPicks.length ? interleave(picks, stretchPicks) : picks;
  return loadBalance(picks, srsMap);
}

// A session drilling only `units` (topics or objective units), round-robin.
function buildSingle(units, rng, length, srsMap) {
  return assemble(units, length || SESSION_LEN, rng, new Set(), qSig, itemMemory.planner(srsMap));
}

const api = {
  SESSION_LEN, DOMAINS, HIGH_EFFORT_MS,
  allTopics, quizableTopics, auralTopics, gradeTopics,
  objectiveUnit, unitRef, unitFor, scheduleUnits, gradeLadder, easierUnit, drillLabel, cardKey, unitCard, answersOnStaff, spread,
  alternate, orderPool, assemble, build,
  buildSingle, qSig, isRepeat, wording, setWarn, isHighEffort, loadBalance,
};

export default api;
