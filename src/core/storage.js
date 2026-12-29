// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* core/storage.js - versioned persistence, migration and backup/restore.
 *
 * Persisted state lives under a single localStorage key. A `stateVersion` field
 * lets the app evolve the shape over time without losing a returning learner's
 * progress: on load, data from an earlier version is run forward through a
 * migration pipeline to the current shape. Anything unreadable falls back to
 * clean defaults rather than crashing.
 *
 * Backup/restore is local-file based (no server): exportJSON serialises state;
 * importJSON validates and migrates an uploaded file, with clear errors.
 *
 * A copy from before OLDEST_VERSION is refused as a backup or from another tab, and a Gist or
 * linked file holding one is left as it is.
 *
 * `localStorage` is injected (defaults to the global) so tests can use a fake.
 *
 * Default export: the module's API object.
 */
import srs from "./srs.js";
import itemMemory from "./item-memory.js";
import mock from "./mock.js";
import auralTest from "./aural-test.js";
import autoGrade from "./auto-grade.js";
import practiceDays from "./practice-days.js";
import trends from "./trends.js";
import answerLog from "./answer-log.js";
import versions from "./versions.js";

const KEY = "mtt.progress"; // read by src/theme-boot.js too
const LONGEST_STREAK = 36500;
const PROBE = "mtt.probe";
const CURRENT_VERSION = 4;
const OLDEST_VERSION = 4; // the oldest that can be migrated
const SESSION_LENGTHS = [5, 10, 20];
const MISCONCEPTION_LOG_MAX = 40;
// Recent-misses history is deliberately small: a glance-back list for
// deliberate review, not a full answer log.
const MISS_LOG_MAX = 20;
const MOCK_LOG_MAX = 20;
const AURAL_TEST_LOG_MAX = 20;
const NEWER_VERSION_MESSAGE = "This progress was saved by a newer version of Motif. Reload the app to update it.";
const OLDER_VERSION_MESSAGE = "This progress was saved by an old version of Motif that this one can't read.";

function defaultState() {
  return {
    stateVersion: CURRENT_VERSION,
    // Which changes this copy holds (see core/versions.js).
    versions: {},
    epoch: { n: 0, id: "" },
    changes: {},
    streak: 0,
    bestStreak: 0,
    daysPracticed: 0,
    lastDay: null,
    practiceDays: [], // recent credited days, newest first (see core/practice-days.js)
    paceSince: null, // when practice at this grade and session length began (see core/backlog.js)
    totalAnswered: 0,
    answersToday: 0,
    answersTodayDay: null,
    misses: [],
    misconceptionLog: [],
    // Finished mock papers, newest first (see core/mock.js record). Kept
    // apart from the SRS so a mock never counts as practice.
    mocks: [],
    // Finished aural test simulations, newest first (see core/aural-test.js
    // record), likewise kept apart from the SRS.
    auralTests: [],
    srs: {}, // objectiveId -> Card (see core/srs.js)
    // grade -> recent scheduled-theory results, oldest first (see core/auto-grade.js).
    gradeHistory: {},
    gradeHistoryTimes: {}, // when those answers were given
    gradeHistoryCleared: {}, // when a grade's were last dropped
    weeklyResults: {}, // Monday -> grade -> that week's tally (see core/trends.js)
    answerLog: [], // the latest answers, oldest first, if settings.logAnswers (see core/answer-log.js)
    legacyTopicSrs: {}, // topicId -> Card, from when progress was kept by topic. Nothing reads it.
    labNotes: {},
    // Guided teaching (core/teach.js): what was taught -> when, and the
    // grades whose intro the learner has put away.
    taught: {},
    introsHidden: [],
    // gradeChosen: false marks a brand-new learner, so the home screen can show
    // a first-run grade picker instead of a cold dashboard.
    // grade is the theory grade; auralGrade is null until either is chosen.
    settings: { sound: true, grade: 4, theme: "system", gradeChosen: false, sessionLength: 10, midi: false, autoGrade: true, auralGrade: null, logAnswers: false, gradeSuggestionDismissed: null, backlogNoteHidden: false },
  };
}

function getStore(store) {
  if (store) return store;
  try {
    return globalThis.localStorage || null;
  } catch {
    return null;
  }
}

// Does persistence actually work here? (Some browsers refuse to persist for
// file:// pages, which would silently lose streaks.)
function probe(store) {
  const s = getStore(store);
  if (!s) return false;
  try {
    s.setItem(PROBE, "1");
    s.removeItem(PROBE);
    return true;
  } catch {
    return false;
  }
}

