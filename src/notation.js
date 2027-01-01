// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* notation.js - staff notation, drawn by VexFlow.
 *
 * Generators build prompt HTML in Node, where there is no DOM, so `staffHTML`
 * stays a pure string function: it returns a placeholder
 *   <div class="staff" role="img" aria-label="..." data-staff="{json spec}"></div>
 * and `hydrate(root)` draws every placeholder under `root` once VexFlow has
 * loaded. VexFlow (src/vendor/vexflow-bravura.js, ~1 MB) is injected on the
 * first hydrate, never at page load. `autoHydrate(root)` watches a container so
 * any view that inserts staff HTML gets drawn without its own hydrate call.
 *
 * Default export: the module's API object.
 *   staffHTML(spec)        -> placeholder string (pure; safe in Node)
 *   glyph(name, opts)      -> inline Bravura sign as an HTML string (pure)
 *   glyphBeside(name)      -> the same, for a sign printed beside its name
 *   nameWithGlyph(name)    -> the name of a sign, such as "tenor clef", after the sign (pure)
 *   dynamicMarks(text)     -> a term such as "p (piano)" with its letters as a score prints them (pure)
 *   choiceHTML(choice)     -> an answer choice with the signs of any note values, accidental, clef
 *                             or dynamic that it names (pure)
 *   glyphNames()           -> every name glyph() accepts
 *   signValues(text)       -> text with each note value or rest it names
 *                             preceded by its sign (pure)
 *   isValueName(text)      -> true if text names note values or rests and
 *                             nothing else, as in "two crotchet rests" (pure)
 *   describe(spec)         -> plain-text alternative (pure)
 *   plainText(html, skipStaves) -> html as text, each staff placeholder read
 *                             as its label, or left out (pure)
 *   isStaffHTML(html)      -> true if html holds a staff placeholder (pure)
 *   staffSpecs(html)       -> the spec of each staff placeholder in html (pure)
 *   staff(spec)            -> placeholder element, hydrating
 *   hydrate(root)          -> Promise; draws unrendered placeholders under root
 *   autoHydrate(root)      -> hydrate now and whenever staves are added
 *   load() / isReady()     -> VexFlow loading
 *   wrap(spec, maxColumns) -> the spec broken into systems of at most
 *                             maxColumns columns: [{ first, last, spec }], or for a
 *                             spec with single-voice `staves`, broken at bar lines, [{ ranges, spec }], with
 *                             the [first, last] column of each stave (pure)
 *   render(host, spec)     -> draw synchronously (needs isReady()); returns
 *                             { svg, width, height, rise, signHeads, signX, staves },
 *                             in viewBox units, which start at y = -rise. The signs
 *                             are the first stave's `signature`, and `staves` has
 *                             { voices, topY, diatonicAt, yForDiatonic } for each stave,
 *                             a voice being its { heads, columnX, boxes }
 *   boxesOf(el)            -> where the heads of a drawn placeholder are, if it has been drawn: by
 *                             stave, voice and column, each { x, y, width }, y being its middle
 *   keySignatureNotes(sig, clef) -> the signature's signs at their standard
 *                             places, in writing order
 *   clipSpans(slurs, first, last) -> the part of each slur over those columns, for a line of a longer stave
 *   topLine(clef), middleLine(clef) -> the top and middle lines' diatonic steps
 *   stemWay(columns, clef) -> "up" or "down": the way the stem of a note or chord, or
 *                             of a group sharing a beam, goes in a single voice (pure)
 *   voicesOf(spec)         -> each voice's columns, every column an array of notes (pure)
 *   noteName(note)         -> "F#4"
 *   isDynamicLetters(text) -> true for p, mf, sfz...; false for words
 *   keyboardHTML(midiSet, { labels }) -> read-only one-octave keyboard SVG, with
 *        `labels` ({ midi: text }) on its white keys
 *
 * @typedef {{ letter: string, accidental: number, octave: number,
 *   duration?: "w"|"h"|"q"|"8"|"16"|"32"|"64"|"breve", dots?: number, rest?: boolean,
 *   gap?: boolean|"blank", ticks?: number, tieToNext?: boolean, ties?: number[], tiedFrom?: number[], mark?: boolean, picked?: boolean,
 *   ornament?: "trill"|"upperMordent"|"lowerMordent"|"turn"|"invertedTurn",
 *   ornamentSigns?: { above?: number, below?: number },
 *   grace?: { note?: StaffNote, notes?: StaffNote[][], slash?: boolean },
 *   articulation?: Articulation|Articulation[],
 *   tremolo?: 1|2|3, tremoloPair?: 1|2|3, isHalved?: boolean, clef?: Clef, at?: number,
 *   fingering?: number, arpeggio?: boolean, dynamic?: string, text?: string, stem?: "up"|"down" }} StaffNote
 * @typedef {"staccato"|"staccatissimo"|"tenuto"|"accent"|"marcato"|"fermata"|"upBow"|"downBow"|"harmonic"} Articulation
 * @typedef {"treble"|"treble8"|"bass"|"alto"|"tenor"} Clef "treble8" is the treble clef that sounds an octave lower.
 * A column is one StaffNote or an array of them (a chord); rhythm, mark,
 * ornament and grace fields are read from the column's first note. `gap` takes
 * the time without drawing a note and marks the space with "?", or with nothing if it is
 * "blank", when `ticks` can give a length that no value has (rhythm-model.js). `mark` puts an
 * asterisk above the column, and `picked` colours one notehead, for a caption to name; `grace` draws a small note before it, slashed for
 * an acciaccatura, or several notes and chords (`notes`); `ties` lists the notes of a chord that
 * `tieToNext` ties, if not all, and `tiedFrom` those tied to a note before the stave begins;
 * `clef` changes the clef before the column; `tremoloPair` puts strokes between it and
 * the next column, both `isHalved`: written with the length they fill together; `arpeggio` puts a wavy line before it. `ornamentSigns` prints an
 * accidental above or below the ornament sign, and `tremolo` that many strokes through
 * the stem. `fingering` is a number above the column. `dynamic` is printed
 * below the column (p, sfz), `text` above it in italics (rit., pizz.). `stem`
 * points a single voice's stem that way, right or wrong, to ask about; under a
 * beam the first note's holds for the group. Without `duration` a column is a crotchet.
 *
 * @typedef {{ clef?: Clef, keySignature?: object|null,
 *   notes?: Array, voices?: Array<Array>, lower?: VoiceMarks[], accidentals?: "auto"|"all"|"bar"|"each"|"none",
 *   timeSignature?: string, metre?: string, beams?: number[][], tuplets?: number[][],
 *   barlines?: number[], figures?: string[][], staves?: StaffSpec[],
 *   brace?: boolean, label?: string,
 *   slurs?: Array<[number|null, number|null]>, hairpins?: Array<[number|null, number|null, "cresc"|"dim"]>,
 *   ottava?: number[][], pedal?: number[][], glissandi?: number[][],
 *   voltas?: Array<[number, number, string, boolean?]>,
 *   brackets?: Array<[number, number, string?]>,
 *   barStyles?: Object<number, string>, startBar?: string, endBar?: string,
 *   signature?: StaffNote[], signatureRoom?: number, hideClef?: boolean, display?: { wave?: number, crossed?: number[], step?: number },
 *   tempo?: { duration: string, bpm: number }, multiRest?: number,
 *   barNumber?: number, name?: string, reach?: { minMidi: number, maxMidi: number } }} StaffSpec
 * @typedef {{ barlines: number[], beams?: number[][], tuplets?: number[][], slurs?: Array<[number|null, number|null]>,
 *   hairpins?: Array<[number|null, number|null, "cresc"|"dim"]> }} VoiceMarks
 * `voices` puts two voices or more on one stave (first stems up). `beams` ([first,
 * last] column indices, inclusive), `tuplets` ([first, last, notesOccupied?, number?])
 * and `barlines` (a bar line after each listed column) index the first voice. `lower` gives
 * them for each of the others, whose columns each need `at`, the tick they start on; a voice
 * alone in its bar then has its stems either way.
 * `figures` sit under the lowest voice. Accidentals "bar" reads the bar lines
 * too, so it suits a single-voice stave or one with `lower`. `staves` stacks specs into a system,
 * braced when `brace` is set; voices across staves must have equal durations.
 * A slur that comes from the line before, or carries on to the next, has null at that end.
 * Slurs, hairpins, ottava lines, pedal brackets, glissando lines and voltas ([first, last,
 * label, open?]) span first-voice columns. `brackets` ([first, last, label?]) mark out
 * groups of notes to ask about, above the first voice. `barStyles` styles the bar line
 * after a column, `startBar`/`endBar` the stave's own ends: "repeat-begin",
 * "repeat-end", "double", "final" or "none". `signature` draws a key signature sign by
 * sign at the given places (a learner's attempt, right or wrong) in place of
 * `keySignature`, with room for at least `signatureRoom` signs. `hideClef` leaves
 * the clef out for a question that asks for it, so the spec needs a `label`
 * that does not name it. `tempo` prints
 * a metronome mark above the stave. `barNumber` prints the number of the
 * stave's first bar above its start, for a system that continues a piece. `name` prints the part's
 * name to the left of its stave. `metre` is the time signature of a stave that does not print it, for the length
 * of its whole-bar rests. `multiRest` fills an otherwise empty stave
 * with one rest lasting that many bars. A `timeSignature` of "C" or "C|"
 * draws the common-time or alla breve sign. `reach` makes room above and below
 * the stave for every pitch in that MIDI range, so each can be clicked.
 *
 * `display` is for a single stave that decorates a page, never one to answer a question
 * from: it bends the stave (staff-display.js). The picture is cropped
 * close to the stave, so it suits notes no further out than one ledger line. Its ends
 * are open unless `startBar` or `endBar` is set. `wave` is how far it swings, and `crossed` lists
 * columns to put a small cross by, away from the stem, with the class `staff-crossed`. `step` sets the width of each
 * column, to fit more notes in. Notes and beams carry `--nth`, a beam that of its last note.
 *
 * Every note or chord has the class `staff-sounding`, voice by voice, so that
 * they can be coloured one by one.
 *
 * `glyph` draws one SMuFL sign from the Bravura font that VexFlow registers,
 * so the font arrives with the first hydrate that finds a glyph. Until then
 * (and wherever the font fails) the span shows its fallback text, the name
 * by default; `html.music-font` swaps the sign in.
 */
import M from "./music.js";
import RM from "./rhythm-model.js";
import staffDisplay from "./staff-display.js";

const VENDOR_SRC = "src/vendor/vexflow-bravura.js";
const FONTS = ["Bravura", "Academico"];
const SPACE = 10; // VexFlow's stave-line spacing in its own units
const DISPLAY_SCALE = 1.2;
const ACC_CODE = { "-2": "bb", "-1": "b", "0": "n", "1": "#", "2": "##" };
const ACC_KEY = { "-2": "bb", "-1": "b", "0": "", "1": "#", "2": "##" };
const SHARP_KEYS = ["C", "G", "D", "A", "E", "B", "F#", "C#"];
const FLAT_KEYS = ["C", "F", "Bb", "Eb", "Ab", "Db", "Gb", "Cb"];
const TOP_LINE = { treble: M.spelled("F", 0, 5), bass: M.spelled("A", 0, 3), alto: M.spelled("G", 0, 4), tenor: M.spelled("E", 0, 4), treble8: M.spelled("F", 0, 4) };
const CLEF_NAME = { treble8: "treble clef with an 8 below" };
const clefName = (clef) => CLEF_NAME[clef] || clef + " clef";
const vexClef = (clef) => (clef === "treble8" ? "treble" : clef);
const clefSign = (clef) => (clef === "treble8" ? "8vb" : undefined);
const DURATION_NAME = { ...RM.VALUE_NAME, 64: "hemidemisemiquaver" };

// `looks` describes the sign without naming it, so the text alternative of a
// "which ornament is this?" prompt does not give the answer away.
const ORNAMENT = {
  trill: { code: "tr", looks: "the letters tr" },
  upperMordent: { code: "mordent", looks: "a short zigzag" },
  lowerMordent: { code: "mordentInverted", looks: "a short zigzag with a vertical stroke" },
  turn: { code: "turn", looks: "a sideways S" },
  invertedTurn: { code: "turnInverted", looks: "a sideways S with a vertical stroke" },
};

// Articulation marks, also described by their look rather than their name.
// A fermata and the bowing marks sit above the note; the rest go on the
// notehead side.
const ARTICULATION = {
  staccato: { code: "a.", looks: "a dot" },
  staccatissimo: { code: "av", looks: "a small wedge" },
  tenuto: { code: "a-", looks: "a short line" },
  accent: { code: "a>", looks: "a sideways wedge (>)" },
  marcato: { code: "a^", looks: "an upright wedge (^)" },
  fermata: { code: "a@a", looks: "an arc over a dot", above: true },
  upBow: { code: "a|", looks: "a narrow V above", above: true },
  downBow: { code: "am", looks: "a square bracket open at the bottom above", above: true },
  harmonic: { code: "ah", looks: "a small circle above", above: true },
};
const STROKES = { 1: "one stroke", 2: "two strokes", 3: "three strokes" };

const TIME_SIGN = {
  C: { looks: "a C", ts: { numBeats: 4, beatValue: 4 } },
  "C|": { looks: "a C with a vertical line through it", ts: { numBeats: 2, beatValue: 2 } },
};

const BAR_STYLE = {
  "repeat-begin": { type: "REPEAT_BEGIN", looks: "a thick then thin bar line with two dots after it" },
  "repeat-end": { type: "REPEAT_END", looks: "a thin then thick bar line with two dots before it" },
  double: { type: "DOUBLE", looks: "a double bar line" },
  final: { type: "END", looks: "a thin then thick bar line" },
  none: { type: "NONE", looks: "" },
};

const TUPLET_NAME = { 2: "duplet", 3: "triplet", 4: "quadruplet", 5: "quintuplet", 6: "sextuplet", 7: "septuplet" };

function asColumn(c) { return Array.isArray(c) ? c : [c]; }
function columnsOf(list) { return (list || []).map(asColumn); }
const marksOf = (spec, v) => (v ? (spec.lower || [])[v - 1] : spec) || {};
const articulationsOf = ({ articulation }) => [].concat(articulation || []);
function voicesOf(spec) { return spec.voices ? spec.voices.map(columnsOf) : [columnsOf(spec.notes)]; }

function escapeAttr(s) {
  return String(s).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

// --- Text alternative (pure) ---------------------------------------------

// A note's place whatever its octave, as a mock paper compares them: "C on the treble clef".
function placeName(n, clef = "treble") { return `${M.spelledName(n)} on the ${clef} clef`; }

function noteName(n) { return M.spelledName(n, { unicode: false }) + n.octave; }

function durationWord(head) {
  return ["", "dotted ", "double-dotted "][head.dots || 0] + (DURATION_NAME[head.duration] || "crotchet");
}

const signsText = (signs = {}) => ["above", "below"].filter((side) => side in signs)
  .map((side) => ", which has a small " + (M.ACCIDENTAL_WORD[signs[side]] || "natural") + " sign " + side + " it").join("");

function columnText(col, figures) {
  const head = col[0];
  let text;
  if (head.gap && head.ticks) return "";
  if (head.gap) text = "a gap";
  else if (head.rest) text = durationWord(head) + " rest";
  else {
    text = col.map(noteName).join(" and ");
    if (head.duration) text += " " + durationWord(head);
    if (head.stem) text += " with its stem " + head.stem;
    const graces = head.grace ? graceNotes(head.grace) : [];
    if (graces.length) text = "small note" + (graces.length > 1 ? "s " : " ") + graces.map((chord) => chord.map(noteName).join(" and ")).join(", ") + (head.grace.slash ? " with a stroke through its stem" : "") + ", then " + text;
    if (head.ornament) text += " with " + ORNAMENT[head.ornament].looks + " above" + signsText(head.ornamentSigns);
    if (head.tremolo) text += " with " + STROKES[head.tremolo] + " through its stem";
    if (head.tremoloPair) text += " taking turns with the next, with " + STROKES[head.tremoloPair] + " between them";
    articulationsOf(head).forEach((a) => { text += " with " + ARTICULATION[a].looks; });
    if (head.arpeggio) text += " with a wavy vertical line before it";
  }
  if (head.fingering != null) text += " with the number " + head.fingering + " above";
  if (head.text) text += " with the word " + head.text + " above";
  if (head.dynamic) text += " marked " + head.dynamic;
  if (head.mark) text += " (marked)";
  if (head.tiedFrom) text += " tied from the note before";
  if (head.tieToNext) text += head.ties ? " (" + head.ties.map((i) => noteName(col[i])).join(" and ") + " tied to the next)" : " tied to the next";
  if (head.clef) text = "change to the " + clefName(head.clef) + ", " + text;
  if (figures && figures.length) text += " (figures " + figures.join(" ") + ")";
  return text;
}

// Bar lines and tuplets are those of the voice, figures the lowest's.
function voiceText(columns, spec, v, lowest) {
  const first = v === 0;
  const { barlines, tuplets } = marksOf(spec, v);
  const bars = new Set(barlines || []);
  const tupletCols = new Map();
  (tuplets || []).forEach(([a, b, , number = b - a + 1]) => {
    const word = TUPLET_NAME[number] || number + "-note tuplet";
    for (let i = a; i <= b; i++) tupletCols.set(i, word);
  });
  const items = [];
  const styles = first ? spec.barStyles || {} : {};
  if (first && spec.startBar) items.push(BAR_STYLE[spec.startBar].looks);
  columns.forEach((col, i) => {
    let t = columnText(col, lowest && spec.figures ? spec.figures[i] : null);
    if (t && tupletCols.has(i)) t += " (" + tupletCols.get(i) + ")";
    items.push(t);
    if (i === columns.length - 1) return;
    if (styles[i]) items.push(BAR_STYLE[styles[i]].looks);
    else if (bars.has(i)) items.push("bar line");
  });
  if (first && spec.endBar) items.push(BAR_STYLE[spec.endBar].looks);
  return items.filter(Boolean).join(", ");
}

const span = (a, b) => "notes " + (a + 1) + "-" + (b + 1);
const isDynamicLetters = (text) => /^[pmfrsz]+$/.test(text);

// "Treble clef, key signature 2 sharps. Notes: D4, F#4, A4."
function describeStave(spec) {
  const clef = spec.clef || "treble";
  let head = M.capitalise(clefName(clef));
  const sig = spec.keySignature;
  if (sig && typeof sig.count === "number" && sig.count !== 0) {
    head += ", key signature " + M.sigCount(sig);
  }
  if (spec.timeSignature) head += ", time signature " + (TIME_SIGN[spec.timeSignature] ? TIME_SIGN[spec.timeSignature].looks : spec.timeSignature);
  if (spec.barNumber) head += ", from bar " + spec.barNumber;
  if (spec.tempo) head += ", marked " + durationWord(spec.tempo) + " = " + spec.tempo.bpm + " above";
  const parts = [head];
  if (spec.multiRest) parts.push("A thick bar along the middle line with the number " + spec.multiRest + " above it");
  const voices = voicesOf(spec);
  if (voices.length > 1) {
    voices.forEach((v, i) => {
      let which = "Voice " + (i + 1);
      if (i === 0) which = "Upper voice";
      else if (i === voices.length - 1) which = "Lower voice";
      parts.push(which + ": " + voiceText(v, spec, i, i === voices.length - 1));
    });
  } else if (voices[0].length) {
    parts.push("Notes: " + voiceText(voices[0], spec, 0, true));
  }
  voices.forEach((_, i) => {
    const marks = marksOf(spec, i);
    const found = (marks.beams && marks.beams.length ? ["Beamed groups: " + marks.beams.map(([a, b]) => span(a, b)).join(", ")] : []).concat(spans(marks));
    if (i && found.length) found[0] = "In voice " + (i + 1) + ": " + found[0];
    parts.push(...found);
  });
  return parts.join(". ") + ".";
}

function spans(spec) {
  const out = [];
  const broken = (a, b) => (a == null ? " from the line before " + (b == null ? "carries on to the next line" : "ends on note " + (b + 1))
    : " runs from note " + (a + 1) + " to the next line");
  (spec.slurs || []).forEach(([a, b]) => out.push("A curved line" + (a == null || b == null ? broken(a, b) : " joins " + span(a, b))));
  (spec.hairpins || []).forEach(([a, b, kind]) =>
    out.push((kind === "dim" ? "A closing wedge (>)" : "An opening wedge (<)") + (a == null || b == null ? broken(a, b) : " under " + span(a, b))));
  (spec.ottava || []).forEach(([a, b]) => out.push("8va and a dashed line over " + span(a, b)));
  (spec.pedal || []).forEach(([a, b]) => out.push("Ped. and a bracket under " + span(a, b)));
  (spec.glissandi || []).forEach(([a, b]) => out.push("A straight line runs from note " + (a + 1) + " to note " + (b + 1)));
  (spec.brackets || []).forEach(([a, b, label]) =>
    out.push("A bracket" + (label ? " labelled " + label : "") + " over " + (a === b ? "note " + (a + 1) : span(a, b))));
  (spec.voltas || []).forEach(([a, b, label, open]) =>
    out.push("A " + (open ? "bracket open at its end" : "closed bracket") + " labelled " + label + " over " + span(a, b)));
  return out;
}

function describe(spec) {
  return M.spokenAccidentals(spec.staves ? describeStaves(spec) : describeStave(spec));
}

function describeStaves(spec) {
  const kind = spec.brace ? "Grand staff" : spec.staves.length + " staves";
  const names = ["Upper stave", "Lower stave"];
  return kind + ". " + spec.staves.map((s, i) =>
    (s.name ? M.capitalise(s.name) : spec.staves.length === 2 ? names[i] : "Stave " + (i + 1)) + ": " + describeStave(s)).join(" ");
}

// --- Inline signs (pure) ------------------------------------------------

// [SMuFL codepoint, drop, size]. Bravura is a scoring font: it registers
// each sign against a staff whose bottom line is the baseline, so many signs
// hang below it. `drop` is how far, in staff spaces, from the bBoxSW of
// Bravura's metadata; one staff space is a quarter of the sign's em. A
// dynamic's descender stays below the baseline, as text's does. Marks drawn
// small for the staff take the full SIGN_EM, notes and tall signs a fraction.
const SIGN_EM = 1.75;
const NOTE = 0.72, ACC = 0.85, TALL = 0.5;
const GLYPHS = {
  breve: ["\uE1D0", 0.67, NOTE],
  semibreve: ["\uE1D2", 0.55, NOTE],
  minim: ["\uE1D3", 0.58, NOTE],
  crotchet: ["\uE1D5", 0.56, NOTE],
  quaver: ["\uE1D7", 0.55, NOTE],
  semiquaver: ["\uE1D9", 0.55, NOTE],
  demisemiquaver: ["\uE1DB", 0.55, NOTE],
  "breve rest": ["\uE4E2", 0, NOTE],
  // The two rests are the same block, told apart by the line it hangs from or sits on.
  "semibreve rest": ["\uE4F4", 0.54, NOTE],
  "minim rest": ["\uE4F5", 0.01, NOTE],
  "crotchet rest": ["\uE4E5", 1.5, NOTE],
  "quaver rest": ["\uE4E6", 1, NOTE],
  "semiquaver rest": ["\uE4E7", 2, NOTE],
  "treble clef": ["\uE050", 2.63, TALL],
  "bass clef": ["\uE062", 2.54, TALL],
  "C clef": ["\uE05C", 2.02, TALL],
  sharp: ["\uE262", 1.39, ACC],
  flat: ["\uE260", 0.7, ACC],
  natural: ["\uE261", 1.34, ACC],
  "double sharp": ["\uE263", 0.5, ACC],
  "double flat": ["\uE264", 0.7, ACC],
  pianissimo: ["\uE52B", 0],
  piano: ["\uE520", 0],
  "mezzo-piano": ["\uE52C", 0],
  "mezzo-forte": ["\uE52D", 0],
  forte: ["\uE522", 0],
  fortissimo: ["\uE52F", 0],
  sforzando: ["\uE539", 0],
  fortepiano: ["\uE534", 0],
  "crescendo hairpin": ["\uE53E", 0],
  "diminuendo hairpin": ["\uE53F", 0],
  accent: ["\uE4A0", 0],
  staccato: ["\uE4A2", 0],
  tenuto: ["\uE4A4", 0],
  staccatissimo: ["\uE4A6", 0.01],
  marcato: ["\uE4AC", 0],
  fermata: ["\uE4C0", 0.01],
  "up bow": ["\uE612", 0],
  "down bow": ["\uE610", 0],
  arpeggio: ["\uE63C", 0.04, TALL],
  "common time": ["\uE08A", 1, ACC],
  "alla breve": ["\uE08B", 1.44, ACC],
  trill: ["\uE566", 0.04],
  turn: ["\uE567", 0],
  "inverted turn": ["\uE569", 0.29],
  "upper mordent": ["\uE56C", 0],
  "lower mordent": ["\uE56D", 0.29],
  acciaccatura: ["\uE560", 0.33, NOTE],
  appoggiatura: ["\uE562", 0.32, NOTE],
  "grace notes": ["\uE562\uE562", 0.32, NOTE],
  segno: ["\uE047", 0.11, TALL],
  coda: ["\uE048", 0.63, TALL],
  "da capo": ["\uE046", 0.04, ACC],
  "dal segno": ["\uE045", 0.04, ACC],
  "start repeat": ["\uE040", 0, TALL],
  "end repeat": ["\uE041", 0, TALL],
  pedal: ["\uE650", 0.03, ACC],
  "pedal release": ["\uE655", 0, ACC],
  ottava: ["\uE511", 0.04, ACC],
};
const AUGMENTATION_DOT = "\uE1E7";
/** @type {Array<[string, number]>} */
const DOTS = [["double-dotted ", 2], ["dotted ", 1]];
const DOTTABLE = new Set(Object.values(DURATION_NAME));

function glyphNames() { return Object.keys(GLYPHS); }
/** The character that draws a sign in the Bravura font. */
function glyphCode(name) { return GLYPHS[name][0]; }

// `name` may carry a "dotted " or "double-dotted " prefix for note values and rests.
// opts.fallback: text shown until the font is ready (default: the name).
// opts.beside: the name is already printed next to the sign, so the sign is
// hidden from screen readers and has no fallback of its own.
function glyph(name, opts) {
  const o = opts || {};
  const [prefix, dots] = DOTS.find(([p]) => name.startsWith(p)) || /** @type {[string, number]} */ (["", 0]);
  const base = name.slice(prefix.length);
  const entry = GLYPHS[base];
  if (!entry || (dots && !DOTTABLE.has(base.replace(/ rest$/, "")))) throw new Error("Unknown music glyph: " + name);
  const [code, drop, size = 1] = entry;
  const style = `vertical-align:${drop / 4}em;font-size:${+(SIGN_EM * size).toFixed(3)}em`;
  const sign = `<span class="music-glyph-sign" aria-hidden="true" style="${style}">${code}${AUGMENTATION_DOT.repeat(dots)}</span>`;
  if (o.beside) return `<span class="music-glyph" aria-hidden="true">${sign}</span>`;
  const fallback = o.fallback === undefined ? name : o.fallback;
  return `<span class="music-glyph" role="img" aria-label="${escapeAttr(name)}">${sign}`
    + `<span class="music-glyph-fallback" aria-hidden="true">${escapeAttr(fallback)}</span></span>`;
}

function glyphBeside(name) { return glyph(name, { beside: true }); }

// Signs whose names are never the answer to a question that prints them.
const CHOICE_SIGNS = { sharp: "sharp", flat: "flat", natural: "natural", "double sharp": "double sharp", "double flat": "double flat",
  "treble clef": "treble clef", "bass clef": "bass clef", "alto clef": "C clef", "tenor clef": "C clef" };

function nameWithGlyph(name) { return `${glyphBeside(CHOICE_SIGNS[name] || name)} ${name}`; }

function dynamicMarks(text) {
  return String(text).replace(/^[pmfrsz]+(?= \()/, (letters) => `<i class="dynamic-mark">${letters}</i>`);
}

function choiceHTML(choice) {
  const html = isValueName(choice) ? signValues(choice) : choice in CHOICE_SIGNS ? nameWithGlyph(choice) : dynamicMarks(choice);
  return html === choice ? choice : `<span>${html}</span>`;
}

const VALUE_NAMES = new RegExp(`\\b(${DOTS.map(([p]) => p).join("|")})?((?:${Object.values(DURATION_NAME).join("|")})(?: rest)?)(s?)\\b`, "g");

function signValues(text) {
  return String(text).replace(VALUE_NAMES, (text, prefix, base) =>
    (GLYPHS[base] ? `${glyphBeside((prefix || "") + base)} ${text}` : text));
}

function isValueName(text) {
  const rest = String(text).replace(VALUE_NAMES, "");
  return rest !== String(text) && /^(?:\s|\b(?:a|and|two|three|four)\b)*$/.test(rest);
}

// --- Systems (pure) ------------------------------------------------------

// Column ranges a system break must not cut through.
const SPAN_KEYS = ["beams", "tuplets", "slurs", "hairpins", "ottava", "pedal", "glissandi", "voltas", "brackets"];

// Where each system ends: about equal systems of at most `max` columns,
// breaking after a bar line when one is near, and never inside a beam,
// tuplet, slur or other span, nor across a tie, unless no other break fits.
function systemEnds(spec, max) {
  const cols = columnsOf(spec.notes);
  const n = cols.length;
  const spans = SPAN_KEYS.flatMap((k) => spec[k] || []);
  const bars = new Set((spec.barlines || []).concat(Object.keys(spec.barStyles || {}).map(Number)));
  const breakable = (c) => !cols[c][0].tieToNext && !spans.some(([a, b]) => a <= c && c < b);
  const ends = [];
  let start = 0;
  while (n - start > max) {
    const ideal = start + Math.round((n - start) / Math.ceil((n - start) / max)) - 1;
    const reach = Math.max(1, Math.floor(max / 4));
    const options = [];
    for (let c = start; c <= Math.min(start + max - 1, n - 2); c++) if (breakable(c)) options.push(c);
    const nearest = (list) => list.reduce((a, b) => (Math.abs(b - ideal) < Math.abs(a - ideal) ? b : a));
    const barred = options.filter((c) => bars.has(c) && Math.abs(c - ideal) <= reach);
    const end = barred.length ? nearest(barred) : options.length ? nearest(options) : start + max - 1;
    ends.push(end);
    start = end + 1;
  }
  ends.push(n - 1);
  return ends;
}

/** The part of each slur or hairpin over columns first..last, counted from `first`, null at an end that is outside them. */
function clipSpans(spans, first, last) {
  return (spans || []).map(([a, b, ...rest]) => [a ?? -Infinity, b ?? Infinity, ...rest]).filter(([a, b]) => a <= last && b >= first)
    .map(([a, b, ...rest]) => [a < first ? null : a - first, b > last ? null : b - first, ...rest]);
}

// Columns first..last of a stave, as the stave of one system.
function cut(spec, first, last, { isFirst, isLast }) {
  const inside = (c) => c >= first && c <= last;
  const part = Object.assign({}, spec, { notes: spec.notes.slice(first, last + 1) });
  SPAN_KEYS.forEach((k) => {
    if (spec[k]) part[k] = spec[k].filter(([a, b]) => inside(a) && inside(b)).map((r) => [r[0] - first, r[1] - first].concat(r.slice(2)));
  });
  ["slurs", "hairpins"].forEach((k) => { if (spec[k]) part[k] = clipSpans(spec[k], first, last); });
  if (spec.barlines) part.barlines = spec.barlines.filter((c) => c >= first && c < last).map((c) => c - first);
  if (spec.barStyles) {
    part.barStyles = Object.fromEntries(Object.entries(spec.barStyles)
      .filter(([c]) => +c >= first && +c < last).map(([c, style]) => [+c - first, style]));
  }
  if (spec.figures) part.figures = spec.figures.slice(first, last + 1);
  if (!isFirst) ["timeSignature", "signature", "signatureRoom", "startBar", "tempo"].forEach((k) => delete part[k]);
  if (!isLast) {
    const style = (spec.barStyles || {})[last];
    if (style) part.endBar = style;
    else if ((spec.barlines || []).includes(last)) delete part.endBar;
    else part.endBar = "none";
  }
  return part;
}

// A single-voice spec as systems of at most `maxColumns` columns, each with
// its column indices re-based. The clef and key signature start every
// system; the time signature, a written signature and the start bar belong
// to the first, the end bar to the last. A system that stops mid-bar ends
// without a bar line.
function wrap(spec, maxColumns) {
  if (spec.staves && !spec.staves.some(({ voices }) => voices)) return wrapStaves(spec, maxColumns);
  const n = columnsOf(spec.notes).length;
  if (spec.voices || spec.staves || n <= maxColumns) return [{ first: 0, last: n - 1, spec }];
  return systemEnds(spec, maxColumns).map((last, i, ends) => {
    const first = i ? ends[i - 1] + 1 : 0;
    return { first, last, spec: cut(spec, first, last, { isFirst: i === 0, isLast: i === ends.length - 1 }) };
  });
}

// Staves are broken together, and only at bar lines, by which each finds its own columns.
function wrapStaves(spec, maxColumns) {
  const bars = spec.staves.map(({ notes, barlines = [] }) => {
    const ends = barlines.filter((c) => c < notes.length - 1).sort((a, b) => a - b).concat(notes.length - 1);
    return ends.map((last, i) => [i ? ends[i - 1] + 1 : 0, last]);
  });
  const count = Math.max(...bars.map((list) => list.length));
  const widthOf = (b) => Math.max(...bars.map((list) => (list[b] ? list[b][1] - list[b][0] + 1 : 0)));
  const systems = [];
  let room = 0;
  for (let b = 0; b < count; b++) {
    const width = widthOf(b);
    if (!b || width > room) { systems.push([b, b]); room = maxColumns; } else systems[systems.length - 1][1] = b;
    room -= width;
  }
  return systems.map(([from, to], i) => {
    const ranges = bars.map((list, s) => {
      const end = spec.staves[s].notes.length;
      return [list[from] ? list[from][0] : end, list[to] ? list[to][1] : end - 1];
    });
    const staves = spec.staves.map((stave, s) => Object.assign(
      cut(stave, ranges[s][0], ranges[s][1], { isFirst: i === 0, isLast: i === systems.length - 1 }), i > 0 && s === 0 && { barNumber: from + 1 }));
    return { ranges, spec: Object.assign({}, spec, { staves }) };
  });
}

// --- Placeholder (pure) --------------------------------------------------

function staffHTML(spec) {
  const label = escapeAttr(spec.label || describe(spec));
  const json = escapeAttr(JSON.stringify(spec));
  return `<div class="staff" role="img" aria-label="${label}" data-staff="${json}"></div>`;
}

// Matches what staffHTML writes, capturing the label.
const STAFF_PLACEHOLDER = /<div class="staff" role="img" aria-label="([^"]*)"[^>]*><\/div>/;
// A sign's private-use character means nothing outside the music font.
const GLYPH_SIGN = /<span class="music-glyph-sign"[^>]*>[^<]*<\/span>/;
const TAG_OR_STAFF = new RegExp([STAFF_PLACEHOLDER, GLYPH_SIGN, /<[^>]*>/].map((r) => r.source).join("|"), "g");
const unescapeAttr = (s) => s.replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");

function isStaffHTML(html) { return STAFF_PLACEHOLDER.test(String(html)); }

const STAFF_DATA = /<div class="staff"[^>]* data-staff="([^"]*)"/g;

