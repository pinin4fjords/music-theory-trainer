// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* ui/quiz/rings.js - rings the notes that answer a question on its printed music, and
 * those that could be mistaken for them (content/rings.js).
 *
 * Default export: the module's API object.
 *   show(music, rings) -> rings them on the staves in `music`, in place of any there, as
 *        soon as the staves are drawn. Without `rings` it only clears them
 *   key(C, rings) -> what each kind of ring is, or null if there are none
 *   showButton(C, music, rings, name) -> a button that shows them on music further up the page,
 *        with its key, or null if there are none. `name` says which question it is for
 */
import notation from "../../notation.js";

const SVG = "http://www.w3.org/2000/svg";
const PAD = 4; // between a notehead and its ring
const ROUND = 9; // the corners of a box around many notes

const shown = new WeakMap(); // music -> the rings it was last asked to show

const middleOf = ({ x, y, width }) => ({ x: x + width / 2, y });

// One notehead has a circle, two a capsule from one to the other, and more a box.
function outline(heads) {
  const ring = document.createElementNS(SVG, "rect");
  const set = (values) => Object.entries(values).forEach(([name, value]) => ring.setAttribute(name, typeof value === "number" ? value.toFixed(1) : value));
  const reach = Math.max(...heads.map(({ width }) => width / 2)) + PAD;
  if (heads.length > 2) {
    const [xs, ys] = ["x", "y"].map((axis) => heads.map((head) => middleOf(head)[axis]));
    const [left, top] = [Math.min(...xs) - reach, Math.min(...ys) - reach];
    set({ x: left, y: top, width: Math.max(...xs) + reach - left, height: Math.max(...ys) + reach - top, rx: ROUND });
    return ring;
  }
  const [a, b = a] = heads.map(middleOf);
  const angle = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
  set({ x: a.x - reach, y: a.y - reach, width: Math.hypot(b.x - a.x, b.y - a.y) + 2 * reach, height: 2 * reach, rx: reach,
    transform: `rotate(${angle.toFixed(2)} ${a.x.toFixed(1)} ${a.y.toFixed(1)})` });
  return ring;
}

function headsAt(staves, [staff, stave, voice, column, head]) {
  const layout = staves[staff] && notation.layoutOf(staves[staff]);
  const heads = layout ? layout.staves[stave].voices[voice].boxes[column] : [];
  return head === undefined ? heads : [heads[head]];
}

function draw(music, rings) {
  const staves = [...music.querySelectorAll(".staff[data-staff]")];
  rings.forEach(({ at, isNear }) => at.forEach((group) => {
    // Notes on different staves are ringed apart.
    const byStave = new Map();
    group.forEach((place) => {
      const id = place.slice(0, 2).join();
      byStave.set(id, [...(byStave.get(id) || []), ...headsAt(staves, place)]);
    });
    byStave.forEach((heads, id) => {
      if (!heads.length) return;
      const svg = staves[id.split(",")[0]].querySelector("svg");
      const layer = svg.querySelector(".staff-rings") || svg.insertBefore(document.createElementNS(SVG, "g"), svg.firstChild);
      layer.setAttribute("class", "staff-rings");
      const ring = layer.appendChild(outline(heads));
      ring.setAttribute("class", isNear ? "staff-ring near" : "staff-ring");
    });
  }));
  bringIntoView(music);
}

// A full score scrolls within its box, where the first ring may be out of sight.
function bringIntoView(music) {
  const score = music.querySelector(".full-score");
  const ring = score && score.querySelector(".staff-ring:not(.near)");
  if (!ring) return;
  const [box, at] = [score, ring].map((el) => el.getBoundingClientRect());
  if (at.top < box.top || at.bottom > box.bottom) score.scrollTop += (at.top + at.bottom) / 2 - (box.top + box.bottom) / 2;
  if (at.left < box.left || at.right > box.right) score.scrollLeft += (at.left + at.right) / 2 - (box.left + box.right) / 2;
}

function show(music, rings) {
  shown.set(music, rings);
  music.querySelectorAll(".staff-rings").forEach((layer) => layer.remove());
  if (!rings) return;
  const drawNow = () => notation.hydrate(music).then(() => { if (shown.get(music) === rings) draw(music, rings); });
  // A score is drawn to fit the page, so it has to be on it first.
  if (music.isConnected) drawNow();
  else Promise.resolve().then(drawNow);
}

function key(C, rings) {
  if (!rings) return null;
  const list = C.el(`<ul class="ring-key" aria-label="Ringed on the music"></ul>`);
  rings.forEach(({ says, isNear }) => list.appendChild(C.el(`<li><span class="ring-sign${isNear ? " near" : ""}" aria-hidden="true"></span>${says}</li>`)));
  return list;
}

function showButton(C, music, rings, name) {
  if (!rings) return null;
  const box = C.el(`<div class="ring-show"></div>`);
  const button = C.button("Show on the music", () => {
    show(music, rings);
    C.scrollToStart(music);
  }, { className: "ghost", ariaLabel: `Show on the music: ${name}` });
  box.append(button, key(C, rings));
  return box;
}

const api = { show, key, showButton };

export default api;
