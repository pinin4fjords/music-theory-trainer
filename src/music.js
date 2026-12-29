// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/** music.js - the music-theory model.
 *
 * Pure, dependency-free functions shared by lessons, quizzes, explainers and the
 * playground: note <-> MIDI conversion, key signatures, scale + interval + triad
 * + 7th-chord construction, transposition, interval inversion, Roman numerals
 * and the standard technical degree names. Everything downstream builds on these rather than re-deriving
 * pitch maths.
 *
 * A "spelled note" is { letter, accidental, octave } where accidental is a signed
 * count of semitones (-2..+2). Keeping letter separate from pitch is what makes
 * D# and Eb distinct, so interval quality and notation stay correct.
 *
 * Default export: the module's API object.
 *
 * @typedef {{ letter: string, accidental: number, octave: number }} SpelledNote
 * @typedef {{ number: number, semitones: number, quality: string|null, name: string,
 *             compound: boolean }} Interval
 * @typedef {{ count: number, accidentals: string[], type: "sharp"|"flat" }} KeySig
 */

const LETTERS = ["C", "D", "E", "F", "G", "A", "B"];
const LETTER_SEMITONES = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const ACCIDENTAL = { "-2": "𝄫", "-1": "♭", "0": "", "1": "♯", "2": "𝄪" };

const DEGREE_NAMES = [
  "tonic", "supertonic", "mediant", "subdominant",
  "dominant", "submediant", "leading note",
];

const SHARP_ORDER = ["F", "C", "G", "D", "A", "E", "B"];
const FLAT_ORDER = ["B", "E", "A", "D", "G", "C", "F"];

// Major key signatures: name -> count (+sharps / -flats). Minor relatives share
// the same signature; see relativeMajorOf.
const MAJOR_SIGNATURES = {
  C: 0, G: 1, D: 2, A: 3, E: 4, B: 5, "F#": 6, "C#": 7,
  F: -1, Bb: -2, Eb: -3, Ab: -4, Db: -5, Gb: -6, Cb: -7,
};

const SCALE_STEPS = {
  major: [2, 2, 1, 2, 2, 2, 1],
  naturalMinor: [2, 1, 2, 2, 1, 2, 2],
  harmonicMinor: [2, 1, 2, 2, 1, 3, 1],
  melodicMinorAsc: [2, 1, 2, 2, 2, 2, 1],
  ionian: [2, 2, 1, 2, 2, 2, 1],
  dorian: [2, 1, 2, 2, 2, 1, 2],
  phrygian: [1, 2, 2, 2, 1, 2, 2],
  lydian: [2, 2, 2, 1, 2, 2, 1],
  mixolydian: [2, 2, 1, 2, 2, 1, 2],
  aeolian: [2, 1, 2, 2, 1, 2, 2],
  locrian: [1, 2, 2, 1, 2, 2, 2],
};

// Semitones above the tonic of each degree of a scale type, tonic first.
function scaleOffsets(type) {
  let total = 0;
  return [0, ...SCALE_STEPS[type].slice(0, -1).map((s) => (total += s))];
}

// Pitch class (0-11) of a MIDI number, or of the interval between two.
function pcOf(midi) { return ((midi % 12) + 12) % 12; }

// Pitch class (0-11) of a key or note name such as "Bb", "F#" or "F𝄪".
function pitchClass(name) {
  return pcOf(spelledToMidi(parseSpelled(name)));
}

