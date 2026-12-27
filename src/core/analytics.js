/* core/analytics.js - local-only learning analytics.
 *
 * Read-only derivations over the SRS card map and the curriculum: which learning
 * objectives are weak, overall and per-grade accuracy, response-time signals. Everything
 * stays on the device - nothing is sent anywhere.
 *
 * Default export: the module's API object.
 */
import music from "../music.js";
import srs from "./srs.js";
import itemMemory from "./item-memory.js";
import practiceItems from "./practice-items.js";
import curriculum from "./curriculum-manifest.js";

// After a long run of right answers, one miss scores at most 0.36 from box 3 up, and two in a row at least 0.376.
const WEAKNESS_THRESHOLD = 0.37;

function cardMastery(card) {
  const s = srs;
  return 0.5 * s.recentAccuracy(card) + 0.5 * (s.clampBox(card.box - (card.skipped || 0)) / s.MAX_BOX);
}

const mean = (xs) => (xs.length ? xs.reduce((a, x) => a + x, 0) / xs.length : 0);

function uniqueObjectives(topics) {
  const seen = new Set();
  const out = [];
  (topics || []).forEach((topic) => {
    const objectives = topic.objectives && topic.objectives.length
      ? topic.objectives
      : [{ id: topic.id, title: topic.title, strand: topic.domain || "notation", taskKind: "recognise", difficulty: topic.grade }];
    objectives.forEach((objective) => {
      if (seen.has(objective.id)) return;
      seen.add(objective.id);
      out.push(Object.assign({}, objective, {
        topicId: topic.id,
        grade: topic.grade,
      }));
    });
  });
  return out;
}

function objectiveCard(srsMap, objective) {
  const map = srsMap || {};
  return map[objective.id] || map[objective.topicId];
}

// A new skill starts in the lowest box, which is no weakness until it is missed.
function isWeak(card) {
  return srs.recentAccuracy(card) < 1 && srs.weakness(card) >= WEAKNESS_THRESHOLD;
}

// Enough answers, on enough of what the skill asks.
function isDemonstrated(srsMap, id) {
  return srs.isConfirmed(srsMap[id]) && itemMemory.isCovered(srsMap, id);
}

/** Whether a skill is secure: enough answers, on enough of its items, and mostly right lately. */
function isSecure(srsMap, id) {
  return isDemonstrated(srsMap, id) && !isWeak(srsMap[id]);
}

function objectiveProgress(srsMap, objective, topicId, now) {
  const map = srsMap || {};
  const card = map[objective.id];
  if (!card || srs.evidence(card) <= 0) {
    return { objective, attempted: false, secure: false, due: false, weak: false, weakness: 0 };
  }
  const weakness = srs.weakness(card);
  return {
    objective,
    attempted: true,
    secure: isDemonstrated(map, objective.id),
    due: card.dueAt != null && card.dueAt <= now,
    weak: isWeak(card),
    weakness,
    seen: card.seen,
    assisted: card.assisted || 0,
    topicId,
  };
}

// `secure` is true only when every objective counted is secure.
function statusOf({ due, weak, secure, attempted }) {
  if (due) return "due";
  if (weak) return "needs-work";
  if (secure) return "secure";
  return attempted ? "in-progress" : "new";
}

const OBJECTIVE_LABELS = { due: "Due", "needs-work": "Needs work", secure: "Secure", "in-progress": "Started", new: "New" };

/** One objective's review status, on the same scale as topicProgress. */
function objectiveStatus(srsMap, objective, now = Date.now()) {
  const progress = objectiveProgress(srsMap, objective, null, now);
  const status = statusOf(progress);
  return { status, label: progress.due && progress.weak ? "Due, needs work" : OBJECTIVE_LABELS[status] };
}

/**
 * The progress of each of `objectives`, split into those that are secure, still
 * being learned and unseen. A skill stays secure when its next review comes round.
 */