function staffSpecs(html) {
  return [...String(html).matchAll(STAFF_DATA)].map((m) => JSON.parse(unescapeAttr(m[1])));
}

function plainText(html, skipStaves) {
  return String(html).replace(TAG_OR_STAFF, (_, label) => (label === undefined || skipStaves ? "" : ` ${unescapeAttr(label)} `))
    .replace(/\s+/g, " ").trim();
}

// --- Loading -------------------------------------------------------------

let _loading = null;
let _ready = false;

function isReady() { return _ready; }

/** @returns {Promise<void>} */
function injectVendor() {
  return new Promise((resolve, reject) => {
    const doc = globalThis.document;
    if (!doc || !doc.head) { reject(new Error("No document to load VexFlow into")); return; }
    const el = doc.createElement("script");
    el.src = VENDOR_SRC;
    el.onload = () => resolve();
    el.onerror = () => reject(new Error("Could not load " + VENDOR_SRC));
    doc.head.appendChild(el);
  });
}

function load() {
  if (_loading) return _loading;
  _loading = (globalThis.VexFlow ? Promise.resolve() : injectVendor())
    // The bundle registers both fonts from embedded data URIs on load;
    // VexFlow.loadFonts would fetch second copies from a CDN.
    .then(() => {
      const fonts = globalThis.document && globalThis.document.fonts;
      if (!fonts || !fonts.load) return; // jsdom: glyphs lay out from VexFlow's metrics
      return Promise.all(FONTS.map((f) => fonts.load('16px "' + f + '"'))).catch(() => {});
    })
    .then(() => {
      globalThis.VexFlow.setFonts(...FONTS);
      _ready = true;
      const root = globalThis.document && globalThis.document.documentElement;
      if (root) root.classList.add("music-font");
    });
  _loading.catch(() => { _loading = null; });
  return _loading;
}

