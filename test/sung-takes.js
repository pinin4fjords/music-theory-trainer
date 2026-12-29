// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
// Detector frames for a sung phrase. Each note is [midi, beats]; one beat lasts
// `beatFrames` frames. `gap` unclear frames separate notes (a breath or
// consonant); the gap is taken from the note's own length so onsets stay on the
// beat grid.
export function sing(notes, { beatFrames = 6, gap = 1, clarity = 0.9 } = {}) {
  const frames = [];
  notes.forEach(([midi, beats]) => {
    const len = Math.round(beats * beatFrames);
    for (let i = 0; i < len - gap; i++) frames.push({ midi, clarity });
    for (let i = 0; i < gap; i++) frames.push({ midi: null, clarity: 0.2 });
  });
  return frames;
}
