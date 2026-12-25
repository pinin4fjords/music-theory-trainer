/* part-layout.js - chords in four parts as a StaffSpec (notation.js).
 *
 * Default export: the module's API object.
 *   inVoices({ key, mode }, chords, lengths, extra?) -> two staves with a voice to each
 *        part, stems up and down. Each chord has its notes from the bass up, with null
 *        for a part left blank, and `lengths` their note values. `extra` goes on both
 *        staves, apart from `texts`, printed above the chords, and `figures`, under them
 */
import M from "./music.js";

function inVoices({ key, mode }, chords, lengths, { texts = [], figures = undefined, ...extra } = {}) {
  const part = (p, printed = []) => chords.map((notes, i) => ({ ...(notes[p] || { gap: "blank" }), duration: lengths[i], ...(printed[i] && { text: printed[i] }) }));
  const stave = (clef, voices, more) => ({ clef, keySignature: M.keySignature(key, mode), ...extra, ...more, voices });
  return { brace: true, staves: [stave("treble", [part(3, texts), part(2)]), stave("bass", [part(1), part(0)], figures && { figures })] };
}

const api = { inVoices };

export default api;