function skillLevels(srsMap, objectives, now = Date.now()) {
  const levels = { secure: [], learning: [], unseen: [] };
  objectives.forEach((objective) => {
    const progress = objectiveProgress(srsMap, objective, null, now);
    levels[!progress.attempted ? "unseen" : progress.secure && !progress.weak ? "secure" : "learning"].push(progress);
  });
  return levels;
}

/** How many skills skillLevels puts in each level, which add up to `total`, and how many of them are `due`. */
function skillCounts(srsMap, objectives, now = Date.now()) {
  const { secure, learning, unseen } = skillLevels(srsMap, objectives, now);
  return {
    secure: secure.length, learning: learning.length, unseen: unseen.length,
    due: [...secure, ...learning].filter((skill) => skill.due).length,
    total: objectives.length,
  };
}

/**
 * Objective-level progress for one curriculum topic. Legacy topic-level cards
 * can make a topic due or weak, but cannot certify every objective in a broad
 * topic because they do not identify which skill supplied the evidence.
 */
function topicProgress(srsMap, topic, now = Date.now()) {
  const map = srsMap || {};
  const objectives = topic && topic.objectives && topic.objectives.length
    ? topic.objectives
    : [{ id: topic.id, title: topic.title }];
  const states = objectives.map((objective) => objectiveProgress(map, objective, topic.id, now));
  const exactAttempted = states.filter((state) => state.attempted);
  const legacy = exactAttempted.length ? null : map[topic.id];
  const legacyAttempted = !!(legacy && srs.evidence(legacy) > 0);
  const dueStates = states.filter((state) => state.due);
  const weakStates = states.filter((state) => state.weak).sort((a, b) => b.weakness - a.weakness);
  const legacyDue = legacyAttempted && legacy.dueAt != null && legacy.dueAt <= now;
  const legacyWeak = legacyAttempted && isWeak(legacy);
  const secure = states.filter((state) => state.secure).length
    + (objectives.length === 1 && legacyAttempted && srs.isConfirmed(legacy) ? 1 : 0);
  const attempted = exactAttempted.length + (legacyAttempted ? 1 : 0);
  const due = dueStates.length + (legacyDue ? 1 : 0);
  const weak = weakStates.length + (legacyWeak ? 1 : 0);
  const status = statusOf({ due, weak, secure: objectives.length > 0 && secure === objectives.length, attempted });

  let label = "New";
  if (status === "due") label = due === 1 ? "1 skill due" : `${due} skills due`;
  else if (status === "needs-work") label = weak === 1 ? "1 skill needs work" : `${weak} skills need work`;
  else if (status === "secure") label = `${secure} of ${objectives.length} skills secure`;
  else if (status === "in-progress") label = `${attempted} of ${objectives.length} skills started`;

  return {
    total: objectives.length,
    attempted,
    secure,
    due,
    weak,
    status,
    label,
    focus: (dueStates[0] || weakStates[0] || {}).objective || null,
  };
}

function overall(srsMap) {
  const map = srsMap || {};
  let seen = 0, correct = 0, evidence = 0, earned = 0;
  Object.keys(map).forEach((id) => {
    const card = srs.normalizeCard(map[id]);
    seen += card.seen;
    correct += card.correct;
    evidence += card.evidence;
    earned += card.earned;
  });
  return { seen, correct, evidence, earned, accuracy: evidence ? earned / evidence : null };
}

/** Recent accuracy at each grade, and the evidence behind it, leaving out enrichment. Each skill counts for a few answers at most. */
function byGrade(srsMap, topics) {
  const map = srsMap || {};
  const out = {};
  uniqueObjectives(topics).forEach((objective) => {
    if (curriculum.isEnrichment(objective.id)) return;
    const c = objectiveCard(map, objective);
    if (!c || !c.seen) return;
    const g = (out[objective.grade] = out[objective.grade] || {
      evidence: 0, earned: 0,
    });
    const card = srs.normalizeCard(c);
    g.evidence += card.recentEvidence;
    g.earned += card.recentEarned;
  });
  Object.values(out).forEach((g) => { g.accuracy = g.evidence ? g.earned / g.evidence : null; });
  return out;
}

