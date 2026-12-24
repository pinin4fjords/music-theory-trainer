/* core/gives-away.js - whether teaching shown beside a question would answer it.
 *
 * Default export: the module's API object.
 *   givesAway(example, question) -> true if the example's music is the
 *        question's music, or the answer the learner has to write. Octaves and
 *        note order are ignored. Where notes are to be beamed or a bar finished, it
 *        is the rhythm of one bar that counts.
 *   showsAnswer(example, question) -> true if givesAway, or if one part of the
 *        example can be copied: the key signature asked for or about, or the
 *        asked note with its letter, on the same clef.
 *   namesAnswer(html, question, choice) -> true if the text names the
 *        question's answer. Mentions of `choice`, when given, don't count: a
 *        note on "dotted minim" does not name "minim".
 *   sharedWords(a, b) -> the words two texts have in common.
 */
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

// Each bar's values, with its time signature.
function rhythmsOf(stave) {
  if (!stave.timeSignature) return [];
  const heads = columnsOf(stave).map((column) => column[0]);
  const cuts = [...(stave.barlines || []), heads.length - 1];
  return cuts.map((last, k) => [stave.timeSignature, ...heads.slice(k ? cuts[k - 1] + 1 : 0, last + 1).map((n) => `${n.duration || "q"}${n.dots || 0}${n.rest ? "r" : ""}`)].join(" "));
}

const GROUPING_CHECKS = ["beams", "bar-total"];

function givesAway(example, question) {
  const task = question.buildTask;
  if (task && task.check && GROUPING_CHECKS.includes(task.check.check)) {
    const answer = new Set(notation.staffSpecs(question.explanation).flatMap(rhythmsOf));
    if (stavesOf(example.spec).flatMap(rhythmsOf).some((bar) => answer.has(bar))) return true;
  }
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
  const caseSensitive = notation.plainText(String(question.answer)).length === 1;
  const phrase = (s) => ` ${words(s, caseSensitive).join(" ")} `;
  const text = choice == null ? phrase(html) : phrase(html).split(phrase(choice)).join(" | ");
  return text.includes(phrase(question.answer));
}

/** The words of `a` that are also in `b`. */
function sharedWords(a, b) {
  const inB = new Set(words(b));
  return [...new Set(words(a))].filter((w) => inB.has(w));
}

const api = { givesAway, showsAnswer, namesAnswer, sharedWords };

export default api;
