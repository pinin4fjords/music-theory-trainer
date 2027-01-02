// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* The signs of content/data/signs.js that a stave has in it. */
import signsData from "../src/content/data/signs.js";

const TIME_SIGNS = { C: "common", "C|": "allabreve" };
export const SAME_METRE = { "4/4": "common", "2/2": "allabreve" };
export const signById = (id) => signsData.SIGNS.find((s) => s.id === id);
export const heads = (spec) => (spec.notes || []).map((c) => [].concat(c)[0]);

export function signsDrawn(spec) {
  const ids = heads(spec).map((n) => n.articulation).filter(Boolean);
  (spec.hairpins || []).forEach((h) => ids.push(h[2]));
  if ((spec.slurs || []).some(([a, b]) => heads(spec).slice(a, b + 1).some((n) => n.articulation === "staccato"))) ids.push("semistaccato");
  if (heads(spec).some((n) => n.arpeggio)) ids.push("arpeggio");
  if (TIME_SIGNS[spec.timeSignature]) ids.push(TIME_SIGNS[spec.timeSignature]);
  if (spec.tempo) ids.push("metronome");
  if (spec.multiRest) ids.push("multirest");
  if (spec.pedal) ids.push("pedal");
  if (spec.ottava) ids.push("ottava");
  if (spec.voltas) ids.push("voltas");
  if ((spec.slurs || []).length) ids.push("slur");
  if (heads(spec).some((n) => n.tieToNext)) ids.push("tie");
  if ([spec.startBar, spec.endBar, ...Object.values(spec.barStyles || {})].some((style) => /repeat/.test(style || ""))) ids.push("repeat");
  return ids.map(signById).filter(Boolean);
}