// --- Migration pipeline --------------------------------------------------
// MIGRATIONS[n] takes an object of version n and returns one of version n + 1. A change to the
// saved shape that normalize can't make good adds a step here and raises CURRENT_VERSION.
// OLDEST_VERSION goes up only when the steps before it are dropped.

const MIGRATIONS = {};

/** Run `data` forward to version `current` through `steps`. */
function upgrade(data, steps = MIGRATIONS, current = CURRENT_VERSION) {
  for (let version = versionOf(data); version < current && steps[version]; version++) {
    data = Object.assign(steps[version](data), { stateVersion: version + 1 });
  }
  return data;
}

// Run raw stored data forward to the current version.
function migrate(raw) {
  return isPlainObject(raw) ? normalizeClean(upgrade(stripUnsafeKeys(raw))) : defaultState();
}

// JSON.parse keeps "__proto__" as an own key, and Object.assign would then
// replace the target's prototype; drop such keys anywhere in the tree.
const UNSAFE_KEYS = new Set(["__proto__", "constructor", "prototype"]);
function stripUnsafeKeys(value) {
  if (Array.isArray(value)) return value.map(stripUnsafeKeys);
  if (!value || typeof value !== "object") return value;
  const out = {};
  Object.keys(value).forEach((k) => { if (!UNSAFE_KEYS.has(k)) out[k] = stripUnsafeKeys(value[k]); });
  return out;
}

function isPlainObject(v) {
  return !!v && typeof v === "object" && !Array.isArray(v);
}

function count(v) {
  return Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0;
}

function dayOrNull(v) {
  return srs.isDayKey(v) ? v : null;
}

function str(v) {
  if (typeof v === "string") return v;
  return v == null ? "" : String(v);
}

function gradeOrNull(v) {
  return Number.isInteger(v) && v >= 1 && v <= 8 ? v : null;
}

// Aural grades start at Initial Grade, 0.
function auralGradeOrNull(v) {
  return v === 0 ? 0 : gradeOrNull(v);
}

// A miss keeps the staves it showed, so the review list can draw them again.
// Each is a notation.js spec; one that is not a plain object or is
// implausibly large is dropped rather than drawn.
const MISS_STAVES_MAX = 3;
// The longest answers, eight bars of three or four staves, come to about 13,000.
const STAFF_CHARS_MAX = 24000;

// Drawing a stave repeats some steps as many times as a number in it says, so a number
// that no music needs could freeze the page. Numbers in text count, as they are read alike.
const STAFF_NUMBER_MAX = 1000;
const STAFF_NUMBERS_MAX = new Map(Object.entries({ octave: 9, accidental: 3, dots: 3, tremolo: 3, tremoloPair: 3, at: 1e7, ticks: 1e7 }));

function boundedNumber(key, value) {
  if (Math.abs(Number(value)) > (STAFF_NUMBERS_MAX.get(key) ?? STAFF_NUMBER_MAX)) throw new RangeError("Too large to draw: " + key);
  return value;
}

function staffSpecOrNull(spec) {
  if (!isPlainObject(spec)) return null;
  try {
    return JSON.stringify(spec, boundedNumber).length <= STAFF_CHARS_MAX ? spec : null;
  } catch { return null; }
}

function normalizeMiss(m) {
  if (!isPlainObject(m)) return null;
  return {
    topicId: str(m.topicId),
    topicTitle: str(m.topicTitle),
    objectiveId: str(m.objectiveId),
    objectiveTitle: str(m.objectiveTitle),
    grade: auralGradeOrNull(m.grade),
    prompt: str(m.prompt),
    excerpt: str(m.excerpt),
    yourAnswer: str(m.yourAnswer),
    correctAnswer: str(m.correctAnswer),
    staves: Array.isArray(m.staves) ? m.staves.map((spec) => staffSpecOrNull(spec)).filter(Boolean).slice(0, MISS_STAVES_MAX) : [],
    attempt: staffSpecOrNull(m.attempt),
    at: Number.isFinite(m.at) ? m.at : null,
  };
}

function normalizeMisconception(m) {
  if (!isPlainObject(m) || typeof m.id !== "string" || !m.id) return null;
  return { id: m.id, objectiveId: str(m.objectiveId), at: Number.isFinite(m.at) ? m.at : null };
}

