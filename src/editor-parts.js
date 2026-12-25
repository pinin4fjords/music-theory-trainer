/* editor-parts.js - what the editors with two staves (part-editor.js, chord-editor.js) are built from.
 *
 * Default export: the module's API object.
 *   svgEl(name, attributes, text?), make(tag, className, parent) -> a new element
 *   button(parent, content, label, onPress) -> a button in `parent`, its `content` as HTML
 *   betweenStaves([upper, lower]) -> the y halfway between a treble and a bass stave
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

const api = { svgEl, make, button, betweenStaves };

export default api;
