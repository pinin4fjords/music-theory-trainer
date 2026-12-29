// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* ui/components.js - reusable UI primitives.
 *
 * Small, dependency-free DOM helpers shared by the views. The accessibility
 * behaviours live here so every view inherits them: an ARIA-live region for
 * announcements, keyboard-operable "card" buttons, and focus helpers.
 *
 * Default export: the module's API object.
 */
import audio from "../audio.js";
import music from "../music.js";
import notation from "../notation.js";
import listeners from "../core/listeners.js";
import quizResume from "../core/quiz-resume.js";
import icons from "./icons.js";

// For any value interpolated into el(): progress is restored from files and
// synced copies, so even fields expected to be numbers are untrusted.
function escapeHtml(value) {
  return String(value == null ? "" : value)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

function el(html) {
  const d = document.createElement("div");
  d.innerHTML = String(html).trim();
  return d.firstChild;
}

function clear(node) {
  while (node && node.firstChild) node.removeChild(node.firstChild);
}

// A single persistent ARIA-live region used for all announcements (answer
// feedback, view changes). polite by default; assertive for urgent updates.
let liveRegion = null;
function ensureLiveRegion() {
  if (liveRegion && document.body.contains(liveRegion)) return liveRegion;
  liveRegion = document.getElementById("a11y-live");
  if (!liveRegion) {
    liveRegion = el(`<div id="a11y-live" class="sr-only" aria-live="polite" aria-atomic="true"></div>`);
    document.body.appendChild(liveRegion);
  }
  return liveRegion;
}

function announce(message, assertive) {
  const region = ensureLiveRegion();
  region.setAttribute("aria-live", assertive ? "assertive" : "polite");
  // Clear then set on the next frame so repeated identical messages re-announce.
  region.textContent = "";
  const set = () => { region.textContent = message; };
  if (globalThis.requestAnimationFrame) globalThis.requestAnimationFrame(set);
  else set();
}

function focus(node, options) {
  if (!node) return;
  if (!node.hasAttribute("tabindex") && !/^(A|BUTTON|INPUT|SELECT|TEXTAREA)$/.test(node.tagName)) {
    node.setAttribute("tabindex", "-1");
  }
  try { node.focus(options); } catch { /* focus can throw on detached nodes */ }
}

function page() { return document.scrollingElement || document.documentElement; }

function scrollToTop() { page().scrollTop = 0; }

// The part of the window that sticky and fixed bars leave uncovered: the
// header, with any strip of tabs beneath it, at the top and, at the bottom, the open piano
// and a phone's tab bar. A dialog covers the header and the tabs.
// Anything marked data-pinned covers `node` too where it sticks above it.
function visibleBand(node) {
  const height = globalThis.innerHeight || 0;
  let top = 0, bottom = height;
  const panel = node.closest(".explainer-modal-panel");
  if (panel) ({ top, bottom } = panel.getBoundingClientRect());
  document.querySelectorAll(panel ? ".piano-dock" : "header.appbar, nav.subtabs, nav.tabs, .piano-dock").forEach((bar) => {
    const r = bar.getBoundingClientRect();
    if (!r.height) return;
    if (r.top + r.bottom < height) top = Math.max(top, r.bottom);
    else bottom = Math.min(bottom, r.top);
  });
  const across = node.getBoundingClientRect();
  document.querySelectorAll("[data-pinned]").forEach((pinned) => {
    if (getComputedStyle(pinned).position !== "sticky") return;
    const r = pinned.getBoundingClientRect();
    if (!node.contains(pinned) && !pinned.contains(node) && r.left < across.right && r.right > across.left) top += r.height;
  });
  return { top, bottom };
}

// What scrolls to bring `node` into view: the dialog it is in, or the page.
const scrollerOf = (node) => node.closest(".explainer-modal-panel") || page();

// Scrolls down just far enough to show `start` through `end`, without pushing
// `keep` (the learner's answer) above the visible band, unless that would
// leave the beginning of `start` hidden.
function scrollToShow(start, end, keep) {
  const scroller = scrollerOf(start);
  const bars = visibleBand(start);
  const band = { top: bars.top + 8, bottom: bars.bottom - 8 };
  const s = start.getBoundingClientRect();
  const needed = end.getBoundingClientRect().bottom - band.bottom;
  if (needed <= 0) return;
  const room = keep.getBoundingClientRect().top - band.top;
  const glimpse = s.top + Math.min(s.height, 96) - band.bottom;
  const delta = Math.max(Math.min(needed, room), glimpse);
  if (delta > 0) scroller.scrollTop += delta;
}

// Keeps `node`'s height in the CSS variable `name` on `host`, for what sticks
// below it: it changes as the window turns or its music is drawn.
function trackHeight(node, host, name) {
  if (typeof ResizeObserver !== "function") return;
  new ResizeObserver(() => host.style.setProperty(name, `${node.offsetHeight}px`)).observe(node);
}

// Scrolls until `node` starts at the top of the visible band.
function scrollToStart(node) {
  page().scrollTop += node.getBoundingClientRect().top - visibleBand(node).top;
}

// A clickable card rendered as a real <button>, so it is keyboard-operable and
// announced as a button. (Plain clickable <div>s are not reachable by keyboard.)
function cardButton(innerHtml, onClick, extraClass) {
  const b = document.createElement("button");
  b.className = "card topic as-button" + (extraClass ? " " + extraClass : "");
  b.type = "button";
  b.innerHTML = innerHtml;
  b.addEventListener("click", onClick);
  return b;
}

/**
 * A row of buttons with one chosen at a time: { el, press(i) }. press marks the
 * choice, or none for -1, without calling onPick(i).
 */
function choiceRow(labels, name, onPick) {
  const row = document.createElement("div");
  row.className = "explainer-controls choice-row";
  row.setAttribute("role", "group");
  row.setAttribute("aria-label", name);
  const buttons = labels.map((label, i) => button(label, () => onPick(i), { className: "ghost" }));
  const press = (chosen) => buttons.forEach((b, i) => b.setAttribute("aria-pressed", String(i === chosen)));
  press(-1);
  row.append(...buttons);
  return { el: row, press };
}

// Greys out a button that has nothing to do yet. Unlike a disabled one it keeps the focus.
function setUsable(b, usable) { b.setAttribute("aria-disabled", String(!usable)); }

function button(label, onClick, opts) {
  opts = opts || {};
  const b = document.createElement("button");
  b.className = "btn" + (opts.className ? " " + opts.className : "");
  b.type = "button";
  b.textContent = label;
  if (opts.ariaLabel) b.setAttribute("aria-label", opts.ariaLabel);
  b.addEventListener("click", onClick);
  return b;
}

// A button that says what is happening while it cannot be pressed. A busy label
// is there to be read, so it is not faded as other disabled buttons are.
function setBusy(b, label) {
  b.disabled = true;
  b.setAttribute("aria-busy", "true");
  b.textContent = label;
}

// A button that says what has finished, and cannot be pressed until it is reset.
// Its label is there to be read too.
function setDone(b, label) {
  b.disabled = true;
  b.removeAttribute("aria-busy");
  b.classList.add("btn-done");
  b.textContent = label;
}

function setReady(b, label) {
  b.disabled = false;
  b.removeAttribute("aria-busy");
  b.classList.remove("btn-done");
  b.textContent = label;
}

// A labelled drop-down of `options`, [value, text] each.
function selectField(id, label, options, value, onChange) {
  const wrap = el(`<label class="pg-field" for="${id}"><span>${label}</span></label>`);
  const sel = document.createElement("select");
  sel.id = id;
  options.forEach(([val, text]) => {
    const o = document.createElement("option");
    o.value = val; o.textContent = text;
    if (val === value) o.selected = true;
    sel.appendChild(o);
  });
  sel.addEventListener("change", () => onChange(sel.value));
  wrap.appendChild(sel);
  return wrap;
}

// How many dialogs cover the page, and who is told when one opens or closes.
let covers = 0;
const coverListeners = listeners.listenerList();
function cover(change) {
  covers += change;
  coverListeners.emit();
}
const isCovered = () => covers > 0;
const onCoverChange = coverListeners.add;

// Asks in a browser dialog; `fallback` answers where there is none.
function ask(message, fallback) {
  if (typeof confirm !== "function") return !!fallback;
  cover(1);
  try { return !!confirm(message); } finally { cover(-1); }
}

// The one offer on the page to turn sound on, if any; removes it.
let dropSoundOffer = () => {};

// Says in `host` that sound is off, with a button that turns it on and then
// runs `onOn`. It goes when sound comes on by any other route.
function offerSound(host, { needed = false, onOn = () => {} } = {}) {
  dropSoundOffer();
  const why = needed ? "Sound is off, and you need it for this question." : "Sound is off.";
  const notice = el(`<div class="sound-off-note text-small" role="status"><span class="muted">🔇 ${why} </span></div>`);
  const stopWatching = audio.onEnabledChange(() => dropSoundOffer());
  dropSoundOffer = () => {
    stopWatching();
    notice.remove();
    dropSoundOffer = () => {};
  };
  notice.appendChild(button("Turn sound on", () => {
    audio.setEnabled(true);
    audio.unlock();
    onOn();
  }, { className: "ghost" }));
  host.appendChild(notice);
}

function musicMissing(what = "The tunes") {
  return el(`<div class="card"><p>${what} could not be loaded. Check your connection, then reload the page.</p></div>`);
}

// Plays something with fn(), or with sound off offers in `host` to turn it on first.
function playOrOffer(host, fn, opts = {}) {
  if (audio.isEnabled()) fn();
  else offerSound(host, { ...opts, onOn: fn });
}

// A button that plays something with fn(), by way of playOrOffer().
function playButton(label, fn) {
  const b = document.createElement("button");
  b.className = "audio-btn";
  b.type = "button";
  b.innerHTML = "▶ " + label;
  b.addEventListener("click", () => playOrOffer(b.parentElement, fn));
  return b;
}

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

const openModals = new Set();

// Everything behind a modal, minus the live region so announcements still land.
function makeBackgroundInert(overlay) {
  const inerted = [...document.body.children]
    .filter((node) => node !== overlay && !node.hasAttribute("inert") && !node.hasAttribute("aria-live"));
  for (const node of inerted) node.setAttribute("inert", "");
  return () => { for (const node of inerted) node.removeAttribute("inert"); };
}

// Open an explainer in a floating panel without leaving the current view, whose
// sound it stops.
// Returns { body, close } where `body` is the container to render into and
// `close()` tears down the overlay, stops any sound and returns focus to the
// opener.
function openExplainerModal(trigger, { label = "Explainer", onClose = () => {} } = {}) {
  const opener = trigger || document.activeElement;
  audio.cancel();
  const overlay = document.createElement("div");
  overlay.className = "explainer-modal-overlay";
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-modal", "true");
  overlay.setAttribute("aria-label", label);

  const panel = document.createElement("div");
  panel.className = "explainer-modal-panel";

  const closeBtn = document.createElement("button");
  closeBtn.type = "button";
  closeBtn.className = "explainer-modal-close btn ghost";
  closeBtn.setAttribute("aria-label", `Close ${label.toLowerCase()}`);
  closeBtn.textContent = "✕";

  const body = document.createElement("div");
  body.className = "explainer-modal-body";

  panel.appendChild(closeBtn);
  panel.appendChild(body);
  overlay.appendChild(panel);
  document.body.appendChild(overlay);
  const restoreBackground = makeBackgroundInert(overlay);
  // The overlay sits outside <main>, whose observer draws staves and signs.
  const drawing = notation.autoHydrate(body);

  function close() {
    if (!openModals.delete(close)) return;
    cover(-1);
    drawing?.disconnect();
    onClose();
    audio.cancel();
    document.removeEventListener("keydown", onKeydown);
    overlay.remove();
    restoreBackground();
    if (opener) { try { opener.focus(); } catch { /* ignore */ } }
  }

  // Tab is trapped within the panel (wrap-around); Escape lives on `document`
  // for the modal's whole lifetime so it fires no matter where focus has drifted.
  function onKeydown(e) {
    if (e.key === "Escape") { e.stopPropagation(); close(); return; }
    if (e.key !== "Tab") return;
    const items = /** @type {NodeListOf<HTMLElement>} */ (panel.querySelectorAll(FOCUSABLE_SELECTOR));
    if (!items.length) return;
    const first = items[0], last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault(); last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault(); first.focus();
    }
  }

  closeBtn.addEventListener("click", close);
  overlay.addEventListener("click", (e) => { if (e.target === overlay) close(); });
  document.addEventListener("keydown", onKeydown);
  openModals.add(close);
  cover(1);

  closeBtn.focus();

  return { body, close };
}

