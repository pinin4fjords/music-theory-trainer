/* content/daily-motifs.js - famous openings, one of which is on Home each day.
 *
 * Default export: the module's API object.
 *   all        -> [{ title, spec, sound, beatSec }]
 *   of(now)    -> the one for the day of that timestamp
 */
import shorthand from "./example-shorthand.js";
import staffSound from "../staff-sound.js";
import welcomeMotif from "./welcome-motif.js";

const { line, treble, bass, inKey } = shorthand;
const DAY_MS = 86400000;

// `wave` lifts the left of the stave and drops the right, or the reverse if negative: a tune
// that rises needs it negative or small, or its notes look level.
function motif(title, stave, notes, [key, mode], beatSec, wave, marks) {
  const spec = stave(line(notes), inKey(key, mode, { startBar: "none", endBar: "none", display: { wave, run: 60 }, ...marks }));
  return { title, spec, sound: staffSound.soundOf(spec), beatSec };
}

const all = [
  { ...welcomeMotif, title: "Beethoven, Symphony No. 5" },
  motif("Bach, Cello Suite No. 1", bass, "G2:16 D3:16 B3:16 A3:16 B3:16 D3:16 B3:16 D3:16", ["G", "major"], 0.85, 6,
    { timeSignature: "4/4", beams: [[0, 3], [4, 7]] }),
  motif("Mozart, Symphony No. 40", treble, "Eb5:8 D5:8 D5:q Eb5:8 D5:8 D5:q Eb5:8 D5:8 D5:q Bb5:q", ["G", "minor"], 0.29, 6,
    { timeSignature: "C|", beams: [[0, 1], [3, 4], [6, 7]], barlines: [1, 7] }),
  motif("Beethoven, Für Elise", treble, "E5:16 D#5:16 E5:16 D#5:16 E5:16 B4:16 D5:16 C5:16 A4:8", ["A", "minor"], 0.8, 12,
    { timeSignature: "3/8", beams: [[0, 1], [2, 7]], barlines: [1, 7], accidentals: "bar" }),
  motif("Beethoven, “Ode to Joy”", bass, "F#3:h G3:q A3:q A3:q G3:q F#3:q E3:q", ["D", "major"], 0.375, -5,
    { timeSignature: "4/4", barlines: [2] }),
];

function of(now) {
  const date = new Date(now);
  const day = Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / DAY_MS);
  return all[day % all.length];
}

const api = { all, of };

export default api;
