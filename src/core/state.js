/* core/state.js - the central state store.
 *
 * A small, DOM-free model the UI talks to. It owns the loaded state object and
 * the only paths that mutate it: recording an answer (updates the SRS card and
 * totals) and recording a day of practice (advances the streak). It persists
 * through core/storage.js and notifies subscribers so the UI can refresh.
 *
 * Storage and the clock are injectable, so tests drive it deterministically with
 * a fake store and a fixed `now`.
 *
 * Default export: a factory; the app creates one instance.
 *   const store = state.create({ storage, now, gradeOf });
 * `gradeOf` finds the grade a skill belongs to (trends.gradeFinder).
 */
import srs from "./srs.js";
import storage from "./storage.js";
import autoGrade from "./auto-grade.js";
import manifest from "./curriculum-manifest.js";
import backlog from "./backlog.js";
import practiceDays from "./practice-days.js";
import trends from "./trends.js";
import answerLog from "./answer-log.js";
import diagnose from "./diagnose.js";
import versions from "./versions.js";
import mergeProgress from "./merge-progress.js";

// Answers needed in a day before the streak is credited, whether or not a
// session ever calls finish().
const DAY_CREDIT_THRESHOLD = 5;

// Settings that change how much is due or how much of it a session holds.
const PACE_SETTINGS = ["sessionLength", "auralInitial"];

function dayStr(ms) {
  return srs.dayKey(ms);
}

