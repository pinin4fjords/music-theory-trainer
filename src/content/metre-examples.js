// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* content/metre-examples.js - music that shows what each time signature sounds like, for "Bars and beats".
 *
 * Each has an example written to make its beats plain: every bar changes the harmony and starts with
 * the only low bass note in it, and all share one set of chords, so that they differ in metre alone.
 * Some also have four bars of real music. Those are kept here, apart from the app's other real
 * music, because the page shows them before that has loaded. They are the notes of the score
 * passage or aural excerpt `from`, without its slurs, dynamics and ties into or out of the bars.
 *
 * Default export: the module's API object.
 *   METRES     -> [{ metre, beats, written, real }]: `beats` is how many quavers each beat has.
 *        Both examples are { metre, pace, says, staves }, the first of the staves with the tune and
 *        the others with the beat, as score-reading.js reads them. `pace` is how many crotchets go
 *        in a minute. `real` also has { from, composer, lifespan, work, provenance }, or is undefined
 *   byMetre(sig)
 *   specsOf(example, beats)  -> its printed lines, one StaffSpec each (notation.js)
 *   followOf(example, beats, onlyBeat) -> the `follow` for playable-staff.js, of all the
 *        music or only the staves that keep the beat
 *   beatStarts(beats, bars) -> the crotchet each beat starts on
 *   countsQuavers({ metre }) -> whether the top number is of quavers, felt in larger beats
 */
import RM from "../rhythm-model.js";
import staffSound from "../staff-sound.js";
import excerpts from "./aural/excerpts.js";
import stress from "./stress.js";
import reading from "./score-reading.js";
import printing from "./score-printing.js";

const LIEDER = { corpus: "OpenScore Lieder" };
const piano = (key, treble, bass) => [{ name: "Piano", clef: "treble", key, music: treble }, { name: "Piano", clef: "bass", key, music: bass }];

