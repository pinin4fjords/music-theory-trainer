// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* core/merge-progress.js - one copy of the progress from two that each hold changes the other lacks.
 *
 * merge(a, b) takes normalized states of the same epoch (core/versions.js). The result doesn't
 * depend on which is first, or on the clock, so devices that merge the same two copies agree and
 * have nothing more to send. For that, every tie is settled by the content itself.
 *
 * A skill's card comes whole from the copy that asked it last, as its fields only make sense
 * together. Answers given to one skill on both sides are therefore not added up, and totals are the
 * larger of the two: they can come out low, but never count an answer twice.
 *
 * Default export: the module's API object.
 */
import autoGrade from "./auto-grade.js";
import itemMemory from "./item-memory.js";
import practiceDays from "./practice-days.js";

// JSON with its keys in order, so equal content gives equal text.
function canonical(value) {
  return JSON.stringify(value, (_, v) => (v && typeof v === "object" && !Array.isArray(v)
    ? Object.fromEntries(Object.keys(v).sort().map((key) => [key, v[key]])) : v)) || "";
}

/** The one with the higher of the `ranks` (functions to a number), taken in turn, or else by content. */
function higher(a, b, ...ranks) {
  for (const rank of ranks) {
    const [x, y] = [rank(a) || 0, rank(b) || 0];
    if (x !== y) return x > y ? a : b;
  }
  return canonical(a) >= canonical(b) ? a : b;
}

/** `pick` for what both maps hold, and whatever only one does. */
function mergeMaps(a, b, pick) {
  const out = { ...a, ...b };
  const inB = new Set(Object.keys(b));
  Object.keys(a).filter((key) => inB.has(key)).forEach((key) => { out[key] = pick(a[key], b[key]); });
  return out;
}

/** Entries of both lists, one for each `key`, latest first by `at`. */
function mergeLogs(a, b, { key = canonical, at = (x) => x.at }) {
  const found = new Map();
  [...a, ...b].forEach((x) => { const k = key(x); found.set(k, found.has(k) ? higher(found.get(k), x, at) : x); });
  return [...found.values()].map((x) => ({ x, at: at(x) || 0, text: canonical(x) }))
    .sort((p, q) => q.at - p.at || (p.text < q.text ? 1 : -1)).map(({ x }) => x);
}

// Whether a miss on one device outlasts the right answer another gave without knowing of it.
function lastingMiss(a, b) {
  const isMiss = (card) => card.seen > 0 && card.streak === 0;
  if (isMiss(a) === isMiss(b)) return null;
  const [miss, right] = isMiss(a) ? [a, b] : [b, a];
  return miss.lastSeen <= right.lastSeen && itemMemory.isTooSoon(miss.lastSeen, right.lastSeen) ? miss : null;
}

function mergeCards(a, b) {
  const own = (card) => ({ ...card, items: {}, confirmedBefore: undefined });
  const kept = lastingMiss(a, b) || higher(own(a), own(b), (c) => c.lastSeen, (c) => c.seen);
  const card = { ...kept, items: itemMemory.merge(a.items, b.items) };
  if (a.confirmedBefore || b.confirmedBefore) card.confirmedBefore = true;
  else delete card.confirmedBefore;
  return card;
}

const mergeWeeks = (a, b) => mergeMaps(a, b, (x, y) => mergeMaps(x, y, (p, q) => higher(p, q, (t) => t.answers, (t) => t.evidence)));

const GRADE_SETTINGS = ["grade", "gradeChosen"];
/** The name in `changes` that a setting's changes are counted under. */
const settingName = (key) => `setting:${GRADE_SETTINGS.includes(key) ? "grade" : key}`;
const noteName = (labId) => `note:${labId}`;

function merge(a, b) {
  // For what no change has been counted for, the copy saved last.
  const newer = higher(a, b, (s) => s.savedAt);
  const older = newer === a ? b : a;
  const changesTo = (copy, name) => copy.changes[name] || 0;
  const isTied = (name) => changesTo(a, name) === changesTo(b, name);
  // The value `of` the copy that changed it last.
  const latest = (name, of) => {
    if (!isTied(name)) return of(changesTo(a, name) > changesTo(b, name) ? a : b);
    return changesTo(a, name) ? higher(of(a), of(b)) : of(newer);
  };

  const settings = {};
  Object.keys(newer.settings).forEach((key) => { settings[key] = latest(settingName(key), (s) => s.settings[key]); });
  const gradeName = settingName("grade");
  Object.assign(settings, latest(gradeName, (s) => Object.fromEntries(GRADE_SETTINGS.map((key) => [key, s.settings[key]]))));
  // Before the aural grade had a count of its own, its changes were counted with the theory grade's.
  const auralName = settingName("auralGrade");
  if (!changesTo(a, auralName) && !changesTo(b, auralName)) settings.auralGrade = latest(gradeName, (s) => s.settings.auralGrade);
  const logName = settingName("logAnswers");
  if (isTied(logName)) settings.logAnswers = a.settings.logAnswers && b.settings.logAnswers;
  const seconds = (row) => parseInt(row, 10);
  const answerLog = !settings.logAnswers ? []
    : isTied(logName) ? mergeLogs(a.answerLog, b.answerLog, { at: seconds }).reverse() : latest(logName, (s) => s.answerLog);

  const labNotes = {};
  Object.keys({ ...a.labNotes, ...b.labNotes }).forEach((id) => {
    const note = latest(noteName(id), (s) => s.labNotes[id]) || (isTied(noteName(id)) && older.labNotes[id]);
    if (note) labNotes[id] = note;
  });

  const day = higher(a, b, (s) => Date.parse(s.answersTodayDay), (s) => s.answersToday);
  const sitting = { key: (x) => canonical([x.seed, x.grade, x.startedAt]), at: (x) => x.finishedAt };
  const run = practiceDays.mergeRuns(a, b);
  const most = (key, ...more) => Math.max(a[key], b[key], ...more);

  const out = {
    ...older, ...newer,
    versions: mergeMaps(a.versions, b.versions, Math.max),
    changes: mergeMaps(a.changes, b.changes, Math.max),
    settings, answerLog, labNotes,
    ...autoGrade.merge(newer, older),
    ...run,
    paceSince: most("paceSince") || null,
    bestStreak: most("bestStreak", run.streak),
    daysPracticed: most("daysPracticed", run.streak),
    totalAnswered: most("totalAnswered"),
    answersToday: day.answersToday,
    answersTodayDay: day.answersTodayDay,
    srs: mergeMaps(a.srs, b.srs, mergeCards),
    legacyTopicSrs: mergeMaps(a.legacyTopicSrs, b.legacyTopicSrs, (x, y) => higher(x, y, (c) => c && c.lastSeen)),
    weeklyResults: mergeWeeks(a.weeklyResults, b.weeklyResults),
    misses: mergeLogs(a.misses, b.misses, {}),
    misconceptionLog: mergeLogs(a.misconceptionLog, b.misconceptionLog, {}),
    mocks: mergeLogs(a.mocks, b.mocks, sitting),
    auralTests: mergeLogs(a.auralTests, b.auralTests, sitting),
    taught: mergeMaps(a.taught, b.taught, Math.max),
    introsHidden: [...new Set([...a.introsHidden, ...b.introsHidden])].sort(),
  };
  const resets = [a.resetAt, b.resetAt].filter(Number.isFinite);
  if (resets.length) out.resetAt = Math.max(...resets);
  return out;
}

const api = { merge, settingName, noteName };

export default api;