function closeModals() {
  for (const close of [...openModals].reverse()) close();
}

/** @typedef {HTMLDivElement & { update: (frame: { midi: number|null, cents: number }) => void }} PitchMeter */

/**
 * A meter of how well a sung note is in tune: a needle that shows how far it is
 * from the nearest note, and a zone the needle should stay in. Call
 * meter.update() with each detector frame.
 */
function pitchMeter() {
  const wrap = /** @type {PitchMeter} */ (document.createElement("div"));
  wrap.className = "pitch-meter";
  wrap.innerHTML =
    `<div class="pitch-meter-labels"><span>♭ flat</span><span class="pitch-meter-title">Tuning</span><span>sharp ♯</span></div>`
    + `<div class="pitch-bar" role="meter" aria-label="Tuning, in cents from the nearest note" aria-valuemin="-50" aria-valuemax="50" aria-valuenow="0">`
    + `  <div class="pitch-zone"></div>`
    + `  <div class="pitch-needle" aria-hidden="true"></div>`
    + `</div>`
    + `<div class="pitch-reading">–</div>`;

  const bar = /** @type {HTMLElement} */ (wrap.querySelector(".pitch-bar"));
  const needle = /** @type {HTMLElement} */ (wrap.querySelector(".pitch-needle"));
  const reading = /** @type {HTMLElement} */ (wrap.querySelector(".pitch-reading"));

  wrap.update = function ({ midi, cents }) {
    if (midi == null) {
      needle.className = "pitch-needle";
      needle.style.left = "50%";
      reading.textContent = "–";
      bar.setAttribute("aria-valuenow", "0");
      return;
    }
    const clamped = Math.max(-50, Math.min(50, cents));
    const pct = 50 + (clamped / 50) * 46;
    needle.style.left = pct + "%";
    const onPitch = Math.abs(cents) < 25;
    needle.className = "pitch-needle" + (onPitch ? " on-pitch" : " off-pitch");
    const midiName = music.midiToName(midi);
    reading.textContent = midiName + (cents >= 0 ? "+" : "") + cents + "¢";
    bar.setAttribute("aria-valuenow", String(clamped));
  };

  return wrap;
}

