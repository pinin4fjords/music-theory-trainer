// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* syllabus/specification.js - the points of the written-theory specification.
 *
 * Point names are neutral paraphrases, never a publisher's syllabus wording.
 * An objective cites a point as "1.2/bar-lines".
 */
// Written-theory specification, 2020 edition.
// Keys are "stage.item"; stages 1-5 number their items, stages 6-8 do not,
// so there item 1 is the harmonic vocabulary and items 2-5 are the question
// types in the order the document lists them. Items 2.5 and 3.5 are not
// numbered in the document: stages 2 and 3 add to Grade 1 "as in Grade 1",
// which carries the melody questions forward, and the marking criteria assess
// music in context at every stage, so these stand for that carried-forward point.
/** @type {Record<import("../core/curriculum-manifest.js").SpecificationItem, string[]>} */
const SPECIFICATION = {
  "1.1": ["note-values", "rests", "ties", "single-dots", "whole-bar-rest"],
  "1.2": ["simple-time-signatures", "bar-lines", "grouping"],
  "1.3": ["stave-and-clefs", "note-names", "accidentals"],
  "1.4": ["major-scale-construction", "key-signatures", "tonic-triads", "degree-numbers", "intervals-above-tonic"],
  "1.5": ["terms-and-signs", "melody-questions"],
  "2.1": ["simple-time-signatures", "grouping", "triplets", "triplets-with-rests"],
  "2.2": ["two-ledger-lines", "same-pitch-treble-bass"],
  "2.3": ["relative-keys", "harmonic-minor-construction", "key-signatures", "tonic-triads", "degree-numbers", "intervals-above-tonic"],
  "2.4": ["terms-and-signs"],
  "2.5": ["music-in-context"],
  "3.1": ["compound-time-signatures", "grouping", "demisemiquavers", "triplet-demisemiquavers", "upbeat-opening"],
  "3.2": ["ledger-lines-beyond-two", "octave-transposition-treble-bass"],
  "3.3": ["key-signatures", "relative-keys", "minor-scale-forms", "tonic-triads", "degree-numbers", "interval-number-and-type"],
  "3.4": ["terms-and-signs"],
  "3.5": ["music-in-context"],
  "4.1": ["all-simple-and-compound-metres", "grouping", "breve", "breve-rest", "double-dots", "double-dotted-rests", "duplets"],
  "4.2": ["alto-clef", "same-pitch-different-clefs", "octave-transposition-alto", "double-accidentals", "cancelling-double-accidentals", "enharmonic-equivalents"],
  "4.3": ["key-signatures", "relative-keys", "technical-names", "chromatic-scale", "intervals-within-octave"],
  "4.4": ["primary-triads", "primary-chords"],
  "4.5": ["terms-and-signs", "ornaments", "instrument-families-and-ranges", "instrument-clefs", "percussion-pitch"],
  "5.1": ["irregular-time-signatures", "grouping", "irregular-divisions"],
  "5.2": ["tenor-clef", "four-clefs", "octave-transposition-any-clef", "instrument-transposition"],
  "5.3": ["key-signatures", "relative-keys", "simple-and-compound-intervals"],
  "5.4": ["chord-inversions", "cadence-chord-choice", "cadences"],
  "5.5": ["terms-and-signs", "ornament-signs", "voices-and-instruments", "instrument-clefs-and-sound", "general-observation"],
  "6.1": ["triads-any-degree", "dominant-seventh-inversions", "supertonic-seventh", "figuring", "modulation", "cadences", "ornamentation", "melodic-decoration"],
  "6.2": ["four-part-chords-over-bass"],
  "6.3": ["melody-harmonisation"],
  "6.4": ["melody-composition"],
  "6.5": ["musical-features", "directions-and-instrument-names", "intervals-and-transposition", "structure-and-style", "terms"],
  "7.1": ["secondary-sevenths", "neapolitan-and-diminished-seventh", "period-figuring", "unrelated-modulation"],
  "7.2": ["figuring-a-bass"],
  "7.3": ["suspensions-and-decoration"],
  "7.4": ["solo-continuation"],
  "7.5": ["musical-features", "directions-and-instrument-names", "intervals-and-transposition", "structure-and-style", "terms"],
  "8.1": ["all-chords"],
  "8.2": ["trio-sonata-continuation"],
  "8.3": ["keyboard-outline"],
  "8.4": ["melody-continuation"],
  "8.5": ["musical-features", "directions-and-instrument-names", "intervals-and-transposition", "structure-and-style", "terms"],
};

export default SPECIFICATION;
