// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* staff-credit.js - part marks for a staff answer in a mock paper.
 *
 * inParts(task) says whether a build task is of a kind that asks for several things, each
 * right or wrong by itself: the notes of a melody, scale or chord, bar lines, or
 * groups to beam. A longer piece of writing has many good answers, and no fixed number of parts:
 * parts() is then Infinity, and the share comes from writing-credit.js.
 * startModel(task) is the staff as the question sets it out.
 * parts(task) is how many things this one leaves to write.
 * share(task, model) is how much of it the editor's snapshot() or getModel() has right,
 * from 0 to 1. What the question gave earns nothing, and neither does more than was
 * asked for: something extra costs as much as something missing.
 *
 * Default export: the module's API object.
 */
import M from "./music.js";
import RM from "./rhythm-model.js";
import staffCheck from "./staff-check.js";
import writingCredit from "./writing-credit.js";

function startModel(task) {
  return {
    timeSignature: task.timeSignature || null,
    events: task.columns.map((notes, i) => ({ notes, duration: "q", dots: 0, rest: false, tie: false, ...(task.rhythm || [])[i] })),
    barlines: task.barlines || [], beams: task.beams || [], tuplets: task.tuplets || [], signature: [],
  };
}

const count = (list, test) => list.filter(test).length;

// Something in the wrong place is also missing from the right one, which is one slip.
const slips = (missing, extra) => Math.max(missing, extra);

const noteFaults = ({ check: { target } }, model) =>
  count(model.events, ({ notes: [n] }, i) => !M.sameSpelling(n, target[i]));

// The checker marks only the note that breaks a run of semitones, as those after it may be
// right from there on. The notes of the octave that are never reached count too, or a
// short run over and over would pass for a scale.
function chromaticFaults({ check }, model) {
  const { tonic, descending } = check;
  const reached = new Set(model.events.map(({ notes: [n] }) => M.spelledToMidi(n)));
  const octave = model.events.map((_, i) => M.spelledToMidi(tonic) + (descending ? -i : i));
  return Math.max(Object.keys(staffCheck.check(check, model).marks.columns).length, count(octave, (midi) => !reached.has(midi)));
}

function chordFaults({ check: { target } }, model) {
  const written = model.events[0].notes.map(M.spelledName);
  const missing = count(target, (n) => !written.includes(M.spelledName(n)));
  return missing + Math.max(0, written.length - target.length);
}

// A bar line is right in its own place, or a whole bar after the one before it, so that one
// miscounted bar does not spoil the rest.
function barlineFaults({ check: { upbeat = 0 } }, model) {
  const { bar } = RM.metre(model.timeSignature);
  const spans = RM.spans(model);
  const want = RM.expectedBarlines(model, upbeat);
  const have = [...model.barlines].sort((a, b) => a - b);
  const endOf = (i) => spans[i][1];
  const inPlace = count(have, (i) => want.includes(i));
  const inStep = count(have, (i, k) => endOf(i) - (k ? endOf(have[k - 1]) : 0) === (k || !upbeat ? bar : upbeat));
  const right = Math.min(want.length, Math.max(inPlace, inStep));
  return slips(want.length - right, have.length - right);
}

// A beam is right when it joins one group and nothing else. A bar that can be beamed in
// several ways is held to the nearest.
function beamFaults(_, model) {
  const have = model.beams.map(String);
  const nearest = RM.beamOptions(model).map(({ ids, options }) => {
    const inBar = count(model.beams, ([first]) => ids.includes(first));
    return Math.min(...options.map((joins) => {
      const want = RM.beamsFromJoins(joins).map(String);
      const right = count(want, (beam) => have.includes(beam));
      return slips(want.length - right, inBar - right);
    }));
  });
  return nearest.reduce((a, b) => a + b, 0);
}

const FAULTS = { notes: noteFaults, chromatic: chromaticFaults, chord: chordFaults, beams: beamFaults, barlines: barlineFaults };
const faults = (task, model) => FAULTS[task.check.check](task, model);

function inParts(task) {
  if (writingCredit.covers(task)) return true;
  const kind = task.check && task.check.check;
  return !!FAULTS[kind] && (kind !== "notes" || task.editableCols.length > 1);
}

const parts = (task) => (writingCredit.covers(task) ? Infinity : faults(task, startModel(task)));

function share(task, model) {
  if (writingCredit.covers(task)) return writingCredit.assess(task, model).share;
  if (staffCheck.check(task.check, model).correct) return 1;
  // An answer can be wrong as a whole, as a chord in the wrong order is, with every part right.
  return Math.max(0, 1 - Math.max(1, faults(task, model)) / parts(task));
}

const api = { inParts, parts, share, startModel };

export default api;