function create(opts) {
  opts = opts || {};
  const store = opts.storage || null; // null => storage uses the global localStorage
  const clock = opts.now || (() => Date.now());
  const listeners = [];

  const old = storage.readRaw(store, storage.OLD_KEY);
  const raw = storage.readRaw(store) || old;
  let state = raw ? storage.migrate(raw) : storage.defaultState();
  const storageOK = storage.probe(store);
  // Data written by a newer build can't be safely relabelled as this
  // version's shape, so this tab works in memory and never writes it back.
  let readOnly = storage.isFromNewerVersion(raw);
  let saveOK = true;
  // What this tab last read from or wrote to the browser's storage.
  let stored = storage.readText(store);
  const runId = versions.newId();

  // Stamp each change so that copies in localStorage / IndexedDB / a linked file /
  // the Gist can be compared (core/versions.js). `onPersist` mirrors
  // to the sturdy sinks (set up by the app). Each stamp is later than the last, even when that came from a device whose
  // clock is ahead.
  function persist() {
    state.versions = versions.tick(state.versions, runId);
    state.savedAt = Math.max(clock(), (state.savedAt || 0) + 1);
    writeThrough();
  }

  function writeThrough() {
    if (readOnly) return;
    saveOK = storage.save(state, store);
    stored = storage.readText(store);
    if (opts.onPersist) {
      try { opts.onPersist(state); } catch { /* mirroring must never break a save */ }
    }
  }

  // Take in a copy from another sink, tab or device: whole if it includes ours, or merged with ours
  // if each holds changes the other lacks. Returns whether ours changed. The copy goes through
  // the same validation and migration as a restored backup. `alreadyStored` is for a copy another tab
  // has just written everywhere itself.
  function hydrate(candidate, opts) {
    if (storage.validateImport(candidate)) return false;
    if (!(opts && opts.alreadyStored)) catchUp();
    const next = storage.migrate(candidate);
    const standing = storage.compare(next, state);
    if (standing === "same" || standing === "behind") return false;
    const isMerged = standing === "diverged";
    state = isMerged ? storage.normalize(mergeProgress.merge(next, state)) : next;
    if (isMerged || !(opts && opts.alreadyStored)) writeThrough();
    notify();
    return true;
  }

  // Another tab may have saved since this one last did, and its message can arrive after the
  // learner's next action here. So each change starts from what is stored.
  function catchUp() {
    const text = storage.readText(store);
    if (readOnly || text === stored) return;
    stored = text;
    const raw = storage.readRaw(store);
    if (storage.isFromNewerVersion(raw)) readOnly = true;
    else hydrate(raw, { alreadyStored: true });
  }
  const change = (fn) => (...args) => { catchUp(); return fn(...args); };

  if (old && !readOnly) {
    hydrate(old, { alreadyStored: true });
    if (storage.save(state, store)) storage.forgetOld(store);
    stored = storage.readText(store);
  }

  function notify() {
    listeners.forEach((fn) => {
      try { fn(state); } catch { /* a listener error must not break the store */ }
    });
  }

  function subscribe(fn) {
    listeners.push(fn);
    return () => {
      const i = listeners.indexOf(fn);
      if (i >= 0) listeners.splice(i, 1);
    };
  }

  function get() { return state; }
  function settings() { return state.settings; }
  function srsMap() { return state.srs; }
  function cardFor(objectiveId) { return state.srs[objectiveId] || srs.defaultCard(); }

  /**
   * The grade the learner practises a curriculum at. The working grade is a theory
   * grade; aural follows it unless set to Initial Grade (0), which has no theory.
   * @param {"written"|"aural"} curriculum
   */
  function gradeFor(curriculum) {
    return curriculum === "aural" && state.settings.auralInitial ? 0 : state.settings.grade;
  }

  function noteChange(name) {
    state.changes[name] = versions.nextChange(state.changes);
  }

  function setSetting(key, value) {
    if (state.settings[key] === value) return;
    state.settings[key] = value;
    if (PACE_SETTINGS.includes(key)) state.paceSince = clock();
    noteChange(mergeProgress.settingName(key));
    persist();
    notify();
  }

  /** Start logging answers, or stop and delete the log. */
  function setLogAnswers(on) {
    if (!on) state.answerLog = [];
    setSetting("logAnswers", on);
  }

  function clearGradeHistory(grade) {
    state.gradeHistory = autoGrade.clear(state.gradeHistory, grade);
    state.gradeHistoryTimes = autoGrade.clear(state.gradeHistoryTimes, grade);
  }

  // The learner's own choice of working grade outranks earlier results: evidence that would move
  // them off it at the end of the next session is dropped, to build up afresh.
  function chooseGrade(grade) {
    const from = state.settings.grade;
    if (grade !== from) {
      clearGradeHistory(grade < from ? grade + 1 : grade);
      state.paceSince = clock();
    }
    Object.assign(state.settings, { grade, gradeChosen: true });
    noteChange(mergeProgress.settingName("grade"));
    persist();
    notify();
  }

  /**
   * Record one answer. now defaults to the injected clock.
   * @param {string} objectiveId
   * `grade`, given for answers in a scheduled theory session, also feeds that
   * grade's recent-results window (core/auto-grade.js), unless the skill is enrichment.
   * `levelCheck` keeps the answer out of the weekly accuracy: a level check records
   * all its misses but only some of its right answers.
   * `why` and `form`, what the question was for and its kind, are only for the answer log.
   * @param {{ correct: boolean, responseMs?: number, now?: number,
   *   quality?: number, choices?: number, confidence?: number, untimed?: boolean, assisted?: boolean,
   *   items?: string[], missedItems?: string[], grade?: number, levelCheck?: boolean,
   *   why?: string, form?: string }} result
   */
  function recordAnswer(objectiveId, result) {
    const now = result.now != null ? result.now : clock();
    /** @type {Parameters<typeof srs.update>[1]} */
    const update = { correct: result.correct, responseMs: result.responseMs, untimed: result.untimed, assisted: result.assisted,
      items: result.items, missedItems: result.missedItems, now };
    if (typeof result.quality === "number") update.quality = result.quality;
    if (typeof result.choices === "number") update.choices = result.choices;
    if (typeof result.confidence === "number") update.confidence = result.confidence;
    const ownGrade = opts.gradeOf && opts.gradeOf(objectiveId);
    update.below = !!ownGrade && state.settings.gradeChosen && ownGrade.grade < gradeFor(ownGrade.curriculum);
    const before = state.srs[objectiveId];
    const after = srs.update(before, update);
    state.srs[objectiveId] = after;
    if (state.settings.logAnswers) logAnswer(objectiveId, before, now, result);
    if (ownGrade) {
      state.weeklyResults = trends.record(state.weeklyResults, ownGrade, state.srs,
        { id: objectiveId, before, after, countsForAccuracy: !result.levelCheck, now });
    }
    state.totalAnswered = (state.totalAnswered || 0) + 1;
    if (Number.isInteger(result.grade) && result.grade >= 1 && !manifest.isEnrichment(objectiveId)) {
      state.gradeHistory = autoGrade.record(state.gradeHistory, result.grade, result.correct);
      state.gradeHistoryTimes = autoGrade.recordTime(state.gradeHistoryTimes, result.grade, result.correct, now);
    }

    // Streak credit for the day is earned as answers are recorded, not only
    // by finishing a session - so quitting after enough answers still
    // counts. recordSessionDay() is idempotent per day, so a session that
    // later does call finish() cannot double-count today's credit.
    const today = dayStr(now);
    state.answersToday = state.answersTodayDay === today ? (state.answersToday || 0) + 1 : 1;
    state.answersTodayDay = today;
    const creditToday = state.answersToday >= DAY_CREDIT_THRESHOLD;

    persist();
    notify();

    if (creditToday) recordSessionDay(now);
  }

  function logAnswer(objectiveId, before, now, result) {
    const ownGrade = opts.gradeOf && opts.gradeOf(objectiveId);
    state.answerLog = answerLog.add(state.answerLog, { skill: objectiveId, before, now, result,
      grade: ownGrade ? gradeFor(ownGrade.curriculum) : state.settings.grade });
  }

  // A second go at a question missed in the same session (core/second-go.js) goes in the
  // answer log, if there is one, and changes nothing else.
  function logSecondGo(objectiveId, result) {
    if (!state.settings.logAnswers) return;
    logAnswer(objectiveId, state.srs[objectiveId], result.now, result);
    persist();
    notify();
  }

  // Advance the daily streak. Returns true if this is the first session today.
  function recordSessionDay(now) {
    const t = now != null ? now : clock();
    const today = dayStr(t);
    if (state.lastDay === today) return false;
    const yesterday = dayStr(srs.startOfDay(t, -1));
    if (state.lastDay && state.lastDay <= dayStr(srs.startOfDay(t, -backlog.BREAK_DAYS))) state.paceSince = t;
    state.streak = state.lastDay === yesterday ? (state.streak || 0) + 1 : 1;
    state.bestStreak = Math.max(state.bestStreak || 0, state.streak);
    state.daysPracticed = (state.daysPracticed || 0) + 1;
    state.lastDay = today;
    state.practiceDays = practiceDays.normalize(state.practiceDays, state.streak, today);
    persist();
    notify();
    return true;
  }

  function doneToday(now) {
    return state.lastDay === dayStr(now != null ? now : clock());
  }

  // Put `next` in place of the state on purpose. Its epoch is above those of the state it
  // replaces and any `rejected` copy, so that no copy made from either is merged back in.
  // resetAt marks a blank state as deliberate, so it isn't taken for a fresh browser's.
  function replaceWith(next, rejected) {
    next.epoch = versions.nextEpoch([next, state, rejected]);
    state = next;
    if (storage.isBlank(state)) state.resetAt = clock();
    persist();
    notify();
  }

  // Replace the entire state with a backup, or a copy the learner chose over this one. Already
  // migrated/validated.
  function restore(newState) {
    replaceWith(storage.normalize(newState));
  }

  /** Keep this progress over a `rejected` copy, wherever that is. */
  function keepOver(rejected) {
    replaceWith(state, rejected);
  }

  // Wipe progress back to defaults while keeping preferences (grade, theme, sound).
  function reset() {
    const blank = storage.defaultState();
    Object.assign(blank.settings, state.settings);
    replaceWith(blank);
  }

  // Append one wrong-answer record to a small bounded history (newest
  // first), for the Progress view's "recent misses" review list. Diagnosed
  // misconceptions go to their own longer log; returns how often each of
  // this answer's has come up there recently.
  function recordMiss(entry) {
    const record = storage.normalizeMiss(Object.assign({}, entry, { at: entry.at != null ? entry.at : clock() }));
    state.misses = [record].concat(state.misses || []).slice(0, storage.MISS_LOG_MAX);
    const ids = entry.misconceptions || [];
    const counts = {};
    if (ids.length) {
      const logged = ids.map((id) => ({ id, objectiveId: record.objectiveId || "", at: record.at }));
      state.misconceptionLog = logged.concat(state.misconceptionLog || []).slice(0, storage.MISCONCEPTION_LOG_MAX);
      diagnose.patterns(state.misconceptionLog, record.at, { min: 1 }).forEach(({ id, count }) => { if (ids.includes(id)) counts[id] = count; });
    }
    persist();
    notify();
    return counts;
  }

  // Keep a finished mock paper (core/mock.js record), newest first. It
  // touches neither the SRS nor the answer totals.
  function recordMock(entry) {
    const record = storage.normalizeMock(entry);
    if (!record) return;
    state.mocks = [record].concat(state.mocks).slice(0, storage.MOCK_LOG_MAX);
    persist();
    notify();
  }

  // Keep a finished aural test simulation (core/aural-test.js record),
  // newest first, apart from the SRS like a mock paper.
  function recordAuralTest(entry) {
    const record = storage.normalizeAuralTest(entry);
    if (!record) return null;
    state.auralTests = [record].concat(state.auralTests).slice(0, storage.AURAL_TEST_LOG_MAX);
    persist();
    notify();
    return record;
  }

  function saveLabNote(labId, note) {
    const prediction = (note.prediction || "").trim();
    const observation = (note.observation || "").trim();
    const current = (state.labNotes || {})[labId];
    if (current && current.prediction === prediction && current.observation === observation) return;
    if (!current && !prediction && !observation) return;

    const labNotes = Object.assign({}, state.labNotes || {});
    if (prediction || observation) labNotes[labId] = { prediction, observation };
    else delete labNotes[labId];
    state.labNotes = labNotes;
    noteChange(mergeProgress.noteName(labId));
    persist();
    notify();
  }

  function markTaught(ids) {
    state.taught = Object.assign({}, state.taught, Object.fromEntries(ids.map((id) => [id, clock()])));
    persist();
    notify();
  }

  function hideIntro(grade) {
    if (state.introsHidden.includes(grade)) return;
    state.introsHidden = state.introsHidden.concat(grade);
    persist();
    notify();
  }

  // Move the working grade as autoGrade.decide called for, or put it back.
  // Undoing wipes the window that triggered the move, so the move has to be
  // earned again rather than fire at the end of the next session.
  function applyGradeChange(change) {
    state.settings.grade = change.to;
    state.paceSince = clock();
    state.settings.gradeChosen = true;
    noteChange(mergeProgress.settingName("grade"));
    persist();
    notify();
  }

  function undoGradeChange(change) {
    state.settings.grade = change.from;
    state.paceSince = clock();
    noteChange(mergeProgress.settingName("grade"));
    clearGradeHistory(change.direction === "up" ? change.to : change.from);
    persist();
    notify();
  }

  function exportJSON() {
    return storage.exportJSON(state);
  }

  return {
    get, settings, gradeFor, srsMap, cardFor, subscribe,
    doneToday, hydrate, exportJSON,
    setSetting: change(setSetting), setLogAnswers: change(setLogAnswers), chooseGrade: change(chooseGrade),
    recordAnswer: change(recordAnswer), logSecondGo: change(logSecondGo), recordSessionDay: change(recordSessionDay), recordMiss: change(recordMiss),
    recordMock: change(recordMock), recordAuralTest: change(recordAuralTest), saveLabNote: change(saveLabNote),
    markTaught: change(markTaught), hideIntro: change(hideIntro),
    applyGradeChange: change(applyGradeChange), undoGradeChange: change(undoGradeChange),
    restore: change(restore), keepOver: change(keepOver), reset: change(reset),
    get storageOK() { return storageOK; },
    get saveOK() { return saveOK; },
    get readOnly() { return readOnly; },
  };
}

const api = { create, dayStr };

export default api;
