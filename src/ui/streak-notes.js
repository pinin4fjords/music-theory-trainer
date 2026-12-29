// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* ui/streak-notes.js - days practised in a row as note values, a quaver for each day.
 *
 * Default export: the module's API object.
 *   bars(days) -> { number, bars }: the last few bars of 4/4 and the number of the first,
 *                 each bar an array of lengths in quavers (8 a semibreve, 1 a quaver)
 *   html(days) -> them drawn as an inline SVG, for text that says the number (pure)
 */
const BAR = 8, SHOWN = 4;
const WIDTH = { 8: 32, 4: 32, 2: 24, 1: 18 };
const HEIGHT = 48, HEAD_Y = 38, STEM_TOP = 13, STEM_X = 5.6;

// The newest day or two stay quavers, and the days before them join into the longest notes that fit.
function thisBar(days) {
  const newest = days % 2 ? [1] : [1, 1];
  const older = days - newest.length;
  return [4, 2].filter((length) => older & length).concat(newest);
}

function bars(days) {
  const finished = Math.floor((days - 1) / BAR);
  const shown = Math.min(finished, SHOWN - 1);
  return { number: finished - shown + 1, bars: [...Array(shown).fill([BAR]), thisBar(days - finished * BAR)] };
}

const line = (x, from, to, name) => `<path class="${name}" d="M${x} ${from}V${to}"/>`;

function note(x, length, isBeamed) {
  if (length === BAR) return `<ellipse class="hollow" cx="${x}" cy="${HEAD_Y}" rx="6.6" ry="4.2"/>`;
  const [look, rx, ry] = length === 4 ? ["hollow", 5.4, 3.6] : ["", 6.2, 4.6];
  const flag = length === 1 && !isBeamed ? `<path d="M${x + STEM_X} ${STEM_TOP}c1 6 9 8 7.5 17c-1-5-4-7-7.5-8z"/>` : "";
  return `<ellipse class="${look}" cx="${x}" cy="${HEAD_Y}" rx="${rx}" ry="${ry}" transform="rotate(-22 ${x} ${HEAD_Y})"/>`
    + line(x + STEM_X, HEAD_Y - 2, STEM_TOP, "stem") + flag;
}

const beam = (from, to) => `<path d="M${from + STEM_X - 0.8} ${STEM_TOP}H${to + STEM_X + 0.8}v4.5H${from + STEM_X - 0.8}z"/>`;

function html(days) {
  const { number, bars: shown } = bars(days);
  let x = 8, marks = "";
  const barLine = () => { marks += line(x - 3, 22, HEAD_Y + 8, "bar-line"); x += 11; };
  if (number > 1) {
    marks += `<text x="0" y="11">${number}</text>`;
    x = 4;
    barLine();
  }
  shown.forEach((lengths, i) => {
    const isPair = lengths.at(-2) === 1;
    lengths.forEach((length) => { marks += note(x, length, isPair); x += WIDTH[length]; });
    if (isPair) marks += beam(x - 2 * WIDTH[1], x - WIDTH[1]);
    if (i < shown.length - 1 || days % BAR === 0) barLine();
  });
  return `<svg class="streak-notes" viewBox="0 0 ${x} ${HEIGHT}" style="aspect-ratio: ${x} / ${HEIGHT}" aria-hidden="true">${marks}</svg>`;
}

const api = { bars, html };

export default api;