const MOCK_ITEMS_MAX = Math.max(...Object.keys(mock.BLUEPRINT).map((g) => mock.totalOf(Number(g))));
const MOCK_PARTS_MAX = 12;

function texts(list) {
  return Array.isArray(list) ? list.slice(0, MOCK_PARTS_MAX).map(str) : [];
}

function picks(list) {
  return Array.isArray(list) ? list.slice(0, MOCK_PARTS_MAX).map((t) => (t == null ? null : str(t))) : [];
}

// A stored mock record (core/mock.js record), or null if it is unusable. An
// item's `value` is its worth in real marks, fractional when a section's
// marks do not divide evenly between its questions.
function normalizeMock(m) {
  if (!isPlainObject(m) || !Number.isFinite(m.seed) || !Array.isArray(m.items)) return null;
  const grade = gradeOrNull(m.grade);
  if (grade == null) return null;
  return {
    seed: m.seed,
    grade,
    startedAt: Number.isFinite(m.startedAt) ? m.startedAt : null,
    finishedAt: Number.isFinite(m.finishedAt) ? m.finishedAt : null,
    limitMin: count(m.limitMin),
    timedOut: m.timedOut === true,
    earned: Math.min(count(m.earned), count(m.marks)),
    marks: count(m.marks),
    questions: Number.isFinite(m.questions) ? m.questions : null,
    items: m.items.slice(0, MOCK_ITEMS_MAX).filter(isPlainObject).map((it) => Object.assign({
      objectiveId: str(it.objectiveId),
      topicId: str(it.topicId),
      section: str(it.section),
      value: Number.isFinite(it.value) && it.value > 0 ? Math.min(it.value, mock.totalOf(grade)) : 0,
      marks: count(it.marks),
      earned: Math.min(count(it.earned), count(it.marks)),
      picks: picks(it.picks),
      answers: texts(it.answers),
    }, staffSpecOrNull(it.staff) && { staff: it.staff })),
  };
}

const AURAL_ITEMS_MAX = 40;
const capped = (x, max) => (Number.isFinite(x) ? Math.min(max, Math.max(0, x)) : 0);
const stringOrNull = (x) => (x == null ? null : str(x));

// A stored aural test record (core/aural-test.js record), or null if it is
// unusable.
function normalizeAuralTest(t) {
  if (!isPlainObject(t) || !Number.isFinite(t.seed) || !Array.isArray(t.items)) return null;
  const grade = auralGradeOrNull(t.grade);
  if (grade == null) return null;
  const mark = Math.min(count(t.mark), auralTest.TOTAL_MARKS);
  return {
    grade,
    seed: t.seed,
    startedAt: Number.isFinite(t.startedAt) ? t.startedAt : null,
    finishedAt: Number.isFinite(t.finishedAt) ? t.finishedAt : null,
    mark,
    band: auralTest.bandOf(mark).name,
    questions: Number.isFinite(t.questions) ? t.questions : null,
    music: stringOrNull(t.music),
    tests: (Array.isArray(t.tests) ? t.tests : []).filter(isPlainObject).map((row) => {
      const outOf = capped(row.outOf, auralTest.TOTAL_MARKS);
      return { id: str(row.id), title: str(row.title), marks: capped(row.marks, outOf), outOf };
    }),
    items: t.items.slice(0, AURAL_ITEMS_MAX).filter(isPlainObject).map((it) => ({
      test: str(it.test),
      task: str(it.task),
      category: auralTest.CATEGORIES.includes(it.category) ? it.category : auralTest.CATEGORIES[0],
      objectiveId: str(it.objectiveId),
      topicId: str(it.topicId),
      prompt: str(it.prompt),
      given: stringOrNull(it.given),
      answer: str(it.answer),
      credit: capped(it.credit, 1),
      self: it.self === true,
      plays: count(it.plays),
      again: it.again === true,
      clef: stringOrNull(it.clef),
    })),
  };
}

// Merge onto defaults so a partial or hand-edited object never has missing
// keys, and coerce every field the views interpolate into HTML to its
// expected type: restored files and synced copies are untrusted input.
function normalize(data) {
  return normalizeClean(isPlainObject(data) ? stripUnsafeKeys(data) : {});
}

