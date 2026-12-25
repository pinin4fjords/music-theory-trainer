/* content/chords-in-key.js - the triads and 7th chords of a key, and the figures
 * their bass notes carry.
 *
 * Default export: the module's API object.
 *   triadsIn(key, mode)   every triad of the key, as { degree, roman, notes, usual }
 *        with `notes` in root position. A minor key has those of its harmonic and
 *        melodic scales; `usual` leaves out the ones its music seldom uses
 *   position(notes, inversion)  a root position chord turned to an inversion
 *   figureFor(notes, inversion, sig)  the figures of a chord, top one first; empty
 *        for a plain 5/3
 *   figureText(figures)   the same as one string
 *   figuredBass(key, mode, notes, inversion)  a StaffSpec of the chord's bass note
 *        with its figures
 */
import M from "../music.js";
import helpers from "./helpers.js";

const { noteList, placeFrom } = helpers;

const CHORD_MEMBER = ["root", "3rd", "5th", "7th"];
const SEVENTH_FIGURES = ["7", "6/5", "4/3", "4/2"];

const FORMS = { major: ["major"], minor: ["harmonicMinor", "naturalMinor", "melodicMinorAsc"] };
const SELDOM = ["III+", "ii", "IV", "v", "vi°"];

function triadsIn(key, mode) {
  const found = new Map();
  for (const form of FORMS[mode]) {
    const scale = M.scale(key, form);
    for (let degree = 1; degree <= 7; degree++) {
      const notes = [0, 2, 4].map((step) => {
        const n = scale[(degree - 1 + step) % 7];
        return degree - 1 + step >= 7 ? { ...n, octave: n.octave + 1 } : n;
      });
      const roman = M.numeralOf(degree, M.triadQuality(notes));
      const names = noteList(notes);
      if (!found.has(names)) found.set(names, { degree, roman, notes, usual: mode === "major" || !SELDOM.includes(roman) });
    }
  }
  return [...found.values()].sort((a, b) => a.degree - b.degree);
}

const position = (notes, inversion) => [...notes.slice(inversion), ...notes.slice(0, inversion).map((n) => ({ ...n, octave: n.octave + 1 }))];

// The usual shorthand, plus an accidental on any note the key signature does not
// give. An accidental standing alone means the 3rd above the bass.
const SHORTHAND = { 3: [[], [6], [6, 4]], 4: [[7], [6, 5], [4, 3], [4, 2]] };
function figureFor(notes, inversion, sig) {
  const bass = notes[0];
  const items = SHORTHAND[notes.length][inversion].map((n) => ({ n, acc: "" }));
  notes.slice(1).forEach((note) => {
    if (note.accidental === M.keyAccidental(sig, note.letter)) return;
    const n = ((M.LETTERS.indexOf(note.letter) - M.LETTERS.indexOf(bass.letter) + 7) % 7) + 1;
    const acc = note.accidental === 0 ? "♮" : M.ACCIDENTAL[String(note.accidental)];
    const item = items.find((x) => x.n === n);
    if (item) item.acc = acc;
    else items.push({ n, acc, bare: n === 3 });
  });
  return items.sort((a, b) => b.n - a.n).map((x) => (x.bare ? x.acc : x.acc + x.n));
}
const figureText = (figures) => figures.join("/");

const BASS_FLOOR = M.spelled("D", 0, 3);
function figuredBass(key, mode, notes, inversion) {
  const sig = M.keySignature(key, mode);
  return { clef: "bass", keySignature: sig, notes: placeFrom([notes[0]], BASS_FLOOR), figures: [figureFor(notes, inversion, sig)] };
}

const api = { CHORD_MEMBER, SEVENTH_FIGURES, triadsIn, position, figureFor, figureText, figuredBass };

export default api;
