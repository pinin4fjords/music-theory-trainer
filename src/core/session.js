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
import analytics from "./analytics.js";
import givesAway from "./gives-away.js";
import objectivesApi from "./objectives.js";
import strands from "./strands.js";
import manifest from "./curriculum-manifest.js";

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
 * `unit` preceded by the units for the same skill at lower grades, up to
 * `maxGrade`, lowest grade first. Initial Grade is left out, as it is from
 * the other grades' sessions. A skill is the same at another grade if its id differs
 * only in the grade, or the manifest's CARRIES_ON says so.
 */
function gradeLadder(content, unit, maxGrade) {
  const lower = scheduleUnits(topicsApi.list(content, { quizable: true }).filter((t) => t.grade > 0 && t.grade < unit.grade));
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

// The items `test` holds for, then the others.
function split(items, test) {
  return [items.filter(test), items.filter((item) => !test(item))];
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

// Build distinct, valid questions by drawing topics round-robin from `pool`.
// An optional shared `seen` set lets several assemble() calls avoid producing
// the same question across pools (used when interleaving grades), and `sigOf`
// decides which questions are the same. A question must also pass `fits(q, topic)`.
function assemble(pool, n, rng, seen, sigOf = qSig, fits = (_q, _topic) => true) {
  if (!pool.length) return [];
  seen = seen || new Set();
  const out = [];
  let i = 0, dry = 0;
  while (out.length < n && dry < pool.length * DRY_PASSES) {
    dry++;
    const topic = pool[i % pool.length];
    i++;
    for (let attempt = 0; attempt < 15; attempt++) {
      let q;
      try {
        q = topic.scheduledObjectiveId && typeof topic.questions.forObjective === "function"
          ? topic.questions.forObjective(topic.scheduledObjectiveId, rng)
          : topic.questions(rng);
      } catch (err) {
        warn({ topicId: topic.id, reason: "generator threw: " + (err && err.message) });
        break; // skip this topic this round
      }
      const result = validate.validateQuestion(q);
      if (!result.ok) {
        warn({ topicId: topic.id, reason: result.errors.join("; ") });
        continue; // try regenerating
      }
      if (!fits(q, topic)) continue;
      const sig = sigOf(q);
      if (!seen.has(sig) || playsNewMusic(q)) {
        seen.add(sig);
        out.push({ topic, q });
        dry = 0;
        break;
      }
    }
  }
  return out;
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

// Questions on one skill have at least this many on others between them, where the
// session has enough of those.
const REPEAT_GAP = 2;

// The same picks, with those on one skill kept apart by moving the later one back, or
// forward when the session is about to end.
function spaceRepeats(picks) {
  const left = picks.slice();
  const out = [];
  const near = (key, i) => out.slice(Math.max(0, i - REPEAT_GAP), i + REPEAT_GAP).some((p) => cardKey(p.topic) === key);
  while (left.length) {
    const next = left.findIndex((p) => !near(cardKey(p.topic), out.length));
    if (next >= 0) {
      out.push(...left.splice(next, 1));
      continue;
    }
    const pick = left.shift();
    let at = out.length;
    while (at > 0 && near(cardKey(pick.topic), at)) at--;
    out.splice(at || out.length, 0, pick);
  }
  return out;
}

/**
 * Build a full practice session from one curriculum. The current grade is
 * ranked by SRS urgency; for grade >= 2 a ~30% diagnostic slice of lower-grade
 * questions is guaranteed alongside it. A due skill that is weak can get a second,
 * different question, sharing spare slots with due lower-grade ones. The result is
 * passed through cognitive-load balancing before it's returned.
 * `stretch` (0..1, default 0) is the share of the session to draw from the
 * grade above the working one, taking first the skills that build on nothing unmet
 * at the working grade. Those picks carry `stretch: true` and are never enrichment,
 * which says nothing about being ready for that grade.
 * @param {{ content, settings:{grade}, srsMap, rng, now, curriculum?: "written"|"aural", length?, stretch? }} opts
 * @returns {Array<{ topic, q, stretch?: boolean }>}
 */
function build(opts) {
  const { content, settings, srsMap, rng, now, curriculum } = opts;
  const length = opts.length || SESSION_LEN;
  const grade = settings.grade;
  const all = gradeTopics(content, grade, curriculum);
  const seen = new Set();

  // At least one slot stays for the working grade.
  const stretchQuota = Math.min(length - 1, Math.round(length * (opts.stretch || 0)));
  const atGrade = new Set(scheduleUnits(all.filter((t) => t.grade === grade)).map(cardKey));
  const unmet = (id) => atGrade.has(id) && !srs.evidence((srsMap || {})[id]);
  const waiting = (unit) => Number(manifest.prerequisitesOf(cardKey(unit)).some(unmet));
  const stretchTopics = stretchQuota > 0
    ? orderPool(quizableTopics(content, curriculum).filter((t) => t.grade === grade + 1), srsMap, now)
      .filter((unit) => !manifest.isEnrichment(unit.scheduledObjectiveId))
      .sort((a, b) => waiting(a) - waiting(b)) : [];
  const stretchPicks = assemble(stretchTopics, stretchQuota, rng, seen).map((p) => Object.assign(p, { stretch: true }));
  const coreLength = length - stretchPicks.length;

  const ranked = orderPool(all, srsMap, now);
  const due = ranked.filter((t) => srs.isDue(unitCard(srsMap, t), now)); // or new
  const cardOf = (unit) => unitCard(srsMap, unit);
  // One question for each entry of `units`, up to `n`.
  const takeEach = (units, n, fits) => assemble(units, Math.min(n, units.length), rng, seen, qSig, fits);
  const keysOf = (list) => new Set(list.map((p) => cardKey(p.topic)));

  // With no lower grades available (Grade 1, or Initial Grade), one quota covers the session.
  const isLower = (unit) => unit.grade < grade;
  const lowerQuota = atGrade.size && all.some(isLower)
    ? Math.min(coreLength - 1, Math.max(2, Math.round(coreLength * LOWER_GRADE_FRACTION))) : 0;
  const [dueLower, dueOwn] = split(due, isLower);
  const current = takeEach(dueOwn, coreLength - lowerQuota);
  const lower = takeEach(dueLower, lowerQuota);

  // Slots the quotas leave. Lower-grade reviews take turns with a second question on each
  // weak skill of the working grade, so that neither keeps the other waiting.
  const asked = keysOf(current.concat(lower));
  const [pressing, reviews] = split(due.filter((t) => !asked.has(cardKey(t))),
    (t) => !isLower(t) || srs.tier(cardOf(t), now) === "missed");
  const [weakLower, weakOwn] = split(due.filter((t) => analytics.isWeak(cardOf(t))), isLower);
  // Asking what a term means tells the learner which term has that meaning. A question
  // that names its own answer, as one of those to choose from, has nothing to be told.
  const notTold = (q, unit) => givesAway.namesAnswer(q.prompt, q) || !current.concat(lower)
    .some((p) => cardKey(p.topic) === cardKey(unit) && givesAway.namesAnswer(p.q.prompt, q));
  takeEach([...pressing, ...alternate(weakOwn, reviews), ...weakLower], coreLength - current.length - lower.length, notTold)
    .forEach((pick) => (isLower(pick.topic) ? lower : current).push(pick));

  let picks = interleave(current, lower);
  if (picks.length < coreLength) {
    const used = keysOf(picks);
    // When the skills not yet asked can't fill the slots, those asked take turns with
    // them, so that a small pool's missed skills don't come up least.
    const [again, rest] = split(ranked, (t) => used.has(cardKey(t)));
    const left = coreLength - picks.length;
    picks = picks.concat(assemble(rest.length < left ? rest.concat(again) : rest, left, rng, seen));
  }
  picks = stretchPicks.length ? interleave(picks, stretchPicks) : picks;
  return spaceRepeats(loadBalance(picks, srsMap));
}

// A session drilling only `units` (topics or objective units), round-robin.
function buildSingle(units, rng, length) {
  return assemble(units, length || SESSION_LEN, rng);
}

const api = {
  SESSION_LEN, DOMAINS, HIGH_EFFORT_MS,
  allTopics, quizableTopics, auralTopics, gradeTopics,
  objectiveUnit, unitRef, unitFor, scheduleUnits, gradeLadder, drillLabel, cardKey, unitCard, answersOnStaff, spread,
  alternate, orderPool, assemble, build,
  buildSingle, qSig, wording, setWarn, isHighEffort, loadBalance, spaceRepeats, REPEAT_GAP,
};

export default api;
