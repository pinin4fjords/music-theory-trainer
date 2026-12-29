// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* staff-display.js - bends a drawn stave for places where it is there to be
 * looked at, not read closely: the lines sweep in a wave and run on past the
 * music, spreading apart. Every note keeps its place between the lines.
 *
 * Default export: the module's API object.
 *   bend(svg, { left, right, middle }, { wave, run }) -> how
 *        far the bent stave and its signs reach above and below `middle`. The music lies between `left` and `right`, and
 *        `middle` is the middle line's y. `wave` is how far the stave swings up
 *        and down, and `run` how far its lines go on at each end, in viewBox units.
 *   bendPath(d, at) -> the path data with every point put through at(x, y), and
 *        its straight lines cut short enough to follow a curve (pure)
 */
const PIECE = 6; // the longest straight line left in a bent path
const SPREAD = 0.9; // how much wider the stave is at its far ends
const HALF_STAVE = 20;
const MARGIN = 6;
const COORDS = { M: 2, L: 2, C: 6, Q: 4, Z: 0 };

const fixed = (n) => String(Math.round(n * 100) / 100);

function bendPath(d, at) {
  let from = [0, 0], start = [0, 0];
  const lineTo = (to) => {
    const pieces = Math.max(1, Math.ceil(Math.abs(to[0] - from[0]) / PIECE));
    const [x, y] = from;
    from = to;
    return Array.from({ length: pieces }, (_, i) => {
      const t = (i + 1) / pieces;
      return "L" + at(x + (to[0] - x) * t, y + (to[1] - y) * t).map(fixed).join(" ");
    }).join("");
  };
  return (d.match(/[a-z][^a-df-z]*/gi) || []).map((part) => {
    const command = part[0];
    if (!(command in COORDS)) throw new Error("Cannot bend the path command " + command);
    const values = (part.slice(1).match(/-?[\d.]+(?:e-?\d+)?/g) || []).map(Number);
    if (command === "Z") return lineTo(start) + "Z";
    const size = COORDS[command];
    let out = "";
    for (let i = 0; i < values.length; i += size) {
      const points = [];
      for (let k = i; k < i + size; k += 2) points.push([values[k], values[k + 1]]);
      // Further pairs after a move are lines.
      if (command === "L" || (command === "M" && i)) { out += lineTo(points[0]); continue; }
      from = points[points.length - 1];
      if (command === "M") start = from;
      out += command + points.map(([x, y]) => at(x, y).map(fixed).join(" ")).join(" ");
    }
    return out;
  }).join("");
}

function bend(svg, { left, right, middle }, { wave = 0, run = 0 }) {
  const from = left - run, length = right - left + 2 * run;
  const turn = (2 * Math.PI) / length;
  const lift = (x) => -wave * Math.sin((x - from) * turn);
  const slope = (x) => -wave * turn * Math.cos((x - from) * turn);
  const spread = (x) => 1 + SPREAD * (Math.max(0, left - x, x - right) / (run || 1)) ** 3;
  const at = (x, y) => [x, middle + (y - middle) * spread(x) + lift(x)];
  // Slants a sign to lie along the stave at `x`, where a turn would tip its stem.
  const lean = (el, x) => el.setAttribute("transform", `matrix(1 ${slope(x).toFixed(4)} 0 1 0 ${fixed(lift(x) - slope(x) * x)})`);
  const number = (el, name) => Number(el.getAttribute(name)) || 0;

  svg.querySelectorAll(".vf-stave path").forEach((line) => {
    const y = Number(/^M\s*[-\d.]+[\s,]+([-\d.]+)/.exec(line.getAttribute("d"))[1]);
    line.setAttribute("d", bendPath(`M${from} ${y}L${from + length} ${y}`, at));
    line.classList.add("stave-line");
  });
  svg.querySelectorAll("path:not(.stave-line)").forEach((path) => path.setAttribute("d", bendPath(path.getAttribute("d"), at)));
  svg.querySelectorAll("rect").forEach((rect) => lean(rect, number(rect, "x") + number(rect, "width") / 2));
  svg.querySelectorAll("text").forEach((sign) => lean(sign, number(sign, "x") + 6));
  return HALF_STAVE * (1 + SPREAD) + Math.abs(wave) + MARGIN;
}

const api = { bend, bendPath };

export default api;
