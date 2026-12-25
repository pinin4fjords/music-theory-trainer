/* core/question-scope.js - what a generated question draws from the written
 * scope table (curriculum-manifest.js): the key, metre and clefs it is set in,
 * and every scope value its prompt, read-aloud text, choices, answer or meta
 * name.
 *
 * Default export: the module's API object.
 *   FACTS             -> the table's facts, each with allowed(scope): the values a scope permits
 *   namedValues(q)    -> every scope value a question names, by fact
 *   valuesUsed(q)     -> those it can't be answered without: not the ones only its
 *                        wrong choices name
 *   keyOf(q), metreOf(q), clefsOf(q) -> what it is set in
 *   stavesOf(q)       -> the staves in its prompt
 *   hiddenNotes(q)    -> HTML of the notes a sung question hides until it is answered
 *   answered(q)       -> its prompt's HTML with every note it set to sing, for
 *                        showing once it is answered
 *   clefChosen(q), chooseClef(q, clef) -> the clef a sight-singing line is read in
 *   stavesShown(q)    -> those and the ones in its choices
 *   clefsPrinted(q)   -> each clef drawn on them or on the staff to write on
 *   valuesDrawn(q, rests) -> the note values drawn on them, or the rests
 *   pitchesUsed(q)    -> each line or space, as "treble C4", with a note drawn on
 *                        those or on the staff to write on, to start with or in the answer
 *   METRE_OF_SIGN     -> the signs written in place of a metre
 */
import music from "../music.js";
import notation from "../notation.js";
import RM from "../rhythm-model.js";