// Unspelled note name for a MIDI number ("C4", "B♭3"), for pitches that have
// no musical context to spell them from. Flat keys pass useFlats.
const NAMES_SHARP = ["C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "A♯", "B"];
const NAMES_FLAT = ["C", "D♭", "D", "E♭", "E", "F", "G♭", "G", "A♭", "A", "B♭", "B"];
function midiToSpelled(midi, useFlats) {
  const names = useFlats ? NAMES_FLAT : NAMES_SHARP;
  return parseSpelled(names[pcOf(midi)], Math.floor(midi / 12) - 1);
}
function midiToName(midi, useFlats) {
  if (midi == null) return "–";
  const n = midiToSpelled(midi, useFlats);
  return spelledName(n) + n.octave;
}

// --- Note <-> MIDI -------------------------------------------------------

function noteToMidi(name) {
  const m = /^([^\s\d-]+)(-?\d+)?$/.exec(String(name).trim());
  if (!m) throw new Error("Bad note name: " + name);
  return spelledToMidi(parseSpelled(m[1], m[2] ? Number(m[2]) : undefined));
}

function midiToFreq(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

/** Fractional between two notes. */
function hzToMidi(hz) {
  return 69 + 12 * Math.log2(hz / 440);
}

function noteToFreq(name) {
  return midiToFreq(noteToMidi(name));
}

// --- Spelled notes -------------------------------------------------------

function spelled(letter, accidental, octave) {
  return { letter, accidental, octave };
}

function spelledToMidi(n) {
  return (n.octave + 1) * 12 + LETTER_SEMITONES[n.letter] + n.accidental;
}

function spelledName(n, { unicode = true } = {}) {
  const acc = unicode
    ? ACCIDENTAL[String(n.accidental)]
    : n.accidental > 0 ? "#".repeat(n.accidental)
      : n.accidental < 0 ? "b".repeat(-n.accidental) : "";
  return n.letter + acc;
}

// ASCII-spelled note or key names inside prose ("Bb major", "C#4"). The
// leading group skips hex colours and entities (a lookbehind would need
// Safari 16.4); the lookahead skips words.
const ASCII_NOTE = /(^|[^A-Za-z0-9#&])([A-G](?:bb?|##?))(?![A-Za-z])/g;

// HTML tags and their attributes are left untouched.
function prettyName(note) { return prettyAccidentals(spelledName(note)); }
function prettyAccidentals(text) {
  const glyphs = (_, before, name) => before + spelledName(parseSpelled(name));
  return String(text).split(/(<[^>]*>)/)
    .map((part, i) => (i % 2 ? part : part.replace(ASCII_NOTE, glyphs)))
    .join("");
}

// Text read aloud: "B♭4" and "Bb4" both become "B flat 4", since a screen
// reader voices "b" as a letter and "♭" as "music flat sign".
const ANY_NOTE = /(^|[^A-Za-z0-9#&])([A-G])(bb?|##?|♯♯?|♭♭?|𝄪|𝄫)(?![A-Za-z])(\d?)/gu;
const ACCIDENTAL_WORD = { "2": "double sharp", "1": "sharp", "-1": "flat", "-2": "double flat" };

// "F♯4": a spelled note with its octave.
function spelledNoteName(n) { return spelledName(n) + n.octave; }

// Whether two notes have one name, or one sound, in any octave.
function sameName(a, b) { return a.letter === b.letter && a.accidental === b.accidental; }
function soundsAs(a, b) { return (spelledToMidi(a) - spelledToMidi(b)) % 12 === 0; }
// A note's name with its natural spelt out: "F♯", "F♮".
function nameWithSign(n) { return n.accidental ? spelledName(n) : `${n.letter}♮`; }

function sameSpelling(a, b) { return a.letter === b.letter && a.accidental === b.accidental && a.octave === b.octave; }

// Every spelling of a sounding pitch (double flat to double sharp), lowest
// letter first: 66 -> E𝄪, F♯, G♭.
function spellingsOf(midi) {
  const out = [];
  LETTERS.forEach((letter) => {
    for (let acc = -2; acc <= 2; acc++) {
      const rest = midi - acc - LETTER_SEMITONES[letter];
      if (rest % 12 === 0) out.push({ letter, accidental: acc, octave: rest / 12 - 1 });
    }
  });
  return out.sort((a, b) => diatonic(a) - diatonic(b));
}
function spokenAccidentals(text) {
  return String(text).replace(ANY_NOTE, (_, before, letter, acc, octave) =>
    before + [letter, ACCIDENTAL_WORD[parseSpelled(letter + acc).accidental], octave].filter(Boolean).join(" "));
}

function parseSpelled(name, octave = 4) {
  const m = /^([A-Ga-g])(#{1,2}|b{1,2}|x|♯{1,2}|♭{1,2}|𝄪|𝄫)?$/.exec(String(name).trim());
  if (!m) throw new Error("Bad note name: " + name);
  let acc = 0;
  const a = m[2];
  if (a === "x" || a === "𝄪") acc = 2;
  else if (a === "𝄫") acc = -2;
  else if (a) acc = (a[0] === "#" || a[0] === "♯") ? a.length : -a.length;
  return spelled(m[1].toUpperCase(), acc, octave);
}

// True when two spelled notes sound the same pitch but may be spelled
// differently (enharmonic), e.g. F𝄪 and G, or G# and Ab.
function sameSound(a, b) {
  const x = typeof a === "string" ? parseSpelled(a) : a;
  const y = typeof b === "string" ? parseSpelled(b) : b;
  return spelledToMidi(x) === spelledToMidi(y);
}

// --- Key signatures ------------------------------------------------------

function keySignature(tonic, mode) {
  let majorName = tonic;
  if (mode === "minor") majorName = relativeMajorOf(tonic);
  const count = MAJOR_SIGNATURES[majorName];
  if (count === undefined) {
    throw new Error("No signature for key: " + tonic + " " + mode);
  }
  const letters = count > 0 ? SHARP_ORDER.slice(0, count) : FLAT_ORDER.slice(0, -count);
  return { count, accidentals: letters, type: count >= 0 ? "sharp" : "flat" };
}

// "none", "1 sharp", "3 flats"...
function sigCount(sig) {
  const n = Math.abs(sig.count);
  return n === 0 ? "none" : `${n} ${sig.type}${n > 1 ? "s" : ""}`;
}

function keyUsesFlats(tonic, mode) {
  return keySignature(tonic, mode).type === "flat";
}

// The accidental a key signature gives a letter: 1, -1 or 0.
function keyAccidental(sig, letter) {
  if (!sig || !sig.accidentals || sig.accidentals.indexOf(letter) === -1) return 0;
  return sig.type === "sharp" ? 1 : -1;
}
const inKeySignature = (sig, n) => n.accidental === keyAccidental(sig, n.letter);
// A played pitch, which has no spelling of its own: the key signature's note if it has one,
// else a natural or a sharp.
function plainSpelling(midi, sig) {
  const names = spellingsOf(midi);
  return names.find((n) => inKeySignature(sig, n)) || names.find((n) => n.accidental === 0) || names.find((n) => n.accidental === 1);
}

const RELATIVE_MAJOR = {
  A: "C", E: "G", B: "D", "F#": "A", "C#": "E", "G#": "B", "D#": "F#", "A#": "C#",
  D: "F", G: "Bb", C: "Eb", F: "Ab", Bb: "Db", Eb: "Gb", Ab: "Cb",
};
function relativeMajorOf(minorTonic) {
  if (!(minorTonic in RELATIVE_MAJOR)) throw new Error("Unknown minor tonic: " + minorTonic);
  return RELATIVE_MAJOR[minorTonic];
}
// Inverse map: relative minor of a major tonic (where one exists in our set).
function relativeMinorOf(majorTonic) {
  for (const k in RELATIVE_MAJOR) {
    if (RELATIVE_MAJOR[k] === majorTonic) return k;
  }
  // Derive from the 6th degree spelling as a fallback.
  return spelledName(scale(majorTonic, "major")[5]);
}

// --- Scales --------------------------------------------------------------

function scale(tonic, type, octave = 4) {
  const steps = SCALE_STEPS[type];
  if (!steps) throw new Error("Unknown scale type: " + type);
  const t = parseSpelled(tonic, octave);
  const out = [t];
  let midi = spelledToMidi(t);
  let letterIdx = LETTERS.indexOf(t.letter);
  let oct = t.octave;
  for (let i = 0; i < steps.length; i++) {
    midi += steps[i];
    letterIdx = (letterIdx + 1) % 7;
    const letter = LETTERS[letterIdx];
    if (letter === "C") oct += 1;
    const natural = (oct + 1) * 12 + LETTER_SEMITONES[letter];
    out.push(spelled(letter, midi - natural, oct));
  }
  return out;
}

/** A note for each letter from one note up to another, with natural notes between them. */
function lettersUpTo(low, high) {
  const between = Array.from({ length: Math.max(0, diatonic(high) - diatonic(low) - 1) }, (_, i) => fromDiatonic(diatonic(low) + 1 + i));
  return [low, ...between, high];
}

/** Notes with the numbers 1, 2, 3 ... to print over them. */
const numbered = (notes) => notes.map((n, i) => ({ ...n, text: String(i + 1) }));

// One octave in the order it is written. "melodicMinor" raises its 6th and
// 7th only going up; coming down it is the natural minor.
function scaleInDirection(tonic, type, descending, octave = 4) {
  const form = type === "melodicMinor" ? (descending ? "naturalMinor" : "melodicMinorAsc") : type;
  const notes = scale(tonic, form, octave);
  return descending ? notes.reverse() : notes;
}

// A key's scale: minor keys use the harmonic form, whose raised 7th is the
// leading note.
function keyScale(tonic, mode, octave) {
  return scale(tonic, mode === "minor" ? "harmonicMinor" : "major", octave);
}

// --- Intervals -----------------------------------------------------------

function ordinal(n) {
  if (n === 1) return "unison";
  if (n === 8) return "octave";
  if (n % 100 >= 11 && n % 100 <= 13) return n + "th";
  return n + ({ 1: "st", 2: "nd", 3: "rd" }[n % 10] || "th");
}

function capitalise(s) {
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
}

function andList(items) {
  if (items.length < 2) return items.join("");
  return items.slice(0, -1).join(", ") + " and " + items[items.length - 1];
}
// Spoken sound, not spelling, decides: "a unison", "an 8th", "an 11th".
function aOrAn(word) { return /^(?!uni)([aeiou]|8|11|18)/i.test(word) ? "an" : "a"; }

// Reduce a (possibly compound) interval number to its simple 1..8 equivalent,
// so quality maths only deals with one octave. A 9th -> 2nd, a 10th -> 3rd,
// a 15th -> octave.
function simpleNumber(number) {
  if (number <= 8) return number;
  let n = number;
  while (n > 8) n -= 7;
  return n;
}

// A staff position: one step per line or space, counted upward from C0.
function diatonic(n) { return n.octave * 7 + LETTERS.indexOf(n.letter); }
function fromDiatonic(d) { return spelled(LETTERS[((d % 7) + 7) % 7], 0, Math.floor(d / 7)); }
// The note a plain notehead on a staff position reads as under a key signature.
function noteInKey(d, sig) {
  const n = fromDiatonic(d);
  return spelled(n.letter, keyAccidental(sig, n.letter), n.octave);
}
// The note `step` lines and spaces from `n`, as the key signature reads it.
function stepInKey(n, step, sig) { return noteInKey(diatonic(n) + step, sig); }

const CLEF_BOTTOM_LINE = { treble: ["E", 4], bass: ["G", 2], alto: ["F", 3], tenor: ["D", 3] };
const bottomLine = (clef) => diatonic(spelled(CLEF_BOTTOM_LINE[clef][0], 0, CLEF_BOTTOM_LINE[clef][1]));
// The letter a note on `clef` would be if its line or space were read in `asClef`.
function letterInClef(letter, octave, clef, asClef) {
  return fromDiatonic(diatonic(spelled(letter, 0, octave)) - bottomLine(clef) + bottomLine(asClef)).letter;
}

// The note value a time signature's bottom number names.
const BEAT_UNIT = { 2: "minim", 4: "crotchet", 8: "quaver", 16: "semiquaver" };

/** Classifies the interval between two spelled notes.
 * @returns {Interval} */
function interval(low, high) {
  const a = typeof low === "string" ? parseSpelled(low) : low;
  const b = typeof high === "string" ? parseSpelled(high) : high;
  const semis = spelledToMidi(b) - spelledToMidi(a);
  const steps = diatonic(b) - diatonic(a);
  const number = Math.abs(steps) + 1;
  // Measured in the written direction, so B#3 up to Cb4 is a doubly
  // diminished 2nd even though it sounds a semitone lower. A unison has no
  // written direction, so it is measured from `low`: C to Cb is diminished.
  const writtenSemis = (Math.sign(steps) || 1) * semis;
  const quality = intervalQuality(number, writtenSemis);
  const compound = number > 8;
  return {
    number,
    semitones: semis,
    quality,
    compound,
    name: quality ? quality + " " + ordinal(number) : `${ordinal(number)} of ${semitoneCount(semis)}`,
  };
}

/** Which way each note of a line of MIDI numbers moves from the one before: 1 up, -1 down, 0 the same. */
function directions(line) {
  return line.slice(1).map((n, i) => Math.sign(n - line[i]));
}

function semitoneCount(semis) {
  const n = Math.abs(semis);
  return `${n} semitone${n === 1 ? "" : "s"}`;
}

const PERFECT_SEMIS = { 1: 0, 4: 5, 5: 7, 8: 12 };
const MAJOR_SEMIS = { 2: 2, 3: 4, 6: 9, 7: 11 };
const MULTIPLIERS = ["", "doubly "];

function intervalClass(number) {
  const simple = simpleNumber(number);
  const perfectClass = simple in PERFECT_SEMIS;
  return { simple, perfectClass, base: perfectClass ? PERFECT_SEMIS[simple] : MAJOR_SEMIS[simple] };
}

// Quality for an interval `offset` semitones wider (+) or narrower (-) than
// its perfect or major form. Null past doubly: names like "triply
// augmented" exist but are too rare to be worth teaching.
function qualityName(perfectClass, offset) {
  if (offset === 0) return perfectClass ? "perfect" : "major";
  if (!perfectClass && offset === -1) return "minor";
  const wider = offset > 0;
  let times = Math.abs(offset);
  if (!wider && !perfectClass) times -= 1;
  if (times > MULTIPLIERS.length) return null;
  return MULTIPLIERS[times - 1] + (wider ? "augmented" : "diminished");
}

// Null when the number has no such quality, as in a "minor 5th".
function findQualityOffset(number, quality) {
  if (!quality) return null;
  const { perfectClass } = intervalClass(number);
  const widest = MULTIPLIERS.length;
  // Diminished sits one further out below a minor interval.
  for (let o = -widest - 1; o <= widest; o++) if (qualityName(perfectClass, o) === quality) return o;
  return null;
}

function qualityOffset(number, quality) {
  const offset = findQualityOffset(number, quality);
  if (offset === null) throw new Error(`No such interval: ${quality} ${ordinal(number)}`);
  return offset;
}

// `semis` may be any whole number of octaves out (callers pass it mod 12 or
// unreduced); the deviation is wrapped to the nearest octave.
/** @returns {string|null} */
function intervalQuality(number, semis) {
  const { perfectClass, base } = intervalClass(number);
  const offset = ((((semis - base) % 12) + 18) % 12) - 6;
  return qualityName(perfectClass, offset);
}

function intervalSemitones(number, quality) {
  const { simple, base } = intervalClass(number);
  const octaves = Math.floor((number - simple) / 7);
  return base + qualityOffset(number, quality) + octaves * 12;
}

// Invert a simple interval: the number becomes 9 - number, and quality flips
// (major<->minor, augmented<->diminished, doubly augmented<->doubly
// diminished, perfect stays perfect).
/** @returns {{ number: number, quality: string, name: string }} */
function invertInterval(number, quality) {
  const { simple, perfectClass } = intervalClass(number);
  const invNumber = 9 - simple;
  const offset = qualityOffset(number, quality);
  // Major and minor sit either side of -0.5, so they mirror about it.
  const invQuality = qualityName(perfectClass, perfectClass ? -offset : -1 - offset);
  return { number: invNumber, quality: invQuality, name: invQuality + " " + ordinal(invNumber) };
}

// Spell the note a given interval (number + quality) from a root. dir = 1 for
// above (default), -1 for below.
function transpose(root, number, quality, dir = 1) {
  const r = typeof root === "string" ? parseSpelled(root) : root;
  const steps = (number - 1) * dir;
  const rawIdx = LETTERS.indexOf(r.letter) + steps;
  const newLetter = LETTERS[((rawIdx % 7) + 7) % 7];
  const newOct = r.octave + Math.floor(rawIdx / 7);
  const targetMidi = spelledToMidi(r) + dir * intervalSemitones(number, quality);
  const naturalMidi = (newOct + 1) * 12 + LETTER_SEMITONES[newLetter];
  return spelled(newLetter, targetMidi - naturalMidi, newOct);
}

// --- Triads / chords -----------------------------------------------------

function chordTriad(root, quality) {
  const TH = { major: "major", minor: "minor", diminished: "minor", augmented: "major" };
  const FI = { major: "perfect", minor: "perfect", diminished: "diminished", augmented: "augmented" };
  const r = typeof root === "string" ? parseSpelled(root) : root;
  return [r, transpose(r, 3, TH[quality]), transpose(r, 5, FI[quality])];
}

// Diatonic chord of `size` notes stacked in 3rds on a scale degree, in close
// position from the scale that starts on the tonic in `octave`. Minor keys
// use the harmonic minor, so V is major.
function diatonicChord(tonic, mode, degree, size, inversion, octave) {
  return invert(stackThirds(keyScale(tonic, mode, octave), degree, size), inversion);
}

// `size` notes stacked in 3rds on a degree of a scale that starts on its tonic.
function stackThirds(sc, degree, size) {
  return Array.from({ length: size }, (_, i) => {
    const k = degree - 1 + 2 * i;
    const n = sc[k % 7];
    return spelled(n.letter, n.accidental, n.octave + Math.floor(k / 7));
  });
}

// A close chord in root position turned to an inversion.
function invert(notes, inversion) {
  return [...notes.slice(inversion), ...notes.slice(0, inversion).map((n) => spelled(n.letter, n.accidental, n.octave + 1))];
}

// Diatonic triad on a scale degree of a key, as ascending spelled notes.
function triad(tonic, mode, degree, inversion = 0, octave = 4) {
  return diatonicChord(tonic, mode, degree, 3, inversion, octave);
}

// Diatonic 7th chord on a scale degree of a key, as ascending spelled notes.
function seventh(tonic, mode, degree, inversion = 0, octave = 4) {
  return diatonicChord(tonic, mode, degree, 4, inversion, octave);
}

// Lowest first; enharmonic notes are ordered by letter, so B#3 comes before C4.
function byPitch(notes) {
  return notes.slice().sort((a, b) => (spelledToMidi(a) - spelledToMidi(b)) || (diatonic(a) - diatonic(b)));
}

// The parts, counted from the lowest, that move from one perfect 5th to another, or
// from one octave or unison to another, between two chords. Each chord lists one note
// a part; where they differ in size, a part may be counted from either end.
function consecutives(from, to) {
  const [a, b] = [from, to].map((notes) => notes.map(spelledToMidi));
  const extra = b.length - a.length;
  const follows = (i, j, p, q) => {
    if (!(p >= 0 && p < q && q < b.length)) return false;
    const [was, is] = [Math.abs(a[j] - a[i]) % 12, Math.abs(b[q] - b[p]) % 12];
    return was === is && (was === 0 || was === 7) && a[i] !== b[p] && a[j] !== b[q];
  };
  return a.flatMap((_, i) => a.map((_n, j) => [i, j])).filter(([i, j]) => i < j
    && (follows(i, j, i, j) || follows(i, j, i + extra, j + extra) || follows(i, j, i, j + extra)));
}

// Derive a triad's quality (major/minor/diminished/augmented) from its root
// position notes, by measuring the 3rd and 5th above the lowest-by-letter root.
function triadQuality(notes) {
  if (notes.length < 3) return "unknown";
  const sorted = byPitch(notes);
  const root = sorted[0];
  const third = interval(root, sorted[1]);
  const fifth = interval(root, sorted[2]);
  if (simpleNumber(third.number) !== 3 || simpleNumber(fifth.number) !== 5) return "unknown";
  if (third.quality === "major" && fifth.quality === "perfect") return "major";
  if (third.quality === "minor" && fifth.quality === "perfect") return "minor";
  if (third.quality === "minor" && fifth.quality === "diminished") return "diminished";
  if (third.quality === "major" && fifth.quality === "augmented") return "augmented";
  return "unknown";
}

// The triad some notes make in any order, spacing or doubling, or null:
// { root, quality, inversion }, the inversion 0 to 2.
function triadOf(notes) {
  const names = notes.filter((n, i) => notes.findIndex((m) => sameName(m, n)) === i);
  if (names.length !== 3) return null;
  const above = (root, n) => (LETTERS.indexOf(n.letter) - LETTERS.indexOf(root.letter) + 7) % 7;
  const bass = byPitch(notes)[0];
  for (const root of names) {
    const close = names.map((n) => fromDiatonic(diatonic(spelled(root.letter, 0, 4)) + above(root, n))).map((n, i) => spelled(n.letter, names[i].accidental, n.octave));
    const quality = triadQuality(close);
    if (quality !== "unknown") return { root, quality, inversion: above(root, bass) / 2 };
  }
  return null;
}

// Sounding pitches spelled to be named together: stacked in 3rds if they can be, and
// otherwise with the plainest intervals and fewest signs. `beside` holds notes already
// spelled that sound with them. Sharps win a tie, so F♯ alone is not G♭. The work doubles
// with each pitch, so pass no more than a staff can show.
function spellTogether(midis, beside = []) {
  const clash = ([low, high]) => {
    const { number, semitones, quality } = interval(low, high);
    // A chord has one note to a line or space.
    if (number === 1) return semitones ? 200 : 0;
    if (diatonic(high) < diatonic(low) || !quality || quality.includes("doubly")) return 40;
    return quality === "augmented" || quality === "diminished" ? 10 : 0;
  };
  const cost = (notes) => {
    const all = byPitch([...beside, ...notes]);
    const pairs = all.flatMap((low, i) => all.slice(i + 1).map((high) => [low, high]));
    const signs = notes.reduce((sum, n) => sum + Math.abs(n.accidental), 0);
    const stacked = all.length > 2 && all.slice(1).every((n, i) => diatonic(n) - diatonic(all[i]) === 2);
    return pairs.reduce((sum, pair) => sum + clash(pair), 0) + signs - (stacked ? 5 : 0);
  };
  const choices = midis.map((midi) => spellingsOf(midi).filter((n) => Math.abs(n.accidental) < 2).sort((a, b) => b.accidental - a.accidental));
  const ways = choices.reduce((lists, names) => lists.flatMap((list) => names.map((n) => [...list, n])), [[]]);
  return ways.map((notes) => ({ notes, cost: cost(notes) })).reduce((best, way) => (way.cost < best.cost ? way : best)).notes;
}

function degreeName(degree) {
  return DEGREE_NAMES[(degree - 1) % 7];
}

const ROMAN_NUMERALS = ["I", "II", "III", "IV", "V", "VI", "VII"];

// Roman numeral of the diatonic triad on a degree: upper case for a major
// triad, lower case for minor, with ° for diminished and + for augmented.
function romanNumeral(tonic, mode, degree) {
  return numeralOf(degree, triadQuality(triad(tonic, mode, degree)));
}

function numeralOf(degree, quality) {
  const numeral = ROMAN_NUMERALS[(degree - 1) % 7];
  if (quality === "major") return numeral;
  if (quality === "augmented") return numeral + "+";
  return numeral.toLowerCase() + (quality === "diminished" ? "°" : "");
}

// A triad's positions, by inversion: the letter after its numeral, and the words for it.
const CHORD_POSITIONS = [{ letter: "a", words: "root position" }, { letter: "b", words: "first inversion" }, { letter: "c", words: "second inversion" }];
// What follows the numeral of a 7th chord, or of a triad where its position goes without saying.
const POSITION_LETTER = ["", "b", "c", "d"];

// Scale degree (1-7) of a Roman-numeral chord symbol in either case, such as
// "V7", "ii" or "vii°"; anything after the numeral is ignored.
function romanDegree(symbol) {
  const m = /^(VII|VI|IV|V|III|II|I)/i.exec(String(symbol));
  if (!m) throw new Error("Bad Roman numeral: " + symbol);
  return ROMAN_NUMERALS.indexOf(m[1].toUpperCase()) + 1;
}

// "2nd", "octave", "unison" -> 2, 8, 1.
function parseOrdinal(s) {
  const str = String(s).trim().toLowerCase();
  if (str === "octave") return 8;
  if (str === "unison") return 1;
  const m = /^(\d+)(?:st|nd|rd|th)$/.exec(str);
  return m ? parseInt(m[1], 10) : null;
}

// "minor 6th", "perfect 5th", "compound major 3rd", "octave", "unison" -> { quality, number }.
// Null for anything else.
function parseIntervalName(s) {
  const str = String(s).trim().toLowerCase().replace(/\s+/g, " ");
  if (str === "octave" || str === "unison") return { quality: "perfect", number: parseOrdinal(str) };
  const m = /^(compound )?(.+) (\S+)$/.exec(str);
  const number = m && parseOrdinal(m[3]);
  if (!number || findQualityOffset(number, m[2]) === null) return null;
  return { quality: m[2], number: m[1] && number <= 8 ? number + 7 : number };
}

// What is left of an interval without its octaves: "major 10th" -> "major 3rd".
function simpleName(name) {
  const { quality, number } = parseIntervalName(name);
  return `${quality} ${ordinal(simpleNumber(number))}`;
}
// The other name of an interval wider than an octave: "major 10th" -> "compound
// major 3rd". A simple interval keeps its name.
const compoundName = (name) => (parseIntervalName(name).number > 8 ? `compound ${simpleName(name)}` : name);

const api = {
  LETTERS, LETTER_SEMITONES, ACCIDENTAL, DEGREE_NAMES, SCALE_STEPS,
  MAJOR_SIGNATURES, SHARP_ORDER, FLAT_ORDER, BEAT_UNIT,
  noteToMidi, midiToFreq, hzToMidi, noteToFreq, midiToName, midiToSpelled, pcOf, pitchClass, scaleOffsets,
  spelled, spelledToMidi, spelledName, spelledNoteName, sameName, soundsAs, nameWithSign, sameSpelling, spellingsOf, ACCIDENTAL_WORD, prettyAccidentals, prettyName, spokenAccidentals, parseSpelled, sameSound,
  diatonic, fromDiatonic, noteInKey, stepInKey, letterInClef,
  keySignature, sigCount, keyUsesFlats, inKeySignature, plainSpelling, stackThirds, invert, keyAccidental, relativeMajorOf, relativeMinorOf,
  scale, scaleInDirection, lettersUpTo, numbered, keyScale, interval, intervalSemitones, invertInterval, semitoneCount, directions,
  POSITION_LETTER, simpleNumber, ordinal, aOrAn, andList, capitalise, transpose, chordTriad, triad, seventh, triadQuality, triadOf, spellTogether, byPitch, consecutives, degreeName,
  ROMAN_NUMERALS, romanNumeral, numeralOf, CHORD_POSITIONS, romanDegree, parseOrdinal, parseIntervalName, simpleName, compoundName,
};

export default api;
