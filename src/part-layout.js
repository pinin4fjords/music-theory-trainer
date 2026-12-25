/* part-layout.js - chords in four parts, and a melody with a bass, as StaffSpecs (notation.js).
 *
 * Default export: the module's API object.
 *   inVoices({ key, mode }, chords, lengths, extra?) -> two staves with a voice to each
 *        part, stems up and down. Each chord has its notes from the bass up, with null
 *        for a part left blank, and `lengths` their note values. `extra` goes on both
 *        staves, apart from `texts`, printed above the chords, and `figures`, under them
 *   underMelody({ home, timeSignature, slots }, bass, { bars, texts?, figures? }) -> the
 *        systems of a melody with a bass note under each slot, at most `bars` bars long:
 *        [{ first, last, spec }], by slot. A slot is { notes, duration, dots, bar }: the
 *        melody's notes over one bass note, that note's value, and its bar from 0. `bass`
 *        has null where none is written, and `texts` and `figures` one for each bass note
 */
import M from "./music.js";
import RM from "./rhythm-model.js";

function inVoices({ key, mode }, chords, lengths, { texts = [], figures = undefined, ...extra } = {}) {
  const part = (p, printed = []) => chords.map((notes, i) => ({ ...(notes[p] || { gap: "blank" }), duration: lengths[i], ...(printed[i] && { text: printed[i] }) }));
  const stave = (clef, voices, more) => ({ clef, keySignature: M.keySignature(key, mode), ...extra, ...more, voices });
  return { brace: true, staves: [stave("treble", [part(3, texts), part(2)]), stave("bass", [part(1), part(0)], figures && { figures })] };
}

const lastOfBars = (barOf) => barOf.flatMap((bar, i) => (i < barOf.length - 1 && barOf[i + 1] !== bar ? [i] : []));

function underMelody({ home, timeSignature, slots }, bass, { bars, texts = [], figures = undefined }) {
  const total = slots[slots.length - 1].bar + 1;
  return Array.from({ length: Math.ceil(total / bars) }, (_, k) => {
    const inside = slots.flatMap(({ bar }, i) => (Math.floor(bar / bars) === k ? [i] : []));
    const [first, last] = [inside[0], inside[inside.length - 1]];
    const melody = inside.flatMap((i) => slots[i].notes);
    const barlines = lastOfBars(inside.flatMap((i) => slots[i].notes.map(() => slots[i].bar)));
    const shared = { keySignature: M.keySignature(home.key, home.mode), accidentals: "bar", ...(!k && { timeSignature }), ...(last === slots.length - 1 && { endBar: "final" }) };
    const notes = inside.map((i) => ({ ...(bass[i] || { gap: "blank" }), duration: slots[i].duration, dots: slots[i].dots, ...(texts[i] && { text: texts[i] }) }));
    return { first, last, spec: { brace: true, staves: [
      { clef: "treble", ...shared, ...(k && { barNumber: k * bars + 1 }), notes: melody, barlines, beams: RM.barBeams({ timeSignature, events: melody, barlines }) },
      { clef: "bass", ...shared, notes, barlines: lastOfBars(inside.map((i) => slots[i].bar)), ...(figures && { figures: figures.slice(first, last + 1) }) },
    ] } };
  });
}

const api = { inVoices, underMelody };

export default api;