// --- Drawing -------------------------------------------------------------

function topLine(clef) { return M.diatonic(TOP_LINE[clef]); }
function middleLine(clef) { return topLine(clef || "treble") - 4; }

// A semibreve rest hangs from the line above the middle one, where the others sit.
function restKey(head, clef) { return vfKey(M.fromDiatonic(middleLine(clef) + (head.duration === "w" ? 2 : 0))); }

// The note furthest from the middle line decides. Where the furthest above and
// below are equally far, the side with more notes does, and failing that, down.
function stemWay(columns, clef) {
  const places = columns.filter(([head]) => !head.rest && !head.gap).flat().map((n) => M.diatonic(n) - middleLine(clef));
  const balance = Math.max(...places) + Math.min(...places) || places.reduce((sum, p) => sum + Math.sign(p), 0);
  return balance < 0 ? "up" : "down";
}

function vfKey(n) { return n.letter.toLowerCase() + ACC_KEY[String(n.accidental)] + "/" + n.octave; }

// Where each sign of a key signature sits, in stave spaces below the top
// line, in the order the signs are written. These are VexFlow's own tables,
// so a signature the learner writes is judged against the one it engraves:
// the other clefs shift the treble pattern, and tenor-clef sharps start low
// to keep the sharps inside the stave.
const SIG_LINES = { sharp: [0, 1.5, -0.5, 1, 2.5, 0.5, 2], flat: [2, 0.5, 2.5, 1, 3, 1.5, 3.5] };
const SIG_SHIFT = { treble: 0, treble8: 0, alto: 0.5, bass: 1, tenor: -0.5 };
const TENOR_SHARP_LINES = [3, 1, 2.5, 0.5, 2, 0, 1.5];
const SIG_STEP = 11; // horizontal room for one sign, in VexFlow units
const SIG_CODE = { 1: GLYPHS.sharp[0], "-1": GLYPHS.flat[0], 0: GLYPHS.natural[0] };