// One row of a score breakdown: ✓ all right, ✗ none right, • some.
function scoreRow(title, got, total) {
  const all = got === total;
  const mark = all ? "✓" : got === 0 ? "✗" : "•";
  const cls = all ? "ok" : got === 0 ? "bad" : "part";
  return el(`<div class="breakdown-row ${cls}"><span class="breakdown-mark" aria-hidden="true">${mark}</span>`
    + `<span class="breakdown-title">${title}</span><span class="breakdown-score">${got}/${total}</span></div>`);
}

// Where the learner is in a run of questions or steps; `at` counts from 0.
// `part` ([index, count]), if given, places the learner within a set of parts.
function progressRow(noun, at, total, part) {
  const dots = Array.from({ length: total }, (_, i) => `<span class="${i < at ? "done" : i === at ? "now" : ""}"></span>`).join("");
  const place = `${noun} ${at + 1} of ${total}${part ? `, part ${part[0] + 1} of ${part[1]}` : ""}`;
  return el(`<div class="progress-row" role="img" aria-label="${place}">`
    + `<div class="progress-dots" aria-hidden="true">${dots}</div><span class="progress-count">${part ? place : `${at + 1} / ${total}`}</span></div>`);
}

// A button per grade; `selected`, if given, stands out.
function gradePicker(grades, { label, selected, onPick }) {
  const group = el(`<div class="grade-picker" role="group" aria-label="${label}"></div>`);
  grades.forEach(({ grade }) => {
    const b = button(String(grade), () => onPick(grade), { ariaLabel: gradeLabel(grade) });
    b.className = "grade-pick" + (grade === selected ? " on" : "");
    if (grade === selected) b.setAttribute("aria-current", "true");
    group.appendChild(b);
  });
  return group;
}

