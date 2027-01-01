// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* content/micro-lessons.js - one short teaching point per written skill.
 *
 * LESSONS maps a topic id to { objective id: { point, examples, facts } }:
 * `point` (HTML, kept short by core/validate.js) is the rule or method that
 * answers the objective's questions, `examples` the lesson examples
 * (content/lesson-examples.js) that show it, and `facts` what has to be known
 * by heart, as [{ name, meaning, note, spec?, hear? }], or null; `hear` names instruments to play. A name or sign the questions
 * ask for appears in one of the three.
 *
 * Default export: the module's API object.
 *   LESSONS
 *   CLEFS -> clef: { point, letter }: how to know it and find a first note on
 *            it (HTML), and that note's letter
 */
import N from "../notation.js";
import M from "../music.js";
import helpers from "./helpers.js";
import instrumentsData from "./data/instruments.js";
import terminologyGenerators from "./generators/terminology.js";
import shorthand from "./example-shorthand.js";
import staffSound from "../staff-sound.js";
import lessonExamples from "./lesson-examples.js";
import orchestraGenerators from "./generators/orchestra.js";

const { EXAMPLES } = lessonExamples;
const { cap } = helpers;
const { soundOf } = terminologyGenerators;
const { directionFacts, nameFacts, noteFacts } = orchestraGenerators;
const { FAMILY_EXTREMES } = instrumentsData;
const { line, above, treble, bass, inKey, signature, lettered, named, example } = shorthand;

const LEDGER_LINES_ABOVE = example("F on the top line, then the three ledger lines above it.", named("treble", line("F5 A5 C6 E6")));
const LEDGER_LINES_BELOW = example("G on the bottom line, then the three ledger lines below it.", named("bass", line("G2 E2 C2 A1")));

const OCTAVE_LOWER_IN_BASS = example("A tune in the treble clef, then written an octave lower in the bass clef: every letter is kept.",
  lettered({ staves: [treble(line("D4 F4 E4 A4")), bass(line("D3 F3 E3 A3"))] }), staffSound.soundOf(treble(line("D4 F4 E4 A4 D3 F3 E3 A3"))));

// The instruments met by `grade`, a family to an entry.
function families(grade, describe) {
  return instrumentsData.byFamily(grade).map(({ family, list }) => ({ name: cap(family), hear: list.map((i) => i.name), ...describe(family, list) }));
}

// "treble clef: flute, oboe; bass clef: bassoon" for keyOf(instrument) giving the clef.
function grouped(list, keyOf) {
  const groups = new Map();
  for (const i of list) {
    const key = keyOf(i);
    if (key) groups.set(key, [...(groups.get(key) || []), i.name]);
  }
  return [...groups].map(([key, names]) => `${key}: ${names.join(", ")}`).join("; ");
}

const clefsRead = (list) => grouped(list, (i) => (i.staves ? "two staves" : i.clef && `${i.clef} clef`));

const PASSAGE_INSTRUMENTS = families(4, (family, list) => {
  const { highest, lowest } = FAMILY_EXTREMES[family] || {};
  return { meaning: M.andList(list.map((i) => i.name)), note: [highest && `Highest: ${highest}. Lowest: ${lowest}.`, `${cap(clefsRead(list))}.`].filter(Boolean).join(" ") };
});

const ALL_INSTRUMENTS = families(5, (family, list) => ({
  meaning: family === "percussion"
    ? `Struck or shaken. ${cap(grouped(list, (i) => `${i.pitch} pitch`))}`
    : cap(grouped(list, soundOf)),
  note: [
    clefsRead(list),
    grouped(list, (i) => i.upper && `${i.upper} clef for high notes`),
    grouped(list, (i) => i.transposes && "transposing"),
  ].filter(Boolean).map((t) => `${cap(t)}.`).join(" "),
}));

const sign = (name) => `${N.glyphBeside(name)} <b>${name}</b>`;

