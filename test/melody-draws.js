// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
// Melodies drawn from one of the aural melody specs, for the tests that sample them.
import auralData from "../src/content/aural/data.js";
import auralHelpers from "../src/content/aural/helpers.js";
import engine from "../src/content/aural/melody-engine.js";
import R from "../src/core/rng.js";

export function drawMelodies(id, seed, count) {
  const spec = auralData.MELODY_SPECS[id];
  const rng = R.create(seed);
  const make = spec.metres ? auralHelpers.metredMelody : engine.generateMelody;
  return Array.from({ length: count }, () => make(rng, spec));
}