function resumeNote(heading, line) {
  return el(`<div class="why-box resume-box" role="note">
      <p style="margin:0 0 10px"><strong>${heading}</strong></p>
      <p style="margin:0">${line}</p>
    </div>`);
}

// A note with what can be done about it: `actions` are
// [label, onClick, className?] triples, laid out in one row.
function actionNote(heading, line, actions) {
  const panel = resumeNote(heading, line);
  const row = el(`<div class="button-row" style="margin-top:10px"></div>`);
  actions.forEach(([label, onClick, className]) => row.appendChild(button(label, onClick, { className: className || "" })));
  panel.appendChild(row);
  return panel;
}

// A note offering to pick up an interrupted session.
function resumeBox(heading, line, actions) {
  return actionNote(`▶ ${heading}`, line, actions);
}

// Why the saved `what` cannot be carried on, given `fit` (core/quiz-resume.js)
// and `answers`, what has become of the answers already given.
function cannotResumeBox(what, fit, answers = "Your answers were to the old questions, so they have not been marked.") {
  const heading = `${what} can't be carried on`;
  const why = fit === quizResume.FIT.UNLOADED
    ? "Some of its music could not be loaded. Check your connection, then reload the page to try again. Your place is saved."
    : `The questions have changed since you stopped, most likely because the app was updated. ${answers}`;
  announce(`${heading}. ${why}`);
  return resumeNote(heading, why);
}