// topic id -> objective id -> [point, examples, facts]. Examples are one or a
// list, each an index into the topic's own or one written here. The first is the
// one shown beside a practice question.
const BY_TOPIC = {
  "g1-notes": {
    "notation.note.construct": ["Start from the line the clef marks: the treble clef curls round <b>G</b>, and the bass clef's dots sit either side of <b>F</b>. Then move one letter for each line or space.", [0, 1]],
    "notation.note.read": ["Find the clef's own note first: <b>G</b> on the treble clef's second line up, <b>F</b> on the bass clef's fourth. Count from it, one letter for each line or space.", [0, 1]],
    "notation.accidentals.read": ["A sharp, flat or natural lasts until the next bar line, for every later note on that same line or space. The bar line cancels it.", 2],
    "notation.accidentals.construct": ["The sign goes just before the notehead, on the same line or space. A <b>sharp</b> raises the note a semitone, a <b>flat</b> lowers it, and a <b>natural</b> cancels either one.", 2],
  },
  "g1-rhythm": {
    "rhythm.note-values.g1": ["Each value is half the one before: semibreve, minim, crotchet, quaver, semiquaver. Going down a step doubles how many fit. A dot adds half the value again. A <b>tie</b> joins two notes of one pitch, so add their lengths together.", [0, 1, 2, 3, 5]],
    "intervals.tone-semitone": ["A <b>semitone</b> is the very next key on the piano, black or white. A <b>tone</b> is two semitones. E to F and B to C have no black key between them.", 4],
  },
  "g1-keys": {
    "keys.signature.g1": ["A <b>key signature</b> at the start of the staff changes every note of its letters, high or low. Learn four: <b>C major</b> has none, <b>G major</b> F♯, <b>D major</b> F♯ and C♯, <b>F major</b> B♭. A tune usually ends on its key note.", [1, 0, 2]],
    "intervals.number.g1": ["Count the letter names, with the lower note as <b>1</b>. D up to G is D-E-F-G, so it is a 4th. An 8th is called an <b>octave</b>.", EXAMPLES["g2-intervals"][0]],
    "keys.degree-number.g1": ["Call the key note <b>1</b> and count up the scale, one number for each letter, until you reach the note.", [0, 1, 2]],
    "keys.scale.construct.major.g1": ["Going up, a major scale steps <b>tone, tone, semitone, tone, tone, tone, semitone</b>. The semitones fall between degrees 3-4 and 7-8. Coming down has the same notes in reverse.", 2],
    "intervals.number.construct.g1": ["Count the key note as <b>1</b> and go up one letter at a time to the number asked for. Then give that note its sharp or flat from the key.", EXAMPLES["g2-intervals"][0]],
    "keys.scale.check.g1": ["Test each step in turn. A major scale has its semitones only between degrees 3-4 and 7-8, and every letter from key note to key note is used once.", 2],
  },
  "g1-time": {
    "rhythm.time-signature.simple.g1": ["The <b>top</b> number says how many beats are in a bar. The <b>bottom</b> number says what kind: 4 means crotchets.", 0],
    "rhythm.bar-completion.g1": ["Add up what is written, in crotchet beats, and take it from the top number. What is left is the length of the missing note or rest.", 0],
    "rhythm.bar-completion.construct.g1": ["Work out how many beats are still empty, then fill them with any values that add up to exactly that.", 0],
    "rhythm.barlines.g1": ["Count the notes in beats. Each time you reach the top number, draw a bar line and start again from 1.", 0],
    "rhythm.beaming.g1": ["A beam shows the beat. Join quavers and semiquavers that share a crotchet beat, then start a new beam. Quavers alone may also share one beam across two beats, or all of 3/4, but never across the middle of 4/4.",
      example("Each crotchet beat has its own beam.",
        treble(above(line("G4:8 A4:8 B4:16 A4:16 G4:8 B4:q"), [1, null, 2, null, null, 3]), { timeSignature: "3/4", beams: [[0, 1], [2, 4]] }))],
  },
  "g1-stems": {
    "notation.stem-direction.g1": ["Stems go <b>down</b> from notes above the middle line and <b>up</b> from notes below it. Under a beam, find the note <b>furthest</b> from the middle line: every stem in the group goes the way that note's would.", [2, 0, 1]],
  },
  "g1-whole-bar-rest": {
    "rhythm.whole-bar-rest.g1": ["A <b>semibreve rest</b> alone in a bar means the whole bar is silent, however many beats the bar has.", 0],
    "rhythm.whole-bar-rest.construct.g1": ["For a silent bar, always write a <b>semibreve rest</b>, even in 2/4 or 3/4 where the bar is shorter than a semibreve.", 0],
  },
  "g1-triad": {
    "harmony.tonic-triad.construct.g1": ["Take the 1st, 3rd and 5th notes of the scale and stack them: all three on lines, or all three in spaces. Then add any sharp or flat the key needs.", 0],
    "harmony.tonic-triad.identify.g1": ["Start on the key note and take every other note of its scale: <b>1, 3, 5</b>. Remember the key signature's sharps or flats.", 0],
  },
  "g1-terms": {
    "terminology.terms.g1": ["Sort each word first: does it set a <b>speed</b> (<i>adagio, allegro</i>), <b>change</b> the speed (<i>rit., accel.</i>), set how <b>loud</b> it is, or say how to <b>touch</b> the notes?"],
    "terminology.signs.g1": [`Look at where the sign sits. A dot above or below a note is ${sign("staccato")}; a sideways wedge is an ${sign("accent")}. A curve between two notes of the same pitch is a <b>tie</b>; over different pitches it is a <b>slur</b>.`, EXAMPLES["g1-melody"][0]],
  },
  "g1-melody": {
    "analysis.extract.g1": ["First check the <b>clef</b>, the <b>key signature</b> and the <b>time signature</b>. Count bars from the start. A <b>phrase</b> is a few bars that belong together, like a line of a song. Eight bars often make two phrases of four.", 0],
  },

  "g2-keys": {
    "keys.signature.major.g2": ["Three new major keys: <b>A</b> has F♯ C♯ G♯, <b>B♭</b> has B♭ E♭, and <b>E♭</b> has B♭ E♭ A♭. With two or more flats, the second-to-last flat names the key.", [0, 1, 2]],
    "keys.signature.minor.g2": ["In a <b>minor key</b> the 3rd note is a semitone lower than in the major key on the same key note. It shares a signature with the major starting on that 3rd note: A minor with C, E minor with G, D minor with F.", [3, 4]],
    "keys.relative.g2": ["Relative keys share a key signature. From the major, go to the <b>6th</b> note of its scale; from the minor, to the <b>3rd</b>. A tune in the minor raises its 7th and ends on the minor key note.", [3, 4]],
    "keys.degree-number.g2": ["Count up from the key note as <b>1</b>, in minor keys as well as major. A raised 7th is still the 7th. The clef and octave make no difference.", [0, 1, 2, 3, 4]],
    "keys.scale.construct.harmonic-minor.g2": ["Start with the notes of the key signature, then <b>raise the 7th</b> by a semitone. It stays raised going up and coming down.", 3],
    "keys.scale.check.g2": ["Write the key signature's sharps or flats beside the scale first. A harmonic minor scale also raises the 7th, going up and coming down. Then compare note by note.", 0],
  },
  "g2-time": {
    "rhythm.time-signature.simple.g2": ["The bottom number names the beat: <b>2</b> is a minim, <b>4</b> a crotchet, <b>8</b> a quaver. The top number still counts the beats.", 0],
    "rhythm.tuplet.triplet": ["A <b>triplet</b> is three equal notes in the time of two. Three triplet quavers last as long as two ordinary quavers: one crotchet. A rest can stand for any of the three.", [1, 2]],
    "rhythm.barlines.g2": ["Read the bottom number first, then count in that beat: minims when it is 2, quavers when it is 8. Draw a bar line each time the bar is full.", 0],
    "rhythm.beaming.g2": ["The quavers of one <b>minim beat</b> share a beam in 2/2, 3/2 and 4/2. Start a new beam with each beat. A bar of <b>3/8</b> is so short that its quavers and semiquavers all share one beam.",
      [example("2/2: each minim beat has its own beam.",
        treble(above(line("G4:q A4:8 B4:8 C5:8 B4:8 A4:8 G4:8"), [1, null, null, 2]), { timeSignature: "2/2", beams: [[1, 2], [3, 6]] })),
      example("3/8: one beam for the whole bar.",
        treble(above(line("G4:8 A4:16 B4:16 A4:8"), [1, 2, null, 3]), { timeSignature: "3/8", beams: [[0, 3]] }))]],
    "rhythm.bar-completion.construct.g2": ["Finish the beat the notes stop in, then give each silent beat <b>its own rest</b>. In 4/2, as in 4/4, one rest may cover beats 3 and 4, but no rest crosses the middle of the bar.",
      example("3/2: a crotchet rest finishes beat 1. Beats 2 and 3 then have a minim rest each, not one semibreve rest.",
        treble(above(line("A4 -:q -:h -:h"), [1, null, 2, 3]), { timeSignature: "3/2" }))],
    "rhythm.tuplet.construct.triplet": ["Find three equal notes, or notes and rests, in a bar that is too long. Marked with a <b>3</b>, they take the time of two.", 1],
  },
  "g2-intervals": {
    "intervals.number.g2": ["Count letter names, starting with the lower note as <b>1</b>. Ignore sharps and flats: they never change the number.", 0],
    "intervals.number.construct.g2": ["Count up from the key note to the number asked for, then use the key's own sharp or flat. In a minor key the 7th is raised.", 0],
  },
  "g2-rhythm": {
    "rhythm.note-values.g2": ["A dot adds half the value again, so a dotted note or rest holds <b>three</b> of the next value down. Rewritten in notes half as long, a bar of 2/2 becomes 2/4.", [0, 1]],
  },
  "g2-ledger-lines": {
    "notation.ledger-lines.read.g2": ["Carry on from the edge of the staff, one letter for each line or space. The ledger lines below the treble staff are <b>C, A</b>; above it <b>A, C</b>. Above the bass staff they are <b>C, E</b>; below it <b>E, C</b>.", [0, 1]],
    "notation.ledger-lines.construct.g2": ["Step away from the staff one letter at a time, counting both the ledger lines and the spaces between them.", [0, 1]],
  },
  "g2-same-pitch": {
    "notation.rewrite.same-pitch.g2": ["Use <b>middle C</b> as the hinge: one ledger line below the treble staff, one above the bass staff. Place each note the same distance from it in the new clef.", 0],
  },
  "g2-triad": {
    "harmony.tonic-triad.construct.g2": ["Stack notes 1, 3 and 5 of the scale and follow the key signature. In a minor key the 3rd is a semitone lower than in the major key on the same note.", 0],
    "harmony.tonic-triad.identify.g2": ["Take notes <b>1, 3 and 5</b> of the key. Major and minor keys on the same note share the 1st and 5th; only the 3rd differs.", 0],
  },
  "g2-terms": {
    "terminology.terms.g2": ["Learn the small words and you can read whole phrases: <i>molto</i> very, <i>poco</i> a little, <i>più</i> more, <i>meno</i> less, <i>con</i> with, <i>senza</i> without."],
    "terminology.signs.g2": [`Compare the touch marks: a line (${sign("tenuto")}) means full length, a small wedge (${sign("staccatissimo")}) very short, and dots under a slur (<b>semi-staccato</b>) gently detached.`],
  },
  "g2-melody": {
    "analysis.extract.g2": ["A key signature now fits two keys. Look for a raised 7th: if that accidental is there, and the tune ends on the minor key note, the key is <b>minor</b>.", 0],
  },

  "g3-melodic": {
    "keys.scale.construct.minor.g3": ["<b>Harmonic</b>: raise the 7th, up and down. <b>Melodic</b>: raise the 6th and 7th going up, then go back to the key signature coming down.", [1, 2, 3]],
    "keys.minor-scale.melodic-descending": ["Check only the 6th and 7th. Going up, both are raised a semitone. Coming down, neither is: the notes match the key signature.", [2, 3]],
    "keys.minor-scale.forms": ["Look at the 6th and 7th. Only the 7th raised is <b>harmonic</b>, in both directions. The <b>melodic</b> raises both going up and neither coming down. Anything else is neither form.", [0, 1, 2]],
  },
  "g3-keys": {
    "keys.signature.major.g3": ["With sharps, the key note is a semitone above the last sharp. With two or more flats, it is the second-to-last flat.", [0, 1]],
    "keys.signature.minor.g3": ["Go up a <b>minor 3rd</b> (three semitones, three letters) to the relative major, and use its signature.",
      example("<b>F♯ minor</b> takes the three sharps of A major, a minor 3rd above.", treble(line("F#4 A4"), inKey("A", "major")))],
    "keys.degree-number.g3": ["Count up from the key note as <b>1</b>. In a minor key, a raised 6th or 7th keeps its number.", [0, 1]],
    "harmony.tonic-triad.identify.g3": ["Take notes <b>1, 3 and 5</b> of the scale, with the key signature's sharps or flats. The raised 7th never affects the tonic triad.", EXAMPLES["g2-triad"][0]],
    "harmony.tonic-triad.construct.g3": ["Stack notes 1, 3 and 5, then check each one against the key signature. A major triad has 4 semitones from root to 3rd; a minor one has 3.", EXAMPLES["g2-triad"][0]],
    "keys.signature.construct.g3": ["Always write the signs in this order: sharps <b>F C G D A E B</b>, flats <b>B E A D G C F</b>. Work out how many the key has, then stop there.",
      [example("Three sharps, in order, in both clefs: <b>A major</b> or <b>F♯ minor</b>.", signature("A", ["treble", "bass"]), null),
        example("Three flats, in order, in both clefs: <b>E♭ major</b> or <b>C minor</b>.", signature("Eb", ["treble", "bass"]), null)]],
    "keys.scale.check.g3": ["Start from the key signature. Harmonic minor raises the 7th both ways. Melodic minor raises the 6th and 7th going up, and coming down keeps the key signature's own notes.", EXAMPLES["g3-melodic"].slice(2)],
  },
  "g3-compound": {
    "rhythm.metre.simple-compound": ["If the top number is <b>6, 9 or 12</b>, the time is <b>compound</b>: divide it by 3 to get the beats. Two beats are duple, three triple, four quadruple.", [1, 0]],
    "rhythm.barlines.g3": ["Count in <b>dotted crotchets</b>, each worth three quavers. 6/8 has two in a bar, 9/8 three and 12/8 four.", 1],
    "rhythm.beaming.g3": ["Beam in groups worth <b>three quavers</b>, one group for each dotted-crotchet beat. Never beam across from one beat into the next.", 1],
    "rhythm.bar-completion.construct.g3": ["Finish the beat the notes stop in with quaver rests. Then give each silent beat a <b>dotted crotchet rest</b>. No rest starts partway through one beat and runs on into the next.",
      example("6/8: two quaver rests finish beat 1, and a dotted crotchet rest fills beat 2. A minim rest and a quaver rest would hide beat 2.",
        treble(above(line("A4:8 -:8 -:8 -:q."), [1, null, null, 2]), { timeSignature: "6/8" }))],
  },
  "g3-upbeat": {
    "rhythm.upbeat.barlines.g3": ["Leave the upbeat out of the count. Start from <b>1</b> just after the first bar line, and draw a line each time a bar is full.", 0],
    "rhythm.upbeat.complete.g3": ["The upbeat and the last bar together make <b>one whole bar</b>. Take the upbeat's length from a full bar to find how long the last bar should be. No rest may hide where a beat starts.", 0],
  },
  "g3-quality": {
    "intervals.quality.construct.g3": ["Count letters to find the upper note. Above any key note the 2nd is major, and the 4th, 5th and octave are perfect. A <b>minor key signature</b> gives a minor 3rd, 6th and 7th. A major one is a semitone wider.", [0, 1]],
    "intervals.quality.identify.g3": ["Number first, by counting letters. Above any key note the 2nd is major, and the 4th, 5th and octave are perfect. A 3rd, 6th or 7th is minor if it is what the <b>minor key signature</b> gives, and major if a semitone wider.", [1, 0]],
  },
  "g3-notation": {
    "rhythm.note-values.demisemiquaver": ["A <b>demisemiquaver</b> has three tails or beams and lasts half a semiquaver. Eight of them fill a crotchet, and three last as long as a <b>dotted semiquaver</b>. Their rests last just as long. A triplet of demisemiquavers lasts one semiquaver.", [0, 2, 3]],
    "rhythm.note-values.construct.g3": ["Add up the other notes and rests, and take that from the whole bar. Counting in demisemiquavers, eight to a crotchet, avoids fractions.", 0],
    "notation.transpose.octave": ["Compare the first note of each version against <b>middle C</b> to see whether it moved, and by how many octaves. Then check that every letter matches.", 1],
    "notation.rewrite.octave.g3": ["Every letter name and accidental stays the same; only the octave changes. Find <b>middle C</b> in both clefs to place the first note, then follow the tune's steps and leaps.", OCTAVE_LOWER_IN_BASS],
    "notation.ledger-lines.read.g3": ["Ledger lines go up or down <b>two letters</b> at a time. Above the treble staff they are A, C, E; below the bass staff they are E, C, A.", [LEDGER_LINES_ABOVE, LEDGER_LINES_BELOW]],
    "notation.ledger-lines.construct.g3": ["Start from the staff's outside line and count two letters for each ledger line, or one letter for each line or space.", [LEDGER_LINES_ABOVE, LEDGER_LINES_BELOW]],
  },
  "g3-terms": {
    "terminology.terms.g3": ["Most new words describe <b>character</b>, and many look like English: <i>energico</i>, <i>animato</i>, <i>tranquillo</i>. Watch the ones that don't: <i>pesante</i> is heavy, <i>leggiero</i> light and <i>subito</i> sudden."],
  },
  "g3-melody": {
    "analysis.extract.g3": ["In 6/8, 9/8 and 12/8, count <b>dotted-crotchet</b> beats, not quavers. When you name an interval, give its type as well as its number.", 0],
  },

  "g4-degree-names": {
    "keys.scale-degree.names": ["From 1 to 7: <b>tonic, supertonic, mediant, subdominant, dominant, submediant, leading note</b>. Find the degree's number first, then its name.", [0, 1]],
  },
  "g4-intervals": {
    "intervals.quality.construct.g4": ["Find the letter by counting, then adjust it. <b>Augmented</b> is a semitone larger than major or perfect; <b>diminished</b> is a semitone smaller than minor or perfect.", 0],
    "intervals.quality.identify.g4": ["Count letters for the number, then semitones for the quality. A semitone wider than major or perfect is <b>augmented</b>; a semitone narrower than minor or perfect is <b>diminished</b>.", [2, 1]],
  },
  "g4-key-signatures": {
    "keys.signature.g4": ["New here are five sharps, <b>B major and G♯ minor</b>, and five flats, <b>D♭ major and B♭ minor</b>. The minor key note is always a minor 3rd below the major one.", [0, 1]],
    "keys.signature.construct.g4": ["For a minor key, go up a minor 3rd to its relative major first. Then write the signs in order: sharps <b>F C G D A</b>, flats <b>B E A D G</b>. The alto clef has the treble clef's zigzag, a little lower.",
      [example("Four sharps, in order, in the alto, treble and bass clefs: <b>E major</b> or <b>C♯ minor</b>.", signature("E", ["alto", "treble", "bass"]), null),
        example("Four flats, in the same clefs: <b>A♭ major</b> or <b>F minor</b>.", signature("Ab", ["alto", "treble", "bass"]), null)]],
    "keys.scale.check.g4": [`Start from the key signature, then raise what the minor form asks for. Raising a note that is already sharp gives a double sharp ${N.glyphBeside("double sharp")}; raising a flat gives a natural.`, 1],
  },
  "g4-alto-clef": {
    "notation.clef.alto": ["The middle of the alto clef points to <b>middle C</b>, on the middle line. Count up or down from there, one letter for each line or space.", 0],
    "notation.note.construct.alto": ["Start on the middle line, <b>middle C</b>. The space above it is D and the space below it is B.", 0],
    "notation.rewrite.clef.g4": ["Work from <b>middle C</b>: the middle line in the alto clef, one ledger line below the treble staff and one above the bass staff. Check whether the question also moves the tune an octave.", 0],
  },
  "g4-double-acc": {
    "notation.enharmonic.double-accidentals": [`A double sharp ${N.glyphBeside("double sharp")} raises a note <b>two</b> semitones and a double flat ${N.glyphBeside("double flat")} lowers it two. Work out which piano key you land on, then find its other name.`, 0],
    "notation.enharmonic.construct": ["Keep the same piano key but move to a neighbouring <b>letter</b>, then choose the accidental that brings it back to the same pitch.", 0],
    "notation.accidentals.cancel-double": ["A double sharp or double flat lasts to the bar line, so the same note again needs no sign. To change it, write <b>one</b> sign: a sharp, flat or natural. After the bar line, the key signature applies again.", 1],
  },
  "g4-time": {
    "rhythm.note-values.breve": ["A <b>breve</b> lasts two semibreves, so it holds twice as many of any value as a semibreve does. Its rest is a solid block that fills a whole space.", [2, 3]],
    "rhythm.note-values.double-dotted": ["The first dot adds half the note and the second adds half of <i>that</i>. A double-dotted minim is a minim, a crotchet and a quaver. Rests take dots in the same way.", [1, 4]],
    "rhythm.tuplet.duplet": ["A <b>duplet</b> is two equal notes in the time of three, so it belongs in compound time.", 0],
    "rhythm.metre.simple-compound.g4": ["Look only at the top number. <b>2, 3 or 4</b> is simple. <b>6, 9 or 12</b> is compound: divide by 3 for the beats. The bottom number doesn't change this. To rewrite simple time as compound, dot every beat: 2/4 becomes 6/8.", EXAMPLES["g3-compound"][1]],
    "rhythm.barlines.g4": ["In compound time the bottom number sets the beat: over 4 it is a dotted <b>minim</b>, over 8 a dotted <b>crotchet</b>, over 16 a dotted <b>quaver</b>.", EXAMPLES["g3-compound"][1]],
    "rhythm.beaming.g4": ["Find the beat, then beam within it: a <b>dotted quaver</b> in 6/16, 9/16 and 12/16, a <b>dotted minim</b> in 6/4 and 9/4. In <b>4/8</b> a beam joins the notes of two beats, one beam for each half of the bar.",
      [example("6/16: two dotted-quaver beats, each with its own beam.",
        treble(above(line("G4:16 A4:16 B4:16 C5:8 A4:16"), [1, null, null, 2]), { timeSignature: "6/16", beams: [[0, 2], [3, 4]] })),
      example("4/8: a beam for each half of the bar.",
        treble(above(line("G4:8 A4:8 B4:16 A4:16 G4:8"), [1, 2, 3, null, 4]), { timeSignature: "4/8", beams: [[0, 1], [2, 4]] }))]],
    "rhythm.tuplet.construct.duplet": ["Look for a dotted beat that holds only two equal notes where three would fit. Mark those two with a <b>2</b>.", 0],
    "rhythm.note-values.construct.g4": ["Add up everything else in the bar, and what is left is the missing value. Seven eighths of the next value up means a <b>double-dotted</b> note.", 1],
  },
  "g4-triads": {
    "harmony.primary-triads.function": ["Find the root, the bottom note when the triad is stacked in 3rds, and count it from the key note: <b>1</b> is tonic, <b>4</b> subdominant, <b>5</b> dominant. In a passage, gather the notes of both hands first.", [0, 2]],
    "harmony.primary-triads.construct": ["Build a 3rd and a 5th on degree 1, 4 or 5, giving each note its sharp or flat in the key. In a minor key, raise the 3rd of the <b>dominant</b> triad: it is the leading note.", 1],
  },
  "g4-ornaments": {
    "terminology.ornaments.sound": [`${sign("trill")}: rapid alternation with the note above. ${sign("upper mordent")}: one alternation with it. ${sign("lower mordent")}: with the note below. ${sign("turn")}: above, main, below, main. ${sign("acciaccatura")}: crushed in quickly. ${sign("appoggiatura")}: leaning, taking some of the main note. ${sign("grace notes")}: a quick group.`, 1],
  },
  "g4-chromatic": {
    "keys.scale.chromatic": ["Check three things: every step is a <b>semitone</b>, every line and space in turn has <b>one or two</b> notes, and no pitch is written twice in a row under two names.", 0],
    "keys.scale.chromatic.construct": ["Move by a semitone each time. Put one or two notes on every line and space in turn, missing none out. Finish on the same spelling you started with.", 0],
  },
  "g4-terms": {
    "terminology.terms.g4": ["Strings bring new pairs: <i>pizzicato</i> is plucked and <i>arco</i> bowed; <i>con sordino</i> is with the mute and <i>senza</i> without. French appears too: <i>vite</i> is quick, <i>lent</i> slow."],
    "terminology.signs.g4": [`Two bowing signs are new: a narrow V is an ${sign("up bow")} and a square bracket open at the bottom is a ${sign("down bow")}. For a curve, compare pitches: the same is a <b>tie</b>, different a <b>slur</b>.`, EXAMPLES["g1-melody"][0]],
  },
  "g4-instruments": {
    "terminology.instruments.passage": ["Place the instrument in its family: <b>strings, woodwind, brass or percussion</b>. Within a family, larger instruments sound lower. Most read the treble or bass clef, whichever fits their notes, but the viola reads the <b>alto clef</b>.", [], PASSAGE_INSTRUMENTS],
    "terminology.instruments.percussion": ["Ask whether you could play a tune on it. <b>Timpani</b> are tuned to notes, so their pitch is definite. A side drum, bass drum or cymbals cannot be, so theirs is indefinite."],
  },
  "g4-passage": {
    "analysis.extract.g4": ["Check the clef first, as it may be the <b>alto clef</b>. To count something, such as every perfect 4th, go through the notes pair by pair.", 0],
  },

  "g5-key-id": {
    "keys.identify.g5": ["Six sharps is <b>F♯ major or D♯ minor</b>; six flats is <b>G♭ major or E♭ minor</b>. For any minor key, use the major key a minor 3rd above.", [0, 1]],
    "keys.signature.construct.g5": ["Work out the number of signs, going through the relative major for a minor key. Then write them in order: <b>F C G D A E</b> or <b>B E A D G C</b>. In the <b>tenor clef</b>, sharps start low, on the second line up.",
      [example("Five sharps: <b>B major</b> or <b>G♯ minor</b>. In the tenor clef, at the top, they go up a 5th and down a 4th by turns. The alto clef below it has the usual zigzag.", signature("B", ["tenor", "alto"]), null),
        example("Five flats: <b>D♭ major</b> or <b>B♭ minor</b>. Their zigzag is the same in every clef, the tenor included.", signature("Db", ["tenor", "alto"]), null)]],
    "keys.scale.check.g5": ["With no clef given, try each one. Work out the lowest three notes: in a minor scale they go up by a tone and then a semitone. Then check the 6th and 7th.", 0],
  },
  "g5-intervals": {
    "intervals.quality.g5": ["Read the key signature first. Count letters for the number, ignoring accidentals. Then compare the upper note with the lower note's <b>major scale</b>, a semitone at a time. Above C♯, D♯ or G♯, lower both notes a semitone first: the interval stays the same.", 0],
    "intervals.inversion": ["The two numbers add up to <b>9</b>. Major swaps with minor and augmented with diminished, while perfect stays perfect.", 1],
    "intervals.compound": ["Bring the upper note down an octave and name that interval. Then put <b>compound</b> in front, or add <b>7</b> to its number: a compound major 3rd is a major 10th.", 0],
    "intervals.construct.g5": ["For an interval above an octave, take 7 from the number and find the smaller interval. Move that note up an octave, keeping its accidental.", 0],
  },
  "g5-chords": {
    "harmony.dominant-seventh.construct": ["Start on the <b>5th</b> degree and stack 3rds: a major triad, then a minor 7th above the root. In G major that is D-F♯-A-C.",
      example("V7 of G major: D-F♯-A-C.", treble(line("D4+F#4+A4+C5:h")))],
    "harmony.chord.function-inversion": ["Gather the notes of both hands. Stack them in 3rds to find the <b>root</b>, and number it from the key note: <b>I, II, IV or V</b>. Lowest note: the root is <b>a</b>, the 3rd <b>b</b> (first inversion), the 5th <b>c</b> (second inversion).", [3, 5]],
    "harmony.cadence.identify": ["Look at the last chord. If it is V, the cadence is <b>imperfect</b>. If it is I, look one back: V makes it <b>perfect</b>, IV <b>plagal</b>. In four parts, the lowest notes give you the roots.", [0, 4]],
    "harmony.cadence.choose-chords": ["Find chords that contain each melody note, then pick a pair that makes a real cadence: <b>V-I</b>, <b>IV-I</b>, or something that ends on <b>V</b>.", [1, 2]],
    "harmony.cadence.chords-for-melody": ["Find the chord that has a group's main notes. A <b>passing note</b>, a step between two of them, need not belong. Where two chords fit, take the one that makes a cadence. The chord before V is often <b>II</b> or <b>IV</b>.", [
      example("In C major, B and D belong to <b>V</b>. The C between them is a passing note.",
        treble(line("F4:q A4:q B4:8 C5:8 D5:q C5:w"), { timeSignature: "4/4", barlines: [4], beams: [[2, 3]], brackets: [[0, 1, "IV"], [2, 4, "V"], [5, 5, "I"]] })),
      example("F and A are in both <b>II</b> and <b>IV</b>. A D as well leaves only <b>II</b>.",
        treble(line("F4:q A4:q D4:8 F4:8 A4:q"), { timeSignature: "4/4", beams: [[2, 3]], brackets: [[0, 1, "II or IV"], [2, 4, "II"]] }))]],
    "harmony.cadence.interrupted": ["An <b>interrupted</b> cadence sets off like a perfect one, on V, but lands on <b>VI</b> instead of I.",
      example("<b>Interrupted</b> cadence in C major: V to VI.", treble(above(line("G4+B4+D5:h A4+C5+E5:h"), ["V", "VI"])))],
    "harmony.chord.construct-inversion": ["Spell the triad first: root, 3rd, 5th, with the key's sharps or flats and a raised 3rd in a minor key's <b>V</b>. Then choose the lowest note: the root for <b>a</b>, the 3rd for <b>b</b>, the 5th for <b>c</b>.", 3],
  },
  "g5-ornaments": {
    "terminology.ornaments.sign": [`Up from the main note and back is an ${sign("upper mordent")}, down and back a ${sign("lower mordent")}. Above, main, below, main is a ${sign("turn")}; many alternations, a ${sign("trill")}. One note first: very short, an ${sign("acciaccatura")}; longer, an ${sign("appoggiatura")}. Two, ${sign("grace notes")}.`, [0, 1]],
  },
  "g5-clefs": {
    "notation.clefs.four": ["The alto and tenor clefs are the same sign, centred on <b>middle C</b>: the middle line in the alto clef, the <b>fourth line up</b> in the tenor clef. Count from there.", [2, 1, 0, 3]],
    "notation.clefs.octave-rewrite": ["Take one note from each version and find its distance from <b>middle C</b>. Equal distances mean the same pitch; otherwise count the octaves between them.", 2],
    "notation.rewrite.clef.g5": ["Find <b>middle C</b> in both clefs: in the tenor clef it is the fourth line up. Place the first note from there, then follow the tune's steps and leaps.", 2],
  },
  "g5-transposition": {
    "notation.transpose.instrument": ["These instruments sound <b>lower</b> than written, so write <b>higher</b>: a major 2nd for B♭, a minor 3rd for A, a perfect 5th for F.", 0],
    "notation.transpose.interval": ["Count letters to the new note first, then choose the accidental that makes the interval the right quality.",
      example("G up a <b>minor 3rd</b>: three letters, G-A-B, then B♭ for three semitones.", treble(line("G4:h Bb4:h")))],
    "notation.transpose.melody": ["Decide the direction: concert pitch to written goes <b>up</b>, written to concert goes <b>down</b>. Move every note by the same interval. The new key signature covers most sharps and flats; a note outside the key still needs its own sign.", 0],
  },
  "g5-terms": {
    "terminology.terms.g5": ["Three words for dying away look different but nearly match: <i>morendo, smorzando, perdendosi</i>. In German, <i>langsam</i> is slow, <i>schnell</i> fast and <i>ruhig</i> calm. <i>Una corda</i> means the soft pedal."],
    "terminology.signs.g5": [`Two piano signs are new. A wavy line ${N.glyphBeside("arpeggio")} beside a chord <b>spreads</b> it from the bottom note up, and a bracket after ${N.glyphBeside("pedal")} under the staff shows how long to hold the <b>sustaining pedal</b>.`],
  },
  "g5-instruments": {
    "terminology.instruments-voices": ["Ask what vibrates: a string, a reed or air across a hole (<b>woodwind</b>), the player's lips (<b>brass</b>), or something struck or shaken (<b>percussion</b>). Voices from the top: soprano, mezzo-soprano, alto, tenor, baritone, bass.", [], ALL_INSTRUMENTS],
  },
  "g5-irregular": {
    "rhythm.metre.irregular": ["A top number of <b>5 or 7</b> won't divide into equal twos or threes, so the bar falls into unequal groups. The bottom number still names the note you count.", 0],
    "rhythm.tuplet.irregular": ["<b>Five</b> (quintuplet) or <b>six</b> (sextuplet) notes take the time of <b>four</b> of the same value. So five or six semiquavers last one crotchet.", 1],
    "rhythm.barlines.g5": ["Count every beat, five or seven to a bar, in the value the bottom number names. The groups inside may be uneven, but each bar has the same total.", 0],
    "rhythm.beaming.g5": ["In 5/8 and 7/8, beam in groups of <b>2 and 3</b> quavers that add up to the bar. In 5/4, 7/4 and regular time, beam by the beat as usual.", 0],
    "rhythm.tuplet.construct.irregular": ["Find the beat with five or six equal notes where four would fit, and mark the whole group with its number.", 1],
  },
  "g5-passage": {
    "analysis.extract.g5": ["On two staves, notes lined up vertically sound together. Read each hand in its own clef, and expect intervals between the hands to be wider than an octave.", 0],
  },

  "g6-triads": {
    "harmony.chord.function-inversion.g6": ["Stack the notes in 3rds and number the <b>root</b>. Then check the quality: capitals are major, small letters minor, <b>°</b> diminished and <b>+</b> augmented. In a minor key the 6th and 7th may be raised or not, so look for signs.", [0, 1, 2, 3, 4, 5]],
  },
  "g6-figured-bass": {
    "harmony.figured-bass.positions": ["Figures count up from the <b>bass</b>. Triads: 5/3 root position, 6 first inversion, 6/4 second. Sevenths: 7, then 6/5, 4/3 and 4/2 for first, second and third inversion.", [0, 1]],
    "harmony.dominant-seventh.positions": ["V7 has four notes, so four positions: <b>7</b> has the root in the bass, <b>6/5</b> the 3rd (V7b), <b>4/3</b> the 5th (V7c) and <b>4/2</b> the 7th (V7d). In a minor key, the leading note above the bass needs a sign.", 1],
    "harmony.figured-bass.in-key": ["No figure means a 3rd and a 5th above the bass, <b>6</b> a 3rd and a 6th. Each note follows the key signature unless it has a sign. A sign after a number (6♯) changes that note. A sign <b>on its own</b> changes the <b>3rd</b>.", 2],
  },
  "g6-chords": {
    "harmony.dominant-seventh.identify": ["If two notes sit a step apart, the upper is the <b>root</b> and the lower the <b>7th</b>; if none do, the chord is in root position. Then see which chord note is in the bass.", [EXAMPLES["g6-figured-bass"][1], 0]],
    "harmony.supertonic-seventh.identify": ["Stack 3rds on degree <b>2</b>. The root in the bass is figured <b>7</b>; the 3rd in the bass is <b>6/5</b>, the first inversion (ii7b). In a minor key the chord is half-diminished, written <b>iiø7</b>.", 1],
  },
  "g6-cadences": {
    "harmony.cadence.identify.g6": ["If the last chord is V, the cadence is <b>imperfect</b>. V to I is <b>perfect</b>, IV to I <b>plagal</b> and V to vi <b>interrupted</b>. In a minor key these are V to i, iv to i and V to VI, with a raised leading note.", [0, 1]],
    "harmony.cadence.six-four": ["When the dominant stays in the bass, look above it. A 6th and 4th falling to a 5th and 3rd are chords <b>Ic - V</b>, the <b>cadential 6/4</b>. In a minor key the 3rd of V is raised, so its figure has a sign.", [2, 3]],
  },
  "g6-part-writing": {
    "harmony.four-part.faults": ["Check each chord: no <b>leading note doubled</b>, no crossing, upper parts within an <b>octave</b>. Then follow each pair: a <b>perfect 5th</b> must not move to another, nor an <b>octave</b>. The <b>leading note</b> should rise, and no part move by an <b>augmented 2nd</b>.", [2, 3]],
    "harmony.four-part.chord": ["Work out the chord from the bass and its figures. Give the tenor, alto and soprano its other notes, doubling the <b>root</b>, or the <b>5th</b> in a 6/4. Never double the leading note. Keep neighbouring upper parts within an octave.", 0],
    "harmony.four-part.join": ["<b>Keep</b> any note the chords share, in the same part. Move the others to the nearest note, against the bass if you can. Then check every pair of parts for parallel 5ths and octaves, and take the leading note up.", 1],
    "harmony.four-part.passage": ["Name every chord first. Then join them one pair at a time, and check each join before going on. At a cadential <b>6/4 - 5/3</b>, one upper part holds the same note as the bass and the other two fall a step.", 4],
    "harmony.four-part.keyboard": ["The left hand plays the <b>bass</b> alone. Give the right hand the other three notes, all within an <b>octave</b>. Move it as little as you can, against the bass where possible. Parallel 5ths and octaves are faults here too, even with the bass.", 5],
    "harmony.four-part.whole": ["Name all the chords and find the <b>cadence</b> before you write. Plan the <b>top part</b> first, mostly by step and against the bass. Then fill in the others chord by chord. Last, check each pair of parts across every bar line.", 6],
  },
  "g6-harmony-write": {
    "harmony.melody.missing-chord": ["Look for a chord with the melody's <b>main notes</b>. A note passing by step need not belong. If more than one fits, check the <b>bass</b>: no parallel 5ths or octaves with the melody, and a 6/4 only before V or in a smooth bass.", [0, 2, 3]],
    "harmony.melody.cadence": ["Choose the <b>last chord</b> first: the tonic in root position. Put <b>V</b> or <b>IV</b> before it, whichever fits. Then find a chord to lead there: <b>ii</b>, <b>IV</b> or <b>Ic</b> before V. In a minor key they are ii°, iv and ic.", 1],
    "harmony.melody.phrase": ["Settle the cadence, then start on the <b>tonic</b> and fill in between. Give each place a chord with its main notes. Use <b>inversions</b> to keep the bass moving by step, and check it against the melody for parallel 5ths and octaves.", 4],
    "harmony.melody.whole": ["Find the end of <b>each phrase</b> and choose both cadences first. The first often stops on <b>V</b>, and the second closes on the tonic. Then fill in each phrase, with a smooth bass line. A bass note with no figures is in <b>root position</b>.", 4],
  },
  "g6-melody-write": {
    "harmony.compose.continuation": ["Look at the <b>last note</b>: it should be the key note of the key asked for. Then look for the note that <b>differs</b> between the two keys. A new key needs both, its own note on the way and its key note to close.", [2, 3]],
    "harmony.compose.answer": ["Start like the first phrase, or with its <b>rhythm</b>, then lead somewhere else. Close on the <b>key note</b>, on a strong beat and in a longer note. Coming to it by <b>step</b> sounds surest.", [0, 1]],
    "harmony.compose.modulation": ["Find the note the new key has and the old one <b>doesn't</b>. From a major key the dominant raises the 4th, the subdominant lowers the 7th and the relative minor raises the 5th. Use it, then close on the <b>new key note</b>.", 2],
    "harmony.compose.whole": ["Plan two phrases of <b>four bars</b>: where each comes to rest, and one <b>highest note</b>. Write both endings first. Then join them, bringing back the opening's rhythm, and show any change of key on the way there and back.", 1],
  },
  "g7-composition": {
    "harmony.writing.figures": ["Mark the <b>two cadences</b> first. For each bass note, ask which chords have it <b>and</b> the melody's notes. Where the melody repeats a note and then falls a step, figure the <b>suspension</b>, as in 4-3. A note outside the key needs a <b>chromatic chord</b>.", [0, 4]],
    "harmony.writing.decoration": ["Find places where the melody <b>falls by step</b> onto a strong beat. Hold the higher note over the beat, then let it fall: that is a <b>suspension</b>. Next fill the 3rds with <b>passing notes</b>, and give repeated notes an <b>auxiliary note</b>.", [1, 2]],
    "harmony.writing.solo": ["Name each <b>chord</b> of the piano part, and see where it changes. Put one of its notes on each main beat, then join them <b>by step</b>. Bring back a rhythm from the opening, and close on the key note.", 3],
  },
  "g8-composition": {
    "harmony.writing.trio": ["Work out the chords from the <b>figures</b>. Sketch both violins in notes of the chord, mostly a <b>3rd or 6th</b> apart. Then add movement, so that one moves while the other holds, and look for a place for a <b>suspension</b>.", 0],
    "harmony.writing.keyboard": ["Find the <b>chord</b> that holds the main notes of the given hand, place by place, and plan V to I for the end. Then carry on each hand's <b>pattern</b> from bars 1 and 2, moving to the nearest notes of the next chord.", [1, 3]],
    "harmony.compose.twelve": ["Plan <b>three phrases</b> of four bars: one that moves to the new key, one that contrasts, and one that brings the opening back. Decide on the <b>highest note</b>, then write the three endings first.", 2],
  },
  "g6-score": {
    "analysis.score.g6": ["Check each stave's <b>instrument</b>, <b>clef</b> and <b>key signature</b>. Before comparing two parts, work out what each one <b>sounds</b>. For a chord, collect the notes from every stave on that beat, and look at the lowest for its inversion.", [0, 1, 2]],
  },
  "g7-score": {
    "analysis.score.g7": ["An instrument's key is the note it <b>sounds</b> for a written C. Horns sound lower than written, but a trumpet in D sounds <b>higher</b>. To find imitation, look for the same <b>rhythm</b> in another stave a little later.", [0, 1, 2, 3, 4, 5]],
  },
  "g7-modulation": {
    "harmony.modulation.unrelated": ["Put the last chord's notes in 3rds to find its root. It is a <b>dominant 7th</b>, so the new key note is a perfect 4th above that root. Check it by the chord's 3rd, the new <b>leading note</b>, a semitone below the key note.", 0],
  },
  "g8-score": {
    "analysis.score.g8": ["Read the staves in <b>groups</b>: woodwind, brass, strings. Parts in a group often double each other. Work out what transposing instruments sound before you name an interval or a chord, and name the <b>bar</b> whenever you describe a change.", 0],
  },
  "g6-non-chord": {
    "harmony.non-chord-notes": ["See how the marked note is reached and left. Step on: <b>passing</b>, accented on a strong beat. Step and return: <b>auxiliary</b>, chromatic outside the key. Leap, step: <b>appoggiatura</b>. Next chord's note, early: <b>anticipation</b>. Step, leap back: <b>changing note</b>.", [0, 1, 2, 3, 4, 5]],
  },
  "g6-ornaments": {
    "terminology.ornaments.realise": ["Find the main note, then take the notes beside it from the key signature. A small sign above or below the ornament changes that note. An <b>inverted turn</b> starts below the main note. The written notes must fill the main note's value.", [0, 1, 2, 3]],
  },
  "g6-devices": {
    "harmony.tune-devices.g6": ["Find the opening figure, then look for it again. Higher or lower in the same part is a <b>sequence</b>; in another part, <b>imitation</b>; in longer notes, <b>augmentation</b>; in shorter ones, <b>diminution</b>. Longer notes that start off the beat are <b>syncopation</b>.", [0, 1, 2, 3]],
    "harmony.passage-features.g6": ["Read the bass first. If one note stays while the chords change, it is a <b>pedal</b>: <b>tonic</b> on the key note, <b>dominant</b> on the 5th. If the bass repeats a pattern higher or lower, it is a <b>harmonic sequence</b>.", [4, 5, 6]],
  },
  "g6-instruments": {
    "terminology.directions.g6": ["Players who share a stave need to know who plays what. <i>Muta</i> is about changing, not muting. Strokes through a stem count like beams: one for quavers, two for semiquavers, three for as fast as possible.", [], directionFacts(6)],
    "terminology.instrument-names.g6": ["Names are given in Italian, then French, then German. Learn the ones that mislead: French <i>alto</i> is the viola, <i>tromba</i> is a trumpet and <i>Posaune</i> is a trombone.", [], nameFacts(6)],
  },
  "g6-modulation": {
    "harmony.modulation.principles": ["Find the new key's <b>V7</b>: its 3rd, often a new sharp, is a semitone below the new key note. A minor key's own raised 7th is not new. A <b>pivot chord</b> is in both keys: C is I in C, III in A minor.", [0, 1, 2]],
  },
  "g6-terms": {
    "terminology.terms.g6": ["Learn the little words in pairs: with and without are <i>avec, sans</i> in French and <i>mit, ohne</i> in German; very is <i>très</i> and <i>sehr</i>. Then read phrases word by word."],
  },

  "g7-chromatic": {
    "harmony.chromatic-chords.g7": ["All minor 3rds makes a <b>diminished 7th</b>. A major triad on the flattened 2nd degree, with its 3rd in the bass, is the <b>Neapolitan 6th</b>.", [0, 1]],
  },
  "g7-secondary-sevenths": {
    "harmony.secondary-sevenths": ["Find the root's degree, then the quality. In a major key, <b>I and IV</b> are major 7ths, <b>ii, iii and vi</b> minor 7ths, and <b>vii</b> half-diminished.", 0],
  },
  "g7-figured-bass": {
    "harmony.figured-bass.suspensions": ["The first figure is the held note, counted up from the bass; the second is where it falls to, one step lower. So <b>4-3</b> is a 4th falling to a 3rd.", [0, 1, 2]],
    "harmony.figured-bass.g7": ["The bass note is not always the root. Count up from it by the figures, using the key signature unless a figure has a sign. A sign on its own changes the <b>3rd</b>. Then stack the notes in 3rds to find the chord.", [EXAMPLES["g6-figured-bass"][0], EXAMPLES["g6-figured-bass"][2]]],
  },
  "g7-devices": {
    "harmony.tune-devices.g7": ["<b>Inversion</b> keeps the rhythm and turns the shape upside down. Follow the first few notes: up a 3rd becomes down a 3rd.", 0],
    "harmony.passage-features.g7": ["Look for signs that are not in the key. The same letter with two different signs, in two parts close together, is a <b>false relation</b>. A raised 3rd in the last chord of a minor passage is a <b>Tierce de Picardie</b>.", [1, 2]],
  },
  "g7-enharmonic": {
    "harmony.triad-respelling": ["Name the chord as written: stack it in 3rds to find the root, and check whether it is major or minor. Then give the root its other name. The quality stays the same.", 0],
  },
  "g7-instruments": {
    "terminology.directions.g7": ["Many of these say where to put the bow. <i>Sul</i> means on the: <i>tasto</i> is the fingerboard and <i>ponticello</i> the bridge. <i>Naturale</i> cancels them all.", [], directionFacts(7)],
    "terminology.instrument-names.g7": ["Names are given in Italian, then French, then German. <i>Contra-</i>, <i>contre-</i> and <i>Kontra-</i> mean an octave lower, <i>petite</i> and <i>kleine</i> mean small.", [], nameFacts(7)],
    "terminology.note-names": ["In German, <b>H</b> is B and <b>B</b> is B♭; <i>-is</i> means sharp and <i>-es</i> or <i>-s</i> flat. In French and Italian, C is <i>do</i>. Sharp is <i>dièse</i> or <i>diesis</i>, flat <i>bémol</i> or <i>bemolle</i>.", [], noteFacts()],
  },
  "g7-terms": {
    "terminology.terms.g7": ["Many new words change the speed: <i>cédez</i> and <i>ralentir</i> ease it, <i>en animant</i> and <i>en serrant</i> push it on. Don't confuse <i>segue</i> (go straight on) with <i>ossia</i> (or, alternatively)."],
  },

  "g8-aug-sixth": {
    "harmony.augmented-sixths": ["All have a major 3rd and an augmented 6th above the bass. Nothing more is <b>Italian</b>; add an augmented 4th for <b>French</b>, or a perfect 5th for <b>German</b>.", [0, 1, 2]],
  },
  "g8-secondary-dominant": {
    "harmony.secondary-dominants": ["Find the chord it leads to: a <b>perfect 5th below</b> its root. If that chord is ii, the label is V/ii, or V7/ii when it has a 7th.", 0],
  },
  "g8-extended-dominants": {
    "harmony.extended-dominants": ["Count up from the root of V, in the bass, to the highest note. A 9th is an octave and a 2nd, an 11th an octave and a 4th, a 13th an octave and a 6th. With none, it is <b>V7</b>.", [0, 1, 2]],
  },
  "g8-instruments": {
    "terminology.directions.g8": ["Three of these mean the same, in French, Italian and German. The odd one out is <i>cuivré</i>, which is about how hard to blow, not about the hand.", [], directionFacts(8)],
    "terminology.instrument-names.g8": ["The bass clarinet is a clarinet with <i>basso</i>, <i>basse</i> or <i>Bass-</i> added. Don't take it for the bassoon, which is <i>fagotto</i>, <i>basson</i> or <i>Fagott</i>.", [], nameFacts(8)],
  },
  "g8-terms": {
    "terminology.terms.g8": ["Look inside the word. German <b>-er</b> means more, as in <i>schneller</i>, faster. Italian <b>-issimo</b> means as much as possible, as in <i>legatissimo</i>. <i>Loco</i> cancels an octave sign."],
  },
};

const LESSONS = Object.fromEntries(Object.entries(BY_TOPIC).map(([topicId, lessons]) =>
  [topicId, Object.fromEntries(Object.entries(lessons).map(([objectiveId, [point, shown = [], facts = null]]) =>
    [objectiveId, { point, examples: [].concat(shown).map((x) => (typeof x === "number" ? EXAMPLES[topicId][x] : x)), facts }]))]));

const CLEFS = {
  treble: { letter: "G", point: "The <b>treble clef</b> curls round the line for <b>G</b>, the second line up." },
  bass: { letter: "F", point: "The <b>bass clef</b> has two dots either side of the line for <b>F</b>, the fourth line up." },
  alto: { letter: "C", point: "The <b>alto clef</b> is centred on <b>middle C</b>, the middle line." },
  tenor: { letter: "C", point: "The <b>tenor clef</b> is centred on <b>middle C</b>, the fourth line up. It is the same sign as the alto clef, one line higher." },
};

const api = { LESSONS, CLEFS };

export default api;