// The notes a key signature marks, in writing order and at their standard
// line or space for `clef`: [{ letter, accidental, octave }].
function keySignatureNotes(sig, clef) {
  if (!sig || !sig.count) return [];
  const type = sig.count > 0 ? "sharp" : "flat";
  const c = clef || "treble";
  const lines = c === "tenor" && type === "sharp" ? TENOR_SHARP_LINES : SIG_LINES[type].map((l) => l + SIG_SHIFT[c]);
  const top = topLine(c);
  return sig.accidentals.map((letter, i) => {
    const n = M.fromDiatonic(top - Math.round(lines[i] * 2));
    if (n.letter !== letter) throw new Error(`Key signature position mismatch: ${letter} in ${c}`);
    return { letter, accidental: type === "sharp" ? 1 : -1, octave: n.octave };
  });
}

function vexKeySignature(sig) {
  if (!sig || !sig.count) return null;
  return sig.count > 0 ? SHARP_KEYS[sig.count] : FLAT_KEYS[-sig.count];
}

// "auto" judges each note on its own, printing an accidental wherever the
// note departs from the key signature; "all" also prints accidentals the key
// signature already supplies; "bar" follows engraving practice, where an
// accidental lasts to the bar line, so a later note on the same line or space
// needs a sign (a natural, say) only when it differs from the one in force;
// "each" prints what either "auto" or "bar" would.
function accidentalTracker(sig, mode) {
  let inForce = {};
  return {
    of(n) {
      if (mode === "none") return null;
      const keyAcc = M.keyAccidental(sig, n.letter);
      if (mode === "all") return n.accidental === 0 && keyAcc === 0 ? null : ACC_CODE[String(n.accidental)];
      const departs = n.accidental !== keyAcc;
      if (mode !== "bar" && mode !== "each") return !departs ? null : ACC_CODE[String(n.accidental)];
      const at = n.letter + n.octave;
      const current = at in inForce ? inForce[at] : keyAcc;
      inForce[at] = n.accidental;
      return n.accidental === current && !(mode === "each" && departs) ? null : ACC_CODE[String(n.accidental)];
    },
    newBar() { inForce = {}; },
  };
}

// How VexFlow places a note on a stave with `clef`.
const vexStave = (clef) => ({ clef: vexClef(clef), ...(clef === "treble8" && { octaveShift: -1 }) });

function vexDuration(head) {
  const d = head.duration === "breve" ? "1/2" : (head.duration || "q");
  return d + "d".repeat(head.dots || 0);
}

function withDots(VF, note, head) {
  for (let i = 0; i < (head.dots || 0); i++) VF.Dot.buildAndAttach([note], { all: true });
  return note;
}

// The text font has no double sharp, and its fallback is too small to read.
// A suspension's two figures, "4-3", are printed side by side.
const figureGlyphs = (figure) => String(figure).replace("𝄪", "×").replace("-", " ");

const graceNotes = (grace) => grace.notes || [[grace.note]];

function graceGroup(VF, grace, clef, accidentals) {
  const chords = graceNotes(grace);
  const notes = chords.map((chord) => {
    const g = new VF.GraceNote({ keys: chord.map(vfKey), duration: chords.length > 1 ? "16" : "8", slash: !!grace.slash, ...vexStave(clef) });
    chord.forEach((n, i) => {
      const acc = accidentals.of(n);
      if (acc) g.addModifier(new VF.Accidental(acc), i);
    });
    return g;
  });
  const group = new VF.GraceNoteGroup(notes, true);
  return notes.length > 1 ? group.beamNotes() : group;
}

function ornamentSign(VF, { ornament, ornamentSigns }) {
  const { above, below } = ornamentSigns || {};
  const sign = new VF.Ornament(ORNAMENT[ornament].code);
  if (above != null) sign.setUpperAccidental(ACC_CODE[above]);
  if (below != null) sign.setLowerAccidental(ACC_CODE[below]);
  return sign;
}

const SEMIBREVE = RM.valueTicks("w", 0);
const STEM = { up: 1, down: -1 };
const stemSign = (columns, clef) => STEM[columns[0][0].stem || stemWay(columns, clef)];

// `stem` is "up" or "down" for a voice sharing its stave, else null.
// `barLength` is given for a semibreve rest that lasts a whole bar.
function buildNote(VF, col, clef, accidentals, stem, barLength) {
  const head = col[0];
  const duration = vexDuration(head);
  if (head.gap) return new VF.GhostNote({ duration, ...(head.ticks && { durationOverride: new VF.Fraction(Math.round(head.ticks), SEMIBREVE) }) });
  if (head.rest) return withDots(VF, withMark(VF, new VF.StaveNote({ keys: [restKey(head, clef)], duration: duration + "r", ...vexStave(clef), durationOverride: barLength }), head), head);
  const note = new VF.StaveNote({ keys: col.map(vfKey), duration, ...vexStave(clef), stemDirection: stem ? STEM[stem] : stemSign([col], clef) });
  if (head.grace) note.addModifier(graceGroup(VF, head.grace, clef, accidentals), 0);
  col.forEach((n, i) => {
    const acc = accidentals.of(n);
    if (acc) note.addModifier(new VF.Accidental(acc), i);
  });
  if (head.ornament) note.addModifier(ornamentSign(VF, head), 0);
  if (head.tremolo) note.addModifier(new VF.Tremolo(head.tremolo), 0);
  if (head.arpeggio) note.addStroke(0, new VF.Stroke(VF.Stroke.Type.ARPEGGIO_DIRECTIONLESS, { allVoices: false }));
  if (head.fingering != null) {
    note.addModifier(new VF.Annotation(String(head.fingering)).setFont("Academico", 13, "bold")
      .setVerticalJustification(VF.Annotation.VerticalJustify.TOP), 0);
  }
  if (head.dynamic) {
    const letters = isDynamicLetters(head.dynamic);
    note.addModifier(new VF.Annotation(head.dynamic).setFont("Academico", letters ? 16 : 14, letters ? "bold" : "normal", "italic")
      .setVerticalJustification(VF.Annotation.VerticalJustify.BOTTOM), 0);
  }
  return withDots(VF, withMark(VF, note, head), head);
}

