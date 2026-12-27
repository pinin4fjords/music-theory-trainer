// Answers to the longer writing tasks, as the editors' snapshots give them: the model that a
// question's explanation shows, and the task as the learner first sees it.
import RM from "../src/rhythm-model.js";
import staffCredit from "../src/staff-credit.js";
import harmonyCheck from "../src/harmony-check.js";

const { notation: N } = globalThis.MTT;

export const eventOf = (note) => {
  const [head] = [note].flat();
  return { notes: [note].flat().map(({ letter, accidental, octave }) => ({ letter, accidental, octave })), duration: head.duration, dots: head.dots || 0, rest: !!head.rest, tie: !!head.tieToNext };
};
const PLAN = { player: "", peak: "", middle: "", speed: "Moderato", start: "mf", second: "mf", third: "mf" };
const lineOf = (line) => ({ ...staffCredit.startModel(line), editable: line.columns.map((_, i) => line.editableCols.includes(i)) });
const barOf = (barlines, i) => barlines.filter((b) => b < i).length;
// The learner writes whole bars, though some between them may be given.
function answered(start, events) {
  const barlines = RM.expectedBarlines({ timeSignature: start.timeSignature, events });
  const own = new Set(start.editable.flatMap((is, i) => (is ? [barOf(start.barlines, i)] : [])));
  return { ...start, events, barlines, editable: events.map((_, i) => own.has(barOf(barlines, i))) };
}

/** What the editor holds before anything is written. */
export function startOf(task) {
  if (task.parts) return { chords: task.parts.chords };
  if (task.harmony) return { picks: task.harmony.picks };
  if (task.score) return { timeSignature: task.timeSignature, lines: task.score.lines.map(lineOf) };
  return { ...lineOf(task), plan: { player: "", peak: "", middle: "", speed: "", start: "", second: "", third: "" } };
}

/** The good answer that the explanation of `q` shows. */
export function modelAnswer({ buildTask: task, explanation }) {
  const start = startOf(task);
  if (task.parts) {
    const voices = N.staffSpecs(explanation)[0].staves.flatMap((stave) => stave.voices).reverse();
    return { chords: start.chords.map((_, i) => voices.map((voice) => eventOf(voice[i]).notes[0])) };
  }
  if (task.harmony) {
    const labels = N.plainText(explanation, true).match(/(?:: |stand for )([^.]*?)\./)[1].split(" - ");
    const { menu, figures } = task.harmony.spec;
    const named = menu.flatMap(({ name, sevenths = [] }) => [...[0, 1, 2].map((inversion) => ({ name, inversion, seventh: false })), ...sevenths.map((inversion) => ({ name, inversion, seventh: true }))]);
    return { picks: labels.map((label, i) => (figures ? figures[i].map(({ pick }) => pick) : named).find((pick) => harmonyCheck.labelOf(pick, menu) === label)) };
  }
  const systems = N.staffSpecs(explanation);
  if (!task.score) return { ...answered(start, systems.flatMap(({ notes }) => notes.map(eventOf))), plan: { ...PLAN, player: task.plan && task.plan.players ? task.plan.players[0] : "" } };
  const first = (task.score.given.above || []).length;
  return { ...start, lines: start.lines.map((line, l) => answered(line, systems.flatMap(({ staves }) => staves[first + l].notes.map(eventOf)))) };
}
