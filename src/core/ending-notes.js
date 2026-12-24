/* core/ending-notes.js - what to say about an ending a learner has written.
 *
 * notesOn({ model, bars, lead, key, mode }) -> [{ kind, text }], where `model`
 * is the staff editor's, `bars` how many it should have and `lead` the note
 * before it. `kind` is
 *   "fix"   a missing bar or one of the wrong length, the only errors
 *   "good"  something that works, and why
 *   "idea"  something to try: a matter of taste, worded as one
 *
 * Default export: the module's API object.
 */
import M from "../music.js";
import RM from "../rhythm-model.js";

const name = (n) => M.prettyAccidentals(M.spelledName(n));
const same = (a, b) => a.letter === b.letter && a.accidental === b.accidental;
const soundsLike = (a, b) => (M.spelledToMidi(a) - M.spelledToMidi(b)) % 12 === 0;

function grouping(model) {
  const { correct } = RM.checkGrouping(model);
  return correct ? null : { kind: "idea", text: "A note or rest hides where a beat starts. Split it at the beat, so that the rhythm is easier to read." };
}

function barLengths(model, bars) {
  const have = model.barlines.length + 1;
  if (have !== bars) {
    return { kind: "fix", text: `Your ending has ${have === 1 ? "1 bar" : `${have} bars`} and needs ${bars}. Select the last note of a bar to add or remove the bar line after it.` };
  }
  const { correct, message } = RM.checkBarTotals(model);
  return correct ? null : { kind: "fix", text: message };
}

function lastNote(note, tonic, triad) {
  if (same(note, tonic)) return { kind: "good", text: `It ends on ${name(note)}, the key note, so it sounds finished.` };
  if (soundsLike(note, tonic)) return { kind: "idea", text: `It ends on ${name(note)}, which sounds like the key note. In this key that note is written ${name(tonic)}.` };
  const chordNote = triad.findIndex((n) => same(n, note));
  return { kind: "idea", text: chordNote > 0
    ? `It ends on ${name(note)}, the ${["", "3rd", "5th"][chordNote]} of the key chord: a gentler close. Try ${name(tonic)}, the key note, for a firmer one.`
    : `It ends on ${name(note)}, which leaves the tune hanging. For a finished sound, try ending on ${name(tonic)}, the key note.` };
}

// What the last leading note, a semitone below the key note, does with its pull
// upwards. It is praised only where it closes the tune.
function leadingNote(steps, tonic) {
  const leading = M.transpose(tonic, 7, "major");
  const step = steps.filter(([from]) => same(from, leading)).pop();
  if (!step) return null;
  const [from, to] = step;
  const up = M.spelledToMidi(to) - M.spelledToMidi(from);
  if (same(to, tonic)) {
    return up === 1 && step === steps[steps.length - 1]
      ? { kind: "good", text: `${name(from)}, the leading note, rises to ${name(tonic)}. That pull makes an ending feel sure.` } : null;
  }
  return Math.abs(up) > 2
    ? { kind: "idea", text: `${name(from)} is the leading note, which wants to rise to ${name(tonic)}. Here it leaps away to ${name(to)}.` } : null;
}

function awkwardLeap(steps) {
  for (const [from, to] of steps) {
    const semitones = Math.abs(M.spelledToMidi(to) - M.spelledToMidi(from));
    if (semitones <= 2) continue;
    const interval = M.interval(...M.byPitch([from, to]));
    if (semitones > 12 || interval.number === 7 || !/^(perfect|major|minor)$/.test(interval.quality)) {
      const size = semitones > 12 ? "more than an octave" : `${M.aOrAn(interval.name)} ${interval.name}`;
      return { kind: "idea", text: `${name(from)} to ${name(to)} is a leap of ${size}, which is hard to sing. Try a smaller one, or a note in between.` };
    }
  }
  return null;
}

function notesOn({ model, bars, lead, key, mode }) {
  const line = [lead, ...model.events.map((e) => (e.rest ? null : e.notes[0]))];
  const sounding = line.slice(1).filter(Boolean);
  const tonic = M.parseSpelled(key, 4);
  // Each pair of notes with no rest between them.
  const steps = line.slice(1).map((note, i) => [line[i], note]).filter(([a, b]) => a && b);
  const lengths = barLengths(model, bars);
  return [
    lengths || grouping(model),
    ...(sounding.length
      ? [lastNote(sounding[sounding.length - 1], tonic, M.chordTriad(tonic, mode)), leadingNote(steps, tonic), awkwardLeap(steps)]
      : [{ kind: "idea", text: "Your ending is all rests. Add a note or two for the tune to land on." }]),
  ].filter(Boolean);
}

const api = { notesOn };

export default api;
