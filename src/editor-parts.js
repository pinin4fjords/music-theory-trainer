/* editor-parts.js - what the editors of written answers are built from.
 *
 * Default export: the module's API object.
 *   svgEl(name, attributes, text?), make(tag, className, parent) -> a new element
 *   button(parent, content, label, onPress) -> a button in `parent`, its `content` as HTML
 *   betweenStaves([upper, lower]) -> the y halfway between a treble and a bass stave
 *   prefersTouch() -> whether the device's main pointer is a finger, isTouch(event) -> whether this one is
 *   pressReach(touch) -> how far from a note's line or space, in steps, a press is on that note
 *   pointAt(event, layout) -> where a press fell on a stave from notation.js's render, as { x, y } in
 *        the units of its layout, or null if the stave has no size
 */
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

function pointAt(event, { svg, width, height, rise }) {
  const box = svg.getBoundingClientRect();
  if (!box.width || !box.height) return null;
  return { x: (event.clientX - box.left) * (width / box.width), y: (event.clientY - box.top) * (height / box.height) - rise };
}

const api = { svgEl, make, button, betweenStaves, prefersTouch, isTouch, pressReach, pointAt };

export default api;
