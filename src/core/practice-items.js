// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* core/practice-items.js - what a practice question is on, within its skill.
 *
 * A skill to memorise has an item for each thing in its list, such as every term.
 * One to generalise has an item for each key, clef or metre it is set in, and
 * not for each combination. SKILLS says which kinds of item a skill has, and
 * practice-item-lists.js, written by scripts/list-practice-items.mjs, lists them all.
 *
 * An item is a label, "<kind>:<value>", as in "term:adagio". Labels are kept in
 * saved progress (see item-memory.js), so changing one forgets it was met.
 *
 * Default export: the module's API object.
 *   KINDS          -> each kind of item: its `noun`, and `of(q)`, a question's values
 *   kindOf(label), valueOf(label) -> the kind a label is of, and its value
 *   SKILLS         -> the kinds each skill has, by its id without the grade
 *   of(q)          -> the labels of a question
 *   offered(q)     -> those, and the ones it would be on if another of its choices were right
 *   formOf(q)      -> which of its skill's forms of question it is, whatever it is on
 *   isTrueOrFalse(q) -> whether it is a statement to judge
 *   factOf(q)      -> what has to be known to answer it, the same for each form of question on it
 *   missedIn(q, given) -> those got wrong in a set, from the answer given to each part; else undefined
 *   listFor(id)    -> every label a skill can ask
 *   isMemorised(id) -> whether a skill is a list to learn, not a rule to apply
 *   isSlow(id)     -> whether its questions are music that takes a while to compose
 */
import M from "../music.js";
import notation from "../notation.js";
import questionScope from "./question-scope.js";
import objectives from "./objectives.js";
import lists from "./practice-item-lists.js";

const about = (q) => q.meta.about || [];
// An answer without its glosses, and only the first of several points.
const LONGEST = 60;
const plain = (choice) => notation.plainText(String(choice), true).split(";")[0].replace(/ \([^)]*\)/g, "").trim().slice(0, LONGEST);
const plainAnswer = (q) => plain(q.answer);
const used = (q, fact) => questionScope.valuesUsed(q)[fact];
const sharpOrFlat = (name) => (/♯|𝄪/.test(name) ? "sharp" : /♭|𝄫/.test(name) ? "flat" : "natural");
// The note to write, which is the last of the ones that can be changed.
function noteWritten({ target, editableCols }) {
  return [target[editableCols[editableCols.length - 1]] || target[target.length - 1]].flat()[0];
}
const notesOn = (staves) => staves.flatMap(({ clef, notes }) => notes.flat().filter((n) => n.letter).map(({ letter }) => notation.placeName({ letter, accidental: 0 }, clef)));
const firstSung = ({ targets, phrases }) => (targets || phrases[0].targets)[0];