function normalizeClean(data) {
  const out = Object.assign(defaultState(), data);
  const settings = isPlainObject(data.settings) ? data.settings : {};
  out.settings = Object.assign(defaultState().settings, settings);
  out.srs = isPlainObject(data.srs) ? data.srs : {};
  Object.keys(out.srs).forEach((id) => {
    const card = srs.normalizeCard(isPlainObject(out.srs[id]) ? out.srs[id] : {});
    out.srs[id] = Object.assign(card, { items: itemMemory.normalize(card.items) });
  });
  out.legacyTopicSrs = isPlainObject(data.legacyTopicSrs) ? data.legacyTopicSrs : {};
  out.gradeHistory = autoGrade.normalize(data.gradeHistory);
  Object.assign(out, autoGrade.normalizeTimes(data, out.gradeHistory));
  out.weeklyResults = trends.normalize(data.weeklyResults);
  out.labNotes = {};
  if (isPlainObject(data.labNotes)) {
    Object.keys(data.labNotes).forEach((id) => {
      const n = data.labNotes[id];
      if (isPlainObject(n)) out.labNotes[id] = { prediction: str(n.prediction), observation: str(n.observation) };
    });
  }
  out.taught = {};
  if (isPlainObject(data.taught)) {
    Object.keys(data.taught).forEach((id) => { if (Number.isFinite(data.taught[id])) out.taught[id] = data.taught[id]; });
  }
  out.introsHidden = Array.isArray(data.introsHidden) ? [...new Set(data.introsHidden.filter((g) => gradeOrNull(g)))] : [];
  ["streak", "bestStreak", "daysPracticed", "totalAnswered", "answersToday"].forEach((k) => { out[k] = count(out[k]); });
  out.streak = Math.min(out.streak, LONGEST_STREAK);
  out.lastDay = dayOrNull(out.lastDay);
  if (out.lastDay) out.streak = Math.max(1, out.streak);
  if (!Number.isFinite(out.paceSince)) out.paceSince = null;
  out.practiceDays = practiceDays.normalize(data.practiceDays, out.streak, out.lastDay);
  out.answersTodayDay = dayOrNull(out.answersTodayDay);
  out.misses = Array.isArray(data.misses) ? data.misses.map(normalizeMiss).filter(Boolean).slice(0, MISS_LOG_MAX) : [];
  out.mocks = Array.isArray(data.mocks) ? data.mocks.map(normalizeMock).filter(Boolean).slice(0, MOCK_LOG_MAX) : [];
  out.auralTests = Array.isArray(data.auralTests) ? data.auralTests.map(normalizeAuralTest).filter(Boolean).slice(0, AURAL_TEST_LOG_MAX) : [];
  out.misconceptionLog = Array.isArray(data.misconceptionLog) ? data.misconceptionLog.map(normalizeMisconception).filter(Boolean).slice(0, MISCONCEPTION_LOG_MAX) : [];
  if (!Number.isFinite(out.savedAt)) delete out.savedAt;
  if (!Number.isFinite(out.resetAt)) delete out.resetAt;
  Object.assign(out, versions.normalize(data));
  out.stateVersion = CURRENT_VERSION;
  if (!gradeOrNull(out.settings.grade)) out.settings.grade = 4;
  if (!["light", "dark", "system"].includes(out.settings.theme)) out.settings.theme = "system";
  if (!SESSION_LENGTHS.includes(out.settings.sessionLength)) out.settings.sessionLength = 10;
  ["sound", "gradeChosen", "midi", "autoGrade", "logAnswers", "backlogNoteHidden"].forEach((k) => {
    if (typeof out.settings[k] !== "boolean") out.settings[k] = defaultState().settings[k];
  });
  // Saves without an aural grade practised aural at the theory one, or at Initial Grade if auralInitial.
  const legacyAural = settings.auralInitial === true ? 0 : out.settings.gradeChosen ? out.settings.grade : null;
  out.settings.auralGrade = auralGradeOrNull(settings.auralGrade) ?? legacyAural;
  delete out.settings.auralInitial;
  out.answerLog = out.settings.logAnswers ? answerLog.normalize(data.answerLog) : [];
  const dismissed = out.settings.gradeSuggestionDismissed;
  out.settings.gradeSuggestionDismissed = isPlainObject(dismissed) && gradeOrNull(dismissed.from) && gradeOrNull(dismissed.to)
    ? { from: dismissed.from, to: dismissed.to } : null;
  return out;
}

