/* staff-credit.js - part marks for a staff answer in a mock paper.
 *
 * inParts(task) says whether a build task is of a kind that asks for several things, each
 * right or wrong by itself: the notes of a melody, scale or chord, bar lines, or
 * groups to beam.
 * parts(task) is how many things this one leaves to write.
 * share(task, model) is how much of it the editor's snapshot() or getModel() has right,
 * from 0 to 1. What the question gave earns nothing, and each thing added wrongly costs
 * as much as one put right.
 *
 * Default export: the module's API object.
 */
import M from "./music.js";
import RM from "./rhythm-model.js";
import staffCheck from "./staff-check.js";

/** The answer as the question sets it out, before anything is written. */
function startModel(task) {
  return {
    timeSignature: task.timeSignature || null,
    events: task.columns.map((notes, i) => ({ notes, duration: "q", dots: 0, rest: false, tie: false, ...(task.rhythm || [])[i] })),
    barlines: task.barlines || [], beams: task.beams || [], tuplets: task.tuplets || [], signature: [],
  };
}

const markedColumns = (task, model) => Object.keys(staffCheck.check(task.check, model).marks.columns).length;

function chordFaults({ check: { target } }, model) {
  const written = model.events[0].notes.map(M.spelledName);
  const missing = target.map(M.spelledName).filter((name) => !written.includes(name)).length;
  return Math.max(missing, written.length - (target.length - missing));
}

// A thing in the wrong place is also missing from the right one, which is one slip.
const slips = (missing, extra) => Math.max(missing.length, extra.length);
const marked = ({ marks }) => Object.keys(marks.boundaries).map(Number);

function barlineFaults(task, model) {
  const have = new Set(model.barlines);
  const wrong = marked(RM.checkBarlines(model, task.check.upbeat));
  return slips(wrong.filter((i) => !have.has(i)), wrong.filter((i) => have.has(i)));
}

// A group left with some of its notes unjoined counts once, however many they are.
function beamFaults(_, model) {
  const have = RM.joinSet(model.beams);
  const wrong = marked(RM.checkBeams(model));
  const missing = wrong.filter((i) => !have.has(i));
  const right = [...have].filter((i) => !wrong.includes(i));
  const groups = RM.beamsFromJoins(right.concat(missing));
  return slips(groups.filter(([first, last]) => missing.some((i) => i >= first && i < last)), wrong.filter((i) => have.has(i)));
}

const FAULTS = { notes: markedColumns, chromatic: markedColumns, chord: chordFaults, beams: beamFaults, barlines: barlineFaults };
const faults = (task, model) => FAULTS[task.check.check](task, model);

function inParts(task) {
  const kind = task.check && task.check.check;
  return !!FAULTS[kind] && (kind !== "notes" || task.editableCols.length > 1);
}

const parts = (task) => faults(task, startModel(task));

function share(task, model) {
  if (staffCheck.check(task.check, model).correct) return 1;
  // An answer can be wrong as a whole, as a chord in the wrong order is, with every part right.
  return Math.max(0, 1 - Math.max(1, faults(task, model)) / parts(task));
}

const api = { inParts, parts, share, startModel };

export default api;
