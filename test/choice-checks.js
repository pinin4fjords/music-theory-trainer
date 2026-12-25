const { music, notation } = globalThis.MTT;

export const plain = (s) => notation.plainText(s).toLowerCase();

// Objectives where a same-sounding distractor is a spelling the learner must
// reject: the staff, the interval or the question fixes the letter name.
export const SPELLING_IS_THE_SKILL = new Set([
  "keys.identify.g5",
  "notation.transpose.interval",
  "harmony.triad-respelling",
]);

const NOTE_NAME = /^([A-G](?:♯|♭|𝄪|𝄫)?)(?: (major|minor))?$/u;

// The pitch class (and mode) a note or key name choice sounds as, or null.
export function soundOf(choice) {
  const m = NOTE_NAME.exec(choice);
  return m && (music.spelledToMidi(music.parseSpelled(m[1])) % 12) + (m[2] || "");
}

export const pcOf = (n) => ((music.spelledToMidi(n) % 12) + 12) % 12;

// What is wrong with the 6ths and 7ths of a minor line of MIDI notes: a 7th that
// climbs to the key note is raised, as is a 6th that climbs to that 7th, and no
// other note is.
export function leadingFaults(notes, tonicPc) {
  const degree = (n) => (((n - tonicPc) % 12) + 12) % 12;
  return notes.flatMap((n, i) => {
    const climb = notes[i + 1] - n;
    if (degree(n) === 10 && climb === 2) return [`note ${i}: the 7th climbs to the key note unraised`];
    if (degree(n) === 8 && climb === 3) return [`note ${i}: an augmented 2nd`];
    if (degree(n) === 11 && climb !== 1) return [`note ${i}: a raised 7th that does not lead home`];
    if (degree(n) === 9 && (climb !== 2 || degree(notes[i + 1]) !== 11)) return [`note ${i}: a raised 6th that does not lead to the 7th`];
    return [];
  });
}

// What is wrong between a line of MIDI notes and one meant to go below it.
export function counterpointFaults(upper, lower) {
  const apart = upper.map((n, i) => n - lower[i]);
  const parallel = (i) => [0, 7].includes(apart[i] % 12) && apart[i] % 12 === apart[i - 1] % 12
    && (upper[i] - upper[i - 1]) * (lower[i] - lower[i - 1]) > 0;
  return [
    apart.some((semis) => semis < 0) && "the lines cross",
    apart.some((semis) => ![0, 3, 4, 7, 8, 9].includes(semis % 12)) && "the lines clash",
    apart.some((_, i) => i > 0 && parallel(i)) && "parallel 5ths or octaves",
  ].filter(Boolean);
}

// What the learner picks from: each part of an extract set, each category of
// a described question, else the question.
export function answerable(q) {
  if (q.extract) return q.extract.parts;
  if (q.describe) return q.describe.categories.map((c) => ({ prompt: c.label, choices: c.values, answer: c.answer, explanation: c.explanation }));
  return [q];
}

// One entry per objective of every generated topic in `grades`.
export function families(grades) {
  return (grades || []).flatMap((g) => g.topics
    .filter((t) => typeof t.questions === "function")
    .flatMap((t) => (t.objectives || []).map((o) => ({ id: o.id, taskKind: o.taskKind, topic: t }))));
}

// A question a skill asks in its own way rather than in an exam form.
export const isOwnForm = (q) => !(q.meta && q.meta.examForm);
export function ownForm(next) {
  let q = next();
  while (!isOwnForm(q)) q = next();
  return q;
}

// The row of a table of exceptions, each [start of the objective id, start of the name, ...].
export const entryFor = (table, id, name) => table.find(([topic, start]) => id.startsWith(topic) && name.startsWith(start));