const MARK = "*";
function withMark(VF, note, head) {
  if (head.mark) {
    note.addModifier(new VF.Annotation(MARK).setFont("Academico", 16, "bold")
      .setVerticalJustification(VF.Annotation.VerticalJustify.TOP), 0);
  }
  return note;
}

// Goes on after any beam has settled the stem: a mark sits on the notehead side.
function addArticulation(VF, note, head) {
  articulationsOf(head).forEach((name) => {
    const art = ARTICULATION[name];
    if (head.rest && !art.above) return;
    const below = !art.above && note.getStemDirection() === 1;
    note.addModifier(new VF.Articulation(art.code).setPosition(below ? VF.Modifier.Position.BELOW : VF.Modifier.Position.ABOVE), 0);
  });
}

function timeSig({ timeSignature, metre = timeSignature }) {
  if (TIME_SIGN[metre]) return TIME_SIGN[metre].ts;
  const m = /^(\d+)\/(\d+)$/.exec(metre || "");
  return m ? { numBeats: +m[1], beatValue: +m[2] } : { numBeats: 4, beatValue: 4 };
}

// Every [voice, column], in the order they sound where the columns say when that is.
function columnOrder(columns, spec) {
  const all = columns.flatMap((cols, v) => cols.map((_, c) => [v, c]));
  return spec.lower ? all.sort(([v, c], [w, d]) => columns[v][c][0].at - columns[w][d][0].at || v - w) : all;
}

// Whether a voice has a bar of its stave to itself, so that its stems may go either way.
function aloneIn(spec, columns, barsOf) {
  if (columns.length === 1) return () => true;
  if (!spec.lower) return () => false;
  const barAt = columns.map((cols, v) => { let bar = 0; return cols.map((_, c) => (barsOf[v].has(c - 1) ? ++bar : bar)); });
  const sounding = columns.map((cols, v) => new Set(cols.flatMap(([head], c) => (head.gap ? [] : [barAt[v][c]]))));
  return (v, c) => sounding.every((bars, w) => w === v || !bars.has(barAt[v][c]));
}

// The ties from a column to the next, one that ends or begins outside the stave hanging open.
function tiesOf(VF, col, note, next, nextNote) {
  const [head] = col;
  if (head.gap || head.rest) return [];
  const tie = (firstNote, lastNote, from, to) => new VF.StaveTie({ firstNote, lastNote, firstIndexes: from, lastIndexes: to });
  const out = head.tiedFrom ? [tie(null, note, head.tiedFrom, head.tiedFrom)] : [];
  if (!head.tieToNext) return out;
  const isBlank = !next || !!next[0].ticks;
  (head.ties || col.map((_, i) => i)).forEach((i) => {
    const same = isBlank ? -1 : next.findIndex((n) => n.letter && M.sameSpelling(n, col[i]));
    const to = same < 0 && !isBlank && !head.ties && i < next.length ? i : same;
    if (to >= 0) out.push(tie(note, nextNote, [i], [to]));
    else if (isBlank || head.ties) out.push(tie(note, null, [i], [i]));
  });
  return out;
}

// The highest and lowest point of a note with its stem and signs.
function edges({ note, head }) {
  const ys = note.getYs();
  const half = head.rest ? SPACE * 1.2 : SPACE / 2;
  let top = Math.min(...ys) - half;
  let bottom = Math.max(...ys) + half;
  if (!head.rest && note.hasStem()) {
    const { topY: tip } = note.getStemExtents();
    top = Math.min(top, tip);
    bottom = Math.max(bottom, tip);
  }
  const signs = articulationsOf(head);
  const above = signs.filter((name) => ARTICULATION[name].above || note.getStemDirection() === -1).length;
  if (!head.rest) bottom += (signs.length - above) * SIGN_ROOM;
  return { top: top - (above + (head.ornament ? 1.5 : 0)) * SIGN_ROOM, bottom };
}
const SIGN_ROOM = 10;

// Something to draw once the notes have their places.
function drawnLater(draw) {
  let ctx = null;
  const extra = { setContext: (c) => { ctx = c; return extra; }, draw: () => draw(ctx) };
  return extra;
}

// A slur from the first of `under` to the last, clear of those between: above them, unless
// every stem points up or they are the lower voice of a shared stave.
function slurOver(under, voice, { isOpen, isUnfinished, arcs, tops }) {
  return drawnLater((ctx) => {
    const sounding = under.filter(({ head }) => !head.rest);
    const isShared = under.some((u) => !u.isAlone);
    const isAbove = isShared ? voice === 0 : sounding.some(({ note }) => note.getStemDirection() === -1 || !note.hasStem());
    const way = isAbove ? -1 : 1;
    const points = under.map((u) => {
      const { top, bottom } = edges(u);
      return { x: u.note.getAbsoluteX() + HEAD_WIDTH / 2, y: (isAbove ? top : bottom) + way * 4 };
    });
    const stave = under[0].note.checkStave();
    const from = { ...points[0], ...(isOpen && { x: stave.getNoteStartX() - 8 }) };
    const to = { ...points[points.length - 1], ...(isUnfinished && { x: stave.getX() + stave.getWidth() }) };
    const width = Math.max(1, to.x - from.x);
    let height = Math.min(24, 8 + width * 0.05);
    let lift = 0; // how far both ends move out so that the slur needs no steep rise
    points.slice(isOpen ? 0 : 1, isUnfinished ? undefined : -1).forEach(({ x, y }) => {
      const t = Math.min(0.95, Math.max(0.05, (x - from.x) / width));
      const need = way * (y - (from.y + (to.y - from.y) * t));
      height = Math.max(height, Math.min(need / (3 * t * (1 - t)), 24 + width * 0.12));
      lift = Math.max(lift, need - 3 * t * (1 - t) * height);
    });
    const [y1, y2] = [from.y + way * lift, to.y + way * lift];
    if (isAbove) {
      const y = Math.min(y1, y2) - height * 0.75;
      arcs.push({ from: from.x, to: to.x, y });
      tops.push(y - 2);
    }
    const curve = (bow) => [from.x + width * 0.25, y1 + way * bow, to.x - width * 0.25, y2 + way * bow];
    const [a, b, c, d] = curve(height);
    const [e, f, g, h] = curve(height + 2.5);
    ctx.beginPath();
    ctx.moveTo(from.x, y1);
    ctx.bezierCurveTo(a, b, c, d, to.x, y2);
    ctx.bezierCurveTo(g, h, e, f, from.x, y1);
    ctx.closePath();
    ctx.fill();
  });
}
const HEAD_WIDTH = 12;

// The words of a stave in italics over their columns, clear of the notes and slurs below
// them and of the words before.
function wordsOver(notes, columns, arcs, tops) {
  return drawnLater((ctx) => {
    const all = columns.flatMap((cols, v) => cols.flatMap(([head], c) => (head.gap ? [] : [{ note: notes[v][c], head }])));
    const drawn = [];
    ctx.save();
    ctx.setFont("Academico", 14, "normal", "italic");
    columns[0].forEach(([head], c) => {
      if (!head.text) return;
      const note = notes[0][c];
      const stave = note.checkStave();
      const { width } = ctx.measureText(head.text);
      const x = Math.max(stave.getX(), Math.min(note.getAbsoluteX() - 2, stave.getX() + stave.getWidth() - width));
      const end = x + width;
      const below = all.filter((u) => u.note.getAbsoluteX() + HEAD_WIDTH > x && u.note.getAbsoluteX() < end + 2);
      let y = Math.min(stave.getYForLine(0) - 15, ...arcs.filter((a) => a.to > x && a.from < end).map((a) => a.y - 5), ...below.map((u) => edges(u).top - 5 - (u.head.mark || u.head.fingering != null ? 14 : 0)));
      drawn.filter((d) => d.end + 6 > x && Math.abs(d.y - y) < 14).forEach((d) => { y = Math.min(y, d.y - 14); });
      drawn.push({ end, y });
      tops.push(y - 14);
      ctx.fillText(head.text, x, y);
    });
    ctx.restore();
  });
}

const isSemibreveRest = ({ rest, gap, duration, dots }) => !!rest && !gap && duration === "w" && !dots;

