/* core/ending-notes.js - what to say about an ending a learner has written.
 *
 * notesOn({ model, lead, key, mode }) -> [{ kind, text }], where `model` is the
 * staff editor's, `lead` the note before the ending. `kind` is
 *   "fix"   a bar of the wrong length, the one thing that is an error
 *   "good"  something that works, and why
 *   "idea"  something to try: a matter of taste, worded as one
 *
 * Default export: the module's API object.
 */
import M from "../music.js";
import RM from "../rhythm-model.js";

const pc = (n) => ((M.spelledToMidi(n) % 12) + 12) % 12;
const name = (n) => M.prettyAccidentals(M.spelledName(n));

function lastNote(note, tonic, triad) {
  if (pc(note) === pc(tonic)) return { kind: "good", text: `It ends on ${name(note)}, the key note, so it sounds finished.` };
  const chordNote = triad.findIndex((n) => pc(n) === pc(note));
  return { kind: "idea", text: chordNote > 0
    ? `It ends on ${name(note)}, the ${["", "3rd", "5th"][chordNote]} of the key chord: a gentler close. Try ${name(tonic)}, the key note, for a firmer one.`
    : `It ends on ${name(note)}, which leaves the tune hanging. For a finished sound, try ending on ${name(tonic)}, the key note.` };
}

// The note a semitone below the key note pulls up to it.
function leadingNote(notes, tonic) {
  const at = notes.findLastIndex((n, i) => i < notes.length - 1 && pc(n) === (pc(tonic) + 11) % 12);
  if (at < 0) return null;
  const [note, next] = [notes[at], notes[at + 1]];
  if (pc(next) === pc(tonic)) {
    return M.spelledToMidi(next) - M.spelledToMidi(note) === 1
      ? { kind: "good", text: `${name(note)}, the leading note, rises to ${name(tonic)}. That pull makes an ending feel sure.` } : null;
  }
  const { number } = M.interval(...M.byPitch([note, next]));
  return number > 2 ? { kind: "idea", text: `${name(note)} is the leading note, which wants to rise to ${name(tonic)}. Here it leaps away to ${name(next)}.` } : null;
}

function leap(notes) {
  for (let i = 1; i < notes.length; i++) {
    const [low, high] = M.byPitch([notes[i - 1], notes[i]]);
    const interval = M.interval(low, high);
    const wide = M.spelledToMidi(high) - M.spelledToMidi(low) > 12;
    if (wide || interval.number === 7 || interval.quality === "augmented" || interval.quality === "diminished") {
      const size = wide ? "more than an octave" : `${M.aOrAn(interval.name)} ${interval.name}`;
      return { kind: "idea", text: `${name(notes[i - 1])} to ${name(notes[i])} is a leap of ${size}, which is hard to sing. Try a smaller one, or a note in between.` };
    }
  }
  return null;
}

function close(model) {
  const last = model.events.at(-1);
  const { beat } = RM.metre(model.timeSignature);
  return RM.valueTicks(last.duration, last.dots) <= beat / 2
    ? { kind: "idea", text: "The last note is very short. A longer one gives the tune time to settle." } : null;
}

function notesOn({ model, lead, key, mode }) {
  const notes = model.events.filter((e) => !e.rest).map((e) => e.notes[0]);
  if (!notes.length) return [{ kind: "idea", text: "Your ending is all rests. Add a note or two for the tune to land on." }];
  const tonic = M.parseSpelled(key, 4);
  const triad = M.chordTriad(tonic, mode);
  const bars = RM.checkBarTotals(model);
  return [
    bars.correct ? null : { kind: "fix", text: bars.message },
    lastNote(notes.at(-1), tonic, triad),
    leadingNote(notes, tonic),
    leap([lead, ...notes]),
    model.events.at(-1).rest ? null : close(model),
  ].filter(Boolean);
}

const api = { notesOn };

export default api;
