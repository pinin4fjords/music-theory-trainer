// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* core/gives-away.js - whether teaching shown beside a question would answer it.
 *
 * Default export: the module's API object.
 *   givesAway(example, question) -> true if the example's music is the
 *        question's music, or the answer the learner has to write. Octaves and
 *        note order are ignored. Where notes are to be beamed or a bar finished, it
 *        is the rhythm of one bar that counts, and where four parts are to be written, the bass,
 *        all of it or a run of three notes or more that is the whole of the example's.
 *   showsAnswer(example, question) -> true if givesAway, or if one part of the
 *        example can be copied: the key signature asked for or about, or the
 *        asked note with its letter, on the same clef.
 *   namesAnswer(html, question, choice) -> true if the text names the
 *        question's answer, or its meta.answerName where the answer is a stave. Mentions of `choice`, when given, don't count: a
 *        note on "dotted minim" does not name "minim".
 *   sharedWords(a, b) -> the words two texts have in common.
 */
import M from "../music.js";
import notation from "../notation.js";

const spelling = (notes) => [...new Set(notes.filter((n) => n.letter).map((n) => n.letter + n.accidental))].sort().join(" ");

const columnsOf = (stave) => notation.voicesOf(stave).flat();

// The music of a stave: its key signature when it holds no notes, otherwise its
// notes together.
function musicOf(stave) {
  const columns = columnsOf(stave);
  if (columns.length) return [spelling(columns.flat())];
  return stave.keySignature ? [spelling(notation.keySignatureNotes(stave.keySignature, stave.clef))] : [];
}

const stavesOf = (spec) => spec.staves || [spec];
// Each chord shown could be the whole of what a question asks about, though a
// question on a progression is not answered by one chord of it.
const chordsOf = (stave) => columnsOf(stave).filter((c) => c.length > 1).map(spelling);

const valueKey = (n) => `${n.duration || "q"}${n.dots || 0}${n.rest ? "r" : ""}`;

// Each bar's values, as lists of keys.
function barsOf(values, barlines) {
  const cuts = [...(barlines || []), values.length - 1];
  return cuts.map((last, k) => values.slice(k ? cuts[k - 1] + 1 : 0, last + 1).map(valueKey));
}
const rhythmsOf = (stave) => (stave.timeSignature ? barsOf(columnsOf(stave).map((column) => column[0]), stave.barlines) : []);
const closingRests = (bar) => bar.slice(bar.length - [...bar].reverse().findIndex((v) => !v.endsWith("r")));
const sameList = (a, b) => a.join() === b.join();

// Whether a bar of `stave` is one that `question` wants beamed or finished: it has the
// answer's rhythm, or it goes on from the notes already written, or it closes with the
// rests that the question asks for.
function showsBar(stave, question) {
  const { timeSignature, rhythm = [], barlines, check } = question.buildTask;
  if (stave.timeSignature !== timeSignature) return false;
  const answers = notation.staffSpecs(question.explanation).flatMap(rhythmsOf);
  const written = check.check === "bar-total" ? barsOf(rhythm, barlines).pop().slice(0, -1) : [];
  return rhythmsOf(stave).some((bar) => answers.some((answer) => sameList(answer, bar))
    || (written.length > 0 && sameList(written, bar.slice(0, written.length)))
    || (check.whole && sameList(closingRests(bar), closingRests(answers[0]))));
}

const GROUPING_CHECKS = ["beams", "bar-total"];

// Whether a stave has, in a voice of its own, the bass that a four-part task gives, in its key.
const FEWEST_SHARED = 3;
function setsBass(stave, { parts: { home, chords } }) {
  if (stave.clef !== "bass" || !stave.voices) return false;
  const names = (notes) => ` ${notes.map((n) => M.spelledName(n)).join(" ")} `;
  const [shown, asked] = [stave.voices.at(-1), chords.map(([bass]) => bass)];
  return stave.keySignature.count === M.keySignature(home.key, home.mode).count
    && (names(shown).includes(names(asked)) || (shown.length >= FEWEST_SHARED && names(asked).includes(names(shown))));
}

function givesAway(example, question) {
  const task = question.buildTask;
  if (task && task.parts) return stavesOf(example.spec).some((stave) => setsBass(stave, task));
  if (task && task.check && GROUPING_CHECKS.includes(task.check.check) && stavesOf(example.spec).some((stave) => showsBar(stave, question))) return true;
  const target = task && (task.target || (task.check && task.check.target));
  const asked = notation.staffSpecs(question.prompt).flatMap(stavesOf).flatMap(musicOf).concat(target ? spelling(target.flat()) : []);
  const shown = new Set(stavesOf(example.spec).flatMap((stave) => [...musicOf(stave), ...chordsOf(stave)]));
  return asked.some((music) => shown.has(music));
}

const notesOf = (stave) => columnsOf(stave).flat().filter((n) => n.letter && !n.rest);
const signatureOf = (stave) => (stave.keySignature ? spelling(notation.keySignatureNotes(stave.keySignature, stave.clef)) : "");

function showsAnswer(example, question) {
  if (givesAway(example, question)) return true;
  const task = question.buildTask || {};
  const target = (task.target || (task.check && task.check.target) || []).flat();
  const asked = notation.staffSpecs(question.prompt).flatMap(stavesOf);
  const writesSignature = (task.tools || []).includes("keysig");
  const signatures = asked.filter((stave) => !columnsOf(stave).length).map(signatureOf).concat(writesSignature ? spelling(target) : []);
  const notes = asked.flatMap((stave) => notesOf(stave).map((n) => ({ ...n, clef: stave.clef })))
    .concat(writesSignature ? [] : target.map((n) => ({ ...n, clef: task.clef })));
  const [only] = notes.length === 1 ? notes : [];
  return stavesOf(example.spec).some((stave) => (signatureOf(stave) && signatures.includes(signatureOf(stave)))
    || (only && stave.clef === only.clef && notesOf(stave).some((n) => n.text && n.octave === only.octave && spelling([n]) === spelling([only]))));
}

// Case tells a one-letter answer from a word: the note A, not the article.
function words(html, caseSensitive) {
  const text = notation.plainText(String(html));
  return (caseSensitive ? text : text.toLowerCase()).split(/[^\p{L}\p{N}♯♭♮𝄪𝄫#°ø/]+/u).filter(Boolean)
    .map((w) => (w.length > 3 ? w.replace(/s$/, "") : w));
}

function namesAnswer(html, question, choice) {
  const answer = (question.meta && question.meta.answerName) || question.answer;
  const caseSensitive = notation.plainText(String(answer)).length === 1;
  const phrase = (s) => ` ${words(s, caseSensitive).join(" ")} `;
  const text = choice == null ? phrase(html) : phrase(html).split(phrase(choice)).join(" | ");
  return text.includes(phrase(answer));
}

/** The words of `a` that are also in `b`. */
function sharedWords(a, b) {
  const inB = new Set(words(b));
  return [...new Set(words(a))].filter((w) => inB.has(w));
}

const api = { givesAway, showsAnswer, namesAnswer, sharedWords };

export default api;
