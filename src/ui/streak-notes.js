/* ui/streak-notes.js - days practised in a row as note values, a quaver for each day.
 *
 * Default export: the module's API object.
 *   bars(days) -> { number, bars }: the last few bars of 4/4 and the number of the first,
 *                 each bar an array of lengths in quavers (8 a semibreve, 1 a quaver)
 *   html(days) -> them drawn as an inline SVG, for text that says the number (pure)
 */
const BAR = 8, SHOWN = 4;
const WIDTH = { 8: 32, 4: 32, 2: 24, 1: 18 };
const HEAD_Y = 38, STEM_TOP = 13, STEM_X = 5.6;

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

function note(x, length, isBeamed) {
  if (length === BAR) return `<ellipse class="hollow" cx="${x}" cy="${HEAD_Y}" rx="6.6" ry="4.2"/>`;
  const head = `<ellipse${length === 4 ? ' class="hollow"' : ""} cx="${x}" cy="${HEAD_Y}" rx="${length === 4 ? 5.4 : 6.2}" ry="${length === 4 ? 3.6 : 4.6}" transform="rotate(-22 ${x} ${HEAD_Y})"/>`;
  const flag = length === 1 && !isBeamed
    ? `<path d="M${x + STEM_X} ${STEM_TOP}c1 6 9 8 7.5 17c-1-5-4-7-7.5-8z"/>` : "";
  return `${head}<path class="line" d="M${x + STEM_X} ${HEAD_Y - 2}V${STEM_TOP}"/>${flag}`;
}

function html(days) {
  const { number, bars: shown } = bars(days);
  let x = 8, marks = number > 1 ? `<text x="0" y="11">${number}</text>` : "";
  const barLine = () => { marks += `<path class="bar-line" d="M${x - 3} 22V${HEAD_Y + 8}"/>`; x += 11; };
  if (number > 1) { x = 4; barLine(); }
  shown.forEach((lengths, i) => {
    const isPair = lengths.at(-2) === 1;
    lengths.forEach((length, j) => {
      marks += note(x, length, isPair);
      if (isPair && j === lengths.length - 1) {
        marks += `<path d="M${x - WIDTH[1] + STEM_X - 0.8} ${STEM_TOP}H${x + STEM_X + 0.8}v4.5H${x - WIDTH[1] + STEM_X - 0.8}z"/>`;
      }
      x += WIDTH[length];
    });
    if (i < shown.length - 1 || lengths.reduce((a, b) => a + b) === BAR) barLine();
  });
  return `<svg class="streak-notes" viewBox="0 0 ${x} 48" style="aspect-ratio: ${x} / 48" aria-hidden="true">${marks}</svg>`;
}

const api = { bars, html };

export default api;
