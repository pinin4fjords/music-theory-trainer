/* core/versions.js - which copy of the progress holds the other's changes.
 *
 * Clocks can't say, as two devices may each hold changes the other lacks. So a copy counts the
 * changes made in it by each running copy of the app: `versions` is { id: count }, with a new random
 * id each time the app opens. One copy includes another if none of its counts is lower. If each has
 * a higher one, they have diverged. An id used for one run only is never reused by a browser that
 * lost its last save, or whose storage was copied to another device.
 *
 * `epoch` is { n, id }. It goes up when the learner resets, restores or chooses a copy, and
 * the higher epoch replaces the other copy whatever it holds.
 *
 * `changes` is { name: count } for settings and notes, which can be changed back and forth. The
 * higher count is the later change.
 *
 * A copy saved without `versions` counts as one run whose count is when it was saved, so
 * the newest of several such copies includes the rest. Resets made then have no epoch, only `resetAt`, so
 * one replaces just the copies last saved before it.
 *
 * Default export: the module's API object.
 *   newId()              -> an id for one run of the app
 *   normalize(copy)      -> { versions, epoch, changes }, clean, for any stored copy
 *   compare(a, b)        -> "same", "ahead" (a includes b), "behind" or "diverged"
 *   related(a, b)        -> whether one was made from the other, or both from a third, with no reset,
 *                           restore or choice since on either side
 *   stamp(copy)          -> text that is equal for copies that compare as "same"
 *   tick(versions, id)   -> `versions` with one more change by `id`
 *   nextEpoch(copies)    -> an epoch above those of all `copies`
 *   nextChange(changes)  -> a count later than all of `changes`
 */
const UNVERSIONED = "saved";
// Leaving out the oldest runs is safe: a copy that has one is taken to have diverged, and is merged.
const MOST_RUNS = 1000;

// Far more than any count or time (ms) can come to, and small enough to go on counting exactly.
const LIMIT = 2 ** 50;
const isCount = (n) => Number.isInteger(n) && n > 0 && n < LIMIT;

const newId = () => "r" + Math.random().toString(36).slice(2, 12);

function counts(map) {
  if (!map || typeof map !== "object" || Array.isArray(map)) return {};
  return Object.fromEntries(Object.entries(map).filter(([, n]) => isCount(n)));
}

function versionsOf(copy) {
  const own = counts(copy && copy.versions);
  return Object.keys(own).length ? own : counts({ [UNVERSIONED]: Math.floor((copy && copy.savedAt) || 0) });
}

function epochOf(copy) {
  const { n, id } = (copy && copy.epoch) || {};
  return isCount(n) && typeof id === "string" ? { n, id } : { n: 0, id: "" };
}

const normalize = (copy) => ({ versions: versionsOf(copy), epoch: epochOf(copy), changes: counts(copy && copy.changes) });

const isResetAfter = (a, b) => a.resetAt >= (b.savedAt || 0) && a.resetAt !== b.resetAt;

function compare(a, b) {
  const [ea, eb] = [epochOf(a), epochOf(b)];
  if (ea.n !== eb.n) return ea.n > eb.n ? "ahead" : "behind";
  if (ea.id !== eb.id) return ea.id > eb.id ? "ahead" : "behind";
  if (!ea.n && isResetAfter(a, b) !== isResetAfter(b, a)) return isResetAfter(a, b) ? "ahead" : "behind";
  const [va, vb] = [versionsOf(a), versionsOf(b)];
  const ahead = Object.keys(va).some((id) => va[id] > (vb[id] || 0));
  const behind = Object.keys(vb).some((id) => vb[id] > (va[id] || 0));
  if (ahead && behind) return "diverged";
  return ahead ? "ahead" : behind ? "behind" : "same";
}

function related(a, b) {
  const [va, vb] = [versionsOf(a), versionsOf(b)];
  const [ea, eb] = [epochOf(a), epochOf(b)];
  return ea.n === eb.n && ea.id === eb.id && (ea.n > 0 || Object.keys(va).some((run) => run !== UNVERSIONED && vb[run]));
}

function stamp(copy) {
  const { n, id } = epochOf(copy);
  return JSON.stringify([n, id, Object.entries(versionsOf(copy)).sort(([a], [b]) => (a < b ? -1 : 1))]);
}

function tick(versions, id) {
  if (versions[id]) return { ...versions, [id]: versions[id] + 1 };
  return Object.fromEntries([...Object.entries(versions), [id, 1]].slice(-MOST_RUNS));
}

const nextEpoch = (copies) => ({ n: Math.max(...copies.map((copy) => epochOf(copy).n)) + 1, id: newId() });
const nextChange = (changes) => Math.max(0, ...Object.values(changes)) + 1;

const api = { newId, normalize, compare, related, stamp, tick, nextEpoch, nextChange };

export default api;