const REAL = [
  { metre: "2/4", pace: 132,
    says: "A bass note on beat 1, then a chord on beat 2.",
    from: "lieder-cl-mence-de-grandval-chanson-nouvelles-m-lodies-m1-4",
    composer: "Clémence de Grandval", lifespan: "1828-1907", work: "Chanson", provenance: LIEDER,
    staves: piano(1,
      "E5/8 F#5/8 G5/8 A5/8 | A#5/8 B5/8 E6/8 F#6/8 | E6/8 r/8 D#6/8 r/8 | B5/h",
      "E3/8 r/8 clef:treble B3+E4+G4/8 r/8 | G3/8 r/8 B3+E4+G4/8 r/8 | F#3/8 r/8 B3+D#4+A4/8 r/8 clef:bass | B2/8 r/8 clef:treble B3+D#4+A4/8 r/8") },
  { metre: "3/4", pace: 152,
    says: "A waltz: a low bass note on beat 1, then two chords. The tune's upbeat is left out here.",
    from: "mutopia-fr-d-ric-chopin-walzer-h-moll-opus-69-nr-2-posth-m1-4",
    composer: "Frédéric Chopin", lifespan: "1810-1849", work: "Waltz in B minor, Op. 69 No. 2", provenance: { corpus: "Mutopia Project", url: "https://www.mutopiaproject.org/ftp/ChopinFF/O69/w10-h-moll-cfi" },
    staves: piano(2,
      "F#5/8 G5/8 F#5/8 C#5/8 D5/8 B4/8 | A#4/h F#5/q~ | F#5/8 G5/8 F#5/8 C#5/8 E5/8 D5/8 | B4/h F#5/q",
      "B2/q F#3+B3+D4/q F#3+B3+D4/q | C#3/q F#3+C#4+E4/q F#3+C#4+E4/q | A#2/q F#3+C#4+E4/q F#3+A#3+E4/q | B2/q F#3+B3+D4/q F#3+B3+D4/q") },
  { metre: "4/4", pace: 104,
    says: "A low bass note on beat 1, then higher chords, until the closing chords of bar 4.",
    from: "lieder-elizabeth-philp-bye-and-bye-m1-4",
    composer: "Elizabeth Philp", lifespan: "1827-1885", work: "Bye-and-Bye", provenance: LIEDER,
    staves: piano(0,
      "E5/8 G5/8 C6/8 B5/8 A5/8 G5/8 F5/8 E5/8 | F5/8 A5/8 D6/8 C6/8 B5/8 A5/8 G5/8 F5/8 | E5/8 G5/8 C6/8 D6/8 E6/8 C6/8 G5/8 E5/8 | D5/q D5+F5+B5/q C5+E5+C6/q r/q",
      "C3/8 G3/8 C4+E4/8 G3/8 C4+E4/8 G3/8 C4+E4/8 G3/8 | G2/8 G3/8 B3+F4/8 G3/8 B3+F4/8 G3/8 B3+F4/8 G3/8 | C3/8 G3/8 C4+E4/8 G3/8 C4+E4/8 G3/8 E3/8 G3+C4/8 | F3+C4+D4/q G3+D4+F4/q C3+G3+C4+E4/q r/q") },
  { metre: "2/2", pace: 144,
    says: "The bass plays minims, one for each beat.",
    from: "ann-mounsey-song-of-the-summer-winds-songs-of-remembrance-33",
    composer: "Ann Mounsey", lifespan: "1811-1891", work: "Song of the Summer Winds", provenance: LIEDER,
    staves: [
      { name: "Voice", clef: "treble", key: -4, music: "Eb4/q. Eb4/8 Eb4/8 Ab4/8 Ab4/8 C5/8 | Eb5/q. Db5/8 Db5/q C5/q | Db5/q Bb4/8 Db5/8 C5/q Ab4/8 C5/8 | Bb4/q Eb4/q Eb5/h" },
      ...piano(-4,
        "C4/8 Eb4/8 Ab4/8 Eb4/8 C4/8 Eb4/8 Ab4/8 Eb4/8 | Db4/8 Eb4/8 Bb4/8 Eb4/8 C4/8 Eb4/8 Ab4/8 Eb4/8 | Db4/8 Eb4/8 G4/8 Eb4/8 C4/8 Eb4/8 Ab4/8 Eb4/8 | Bb3/8 Eb4/8 G4/8 Eb4/8 Bb3/8 Eb4/8 G4/8 Eb4/8",
        "Ab2+Ab3/h Ab2+Ab3/h | G2+G3/h Ab2+Ab3/h | Eb3+Bb3/h Ab2+Ab3/h | Eb2+Eb3/h Eb2+Eb3/h"),
    ] },
  { metre: "3/8", pace: 60,
    says: "A bass note on beat 1, and a chord on beat 3.",
    from: "johannes-brahms-vor-dem-fenster-lieder-and-romances-op-14-59",
    composer: "Johannes Brahms", lifespan: "1833-1897", work: "Vor dem Fenster, Op. 14 No. 1", provenance: LIEDER,
    staves: [
      { name: "Voice", clef: "treble", key: -2, music: "A4/8 Bb4/8 C5/8 | D5/8 C5/8 Bb4/8 | C5/8 D5/8 Eb5/8 | F5/8 Eb5/8 D5/8" },
      ...piano(-2,
        "F#4+A4/8 G4+Bb4/8 A4+C5/8 | Bb4+D5/8 A4+C5/8 G4+Bb4/8 | A4+C5/8 Bb4+D5/8 C5+Eb5/8 | D5+F5/8 C5+Eb5/8 Bb4+D5/8",
        "D2/q D3+F#3/8 | G2/q D3+G3/8 | F2/q F3+A3/8 | Bb2/q F3+Bb3/8"),
    ] },
  { metre: "6/8", pace: 108,
    says: "Under the tune, each beat rolls up through three quavers.",
    from: "lieder-fr-d-ric-chopin-wiosna-op-74-m1-4",
    composer: "Frédéric Chopin", lifespan: "1810-1849", work: "Wiosna, Op. 74 No. 2", provenance: LIEDER,
    staves: [
      { name: "Piano", clef: "treble", key: -2, music: "G4/q D5/8 C5/q D5/8 | Bb4/q. A4/q. | G4/8. A4/16 Bb4/8 C5/8. D5/16 C5/8 | Bb4/q. A4/q r/8" },
      { name: "Piano", clef: "treble", key: -2, music: "Bb3/8 D4/8 G4/8 A3/8 D4/8 F#4/8 ; G3/h. | Bb3/8 D4/8 G4/8 C4/8 D4/8 F#4/8 ; G3/h. | Bb3/8 D4/8 G4/8 A3/8 D4/8 F#4/8 ; G3/h. | Bb3/8 D4/8 G4/8 C4/8 D4/8 F#4/8 ; G3/h." },
    ] },
];

