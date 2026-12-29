// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
const { music, notation } = globalThis.MTT;

export const plain = (s) => notation.plainText(s).toLowerCase();

// Objectives where a same-sounding distractor is a spelling the learner must
// reject: the staff, the interval or the question fixes the letter name.
export const SPELLING_IS_THE_SKILL = new Set([
  "keys.identify.g5",
  "notation.transpose.interval",
  "harmony.triad-respelling",
]);

const NOTE_NAME = /^([A-G](?:♯|♭|𝄪|𝄫)?)(?: (major|minor))?$/u;

// The pitch class (and mode) a note or key name choice sounds as, or null.
export function soundOf(choice) {
  const m = NOTE_NAME.exec(choice);
  return m && (music.spelledToMidi(music.parseSpelled(m[1])) % 12) + (m[2] || "");
}

export const pcOf = (n) => ((music.spelledToMidi(n) % 12) + 12) % 12;

// The row of a table of exceptions, each [start of the objective id, start of the name, ...].
export const entryFor = (table, id, name) => table.find(([topic, start]) => id.startsWith(topic) && name.startsWith(start));
