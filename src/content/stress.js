// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* content/stress.js - how strongly each moment of a bar is felt, for music that shows its metre.
 *
 * Default export: the module's API object.
 *   at(beats, crotchet) -> "bar" for the first beat of a bar, "medium" for the third of four,
 *        "beat" for any other beat, or "off" between them. `beats` is how many
 *        quavers each beat of a bar has, so they need not be equal
 */
function at(beats, crotchet) {
  const bar = beats.reduce((a, b) => a + b);
  const quaver = ((crotchet * 2) % bar + bar) % bar;
  let start = 0;
  const beat = beats.findIndex((length) => {
    if (start === quaver) return true;
    start += length;
    return false;
  });
  if (beat < 0) return "off";
  return beat === 0 ? "bar" : beats.length === 4 && beat === 2 ? "medium" : "beat";
}

export default { at };
