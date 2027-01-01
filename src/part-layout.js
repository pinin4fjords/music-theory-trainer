// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* part-layout.js - chords in four parts, and a melody with a bass, as StaffSpecs (notation.js).
 *
 * Default export: the module's API object.
 *   VOICES -> for each style (voice-leading.js STYLES), the parts in each voice of each stave
 *   PLAYERS -> for "voices", an instrument for each of those parts (staff-sound.js soundOf),
 *        each of its own tone, so that every part can be followed by ear, and for "duet", two
 *        parts on a stave each. Keyboard style has none
 *   together(notes, parts) -> the notes those parts have in a chord, as inVoices prints them: [part, note]
 *   inVoices({ key, mode }, chords, lengths, extra?) -> two staves with a voice to each
 *        part, stems up and down. Each chord has its notes from the bass up, with null
 *        for a part left blank, and `lengths` their note values, "h." for a dotted minim.
 *        `extra` goes on both staves, apart from `texts`, printed above the chords, `figures`,
 *        under them, `barNumber`, on the upper stave, and `style`. For "keyboard" the bass is
 *        alone on the lower stave, and the upper has the top part over a chord of the other two
 *   PLACES -> by style and part, where inVoices puts it: its { stave, voice, sharing }, `sharing` being
 *        the parts in that voice
 *   inSystems(home, chords, lengths, extra, bars) -> the same broken into lines of at most
 *        `bars` bars: [{ first, last, spec }], by chord
 *   barOf(barlines, at) -> the bar, from 1, of a chord; barsPerLine(barlines) -> how many to print on a line
 *   underMelody({ home, timeSignature, slots }, bass, { bars, texts?, figures? }) -> the
 *        systems of a melody with a bass note under each slot, at most `bars` bars long:
 *        [{ first, last, spec }], by slot. A slot is { notes, duration, dots, bar }: the
 *        melody's notes over one bass note, that note's value, and its bar from 0. `bass`
 *        has null where none is written, and `texts` and `figures` one for each bass note
 */
import M from "./music.js";
import RM from "./rhythm-model.js";

// The parts in each voice of each stave, the highest first.
const VOICES = { voices: [[[3], [2]], [[1], [0]]], keyboard: [[[3], [2, 1]], [[0]]] };
const PLACES = Object.fromEntries(Object.entries(VOICES).map(([style, staves]) => [style,
  Object.fromEntries(staves.flatMap((voices, stave) => voices.flatMap((sharing, voice) => sharing.map((part) => [part, { stave, voice, sharing }]))))]));

const PLAYERS = { voices: [["oboe", "clarinet"], ["horn", "bassoon"]], duet: ["oboe", "bassoon"] };

/** The notes that `parts` have in one chord, from the lowest up, each as [part, note]. */
const together = (notes, parts) => parts.flatMap((p) => (notes[p] ? [[p, notes[p]]] : []))
  .sort(([, a], [, b]) => M.diatonic(a) - M.diatonic(b));

function inVoices({ key, mode }, chords, lengths, extra = /** @type {any} */ ({})) {
  const { texts = [], figures, barNumber, style = "voices", ...shared } = extra;
  const voice = (parts, printed = []) => chords.map((notes, i) => {
    const more = { ...RM.parseValue(lengths[i]), ...(printed[i] && { text: printed[i] }) };
    const column = together(notes, parts).map(([, n]) => ({ ...n, ...more }));
    return column.length > 1 ? column : column[0] || { gap: "blank", ...more };
  });
  const stave = (clef, voices, more) => ({ clef, keySignature: M.keySignature(key, mode), ...shared, ...more, voices });
  const [upper, lower] = VOICES[style];
  return { brace: true, staves: [
    stave("treble", upper.map((parts, v) => voice(parts, v ? [] : texts)), barNumber && { barNumber }),
    stave("bass", lower.map((parts) => voice(parts)), figures && { figures }),
  ] };
}

/** The bar that a chord is in, from 1. */
const barOf = (barlines, at) => barlines.filter((c) => c < at).length + 1;
/** How many bars to print on a line: up to three together, and longer music by twos. */
const barsPerLine = (barlines = []) => (barlines.length < 3 ? 3 : 2);

function inSystems(home, chords, lengths, { texts = [], figures = undefined, barlines = [], timeSignature = undefined, endBar = undefined, ...extra }, bars) {
  const ends = [...barlines, chords.length - 1];
  return Array.from({ length: Math.ceil(ends.length / bars) }, (_, k) => {
    const first = k ? ends[k * bars - 1] + 1 : 0;
    const last = ends[Math.min(ends.length, (k + 1) * bars) - 1];
    const inside = (list) => list.slice(first, last + 1);
    return { first, last, spec: inVoices(home, inside(chords), inside(lengths), {
      ...extra, texts: inside(texts), ...(figures && { figures: inside(figures) }),
      barlines: barlines.filter((c) => c >= first && c < last).map((c) => c - first),
      ...(k ? { barNumber: k * bars + 1 } : timeSignature && { timeSignature }), ...(endBar && last === chords.length - 1 && { endBar }),
    }) };
  });
}

function underMelody({ home, timeSignature, slots }, bass, { bars, texts = [], figures = undefined }) {
  const total = slots[slots.length - 1].bar + 1;
  return Array.from({ length: Math.ceil(total / bars) }, (_, k) => {
    const inside = slots.flatMap(({ bar }, i) => (Math.floor(bar / bars) === k ? [i] : []));
    const [first, last] = [inside[0], inside[inside.length - 1]];
    const melody = inside.flatMap((i) => slots[i].notes);
    const barlines = RM.expectedBarlines({ timeSignature, events: melody });
    const shared = { keySignature: M.keySignature(home.key, home.mode), accidentals: "bar", ...(!k && { timeSignature }), ...(last === slots.length - 1 && { endBar: "final" }) };
    const notes = inside.map((i) => ({ ...(bass[i] || { gap: "blank" }), duration: slots[i].duration, dots: slots[i].dots, ...(texts[i] && { text: texts[i] }) }));
    return { first, last, spec: { brace: true, staves: [
      { clef: "treble", ...shared, ...(k && { barNumber: k * bars + 1 }), notes: melody, barlines, beams: RM.barBeams({ timeSignature, events: melody, barlines }) },
      { clef: "bass", ...shared, notes, barlines: RM.expectedBarlines({ timeSignature, events: notes }), ...(figures && { figures: figures.slice(first, last + 1) }) },
    ] } };
  });
}

const api = { VOICES, PLAYERS, together, barOf, barsPerLine, PLACES, inVoices, inSystems, underMelody };

export default api;
