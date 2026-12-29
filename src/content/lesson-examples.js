// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* content/lesson-examples.js - the notated examples each lesson shows.
 *
 * EXAMPLES maps a topic id to [{ caption, spec, sound, beatSec }]: `caption`
 * is the rule the stave shows (HTML), `spec` a StaffSpec (notation.js), and
 * `sound` and `beatSec` what audio.events() plays; `sound` is null for a silent
 * example.
 *
 * Default export: the module's API object.
 *   EXAMPLES
 */
import M from "../music.js";
import RM from "../rhythm-model.js";
import staffSound from "../staff-sound.js";
import helpers from "./helpers.js";
import gradeScope from "./grade-scope.js";
import shorthand from "./example-shorthand.js";
import stress from "./stress.js";
import terminologyGenerators from "./generators/terminology.js";
import chordsData from "./data/chords.js";
import chordsInKey from "./chords-in-key.js";
import partLayout from "../part-layout.js";
import upperChords from "./generators/upper-chords.js";
import ornamentsData from "./data/ornaments.js";

const { cap } = helpers;
const { line, above, treble, bass, inKey, grand, signature, scaleInBothClefs, lettered, named, DEGREES, example } = shorthand;
const { realise, withSign } = terminologyGenerators;
const { CADENCES, DIATONIC_SEVENTHS } = chordsData;
const { ORNAMENTS, INVERTED_TURN } = ornamentsData;
const { extendedDominant, onStaves, EXTENDED } = upperChords;

const triadRow = (triads, extra) => treble(above(triads.map((t) => t.notes), triads.map((t) => t.roman)), extra);
// An octave lower, to keep the higher triads near the stave.
const A_MINOR = chordsInKey.triadsIn("A", "minor").map((t) => ({ ...t, notes: helpers.byOctaves(t.notes, -1) }));
const inPositions = (roman) => [0, 1, 2].map((inv) => ({ roman: roman + M.CHORD_POSITIONS[inv].letter, notes: M.invert(A_MINOR.find((t) => t.roman === roman).notes, inv) }));

const ORNAMENT_BEAT_SEC = 0.5;
function ornament(o) {
  const written = Object.assign(M.spelled("B", 0, 4), { duration: "h" });
  const quick = o.name === "appoggiatura" ? 1 : 0.2;
  const played = realise(o, written, null);
  const last = played.length - 1;
  const sound = played.map((note, i) => ({ at: i * quick, beats: i === last ? 2 - last * quick : quick, notes: [note] }));
  return { caption: `<b>${cap(o.name)}</b>: ${o.desc}.`, spec: treble([withSign(o, written, null)]), sound, beatSec: ORNAMENT_BEAT_SEC };
}

// A crotchet B with an ornament sign, then the notes it stands for.
function writtenOut(caption, sign, played) {
  const notes = line(played);
  const spec = { accidentals: "bar", barlines: [0], beams: [[1, notes.length]] };
  return example(caption, treble([{ ...M.spelled("B", 0, 4), duration: "q", ...sign }, ...notes], spec), staffSound.soundOf(treble(notes)));
}

// An example heard on the instruments it is for, given as soundOf() takes them.
const playedBy = (players, caption, spec) => example(caption, spec, staffSound.soundOf(spec, players));
const tune = (notes, extra) => treble(line(notes), { timeSignature: "4/4", ...extra });
const fourParts = (caption, upper, lower) => playedBy(partLayout.PLAYERS.voices, caption, grand(tune(upper, { barlines: [1, 3] }), bass(line(lower), { timeSignature: "4/4", barlines: [1, 3] })));

// A tune over a bass and chords that make its beats heard. `groups` has the quavers in each beat
// of a bar, or of each bar in turn where they differ, and `upbeat` is how many crotchets come before bar 1.
const LEVELS = { tune: 0.6, bar: 0.95, medium: 0.6, beat: 0.45, off: 0.4 };
function inTime(caption, { metre, groups, upbeat = 0, key = "C", beams = undefined }, upper, lower) {
  const barred = (notes) => {
    const model = { timeSignature: metre, events: notes.map((column) => ({ duration: "q", dots: 0, ...[].concat(column)[0] })) };
    const timed = { ...model, barlines: RM.expectedBarlines(model, upbeat * RM.TICKS_PER_CROTCHET) };
    return inKey(key, "major", { timeSignature: metre, barlines: timed.barlines, beams: RM.barBeams(timed), endBar: "final" });
  };
  const chords = line(lower);
  const [tuneStave, bassStave] = [treble(upper, { ...barred(upper), ...(beams && { beams }) }), bass(chords, barred(chords))];
  const bar = RM.metre(metre).bar / RM.TICKS_PER_CROTCHET;
  const stressAt = (at) => stress.at(groups[Math.floor((at - upbeat) / bar)] || groups[0], at - upbeat);
  return example(caption, grand(tuneStave, bassStave), [
    ...staffSound.soundOf(tuneStave).map((event) => ({ ...event, vel: LEVELS.tune })),
    ...staffSound.soundOf(bassStave).map((event) => ({ ...event, vel: LEVELS[stressAt(event.at)] })),
  ]);
}

// A written C on the piano, then the note an instrument sounds for it.
const writtenAndHeard = (player, caption, heard) => {
  const spec = treble(above(line(`C5:h ${heard}:h`), ["written", "sounds"]));
  const [written, sounded] = staffSound.soundOf(spec);
  return example(caption, spec, [written, { ...sounded, player }]);
};
const soundsLower = (name, distance, heard) => writtenAndHeard(name.split(" ")[0], `What a <b>${name}</b> reads, then what it sounds: ${distance} lower.`, heard);
const imitated = playedBy(partLayout.PLAYERS.duet, "<b>Imitation</b>: the lower part takes up the upper part's figure a bar later, with the same rhythm and the same shape.",
  grand(tune("C5 D5:8 E5:8 F5 E5 E5:h C5:h", { barlines: [4] }), bass(line("C3:w C3 D3:8 E3:8 F3 E3"), { timeSignature: "4/4", barlines: [0] })));

// Four bars of melody in G major that all begin alike.
const composed = (end) => inKey("G", "major", tune(`G4 A4 B4 D5 C5:h B4 A4 ${end}`, { barlines: [3, 6, 10] }));

