// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
// Shared jsdom scaffolding for tests that boot the whole app.
import fs from "node:fs";
import path from "node:path";
import { expect, vi } from "vitest";
import { progressStore } from "./memory-store.js";

const { app, midiInput, topics } = globalThis.MTT;

const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
/** The real page's <body> markup (scripts set through innerHTML do not run). */
export const pageBody = html.slice(html.indexOf("<body>") + "<body>".length, html.indexOf("</body>"));

/** Saved progress in a store, by default a learner on Grade 4. */
export function fakeStore({ sound = false, state } = {}) {
  return progressStore(state || { stateVersion: 4, srs: {}, settings: { grade: 4, gradeChosen: true, sound } });
}

/** The time openPage starts the app at. */
export const NOW = 1700000000000;

/**
 * Opens the real page, keeping what localStorage and the address hold, as a
 * reload does. `state` is the learner's saved progress, if any; `options` are app.boot's.
 */
export function openPage({ state, ...options } = {}) {
  document.body.innerHTML = pageBody;
  return app.boot({ document, storage: progressStore(state), now: () => NOW, ...options });
}

/** A MIDI piano not yet connected: call midi.connect(). */
export function fakePiano() {
  const port = { id: "kbd", name: "Piano", manufacturer: "", state: "connected", onmidimessage: null };
  const midi = midiInput.create({
    navigator: { requestMIDIAccess: () => Promise.resolve({ inputs: new Map([["kbd", port]]), onstatechange: null }) },
  });
  const press = (note, velocity = 70, time = 0) => {
    port.onmidimessage({ data: Uint8Array.from([0x90, note, velocity]), timeStamp: time });
    port.onmidimessage({ data: Uint8Array.from([0x80, note, 0]), timeStamp: time + 100 });
  };
  return { midi, press };
}

export async function connectedPiano() {
  const piano = fakePiano();
  await piano.midi.connect();
  return piano;
}

/** Opens the real page as openPage does, for a learner on Grade 4 unless `state` says otherwise, with nothing left over from another test. */
export function bootApp({ midi, sound, state, now = () => Date.now(), ...options } = {}) {
  localStorage.removeItem(globalThis.MTT.quizResume.KEY);
  localStorage.removeItem(globalThis.MTT.quizResume.MOCK_KEY);
  localStorage.removeItem(globalThis.MTT.quizResume.AURAL_TEST_KEY);
  localStorage.removeItem(globalThis.MTT.ui.controllers.sections.KEY);
  window.location.hash = "";
  return openPage({ storage: fakeStore({ sound, state }), midi: midi || midiInput.create({ navigator: {} }), now, ...options });
}

/** A question written for a test, given the details every question carries. */
export function testQuestion(question, objectiveId = "test.dom") {
  question.meta = Object.assign({}, question.meta, {
    objectiveId,
    taskKind: "recognise",
    strand: "notation",
    difficulty: 1,
  });
  return question;
}

// Opens a single-question quiz on topic `topicId`, with the question
// that `pick(topic)` returns.
export function openQuestion(inst, topicId, pick) {
  const topic = topics.find(inst.ctx.content, topicId);
  const q = pick(topic);
  inst.router.navigate("quiz", { single: Object.assign({}, topic, { questions: () => q }) });
  return q;
}

/** Opens every bar on Progress and waits for the skills in each. */
export async function openProgressBars() {
  const rows = [...document.querySelectorAll(".grade-row")];
  rows.forEach((row) => { row.open = true; });
  await vi.waitFor(() => rows.forEach((row) => expect(row.querySelector(".skill-list")).toBeTruthy()));
}

/** Chooses a grade in the select `id`, by default the header's for theory. */
export function chooseGrade(grade, id = "grade-select") {
  const select = /** @type {HTMLSelectElement} */ (document.getElementById(id));
  select.value = String(grade);
  select.dispatchEvent(new window.Event("change"));
}

/** Types `q` in the Reference's search. */
export function searchReference(q) {
  const input = /** @type {HTMLInputElement} */ (document.getElementById("ref-search"));
  input.value = q;
  input.dispatchEvent(new window.Event("input"));
}

export const main = () => document.getElementById("main");

export const buttonByText = (re) => [...document.querySelectorAll("button")].find((b) => re.test(b.textContent));

/** The button whose text matches, which must be there. */
export function button(re) {
  const b = buttonByText(re);
  if (!b) throw new Error(`No button ${re}`);
  return b;
}

/** Taps a key of the on-screen piano within `root`. */
export function tapKey(root, midi) {
  const key = root.querySelector(`.kb-key[data-midi="${midi}"]`);
  key.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true, button: 0 }));
  key.dispatchEvent(new MouseEvent("pointerup", { bubbles: true, button: 0 }));
}

/** The learner's results, as text to compare before and after an activity that must not change them. */
export function learnerRecord(inst) {
  const { srs, totalAnswered, weeklyResults, gradeHistory, streak } = inst.store.get();
  return JSON.stringify({ srs, totalAnswered, weeklyResults, gradeHistory, streak });
}

/** Hands in a mock paper from its overview. */
export function handInMock() {
  button(/^Hand in the paper$/).click();
  button(/^Yes, hand it in$/).click();
}

// Asks for the answer after a wrong one, if another try is on offer.
export function giveUp() {
  const button = buttonByText(/^Show me the answer$/);
  if (button && !button.disabled) button.click();
}

// Answers whatever question the quiz is showing: the first choice, or "I don't
// know" on a question answered on the staff or by performing. A wrong choice
// that earns another try is given up, so the answer always shows.
export function answerCurrent() {
  const answer = document.querySelector(".choice:not(:disabled), .idk-btn:not(:disabled), .mic-self-report button:not(:disabled)");
  if (!answer) throw new Error("No way to answer the current question");
  answer.click();
  giveUp();
}

// Answers and moves on until `selector` is on the page, calling onQuestion
// before each answer. Returns what it found, or null if the session ran out.
export function answerUntil(selector, onQuestion = () => {}) {
  const find = () => document.querySelector(selector);
  for (let guard = 0; guard < 150 && !find() && !document.querySelector("#main .finish-card"); guard++) {
    onQuestion();
    answerCurrent();
    [...document.querySelectorAll("#main .btn")].pop().click();
  }
  return find();
}

export function finishSession(onQuestion) {
  answerUntil("#main .finish-card", onQuestion);
}

/** Practises one skill of a topic. */
export function drill(inst, topicId, objectiveId) {
  const topic = topics.find(inst.ctx.content, topicId);
  inst.router.navigate("quiz", { single: inst.ctx.session.objectiveUnit(topic, objectiveId) });
}

/** Makes a mock paper's seed build other questions, as an app update would. */
export function updateMockQuestions() {
  const { mock } = globalThis.MTT;
  const build = mock.paper;
  vi.spyOn(mock, "paper").mockImplementation((content, grade, seed) => ({ ...build(content, grade, seed + 1), seed }));
}