// A grade counts as "demonstrated" when this share of its curriculum
// objectives is secure at this mastery. The share is taken over every
// objective the curriculum lists for the grade, including ones the app has no
// questions for, so a grade the app only partly covers cannot be certified. Nor
// can one with open-ended written work, which the app cannot mark, however finely
// the rest of the grade is divided into objectives.
// The same rules, on assessable objectives, set the cap on the level.
const DEMO_COVERAGE = 0.7;
const DEMO_MASTERY = 0.75;

/**
 * Per-grade demonstration state against the curriculum manifest. An objective
 * is assessable when at least one question family implements it, and secure
 * when every implementing family has a confirmed card and enough of its items met. A "partial" objective
 * can be secured without its missing task forms; `partialSecure` counts those
 * so the level detail can say so. `topics` only resolves
 * cards keyed by a topic id rather than an objective id; every manifest
 * objective counts whether or not its topic is passed.
 */
function manifestGrades(srsMap, topics, manifest) {
  const S = srs;
  const map = srsMap || {};
  const units = new Map(uniqueObjectives(topics).map((unit) => [unit.id, unit]));
  const cardFor = (id) => objectiveCard(map, units.get(id) || { id });
  const out = {};
  const secureCards = {};
  manifest.forEach((entry) => {
    const g = (out[entry.stage] = out[entry.stage] || {
      grade: entry.stage, total: 0, assessable: 0, secure: 0, partialSecure: 0, attempted: 0, mastery: 0, open: false,
    });
    g.total++;
    if (entry.status === "open") g.open = true;
    const cards = entry.implementations.map((family) => cardFor(family.objectiveId));
    if (!cards.length) return;
    g.assessable++;
    if (cards.some((card) => S.evidence(card) > 0)) g.attempted++;
    if (!cards.every((card) => S.isConfirmed(card))) return;
    if (!entry.implementations.every((family) => itemMemory.isCovered(map, family.objectiveId))) return;
    g.secure++;
    if (entry.status === "partial") g.partialSecure++;
    (secureCards[g.grade] = secureCards[g.grade] || []).push(...cards);
  });
  Object.values(out).forEach((g) => { g.mastery = mean((secureCards[g.grade] || []).map(cardMastery)); });
  return out;
}

/**
 * Estimate the learner's overall theory level from local performance. The level
 * is the highest grade for which that grade AND every grade below it are
 * "demonstrated" (enough curriculum objectives secure, high enough mastery) - a
 * competence floor, not a single lucky topic. It never exceeds `cap`, the highest
 * grade (with every grade below it) with no open-ended work and whose assessable
 * objectives reach the coverage bar; grades started above the cap are only named. This is an
 * estimate from practice here, not an assessment.
 * @param {object} [manifest] curriculum objectives; defaults to curriculum-manifest.js's `MANIFEST`
 * @returns {{ level: number|null, cap: number, label: string, detail: string,
 *   grades: object }}
 */
function estimatedLevel(srsMap, topics, manifest = curriculum.MANIFEST) {
  const gm = manifestGrades(srsMap, topics, manifest);
  const grades = Object.values(gm).sort((a, b) => a.grade - b.grade);
  let cap = 0;
  for (const g of grades) {
    if (!g.open && g.assessable / g.total >= DEMO_COVERAGE) cap = g.grade;
    else break;
  }
  if (!grades.some((g) => g.attempted > 0)) {
    return { level: null, cap, label: "No theory answers yet", detail: "Answer a few theory questions to see this.", grades: gm };
  }
  let level = 0;
  for (const g of grades) {
    if (!g.open && g.secure / g.total >= DEMO_COVERAGE && g.mastery >= DEMO_MASTERY) level = g.grade;
    else break;
  }
  const label = level ? `Solid through Grade ${level}` : "No grade solid yet";
  const parts = [];
  if (level && level === cap) parts.push("That is the highest level this app can currently assess.");
  const partial = grades.filter((g) => g.grade <= level).reduce((sum, g) => sum + g.partialSecure, 0);
  if (partial) {
    parts.push(`${partial} of the objectives counted have no writing drill yet.`);
  }
  // Named without a count: these objectives are not the skills Progress counts in its bars.
  const started = grades.filter((g) => g.grade > level && g.attempted > 0).map((g) => String(g.grade));
  if (started.length) parts.push(`You've started Grade${started.length > 1 ? "s" : ""} ${music.andList(started)}.`);
  return { level, cap, label, detail: parts.join(" "), grades: gm };
}

