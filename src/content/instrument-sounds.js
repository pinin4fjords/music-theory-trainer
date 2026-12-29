// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* content/instrument-sounds.js - one short tune to hear on each instrument the app has a sound for.
 *
 * Default export: the module's API object.
 *   NAMES            the instruments that can be heard, as data/instruments.js names them
 *   families(grade)  those met by a grade, [{ family, names }]
 *   staveFor(name)   the tune as that instrument plays it, as a stave to draw
 *   tuneOn(name)     the tune as audio.events() takes it, at a pitch that suits the instrument
 */
import M from "../music.js";
import staffSound from "../staff-sound.js";
import instrumentsData from "./data/instruments.js";
import shorthand from "./example-shorthand.js";

const { line, treble, bass } = shorthand;
const LOWEST_TREBLE = 57;

const TUNE = line("C4 E4 G4 A4:8 G4:8 E4 D4 C4:h");
const DRUM_NOTES = line("C3 G2:8 G2:8 C3 G2 C3:h");

// Octaves from the tune as written above to where each instrument plays it. A double
// bass sounds an octave lower again.
const OCTAVES = {
  violin: 1, viola: 0, cello: -1, "double bass": -1, flute: 1, oboe: 1, clarinet: 0, bassoon: -1,
  trumpet: 0, horn: 0, trombone: -1, tuba: -2, timpani: 0, piano: 0,
};
const NAMES = Object.keys(OCTAVES);

function families(grade) {
  return instrumentsData.byFamily(grade)
    .map(({ family, list }) => ({ family, names: list.map((i) => i.name).filter((name) => NAMES.includes(name)) }));
}

/** What an instrument plays, on a stave that suits it. */
function staveFor(name) {
  const notes = name === "timpani" ? DRUM_NOTES : TUNE.map((n) => ({ ...n, octave: n.octave + OCTAVES[name] }));
  return Math.min(...notes.map(M.spelledToMidi)) < LOWEST_TREBLE ? bass(notes) : treble(notes);
}

const tuneOn = (name) => staffSound.soundOf(staveFor(name), name);

const api = { NAMES, families, staveFor, tuneOn };

export default api;