// `memorise` marks a kind whose items each have to be learnt.
/** @type {Record<string, { noun: string, memorise?: boolean, of: (q: any) => string[] }>} */
const KINDS = {
  term: { noun: "term", memorise: true, of: (q) => about(q).slice(0, 1) },
  // The one question on telling a slur from a tie is on both.
  sign: { noun: "sign", memorise: true, of: (q) => (about(q)[1] === "tie" ? ["slur", "tie"] : about(q).slice(0, 1)) },
  name: { noun: "name", memorise: true, of: (q) => about(q).slice(0, 1) },
  language: { noun: "language", of: (q) => /Italian|French|German/.exec(q.prompt) || [] },
  // Questions that compare notes, or ask for the clef, are on every note they print.
  note: { noun: "note", of: (q) => (about(q).length ? about(q) : notesOn(questionScope.stavesOf(q))) },
  scale: { noun: "scale", of: (q) => about(q).slice(0, 1).map((name) => name.replace(/ scale$/, "")) },
  triad: { noun: "kind of triad", of: (q) => /\b(tonic|subdominant|dominant)\b/.exec(about(q)[0] || "tonic").slice(0, 1) },
  degree: { noun: "degree", of: (q) => about(q).map((name) => name.split(" ")[1]) },
  key: { noun: "key", of: (q) => [questionScope.keyOf(q)].filter(Boolean).map(({ key, mode }) => `${M.prettyAccidentals(key)} ${mode}`) },
  clef: { noun: "clef", of: (q) => (questionScope.clefsOf(q).length ? questionScope.clefsOf(q) : questionScope.clefsPrinted(q)) },
  metre: { noun: "time signature", of: (q) => (q.meta.practised ? [q.meta.practised.metre] : used(q, "timeSignatures")) },
  value: { noun: "note value", of: (q) => [...used(q, "noteValues"), ...used(q, "rests")] },
  gap: { noun: "note value", of: (q) => [q.meta.gapValue] },
  tuplet: { noun: "tuplet", of: (q) => used(q, "tuplets") },
  accidental: { noun: "sign", of: (q) => [sharpOrFlat(q.buildTask ? M.spelledName(noteWritten(q.buildTask)) : plainAnswer(q))] },
  interval: { noun: "interval", of: (q) => (q.meta.number ? [`${q.meta.quality ? `${q.meta.quality} ` : ""}${M.ordinal(q.meta.number)}`] : used(q, "intervals")) },
  chord: { noun: "chord", of: (q) => (q.meta.chord ? [q.meta.chord]
    : q.meta.numeral ? [q.meta.numeral.toUpperCase().replace(/[°+]/, "") + (M.CHORD_POSITIONS[q.meta.inversion] || { letter: q.meta.inversion }).letter] : []) },
  transposition: { noun: "transposition", of: (q) => used(q, "transposingKeys") },
  part: { noun: "kind of question", of: (q) => q.extract.parts.map((part) => part.kind) },
  start: { noun: "starting note", of: (q) => [firstSung(q.micTask).pitchName] },
  answer: { noun: "answer", of: (q) => [plainAnswer(q)] },
  // For a question on a definition, with none of the skill's other kinds of item.
  fact: { noun: "fact", of: (q) => [plainAnswer(q)] },
};