function hasHistory(s) {
  return !!s && (count(s.totalAnswered) > 0 || !!s.lastDay || count(s.streak) > 0
    || (isPlainObject(s.srs) && Object.keys(s.srs).length > 0)
    || (Array.isArray(s.misses) && s.misses.length > 0)
    || (Array.isArray(s.mocks) && s.mocks.length > 0)
    || (Array.isArray(s.auralTests) && s.auralTests.length > 0)
    || (isPlainObject(s.taught) && Object.keys(s.taught).length > 0)
    || (isPlainObject(s.labNotes) && Object.keys(s.labNotes).length > 0));
}

// A copy with no history that was never deliberately reset is what a fresh
// or evicted browser starts from, so it never replaces progress.
function isBlank(s) {
  return !hasHistory(s) && !Number.isFinite(s && s.resetAt);
}

// Valid progress worth asking about before it is overwritten.
function holdsProgress(s) {
  return !validateImport(s) && !isBlank(s);
}

/**
 * How copy `a` stands to copy `b`, as versions.compare says, except that a blank copy
 * never comes ahead of one with history.
 */
function compare(a, b) {
  const blank = isBlank(a);
  if (blank !== isBlank(b)) return blank ? "behind" : "ahead";
  return versions.compare(a, b);
}

function versionOf(raw) {
  return raw && Number.isInteger(raw.stateVersion) ? raw.stateVersion : 1;
}

function isFromNewerVersion(raw) {
  return versionOf(raw) > CURRENT_VERSION;
}

const looksLikeProgress = (raw) => isPlainObject(raw) && isPlainObject(raw.srs);

function isFromOlderVersion(raw) {
  return looksLikeProgress(raw) && versionOf(raw) < OLDEST_VERSION;
}

/** The stored copy as text, or null if there is none or it can't be read. */
function readText(store) {
  try { return getStore(store).getItem(KEY); } catch { return null; }
}

// The stored copy as parsed JSON, before migration (null if absent or corrupt).
function readRaw(store) {
  try {
    const raw = JSON.parse(readText(store));
    return isPlainObject(raw) ? raw : null;
  } catch {
    return null;
  }
}

function save(state, store) {
  const s = getStore(store);
  if (!s) return false;
  try {
    s.setItem(KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

// --- Backup / restore ----------------------------------------------------

function exportJSON(state) {
  return JSON.stringify(state, null, 2);
}

// Minimal structural check that an object is plausibly our state, in a version this app can
// use. Skill cards are always saved, even with none yet; other apps' files share the other keys.
function validateImport(obj) {
  if (!isPlainObject(obj)) return "Not a JSON object.";
  if (!looksLikeProgress(obj)) return "This file doesn't look like saved progress.";
  if (isFromNewerVersion(obj)) return NEWER_VERSION_MESSAGE;
  if (isFromOlderVersion(obj)) return OLDER_VERSION_MESSAGE;
  return null;
}

/** Parsed JSON, or the text itself when it isn't JSON, so isUnreadable can tell that from nothing at all. */
function parseCopy(text) {
  if (!text || !text.trim()) return null;
  try { return JSON.parse(text); } catch { return text; }
}

/** Whether what is held where progress is kept is something else, or too old to read, which saving there would destroy. */
function isUnreadable(copy) {
  const isEmpty = copy == null || (isPlainObject(copy) && !Object.keys(copy).length);
  return !isEmpty && !isFromNewerVersion(copy) && !!validateImport(copy);
}

/**
 * Parse + validate + migrate an uploaded backup.
 * @returns {{ ok: true, state: object } | { ok: false, error: string }}
 */
function importJSON(text) {
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, error: "That file isn't valid JSON." };
  }
  const err = validateImport(parsed);
  if (err) return { ok: false, error: err };
  try {
    return { ok: true, state: migrate(parsed) };
  } catch {
    return { ok: false, error: "That backup couldn't be restored (unexpected shape)." };
  }
}

const api = {
  KEY, CURRENT_VERSION, OLDEST_VERSION, NEWER_VERSION_MESSAGE, OLDER_VERSION_MESSAGE, MISCONCEPTION_LOG_MAX, MISS_LOG_MAX, normalizeMiss, MOCK_LOG_MAX,
  AURAL_TEST_LOG_MAX, SESSION_LENGTHS, defaultState, getStore, probe, upgrade, migrate, normalize, normalizeMock, normalizeAuralTest, readText, readRaw, save,
  exportJSON, importJSON, validateImport,
  isBlank, holdsProgress, compare, isFromNewerVersion, isFromOlderVersion, parseCopy, isUnreadable,
};

export default api;