// Builds one stave's voices; `notes[v][c]` is the VexFlow note for column c.
function buildStave(VF, spec) {
  const clef = spec.clef || "treble";
  const sig = spec.keySignature || null;
  const mode = spec.accidentals || "auto";
  const columns = voicesOf(spec);
  const barsOf = columns.map((_, v) => new Set((spec.lower ? marksOf(spec, v) : spec).barlines || []));
  const clefs = columns.map((cols) => { let now = clef; return cols.map(([head]) => (now = head.clef || now)); });
  const isAlone = aloneIn(spec, columns, barsOf);
  const metred = !!(spec.timeSignature || spec.metre);
  const { numBeats, beatValue } = timeSig(spec);
  const notes = columns.map(() => []);
  const accidentals = columns.map(() => accidentalTracker(sig, mode));
  columnOrder(columns, spec).forEach(([v, c]) => {
    const cols = columns[v], bars = barsOf[v];
    // An accidental counts for every voice of the stave.
    const inForce = accidentals[spec.lower ? 0 : v];
    if (bars.has(c - 1) && (v === 0 || !spec.lower)) inForce.newBar();
    const fillsBar = metred && isSemibreveRest(cols[c][0]) && (!c || bars.has(c - 1)) && (c === cols.length - 1 || bars.has(c));
    const stem = isAlone(v, c) ? null : v === 0 ? "up" : "down";
    notes[v][c] = buildNote(VF, cols[c], clefs[v][c], inForce, stem, fillsBar ? new VF.Fraction(numBeats, beatValue) : undefined);
    if (cols[c][0].isHalved) notes[v][c].applyTickMultiplier(1, 2);
  });
  const extras = [];
  const tops = []; // of the slurs, words and tuplet signs above the stave, once drawn

  columns.forEach((cols, v) => {
    const { tuplets, beams } = marksOf(spec, v);
    (tuplets || []).forEach(([a, b, occupied, number]) => {
      const options = { ratioed: false, ...(occupied && { notesOccupied: occupied }), ...(number && { numNotes: number }) };
      const tuplet = new VF.Tuplet(notes[v].slice(a, b + 1), options);
      if (v) tuplet.setTupletLocation(VF.Tuplet.LOCATION_BOTTOM);
      extras.push(tuplet);
      if (!v) extras.push(drawnLater(() => tops.push(tuplet.getYPosition() - 10)));
    });
    (beams || []).forEach(([a, b]) => {
      const group = notes[v].slice(a, b + 1);
      if (isAlone(v, a)) {
        const way = stemSign(cols.slice(a, b + 1), clefs[v][a]);
        group.forEach((note) => note.setStemDirection(way));
      }
      extras.push(new VF.Beam(group));
    });
  });
  columns.forEach((cols, v) => cols.forEach((col, c) => {
    if (col[0].articulation && !col[0].gap) addArticulation(VF, notes[v][c], col[0]);
  }));
  columns.forEach((cols, v) => cols.forEach((col, c) => extras.push(...tiesOf(VF, col, notes[v][c], cols[c + 1], notes[v][c + 1]))));
  const first = notes[0];
  const arcs = []; // where each slur above the stave is, for the words to clear
  columns.forEach((cols, v) => {
    const { slurs, hairpins } = marksOf(spec, v);
    (slurs || []).forEach(([a, b]) => {
      const under = cols.flatMap((col, c) => (c >= (a ?? 0) && c <= (b ?? cols.length) && !col[0].gap && !(col[0].rest && (c === a || c === b))
        ? [{ note: notes[v][c], head: col[0], isAlone: isAlone(v, c) }] : []));
      if (under.some(({ head }) => !head.rest)) extras.push(slurOver(under, v, { isOpen: a == null, isUnfinished: b == null, arcs, tops }));
    });
    (hairpins || []).forEach(([a, b, kind]) => {
      const from = notes[v][a ?? 0];
      const to = notes[v][b ?? cols.length - 1];
      const inset = (c) => (cols[c][0].dynamic ? 16 : 0);
      extras.push(drawnLater((ctx) => {
        const stave = from.checkStave();
        // An end on another line is at the edge of the stave.
        const left = a == null ? stave.getNoteStartX() - 8 - from.getModifierStartXY(VF.Modifier.Position.BELOW, 0).x : inset(a);
        const right = b == null ? stave.getX() + stave.getWidth() - 4 - to.getModifierStartXY(VF.Modifier.Position.BELOW, 0).x : -inset(b);
        new VF.StaveHairpin({ firstNote: from, lastNote: to }, kind === "dim" ? VF.StaveHairpin.type.DECRESC : VF.StaveHairpin.type.CRESC)
          .setPosition(VF.Modifier.Position.BELOW).setRenderOptions({ height: 10, yShift: 0, leftShiftPx: left, rightShiftPx: right })
          .setContext(ctx).draw();
      }));
    });
  });
  (spec.ottava || []).forEach(([a, b]) => {
    extras.push(new VF.TextBracket({ start: first[a], stop: first[b], text: "8", superscript: "va", position: VF.TextBracketPosition.TOP }));
  });
  (spec.pedal || []).forEach(([a, b]) => {
    extras.push(new VF.PedalMarking([first[a], first[b]]).setType(VF.PedalMarking.type.MIXED));
  });
  if (columns[0].some(([head]) => head.text)) extras.push(wordsOver(notes, columns, arcs, tops));
  const lowest = notes[notes.length - 1];
  (spec.figures || []).forEach((figs, c) => {
    if (!lowest[c] || !figs) return;
    figs.forEach((f) => lowest[c].addModifier(new VF.Annotation(figureGlyphs(f)).setFont("Academico", 12)
      .setVerticalJustification(VF.Annotation.VerticalJustify.BOTTOM), 0));
  });

  const ts = timeSig(spec);
  const barNotes = {}; // first-voice column -> the bar line drawn after it
  const voices = notes.filter((list) => list.length).map((list, v) => {
    const tickables = [];
    const bars = barsOf[v];
    list.forEach((n, c) => {
      const clefBefore = v === 0 && c && columns[0][c][0].clef;
      const change = clefBefore && new VF.ClefNote(vexClef(clefBefore), "small", clefSign(clefBefore));
      // A clef for a new bar is printed before its bar line.
      if (change && barNotes[c - 1]) tickables.splice(-1, 0, change);
      else if (change) tickables.push(change);
      tickables.push(n);
      if (c >= list.length - 1) return;
      const style = (spec.barStyles || {})[c];
      // The other voices leave room for the bar line, to stay in step with the first.
      if (v !== 0) {
        if (style || bars.has(c)) tickables.push(new VF.BarNote(VF.BarlineType.NONE));
        return;
      }
      const bar = style ? new VF.BarNote(VF.BarlineType[BAR_STYLE[style].type]) : bars.has(c) ? new VF.BarNote() : null;
      if (bar) tickables.push(barNotes[c] = bar);
    });
    return new VF.Voice(ts).setMode(VF.Voice.Mode.SOFT).addTickables(tickables);
  });

  // Vertical room: the highest and lowest pitch, in stave spaces from the top line.
  let hi = 0, lo = 4;
  columns.forEach((cols, v) => cols.forEach((col, c) => col.forEach((n) => {
    if (col[0].rest || col[0].gap || !n.letter) return;
    const steps = (topLine(clefs[v][c]) - M.diatonic(n)) / 2;
    hi = Math.min(hi, steps);
    lo = Math.max(lo, steps);
  })));
  // Stems that all point down push the figures below them.
  const stemRoom = columns.length > 1 && spec.figures ? 1.5 : 0;
  const figureRows = Math.max(0, ...(spec.figures || []).map((f) => (f ? f.length : 0)));
  const heads = columns.flatMap((cols) => cols.map((col) => col[0]));
  const hasAbove = heads.some((h) => h.ornament || h.mark || h.text || h.fingering != null || articulationsOf(h).some((name) => ARTICULATION[name].above))
    || !!(spec.ottava || []).length || !!(spec.voltas || []).length || !!spec.tempo;
  const tupletRoom = (spec.tuplets || []).length ? 2 : 0; // the number clears the stems
  const bracketRoom = (spec.brackets || []).length ? BRACKET_ROOM : 0;
  const hasBelow = heads.some((h) => h.dynamic) || !!(spec.hairpins || []).length || !!(spec.pedal || []).length;
  const hasSlurs = columns.some((_, v) => (marksOf(spec, v).slurs || []).length);
  const signAbove = (hasAbove ? 2.5 : 0) + (hasSlurs ? 1 : 0);
  const signBelow = (hasBelow ? 3 : 0) + (hasSlurs ? 1 : 0);
  // Spelled to reach the furthest letter: a flat at the top, a sharp at the bottom.
  const reachAbove = spec.reach ? (M.diatonic(M.midiToSpelled(spec.reach.maxMidi, true)) - topLine(clef)) / 2 + 0.5 : 0;
  const reachBelow = spec.reach ? (topLine(clef) - M.diatonic(M.midiToSpelled(spec.reach.minMidi, false))) / 2 - 3.5 : 0;
  return {
    spec, clef, sig, columns, notes, voices, extras, barNotes, tops,
    above: Math.max(3.5, -hi + 3.5 + tupletRoom, reachAbove) + signAbove + bracketRoom,
    below: Math.max(3.5, lo - 4 + 3.5, reachBelow) + figureRows * 1.6 + stemRoom + signBelow,
  };
}

const startsOf = (voice) => {
  let at = 0;
  return voice.getTickables().map((tickable) => {
    const start = at;
    if (!tickable.shouldIgnoreTicks()) at += tickable.getTicks().value();
    return start;
  });
};

// VexFlow counts a change of clef as time passing, in its own voice alone, which puts all that
// follows out of line with the other voices. They get the same clef, unseen, at that moment
// or, in a voice holding a note, before what comes next.
function alignClefs(VF, built) {
  const isClef = (tickable) => tickable instanceof VF.ClefNote;
  const changes = new Set();
  built.forEach((b) => b.voices.forEach((voice) => {
    const starts = startsOf(voice);
    voice.getTickables().forEach((tickable, i) => { if (isClef(tickable)) changes.add(starts[i]); });
  }));
  if (!changes.size) return;
  const unseen = () => {
    const clef = new VF.ClefNote("treble", "small");
    clef.draw = () => clef.setRendered();
    return clef;
  };
  built.forEach((b) => {
    b.voices = b.voices.map((voice) => {
      const starts = startsOf(voice);
      const own = voice.getTickables();
      const printed = new Set(starts.filter((_, i) => isClef(own[i])));
      const waiting = [...changes].filter((at) => !printed.has(at)).sort((x, y) => x - y);
      if (!waiting.length) return voice;
      const padded = own.flatMap((tickable, i) => {
        const due = [];
        while (waiting.length && waiting[0] <= starts[i]) { waiting.shift(); due.push(unseen()); }
        return [...due, tickable];
      });
      return new VF.Voice(timeSig(b.spec)).setMode(VF.Voice.Mode.SOFT).addTickables(padded);
    });
  });
}

// Lays the voices out across `width`, or wider when they run past it, and
// returns the width used. The formatter keeps every note's own minimum width
// while spacing by duration, so a bar that mixes demisemiquavers with long
// values can need more room than its minimum total suggests.
function layOut(formatter, voices, width) {
  if (!voices.length) return width;
  const contexts = () => { const { list, map } = formatter.getTickContexts(); return list.map((tick) => ({ tick, context: map[tick] })); };
  formatter.format(voices, width);
  const used = Math.max(...voices.flatMap((v) => v.getTickables()).map((t) => {
    const tc = t.getTickContext();
    return tc.getX() + tc.getWidth();
  }));
  if (used > width) formatter.format(voices, used * 1.05);
  const wide = Math.max(width, used * 1.05);
  return isSpaced(contexts(), wide) ? (used > width ? wide : width) : spaceOut(contexts(), width);
}

// The room from one moment's notes to the next's, so that their signs don't touch.
function clearance({ context: a }, { context: b }) {
  return a.getWidth() - a.getMetrics().totalLeftPx + b.getMetrics().totalLeftPx;
}

// Whether every moment is after the one before, with room for its signs.
function isSpaced(contexts, width) {
  const last = contexts[contexts.length - 1].context;
  return last.getX() < width && contexts.slice(1).every((c, i) => c.context.getX() - contexts[i].context.getX() >= clearance(contexts[i], c) * 0.7);
}

// Spaces the moments by their lengths, which VexFlow can't where short notes in one
// part meet gaps and long notes in others. Returns the width used, at least `width`.
function spaceOut(contexts, width) {
  const lengths = contexts.slice(1).map((c, i) => c.tick - contexts[i].tick);
  const shortest = Math.min(...lengths.filter((t) => t > 0));
  const shares = lengths.map((t) => Math.sqrt(Math.max(t, 0) / shortest));
  const gaps = shares.map((share, i) => Math.max(clearance(contexts[i], contexts[i + 1]) + 3, 18 * share));
  const { context: first } = contexts[0];
  const { context: last } = contexts[contexts.length - 1];
  const start = first.getMetrics().totalLeftPx;
  const end = last.getWidth() - last.getMetrics().totalLeftPx + 12;
  const used = start + gaps.reduce((a, b) => a + b, 0) + end;
  const spare = Math.max(0, width - used) / shares.reduce((a, b) => a + b, 0);
  let x = start;
  contexts.forEach(({ context }, i) => {
    context.setX(x);
    x += (gaps[i] || 0) + spare * (shares[i] || 0);
  });
  return Math.max(width, used);
}

// On a single-voice stave, a rest alone in its bar that lasts at least the
// bar (as a semibreve rest does in any shorter metre) is a whole-bar rest,
// engraved midway between the bar lines rather than on the first beat.
// VexFlow's own centre alignment spans the whole voice, which holds every
// bar, so the shift is set here once the bar lines have their places.
function centreWholeBarRests(b, stave) {
  if (b.notes.length !== 1 || !b.voices.length) return;
  const list = b.notes[0];
  const barTicks = b.voices[0].getTotalTicks().value();
  const placed = (t) => t.setStave(stave).getAbsoluteX();
  list.forEach((note, c) => {
    const head = b.columns[0][c][0];
    if (!head.rest || head.gap) return;
    const before = b.barNotes[c - 1], after = b.barNotes[c];
    const alone = (c === 0 || before) && (c === list.length - 1 || after);
    if (!alone || note.getTicks().value() < barTicks) return;
    const left = before ? placed(before) : stave.getNoteStartX();
    const right = after ? placed(after) : stave.getNoteEndX();
    const shift = (left + right) / 2 - note.setStave(stave).getCenterGlyphX();
    note.setCenterAlignment(true).setCenterXShift(shift);
  });
}

