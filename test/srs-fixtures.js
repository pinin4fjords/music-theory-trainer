// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
// Shared SRS card fixtures for tests that need a learner at a known level.

const { analytics, itemMemory, practiceItems, srs } = globalThis.MTT;

export function masteredCard() {
  let c = srs.defaultCard();
  for (let i = 0; i < 6; i++) c = srs.update(c, { correct: true, now: i * 30 * srs.DAY });
  return c; // box 5, 100% accuracy
}

/** A card missed on each of the five days up to `last`, which makes it stuck. */
export function stuckCard(last) {
  return [4, 3, 2, 1, 0].reduce((card, ago) => srs.update(card, { correct: false, now: last - ago * srs.DAY }), srs.defaultCard());
}

/** One card for each state a practised skill can be in at `now`. */
export function cardStates(now) {
  const secure = { ...masteredCard(), lastSeen: now, dueAt: now + 5 * srs.DAY };
  const weak = { ...secure, correct: 1, earned: 1, seen: 8, evidence: 8, streak: 0, box: 1, lapses: 5 };
  return { secure, due: { ...secure, dueAt: now - 1 }, weak, weakAndDue: { ...weak, box: 0, dueAt: now - 1 } };
}

/** Every item of skill `id`, right when last asked. */
export const allItems = (id) => itemMemory.note({}, practiceItems.listFor(id), [], 150 * srs.DAY);

// An SRS map that masters every objective in `topics` up to and including grade `upto`.
export function masterUpTo(topics, upto) {
  const map = {};
  analytics.uniqueObjectives(topics).forEach((objective) => {
    if (objective.grade <= upto) map[objective.id] = { ...masteredCard(), items: allItems(objective.id) };
  });
  return map;
}
