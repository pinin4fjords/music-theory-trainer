/* core/auto-grade.js - moving the working grade with the learner's results.
 *
 * Scheduled theory sessions record each answer, right or wrong, against the
 * grade of its topic in a short rolling window per grade. From those windows:
 *   - stretchShare: once the working grade is going well, a growing share of
 *     each session is drawn from the grade above it, held at STRETCH_MIN while
 *     the working grade has skills that have never come up or lists not yet known, or while more reviews
 *     are due than sessions can hold (core/backlog.js);
 *   - decide: enough reliable answers at that next grade, with the working
 *     grade solid, all its skills met and enough of its terms, signs and names known,
 *     moves the learner up; a run of poor answers at the working grade moves them down one.
 * Accuracy alone would pass over whatever a grade had yet to ask, and one answer on a skill
 * says little about a list of eighty terms.
 * The windows only hold recent answers, so old mistakes age out, and a move in
 * either direction leaves the other direction's evidence to rebuild before it
 * can fire, which keeps the grade from bouncing between sessions.
 *
 * DOM-free and pure: the history is a plain object (grade -> array of 0/1,
 * oldest first) that core/state.js persists.
 *
 * Default export: the module's API object.
 */
import analytics from "./analytics.js";
import itemMemory from "./item-memory.js";
import manifest from "./curriculum-manifest.js";
import practiceItems from "./practice-items.js";

const WINDOW = 20;

// The working grade must have this many answers at STRETCH_FROM accuracy
// before any next-grade questions appear; the share then rises with accuracy
// to STRETCH_MAX at STRETCH_FULL.
const STRETCH_MIN_ANSWERS = 10;
const STRETCH_FROM = 0.75;
const STRETCH_FULL = 0.95;
const STRETCH_MIN = 0.1;
const STRETCH_MAX = 0.4;

const PROMOTE_MIN_ANSWERS = 12;
const PROMOTE_ACCURACY = 0.8;
const DEMOTE_MIN_ANSWERS = 12;
const DEMOTE_ACCURACY = 0.5;

/** A clean copy of a stored history: grades 1-8, 0/1 entries, at most WINDOW each. */
function normalize(h) {
  const out = {};
  if (!h || typeof h !== "object" || Array.isArray(h)) return out;
  Object.keys(h).forEach((k) => {
    const g = Number(k);
    if (Number.isInteger(g) && g >= 1 && g <= 8 && Array.isArray(h[k])) {
      out[k] = h[k].slice(-WINDOW).map((x) => (x === 1 ? 1 : 0));
    }
  });
  return out;
}

/** The highest grade with practice questions. */
function topGrade(topics) {
  return topics.reduce((top, t) => Math.max(top, t.grade), 0);
}

function windowFor(history, grade) {
  const list = history && history[grade];
  return Array.isArray(list) ? list : [];
}

function record(history, grade, correct) {
  const next = Object.assign({}, history || {});
  next[grade] = windowFor(history, grade).concat(correct ? 1 : 0).slice(-WINDOW);
  return next;
}

function clear(history, grade) {
  const next = Object.assign({}, history || {});
  delete next[grade];
  return next;
}

/** @returns {{ answers: number, correct: number, accuracy: number|null }} */
function recent(history, grade) {
  const list = windowFor(history, grade);
  const correct = list.reduce((sum, x) => sum + x, 0);
  return { answers: list.length, correct, accuracy: list.length ? correct / list.length : null };
}

/**
 * How many of the grade's skills have been practised at least once. Enrichment
 * goes past what the grade asks for, so it is counted apart, as `extra`. `known` counts the
 * terms, signs and names right when last asked, up to the `toKnow` its lists need to be secure.
 * @returns {{ met: number, total: number, extra: number, known: number, toKnow: number }}
 */
function coverage(srsMap, topics, grade) {
  const all = analytics.uniqueObjectives(topics.filter((t) => t.grade === grade));
  const skills = all.filter((o) => !manifest.isEnrichment(o.id));
  const { total, unseen } = analytics.skillCounts(srsMap, skills);
  const lists = skills.filter((o) => practiceItems.isMemorised(o.id)).map((o) => itemMemory.learnt(srsMap, o.id));
  const sum = (key) => lists.reduce((n, list) => n + list[key], 0);
  return { met: total - unseen, total, extra: all.length - total, known: sum("right"), toKnow: sum("needed") };
}

const allMet = ({ met, total }) => met >= total;
const listsKnown = ({ known, toKnow }) => known >= toKnow;
const covered = (skills) => allMet(skills) && listsKnown(skills);

/**
 * Share of a theory session (0..STRETCH_MAX) to draw from grade + 1.
 * @param {number} topGrade the highest grade with practice questions
 * @param {{ met: number, total: number, known: number, toKnow: number }} skills the working grade's coverage
 * @param {boolean} [hasBacklog] whether more theory is due than sessions can hold
 */
function stretchShare(history, grade, topGrade, skills, hasBacklog = false) {
  if (grade >= topGrade) return 0;
  const here = recent(history, grade);
  if (here.answers < STRETCH_MIN_ANSWERS || here.accuracy < STRETCH_FROM) return 0;
  if (hasBacklog || !covered(skills)) return STRETCH_MIN;
  const t = Math.min(1, (here.accuracy - STRETCH_FROM) / (STRETCH_FULL - STRETCH_FROM));
  return STRETCH_MIN + t * (STRETCH_MAX - STRETCH_MIN);
}

/** Whether `recent` results at the grade above are enough, and good enough, to move up. */
const readyToMoveUp = ({ answers, accuracy }) => answers >= PROMOTE_MIN_ANSWERS && accuracy >= PROMOTE_ACCURACY;

const pct = (x) => Math.round(x * 100) + "%";

/**
 * The grade change the recent answers call for, if any.
 * @returns {{ direction: "up"|"down", from: number, to: number, reason: string }|null}
 */
function decide(history, grade, topGrade, skills) {
  const here = recent(history, grade);
  const next = recent(history, grade + 1);
  if (covered(skills) && stretchShare(history, grade, topGrade, skills) > 0 && readyToMoveUp(next)) {
    return {
      direction: "up", from: grade, to: grade + 1,
      reason: `You've tried every Grade ${grade} theory skill practised here, know at least half of its terms and names, and got ${next.correct} of your last ${next.answers} `
        + `Grade ${grade + 1} questions right (${pct(next.accuracy)}) while keeping Grade ${grade} at ${pct(here.accuracy)}.`,
    };
  }
  if (grade > 1 && here.answers >= DEMOTE_MIN_ANSWERS && here.accuracy < DEMOTE_ACCURACY) {
    return {
      direction: "down", from: grade, to: grade - 1,
      reason: `You got ${here.correct} of your last ${here.answers} Grade ${grade} questions right (${pct(here.accuracy)}).`,
    };
  }
  return null;
}

const api = {
  WINDOW, STRETCH_MIN_ANSWERS, STRETCH_FROM, STRETCH_MIN, STRETCH_MAX, PROMOTE_MIN_ANSWERS, PROMOTE_ACCURACY, DEMOTE_MIN_ANSWERS, DEMOTE_ACCURACY,
  normalize, topGrade, record, clear, recent, coverage, allMet, listsKnown, stretchShare, decide, pct,
};

export default api;
