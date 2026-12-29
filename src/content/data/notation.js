// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* content/data/notation.js - the enharmonic pairs. */
import N from "../../notation.js";

const ENHARM = [
  { a: "F𝄪", b: "G", play: "G", why: `a double sharp ${N.glyphBeside("double sharp")} raises a note two semitones, so F𝄪 is two above F` },
  { a: "C𝄪", b: "D", play: "D", why: "C𝄪 is two semitones above C" },
  { a: "G𝄪", b: "A", play: "A", why: "G𝄪 is two semitones above G" },
  { a: "A𝄪", b: "B", play: "B", why: "A𝄪 is two semitones above A" },
  { a: "B𝄫", b: "A", play: "A", why: `a double flat ${N.glyphBeside("double flat")} lowers a note two semitones` },
  { a: "D𝄫", b: "C", play: "C", why: "D𝄫 is two semitones below D" },
  { a: "E♯", b: "F", play: "F", why: "E to F is already only a semitone, so E♯ is F" },
  { a: "B♯", b: "C", play: "C", _oct: [4, 5], why: "B to C is only a semitone, so B♯ is C" },
  { a: "C♭", b: "B", play: "B", _oct: [5, 4], why: "C down to B is a semitone, so C♭ is B" },
  { a: "F♭", b: "E", play: "E", why: "F down to E is a semitone, so F♭ is E" },
  { a: "G♯", b: "A♭", play: "Ab", why: "the black key between G and A, spelled either way" },
  { a: "A♯", b: "B♭", play: "Bb", why: "the same black key, spelled up from A or down from B" },
  { a: "C♯", b: "D♭", play: "Db", why: "the black key between C and D" },
  { a: "D♯", b: "E♭", play: "Eb", why: "the black key between D and E" },
  { a: "F♯", b: "G♭", play: "Gb", why: "the black key between F and G" },
];

const api = { ENHARM };

export default api;
