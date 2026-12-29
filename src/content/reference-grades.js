// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* content/reference-grades.js - the grade that first asks for each entry of the
 * Reference page (content/reference.js).
 *
 * Grades come from WRITTEN_SCOPE and the data tables where those hold them. The
 * rest are read from the specification: see "Grades on the Reference page" in
 * FACT-CHECK.md.
 *
 * Default export: the module's API object.
 *   keysOf(section)      the entries of a section, by the name each goes under
 *   of(sectionId, key)   [{ grade, part }], lowest grade first: one, or one for each
 *                        named part of an entry whose parts start at different grades.
 *                        Empty for background, which no grade asks for; undefined for an
 *                        entry nobody has graded
 */
import M from "../music.js";
import curriculum from "../core/curriculum-manifest.js";
import termsData from "./data/terms.js";
import signsData from "./data/signs.js";
import directionsData from "./data/directions.js";
import instrumentsData from "./data/instruments.js";
import foreignNames from "./data/foreign-names.js";
import scoreDevices from "./generators/score-devices.js";

const SCOPE = curriculum.WRITTEN_SCOPE;
const BACKGROUND = [];

// The lowest grade whose scope has an item of `fact` that `fits`.
function firstWith(fact, fits) {
  const grade = Object.keys(SCOPE).find((g) => SCOPE[g][fact].some(fits));
  return grade ? Number(grade) : BACKGROUND;
}
const inScope = (fact, nameOf) => (key) => firstWith(fact, (item) => item === nameOf(key));

const firstWord = (key) => key.split(" ")[0].toLowerCase();
// For a section whose entries all belong to one grade by their nature.
const always = (grade) => () => grade;
const listed = (table) => (key) => table[key];

// Entries of a data table that carry their grade as `lvl`, Infinity for one no grade asks.
function byLevel(items, nameOf) {
  const levels = new Map(items.map((item) => [nameOf(item), Number.isFinite(item.lvl) ? item.lvl : BACKGROUND]));
  return (key) => levels.get(key);
}
const term = byLevel(termsData.TERMS, (t) => t.term);

function keyGrades(key) {
  const tonic = Object.keys(M.MAJOR_SIGNATURES).find((k) => M.prettyAccidentals(`${k} major`) === key);
  if (!tonic) return undefined;
  const major = firstWith("majorKeys", (k) => k === tonic);
  const minor = firstWith("minorKeys", (k) => k === M.relativeMinorOf(tonic));
  return major === minor ? major : [{ grade: major, part: "major" }, { grade: minor, part: "minor" }];
}

// Asked by number alone, above the key note, before its type has to be named. A major
// scale (Grade 1) has the perfect and major intervals; a harmonic minor one (Grade 2)
// adds the minor 3rd and 6th.
const NUMBER_FROM = { "major 2nd": 1, "major 3rd": 1, "perfect 4th": 1, "perfect 5th": 1, "major 6th": 1, "major 7th": 1, "perfect octave": 1,
  "minor 3rd": 2, "minor 6th": 2 };
function intervalGrades(key) {
  const name = key.startsWith("Aug 4th") ? "augmented 4th" : key.toLowerCase();
  const type = firstWith("intervals", (item) => item === name);
  return NUMBER_FROM[name] ? [{ grade: NUMBER_FROM[name], part: "number" }, { grade: type, part: "type" }] : type;
}

// Other keys of instrument come up at Grades 6 to 8 with no scope to read them from.
function transposerGrade(key) {
  const instrument = instrumentsData.TRANSPOSERS.find((t) => t.name === key);
  return instrument && SCOPE[5].transposingKeys.includes(instrument.key) ? 5 : undefined;
}

const RULES = {
  keys: keyGrades,
  clefs: inScope("clefs", firstWord),
  order: always(1),
  intervals: intervalGrades,
  enharmonics: always(4),
  scales: listed({ Major: 1, "Natural minor": BACKGROUND, "Harmonic minor": 2, "Melodic minor (ascending)": 3,
    Dorian: BACKGROUND, Phrygian: BACKGROUND, Lydian: BACKGROUND, Mixolydian: BACKGROUND, Aeolian: BACKGROUND, Locrian: BACKGROUND }),
  degrees: always([{ grade: 1, part: "number" }, { grade: 4, part: "name" }]),
  ratios: always(BACKGROUND),
  frequencies: always(BACKGROUND),
  constants: always(BACKGROUND),
  // A minor-key supertonic (Grade 5) is diminished, and a minor-key mediant (Grade 6) augmented.
  chordtypes: listed({ "Major triad": 1, "Minor triad": 2, "Diminished triad": 5, "Augmented triad": 6,
    "Dominant 7th": 6, "Minor 7th": 6, "Half-diminished 7th": 6, "Major 7th": 7, "Diminished 7th": 7 }),
  cadences: (key) => (key === "cadential 6/4" ? 6 : inScope("cadences", firstWord)(key)),
  figured: listed({ "5/3 (or no figure)": 6, "6 (or 6/3)": 6, "6/4": 6, 7: 6, "6/5": 6, "4/3": 6, "4/2 (or 2)": 6 }),
  suspensions: always(7),
  diatonic7ths: (key) => (/^(ii|V)7 /.test(key) ? 6 : 7),
  devices: byLevel([...scoreDevices.TUNE_DEVICES, ...scoreDevices.PASSAGE_FEATURES], (d) => d.name),
  chromatic: listed({ "supertonic 7th": 6, "dominant 7th": 6, "diminished 7th": 7, "Neapolitan 6th": 7,
    "Italian 6th": 8, "French 6th": 8, "German 6th": 8 }),
  values: (key) => firstWith("noteValues", (value) => value === firstWord(key) || value.startsWith(`${firstWord(key)} `)),
  time: inScope("timeSignatures", (key) => key),
  tuplets: inScope("tuplets", firstWord),
  signs: byLevel(signsData.SIGNS, (s) => s.name),
  ornaments: (key) => (key === "inverted turn" ? 6 : 4),
  directions: byLevel(directionsData.DIRECTIONS, (d) => d.term),
  instruments: byLevel(instrumentsData.INSTRUMENTS, (i) => i.name),
  "instrument-names": byLevel(foreignNames.INSTRUMENT_NAMES, (i) => i.name),
  "note-names": always(7),
  voices: always(5),
  transposing: transposerGrade,
};
["tempo", "tempochange", "dynamics", "articulation", "technique", "expression", "navigation", "qualifiers", "french", "german"]
  .forEach((id) => { RULES[id] = term; });

const keysOf = (section) => (section.type === "table" ? section.rows.map((row) => row[0]) : section.items.map((item) => item.term));

function of(sectionId, key) {
  const found = RULES[sectionId] && RULES[sectionId](key);
  if (found === undefined) return undefined;
  return Array.isArray(found) ? found : [{ grade: found, part: "" }];
}

const api = { keysOf, of };

export default api;
