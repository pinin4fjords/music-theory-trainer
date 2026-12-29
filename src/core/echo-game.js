// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* core/echo-game.js - a phrase played back by ear, a note longer each round.
 *
 * create(midis) -> {
 *   length()   how many notes this round asks for
 *   place()    how many of them have been played
 *   begin()    starts the round over
 *   play(midi) -> "on"    right, with more of the round to come
 *                 "round" right, and the round is complete: length() has grown
 *                 "won"   right, and the phrase is complete
 *                 "miss"  wrong
 * }
 * A phrase may be answered in any octave: the first note of the round sets it.
 *
 * Default export: the module's API object.
 */
const FIRST_ROUND = 2;

function create(midis) {
  let length = Math.min(FIRST_ROUND, midis.length);
  let place = 0;
  let shift = 0;

  function begin() { place = 0; }

  function play(midi) {
    if (place === 0) {
      const away = midi - midis[0];
      shift = away % 12 === 0 ? away : 0;
    }
    if (midi !== midis[place] + shift) return "miss";
    place++;
    if (place < length) return "on";
    if (length === midis.length) return "won";
    length++;
    return "round";
  }

  return { length: () => length, place: () => place, begin, play };
}

const api = { create };

export default api;