// Chords in four parts, each written from the bass up: "C3 G3 E4 C5".
const voices = (key, chords, texts, extra) => partLayout.inVoices({ key, mode: "major" }, chords.map((c) => line(c)), chords.map(() => "h"), { texts, ...extra });
const inFourParts = (caption, key, chords, texts, extra) => playedBy(partLayout.PLAYERS.voices, caption, voices(key, chords, texts, extra));

// --- The examples --------------------------------------------------------

const DOTTED_MINIM = example("The dot adds half again: a <b>dotted minim</b> lasts three crotchets.",
  treble(line("A4:h. A4 A4 A4"), { timeSignature: "3/4", barlines: [0] }));

// A melody over chords that change once, at the bar line after column `end`.
const twoBars = (upper, end, lower, extra) => grand(treble(line(upper), { barlines: [end] }), bass(line(lower), { barlines: [0], ...extra }));

// A chord shared between the hands, with a passing note in the melody above it.
const SHARED_CHORD = (caption, lower) => example(caption, grand(treble(line("G4:8 F4:8 E4:q"), { timeSignature: "2/4", beams: [[0, 1]] }),
  bass(line(lower), { timeSignature: "2/4" })));

const CONCERT_TUNE = line("G4 A4 B4 D5");

const EXAMPLES = {
  "g1-notes": [
    example("<b>Treble clef</b>: the curl circles the line for <b>G</b>. Lines are <b>E G B D F</b>, spaces <b>F A C E</b>.",
      named("treble", line("E4 F4 G4 A4 B4 C5 D5 E5 F5"))),
    example("<b>Bass clef</b>: the two dots sit either side of the line for <b>F</b>. Lines are <b>G B D F A</b>, spaces <b>A C E G</b>.",
      named("bass", line("G2 A2 B2 C3 D3 E3 F3 G3 A3"))),
    example("The sharp lasts to the bar line. After it, F is natural again.",
      treble(above(line("F4 F#4 G4 F#4 F4 G4 A4:h"), ["F", "F♯", "G", "F♯", "F", "G", "A"]), { timeSignature: "4/4", barlines: [3], accidentals: "bar" })),
  ],
  "g1-rhythm": [
    example("Each bar lasts the same: 1 semibreve = 2 minims = 4 crotchets.",
      treble(line("A4:w A4:h A4:h A4:q A4:q A4:q A4:q"), { timeSignature: "4/4", barlines: [0, 2] })),
    example("Halving again: 1 crotchet = 2 quavers = 4 semiquavers.",
      treble(line("A4:q A4:8 A4:8 A4:16 A4:16 A4:16 A4:16"), { barlines: [0, 2], beams: [[1, 2], [3, 6]] })),
    DOTTED_MINIM,
    example("Notes and their matching rests: semibreve, minim, crotchet, quaver, semiquaver.",
      treble(line("A4:w -:w A4:h -:h A4 - A4:8 -:8 A4:16 -:16")), null),
    example("C to D is a <b>tone</b>; E to F is a <b>semitone</b>.",
      treble(above(line("C4:h D4:h E4:h F4:h"), ["tone", null, "semitone", null]), { barlines: [1] })),
    example("A <b>tie</b> joins a minim to a crotchet: one note, three crotchets long.", treble(line("G4:h~ G4"))),
  ],
  "g1-keys": [
    scaleInBothClefs("<b>G major</b>: one sharp, F♯. The numbers count up from the key note.", "G", "major"),
    scaleInBothClefs("<b>D major</b>: two sharps, F♯ and C♯.", "D", "major"),
    scaleInBothClefs("<b>F major</b>: one flat, B♭.", "F", "major"),
  ],
  "g1-time": [
    inTime("<b>3/4</b>: three crotchet beats, then a bar line. The low note is beat 1.",
      { metre: "3/4", groups: [[2, 2, 2]] }, above(line("G4 A4 B4 C5:h A4 G4:h."), [1, 2, 3, "1 2", 3, "1 2 3"]),
      "G2 G3+B3 G3+B3 C3 A3+C4 A3+C4 G2 G3+B3 G3+B3"),
  ],
  "g1-stems": [
    example("<b>Treble clef</b>: the middle line is <b>B</b>. A stem going up is on the right of its note, and a stem going down is on the left.",
      named("treble", line("E4 G4 A4 C5 D5 F5"))),
    example("<b>Bass clef</b>: the middle line is <b>D</b>, and the rule is the same.",
      named("bass", line("G2 B2 C3 E3 F3 A3"))),
    example("In the first pair G is furthest from the middle line, so both stems go up. In the second pair E is, so both go down.",
      named("treble", line("G4:8 C5:8 A4:8 E5:8"), { timeSignature: "2/4", beams: [[0, 1], [2, 3]] })),
  ],
  "g1-whole-bar-rest": [
    example("Bar 2 is silent for all three beats of 3/4, yet it is written with a semibreve rest.",
      treble(line("G4 A4 B4 -:w C5:h."), { timeSignature: "3/4", barlines: [2, 3] })),
  ],
  "g1-triad": [
    example("The tonic triad of <b>C major</b>, note by note and then together.",
      treble([...above(line("C4 E4 G4"), ["root", "3rd", "5th"]), ...line("C4+E4+G4:h")], { barlines: [2] })),
  ],
  "g1-melody": [
    example("The first curve is a <b>tie</b>: same pitch, one long note. The second is a <b>slur</b>: different pitches, played smoothly.",
      treble(line("G4 B4:h~ B4:h A4 G4:h."), { timeSignature: "3/4", barlines: [1, 3], slurs: [[3, 4]] })),
  ],
  "g2-keys": [
    scaleInBothClefs("<b>A major</b>: three sharps, F♯ C♯ G♯.", "A", "major"),
    scaleInBothClefs("<b>B♭ major</b>: two flats, B♭ E♭.", "Bb", "major"),
    scaleInBothClefs("<b>E♭ major</b>: three flats, B♭ E♭ A♭.", "Eb", "major"),
    scaleInBothClefs("<b>E minor</b>: one sharp, F♯. The 7th is raised to D♯.", "E", "harmonicMinor"),
    scaleInBothClefs("<b>D minor</b>: one flat, B♭. The 7th is raised to C♯.", "D", "harmonicMinor"),
  ],
  "g2-time": [
    inTime("<b>3/8</b>: three quaver beats in a bar. The low note is beat 1.",
      { metre: "3/8", groups: [[1, 1, 1]] }, above(line("G4:8 A4:8 B4:8 C5:q."), [1, 2, 3, "1 2 3"]),
      "G2:8 G3+B3:8 G3+B3:8 C3:8 E3+G3:8 E3+G3:8"),
    example("Two quavers, then a <b>triplet</b>: three quavers in the time of two.",
      treble(line("G4:8 A4:8 B4:8 A4:8 G4:8"), { timeSignature: "2/4", beams: [[0, 1], [2, 4]], tuplets: [[2, 4, 2]] })),
    example("A <b>triplet with a rest</b>: the quaver rest takes the place of the middle quaver.",
      treble(line("G4:8 A4:8 B4:8 -:8 G4:8"), { timeSignature: "2/4", beams: [[0, 1]], tuplets: [[2, 4, 2]] })),
  ],
  "g2-intervals": [
    example("C up to G: count both ends and it is a <b>5th</b>.",
      treble([...above(line("C4 D4 E4 F4 G4"), DEGREES), ...line("C4+G4:h")], { barlines: [4] })),
  ],
  "g2-rhythm": [
    DOTTED_MINIM,
    example("Rests can be dotted too: a <b>dotted crotchet</b> and its rest, then a <b>dotted quaver</b> and its rest.",
      treble(line("A4:q. -:q. A4:8. -:8.")), null),
  ],
  "g2-ledger-lines": [
    example("Treble: down from the bottom line, then up from the top line.",
      named("treble", line("E4 D4 C4 B3 A3 G3 F5 G5 A5 B5 C6 D6"), { barlines: [5] })),
    example("Bass: the same steps either side of the staff.",
      named("bass", line("G2 F2 E2 D2 C2 B1 A3 B3 C4 D4 E4 F4"), { barlines: [5] })),
  ],
  "g2-same-pitch": [
    example("The same three pitches on each staff.",
      lettered(grand(treble(line("B3 C4 D4")), bass(line("B3 C4 D4")))),
      staffSound.soundOf(treble(line("B3 C4 D4")))),
  ],
  "g2-triad": [
    example("<b>A major</b>, then <b>A minor</b>: only the 3rd moves.",
      treble(above(line("A4+C#5+E5:h A4+C5+E5:h"), ["major", "minor"]), { accidentals: "bar", barlines: [0] })),
  ],
  "g2-melody": [
    example("No sharps or flats in the signature, but G♯ is the raised 7th of A: this is <b>A minor</b>, not C major.",
      treble(line("A4 C5 B4 A4 B4 G#4 A4:h"), { timeSignature: "4/4", barlines: [3] })),
  ],
  "g3-melodic": [
    example("<b>A natural minor</b>: the key signature as it stands.", named("treble", M.scale("A", "naturalMinor"))),
    example("<b>A harmonic minor</b>: the 7th is raised, leaving a wide gap from F to G♯.", named("treble", M.scale("A", "harmonicMinor"))),
    example("<b>A melodic minor</b>, going up: the 6th and 7th are both raised.", named("treble", M.scaleInDirection("A", "melodicMinor", false))),
    example("<b>A melodic minor</b>, coming down: the same notes as the natural minor.", named("treble", M.scaleInDirection("A", "melodicMinor", true))),
  ],
  "g3-keys": [
    scaleInBothClefs("<b>E major</b>: four sharps, F♯ C♯ G♯ D♯.", "E", "major"),
    scaleInBothClefs("<b>A♭ major</b>: four flats, B♭ E♭ A♭ D♭.", "Ab", "major"),
  ],
  "g3-compound": [
    inTime("<b>Simple</b>: 2/4 has two crotchet beats, each dividing in two.",
      { metre: "2/4", groups: [[2, 2]] }, above(line("G4:8 A4:8 B4:8 D5:8 C5:h"), [1, null, 2, null, "1 2"]), "G2 G3+B3 C3 E3+G3"),
    inTime("<b>Compound</b>: 6/8 has two dotted-crotchet beats, each dividing in three.",
      { metre: "6/8", groups: [[3, 3]] }, above(line("G4:8 A4:8 B4:8 D5:8 C5:8 B4:8 C5:h."), [1, null, null, 2, null, null, "1 2"]),
      "G2:q. G3+B3:q. C3:q. E3+G3:q."),
  ],
  "g3-upbeat": [
    inTime("A one-beat upbeat in 3/4. Bar 1 starts after the first bar line, and the last bar gives the beat back.",
      { metre: "3/4", groups: [[2, 2, 2]], upbeat: 1 }, above(line("D4 G4 A4 B4 G4:h"), [3, 1, 2, 3, "1 2"]),
      "-:q G2 G3+B3 G3+B3 G2 G3+B3"),
  ],
  "g3-quality": [
    example("From C to E, E♭, G and G♯.",
      treble(above(line("C4+E4:h C4+Eb4:h C4+G4:h C4+G#4:h"), ["major 3rd", "minor 3rd", "perfect 5th", "aug. 5th"]),
        { accidentals: "bar", barlines: [0, 1, 2] })),
    example("Above the key note of <b>F♯ minor</b>. The key signature leaves A and D natural; E♯ is the raised 7th.",
      bass(above(line("F#2+A2:h F#2+D3:h F#2+E#3:h"), ["minor 3rd", "minor 6th", "major 7th"]), { barlines: [0, 1] })),
  ],
  "g3-notation": [
    example("One quaver = 2 semiquavers = 4 demisemiquavers.",
      treble(line("A4:8 A4:16 A4:16 A4:32 A4:32 A4:32 A4:32"), { beams: [[1, 2], [3, 6]], barlines: [0, 2] })),
    example("A tune, then the same tune an octave higher: every letter is kept.",
      named("treble", line("D4 F4 E4 A4 D5 F5 E5 A5"), { barlines: [3] })),
    example("A <b>demisemiquaver</b> and its rest, then a <b>dotted semiquaver</b> and its rest.", treble(line("A4:32 -:32 A4:16. -:16.")), null),
    example("A <b>triplet of demisemiquavers</b> lasts one semiquaver.",
      treble(line("A4:32 A4:32 A4:32 A4:16"), { beams: [[0, 2]], tuplets: [[0, 2, 2]], barlines: [2] })),
  ],
  "g3-melody": [
    inTime("6/8 counted in two dotted-crotchet beats.",
      { metre: "6/8", groups: [[3, 3]], key: "G" }, above(line("G4:8 A4:8 B4:8 D5:q. C5:q A4:8 G4:q."), [1, null, null, 2, 1, null, 2]),
      "G2:q. G3+B3:q. D3:q. G3+B3:q."),
  ],
  "g4-degree-names": [
    example("Degrees 1 to 4 of <b>C major</b>.",
      treble(above(line("C4 D4 E4 F4"), ["tonic", "supertonic", "mediant", "subdominant"]))),
    example("Degrees 5 to 7, and the tonic again.",
      treble(above(line("G4 A4 B4 C5"), ["dominant", "submediant", "leading note", "tonic"]))),
  ],
  "g4-intervals": [
    example("The 4th up to the 7th of C major: an <b>augmented 4th</b>.",
      treble(line("F4 B4 F4+B4:h"), { barlines: [1] })),
    example("The 6th up to the raised 7th of A harmonic minor: an <b>augmented 2nd</b>.",
      treble(line("F4 G#4 F4+G#4:h"), { barlines: [1], accidentals: "bar" })),
    example("The raised 7th up to the 6th above it: a <b>diminished 7th</b>.",
      treble(line("G#4 F5 G#4+F5:h"), { barlines: [1], accidentals: "bar" })),
  ],
  "g4-key-signatures": [
    example("<b>B major</b> or <b>G♯ minor</b>: five sharps, F♯ C♯ G♯ D♯ A♯, in the treble, alto and bass clefs.",
      signature("B", ["treble", "alto", "bass"]), null),
    example("<b>D♭ major</b> or <b>B♭ minor</b>: five flats, B♭ E♭ A♭ D♭ G♭, in the same three clefs.",
      signature("Db", ["treble", "alto", "bass"]), null),
  ],
  "g4-alto-clef": [
    example("The clef is centred on <b>middle C</b>, the middle line. Lines are <b>F A C E G</b>, spaces <b>G B D F</b>.",
      named("alto", line("F3 G3 A3 B3 C4 D4 E4 F4 G4"))),
  ],
  "g4-double-acc": [
    example("Two pairs of <b>enharmonic equivalents</b>: each pair sounds the same.",
      named("treble", line("F##4:h G4:h G#4:h Ab4:h"), { accidentals: "bar", barlines: [1] })),
    example("F𝄪 lasts through its bar. One sharp makes it F♯ again, and one natural makes it F.",
      named("treble", line("F##4 F##4 F#4:h F##4 A4 F4:h"), { timeSignature: "4/4", accidentals: "bar", barlines: [2] })),
  ],
  "g4-time": [
    example("A <b>duplet</b> in 6/8: two quavers in the time of three.",
      treble(line("G4:8 A4:8 B4:8 C5:8 A4:8"), { timeSignature: "6/8", beams: [[0, 2], [3, 4]], tuplets: [[3, 4, 3]] })),
    example("A <b>double-dotted</b> crotchet: the semiquaver fills the beat it leaves.",
      treble(line("G4:q.. A4:16 B4:h"), { timeSignature: "4/4" })),
    example("A <b>breve</b> lasts two semibreves.", treble(line("G4:breve G4:w G4:w"), { barlines: [0] })),
    example("The <b>breve rest</b> fills the whole space between two lines. A <b>semibreve rest</b> fills half of it.", treble(line("A4:w -:breve A4:w -:w A4:w")), null),
    example("A <b>dotted minim</b> rest, then <b>double-dotted</b> minim, crotchet and quaver rests.", treble(line("-:h. -:h.. -:q.. -:8..")), null),
  ],
  "g4-triads": [
    example("<b>C major</b>: all three are major.",
      treble(above([1, 4, 5].map((d) => M.triad("C", "major", d)), ["I", "IV", "V"]))),
    example("<b>A minor</b>: I and IV are minor, but the raised 7th, G♯, makes V major.",
      treble(above([1, 4, 5].map((d) => M.triad("A", "minor", d, 0, 3)), ["I", "IV", "V"]))),
    SHARED_CHORD("Both hands make the chord: C and E below, G above, so C-E-G, chord <b>I</b> of C major. The F only passes between G and E.", "C3+E3:h"),
  ],
  "g4-ornaments": ORNAMENTS.map(ornament),
  "g4-chromatic": [
    example("The harmonic chromatic scale on C: one note on each C and on G, two on every other line and space.",
      named("treble", line("C4 Db4 D4 Eb4 E4 F4 F#4 G4 Ab4 A4 Bb4 B4 C5"), { accidentals: "all" })),
  ],
  "g4-passage": [
    playedBy("viola", "A viola line in the <b>alto clef</b>. It opens with a rising perfect 4th, and has a trill in bar 2.",
      { clef: "alto", timeSignature: "3/4", barlines: [2],
        notes: line("G3 C4 D4 E4:h C4").map((n, i) => (i === 3 ? Object.assign(n, { ornament: "trill" }) : n)) }),
  ],
  "g5-key-id": [
    example("<b>F♯ major</b> or <b>D♯ minor</b>: six sharps, F♯ C♯ G♯ D♯ A♯ E♯, in the treble, alto, tenor and bass clefs.",
      signature("F#", ["treble", "alto", "tenor", "bass"]), null),
    example("<b>G♭ major</b> or <b>E♭ minor</b>: six flats, B♭ E♭ A♭ D♭ G♭ C♭, in the same four clefs.",
      signature("Gb", ["treble", "alto", "tenor", "bass"]), null),
  ],
  "g5-intervals": [
    example("C up to E: a major 3rd. Move E up an octave and it is a <b>compound major 3rd</b>, or major 10th.",
      treble(line("C4+E4:h C4+E5:h"), { barlines: [0] })),
    example("<b>Inverted</b>: C up to E is a major 3rd, E up to C a minor 6th.",
      treble(line("C4+E4:h E4+C5:h"), { barlines: [0] })),
  ],
  "g5-chords": [
    ...CADENCES.filter((c) => c.name !== "interrupted").map(({ name, prog }) => {
      const [a, b] = prog.map(gradeScope.capitalNumeral);
      return example(`<b>${cap(name)}</b> cadence in C major: ${a} to ${b}.`, treble(above(prog.map((d) => {
        const [root, ...rest] = M.triad("C", "major", d);
        return [Object.assign(root, { duration: "h" }), ...rest];
      }), [a, b])));
    }),
    example("Chord I in root position (<b>a</b>), first inversion (<b>b</b>) and second inversion (<b>c</b>).",
      treble(above([0, 1, 2].map((inv) => M.triad("C", "major", 1, inv)), ["Ia", "Ib", "Ic"]))),
    example("The same <b>perfect</b> cadence in four parts. The lowest notes, G then C, are the roots of V and I.",
      grand(treble(above(line("D4+G4:h E4+G4:h"), ["V", "I"])), bass(line("G2+B3:h C3+C4:h")))),
    SHARED_CHORD("Both hands make the chord: E and C below, G above, so C-E-G, with E lowest: <b>Ib</b> in C major. The F only passes between G and E.", "E3+C4:h"),
  ],
  "g5-ornaments": [
    example("An upper mordent on E in <b>D major</b>, and how it is played: the note above is F♯, from the key signature.",
      treble([Object.assign(M.spelled("E", 0, 5), { duration: "q", ornament: "upperMordent" }), ...line("E5:32 F#5:32 E5:8.")],
        inKey("D", "major", { barlines: [0], beams: [[1, 3]] })),
      staffSound.soundOf(treble(line("E5:32 F#5:32 E5:8.")))),
    example("Written out in a melody. 1: an <b>acciaccatura</b> on C, over almost at once. 2: an <b>appoggiatura</b> on B, taking half its value.",
      treble(line("B4:32 C5:8.. E5:q C5:8 B4:8 C5:q"), { timeSignature: "4/4", beams: [[0, 1], [3, 4]], brackets: [[0, 1, "1"], [3, 4, "2"]] })),
  ],
  "g5-clefs": [
    ...["treble", "alto", "tenor", "bass"].map((clef) => example(`Middle C in the <b>${clef} clef</b>.`, { clef, notes: line("C4:w") }, null)),
  ],
  "g5-transposition": [
    example("Top: what a clarinet in B♭ reads. Below: what sounds, a major 2nd lower.",
      lettered({ staves: [
        treble(CONCERT_TUNE.map((n) => M.transpose(n, 2, "major")), inKey("A", "major")),
        treble(CONCERT_TUNE, inKey("G", "major")),
      ] }), staffSound.soundOf(treble(CONCERT_TUNE), "clarinet")),
  ],
  "g5-irregular": [
    inTime("<b>5/8</b> grouped 3+2, then 2+3. The tune is the same, but the chord comes in on the second beat, so you hear it move.",
      { metre: "5/8", groups: [[3, 2], [2, 3]], beams: [[0, 2], [3, 4], [5, 6], [7, 9]] },
      above(line("G4:8 A4:8 B4:8 A4:8 G4:8 G4:8 A4:8 B4:8 A4:8 G4:8"), [3, null, null, 2, null, 2, null, 3]), "G2:q. G3+B3:q G2:q G3+B3:q."),
    example("Four semiquavers, then a <b>quintuplet</b>: five in the same time.",
      treble(line("G4:16 A4:16 B4:16 A4:16 G4:16 A4:16 B4:16 A4:16 G4:16"),
        { timeSignature: "2/4", beams: [[0, 3], [4, 8]], tuplets: [[4, 8, 4]] })),
  ],
  "g5-passage": [
    example("The first notes of each hand, G below and B above, are a 10th apart: a <b>compound</b> interval.",
      grand(treble(line("B4 A4 G4:h"), inKey("G", "major", { timeSignature: "4/4" })),
        bass(line("G3 F#3 G3:h"), inKey("G", "major", { timeSignature: "4/4" })))),
  ],
  "g6-triads": [
    example("The triads of <b>C major</b>.", triadRow(chordsInKey.triadsIn("C", "major"))),
    example("The usual triads of <b>A minor</b>. V and vii° have the raised 7th, G♯.", triadRow(A_MINOR.filter((t) => t.usual))),
    example("The others. III+ has G♯, and ii, IV and vi° have the raised 6th, F♯: these are less common. v has neither.", triadRow(A_MINOR.filter((t) => !t.usual))),
    example("A letter after the numeral gives the position: <b>a</b> for root position, <b>b</b> for first inversion, <b>c</b> for second.",
      triadRow([...inPositions("III"), ...inPositions("VII")])),
    example("New keys here have seven sharps, F♯ C♯ G♯ D♯ A♯ E♯ B♯: <b>C♯ major</b> and <b>A♯ minor</b>.",
      signature("C#", ["treble", "alto", "tenor", "bass"]), null),
    example("The others have seven flats, B♭ E♭ A♭ D♭ G♭ C♭ F♭: <b>C♭ major</b> and <b>A♭ minor</b>.",
      signature("Cb", ["treble", "alto", "tenor", "bass"]), null),
  ],
  "g6-figured-bass": [
    example("The C major triad in its three positions, with the figure under each bass note.",
      treble([0, 1, 2].map((inv) => M.triad("C", "major", 1, inv)), { figures: [["5", "3"], ["6"], ["6", "4"]] })),
    example("G7 in its four positions.",
      treble([0, 1, 2, 3].map((inv) => M.seventh("C", "major", 5, inv)), { figures: [["7"], ["6", "5"], ["4", "3"], ["4", "2"]] })),
    example("Va, Vb and Vc in A minor. G♯ needs a sign wherever it is above the bass. On its own, the ♯ belongs to the <b>3rd</b>.",
      treble([0, 1, 2].map((inv) => M.triad("A", "minor", 5, inv, 3)), { figures: [["♯"], ["6"], ["6♯", "4"]] })),
  ],
  "g6-chords": [
    example("<b>V7 to I</b> in C major: B rises to C, F falls to E.",
      grand(treble(above(line("B4+F5:h C5+E5:h"), ["V7", "I"])), bass(line("G2+G3:h C3+G3:h")))),
    example("<b>ii7 to V</b> in C major: C, the 7th, falls to B.",
      grand(treble(above(line("A4+C5:h G4+B4:h"), ["ii7", "V"])), bass(line("D3+F3:h G2+D3:h")))),
  ],
  "g6-cadences": [
    example("An <b>interrupted</b> cadence in A minor: V goes to VI.",
      grand(treble(above(line("E4+G#4:h C4+A4:h"), ["V", "VI"])), bass(line("E3+B3:h F3+A3:h")))),
    example("A <b>plagal</b> cadence in A minor: iv goes to i.",
      grand(treble(above(line("D4+F4:h C4+E4:h"), ["iv", "i"])), bass(line("D3+A3:h A2+A3:h")))),
    example("The <b>cadential 6/4</b> in C major. Over G, E falls to D and C to B.",
      grand(treble(above(line("C4+E4:h B3+D4:h C4+E4:h"), ["Ic", "V", "I"]), { barlines: [1] }),
        bass(line("G2+G3:h G2+G3:h C3+G3:h"), { barlines: [1], figures: [["6", "4"], ["5", "3"], null] }))),
    example("The same in A minor. The ♯ under the 5 raises the 3rd above the bass, to G♯.",
      grand(treble(above(line("A4+C5:h G#4+B4:h A4+C5:h"), ["ic", "V", "i"]), { barlines: [1] }),
        bass(line("E3+E4:h E3+E4:h A2+E4:h"), { barlines: [1], figures: [["6", "4"], ["5", "♯"], null] }))),
  ],
  "g6-part-writing": [
    inFourParts("G major's chord I. The root, G, is doubled. The upper three parts are within an octave of their neighbours.",
      "G", ["G2 D3 B3 G4"], [], { figures: [null] }),
    inFourParts("I to IV in G major. G is in both chords, so the alto keeps it. Tenor and soprano move by step.",
      "G", ["G2 B3 G4 D5", "C3 C4 G4 E5"], ["I", "IV"]),
    inFourParts("What to avoid: tenor and bass are a 5th apart in both chords. These are <b>parallel 5ths</b>.",
      "C", ["F2 C3 C4 A4", "G2 D3 B3 G4"], ["IV", "V"]),
    inFourParts("The same chords, mended. The upper parts move down as the bass goes up.",
      "C", ["F2 C4 A4 F5", "G2 B3 G4 D5"], ["IV", "V"]),
    inFourParts("Ic - V - I in C major. Over the bass G, C falls to B and E to D. Then B, the leading note, rises to C.",
      "C", ["G2 G3 C4 E4", "G2 G3 B3 D4", "C3 G3 C4 E4"], ["Ic", "V", "I"], { figures: [["6", "4"], ["5", "3"], null] }),
    example("I - IV - V in G major <b>for keyboard</b>. The right hand has three notes within an octave. They move down when the bass goes up from C to D.",
      voices("G", ["G2 B4 D5 G5", "C3 C5 E5 G5", "D3 A4 D5 F#5"], ["I", "IV", "V"], { style: "keyboard" })),
    inFourParts("Two bars in F major that end on V. C is in every chord, so the tenor keeps it. The soprano moves by step all the way: F, G, F, E.",
      "F", ["F2 C4 A4 F5", "E3 C4 G4 G5", "F3 C4 A4 F5", "C3 C4 G4 E5"], ["I", "Vb", "I", "V"], { timeSignature: "4/4", barlines: [1] }),
  ],
  "g6-harmony-write": [
    example("Both chords have the main notes of the melody over them. The A is a <b>passing note</b>, moving by step from G to B, so chord I need not have it.",
      grand(tune("G4 A4 B4 G4 A4:h F#4:h", { barlines: [3], keySignature: M.keySignature("G", "major") }),
        inKey("G", "major", bass(above(line("G2:w D3:w"), ["I", "V"]), { timeSignature: "4/4", barlines: [0] })))),
    example("A close in F major: ii in first inversion, then Ic, V7 and I. The bass climbs to C on the strong beat and stays there while the 6/4 falls to V7. As a figured bass, the notes and figures say the same as the names.",
      grand(tune("F4:h G4:h A4:h G4:h F4:w", { barlines: [1, 3], keySignature: M.keySignature("F", "major") }),
        inKey("F", "major", bass(above(line("F2:h Bb2:h C3:h C3:h F2:w"), ["I", "iib", "Ic", "V7", "I"]), { timeSignature: "4/4", barlines: [1, 3], figures: [[], ["6"], ["6", "4"], ["7"], []] })))),
    example("What to avoid: C to D in the melody over C to D in the bass makes <b>parallel octaves</b>.",
      grand(tune("C5:h D5:h"), bass(above(line("C3:h D3:h"), ["I", "ii"]), { timeSignature: "4/4" }))),
    example("Mended with ii in first inversion. The bass goes to F instead.",
      grand(tune("C5:h D5:h"), bass(above(line("C3:h F3:h"), ["I", "iib"]), { timeSignature: "4/4" }))),
    example("A whole phrase in C major. The inversions in the middle let the bass move by step.",
      grand(tune("E4 G4 F4 D4 G4:h C5:h A4 F4 D4 B3 C4:w", { barlines: [3, 5, 9] }),
        bass(above(line("C3:h D3:h E3:h C3:h F3:h G3:h C3:w"), ["I", "vii°b", "Ib", "I", "IV", "V", "I"]), { timeSignature: "4/4", barlines: [1, 3, 5] }))),
  ],
  "g6-melody-write": [
    example("A first phrase in G major. It stops on A, a note of chord V, so it sounds unfinished.", composed("G4 B4 A4 G4 A4:w")),
    example("An answer in G major. It starts as the first phrase did, rises to E, its highest note, then closes by step on G, the key note.", composed("E5 D5 B4 A4 G4:w")),
    example("A melody in G major that moves to D major, the dominant. C♯ is the new note, and D is the new key note.", composed("B4 D5 E5 C#5 D5:w")),
    example("A melody in G major that moves to E minor, the relative minor. D♯ is the new note, and rises to E.", composed("G4 F#4 E4 D#4 E4:w")),
  ],
  "g7-composition": [
    example("Figuring a bass in C major. <b>B</b> in the bass with <b>D</b> above it is chord V in first inversion, so it needs a <b>6</b>. The others make good sense in root position, which needs no figure.",
      grand(treble(line("E5:h D5:h C5:h B4:h"), { barlines: [1] }), bass(line("C3:h B2:h A2:h G2:h"), { barlines: [1], figures: [[], ["6"], [], []] }))),
    example("A <b>suspension</b>. The melody falls from C to B as the chord changes. Holding C (*) over the change makes it clash, and then it falls to B.",
      twoBars("C5:h~ C5* B4", 0, "C3+E3:h G2+D3:h")),
    example("A <b>passing note</b>, F, fills the 3rd from E to G. An <b>auxiliary note</b>, A, moves away from G and back.",
      twoBars("E4 F4 G4:h G4 A4 G4:h", 2, "C3+E3:w C3+E3:w")),
    example("A line over two chords, C major and G major. Notes of the chord fall on the main beats, and D and C pass between them by step.",
      twoBars("E5 D5 C5 E5 D5 C5 B4:h", 3, "C3+G3:w B2+G3:w")),
    example("Figuring a <b>suspension</b>. The melody keeps C (*) over the new bass note, G, tied here though it may be struck again. It is a 4th above the bass, then falls to B, the 3rd, and the figures <b>4-3</b> show both.",
      grand(treble(line("E5:h C5:h~ C5* B4 C5:h"), { barlines: [1] }), bass(line("C3:h A2:h G2:h C3:h"), { barlines: [1], figures: [[], [], ["4-3"], []] }))),
  ],
  "g8-composition": [
    playedBy(["violin", "violin", "cello"], "Two violins over a bass. The first <b>holds</b> C into the next bar, where it clashes with the D below, then falls to B. The second moves while the first holds.",
      { staves: [treble(line("C5:w~ C5:h B4:h C5:w"), { barlines: [0, 2] }), treble(line("G4:h E4:h D4:w E4:w"), { barlines: [1, 2] }), bass(line("C3:w G2:w C3:w"), { barlines: [0, 1] })] }),
    example("A left hand that keeps its <b>pattern</b> through two chords, I and Vb. Each note moves to the nearest one in the next chord.",
      grand(treble(line("E5:h D5:h C5:w"), { barlines: [1] }), bass(line("C3:8 G3:8 E3:8 G3:8 B2:8 G3:8 D3:8 G3:8 C3:w"), { barlines: [7], beams: [[0, 3], [4, 7]] }))),
    example("The end of a melody. This phrase starts as the first one did, then goes higher before it closes on the key note, G.", composed("E5 D5 B4 A4 G4:w")),
    example("A waltz whose left hand has a <b>bass note</b>, then the rest of the chord. The tune's E and G suggest I, its B and D suggest V, which make a perfect cadence with the last chord.",
      grand(treble(line("E5:h G5:q D5:h B4:q C5:h."), { timeSignature: "3/4", barlines: [1, 3] }), bass(line("C3:q E3+G3:q E3+G3:q G2:q D3+B3:q D3+B3:q C3+E3+G3:h."), { timeSignature: "3/4", barlines: [2, 5] }))),
  ],
  "g6-score": [
    soundsLower("clarinet in B♭", "a major 2nd", "Bb4"),
    soundsLower("clarinet in A", "a minor 3rd", "A4"),
    soundsLower("horn in F", "a perfect 5th", "F4"),
  ],
  "g7-score": [
    soundsLower("horn in G", "a perfect 4th", "G4"),
    soundsLower("horn in E", "a minor 6th", "E4"),
    soundsLower("horn in E♭", "a major 6th", "Eb4"),
    soundsLower("horn in D", "a minor 7th", "D4"),
    writtenAndHeard("trumpet", "What a <b>trumpet in D</b> reads, then what it sounds: a major 2nd higher.", "D5"),
    imitated,
  ],
  "g7-modulation": [
    fourParts("From C major to D♭ major, an unrelated key. The chord before the end, A♭-C-E♭-G♭, is V7 of D♭ major. <b>C</b> belongs to the tonic chord of C major too, so one part keeps it while the others move.",
      "E4+G4+C5:h D4+G4+B4:h E4+G4+C5:h Eb4+Gb4+C5:h Db4+F4+Db5:w", "C3:h G2:h C3:h Ab2:h Db3:w"),
  ],
  "g8-score": [imitated],
  "g6-non-chord": [
    example("An <b>unaccented passing note</b> (*) steps between two chord notes, away from the strong beat.",
      twoBars("E4 F4* G4:h", 1, "C3+G3:h C3+G3:h")),
    example("An <b>accented passing note</b> (*) does the same on the strong beat, as the chord changes.",
      twoBars("G4:h F4* E4", 0, "B2+D3:h C3+G3:h")),
    example("<b>Auxiliary notes</b> (*) step away and back. A is in the key, so it is a <b>diatonic auxiliary note</b>. F♯ is not: a <b>chromatic auxiliary note</b>.",
      grand(treble(line("G4 A4* G4:h G4 F#4* G4:h"), { barlines: [1, 2, 4] }), bass(line("C3+E3:h C3+E3:h C3+E3:h C3+E3:h"), { barlines: [0, 1, 2] }))),
    example("An <b>appoggiatura</b> (*): a leap up to C, which is not in chord V, then a step down to B.",
      twoBars("G4:h C5* B4", 0, "C3+E3:h G2+D3:h")),
    example("An <b>anticipation</b> (*): C belongs to chord I, but sounds before it.",
      twoBars("B4:q. C5:8* C5:h", 1, "G2+D3:h C3+E3:h")),
    example("A <b>changing note (échappée)</b> (*): a step up from E, then a leap down to D.",
      twoBars("E4 F4* D4:h", 1, "C3+G3:h B2+G3:h")),
  ],
  "g6-ornaments": [
    ornament(INVERTED_TURN),
    writtenOut("A <b>turn</b> on B in C major takes C and A from the key signature.", { ornament: "turn" }, "C5:16 B4:16 A4:16 B4:16"),
    writtenOut("With a small sharp below it, the lower note is <b>A♯</b>.", { ornament: "turn", ornamentSigns: { below: 1 } }, "C5:16 B4:16 A#4:16 B4:16"),
    writtenOut("A <b>trill</b> goes back and forth for the whole note, and ends on the main note.", { ornament: "trill" }, "B4:32 C5:32 B4:32 C5:32 B4:32 C5:32 B4:16"),
  ],
  "g6-devices": [
    example("<b>Sequence</b>: the figure under 1 comes again a step lower, then lower still, in the same part.",
      tune("E5:q G5:8 F5:8 E5:h D5:q F5:8 E5:8 D5:h C5:q E5:8 D5:8 C5:h", { barlines: [3, 7], beams: [[1, 2], [5, 6], [9, 10]], brackets: [[0, 3, "1"], [4, 7, "2"], [8, 11, "3"]] })),
    playedBy(partLayout.PLAYERS.duet, "<b>Imitation</b>: the lower part copies the upper part a bar later.",
      grand(tune("E5:q G5:8 F5:8 E5:h G5:h E5:h", { barlines: [3], beams: [[1, 2]] }), bass(line("-:w E3:q G3:8 F3:8 E3:h"), { timeSignature: "4/4", barlines: [0], beams: [[2, 3]] }))),
    example("<b>Augmentation</b>: under 2, the notes of 1 are each twice as long. The other way round, it would be <b>diminution</b>.",
      tune("E5:8 F5:8 G5:q E5:h E5:q F5:q G5:h E5:w", { barlines: [3, 6], beams: [[0, 1]], brackets: [[0, 3, "1"], [4, 7, "2"]] })),
    example("<b>Syncopation</b>: each crotchet starts halfway through a beat.",
      tune("G4:8 A4:q B4:q A4:q G4:8 C5:w", { barlines: [4] })),
    fourParts("<b>Tonic pedal</b> in C major: C stays in the bass under every chord.",
      "E4+C5:h F4+C5:h D4+B4:h E4+C5:h F4+C5:h E4+C5:h",
      "C3+G3:h C3+A3:h C3+G3:h C3+G3:h C3+A3:h C3+G3:h"),
    fourParts("<b>Dominant pedal</b> in C major: this time G, the 5th note, stays in the bass.",
      "D4+G4:h E4+G4:h F4+A4:h D4+G4:h E4+G4:h D4+G4:h",
      "G2+B3:h G2+C4:h G2+C4:h G2+B3:h G2+C4:h G2+B3:h"),
    fourParts("<b>Harmonic sequence</b>: the two chords of bar 1 come again lower in bar 2, and lower still in bar 3.",
      "G4+C5:h G4+B4:h E4+A4:h E4+G4:h C4+F4:h C4+E4:h",
      "C4+E4:h G3+D4:h A3+C4:h E3+B3:h F3+A3:h C3+G3:h"),
  ],
  "g6-modulation": [
    example("From C major to its dominant: <b>F♯</b> is the raised 4th, the leading note of G.",
      treble(line("E4 G4 C5 B4 A4 F#4 G4:h"), { timeSignature: "4/4", barlines: [3] })),
    example("From A minor to its dominant, E minor. G♯ is only A minor's raised 7th. <b>D♯</b> is new: the leading note of E.",
      treble(line("A4 G#4 A4 C5 B4 D#4 E4:h"), { timeSignature: "4/4", barlines: [3] })),
    example("From A minor to its relative major, C. Nothing is new, but G♯ gives way to <b>G♮</b>.",
      treble(line("A4 G#4 A4 F4 G4 B4 C5:h"), { timeSignature: "4/4", barlines: [3] })),
  ],
  "g7-chromatic": [
    example("A <b>diminished 7th</b> on the leading note of C minor, resolving to i.",
      treble(above(line("B3+D4+F4+Ab4:h C4+Eb4+G4:h"), ["vii°7", "i"]), inKey("C", "minor"))),
    example("The <b>Neapolitan 6th</b> in C minor: D♭ major with F in the bass. Moving to V, D♭ falls to the leading note, B♮.",
      grand(treble(above(line("F4+Ab4+Db5:h D4+G4+B4:h"), ["♭IIb", "V"]), inKey("C", "minor")), bass(line("F3:h G3:h"), inKey("C", "minor")))),
  ],
  "g7-secondary-sevenths": [
    example("The diatonic 7ths of <b>C major</b>. All but V7 are secondary 7ths.",
      treble(above(DIATONIC_SEVENTHS.map((s) => M.seventh("C", "major", s.degree)), DIATONIC_SEVENTHS.map((s) => s.label)))),
  ],
  "g7-figured-bass": [
    { figures: "4-3", upper: "C5:h~ C5* B4", lower: "C3+E3:h G2+D3~ G2+D3" },
    { figures: "7-6", upper: "C5:h~ C5* B4", lower: "E3+G3:h D3+F3~ D3+F3" },
    { figures: "9-8", upper: "D5:h~ D5* C5", lower: "G2+F3:h C3+E3~ C3+E3" },
  ].map(({ figures, upper, lower }) => example(`<b>${figures}</b>: ${upper[0]} is a note of the first chord. It is held over the next one (*), then falls by step.`,
    twoBars(upper, 0, lower, { figures: [null, ...figures.split("-").map((f) => [f])] }))),
  "g7-devices": [
    example("<b>Inversion</b>: under 2, each rise of 1 is a fall and each fall a rise.",
      tune("G4:q B4:8 A4:8 G4:h G4:q E4:8 F4:8 G4:h", { barlines: [3], beams: [[1, 2], [5, 6]], brackets: [[0, 3, "1"], [4, 7, "2"]] })),
    fourParts("<b>False relation</b>: C is in the soprano in chord 2, then C♯ is in the bass in chord 3.",
      "E4+C5:h E4+C5:h E4+A4:h D4+A4:h D4+B4:h E4+C5:h",
      "C3+G3:h A2+A3:h C#3+G3:h D3+F3:h G2+G3:h C3+G3:h"),
    fourParts("<b>Tierce de Picardie</b> in A minor: the last chord has C♯, so it is A major.",
      "C4+A4:h D4+A4:h C4+A4:h D4+A4:h B3+G#4:h C#4+A4:h",
      "A2+E3:h D3+F3:h A2+E3:h D3+F3:h E3+E3:h A2+E3:h"),
  ],
  "g7-enharmonic": [
    example("<b>C♯ major</b> and <b>D♭ major</b>: each note has another name, and the sound is the same.",
      treble(above(line("C#4+E#4+G#4:h Db4+F4+Ab4:h"), ["C♯", "D♭"]))),
  ],
  "g8-extended-dominants": EXTENDED.slice(1).map(({ number, name }) => {
    const { chord, next } = extendedDominant("C", "major", number);
    const added = { 9: "A, a 9th above G. It falls to G", 11: "C, an 11th above G. It stays for chord I", 13: "E, a 13th above G. It falls to C" }[number];
    return example(`<b>${name}</b> in C major: the top note is ${added}.`, onStaves(M.keySignature("C", "major"), [chord, next]));
  }),
  "g8-aug-sixth": [
    ["Italian", "Ab3+C4+F#4:h", "A♭ up to F♯ is the augmented 6th, with C a major 3rd above the A♭"],
    ["French", "Ab3+C4+D4+F#4:h", "the Italian plus D, an augmented 4th above the A♭"],
    ["German", "Ab3+C4+Eb4+F#4:h", "the Italian plus E♭, a perfect 5th above the A♭"],
  ].map(([name, notes, makes]) => example(`<b>${name} 6th</b> in C: ${makes}.`, treble(line(notes)))),
  "g8-secondary-dominant": [
    example("In C major, <b>V7/V</b> is D7. Its 3rd, F♯, leads up to the G of V.",
      grand(treble(above(line("F#4+C5:h G4+B4:h G4+C5:h"), ["V7/V", "V", "I"])), bass(line("D3+D4:h G3+D4:h C3+E4:h")))),
  ],
};

const api = { EXAMPLES };

export default api;