// Draws `spec` into `host` (replacing its content). Needs isReady().
function render(host, spec) {
  const VF = globalThis.VexFlow;
  const specs = spec.staves || [spec];
  const braced = !!(spec.staves && spec.brace);
  const nameRoom = Math.max(0, ...specs.map((s) => (s.name ? Math.max(...nameLines(s.name).map((l) => l.length)) * NAME_WIDTH + 10 : 0)));
  const left = (braced ? 26 : 4) + nameRoom;
  const built = specs.map((s) => buildStave(VF, s));

  let y = 0;
  const staves = built.map((b) => {
    const top = y + (b.above - 4) * SPACE; // VexFlow puts the top line 4 spaces below the stave's y
    const stave = new VF.Stave(left, top, 200);
    const { startBar = spec.display && "none", endBar = spec.display && "none" } = b.spec;
    if (startBar) stave.setBegBarType(VF.BarlineType[BAR_STYLE[startBar].type]);
    if (endBar) stave.setEndBarType(VF.BarlineType[BAR_STYLE[endBar].type]);
    if (!b.spec.hideClef) stave.addClef(vexClef(b.clef), "default", clefSign(b.clef));
    const key = vexKeySignature(b.sig);
    if (key) stave.addKeySignature(key);
    if (b.spec.timeSignature) stave.addTimeSignature(b.spec.timeSignature);
    if (b.spec.tempo) stave.setTempo(b.spec.tempo, 0);
    y += (b.above + 4 + b.below) * SPACE;
    return stave;
  });
  const height = y;

  alignClefs(VF, built);
  const allVoices = built.flatMap((b) => b.voices);
  const formatter = new VF.Formatter();
  built.forEach((b) => { if (b.voices.length) formatter.joinVoices(b.voices); });
  const columnCount = Math.max(1, ...built.map((b) => Math.max(...b.columns.map((c) => c.length))));
  const minWidth = allVoices.length ? formatter.preCalculateMinTotalWidth(allVoices) : 0;
  const restWidth = specs.some((s) => s.multiRest) ? 120 : 0;
  const noteWidth = layOut(formatter, allVoices, spec.display?.step ? columnCount * spec.display.step : Math.max(minWidth * 1.25, columnCount * 34, restWidth));
  const sigRoom = (b) => (b.spec.signature ? Math.max(b.spec.signature.length, b.spec.signatureRoom || 0) * SIG_STEP + 6 : 0);
  const sigX = staves.map((s) => s.getNoteStartX() + 4);
  const startX = Math.max(...staves.map((s, i) => s.getNoteStartX() + sigRoom(built[i])));
  staves.forEach((s) => {
    // Setting the width makes VexFlow forget where the notes start, so it goes first.
    s.setWidth(startX - left + noteWidth + 18);
    s.setNoteStartX(startX);
  });
  const width = left + staves[0].getWidth() + 4;
  built.forEach((b, i) => centreWholeBarRests(b, staves[i]));

  host.innerHTML = "";
  const renderer = new VF.Renderer(host, VF.Renderer.Backends.SVG);
  renderer.resize(width, height);
  const ctx = renderer.getContext();
  ctx.setFillStyle("currentColor");
  ctx.setStrokeStyle("currentColor");
  staves.forEach((s) => s.setContext(ctx).draw());
  built.forEach((b, i) => {
    if (b.spec.multiRest) new VF.MultiMeasureRest(b.spec.multiRest, {}).setStave(staves[i]).setContext(ctx).draw();
  });
  staves.forEach((s, i) => { if (specs[i].name) drawName(ctx, specs[i].name, s, left - (braced ? 22 : 8)); });
  staves.forEach((s, i) => { if (specs[i].barNumber) drawBarNumber(ctx, specs[i].barNumber, s); });
  if (staves.length > 1) {
    const types = braced ? ["brace", "singleLeft", "singleRight"] : ["singleLeft"];
    types.forEach((t) => new VF.StaveConnector(staves[0], staves[staves.length - 1]).setType(t).setContext(ctx).draw());
  }

  const signHeads = drawSignature(ctx, built[0], staves[0], sigX[0]);
  built.forEach((b, i) => {
    b.voices.forEach((v) => v.draw(ctx, staves[i]));
    b.extras.forEach((x) => x.setContext(ctx).draw());
    b.notes.forEach((list, v) => list.forEach((n, c) => {
      if (b.columns[v][c][0].gap !== true) return;
      ctx.save();
      ctx.setFont("Academico", 20, "bold");
      ctx.fillText("?", n.getAbsoluteX() + 2, staves[i].getYForLine(2) + 7);
      ctx.restore();
    }));
    drawTremolos(ctx, b);
    drawVoltas(ctx, b, staves[i]);
    drawGlissandi(ctx, b);
    drawBrackets(ctx, b, staves[i]);
  });

  const svg = host.querySelector("svg");
  host.style.width = "";
  host.style.height = "";
  if (!host.getAttribute("style")) host.removeAttribute("style");
  // Slurs, words, tuplet signs and slanted beams can rise past the room left above the stave.
  const stemTips = built[0].notes.flat().filter((n) => !n.isRest() && n.hasStem()).map((n) => n.getStemExtents().topY - 1);
  const rise = Math.ceil(Math.max(0, ...[...built[0].tops, ...stemTips].map((top) => -top)));
  themeSvg(svg, width, height, rise);
  // One search for them all: jsdom keeps every selector it is given, with what it searched.
  const byId = new Map([...svg.querySelectorAll("[id]")].map((e) => [e.id, e]));
  svg.querySelectorAll("text").forEach((t) => { if (t.textContent === MARK) t.classList.add("staff-mark"); });

  const layouts = built.map((b, i) => {
    const top = staves[i].getYForLine(0);
    const half = (staves[i].getYForLine(1) - top) / 2;
    return {
      voices: b.notes.map((list) => ({
        heads: list.map((n) => (n.noteHeads || []).map((h) => (byId.get("vf-" + h.getAttribute("id")) || null))),
        columnX: list.map((n) => n.getAbsoluteX()),
        // A drawn head's getAbsoluteX counts the shift it has beside a neighbouring note twice.
        boxes: list.map((n) => (n.noteHeads || []).map((h) => ({ x: h.getAbsoluteX() - h.getDisplacementX(), y: h.getY(), width: h.getWidth() }))),
      })),
      topY: top,
      diatonicAt: (y) => topLine(b.clef) - Math.round((y - top) / half),
      yForDiatonic: (d) => top + (topLine(b.clef) - d) * half,
    };
  });
  layouts.forEach(({ voices }, i) => voices.forEach(({ heads: columns }, v) => columns.forEach((heads, at) => {
    const [head] = heads;
    voicesOf(built[i].spec)[v][at].forEach((n, h) => { if (n.picked && heads[h]) heads[h].classList.add("staff-picked"); });
    if (head && !built[i].notes[v][at].isRest()) head.closest(".vf-stavenote").classList.add("staff-sounding");
  })));
  const { voices: [{ heads }], topY } = layouts[0];
  if (spec.display) drawForDisplay(host, svg, spec, { heads, topY, left, width, notes: built[0].notes[0] });
  return {
    svg, width, height: height + rise, rise,
    signHeads,
    signX: signHeads.map((_, i) => sigX[0] + i * SIG_STEP),
    staves: layouts,
  };
}

const NAME_WIDTH = 9.3; // room for one letter of a part's name
const NAME_LINE = 17;

// A part's name on one line or two, broken at the space nearest its middle.
function nameLines(name) {
  const spaces = [...name].flatMap((c, i) => (c === " " ? [i] : []));
  if (name.length < 11 || !spaces.length) return [name];
  const at = spaces.reduce((a, b) => (Math.abs(b - name.length / 2) < Math.abs(a - name.length / 2) ? b : a));
  return [name.slice(0, at), name.slice(at + 1)];
}

function drawName(ctx, name, stave, right) {
  const lines = nameLines(name);
  const middle = (stave.getYForLine(0) + stave.getYForLine(4)) / 2;
  ctx.save();
  ctx.setFont("Academico", 13);
  lines.forEach((line, i) => ctx.fillText(line, right - ctx.measureText(line).width, middle + 5 + (i - (lines.length - 1) / 2) * NAME_LINE));
  ctx.restore();
}

function drawBarNumber(ctx, number, stave) {
  ctx.save();
  ctx.setFont("Academico", 13);
  ctx.fillText(String(number), stave.getX(), stave.getYForLine(0) - 1.6 * SPACE);
  ctx.restore();
}

// A signature written sign by sign (spec.signature), which may be wrong or
// out of order. Each sign is its own group, returned in order.
function drawSignature(ctx, b, stave, x0) {
  const signs = b.spec.signature || [];
  const top = topLine(b.clef);
  const half = (stave.getYForLine(1) - stave.getYForLine(0)) / 2;
  return signs.map((n, i) => {
    const group = ctx.openGroup("key-sign");
    ctx.save();
    ctx.setFont("Bravura", 30);
    ctx.fillText(SIG_CODE[n.accidental] || SIG_CODE[0], x0 + i * SIG_STEP, stave.getYForLine(0) + (top - M.diatonic(n)) * half);
    ctx.restore();
    ctx.closeGroup();
    return group;
  });
}

// VexFlow's own Volta spans a whole stave; these span columns of one stave.
function drawVoltas(ctx, b, stave) {
  const first = b.notes[0];
  (b.spec.voltas || []).forEach(([a, z, label, open]) => {
    const x0 = first[a].getAbsoluteX() - 10;
    const x1 = z + 1 < first.length ? first[z + 1].getAbsoluteX() - 12 : stave.getX() + stave.getWidth();
    const y = stave.getYForLine(0) - 2.2 * SPACE;
    const hook = 1.4 * SPACE;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(x0, y + hook);
    ctx.lineTo(x0, y);
    ctx.lineTo(x1, y);
    if (!open) ctx.lineTo(x1, y + hook);
    ctx.stroke();
    ctx.setFont("Academico", 12, "bold");
    ctx.fillText(label, x0 + 4, y + 11);
    ctx.restore();
  });
}

// The strokes between two notes that take turns, from one stem's end to the other's, or
// between the noteheads of two semibreves.
function drawTremolos(ctx, b) {
  b.columns.forEach((cols, v) => cols.forEach(([{ tremoloPair: strokes }], c) => {
    const [from, to] = [b.notes[v][c], b.notes[v][c + 1]];
    if (!strokes || !to || to.isRest()) return;
    const isStemmed = from.hasStem() && to.hasStem();
    const up = from.getStemDirection() === 1;
    const end = (note) => {
      if (!isStemmed) return note.getYs().reduce((a, y) => a + y, 0) / note.getYs().length;
      const { topY, baseY } = note.getStemExtents();
      return (up ? Math.min(topY, baseY) + 8 : Math.max(topY, baseY) - 8);
    };
    const x0 = (isStemmed ? from.getStemX() : from.getNoteHeadEndX()) + 6;
    const x1 = (isStemmed ? to.getStemX() : to.getNoteHeadBeginX()) - 6;
    ctx.save();
    ctx.setLineWidth(4);
    for (let i = 0; i < strokes; i++) {
      const shift = (isStemmed && !up ? -7 : 7) * i;
      ctx.beginPath();
      ctx.moveTo(x0, end(from) + shift);
      ctx.lineTo(x1, end(to) + shift);
      ctx.stroke();
    }
    ctx.restore();
  }));
}

