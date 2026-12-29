// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* ui/drawing.js - the parts that the app's small drawings are made from, as SVG strings.
 *
 * Music signs come from the Bravura font, which notation.js loads for anything
 * marked .music-glyph. styles.css colours the classes: cp-line for the setting,
 * cp-key for the idea, cp-ink for other marks.
 *
 * Default export: the module's API object.
 */
const round = (n) => Math.round(n * 100) / 100;
const times = (n, draw) => Array.from({ length: n }, (_, i) => draw(i)).join("");

const line = (x1, y1, x2, y2, cls = "cp-line") => `<line class="${cls}" x1="${round(x1)}" y1="${round(y1)}" x2="${round(x2)}" y2="${round(y2)}"/>`;
const path = (d, cls = "cp-line") => `<path class="${cls}" d="${d}"/>`;
const dot = (x, y, r = 4, cls = "cp-ink") => `<circle class="${cls}" cx="${round(x)}" cy="${round(y)}" r="${r}"/>`;
/** An arch from one x to another, rising `height` above `y`. */
const hop = (from, to, y, height) => path(`M${round(from)} ${y}Q${round((from + to) / 2)} ${y - 2 * height} ${round(to)} ${y}`, "cp-key");

// SMuFL code points. A clef's baseline is the line it names.
const SIGNS = {
  treble: "\uE050", bass: "\uE062", c: "\uE05C",
  sharp: "\uE262", flat: "\uE260", doubleSharp: "\uE263", doubleFlat: "\uE264",
  semibreveHead: "\uE0A2", crotchetHead: "\uE0A4",
  semibreve: "\uE1D2", minim: "\uE1D3", crotchet: "\uE1D5", crotchetDown: "\uE1D6", quaver: "\uE1D7", demisemiquaver: "\uE1DB",
  semibreveRest: "\uE4E3", turn: "\uE567", forte: "\uE522",
};
const signText = (text, x, y, cls, scale) =>
  `<text class="music-glyph-sign ${cls}" transform="translate(${round(x)} ${round(y)}) scale(${scale})">${text}</text>`;
/** A sign whose stave spaces are 8 units at a scale of 1. */
const sign = (name, x, y, cls = "cp-ink", scale = 1) => signText(SIGNS[name], x, y, cls, scale);
/** One number of a time signature, centred on `y`. */
const timeDigits = (number, x, y, cls = "cp-ink", scale = 1) =>
  signText([...String(number)].map((digit) => String.fromCodePoint(0xE080 + Number(digit))).join(""), x, y, cls, scale);

const api = { round, times, line, path, dot, hop, sign, timeDigits };

export default api;
