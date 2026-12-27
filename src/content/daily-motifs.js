/* content/daily-motifs.js - famous openings, one of which is on Home each day.
 *
 * Default export: the module's API object.
 *   all        -> [{ title, spec, sound, beatSec }]
 *   of(now)    -> the one for the day of that timestamp
 */
import shorthand from "./example-shorthand.js";
import staffSound from "../staff-sound.js";
import srs from "../core/srs.js";
import welcomeMotif from "./welcome-motif.js";

const { line, treble, bass, inKey } = shorthand;

// `wave` lifts the left of the stave and drops the right, or the reverse if negative: a tune
// that rises needs it negative or small, or its notes look level. The rest goes to the stave.
function motif({ title, stave, notes, key, beatSec, wave, ...marks }) {
  const spec = stave(line(notes), inKey(...key, { display: { wave }, ...marks }));
  return { title, spec, sound: staffSound.soundOf(spec), beatSec };
}

const all = [
  { ...welcomeMotif, title: "Beethoven, Symphony No. 5" },
  motif({
    title: "Bach, Cello Suite No. 1", stave: bass, key: ["G", "major"], timeSignature: "4/4", beatSec: 0.85, wave: 6,
    notes: "G2:16 D3:16 B3:16 A3:16 B3:16 D3:16 B3:16 D3:16", beams: [[0, 3], [4, 7]],
  }),
  motif({
    title: "Mozart, Symphony No. 40", stave: treble, key: ["G", "minor"], timeSignature: "C|", beatSec: 0.29, wave: 6,
    notes: "Eb5:8 D5:8 D5:q Eb5:8 D5:8 D5:q Eb5:8 D5:8 D5:q Bb5:q", beams: [[0, 1], [3, 4], [6, 7]], barlines: [1, 7],
  }),
  motif({
    title: "Beethoven, Für Elise", stave: treble, key: ["A", "minor"], timeSignature: "3/8", beatSec: 0.8, wave: 12,
    notes: "E5:16 D#5:16 E5:16 D#5:16 E5:16 B4:16 D5:16 C5:16 A4:8", beams: [[0, 1], [2, 7]], barlines: [1, 7], accidentals: "bar",
  }),
  motif({
    title: "Beethoven, “Ode to Joy”", stave: bass, key: ["D", "major"], timeSignature: "4/4", beatSec: 0.375, wave: -5,
    notes: "F#3:h G3:q A3:q A3:q G3:q F#3:q E3:q", barlines: [2],
  }),
];

const of = (now) => all[srs.dayNumber(srs.dayKey(now)) % all.length];

const api = { all, of };

export default api;
