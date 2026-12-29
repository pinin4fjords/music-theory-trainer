// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* ui/drawing.js - the parts that the app's small drawings are made from, as SVG strings.
 *
 * Music signs come from the Bravura font, which notation.js loads for anything
 * marked .music-glyph. Under .drawing, styles.css colours the classes: cp-line for the setting,
 * cp-key for the idea, cp-ink for other marks.
 *
 * Default export: the module's API object.
 */
import music from "../music.js";
import notation from "../notation.js";

const round = (n) => Math.round(n * 100) / 100;
const times = (n, draw) => Array.from({ length: n }, (_, i) => draw(i)).join("");

const line = (x1, y1, x2, y2, cls = "cp-line") => `<line class="${cls}" x1="${round(x1)}" y1="${round(y1)}" x2="${round(x2)}" y2="${round(y2)}"/>`;
const path = (d, cls = "cp-line") => `<path class="${cls}" d="${d}"/>`;
const dot = (x, y, r = 4, cls = "cp-ink") => `<circle class="${cls}" cx="${round(x)}" cy="${round(y)}" r="${r}"/>`;
const joined = (points, cls) => path(`M${points.map(([x, y]) => `${round(x)} ${round(y)}`).join("L")}`, cls);
/** The lines of a stave, upwards from `bottom`. */
const staveLines = (x1, x2, bottom, space, count = 5, cls = "cp-stave") => times(count, (i) => line(x1, bottom - i * space, x2, bottom - i * space, cls));
/** Semitones above the tonic of each note of a scale, up to the octave. */
const semitones = (type) => [...music.scaleOffsets(type), 12];
/** An arch from one x to another, rising `height` above `y`. */
const hop = (from, to, y, height) => path(`M${round(from)} ${y}Q${round((from + to) / 2)} ${y - 2 * height} ${round(to)} ${y}`, "cp-key");

// SMuFL code points for parts that notation.js has no sign for.
const PARTS = { semibreveHead: "\uE0A2", crotchetHead: "\uE0A4", crotchetDown: "\uE1D6", semibreveRest: "\uE4E3", minimRest: "\uE4E4" };
const signText = (text, x, y, cls, scale) =>
  `<text class="music-glyph-sign ${cls}" transform="translate(${round(x)} ${round(y)}) scale(${scale})">${text}</text>`;
/** A sign whose stave spaces are 8 units at a scale of 1. A clef's baseline is the line it names. */
const sign = (name, x, y, cls = "cp-ink", scale = 1) => signText(PARTS[name] || notation.glyphCode(name), x, y, cls, scale);
/** One digit of a time signature, centred on `y`. */
const timeDigit = (digit, x, y, cls, scale) => signText(String.fromCodePoint(0xE080 + digit), x, y, cls, scale);

/** The whole drawing. Only one with lettering from the music fonts asks for them to be loaded. */
function svg(className, width, height, inner) {
  const fonts = /music-glyph-sign|cp-roman/.test(inner) ? " music-glyph" : "";
  return `<svg class="drawing ${className}${fonts}" viewBox="0 0 ${width} ${height}" aria-hidden="true">${inner}</svg>`;
}

const api = { round, times, line, path, dot, joined, staveLines, semitones, hop, sign, timeDigit, svg };

export default api;