// What the left hand plays for each chord: the bass, the chord on a beat, and a thinner one between beats.
const CHORDS = {
  C: { low: "C2+C3", full: "G3+C4+E4", thin: "C4+E4" },
  F: { low: "F2+F3", full: "A3+C4+F4", thin: "C4+F4" },
  G: { low: "G2+G3", full: "B3+D4+F4", thin: "D4+F4" },
};
const PROGRESSION = ["C", "F", "G", "C"];
const accompany = (rhythm, bars) => Array.from({ length: bars }, (_, bar) => {
  const chord = CHORDS[PROGRESSION[bar % PROGRESSION.length]];
  return rhythm.replace(/low|full|thin/g, (part) => chord[part]);
}).join(" | ");

const METRES = [
  { metre: "2/4", beats: [2, 2], pace: 112,
    says: "Two crotchet beats: strong, weak, like the steps of a march.",
    tune: "E5/q C5/8 D5/8 | F5/q A4/8 C5/8 | D5/q G4/8 B4/8 | C5/h",
    left: "low/8 r/8 full/8 r/8" },
  { metre: "3/4", beats: [2, 2, 2], pace: 138,
    says: "Three crotchet beats: strong, weak, weak, as in a waltz.",
    tune: "E5/h C5/q | F5/h C5/q | D5/h B4/q | C5/h.",
    left: "low/q full/q full/q" },
  { metre: "4/4", beats: [2, 2, 2, 2], pace: 116,
    says: "Four crotchet beats: strong, weak, medium, weak.",
    tune: "E5/h C5/q D5/q | F5/h A4/q C5/q | D5/h G4/q B4/q | C5/w",
    left: "low/q thin/q full/q thin/q" },
  { metre: "2/2", beats: [4, 4], pace: 200,
    says: "Two minim beats: strong, weak. A bar holds as much as 4/4, but you count two, not four.",
    tune: "E5/q D5/q C5/q D5/q | F5/q E5/q D5/q C5/q | D5/q C5/q B4/q G4/q | C5/w",
    left: "low/h full/h" },
  { metre: "3/8", beats: [1, 1, 1], pace: 108,
    says: "Three quaver beats: strong, weak, weak. The low bass comes back every three quavers.",
    tune: "E5/q C5/8 | F5/q C5/8 | D5/q B4/8 | C5/q. | E5/q G5/8 | A5/q F5/8 | D5/q B4/8 | C5/q.",
    left: "low/8 full/8 full/8" },
  { metre: "6/8", beats: [3, 3], pace: 108,
    says: "Six quavers in a bar, felt as two beats of three. The low bass comes back every six quavers, not every three as in 3/8.",
    tune: "C5/q E5/8 G5/q E5/8 | A5/q F5/8 C5/q F5/8 | G5/q F5/8 D5/q B4/8 | C5/h.",
    left: "low/q thin/8 full/q thin/8" },
  { metre: "9/8", beats: [3, 3, 3], pace: 108,
    says: "Nine quavers in a bar, felt as three beats of three: 6/8 with one more beat.",
    tune: "C5/q E5/8 G5/q E5/8 C5/q. | A5/q F5/8 C5/q F5/8 A4/q. | G5/q F5/8 D5/q B4/8 G4/q. | C5/h. r/q.",
    left: "low/q thin/8 full/q thin/8 full/q thin/8" },
  { metre: "12/8", beats: [3, 3, 3, 3], pace: 108,
    says: "Twelve quavers in a bar, felt as four beats of three.",
    tune: "C5/q D5/8 E5/q F5/8 G5/q. E5/q. | A5/q G5/8 F5/q G5/8 A5/q. C5/q. | G5/q F5/8 D5/q C5/8 B4/q. G4/q. | C5/h. r/h.",
    left: "low/q thin/8 full/q thin/8 full/q thin/8 full/q thin/8" },
  { metre: "5/8", beats: [3, 2], pace: 108,
    says: "Five quavers in a bar, felt as two uneven beats: one of three, then one of two (3+2). 2+3 is possible too.",
    tune: "E5/q. C5/q | F5/q. C5/q | D5/q. B4/q | C5/q. r/q",
    left: "low/q thin/8 full/8 thin/8" },
  { metre: "7/8", beats: [2, 2, 3], pace: 108,
    says: "Seven quavers in a bar, felt as three uneven beats: two of two, then one of three (2+2+3). Other orders are possible.",
    tune: "E5/q C5/q G4/q. | F5/q C5/q A4/q. | D5/q B4/q G4/q. | C5/h r/q.",
    left: "low/8 thin/8 full/8 thin/8 full/8 thin/8 thin/8" },
].map(({ metre, beats, pace, says, tune, left }) => ({
  metre, beats,
  written: { metre, pace, says, staves: piano(0, tune, accompany(left, tune.split(" | ").length)) },
  real: REAL.find((example) => example.metre === metre),
}));

