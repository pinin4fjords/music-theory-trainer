/* content/chords-in-key.js - the triads and 7th chords of a key, and the figures
 * their bass notes carry.
 *
 * Default export: the module's API object.
 *   triadsIn(key, mode)   every triad of the key, as { degree, roman, notes, usual }
 *        with `notes` in root position. A minor key has those of its harmonic and
 *        melodic scales; `usual` leaves out the ones its music seldom uses
 *   figureFor(notes, inversion, sig)  the figures of a chord, top one first; empty
 *        for a plain 5/3
 *   figureText(figures)   the same as one string
 *   figuresGive(figures, notes, sig)  whether `figures`, over the bass of a chord they
 *        are the right shape for, give that chord, with or without signs it can spare
 *   figuredBass(key, mode, notes, inversion)  a StaffSpec of the chord's bass note
 *        with its figures
 */
import M from "../music.js";
import helpers from "./helpers.js";

const { noteList, placeFrom } = helpers;

const CHORD_MEMBER = ["root", "3rd", "5th", "7th"];
const { POSITION_LETTER } = M;
const V7_LABELS = ["V7", "V7b (first inversion)", "V7c (second inversion)", "V7d (third inversion)"];
const SHORTHAND = { 3: [[], [6], [6, 4]], 4: [[7], [6, 5], [4, 3], [4, 2]] };
const figureText = (figures) => figures.join("/");
const SEVENTH_FIGURES = SHORTHAND[4].map(figureText);

const FORMS = { major: ["major"], minor: ["harmonicMinor", "naturalMinor", "melodicMinorAsc"] };
const SELDOM = ["III+", "ii", "IV", "v", "vi°"];

function triadsIn(key, mode) {
  const found = new Map();
  for (const form of FORMS[mode]) {
    const scale = M.scale(key, form);
    for (let degree = 1; degree <= 7; degree++) {
      const notes = M.stackThirds(scale, degree, 3);
      const roman = M.numeralOf(degree, M.triadQuality(notes));
      const names = noteList(notes);
      if (!found.has(names)) found.set(names, { degree, roman, notes, usual: mode === "major" || !SELDOM.includes(roman) });
    }
  }
  return [...found.values()].sort((a, b) => a.degree - b.degree);
}

// The usual shorthand, plus an accidental on any note the key signature does not
// give. An accidental standing alone means the 3rd above the bass.
const signOf = (note) => (note.accidental === 0 ? "♮" : M.ACCIDENTAL[String(note.accidental)]);
const above = (notes, n) => M.diatonic(n) - M.diatonic(notes[0]) + 1;
function figureFor(notes, inversion, sig) {
  const items = SHORTHAND[notes.length][inversion].map((n) => ({ n, acc: "" }));
  notes.slice(1).filter((note) => !M.inKeySignature(sig, note)).forEach((note) => {
    const n = above(notes, note);
    const acc = signOf(note);
    const item = items.find((x) => x.n === n);
    if (item) item.acc = acc;
    else items.push({ n, acc, bare: n === 3 });
  });
  return items.sort((a, b) => b.n - a.n).map((x) => (x.bare ? x.acc : x.n + x.acc));
}

function figuresGive(figures, notes, sig) {
  const signs = new Map(figures.map((f) => [Number(/\d/.exec(f) || 3), f.replace(/\d/, "")]));
  return notes.slice(1).every((note) => {
    const sign = signs.get(above(notes, note));
    return sign ? sign === signOf(note) : M.inKeySignature(sig, note);
  });
}

const BASS_FLOOR = M.spelled("D", 0, 3);
function figuredBass(key, mode, notes, inversion) {
  const sig = M.keySignature(key, mode);
  return { clef: "bass", keySignature: sig, notes: placeFrom([notes[0]], BASS_FLOOR), figures: [figureFor(notes, inversion, sig)] };
}

// The 7th chords of Grade 6, by degree, each with the inversions it is set in.
/** @type {Record<string, number[]>} */
const SEVENTHS_AT_6 = { 2: [0, 1], 5: [0, 1, 2, 3] };

const api = { SEVENTHS_AT_6, FORMS, CHORD_MEMBER, POSITION_LETTER, V7_LABELS, SEVENTH_FIGURES, triadsIn, figureFor, figureText, figuresGive, figuredBass };

export default api;