const SKILLS = {
  "notation.note.construct": ["note"],
  "notation.note.construct.alto": ["note"],
  "notation.note.read": ["note"],
  "notation.clef.alto": ["note"],
  "notation.clefs.four": ["note"],
  "notation.ledger-lines.read": ["note"],
  "notation.ledger-lines.construct": ["note"],
  "notation.accidentals.read": ["accidental"],
  "notation.accidentals.construct": ["accidental", "clef"],
  "notation.accidentals.cancel-double": ["note"],
  "notation.enharmonic.double-accidentals": ["note"],
  "notation.enharmonic.construct": ["note"],
  "notation.stem-direction": ["clef"],
  "notation.transpose.octave": ["clef", "fact"],
  "notation.clefs.octave-rewrite": ["clef"],
  "notation.rewrite.same-pitch": ["key", "clef"],
  "notation.rewrite.octave": ["key", "clef"],
  "notation.rewrite.clef": ["key", "clef"],
  "notation.transpose.instrument": ["transposition"],
  "notation.transpose.interval": ["interval"],
  "notation.transpose.melody": ["transposition"],

  "rhythm.note-values": ["value"],
  "rhythm.note-values.demisemiquaver": ["value"],
  "rhythm.note-values.breve": ["value"],
  "rhythm.note-values.double-dotted": ["value"],
  "rhythm.note-values.construct": ["gap"],
  "rhythm.time-signature.simple": ["metre"],
  "rhythm.metre.simple-compound": ["metre"],
  "rhythm.metre.irregular": ["metre"],
  "rhythm.bar-completion": ["metre"],
  "rhythm.bar-completion.construct": ["metre"],
  "rhythm.barlines": ["metre"],
  "rhythm.beaming": ["metre"],
  "rhythm.upbeat.barlines": ["metre"],
  "rhythm.upbeat.complete": ["metre"],
  "rhythm.whole-bar-rest": ["metre"],
  "rhythm.whole-bar-rest.construct": ["metre"],
  "rhythm.tuplet.triplet": ["value", "fact"],
  "rhythm.tuplet.duplet": ["value", "fact"],
  "rhythm.tuplet.irregular": ["value", "tuplet"],
  "rhythm.tuplet.construct.triplet": ["metre"],
  "rhythm.tuplet.construct.duplet": ["metre"],
  "rhythm.tuplet.construct.irregular": ["metre", "tuplet"],

  "keys.signature": ["key"],
  "keys.signature.major": ["key"],
  "keys.signature.minor": ["key"],
  "keys.identify": ["key"],
  "keys.signature.construct": ["key", "clef"],
  "keys.relative": ["key"],
  "keys.degree-number": ["key", "degree"],
  "keys.scale-degree.names": ["key", "degree"],
  "keys.scale.construct.major": ["scale", "clef"],
  "keys.scale.construct.harmonic-minor": ["scale", "clef"],
  "keys.scale.construct.minor": ["scale", "clef"],
  "keys.scale.check": ["scale"],
  "keys.minor-scale.melodic-descending": ["scale"],
  "keys.minor-scale.forms": ["scale"],
  "keys.scale.chromatic": ["scale", "clef", "fact"],
  "keys.scale.chromatic.construct": ["scale", "clef"],

  "intervals.tone-semitone": ["answer"],
  "intervals.number": ["key", "interval"],
  "intervals.number.construct": ["key", "interval"],
  "intervals.quality": ["interval"],
  "intervals.quality.construct": ["interval"],
  "intervals.quality.identify": ["interval"],
  "intervals.compound": ["interval"],
  "intervals.construct": ["interval"],
  "intervals.inversion": ["interval"],

  "harmony.tonic-triad.construct": ["key", "clef"],
  "harmony.tonic-triad.identify": ["key"],
  "harmony.primary-triads.function": ["key", "triad"],
  "harmony.primary-triads.construct": ["key", "triad"],
  "harmony.chord.function-inversion": ["key", "chord"],
  "harmony.chord.construct-inversion": ["key", "chord"],
  "harmony.cadence.identify": ["key", "answer"],
  "harmony.cadence.interrupted": ["key", "answer"],
  "harmony.cadence.choose-chords": ["key", "answer"],
  "harmony.cadence.chords-for-melody": ["key"],
  "harmony.cadence.six-four": ["key"],
  "harmony.dominant-seventh.construct": ["key"],
  "harmony.dominant-seventh.positions": ["key", "answer"],
  "harmony.dominant-seventh.identify": ["key", "answer"],
  "harmony.supertonic-seventh.identify": ["key", "answer"],
  "harmony.figured-bass.positions": ["key", "answer"],
  "harmony.figured-bass.in-key": ["key"],
  "harmony.figured-bass": ["key"],
  "harmony.figured-bass.suspensions": ["key"],
  "harmony.four-part.faults": ["key", "answer"],
  "harmony.four-part.chord": ["key"],
  "harmony.four-part.join": ["key"],
  "harmony.four-part.passage": ["key"],
  "harmony.four-part.keyboard": ["key"],
  "harmony.four-part.whole": ["key"],
  "harmony.non-chord-notes": ["key", "answer"],
  "harmony.tune-devices": ["answer"],
  "harmony.passage-features": ["answer"],
  "harmony.modulation.principles": ["key"],
  "harmony.modulation.unrelated": ["key"],
  "harmony.melody.missing-chord": ["key"],
  "harmony.melody.cadence": ["key"],
  "harmony.melody.phrase": ["key"],
  "harmony.melody.whole": ["key"],
  "harmony.compose.continuation": ["key"],
  "harmony.compose.answer": ["key"],
  "harmony.compose.modulation": ["key"],
  "harmony.compose.whole": ["key"],
  "harmony.compose.twelve": ["key"],
  "harmony.chromatic-chords": ["key", "chord"],
  "harmony.secondary-sevenths": ["chord"],
  "harmony.triad-respelling": ["chord"],
  "harmony.augmented-sixths": ["key", "chord"],
  "harmony.secondary-dominants": ["key", "chord"],
  "harmony.extended-dominants": ["key", "chord"],
  "harmony.writing.figures": ["key"],
  "harmony.writing.decoration": ["key"],
  "harmony.writing.solo": ["key"],
  "harmony.writing.trio": ["key"],
  "harmony.writing.keyboard": ["key"],

  "terminology.terms": ["term"],
  "terminology.signs": ["sign"],
  "terminology.directions": ["term"],
  "terminology.ornaments.sound": ["name"],
  "terminology.ornaments.sign": ["name"],
  "terminology.ornaments.realise": ["name"],
  "terminology.instruments.passage": ["name"],
  "terminology.instruments.percussion": ["name"],
  "terminology.instruments-voices": ["name"],
  "terminology.instrument-names": ["name", "language"],
  "terminology.note-names": ["name"],
  "analysis.extract": ["part"],
  "analysis.score": ["part"],

  "aural-rhythm.pulse.perform": ["metre"],
  "aural-rhythm.echo.perform": ["metre"],
  "aural-rhythm.clap-metre.perform": ["metre"],
  "aural-rhythm.metre.identify": ["answer"],
  "aural-rhythm.metre-six-eight": ["answer"],
  "aural-pitch.echo.perform": ["start"],
  "aural-pitch.memory.perform": ["start"],
  "aural-pitch.echo-upper.perform": ["start"],
  "aural-pitch.echo-lower.perform": ["start"],
  "aural-pitch.echo-lowest.perform": ["start"],
  "aural-pitch.sight-sing.perform": ["key"],
  "aural-pitch.sight-sing-upper.perform": ["key"],
  "aural-pitch.sight-sing-lower.perform": ["key"],
  "aural-pitch.change-location": ["answer"],
  "aural-pitch.change-type": ["answer"],
  "aural-pitch.interval.identify": ["answer"],
  "aural-harmony.chord-quality.identify": ["answer"],
  "aural-harmony.progression.identify": ["answer"],
  "aural-harmony.cadence.identify": ["answer"],
  "aural-harmony.cadence-chords": ["answer"],
  "aural-harmony.cadential-progression": ["answer"],
  "aural-harmony.modulation": ["answer"],
  "aural-features.identify": ["answer"],
  "aural-features.dynamics": ["answer"],
  "aural-features.articulation": ["answer"],
  "aural-features.tempo": ["answer"],
  "aural-features.tonality": ["answer"],
  "aural-features.character": ["answer"],
  "aural-features.style-devices": ["answer"],
  "aural-features.texture": ["answer"],
  "aural-features.structure": ["answer"],
  "aural-features.describe-multiple": ["answer"],
};