// The key a question is set in: from its meta where it records one, else the
// first "<key> <mode>" the prompt sets in bold or opens with ("In C major, ..."),
// which is how keyed generators name their key. Questions that never show their
// key (interval drills) record it in meta.
const KEY_IN_PROMPT = /(?:<b>|^In )([A-G][♭♯b#]?) (?:(?:natural|harmonic|melodic) )?(major|minor)\b/;
const asciiKey = (key) => key.replace("♭", "b").replace("♯", "#");
function keyOf(q) {
  if (q.meta && q.meta.key && q.meta.mode) return { key: q.meta.key, mode: q.meta.mode };
  const m = KEY_IN_PROMPT.exec(q.prompt);
  return m && { key: asciiKey(m[1]), mode: m[2] };
}

const stavesIn = (html) => notation.staffSpecs(html).flatMap((spec) => spec.staves || [spec]);
const stavesOf = (q) => stavesIn(q.prompt);
const hiddenNotes = (q) => (q.micTask ? q.micTask.phrases || [q.micTask] : []).map((task) => task.revealStaffHtml || "").join("");
// A sight-singing line is drawn beside the prompt, in the clef the learner chose.
const readingOf = (q) => q.micTask && q.micTask.reading;
const answered = (q) => q.prompt + hiddenNotes(q) + (readingOf(q) ? notation.staffHTML(readingOf(q).staff()) : "");
const clefChosen = (q) => (readingOf(q) ? readingOf(q).clef : undefined);
function chooseClef(q, clef) {
  if (readingOf(q) && readingOf(q).written.clefs.includes(clef)) readingOf(q).clef = clef;
}
// Every staff the learner reads: in the prompt and in the choices.
const stavesShown = (q) => [q.prompt, ...(q.choices || [])].flatMap(stavesIn);
// The staves of a task: those of a score, or the one it is written on.
function stavesOfTask(task) {
  if (!task) return [];
  if (!task.score) return [{ clef: task.clef, notes: [...(task.columns || []), ...(task.target || [])] }];
  const { given, lines } = task.score;
  return [...(given.above || []), ...lines.map(({ clef, columns }) => ({ clef, notes: columns })), ...(given.below || [])];
}
const clefsPrinted = (q) => {
  const staves = stavesShown(q).concat(q.buildTask && q.buildTask.score ? stavesOfTask(q.buildTask) : q.buildTask || []);
  return [...new Set(staves.filter((staff) => staff.clef && !staff.hideClef).map((staff) => staff.clef))];
};
// The note values drawn on them, or the rests.
const notesShown = (q) => stavesShown(q).flatMap((staff) => staff.notes || []).flat();
const valuesDrawn = (q, rests) => notesShown(q)
  .filter((n) => n.duration && !n.gap && !n.wholeBar && !!n.rest === rests)
  .map((n) => RM.valueName({ duration: n.duration, dots: n.dots || 0, rest: rests }));

const pitchesUsed = (q) => {
  return stavesShown(q).concat(stavesOfTask(q.buildTask)).flatMap(({ clef = "treble", notes = [] }) => notes.flat()
    .filter((n) => n && n.letter && !n.rest).map((n) => `${clef} ${n.letter}${n.octave}`));
};

// The common-time and alla breve signs written in place of their metres.
const METRE_OF_SIGN = { C: "4/4", "C|": "2/2" };
const staffMetre = (ts) => METRE_OF_SIGN[ts] || ts;

function metreOf(q) {
  if (q.buildTask && q.buildTask.timeSignature) return q.buildTask.timeSignature;
  return q.meta && (q.meta.type === "timesig" || q.meta.type === "metre") ? q.meta.sig : null;
}

function clefsOf(q) {
  const clefs = stavesOf(q).map((staff) => staff.clef).filter(Boolean);
  clefs.push(...stavesOfTask(q.buildTask).map(({ clef }) => clef));
  if (q.meta && q.meta.type === "clefRead") clefs.push(q.meta.clef);
  return clefs;
}

const VALUE = "(?:(?:double-)?dotted )?(?:breve|semibreve|minim|crotchet|quaver|semiquaver|demisemiquaver)";
const NUMBER = "(?:\\d+(?:st|nd|rd|th)|octave|unison)";
const singular = (word) => word.replace(/s$/, "");
const all = (text, re) => [...text.matchAll(re)].map((m) => m[0]);

// Each fact the table records, with the values a question names for it. `text`
// reads one piece of question text (the prompt, a choice or the answer); `meta`
// reads the question's meta; `choice` reads one whole choice.
const VALUE_RE = new RegExp(`\\b${VALUE}(?!s? rest)(?=s?\\b)`, "g");
const REST_RE = new RegExp(`\\b${VALUE}s? rests?\\b`, "g");
const NUMBER_RE = new RegExp(`^${NUMBER}$`);
const INTERVAL_RE = new RegExp(`\\b(?:perfect|major|minor|augmented|diminished) ${NUMBER}(?=s?\\b)`, "g");
const FACTS = {
  keys: {
    allowed: (scope) => [...scope.majorKeys.map((k) => `${k} major`), ...scope.minorKeys.map((k) => `${k} minor`)],
    text: (t) => [...t.matchAll(/\b([A-G][♭♯b#]?) (major|minor)\b/g)].map((m) => `${asciiKey(m[1])} ${m[2]}`),
    question: (q) => [keyOf(q)].filter(Boolean).map(({ key, mode }) => `${key} ${mode}`),
  },
  keySignatures: {
    allowed: (scope) => [...scope.majorKeys.map((k) => music.keySignature(k, "major")),
      ...scope.minorKeys.map((k) => music.keySignature(k, "minor"))].map(music.sigCount),
    text: (t) => all(t, /\b[1-7] (?:sharp|flat)s?\b/g).map((s) => (s.startsWith("1 ") ? s : s.replace(/s?$/, "s"))),
  },
  timeSignatures: {
    allowed: (scope) => scope.timeSignatures,
    text: (t) => all(t, /\b\d{1,2}\/\d{1,2}\b/g),
    question: (q) => [metreOf(q), ...stavesShown(q).map((staff) => staff.timeSignature && staffMetre(staff.timeSignature))].filter(Boolean),
  },
  metreTypes: {
    allowed: (scope) => scope.metreTypes,
    text: (t) => all(t, /\b(?:simple|compound) (?:duple|triple|quadruple)\b/g),
  },
  clefs: {
    allowed: (scope) => scope.clefs,
    text: (t) => [...t.matchAll(/\b(treble|bass|alto|tenor) (?:clef|staff|stave)\b/g)].map((m) => m[1]),
    question: (q) => [...clefsOf(q), ...stavesShown(q).map((staff) => staff.clef).filter(Boolean)],
  },
  pitches: {
    allowed: (scope) => scope.pitches,
    question: pitchesUsed,
  },
  noteValues: {
    allowed: (scope) => scope.noteValues,
    text: (t) => all(t, VALUE_RE),
    question: (q) => valuesDrawn(q, false),
    meta: (m) => [m.gapValue].filter((v) => v && !v.endsWith(" rest")),
  },
  rests: {
    allowed: (scope) => scope.rests,
    text: (t) => all(t, REST_RE).map((r) => `${singular(r.replace(/ rests?$/, ""))} rest`),
    question: (q) => valuesDrawn(q, true),
    meta: (m) => [m.gapValue].filter((v) => v && v.endsWith(" rest")),
  },
  tuplets: {
    allowed: (scope) => scope.tuplets,
    text: (t) => all(t, /\b(?:duplet|triplet|quadruplet|quintuplet|sextuplet|septuplet)(?=s?\b)/g),
  },
  doubleAccidentals: {
    allowed: (scope) => scope.doubleAccidentals,
    text: (t) => [...(/𝄪|double sharp/i.test(t) ? ["double sharp"] : []), ...(/𝄫|double flat/i.test(t) ? ["double flat"] : [])],
    question: (q) => notesShown(q).filter((n) => n.letter && Math.abs(n.accidental) === 2).map((n) => (n.accidental > 0 ? "double sharp" : "double flat")),
  },
  minorScaleForms: {
    allowed: (scope) => scope.minorScaleForms,
    text: (t) => [...t.matchAll(/\b(harmonic|melodic) (?:\((?:ascending|descending)\) )?minor\b/gi)].map((m) => `${m[1].toLowerCase()}Minor`),
  },
  intervalNumbers: {
    allowed: (scope) => scope.intervalNumbers,
    choice: (c) => (NUMBER_RE.test(c) ? [c] : []),
    meta: (m) => (m.type === "intervalNumber" ? [music.ordinal(m.number)] : []),
  },
  intervals: {
    allowed: (scope) => scope.intervals,
    text: (t) => all(t, INTERVAL_RE),
    meta: (m) => (m.type === "interval" ? [`${m.quality} ${music.ordinal(m.number)}`] : []),
  },
  chords: {
    allowed: (scope) => scope.chords,
    choice: (c) => c.split(" - ").map((part) => /^([iv]+)[°+]?[abc]?$/i.exec(part))
      .filter(Boolean).map((m) => m[1].toUpperCase()),
    meta: (m) => (m.type === "chordId" || m.type === "chordBuild" ? [m.numeral.replace(/[°+]/, "").toUpperCase()] : []),
  },
  inversions: {
    allowed: (scope) => scope.inversions,
    choice: (c) => c.split(" - ").map((part) => /^[iv]+[°+]?([abc])?$/i.exec(part))
      .filter(Boolean).map((m) => m[1] || "a"),
    meta: (m) => (m.type === "chordBuild" ? [m.inversion] : []),
  },
  cadences: {
    allowed: (scope) => scope.cadences,
    text: (t) => [...t.matchAll(/\b(perfect|plagal|imperfect|interrupted) cadence\b/g)].map((m) => m[1]),
    question: (q) => (q.meta && q.meta.type === "cadence" ? q.choices : []),
  },
  cadenceKeys: {
    allowed: (scope) => scope.cadenceKeys,
    meta: (m) => ((m.type === "cadence" || m.type === "cadenceChords") && m.mode !== "minor" ? [m.key] : []),
  },
  transposingKeys: {
    allowed: (scope) => scope.transposingKeys,
    meta: (m) => [m.transposingKey].filter(Boolean),
  },
};

// Question text without markup; "alla breve" is a term, not the breve.
const readable = (html) => notation.plainText(html, true).replace(/\balla breve\b/gi, "");

// Every scope value a question names, by fact.
function namedValues(q) {
  const parts = q.extract ? [q, ...q.extract.parts] : [q];
  const found = Object.fromEntries(Object.keys(FACTS).map((fact) => [fact, []]));
  parts.forEach((part) => {
    const words = [part.prompt, part.a11yText, ...(part.choices || []), part.answer].filter((t) => t != null).map(readable);
    const choiceWords = (part.choices || []).map((c) => readable(c).trim());
    Object.entries(FACTS).forEach(([fact, f]) => {
      if (f.text) words.forEach((t) => found[fact].push(...f.text(t)));
      if (f.choice) choiceWords.forEach((c) => found[fact].push(...f.choice(c)));
      if (f.meta && part.meta) found[fact].push(...f.meta(part.meta));
      if (f.question) found[fact].push(...f.question(part));
    });
  });
  return found;
}

// With no clef drawn, each clef offered has to be tried.
const isClefHidden = (q) => stavesOf(q).some((staff) => staff.hideClef);

function valuesUsed(q) {
  const without = (part) => (part.choices && !isClefHidden(part) ? { ...part, choices: [part.answer] } : part);
  return namedValues(q.extract ? { ...q, extract: { ...q.extract, parts: q.extract.parts.map(without) } } : without(q));
}

const api = { FACTS, namedValues, valuesUsed, keyOf, metreOf, clefsOf, stavesOf, hiddenNotes, answered, clefChosen, chooseClef, stavesShown, clefsPrinted, valuesDrawn, pitchesUsed, METRE_OF_SIGN };

export default api;
