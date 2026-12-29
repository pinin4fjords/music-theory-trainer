// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* The DOM-free app modules under the names tests reach them by
 * (`globalThis.MTT.music`, `globalThis.MTT.content`, ...). A test-only
 * aggregate built by test/setup.js; the app itself wires modules with imports.
 */
import rng from "../src/core/rng.js";
import music from "../src/music.js";
import topics from "../src/core/topics.js";
import objectives from "../src/core/objectives.js";
import validate from "../src/core/validate.js";
import diagnose from "../src/core/diagnose.js";
import notation from "../src/notation.js";
import staffEditor from "../src/staff-editor.js";
import audio from "../src/audio.js";
import audioSampler from "../src/audio-sampler.js";
import audioInput from "../src/audio-input.js";
import midiInput from "../src/midi-input.js";
import rhythmGrade from "../src/rhythm-grade.js";
import singGrade from "../src/sing-grade.js";
import srs from "../src/core/srs.js";
import practiceItems from "../src/core/practice-items.js";
import itemMemory from "../src/core/item-memory.js";
import curriculum from "../src/core/curriculum-manifest.js";
import analytics from "../src/core/analytics.js";
import autoGrade from "../src/core/auto-grade.js";
import backlog from "../src/core/backlog.js";
import storage from "../src/core/storage.js";
import quizResume from "../src/core/quiz-resume.js";
import fingerprint from "../src/core/fingerprint.js";
import practiceDays from "../src/core/practice-days.js";
import trends from "../src/core/trends.js";
import answerLog from "../src/core/answer-log.js";
import persist from "../src/core/persist.js";
import gist from "../src/core/gist.js";
import labs from "../src/labs.js";
import auralGen from "../src/content/aural/melody-engine.js";
import content from "../src/content/index.js";
import secondGo from "../src/core/second-go.js";
import session from "../src/core/session.js";
import practiseNext from "../src/core/practise-next.js";
import placement from "../src/core/placement.js";
import mock from "../src/core/mock.js";
import auralTest from "../src/core/aural-test.js";
import strands from "../src/core/strands.js";
import state from "../src/core/state.js";

export default {
  rng, music, topics, objectives, validate, diagnose, notation, staffEditor,
  audio, audioSampler, audioInput, midiInput, rhythmGrade, singGrade, srs, practiceItems, itemMemory, curriculum,
  analytics, autoGrade, backlog, storage, practiceDays, trends, answerLog, quizResume, fingerprint, persist, gist, labs, auralGen, content, secondGo, session,
  practiseNext, placement, mock, auralTest, strands, state,
};
