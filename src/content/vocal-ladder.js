// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* content/vocal-ladder.js - the exercises of the Playground's "Sing in tune",
 * easiest first: one long note, steps, short scales, then leaps.
 *
 * Default export: the module's API object.
 *   VOICES                 [{ id, label, starts }]: where each kind of voice sits, and
 *                          the notes its exercises start on
 *   EXERCISES              [{ title, tip, moves, holdMs }]: `moves` are intervals from the
 *                          starting note, such as "M2" up and "-m2" down
 *   notes(exercise, start) the exercise from a starting note, as spelled notes
 */
import M from "../music.js";

const LONG_MS = 2000;
const STEP_MS = 480;

const VOICES = [
  { id: "low", label: "Low", starts: ["C3", "D3", "A2"] },
  { id: "middle", label: "Middle", starts: ["G3", "A3", "F3"] },
  { id: "high", label: "High", starts: ["C4", "D4", "E4"] },
];

const EXERCISES = [
  { title: "One long note", moves: "P1", holdMs: LONG_MS, tip: "Breathe in, then sing 'lah' and keep the note going. If you can't find it, slide your voice slowly up or down until you reach the band." },
  { title: "Up a tone and back", moves: "P1 M2 P1", tip: "A tone is the step from do to re, the first two notes of a major scale." },
  { title: "Down a tone and back", moves: "P1 -M2 P1", tip: "Go down one step, then come home to the note you began on." },
  { title: "Down a semitone and back", moves: "P1 -m2 P1", tip: "This is the smallest step on the piano. Going back up, it is the last step of a major scale, ti to do." },
  { title: "Up a semitone and back", moves: "P1 m2 P1", tip: "Move only a little: this step is half the size of a tone." },
  { title: "Do re mi re do", moves: "P1 M2 M3 M2 P1", tip: "Two tones up, then the same two back down." },
  { title: "The start of a minor scale", moves: "P1 M2 m3 M2 P1", tip: "A tone, then a semitone. The third note is a semitone lower than mi." },
  { title: "Five notes up and down", moves: "P1 M2 M3 P4 P5 P4 M3 M2 P1", tip: "The step from the 3rd note to the 4th is a semitone. The others are tones." },
  { title: "Up a major 3rd", moves: "P1 M3 P1", tip: "Sing do re mi in your head, and leave out the re." },
  { title: "Up a minor 3rd", moves: "P1 m3 P1", tip: "Think of the first three notes of a minor scale, and leave out the middle one." },
  { title: "Up a perfect 5th", moves: "P1 P5 P1", tip: "Think up the scale to the 5th note. If the leap falls short, slide up into it." },
  { title: "Up a perfect 4th", moves: "P1 P4 P1", tip: "Think up the scale to the 4th note, a tone below the 5th." },
  { title: "Down a perfect 4th and back", moves: "P1 -P4 P1", tip: "The leap back up is from the 5th of the scale to the key note. Grade 5 sight-singing can ask for it." },
  { title: "A whole octave by step", moves: "P1 M2 M3 P4 P5 M6 M7 P8", tip: "The semitones are the 3rd step and the last one. Take a breath whenever you need it." },
  { title: "Up an octave", moves: "P1 P8 P1", tip: "The top note has the same name as the first. If you can't find it, walk up the scale to it." },
].map((e) => ({ holdMs: STEP_MS, ...e }));

const QUALITY = { P: "perfect", M: "major", m: "minor" };

function notes({ moves }, start) {
  const from = M.parseSpelled(start.slice(0, -1), Number(start.slice(-1)));
  return moves.split(" ").map((move) => {
    const [, down, quality, number] = /^(-?)([PMm])(\d)$/.exec(move);
    return M.transpose(from, Number(number), QUALITY[quality], down ? -1 : 1);
  });
}

const api = { VOICES, EXERCISES, notes };

export default api;
