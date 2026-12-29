// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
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
// that rises needs it negative or small, or its notes look level. `signs` has the articulations
// by column, `player` is what it is heard on, by default the piano, and the rest goes to the stave.
function motif({ title, player = undefined, stave, notes, key, beatSec, wave, signs = {}, ...marks }) {
  const columns = line(notes).map((note, i) => (signs[i] ? { ...note, articulation: signs[i] } : note));
  const spec = stave(columns, inKey(...key, { display: { wave }, ...marks }));
  return { title, spec, sound: staffSound.soundOf(spec, player), beatSec };
}

const all = [
  { ...welcomeMotif, title: "Beethoven, Symphony No. 5" },
  motif({
    title: "Bach, Cello Suite No. 1", player: "cello", stave: bass, key: ["G", "major"], timeSignature: "4/4", beatSec: 0.85, wave: 6,
    notes: "G2:16 D3:16 B3:16 A3:16 B3:16 D3:16 B3:16 D3:16", beams: [[0, 3], [4, 7]],
  }),
  motif({
    title: "Tchaikovsky, Swan Lake", player: "oboe", stave: treble, key: ["B", "minor"], timeSignature: "C", beatSec: 0.71, wave: 8,
    notes: "F#5:h B4:8 C#5:8 D5:8 E5:8 F#5:q. D5:8 F#5:q. D5:8 F#5:q.", beams: [[1, 4]], barlines: [4, 8],
  }),
  motif({
    title: "Mozart, Symphony No. 40", player: "violin", stave: treble, key: ["G", "minor"], timeSignature: "C|", beatSec: 0.29, wave: 6,
    notes: "Eb5:8 D5:8 D5:q Eb5:8 D5:8 D5:q Eb5:8 D5:8 D5:q Bb5:q", beams: [[0, 1], [3, 4], [6, 7]], barlines: [1, 7],
  }),
  motif({
    title: "Grieg, In the Hall of the Mountain King", player: "cello", stave: bass, key: ["B", "minor"], timeSignature: "4/4", beatSec: 0.435, wave: -8,
    notes: "B2:8 C#3:8 D3:8 E3:8 F#3:8 D3:8 F#3:q", beams: [[0, 3], [4, 5]],
    signs: ["staccato", "staccato", "staccato", "staccato", ["staccato", "accent"], "staccato", "staccato"],
  }),
  motif({
    title: "Pachelbel, Canon in D", player: "violin", stave: treble, key: ["D", "major"], timeSignature: "C", beatSec: 0.95, wave: 12,
    notes: "F#5:q E5:q D5:q C#5:q B4:q A4:q B4:q C#5:q", barlines: [3],
  }),
  motif({
    title: "Mussorgsky, Pictures at an Exhibition", stave: treble, key: ["Bb", "major"], timeSignature: "5/4", beatSec: 0.56, wave: -5,
    notes: "G4:q F4:q Bb4:q C5:8 F5:8 D5:q", beams: [[3, 4]],
    signs: { 0: "tenuto", 1: "tenuto", 2: "tenuto", 5: "tenuto" },
  }),
  motif({
    title: "Beethoven, Für Elise", stave: treble, key: ["A", "minor"], timeSignature: "3/8", beatSec: 0.87, wave: 12,
    notes: "E5:16 D#5:16 E5:16 D#5:16 E5:16 B4:16 D5:16 C5:16 A4:8", beams: [[0, 1], [2, 7]], barlines: [1, 7], accidentals: "bar",
  }),
  motif({
    title: "Vivaldi, Spring from The Four Seasons", player: "violin", stave: treble, key: ["E", "major"], timeSignature: "4/4", beatSec: 0.6, wave: -6,
    notes: "E5:8 G#5:8 G#5:8 G#5:8 F#5:16 E5:16 B5:q.", beams: [[1, 2], [3, 5]], barlines: [0],
  }),
  motif({
    title: "Satie, Gymnopédie No. 1", stave: treble, key: ["D", "major"], timeSignature: "3/4", beatSec: 0.83, wave: 12,
    notes: "-:q F#5:q A5:q G5:q F#5:q C#5:q B4:q C#5:q D5:q A4:h.", barlines: [2, 5, 8],
  }),
  motif({
    title: "Haydn, “Surprise” Symphony", player: "violin", stave: treble, key: ["C", "major"], timeSignature: "2/4", beatSec: 1.09, wave: -6,
    notes: "C4:8 C4:8 E4:8 E4:8 G4:8 G4:8 E4:q", beams: [[0, 3], [4, 5]], barlines: [3],
    signs: ["staccato", "staccato", "staccato", "staccato", "staccato", "staccato", "tenuto"],
  }),
  motif({
    title: "Dvořák, “New World” Symphony", stave: treble, key: ["Db", "major"], timeSignature: "C", beatSec: 1.36, wave: 10,
    notes: "F4:8. Ab4:16 Ab4:q F4:8. Eb4:16 Db4:q Eb4:8. F4:16 Ab4:8. F4:16 Eb4:h", beams: [[0, 1], [3, 4], [6, 7], [8, 9]], barlines: [5],
  }),
  motif({
    title: "Beethoven, “Ode to Joy”", player: "cello", stave: bass, key: ["D", "major"], timeSignature: "4/4", beatSec: 0.375, wave: -5,
    notes: "F#3:h G3:q A3:q A3:q G3:q F#3:q E3:q", barlines: [2],
  }),
  motif({
    title: "Smetana, The Moldau", player: "violin", stave: treble, key: ["E", "minor"], timeSignature: "6/8", beatSec: 0.74, wave: -8,
    notes: "B4:8 E5:q F#5:8 G5:q A5:8 B5:q B5:8 B5:q.", barlines: [0, 4],
  }),
  motif({
    title: "Brahms, Lullaby", player: "voice", stave: treble, key: ["Eb", "major"], timeSignature: "3/4", beatSec: 0.79, wave: -5,
    notes: "G4:8 G4:8 Bb4:q. G4:8 G4:q Bb4:q", barlines: [1, 4],
  }),
  motif({
    title: "Mildred J. Hill, Good Morning to All", player: "voice", stave: treble, key: ["G", "major"], timeSignature: "3/4", beatSec: 0.55, wave: -5,
    notes: "D4:q E4:q D4:q G4:q F#4:h D4:q E4:q D4:q A4:q G4:h", barlines: [0, 3, 5, 8],
  }),
];

const of = (now) => all[srs.dayNumber(srs.dayKey(now)) % all.length];

const api = { all, of };

export default api;
