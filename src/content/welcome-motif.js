// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* content/welcome-motif.js - the music a new learner meets on the first screen:
 * the motif that opens Beethoven's Fifth Symphony, as the violins play it.
 *
 * Default export: { caption, spec, sound, beatSec }, as in lesson-examples.js.
 */
import shorthand from "./example-shorthand.js";
import staffSound from "../staff-sound.js";

const { line, treble, inKey } = shorthand;

const notes = line("-:8 G4:8 G4:8 G4:8 Eb4:h");
notes.at(-1).articulation = "fermata";
const spec = treble(notes, inKey("C", "minor", {
  timeSignature: "2/4", beams: [[1, 3]], barlines: [3], display: { wave: 14 },
}));

const PAUSE_BEATS = 5;
const sound = staffSound.soundOf(spec, "violin");
sound.at(-1).beats = PAUSE_BEATS;

const api = {
  caption: "The motif that opens Beethoven's Fifth",
  spec,
  sound,
  beatSec: 60 / (108 * 2), // Beethoven's mark is a minim = 108.
};

export default api;