function drawGlissandi(ctx, b) {
  const first = b.notes[0];
  (b.spec.glissandi || []).forEach(([a, z]) => {
    ctx.save();
    ctx.setLineWidth(1.5);
    ctx.beginPath();
    ctx.moveTo(first[a].getNoteHeadEndX() + 4, first[a].getYs()[0]);
    ctx.lineTo(first[z].getNoteHeadBeginX() - 4, first[z].getYs()[0]);
    ctx.stroke();
    ctx.restore();
  });
}

// Brackets over groups of notes, level with each other and clear of the highest note,
// stem or beam of the stave.
const BRACKET_ROOM = 2;
function drawBrackets(ctx, b, stave) {
  const brackets = b.spec.brackets || [];
  if (!brackets.length) return;
  const first = b.notes[0];
  const tops = first.filter((n) => !n.isRest()).flatMap((n) => [...n.getYs(), n.hasStem() ? n.getStemExtents().topY : Infinity]);
  const y = Math.min(stave.getYForLine(0), ...tops) - 2.2 * SPACE;
  const hook = 0.8 * SPACE;
  b.tops.push(y - (brackets.some(([, , label]) => label) ? 18 : 2));
  brackets.forEach(([a, z, label]) => {
    const x0 = first[a].getNoteHeadBeginX() - 4;
    const x1 = first[z].getNoteHeadEndX() + 4;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(x0, y + hook);
    ctx.lineTo(x0, y);
    ctx.lineTo(x1, y);
    ctx.lineTo(x1, y + hook);
    ctx.stroke();
    if (label) {
      ctx.setFont("Academico", 14, "bold");
      const { width } = ctx.measureText(label);
      ctx.fillText(label, Math.min((x0 + x1) / 2 - width / 2, stave.getX() + stave.getWidth() - width), y - 4);
    }
    ctx.restore();
  });
}

// VexFlow hard-codes black on the root and stems and grey on ledger lines;
// the staff should take the surrounding text colour so both themes work.
const FIXED_INK = ["black", "#444"];
function themeSvg(svg, width, height, rise) {
  [svg, ...svg.querySelectorAll("[fill], [stroke]")].forEach((e) => {
    ["fill", "stroke"].forEach((a) => {
      if (FIXED_INK.indexOf(e.getAttribute(a)) !== -1) e.setAttribute(a, "currentColor");
    });
  });
  svg.removeAttribute("style");
  svg.setAttribute("viewBox", `0 ${-rise} ${width} ${height + rise}`);
  svg.setAttribute("preserveAspectRatio", "xMinYMid meet");
  svg.setAttribute("width", String(Math.round(width * DISPLAY_SCALE)));
  svg.setAttribute("height", String(Math.round((height + rise) * DISPLAY_SCALE)));
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
}

const CROSS = 3; // half its width
const RUN = 60; // how far a decorative stave's lines go on past the music
function drawCross(group, note) {
  const stem = note.hasStem() ? note.getStemDirection() : 1;
  const sign = group.querySelector(".vf-notehead text");
  const x = Number(sign.getAttribute("x")) + HEAD_WIDTH / 2, y = Number(sign.getAttribute("y")) + stem * 13;
  const cross = document.createElementNS(group.namespaceURI, "path");
  cross.setAttribute("d", `M${x - CROSS} ${y - CROSS}L${x + CROSS} ${y + CROSS}M${x + CROSS} ${y - CROSS}L${x - CROSS} ${y + CROSS}`);
  cross.setAttribute("stroke-width", "1.4");
  group.appendChild(cross);
  group.classList.add("staff-crossed");
}

function drawForDisplay(host, svg, spec, { heads, topY, left, width, notes }) {
  const { wave, crossed = [] } = spec.display;
  const groups = voicesOf(spec)[0].map(([head], i) => (head.rest || head.gap || !heads[i][0] ? null : heads[i][0].closest(".vf-stavenote")));
  crossed.forEach((i) => drawCross(groups[i], notes[i]));
  const middle = topY + 2 * SPACE;
  const reach = staffDisplay.bend(svg, { left, right: width - 4, middle }, { wave, run: RUN });
  const box = { width: width + 2 * RUN, height: 2 * reach };
  svg.setAttribute("preserveAspectRatio", "xMidYMid meet");
  svg.setAttribute("viewBox", `${-RUN} ${middle - reach} ${box.width} ${box.height}`);
  ["width", "height"].forEach((side) => svg.setAttribute(side, String(Math.round(box[side] * DISPLAY_SCALE))));
  host.classList.add("staff-display");
  const beams = spec.beams || [];
  svg.querySelectorAll(".vf-beam").forEach((group, i) => group.style.setProperty("--nth", String(beams[i][1])));
  groups.forEach((group, i) => {
    if (!group) return;
    group.style.setProperty("--nth", String(i));
    heads[i].forEach((headGroup) => {
      // The group also holds articulations, and an animated transform would replace the sign's own.
      const sign = headGroup.querySelector("text");
      const holder = document.createElementNS(svg.namespaceURI, "g");
      holder.classList.add("staff-head");
      sign.replaceWith(holder);
      holder.appendChild(sign);
    });
  });
}

// --- Hydration -----------------------------------------------------------

function showFallback(el) {
  el.setAttribute("data-rendered", "");
  el.textContent = el.getAttribute("aria-label");
  el.classList.add("staff-failed");
}

// Only numbers are kept, as a layout holds on to everything VexFlow made for it.
const boxes = new WeakMap();
const boxesOf = (el) => boxes.get(el);

function drawPlaceholder(el) {
  el.setAttribute("data-rendered", "");
  try {
    const { staves } = render(el, JSON.parse(el.getAttribute("data-staff")));
    boxes.set(el, staves.map(({ voices }) => voices.map((voice) => voice.boxes)));
  } catch (err) {
    showFallback(el);
    if (globalThis.console) globalThis.console.warn("Staff could not be drawn:", err);
  }
}

// Gives the systems of a full score one size of notehead, however wide each is.
function matchSizes(score) {
  const drawn = [...score.querySelectorAll(".staff svg")];
  const widthOf = (svg) => Number(svg.getAttribute("viewBox").split(" ")[2]);
  const widest = Math.max(...drawn.map(widthOf));
  score.style.setProperty("--natural", `${Math.round(widest * DISPLAY_SCALE)}px`);
  drawn.forEach((svg) => { svg.style.width = `${(100 * widthOf(svg)) / widest}%`; });
}

function pending(root) {
  const list = [];
  if (root.matches && root.matches(".staff[data-staff]:not([data-rendered])")) list.push(root);
  if (root.querySelectorAll) list.push(...root.querySelectorAll(".staff[data-staff]:not([data-rendered])"));
  return list;
}

function hasGlyphs(root) {
  return !!((root.matches && root.matches(".music-glyph")) || (root.querySelector && root.querySelector(".music-glyph")));
}

// One attempt: unlike a stave, a glyph is never marked done, so retrying
// after a failed load would inject the bundle again on every re-render.
let _glyphFontRequested = false;

function hydrate(root) {
  if (root && !_ready && !_glyphFontRequested && hasGlyphs(root)) {
    _glyphFontRequested = true;
    load().catch(() => {});
  }
  const list = root ? pending(root) : [];
  if (!list.length) return Promise.resolve();
  if (_ready) {
    list.forEach(drawPlaceholder);
    new Set(list.map((el) => el.closest(".full-score")).filter(Boolean)).forEach(matchSizes);
    return Promise.resolve();
  }
  return load().then(() => hydrate(root), () => pending(root).forEach(showFallback));
}

function autoHydrate(root) {
  hydrate(root);
  if (typeof globalThis.MutationObserver !== "function") return null;
  const obs = new globalThis.MutationObserver(() => { hydrate(root); });
  obs.observe(root, { childList: true, subtree: true });
  return obs;
}

function staff(spec) {
  const wrap = document.createElement("div");
  wrap.innerHTML = staffHTML(spec);
  const el = wrap.firstChild;
  hydrate(el);
  return el;
}

// Read-only one-octave piano keyboard (C4–C5) with specified MIDI keys lit.
// Uses the same CSS colour variables as the rest of the UI so it adapts to
// light/dark themes automatically.
function keyboardHTML(midiSet, { labels = {} } = {}) {
  const lit = new Set(midiSet);
  const W = 22, WH = 66, BW = 14, BH = 40, PAD = 3;
  // Eight white keys: C4 D4 E4 F4 G4 A4 B4 C5
  const WHITE = [60, 62, 64, 65, 67, 69, 71, 72];
  // Five black keys, each centred on the join after this many white keys.
  const BLACK = [
    { midi: 61, join: 1 },
    { midi: 63, join: 2 },
    { midi: 66, join: 4 },
    { midi: 68, join: 5 },
    { midi: 70, join: 6 },
  ];
  const W_TOTAL = 8 * W + 2 * PAD;
  const H_TOTAL = WH + 2 * PAD;
  // Large enough to read the lettering.
  const scale = Object.keys(labels).length ? 1.5 : 1;
  const parts = [];

  WHITE.forEach((midi, i) => {
    const x = PAD + i * W;
    const fill = lit.has(midi) ? "var(--accent)" : "var(--paper)";
    parts.push(`<rect x="${x}" y="${PAD}" width="${W - 1}" height="${WH}" rx="2" `
      + `fill="${fill}" stroke="var(--line-mark)" stroke-width="1"/>`);
    if (labels[midi]) {
      parts.push(`<text x="${x + (W - 1) / 2}" y="${PAD + WH - 8}" text-anchor="middle" `
        + `fill="${lit.has(midi) ? "var(--btn-fg)" : "var(--ink)"}">${labels[midi]}</text>`);
    }
  });

  BLACK.forEach(({ midi, join }) => {
    const x = PAD + join * W - 0.5 - BW / 2;
    parts.push(`<rect x="${x}" y="${PAD}" width="${BW}" height="${BH}" rx="2" fill="var(--ink)"/>`);
    // The ring tells a lit black key from the others, which are as dark.
    if (lit.has(midi)) {
      parts.push(`<rect x="${x + 2}" y="${PAD + 2}" width="${BW - 4}" height="${BH - 4}" rx="1" fill="var(--accent)" stroke="var(--btn-fg)" stroke-width="2"/>`);
    }
  });

  return `<svg class="piano-kb" viewBox="0 0 ${W_TOTAL} ${H_TOTAL}" `
    + `width="${W_TOTAL * scale}" height="${H_TOTAL * scale}" style="max-width:100%;height:auto;display:block" `
    + `role="img" aria-hidden="true">`
    + parts.join("") + `</svg>`;
}

const api = {
  staff, staffHTML, plainText, isStaffHTML, staffSpecs, glyph, glyphBeside, nameWithGlyph, dynamicMarks, choiceHTML, glyphNames, glyphCode, signValues, isValueName, describe, hydrate, autoHydrate, load, isReady, render, boxesOf, wrap,
  noteName, placeName, keyboardHTML, isDynamicLetters, keySignatureNotes, topLine, middleLine, stemWay, voicesOf, clipSpans,
};

export default api;