// A step down needs this much evidence at the working grade, at this
// accuracy or below, before it is worth raising.
const STRUGGLE_MIN_EVIDENCE = 12;
const STRUGGLE_ACCURACY = 0.5;

/**
 * How many items of a grade's lists (terms, signs and names) were right when last asked, up to the
 * `toKnow` that make every one of them secure. Enrichment is left out.
 * @returns {{ known: number, toKnow: number }}
 */
function listsLearnt(srsMap, topics, grade) {
  const lists = uniqueObjectives(topics.filter((t) => t.grade === grade))
    .filter(({ id }) => practiceItems.isMemorised(id) && !curriculum.isEnrichment(id)).map(({ id }) => itemMemory.learnt(srsMap, id));
  const sum = (key) => lists.reduce((n, list) => n + list[key], 0);
  return { known: sum("right"), toKnow: sum("needed") };
}

/**
 * Whether the learner's working grade looks out of step with their practice.
 * Up: every grade through the working grade is demonstrated (see
 * estimatedLevel), so suggest the grade after the estimate, but none past one whose lists aren't
 * known (listsLearnt), which the estimate allows. Down: recent accuracy at
 * the working grade is poor over enough answers AND the grade below is not
 * demonstrated, so suggest one grade lower. One step at a time, so a long run
 * of misses never drops a learner several grades on one reading.
 * @returns {{ direction: "up"|"down", from: number, grade: number, reason: string }|null}
 */
function gradeSuggestion(srsMap, topics, currentGrade, manifest = curriculum.MANIFEST) {
  const est = estimatedLevel(srsMap, topics, manifest);
  if (est.level == null) return null;
  const top = Math.max(...manifest.map((entry) => entry.stage));
  const make = (direction, grade, reason) => ({ direction, from: currentGrade, grade, reason });

  if (est.level >= currentGrade && currentGrade < top) {
    let grade = currentGrade;
    while (grade <= est.level && grade < top) {
      const { known, toKnow } = listsLearnt(srsMap, topics, grade);
      if (known < toKnow) break;
      grade++;
    }
    if (grade === currentGrade) return null;
    return make("up", grade, `You're solid through Grade ${grade - 1}, so Grade ${grade} is the next step.`);
  }

  const here = byGrade(srsMap, topics)[currentGrade];
  if (currentGrade > 1 && est.level < currentGrade - 1 && here
      && here.evidence >= STRUGGLE_MIN_EVIDENCE && here.accuracy <= STRUGGLE_ACCURACY) {
    return make("down", currentGrade - 1,
      `You're getting ${Math.round(here.accuracy * 100)}% at Grade ${currentGrade} and Grade ${currentGrade - 1} isn't secure yet, so it may help to consolidate it first.`);
  }
  return null;
}

const api = {
  WEAKNESS_THRESHOLD,
  STRUGGLE_MIN_EVIDENCE,
  STRUGGLE_ACCURACY,
  gradeSuggestion,
  listsLearnt,
  uniqueObjectives,
  objectiveCard,
  isSecure,
  objectiveProgress,
  objectiveStatus,
  skillLevels,
  skillCounts,
  topicProgress,
  overall,
  byGrade,
  manifestGrades,
  estimatedLevel,
};

export default api;
