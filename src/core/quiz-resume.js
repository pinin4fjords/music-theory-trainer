// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* core/quiz-resume.js - a stored snapshot for resuming an interrupted quiz.
 *
 * A quiz session's state (topic pool, progress, running score) lives only in
 * ui/views/quiz.js's render closure, so a refresh or back-navigation normally
 * loses it outright. This module persists just enough to reconstruct the exact
 * same session deterministically: the RNG seed, a snapshot of the SRS map
 * frozen at session start (so later answers, which update the live SRS map,
 * can't change topic selection if the session is rebuilt on resume), and the
 * learner's progress - all under a single localStorage key.
 *
 * localStorage rather than sessionStorage, because iOS routinely kills
 * backgrounded tabs and home-screen apps, which clears sessionStorage. A
 * snapshot older than MAX_AGE_MS is dropped, so "resume where I left off"
 * never resurrects a session from last week.
 *
 * The store is injected (defaults to the global localStorage) so tests can use
 * a fake. slot(key) gives the same save/load/clear under another key, for
 * another kind of session.
 *
 * A snapshot's `questions` is their fingerprint (core/fingerprint.js), and
 * check() must pass before anything else in it is used.
 *
 * Default export: the module's API object.
 */
import fingerprint from "./fingerprint.js";
import storage from "./storage.js";
import topics from "./topics.js";

const { getStore } = storage;

const KEY = "mtt.quiz-resume.v1";
const MOCK_KEY = "mtt.mock-resume.v1";
const AURAL_TEST_KEY = "mtt.aural-test-resume.v1";
const MAX_AGE_MS = 24 * 60 * 60 * 1000;

/** The curriculum a snapshot's session practises: its own, or that of the skills it drills. */
function curriculumOf(snapshot, content) {
  return snapshot.curriculum || topics.locate(content, snapshot.drill?.[0].topicId)?.curriculum;
}

// What carrying on a snapshot finds: the questions it was saved with, others
// because their music failed to load this time, or others for good.
const FIT = Object.freeze({ SAME: "same", UNLOADED: "unloaded", CHANGED: "changed" });

function slot(key) {
  function save(snapshot, store) {
    const s = getStore(store);
    if (!s) return false;
    try {
      s.setItem(key, JSON.stringify(snapshot));
      return true;
    } catch {
      return false;
    }
  }

  // `now` drops a snapshot whose `savedAt` is more than MAX_AGE_MS old.
  function load(store, now) {
    const s = getStore(store);
    if (!s) return null;
    let raw;
    try {
      raw = JSON.parse(s.getItem(key));
    } catch {
      return null; // corruption-safe
    }
    if (!raw || typeof raw !== "object") return null;
    if (now != null && !(Number.isFinite(raw.savedAt) && now - raw.savedAt <= MAX_AGE_MS)) {
      clear(store);
      return null;
    }
    return raw;
  }

  function clear(store) {
    const s = getStore(store);
    if (!s) return;
    try { s.removeItem(key); } catch { /* ok */ }
  }

  /**
   * How `questions`, rebuilt from the seed of `saved` (null when they cannot
   * be), compare with those it was saved with. A snapshot whose questions are
   * gone for good is cleared.
   */
  function check(saved, questions, { musicFailed, store }) {
    if (questions && fingerprint.of(questions) === saved.questions) return FIT.SAME;
    if (musicFailed) return FIT.UNLOADED;
    clear(store);
    return FIT.CHANGED;
  }

  return { KEY: key, save, load, clear, check };
}

const api = Object.assign({ curriculumOf, MAX_AGE_MS, MOCK_KEY, AURAL_TEST_KEY, FIT, slot }, slot(KEY));

export default api;
