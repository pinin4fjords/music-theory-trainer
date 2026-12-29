// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* editor-parts.js - what the editors of written answers are built from.
 *
 * Default export: the module's API object.
 *   svgEl(name, attributes, text?), make(tag, className, parent) -> a new element
 *   button(parent, content, label, onPress) -> a button in `parent`, its `content` as HTML
 *   choiceOfWay(parent, label, ways, onChoose) -> a row of buttons, one for each of `ways`, [id, title, label], and
 *        gives a function to call with the id of the one in use
 *   noteButtons(parent, nudge, bend) -> buttons to move a note a step, nudge(1 or -1), and change its sign, bend(1, 0 or -1)
 *   isNote(n) -> whether a saved note can be read
 *   withAccidental(n, accidental) -> the note with that sign, up to a double sharp or flat
 *   bent(n, by) -> it a semitone up or down, or natural where `by` is 0
 *   stepSize(stave) -> the distance from a line to the next space
 *   betweenStaves([upper, lower]) -> the y halfway between a treble and a bass stave
 *   prefersTouch() -> whether the device's main pointer is a finger, isTouch(event) -> whether this one is
 *   pressReach(touch) -> how far from a note's line or space, in steps, a press is on that note
 *   barsThatFit(stage, widthOf) -> how many bars go on a line of `stage`: the most that
 *        widthOf(bars), the width their notes need, leaves room for
 *   onRoomChange(stage, act) -> calls `act` when the stage changes size, until the function it returns is called
 *   pointAt(event, layout) -> where a press fell on a stave from notation.js's render, as { x, y } in
 *        the units of its layout, or null if the stave has no size
 */
import M from "./music.js";
import N from "./notation.js";

const SVG_NS = "http://www.w3.org/2000/svg";

function svgEl(name, attributes, text) {
  const node = document.createElementNS(SVG_NS, name);
  Object.entries(attributes).forEach(([k, v]) => node.setAttribute(k, String(v)));
  if (text) node.textContent = text;
  return node;
}

function make(tag, className, parent) {
  const node = document.createElement(tag);
  node.className = className;
  parent.appendChild(node);
  return node;
}

function button(parent, content, label, onPress) {
  const b = make("button", "staff-editor-btn", parent);
  b.setAttribute("type", "button");
  b.innerHTML = content;
  b.setAttribute("aria-label", label);
  b.addEventListener("click", onPress);
  return b;
}

function choiceOfWay(parent, label, ways, onChoose) {
  const box = make("div", "score-editor-parts part-styles", parent);
  box.setAttribute("role", "group");
  box.setAttribute("aria-label", label);
  const buttons = ways.map(([id, title, aria]) => [id, button(box, title, aria, () => onChoose(id))]);
  return (inUse) => buttons.forEach(([id, b]) => b.setAttribute("aria-pressed", String(id === inUse)));
}

function noteButtons(parent, nudge, bend) {
  button(parent, "▲", "Move up a line or space", () => nudge(1));
  button(parent, "▼", "Move down a line or space", () => nudge(-1));
  button(parent, N.glyph("sharp", { fallback: "♯" }), "Sharpen", () => bend(1));
  button(parent, N.glyph("natural", { fallback: "♮" }), "Natural", () => bend(0));
  button(parent, N.glyph("flat", { fallback: "♭" }), "Flatten", () => bend(-1));
}

const MOST_SIGNS = 2;
const TOP_OCTAVE = 9;
const isNote = (n) => !!n && M.LETTERS.includes(n.letter) && Number.isInteger(n.accidental) && Math.abs(n.accidental) <= MOST_SIGNS && Number.isInteger(n.octave) && n.octave >= 0 && n.octave <= TOP_OCTAVE;
const withAccidental = (n, accidental) => M.spelled(n.letter, Math.max(-MOST_SIGNS, Math.min(MOST_SIGNS, accidental)), n.octave);
const bent = (n, by) => withAccidental(n, by ? n.accidental + by : 0);
const stepSize = (stave) => stave.yForDiatonic(0) - stave.yForDiatonic(1);

const BOTTOM_LINE = 8;
const betweenStaves = ([upper, lower]) => (upper.yForDiatonic(N.topLine("treble") - BOTTOM_LINE) + lower.topY) / 2;

// Matches the coarse-pointer rules in styles.css.
function prefersTouch() {
  const mq = globalThis.matchMedia;
  return typeof mq === "function" && mq("(pointer: coarse)").matches;
}
const isTouch = (event) => event.pointerType === "touch" || event.pointerType === "pen";
// Most of the notehead, short of the next line or space so that one can be pressed. A finger is wider.
const pressReach = (touch) => (touch ? 1.5 : 0.75);

const BARS = [4, 2];
function barsThatFit(stage, widthOf) {
  const width = stage.clientWidth;
  // A stage with no width is not on the page yet.
  return (width ? BARS.find((bars) => widthOf(bars) <= width) : BARS[0]) || BARS[BARS.length - 1];
}
function onRoomChange(stage, act) {
  if (typeof ResizeObserver !== "function") return () => {};
  const observer = new ResizeObserver(act);
  observer.observe(stage);
  return () => observer.disconnect();
}

function pointAt(event, { svg, width, height, rise }) {
  const box = svg.getBoundingClientRect();
  if (!box.width || !box.height) return null;
  return { x: (event.clientX - box.left) * (width / box.width), y: (event.clientY - box.top) * (height / box.height) - rise };
}

const api = { svgEl, make, button, choiceOfWay, noteButtons, isNote, withAccidental, bent, stepSize, betweenStaves, prefersTouch, isTouch, pressReach, barsThatFit, onRoomChange, pointAt };

export default api;
