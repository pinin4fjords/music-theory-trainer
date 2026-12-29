// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
// Faults in melodies and counterpoint made of MIDI notes.

// What is wrong with the 6ths and 7ths of a minor line of MIDI notes: a 7th that
// climbs to the key note is raised, as is a 6th that climbs to that 7th, and no
// other note is.
export function leadingFaults(notes, tonicPc) {
  const degree = (n) => (((n - tonicPc) % 12) + 12) % 12;
  return notes.flatMap((n, i) => {
    const climb = notes[i + 1] - n;
    if (degree(n) === 10 && climb === 2) return [`note ${i}: the 7th climbs to the key note unraised`];
    if (degree(n) === 8 && climb === 3) return [`note ${i}: an augmented 2nd`];
    if (degree(n) === 11 && climb !== 1) return [`note ${i}: a raised 7th that does not lead home`];
    if (degree(n) === 9 && (climb !== 2 || degree(notes[i + 1]) !== 11)) return [`note ${i}: a raised 6th that does not lead to the 7th`];
    return [];
  });
}

// What is wrong between a line of MIDI notes and one meant to go below it.
export function counterpointFaults(upper, lower) {
  const apart = upper.map((n, i) => n - lower[i]);
  const parallel = (i) => [0, 7].includes(apart[i] % 12) && apart[i] % 12 === apart[i - 1] % 12
    && (upper[i] - upper[i - 1]) * (lower[i] - lower[i - 1]) > 0;
  return [
    apart.some((semis) => semis < 0) && "the lines cross",
    apart.some((semis) => ![0, 3, 4, 7, 8, 9].includes(semis % 12)) && "the lines clash",
    apart.some((_, i) => i > 0 && parallel(i)) && "parallel 5ths or octaves",
  ].filter(Boolean);
}