// A longer answer is drawn on several staves, to stay readable on a phone.
const MAX_ATTEMPT_COLUMNS = 14;

// The learner's own staff for a written answer, labelled with what they said.
function attemptStaff(spec, yourAnswer) {
  const label = "Your answer: " + yourAnswer;
  const systems = spec.systems || notation.wrap(spec, MAX_ATTEMPT_COLUMNS).map((line) => line.spec);
  if (systems.length === 1) return notation.staff(Object.assign({}, systems[0], { label }));
  const lines = el(`<div role="img" aria-label="${escapeHtml(label)}"></div>`);
  systems.forEach((system) => lines.appendChild(notation.staff(system)));
  return lines;
}

function gradeLabel(grade) {
  return grade === 0 ? "Initial Grade" : `Grade ${grade}`;
}

/** The grade by itself, for a control that is already about grades. */
function gradeShort(grade) {
  return grade === 0 ? "Initial" : String(grade);
}

/** What a session at `grade` covers: that grade and those below, or Initial Grade by itself. */
function gradeSpan(grade) {
  return grade > 1 ? `Grades 1 to ${grade}` : gradeLabel(grade);
}

/** The grade to show beside a skill's title, or "" when the title says it. */
function gradeBeside({ title, grade }) {
  const label = gradeLabel(grade);
  return title.includes(label) ? "" : label;
}

/**
 * Folded text that explains what is beside it. What the learner has to act on
 * stays out of it, where it can be seen.
 * @param {string} question what it answers, in plain text
 * @param {string[]} answers a plain-text paragraph each
 */
function help(question, answers) {
  const box = /** @type {HTMLElement} */ (el(`<details class="help-fold"><summary>${icons.stateIconHtml("help")}<span></span></summary></details>`));
  box.querySelector("summary span").textContent = question;
  answers.forEach((answer) => { box.appendChild(el("<p></p>")).textContent = answer; });
  return box;
}

const api = { el, help, escapeHtml, gradeLabel, gradeShort, gradeSpan, gradeBeside, attemptStaff, clear, announce, ensureLiveRegion, focus, scrollToTop, trackHeight, scrollToStart, scrollToShow, cardButton, button, choiceRow, setUsable, selectField, setBusy, setDone, setReady, ask, isCovered, onCoverChange, offerSound, playOrOffer, playButton, musicMissing, openExplainerModal, closeModals, pitchMeter, scoreRow, progressRow, gradePicker, actionNote, resumeBox, cannotResumeBox };

export default api;
