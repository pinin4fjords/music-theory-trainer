// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* content/data/directions.js - directions to the players of an orchestral or string
 * part, with the grade whose specification list first covers each.
 *
 * `term` is what the part prints, or the name of a sign drawn by `spec`. A
 * direction is never offered beside one it is `near`, whose sign or meaning could be taken
 * for it: each lists the other.
 * A meaning never uses the direction's own words, which would give the answer away.
 *
 * Default export: { DIRECTIONS }.
 */
import M from "../../music.js";
import helpers from "../helpers.js";

const { phrase, diatonicShift, stampGrades } = helpers;

const minims = (extra, rng) => ({ clef: "treble", timeSignature: "4/4", barlines: [1], notes: phrase(rng, 4, () => ({ duration: "h", ...extra })) });
const strokes = (tremolo) => (rng) => minims({ tremolo }, rng);

// Notes a violin can play as natural harmonics, which are written where they sound.
const VIOLIN_HARMONICS = [["G", 4], ["D", 5], ["G", 5], ["A", 5], ["B", 5]].map(([letter, octave]) => M.spelled(letter, 0, octave));

const DIRECTIONS = [
  { term: "a2", full: "a due", group: "sharing", meaning: "both players play this line together",
    near: ["unis.", "tutti"], note: "Short for <i>a due</i>, 'for two'. Two wind or brass players share a stave, and one line of notes is for both." },
  { term: "I.", full: "primo", group: "sharing", meaning: "only the first player plays",
    note: "Two players share a stave, and the number picks one out: <b>I.</b> or <b>1.</b> for the first, <b>II.</b> or <b>2.</b> for the second." },
  { term: "tutti", group: "sharing", meaning: "everyone plays, not just a soloist",
    near: ["a2", "unis."], note: "Italian for 'all'. It ends a passage for one player or a few." },
  { term: "div.", full: "divisi", group: "sharing", meaning: "the section splits up to share out the notes",
    near: ["double stop"], note: "Short for <i>divisi</i>, 'divided'. Where a string section sees two notes at once, some players take the upper and some the lower." },
  { term: "unis.", full: "unisono", group: "sharing", meaning: "the whole section plays the same notes again",
    near: ["a2", "tutti"], note: "Short for <i>unisono</i>, 'in unison'. It ends a passage marked <i>div.</i>" },
  { term: "muta in", group: "changing", meaning: "change to another instrument or tuning",
    note: "From <i>mutare</i>, 'to change', so it has nothing to do with a mute. A flute part might say <i>muta in piccolo</i>, and a timpani part <i>muta G in A</i>: retune the G drum to A." },
  { term: "con sord.", full: "con sordino", group: "changing", meaning: "play with the mute on",
    note: "Short for <i>con sordino</i>. String players clip the mute to the bridge, and brass players put it in the bell." },
  { term: "senza sord.", full: "senza sordino", group: "changing", meaning: "take the mute off",
    note: "Short for <i>senza sordino</i>, 'without mute'. It cancels <i>con sord.</i>" },

  { term: "tremolo", group: "sign", meaning: "repeat the note as fast as possible", spec: strokes(3),
    note: "Italian for 'trembling'. Three strokes through the stem are the usual sign, sometimes with <i>trem.</i> as well. String players move the bow quickly back and forth." },
  { term: "one stroke", group: "sign", meaning: "play the note's length as repeated quavers", spec: strokes(1),
    note: "Each stroke through a stem stands for a beam. One beam makes quavers, so a minim with one stroke is four quavers on the same note." },
  { term: "two strokes", group: "sign", meaning: "play the note's length as repeated semiquavers", spec: strokes(2),
    note: "Each stroke through a stem stands for a beam. Two beams make semiquavers, so a minim with two strokes is eight semiquavers on the same note." },
  { term: "glissando", group: "sign", meaning: "slide from one note to the next",
    spec: (rng) => {
      const s = minims({}, rng);
      s.notes[1] = { ...diatonicShift(s.notes[0], 7), duration: "h" };
      return { ...s, glissandi: [[0, 1]] };
    },
    note: "A line joins the two notes, often with <i>gliss.</i> beside it. The player slides through everything in between." },
  { term: "double stop", group: "sign", meaning: "one player sounds two notes at once",
    spec: (rng) => { const s = minims({}, rng); return { ...s, notes: s.notes.map((n) => [n, diatonicShift(n, 5)]) }; },
    near: ["div."], note: "Two notes on one stem in a string part. One player bows both strings, unless the part says <i>div.</i>" },
  { term: "open string", group: "sign", meaning: "play without a finger on the string",
    spec: (rng) => ({ clef: "treble", timeSignature: "4/4", barlines: [1],
      notes: rng.shuffle([["G", 3], ["D", 4], ["A", 4], ["E", 5]]).map(([letter, octave]) => ({ letter, accidental: 0, octave, duration: "h", fingering: 0 })) }),
    near: ["harmonic"], note: "A <b>0</b> above the note. A violin's four are G, D, A and E." },

  { term: "harmonic", group: "sign", meaning: "touch the string lightly for a high, flute-like sound",
    spec: (rng) => ({ ...minims({}, rng), notes: rng.shuffle(VIOLIN_HARMONICS).slice(0, 4).map((n) => ({ ...n, duration: "h", articulation: "harmonic" })) }),
    near: ["open string"], note: "A small circle above the note. The finger rests on the string without pressing it down." },
  { term: "sul tasto", group: "bowing", meaning: "bow over the fingerboard",
    note: "'On the fingerboard'. The sound is dull and gentle." },
  { term: "sur la touche", group: "bowing", meaning: "bow over the fingerboard",
    note: "The French for <i>sul tasto</i>. <i>La touche</i> is the fingerboard." },
  { term: "sul ponticello", group: "bowing", meaning: "bow very close to the bridge",
    note: "'On the bridge'. The sound is thin and glassy." },
  { term: "am Steg", group: "bowing", meaning: "bow very close to the bridge",
    note: "The German for <i>sul ponticello</i>. <i>Steg</i> is the bridge." },
  { term: "col legno", group: "bowing", meaning: "use the wood of the bow, not the hair",
    note: "'With the wood'. The strings are usually struck with the stick, and sometimes stroked with it." },
  { term: "naturale", group: "bowing", meaning: "go back to the usual way of playing",
    note: "Often shortened to <i>nat.</i> It cancels a special effect such as <i>sul tasto</i> or <i>col legno</i>." },
  { term: "Flatterzunge", printed: "flz.", group: "bowing", meaning: "roll the tongue as if saying 'rrr' while blowing",
    note: "German for 'flutter-tonguing', shortened to <i>flz.</i> Italian parts say <i>frull.</i>, for <i>frullato</i>. The notes often have tremolo strokes too." },

  { term: "bouché", group: "brass", meaning: "close the bell with the hand",
    note: "French for 'stopped'. The hand pushed into a horn's bell makes the sound thin and muffled." },
  { term: "chiuso", group: "brass", meaning: "close the bell with the hand",
    note: "Italian for 'closed': the same as French <i>bouché</i>." },
  { term: "gestopft", group: "brass", meaning: "close the bell with the hand",
    note: "German for 'stopped': the same as French <i>bouché</i>." },
  { term: "cuivré", group: "brass", meaning: "force the sound so that it is harsh and brassy",
    note: "French for 'brassy'. It is mostly met in horn parts." },
];

const DIRECTION_GRADES = {
  // Learned among the Grade 4 terms.
  4: ["con sord.", "senza sord."],
  6: ["a2", "I.", "tutti", "div.", "unis.", "muta in", "tremolo", "one stroke", "two strokes", "glissando", "double stop", "open string"],
  7: ["harmonic", "sul tasto", "sur la touche", "sul ponticello", "am Steg", "col legno", "naturale", "Flatterzunge"],
  8: ["bouché", "chiuso", "gestopft", "cuivré"],
};
stampGrades(DIRECTIONS, DIRECTION_GRADES, (d) => d.term);

const api = { DIRECTIONS };

export default api;
