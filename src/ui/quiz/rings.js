// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* ui/quiz/rings.js - rings the notes that answer a question on its printed music, and
 * those that could be mistaken for them (content/rings.js). The key to the rings is always
 * right above the staves that have them, where it shows however tall a score is.
 *
 * Default export: the module's API object.
 *   show(C, music, rings) -> rings them on the staves in `music`, with their key, in place of
 *        any there. Without `rings` it only clears them
 *   copy(C, music, rings) -> the staves in `music` again with the rings and their key, to go
 *        beside an explanation, or null if there are no rings
 *   showButton(C, music, rings, name) -> a button that opens such a copy beneath it, or null if
 *        there are no rings. `name` says which question it is for
 */
import editorParts from "../../editor-parts.js";
import notation from "../../notation.js";

const { svgEl } = editorParts;
const PAD = 4; // between a notehead and its ring
const ROUND = 9; // the corners of a box around many notes
const OPEN = 8; // how far a ring runs on past a note towards its other note, on another line

const shown = new WeakMap(); // music -> the rings it was last asked to show

const middleOf = ({ x, y, width }) => ({ x: x + width / 2, y });
const reachOf = (heads) => Math.max(...heads.map(({ width }) => width / 2)) + PAD;
const round = (n) => n.toFixed(1);

// One notehead has a circle, two a capsule from one to the other, and more a box.
function outline(heads) {
  const reach = reachOf(heads);
  const middles = heads.map(middleOf);
  const rect = (x, y, width, height, more) => svgEl("rect", { x: round(x), y: round(y), width: round(width), height: round(height), ...more });
  if (heads.length > 2) {
    const [xs, ys] = ["x", "y"].map((axis) => middles.map((m) => m[axis]));
    const [left, top] = [Math.min(...xs) - reach, Math.min(...ys) - reach];
    return rect(left, top, Math.max(...xs) + reach - left, Math.max(...ys) + reach - top, { rx: ROUND });
  }
  const [a, b = a] = middles;
  const angle = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
  return rect(a.x - reach, a.y - reach, Math.hypot(b.x - a.x, b.y - a.y) + 2 * reach, 2 * reach,
    { rx: round(reach), transform: `rotate(${round(angle)} ${round(a.x)} ${round(a.y)})` });
}

// Half of a ring around two notes, where the music goes on to a new line between them: `way` is
// 1 if the other note comes after, and -1 if before.
function halfOutline(head, way) {
  const reach = reachOf([head]);
  const { x, y } = middleOf(head);
  const end = round(x + way * (reach + OPEN));
  const [top, bottom] = [round(y - reach), round(y + reach)];
  return svgEl("path", { d: `M${end} ${top}H${round(x)}A${round(reach)} ${round(reach)} 0 0 ${way > 0 ? 0 : 1} ${round(x)} ${bottom}H${end}` });
}

function headsAt(staves, [staff, stave, voice, column, head]) {
  const boxes = staves[staff] && notation.boxesOf(staves[staff]);
  const heads = boxes ? boxes[stave][voice][column] : [];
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
    const isBroken = group.length === 2 && group[0][0] !== group[1][0];
    [...byStave].forEach(([id, heads], i) => {
      if (!heads.length) return;
      const svg = staves[id.split(",")[0]].querySelector("svg");
      const layer = svg.querySelector(".staff-rings") || svg.insertBefore(svgEl("g", { class: "staff-rings" }), svg.firstChild);
      const ring = layer.appendChild(isBroken ? halfOutline(heads[0], i ? -1 : 1) : outline(heads));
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

// What holds the staves in `music`: each one's own box, or the score they are all in.
const blocksOf = (music) => [...new Set([...music.querySelectorAll(".staff[data-staff]")].map((staff) => staff.closest(".full-score") || staff.closest(".staff-wrap") || staff))];

function keyTo(C, rings) {
  const list = C.el(`<ul class="ring-key" aria-label="Ringed on the music"></ul>`);
  rings.forEach(({ says, isNear }) => list.appendChild(C.el(`<li><span class="ring-sign${isNear ? " near" : ""}" aria-hidden="true"></span>${says}</li>`)));
  return list;
}

function show(C, music, rings) {
  shown.set(music, rings);
  music.querySelectorAll(".staff-rings, .ring-key").forEach((old) => old.remove());
  if (!rings) return;
  const key = keyTo(C, rings);
  blocksOf(music)[0].before(key);
  C.trackHeight(key, music, "--ring-key");
  const drawNow = () => notation.hydrate(music).then(() => { if (shown.get(music) === rings) draw(music, rings); });
  // A score is drawn to fit the page, so it has to be on it first.
  if (music.isConnected) drawNow();
  else Promise.resolve().then(drawNow);
}

function copy(C, music, rings) {
  if (!rings) return null;
  const again = C.el(`<div class="ringed-copy"></div>`);
  again.append(...blocksOf(music).map((block) => block.cloneNode(true)));
  again.querySelectorAll(".staff[data-staff]").forEach((staff) => {
    staff.replaceChildren();
    staff.removeAttribute("data-rendered");
  });
  show(C, again, rings);
  return again;
}

function showButton(C, music, rings, name) {
  if (!rings) return null;
  const box = C.el(`<div class="ring-show"></div>`);
  let opened = null;
  const button = C.button("Show on the music", () => {
    if (opened) opened.remove();
    opened = opened ? null : copy(C, music, rings);
    if (opened) box.append(opened);
    button.setAttribute("aria-expanded", String(!!opened));
  }, { className: "ghost", ariaLabel: `Show on the music: ${name}` });
  button.setAttribute("aria-expanded", "false");
  box.append(button);
  return box;
}

const api = { show, copy, showButton };

export default api;