const kindsOf = (id) => SKILLS[objectives.stem(id)] || [];

const labelled = (q, kinds) => kinds.flatMap((kind) => [...KINDS[kind].of(q)].map((value) => `${kind}:${value}`));

function of(q) {
  const kinds = kindsOf(q.meta.objectiveId);
  const labels = labelled(q, kinds.filter((kind) => kind !== "fact"));
  if (!labels.length && kinds.includes("fact")) labels.push(...labelled(q, ["fact"]));
  return [...new Set(labels)];
}

function offered(q) {
  const labels = of(q);
  if (!q.choices) return labels;
  const answer = plainAnswer(q).toLowerCase();
  return labels.concat(labels.flatMap((label) => {
    const start = label.toLowerCase().indexOf(answer, label.indexOf(":") + 1);
    return start < 0 ? [] : q.choices.map((choice) => label.slice(0, start) + plain(choice) + label.slice(start + answer.length));
  }));
}

const isTrueOrFalse = (q) => /^(True|False)$/.test(q.answer);

// An item with several things to know about it, such as an instrument's clef and family,
// has them told apart by meta.fact.
const factOf = (q) => q.meta.fact || about(q).join("; ");

// Its opening words, less any key or note, with how it is answered.
function formOf(q) {
  const words = notation.plainText(q.prompt, true).replace(/\b[A-G](♯|♭|𝄪|𝄫)?( (major|minor))?(?![\w'])/g, "").match(/[a-z]+/gi) || [];
  const answer = q.buildTask ? "build" : q.micTask ? "perform" : isTrueOrFalse(q) ? "true or false" : "choose";
  return [...words.slice(0, 2), answer].join(" ").toLowerCase();
}

function missedIn(q, given) {
  if (!given || !q.extract) return undefined;
  const wrong = q.extract.parts.filter((part, i) => given[i] !== part.answer);
  return of({ ...q, extract: { ...q.extract, parts: wrong } });
}

const listFor = (id) => lists[id] || [];
const kindOf = (label) => label.slice(0, label.indexOf(":"));
const valueOf = (label) => label.slice(label.indexOf(":") + 1);
// These work out something new about an item from a list each time.
const APPLY_A_RULE = new Set(["terminology.ornaments.realise"]);
const isMemorised = (id) => !APPLY_A_RULE.has(objectives.stem(id)) && kindsOf(id).some((kind) => KINDS[kind].memorise);
const isSlow = (id) => /^(analysis|harmony\.(compose|four-part|melody|writing))\./.test(id);

const api = { KINDS, SKILLS, kindOf, valueOf, of, offered, isTrueOrFalse, factOf, formOf, missedIn, listFor, isMemorised, isSlow };

export default api;
