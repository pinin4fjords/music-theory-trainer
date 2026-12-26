/* core/practice-days.js - the last fortnight of credited practice days.
 *
 * The state keeps the most recent local day keys (YYYY-MM-DD, newest first)
 * that earned streak credit, for the practice-day grid. DOM-free, and nothing
 * reads the clock.
 *
 * Default export: the module's API object.
 */
import srs from "./srs.js";

const WINDOW = 14;

/**
 * A clean list from stored `days` plus the days the streak implies. A streak
 * of n ending on `lastDay` means each of those n days was practised, which
 * fills the list for progress saved without one.
 */
function normalize(days, streak, lastDay) {
  const known = new Set((Array.isArray(days) ? days : []).filter(srs.isDayKey));
  if (lastDay) {
    const [y, m, d] = lastDay.split("-").map(Number);
    const last = new Date(y, m - 1, d).getTime();
    for (let i = 0; i < Math.min(streak, WINDOW); i++) known.add(srs.dayKey(srs.startOfDay(last, -i)));
  }
  return [...known].sort().reverse().slice(0, WINDOW);
}

/**
 * Up to a fortnight ending today, oldest first. It starts no earlier than the
 * first day on record, since whether earlier days were practised is unknown.
 * @returns {Array<{ at: number, practised: boolean }>}
 */
function recent(days, now) {
  const known = new Set(days);
  return Array.from({ length: WINDOW }, (_, i) => {
    const at = srs.startOfDay(now, i - WINDOW + 1);
    return { at, key: srs.dayKey(at) };
  }).filter(({ key }) => days.some((day) => day <= key))
    .map(({ at, key }) => ({ at, practised: known.has(key) }));
}

const DAY = 86400000;
const dayNumber = (key) => Date.parse(key) / DAY; // a date alone is read as UTC, where every day is as long

/**
 * The practice days of two copies of the progress together: { lastDay, streak, practiceDays }.
 * A day practised in either counts, so days shared out between two devices make one streak.
 */
function mergeRuns(a, b) {
  const lastDay = [a.lastDay, b.lastDay].filter(Boolean).sort().pop() || null;
  const days = [...new Set([...a.practiceDays, ...b.practiceDays])].sort().reverse();
  let streak = 0;
  if (lastDay) {
    const last = dayNumber(lastDay);
    const runs = [a, b].filter((s) => s.lastDay).map((s) => [dayNumber(s.lastDay) - s.streak + 1, dayNumber(s.lastDay)]);
    const single = new Set(days.map(dayNumber));
    // Days in a run are taken together, as a streak can be of any length.
    let first = last + 1;
    for (let before = first - 1; ; before = first - 1) {
      const run = runs.find(([from, to]) => from <= before && before <= to);
      if (run) first = run[0];
      else if (single.has(before)) first = before;
      else break;
    }
    streak = last - first + 1;
  }
  return { lastDay, streak, practiceDays: normalize(days, streak, lastDay) };
}

const api = { WINDOW, normalize, recent, mergeRuns };

export default api;