const byMetre = (sig) => METRES.find(({ metre }) => metre === sig);
const crotchets = (ticks) => ticks / RM.TICKS_PER_CROTCHET;
const barOf = ({ metre }) => crotchets(RM.metre(metre).bar);
// Whether the top number counts quavers that are felt in larger beats, as in 6/8.
const countsQuavers = ({ metre }) => {
  const { compound, quaverGroups } = RM.metre(metre);
  return compound || quaverGroups;
};

// The first and last note in each beat of a stave of the accompaniment, where every beat starts a note.
function beatsIn(stave, beats) {
  const onBeat = beatStarts(beats, 1);
  const bar = beats.reduce((a, b) => a + b) / 2;
  const groups = [];
  staffSound.startsOf(stave).forEach((at, i) => {
    if (onBeat.includes(at % bar)) groups.push([i, i]);
    else groups[groups.length - 1][1] = i;
  });
  return groups;
}

// Brackets and numbers the beats that are made of several quavers, and beams those of uneven length.
function markBeats(stave, beats, isUneven) {
  const groups = beatsIn(stave, beats);
  const isQuavers = ([a, b]) => stave.notes.slice(a, b + 1).every((column) => [].concat(column)[0].duration === "8");
  return {
    ...stave,
    brackets: groups.map(([a, b], i) => [a, b, String((i % beats.length) + 1)]),
    ...(isUneven && { beams: groups.filter((group) => group[1] > group[0] && isQuavers(group)) }),
  };
}

const FEW_PLACES = 3;
// Two bars to a line, or four short ones, without the names of the staves, so that a phone shows them all.
function specsOf(example, beats) {
  const score = reading.read(example);
  const perLine = Math.max(...printing.placesPerBar(score)) > FEW_PLACES ? 2 : 4;
  const isMarked = !example.from && countsQuavers(example);
  const isUneven = RM.metre(example.metre).quaverGroups;
  const systems = printing.systems(score, { perLine });
  return systems.map((system, line) => ({
    ...system, staves: system.staves.map(({ name: _name, endBar: _endBar, ...stave }, part) => ({
      ...(isMarked && part ? markBeats(stave, beats, isUneven) : stave),
      ...(line === systems.length - 1 && !example.from && { endBar: "final" }),
    })),
  }));
}

function beatStarts(beats, bars) {
  let at = 0;
  return Array.from({ length: bars }, () => beats).flat().map((quavers) => {
    at += quavers / 2;
    return at - quavers / 2;
  });
}

// How loud the tune is, and the notes under it by their stress (stress.js). The written
// examples stress beat 1 more than a player would, so that no one misses it.
const LEVELS = {
  written: { tune: 0.6, bar: 1, medium: 0.64, beat: 0.45, off: 0.3 },
  real: { tune: 0.85, bar: 0.85, medium: 0.7, beat: 0.6, off: 0.55 },
};

function followOf(example, beats, onlyBeat = false) {
  const plays = (isTune) => !onlyBeat || !isTune;
  const bar = barOf(example);
  const level = LEVELS[example.from ? "real" : "written"];
  const sound = excerpts.events(example).filter(({ voice }) => plays(voice === "melody"))
    .map(({ voice, ...event }) => ({ ...event, vel: voice === "melody" ? level.tune : level[stress.at(beats, event.at)] }));
  const starts = specsOf(example, beats).flatMap(({ staves }) => {
    const before = ((staves[0].barNumber || 1) - 1) * bar;
    return staves.flatMap((stave, part) => staffSound.startsOf(stave).map((at) => (plays(!part) ? before + at : null)));
  });
  return { sound, starts, beatSec: 60 / example.pace };
}

export default { METRES, byMetre, specsOf, followOf, beatStarts, countsQuavers };
