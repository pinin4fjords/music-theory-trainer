// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* content/generators/extract.js - question sets on one extract.
 *
 * A set prints eight bars of music in a key, with a tempo word, dynamics and
 * the usual signs, and asks questions about it in turn, as the music-in-context
 * section of a theory paper does. SECTION says, grade by grade, how many parts
 * a set asks, in which answer formats, and what kind of extract it prints: a
 * melody, a passage for a named orchestral instrument (in that instrument's
 * clef), or a piano piece on two staves.
 *
 * Every part starts as a fact read off the extract: a question form, a
 * sentence with a blank, the true answer and some verifiably false ones. The
 * format decides how it is asked: picked from a list, completed as a
 * sentence, judged true or false, or answered with a number.
 *
 * The music, composed or real, comes from content/generators/extract-score.js. The facts
 * read only its score, but for the cadence fact, which reads the phrase engine's `harmony`.
 *
 * What a set practises (briefFor: its key, metre, clef and instrument) is drawn from the
 * syllabus first. Where a real piece fits that and has a mark to read, the set usually
 * prints it instead of composed music. The prompt says the music is real; its credit,
 * `extract.credit`, is shown once every part is answered, since a work's title or a
 * transposition can name the key. The phrase, period and cadence facts are not asked of it.
 *
 * Some parts at Grades 4-5 offer bars on a stave as their choices: one bar of
 * the melody rewritten in another clef, an octave away, or at twice or half
 * its note values, beside versions that differ.
 *
 * The question carries `extract.parts`, each part a prompt with its own
 * choices, answer, explanation and `rings` for the music (content/rings.js); ui/quiz/extract.js asks them one by one.
 * Its sound is the whole score as written, at the speed of its tempo word.
 */
import M from "../../music.js";
import N from "../../notation.js";
import RM from "../../rhythm-model.js";
import curriculum from "../../core/curriculum-manifest.js";
import rngApi from "../../core/rng.js";
import gradeScope from "../grade-scope.js";
import helpers from "../helpers.js";
import terminology from "./terminology.js";
import signsData from "../data/signs.js";
import ornamentsData from "../data/ornaments.js";
import instrumentsData from "../data/instruments.js";
import excerpts from "../aural/excerpts.js";
import ringing from "../rings.js";
import real from "./extract-real.js";
import score from "./extract-score.js";

const { byOctaves, drawUntil, pick, pickByAnswer, crossed, staffBlock, keyName, cap, aOrAn, notePair, indicesWhere } = helpers;
const { canRead, capitalNumeral, gradeKeys, keyLabel, degreeOf, relativeKey, parallelKey } = gradeScope;
const { termMeaningQuestion, termSubjects, signSubjects, signsUpTo, writtenForm, passageKindQuestion } = terminology;
const { SIGNS } = signsData;
const { ORNAMENTS } = ornamentsData;
const { SOUNDING_RANGES, HIGHEST_NAMED, HAS_PEDAL_NOTES } = instrumentsData;
const { ARTICULATIONS } = real;
const { BARS, HALF, REACH, EXTRACT_KINDS, range, barNumbers, headsOf, notesIn, soundingIn, placeOf, briefFor, buildExtract, realExtract,
  sliceBars, systems, lineOn, printedAt, soundOf } = score;
const { found, near, ringed, each, placed } = ringing;
const SCOPE = curriculum.WRITTEN_SCOPE;

// The music-in-context section, grade by grade, from the qualification
// specification and the sample papers. One part is one mark: 5 at Grades
// 1-3 and 10 at Grades 4-5. `formats` lists the parts in the order a set asks
// them: "trueFalse" judges a statement, "pick" ticks one answer, "complete"
// chooses the ending of a sentence and "number" answers with a count or a bar
// number. Every sample asks about the key and the metre only inside other
// questions, so no part is reserved for them.
const SECTION = {
  1: { kinds: ["melody"], formats: ["trueFalse", "pick", "complete", "complete", "complete"] },
  2: { kinds: ["melody"], formats: ["trueFalse", "number", "complete", "complete", "complete"] },
  3: { kinds: ["melody"], formats: ["pick", "trueFalse", "complete", "complete", "complete"] },
  4: {
    kinds: ["melody", "passage"],
    formats: ["number", "number", "number", "number", "number", "trueFalse", "trueFalse", "trueFalse", "pick", "pick"],
  },
  5: {
    kinds: ["piano", "passage"],
    formats: ["pick", "trueFalse", "trueFalse", "trueFalse", "trueFalse", "trueFalse", "pick", "number", "number", "number"],
  },
};

const NUMBER_WORD = { 2: "two", 3: "three", 4: "four", 5: "five", 6: "six", 7: "seven", 9: "nine", 12: "twelve" };
const MAX_ATTEMPTS = 400;
// At one brief and piece, as a few can never fill a set.
const TRIES_AT_A_BRIEF = 25;
// How often a brief that real music fits is given it. Nearly every Grade 1 brief is one, and
// real music has no phrase plan to ask about and few marks that the grade knows.
const REAL_SHARE = { 1: 0.6, 2: 0.75, 3: 0.75, 4: 0.85, 5: 0.85 };
// How often the brief is one that real music fits. Grades 4 and 5 have many metres that it seldom uses.
const FOR_REAL = { 1: 0, 2: 0, 3: 0, 4: 0.25, 5: 0.25 };
// Signs that ask for more or less of one thing, so that a claim of one is arguable
// of the other.
const DEGREES_OF_ONE = [["staccato", "staccatissimo"], ["accent", "marcato"]];
// The most a part asks the candidate to count.
const MAX_COUNT = 9;

// --- Facts --------------------------------------------------------------------

// Each builder reads one thing off the extract and returns a fact, or null
// when this extract does not have what it asks about:
//   topic     what it is about; a set never asks two parts on one topic
//   ask       the question form, when it reads as a question
//   sentence  the statement form, "{}" standing for the answer ("{a}" for
//             it with "a" or "an")
//   answer    the true answer; `key` says which answers count as the same
//   wrong     the answers that may be offered, among which the true one may be;
//             `untrue` lists those a true-or-false statement may claim, if they
//             differ. drawnList draws from these
//   among     the key that the extracts it draws from must be in, if it matters
//   arrange   changes the list to pick from, the answer and `count` others, or
//             gives null if they don't suit; `wrong` does not limit it
//   sizeOf    gives an answer's size, if a learner judges it by eye; the answers
//             offered are then no more than WIDEST apart
//   most      the most choices, if fewer than MOST_CHOICES
//   choices   a ready list to pick from instead
//   number    the answer is a count or a bar number
//   marked    [line, index] pairs to star on the score
//   rings     what shows the answer on the score afterwards, and what could be taken for it
//             (content/rings.js), each place being a spot: [stave, index] in that stave's line,
//             with the index of one head of a chord
//   against   what to add when `claim`, a wrong answer, is judged: { rings, why, reveals }
//   reveals   the groups of spots whose "pitch", "value" or "interval" the rings give away
//   noteAt, valueAt   the melody's note whose pitch or value it asks for
//   asksKey / namesKey   it asks for the key / names the key in its prompt
// The explanation, `why`, is true whichever way the part is asked.

const spotsIn = (ext, bar, stave = 0) => notesIn(lineOn(ext, stave), bar).map((i) => [stave, i]);
// Each of `bars` as a group of spots.
const barGroups = (ext, bars, stave = 0) => bars.map((bar) => spotsIn(ext, bar, stave));
const notCounted = (names) => `${M.andList([...new Set(names)])}, not counted`;

// Keys with the same tonic sound and mode (F♯ and G♭ major) are one choice.
function keySound(label) {
  const [tonic, mode] = label.split(" ");
  return M.pitchClass(tonic) + mode;
}

// A note as it must be written against the key signature: B♮ in C minor.
function shownName(n, sig) {
  return n.accidental === 0 && M.keyAccidental(sig, n.letter) !== 0 ? `${n.letter}♮` : M.spelledName(n);
}

// Two keys of different modes, each beside its relative, or each beside the
// other key on its key note, so that neither the mode nor the pairing is a clue.
// Null when `known`, the grade's keys, does not have all four.
function keysInPairs(rng, known, [one, other]) {
  if (one.mode === other.mode) return null;
  const labels = known.map(keyLabel);
  const lists = [relativeKey, parallelKey].map((partner) => [one, partner(one), other, partner(other)].map(keyLabel))
    .filter((list) => list.every((k) => labels.includes(k)) && new Set(list.map(keySound)).size === 4);
  return lists.length ? pick(rng, lists) : null;
}

function keyFact(rng, ext) {
  const { key, mode, label, sig, grade, noun } = ext;
  const relative = keyLabel(relativeKey(ext));
  const known = gradeKeys(grade);
  const tonic = keyName(key);
  const sigText = helpers.signsText(sig);
  let why;
  const last = soundingIn(ext).pop();
  let telling = { says: "", spots: [] };
  const allOf = (name) => allNotes(ext).filter((n) => shownName(n, sig) === name).map(({ spot }) => spot);
  if (grade === 1) {
    why = `A key signature of ${sigText} belongs to ${label}, and the ${noun} ends on its key note, ${tonic}.`;
  } else if (mode === "major") {
    const relTonic = M.parseSpelled(M.relativeMinorOf(key), 4);
    const raised = shownName(M.transpose(relTonic, 7, "major"), sig);
    why = `A key signature of ${sigText} could mean ${label} or ${relative}. The ${noun} ends on ${tonic}, and there is no ${raised}, the raised 7th ${relative} would need, so it is ${label}.`;
    const unraised = shownName(M.keyScale(key, mode)[4], sig);
    telling = { says: `${unraised}, which ${relative} would raise`, spots: allOf(unraised) };
  } else {
    const raised = shownName(M.transpose(M.parseSpelled(key, 4), 7, "major"), sig);
    if (!allNotes(ext).some((n) => shownName(n, sig) === raised)) return null;
    why = `A key signature of ${sigText} could mean ${relative} or ${label}. The ${raised} is the raised 7th of ${label}, and the ${noun} ends on ${tonic}, so it is ${label}.`;
    telling = { says: `the raised 7th, ${raised}`, spots: allOf(raised) };
  }
  return {
    topic: "key",
    asksKey: true,
    about: [label],
    ...ringed(found(telling.says, each(telling.spots)), found(`the key note, ${tonic}, at the end`, [[[0, last]]])),
    reveals: { pitch: each([...telling.spots, [0, last]]) },
    ask: `Which key is this ${noun} in?`,
    sentence: `This ${noun} is in {}.`,
    answer: label,
    wrong: known.map(keyLabel),
    // Not every major key has its relative or parallel in the grade, so half the lists
    // are of any four keys.
    ...(SCOPE[grade].minorKeys.length && rng.bool() && { count: 1, arrange: (list) => keysInPairs(rng, known, list.map((k) => known.find((x) => keyLabel(x) === k))) }),
    key: keySound,
    why,
  };
}

// The scales of the grade that hold every note of the extract, and those
// that miss at least one.
function scaleFact(rng, ext) {
  const scaleName = ({ key, mode }) => `${keyName(key)} ${mode === "minor" ? "harmonic minor" : "major"}`;
  const written = new Set(allNotes(ext).map((n) => M.spelledName(n)));
  const misses = (k) => {
    const names = new Set(M.keyScale(k.key, k.mode).map((n) => M.spelledName(n)));
    return [...written].filter((n) => !names.has(n));
  };
  const own = { key: ext.key, mode: ext.mode };
  const keys = gradeKeys(ext.grade);
  const wrong = keys.filter((k) => misses(k).length);
  if (!wrong.length || misses(own).length) return null;
  const answer = scaleName(own);
  const alsoFit = keys.filter((k) => !wrong.includes(k)).map(scaleName).filter((name) => name !== answer);
  const [scales, have] = alsoFit.length > 1 ? ["scales", "have"] : ["scale", "has"];
  const others = !alsoFit.length ? `No other ${SCOPE[ext.grade].minorKeys.length ? "major or harmonic minor" : "major"} scale of this grade has them all.`
    : `The ${scales} of ${M.andList(alsoFit)} ${have} them all too, so the notes alone do not settle the key: look at the key signature and at the note the music comes to rest on.`;
  return {
    topic: "key",
    asksKey: true,
    about: [ext.label],
    sentence: `Every note in the ${ext.noun} belongs to the scale of {}.`,
    answer,
    wrong: wrong.map(scaleName),
    key: (s) => keySound(s.replace(" harmonic", "")),
    against: (claim) => {
      const names = misses(keys.find((k) => scaleName(k) === claim));
      const strays = each(allNotes(ext).filter((n) => names.includes(M.spelledName(n))).map(({ spot }) => spot));
      return { ...ringed(found(`not in ${claim}`, strays)), reveals: { pitch: strays },
        why: `${M.andList(names)} ${names.length > 1 ? "are" : "is"} not in the scale of ${claim}. ` };
    },
    why: `The notes used are ${M.andList([...written])}, all in the scale of <b>${answer}</b>, the key of the ${ext.noun}. ${others}`,
  };
}

// A compound beat is a dotted note worth three of the bottom number's value.
function metreAnswer(sig) {
  const m = RM.metre(sig);
  const unitName = M.BEAT_UNIT[m.den];
  if (m.compound) return { count: m.num / 3, unit: `dotted ${M.BEAT_UNIT[m.den / 2]}`, simpleUnit: unitName, num: m.num, compound: true };
  return { count: m.num, unit: unitName, num: m.num, compound: false };
}

const beatsText = (count, unit) => `${NUMBER_WORD[count] || count} ${unit} beats in a bar`;

function timeFact(rng, ext) {
  const t = metreAnswer(ext.timeSignature);
  const answer = beatsText(t.count, t.unit);
  const meanings = SCOPE[ext.grade].timeSignatures.map(metreAnswer);
  const oneOut = meanings.filter(({ count, unit }) => count === t.count || unit === t.unit);
  const why = t.compound
    ? `The top number divides by 3, so ${ext.timeSignature} is compound time: its ${t.num} ${t.simpleUnit}s group in threes, making <b>${answer}</b>.`
    : `The top number gives the number of beats and the bottom number the beat's value, so ${ext.timeSignature} means <b>${answer}</b>.`;
  return {
    topic: "time",
    ask: "What does the time signature mean?",
    sentence: "The time signature means {}.",
    answer,
    wrong: meanings.map(({ count, unit }) => beatsText(count, unit)),
    untrue: oneOut.map(({ count, unit }) => beatsText(count, unit)),
    why,
  };
}

function termFact(rng, ext, which) {
  const opening = ext.features.opening;
  // A few tempo words are on most real pieces, and would be a safe guess.
  if (!opening[which] || (which === "tempo" && ext.excerpt)) return null;
  const q = termMeaningQuestion(rng, opening[which], opening.pool);
  // Another level of loudness is the likeliest slip, and is worded alike.
  const offer = which === "dynamic" ? { wrong: opening.pool.filter((t) => t.loud).map((t) => t.meaning) } : { choices: q.choices };
  const word = `<i>${writtenForm(opening[which])}</i>`;
  return {
    topic: which,
    about: termSubjects(opening[which]),
    ask: `What does ${word}, at the start, mean?`,
    sentence: `${word}, at the start, means {}.`,
    answer: q.answer,
    ...offer,
    why: q.explanation,
  };
}

function signFacts(rng, ext, feature, topic) {
  if (!feature) return [];
  const { sign } = feature;
  const { ornament } = ext.features;
  const alike = signsUpTo(ext.grade).filter((s) => (topic === "hairpin" ? ["cresc", "dim"] : ARTICULATIONS).includes(s.id));
  const what = `It is ${aOrAn(sign.name)} <b>${sign.name}</b>: ${sign.meaning}. ${sign.note}`;
  const about = signSubjects(sign);
  const meaning = { topic, about, answer: sign.meaning, wrong: alike.map((s) => s.meaning),
    untrue: alike.filter((s) => !DEGREES_OF_ONE.some((pair) => pair.includes(s.id) && pair.includes(sign.id))).map((s) => s.meaning), why: what };
  const inBar = Object.assign(barFact(topic, feature.bar, barNumbers(ext)), { about, why: `The ${sign.name} is in <b>bar ${feature.bar}</b>. ${what}` });
  const shown = ringed(topic === "hairpin"
    ? found(`the notes under the ${sign.name}`, [range(feature.from, feature.to).filter((i) => !ext.events[i].rest).map((i) => [0, i])])
    : found(`marked ${sign.name}`, each(feature.notes.map((i) => [0, i]))));
  [meaning, inBar].forEach((f) => Object.assign(f, shown));
  if (topic === "hairpin") {
    const change = sign.id === "cresc" ? "louder" : "quieter";
    // One is drawn here because the bar can't always be asked. Real pieces that get
    // louder would then be asked the meaning more often than those that get quieter.
    return [pick(rng, [
      Object.assign({ ask: `What does the sign under bar ${feature.bar} mean?`, sentence: `The sign under bar ${feature.bar} means {}.` }, meaning),
      Object.assign({ ask: `In which bar does the music gradually get ${change}?`, sentence: `The music gradually gets ${change} in bar {}.` }, inBar),
    ])];
  }
  const every = feature.notes.length > 1;
  const out = [
    // Worded alike for one marked note and several, as only some signs mark a run.
    ...(ornament && ext.barOf[ornament.at] === feature.bar ? [] : [Object.assign({
      ask: `What does the sign on a note in bar ${feature.bar} tell the player?`,
      sentence: `The sign on a note in bar ${feature.bar} tells the player to {}.`,
    }, meaning)]),
    Object.assign({
      ask: `Which bar has a sign telling the player to ${sign.meaning}?`,
      sentence: `The sign telling the player to ${sign.meaning} is in bar {}.`,
    }, inBar),
  ];
  if (every) {
    const n = feature.notes.length;
    out.push(Object.assign(tallyFact("articulation", n), shown, {
      about,
      ask: `How many notes are marked ${sign.name}?`,
      sentence: `The number of notes marked ${sign.name} is {}.`,
      why: `${n === notesIn(ext, feature.bar).length ? `Every note of bar ${feature.bar}` : `In bar ${feature.bar}`}, <b>${n}</b> notes, carr${n === notesIn(ext, feature.bar).length ? "ies" : "y"} the ${sign.name} sign. ${what}`,
    }));
  }
  return out;
}

function curveFact(rng, ext) {
  const curve = ext.features.curve;
  if (!curve) return null;
  const answer = curve.tie ? "tie" : "slur";
  const sign = SIGNS.find((s) => s.id === answer);
  const between = `bars ${curve.from} and ${curve.from + 1}`;
  return {
    topic: "curve",
    ...ringed(found(curve.tie ? "the same note, so a tie" : "different notes, so a slur", [[[0, curve.at], [0, curve.at + 1]]])),
    ask: `Is the curved line joining ${between} a tie or a slur?`,
    sentence: `The curved line joining ${between} is {a}.`,
    answer,
    wrong: ["slur", "tie"],
    why: `The notes it joins are ${curve.tie ? "the same pitch, so it is a <b>tie</b>" : "different pitches, so it is a <b>slur</b>"}. ${sign.note}`,
  };
}

const degreeOrdinal = (degree) => (degree === 1 ? "1st" : M.ordinal(degree));
const nameablePositions = (ext) => soundingIn(ext).filter((i) => placeOf(ext, i));

// The names of the notes in a key, and of any it writes with an accidental, the note
// as the key signature has it.
const notesOf = ({ key, mode, sig }) => [...new Set(M.keyScale(key, mode).flatMap((n) => [n.accidental, M.keyAccidental(sig, n.letter)]
  .map((acc) => M.spelledName(M.spelled(n.letter, acc, n.octave)))))];

// Four note names with the last replaced by one of the others given a sharp or flat it
// lacks, or without the one it has, if that makes a note the grade knows. Either may
// be the answer, so the pair does not tell which.
function misreadOne(rng, ext, list) {
  const known = new Set(gradeKeys(ext.grade).flatMap((k) => M.keyScale(k.key, k.mode).map((n) => M.spelledName(n))));
  const sign = ext.sig.count < 0 ? "♭" : "♯";
  const kept = list.slice(0, 3);
  const misread = rng.shuffle(kept).map((name) => (name.length > 1 ? name[0] : name + sign))
    .find((name) => known.has(name) && !kept.some((k) => M.pitchClass(k) === M.pitchClass(name)));
  return misread ? [...kept, misread] : list;
}

function nameFact(rng, ext) {
  // phraseFact asks for the last note of the first phrase.
  const phraseEnd = notesIn(ext, HALF).pop();
  const positions = nameablePositions(ext).filter((i) => i !== phraseEnd);
  const inSig = positions.filter((i) => M.keyAccidental(ext.sig, ext.events[i].note.letter) !== 0);
  const i = pick(rng, inSig.length && rng.bool(0.35) ? inSig : positions);
  const place = placeOf(ext, i);
  const n = ext.events[i].note;
  const answer = M.spelledName(n);
  const sigAcc = M.keyAccidental(ext.sig, n.letter);
  const word = M.ACCIDENTAL_WORD[n.accidental] || "natural";
  let fromSig = "";
  if (n.accidental !== sigAcc) {
    const degree = degreeOrdinal(ext.pitches.degree(M.diatonic(n)));
    fromSig = ` The ${word} is not in the key signature: it is the raised ${degree} of ${ext.label}, written as an accidental that lasts to the end of the bar.`;
  } else if (n.accidental !== 0) {
    fromSig = ` The ${word} comes from the key signature, which applies to every ${n.letter} in every octave.`;
  }
  return {
    topic: "name",
    noteAt: i,
    ...ringed(found(`${place}: ${answer}`, [[[0, i]]])),
    namesKey: n.accidental !== sigAcc,
    ask: `Name ${place}.`,
    sentence: `${cap(place)} is {}.`,
    answer,
    wrong: notesOf(ext),
    key: M.pitchClass,
    among: ext.label,
    count: 3,
    arrange: (list) => misreadOne(rng, ext, list),
    why: `In the ${ext.clef} clef, ${place} is <b>${answer}</b>.${fromSig}`,
  };
}

// In a minor key only the raised 7th is the leading note, which Grades 4 and 5 name.
const isNamed = (ext, note) => ext.grade < 4 || ext.mode !== "minor" || ext.pitches.degree(M.diatonic(note)) !== 7
  || note.accidental > M.keyAccidental(ext.sig, note.letter);

function degreeFact(rng, ext) {
  const positions = nameablePositions(ext).filter((i) => ext.pitches.degree(M.diatonic(ext.events[i].note)) > 1 && isNamed(ext, ext.events[i].note));
  if (!positions.length) return null;
  const i = pick(rng, positions);
  const place = placeOf(ext, i);
  const n = ext.events[i].note;
  const degree = ext.pitches.degree(M.diatonic(n));
  const base = { topic: "degree", noteAt: i, ...ringed(found(`${place}: ${M.spelledName(n)}, the ${degreeOrdinal(degree)} degree`, [[[0, i]]])), namesKey: true, about: [degreeOf(degree, ext.label)] };
  if (ext.grade >= 4) {
    const answer = M.degreeName(degree);
    return Object.assign(base, {
      ask: `In ${ext.label}, what is the technical name of ${place}?`,
      sentence: `In ${ext.label}, ${place} is the {}.`,
      answer,
      wrong: M.DEGREE_NAMES,
      why: `${cap(place)} is ${M.spelledName(n)}, degree ${degree} of ${ext.label}: the <b>${answer}</b>.`,
    });
  }
  return Object.assign(base, {
    ask: `In ${ext.label}, which degree of the scale is ${place}? (the key note is 1)`,
    sentence: `In ${ext.label}, ${place} is degree {} of the scale.`,
    answer: String(degree),
    wrong: ["2", "3", "4", "5", "6", "7"],
    sizeOf: Number,
    why: `${cap(place)} is ${M.spelledName(n)}. Counting ${keyName(ext.key)} as 1 and stepping up the scale, it is degree <b>${degree}</b>.`,
  });
}

// Grades 1-3 name intervals above the key note only, so the lower note of the
// pair must be the key note; Grade 4 on, any two neighbouring notes in the key.
function intervalPairs(ext) {
  const out = [];
  const ev = ext.events;
  for (let i = 0; i + 1 < ev.length; i++) {
    if (ev[i].rest || ev[i + 1].rest || ev[i].tieToNext) continue;
    const [low, high] = M.byPitch([ev[i].note, ev[i + 1].note]);
    const iv = M.interval(low, high);
    if (iv.number < 2 || iv.number > 8 || !iv.quality) continue;
    if (ext.grade <= 3 && ext.pitches.degree(M.diatonic(low)) !== 1) continue;
    out.push({ marked: [[ext, i], [ext, i + 1]], low, high, iv });
  }
  return out;
}

// The pair is its two notes, low first, their interval, and the [line, index]
// of each note to star.
function markedIntervalFact(ext, { low, high, iv, marked }, where) {
  // Grades 1 and 2 name the number only; later grades the number and type.
  const [lead, answer, wrong] = ext.grade < 3 ? ["Give the number of the interval", M.ordinal(iv.number), SCOPE[1].intervalNumbers]
    : ["Name the interval (number and type)", iv.name, SCOPE[ext.grade].intervals];
  const span = ext.grade >= 3 ? ` It spans ${M.semitoneCount(iv.semitones)}.` : "";
  const simple = iv.compound && M.simpleName(iv.name);
  const compound = simple ? ` Take away the octave and it is ${aOrAn(simple)} ${simple}, so it is also called a ${M.compoundName(iv.name)}.` : "";
  return {
    topic: "marked",
    about: [notePair(low, high)],
    marked,
    ask: `${lead} between ${where}.`,
    sentence: `The interval between the notes marked * is {a}.`,
    answer,
    wrong,
    sizeOf: (name) => M.parseOrdinal(name.split(" ").pop()),
    most: 3,
    why: `From ${M.spelledName(low)} up to ${M.spelledName(high)} is ${iv.number} letter names counting both ends, ${aOrAn(answer)} <b>${answer}</b>.${compound}${span}`,
  };
}

function intervalFact(rng, ext) {
  const pairs = intervalPairs(ext);
  if (!pairs.length) return null;
  // Tunes move by step far more than they leap, so the number is chosen first,
  // leaning to the wide ones that few tunes have. A few tries find one that this
  // tune has; many would mostly find a 2nd.
  const wanted = Array.from({ length: 5 }, () => rng.pickWeighted([2, 3, 4, 5, 6, 7, 8], (n) => n - 1));
  const number = wanted.find((n) => pairs.some((p) => p.iv.number === n));
  const offered = pairs.filter((p) => p.iv.number === number);
  if (!offered.length) return null;
  return markedIntervalFact(ext, pickByAnswer(rng, offered, (p) => p.iv.name), "the two notes marked *");
}

// A right-hand note and the left-hand note struck with it, a compound
// interval at most two octaves apart.
function handsIntervalFact(rng, ext) {
  if (!ext.lh) return null;
  const onsets = (line) => RM.spans(line).map(([start]) => start);
  const upper = onsets(ext);
  const lower = onsets(ext.lh);
  const pairs = [];
  ext.events.forEach((e, i) => {
    const j = lower.indexOf(upper[i]);
    const struck = (line, k) => k >= 0 && !line.events[k].rest && !(k > 0 && line.events[k - 1].tieToNext);
    if (!struck(ext, i) || !struck(ext.lh, j) || headsOf(ext.lh.events[j]).length > 1) return;
    const iv = M.interval(ext.lh.events[j].note, e.note);
    if (iv.quality && iv.number >= 2 && iv.number <= 14 && SCOPE[5].intervals.includes(iv.name)) {
      pairs.push({ low: ext.lh.events[j].note, high: e.note, iv, marked: [[ext, i], [ext.lh, j]] });
    }
  });
  if (!pairs.length) return null;
  return markedIntervalFact(ext, pickByAnswer(rng, pairs, (p) => p.iv.name), "the two notes marked *, one in each hand");
}

function extremeFacts(rng, ext, end) {
  const notes = allNotes(ext);
  const target = (end === "highest" ? Math.max : Math.min)(...notes.map(M.spelledToMidi));
  const at = notes.filter((n) => M.spelledToMidi(n) === target);
  const name = M.spelledName(at[0]);
  const bars = [...new Set(at.map((n) => n.bar))];
  const pitches = notes.map(M.spelledToMidi);
  const beside = pitches.filter((p) => p !== target);
  const next = (end === "highest" ? Math.max : Math.min)(...beside);
  // Worth telling apart only where an accidental is the whole difference.
  const nextAt = notes.filter((n) => M.spelledToMidi(n) === next && M.diatonic(n) === M.diatonic(at[0]));
  const shown = {
    ...ringed(found(`the ${end} note, ${name}`, each(at.map(({ spot }) => spot))),
      nextAt.length > 0 && near(`${M.spelledName(nextAt[0])}, on the same line or space`, each(nextAt.map(({ spot }) => spot)))),
    reveals: { pitch: each([...at, ...nextAt].map(({ spot }) => spot)) },
    // Both forms of a letter point to a raised degree.
    namesKey: nextAt.length > 0,
  };
  const where = ext.lh ? (end === "highest" ? " It is in the right hand." : " It is in the left hand.") : "";
  const facts = [];
  facts.push({
    topic: end,
    ...shown,
    ask: `What is the ${end} note in the ${ext.noun}?`,
    sentence: `The ${end} note in the ${ext.noun} is {}.`,
    answer: name,
    wrong: notesOf(ext),
    among: ext.label,
    key: M.pitchClass,
    why: `The ${end} note is <b>${name}</b>, in bar ${bars.join(" and bar ")}.${where} ${end === "highest" ? "Higher" : "Lower"} on the stave means ${end === "highest" ? "higher" : "lower"} in pitch, whatever the clef.`,
  });
  if (bars.length === 1) {
    facts.push(Object.assign(barFact(end, bars[0], barNumbers(ext)), shown, {
      ask: `In which bar is the ${end} note?`,
      sentence: `The ${end} note in the ${ext.noun} is in bar {}.`,
      why: `The ${end} note, ${name}, is in <b>bar ${bars[0]}</b>.${where}`,
    }));
  }
  return facts;
}

// Every sounding note of the extract, both hands, each with its bar and spot.
function allNotes(ext) {
  return [ext].concat(ext.lh ? [ext.lh] : []).flatMap((line, stave) => soundingIn(line)
    .flatMap((i) => headsOf(line.events[i]).map((n, h) => Object.assign({ bar: line.barOf[i], spot: [stave, i, h] }, n))));
}

// A bar of the melody as text: its rhythm, and with `pitched` its pitches too.
function barKey(ext, bar, pitched) {
  return ext.events.filter((e, i) => ext.barOf[i] === bar)
    .map((e) => `${e.duration}.${e.dots}.${e.rest ? "r" : "n"}${e.tuplet ? "t" : ""}${pitched && !e.rest ? M.spelledToMidi(e.note) : ""}`).join(" ");
}

// Whether two bars are tied and ornamented alike, ties over their bar lines included.
// Bars with the same notes that differ in these sound different, so they are not compared.
function soundsAlike(ext, a, b) {
  const extras = (bar) => indicesWhere(ext.events, (_, i) => ext.barOf[i] === bar)
    .map((i) => `${!!ext.events[i].tieToNext}${i > 0 && !!ext.events[i - 1].tieToNext}${!!ext.events[i].grace}${ext.events[i].ornament || ""}`).join();
  return extras(a) === extras(b);
}

// A bar and the only other one like it, { bar, match }, or null if no bar has
// just one. The two phrases often match bar for bar, so bars at the same place
// in each are mostly passed over: counting on four would find the answer.
const PERIOD_SHARE = 0.25;
function echoedBar(rng, ext, pitched) {
  const keys = new Map(barNumbers(ext).map((b) => [b, barKey(ext, b, pitched)]));
  const pairs = barNumbers(ext).filter((b) => notesIn(ext, b).length).flatMap((bar) => {
    const like = barNumbers(ext).filter((b) => b !== bar && keys.get(b) === keys.get(bar));
    return like.length === 1 && soundsAlike(ext, bar, like[0]) ? [{ bar, match: like[0] }] : [];
  });
  const others = pairs.filter(({ bar, match }) => Math.abs(bar - match) !== HALF);
  if (others.length) return pick(rng, others);
  return pairs.length && !pitched && rng.bool(PERIOD_SHARE) ? pick(rng, pairs) : null;
}

function sameRhythmFact(rng, ext) {
  const echo = echoedBar(rng, ext, false);
  if (!echo) return null;
  const { bar, match } = echo;
  const notes = barKey(ext, match, true) === barKey(ext, bar, true) ? "the same notes too" : "different notes";
  return Object.assign(barFact("rhythm", match, barNumbers(ext).filter((b) => b !== bar)), {
    group: "repeat",
    ...ringed(found(`bars ${Math.min(bar, match)} and ${Math.max(bar, match)}, in the same rhythm`, barGroups(ext, [bar, match]))),
    ask: `Which bar of the ${ext.line} has exactly the same rhythm as bar ${bar}?`,
    sentence: `The bar of the ${ext.line} with exactly the same rhythm as bar ${bar} is bar {}.`,
    why: `<b>Bar ${match}</b> has the rhythm of bar ${bar}, with ${notes}.`,
  });
}

const CROTCHET_SHARE = { 0.25: "a quarter of a crotchet", 0.5: "half a crotchet", 0.75: "three quarters of a crotchet", 1: "one crotchet" };

// The last note, or a rest that is the only one in its bar. Values and
// rests the grade does not set are neither asked nor offered.
function valueFact(rng, ext) {
  const ev = ext.events;
  const { noteValues, rests: restNames } = SCOPE[ext.grade];
  const rests = indicesWhere(ev, (e, i) => e.rest && restNames.includes(RM.valueName(e))
    && ev.filter((x, j) => x.rest && ext.barOf[j] === ext.barOf[i]).length === 1);
  const i = rests.length && rng.bool() ? pick(rng, rests) : ev.length - 1;
  const e = ev[i];
  const answer = RM.valueName(e);
  if (e.rest && !rests.includes(i)) return null;
  if (!(e.rest ? restNames : noteValues).includes(answer)) return null;
  const where = e.rest ? `the rest in bar ${ext.barOf[i]} of the ${ext.line}` : `the last note of the ${ext.line}`;
  const beats = RM.valueTicks(e.duration, e.dots) / RM.TICKS_PER_CROTCHET;
  return {
    topic: "value",
    valueAt: i,
    reveals: { value: [[[0, i]]] },
    ...ringed(found(`${where}: ${aOrAn(answer)} ${answer}`, [[[0, i]]])),
    ask: `What is the value of ${where}?`,
    sentence: `${cap(where)} is {a}.`,
    answer,
    wrong: e.rest ? restNames : noteValues,
    why: `${cap(where)} is ${aOrAn(answer)} <b>${answer}</b>, worth ${CROTCHET_SHARE[beats] || `${beats} crotchets`}.${e.dots ? " The dot adds half the value again." : ""}`,
  };
}

// A bar number answered from the other bars in `bars`.
function barFact(topic, bar, bars) {
  return { topic, number: true, answer: String(bar), wrong: bars.map(String) };
}

// A count of at least one.
function countFact(topic, n) {
  return { topic, number: true, answer: String(n), wrong: range(1, MAX_COUNT).map(String) };
}

// A count of things on the page, where far too many or too few shows at a glance.
const tallyFact = (topic, n) => ({ ...countFact(topic, n), sizeOf: Number });

// How long a note lasts in a shorter value: a dotted crotchet is three quavers.
function worthFact(rng, ext) {
  const options = nameablePositions(ext).flatMap((i) => {
    const e = ext.events[i];
    if (e.tuplet || e.tieToNext || (i > 0 && ext.events[i - 1].tieToNext)) return [];
    const ticks = RM.valueTicks(e.duration, e.dots);
    return ["16", "8", "q"].map((d) => ({ i, unit: d, n: ticks / RM.valueTicks(d, 0) })).filter((o) => Number.isInteger(o.n) && o.n >= 2 && o.n <= 8);
  });
  if (!options.length) return null;
  const { i, unit, n } = pickByAnswer(rng, options, (o) => o.n);
  const place = placeOf(ext, i);
  const unitName = RM.VALUE_NAME[unit];
  const value = RM.valueName(ext.events[i]);
  return Object.assign(countFact("worth", n), ringed(found(`${place}: ${aOrAn(value)} ${value}`, [[[0, i]]])), {
    valueAt: i,
    reveals: { value: [[[0, i]]] },
    ask: `How many ${unitName}s is ${place} worth?`,
    sentence: `${cap(place)} lasts as long as {} ${unitName}s.`,
    why: `${cap(place)} is ${aOrAn(value)} ${value}, which lasts as long as <b>${n}</b> ${unitName}s.`,
  });
}

// Each hand's part, or the one line of a melody, with its name.
const partsOf = (ext) => [{ name: ext.line, stave: 0, ...ext }, ...(ext.lh ? [{ name: "left-hand part", stave: 1, ...ext.lh }] : [])];
const partOf = (rng, ext) => partsOf(ext)[ext.lh && rng.bool() ? 1 : 0];

// How often a note, or a degree of the scale, occurs in one line. A tied
// pair would count once or twice depending on the reader, so a name that is
// ever tied is not asked.
function countPitchFact(rng, ext) {
  const part = partOf(rng, ext);
  const byDegree = rng.bool(0.5);
  const keyOf = (h) => (byDegree ? ext.pitches.degree(M.diatonic(h)) : M.spelledName(h));
  const heads = soundingIn(part).flatMap((i) => headsOf(part.events[i]).map((h, k) => ({ i, h, spot: [part.stave, i, k] })));
  const tied = new Set(heads.filter(({ i }) => part.events[i].tieToNext).map(({ h }) => keyOf(h)));
  const groups = new Map();
  heads.forEach((x) => groups.set(keyOf(x.h), (groups.get(keyOf(x.h)) || []).concat(x)));
  // A degree that comes both raised and not could be counted either way.
  const isOneNote = (list) => new Set(list.map(({ h }) => h.accidental)).size === 1 && isNamed(ext, list[0].h);
  const usable = [...groups].filter(([k, list]) => list.length >= 2 && list.length <= MAX_COUNT && !tied.has(k) && (!byDegree || isOneNote(list)));
  if (!usable.length) return null;
  const [k, list] = pick(rng, usable);
  const n = list.length;
  const bars = [...new Set(list.map(({ i }) => part.barOf[i]))];
  let what = k;
  let namesKey = false;
  if (byDegree) {
    namesKey = true;
    what = ext.grade >= 4 ? `the ${M.degreeName(k)} of ${ext.label}` : `the ${degreeOrdinal(k)} degree of the scale of ${ext.label}`;
  }
  const [{ h: one }] = list;
  const named = M.spelledName(one);
  // The same letter with another sign, which sits on the same line or space.
  const mistaken = heads.filter(({ h }) => h.letter === one.letter && h.accidental !== one.accidental);
  return Object.assign(tallyFact("count-pitch", n), ringed(
    found(byDegree ? `${what}, ${named}` : named, each(list.map(({ spot }) => spot))),
    near(notCounted(mistaken.map(({ h }) => shownName(h, ext.sig))), each(mistaken.map(({ spot }) => spot))),
  ), {
    // One of the two has a sign that the key signature does not give, such as a raised 7th.
    namesKey: namesKey || mistaken.length > 0,
    reveals: { pitch: each([...list, ...mistaken].map(({ spot }) => spot)) },
    ask: `How many times does ${what} appear in the ${part.name}?`,
    sentence: `The number of times ${what} appears in the ${part.name} is {}.`,
    why: `${cap(what)}${byDegree ? `, ${M.spelledName(list[0].h)},` : ""} appears <b>${n}</b> times in the ${part.name}, in bar${bars.length > 1 ? "s" : ""} ${M.andList(bars.map(String))}.`,
  });
}

// How many of one value the melody holds, or how many bars hold one.
function valuesFact(rng, ext) {
  const ev = ext.events;
  const inTuplet = new Set(ev.filter((e) => e.tuplet).map((e) => RM.valueName(e)));
  const names = [...new Set(ev.map((e) => RM.valueName(e)))].filter((n) => !inTuplet.has(n));
  if (!names.length) return null;
  const name = pick(rng, names);
  const at = indicesWhere(ev, (e) => RM.valueName(e) === name);
  const bars = [...new Set(at.map((i) => ext.barOf[i]))];
  // The same notehead or rest with other dots.
  const alike = indicesWhere(ev, (e) => {
    const [asked] = at.map((i) => ev[i]);
    return e.duration === asked.duration && !!e.rest === !!asked.rest && (e.dots || 0) !== (asked.dots || 0);
  });
  const shown = {
    ...ringed(found(`${name}${at.length > 1 ? "s" : ""}`, each(at.map((i) => [0, i]))),
      near(notCounted(alike.map((i) => RM.valueName(ev[i]))), each(alike.map((i) => [0, i])))),
    reveals: { value: each([...at, ...alike].map((i) => [0, i])) },
  };
  const roll = rng.next();
  if (roll < 0.35 && at.length === 1) {
    return Object.assign(barFact("values", bars[0], barNumbers(ext)), shown, {
      ask: `In which bar of the ${ext.line} is the only ${name}?`,
      sentence: `The only ${name} in the ${ext.line} is in bar {}.`,
      why: `There is one ${name}, in <b>bar ${bars[0]}</b>.`,
    });
  }
  if (roll < 0.7 && at.length >= 2 && at.length <= MAX_COUNT) {
    return Object.assign(tallyFact("values", at.length), shown, {
      ask: `How many ${name}s are there in the ${ext.line}?`,
      sentence: `The number of ${name}s in the ${ext.line} is {}.`,
      why: `There are <b>${at.length}</b> ${name}s, in bar ${M.andList(bars.map(String))}.`,
    });
  }
  return Object.assign(tallyFact("values", bars.length), shown, {
    ask: `How many bars of the ${ext.line} have at least one ${name}?`,
    sentence: `The number of bars of the ${ext.line} with at least one ${name} is {}.`,
    why: `${bars.length === 1 ? "Only bar" : "Bars"} ${M.andList(bars.map(String))} ${bars.length === 1 ? "has" : "have"} ${aOrAn(name)} ${name}: <b>${bars.length}</b>.`,
  });
}

// Neighbouring notes a given interval apart. A rest between two notes could
// be read either way, so a name is asked only when both readings agree.
function intervalCountFact(rng, ext) {
  if (ext.grade < 4) return null;
  const pool = SCOPE[ext.grade].intervals;
  const name = (a, b) => M.interval(...M.byPitch([a, b])).name;
  const ev = ext.events;
  const notes = soundingIn(ext);
  const steps = range(0, ev.length - 2).filter((i) => !ev[i].rest && !ev[i + 1].rest).map((i) => ({ i, is: name(ev[i].note, ev[i + 1].note) }));
  const adjacent = steps.map(({ is }) => is);
  const across = range(0, notes.length - 2).map((k) => name(ev[notes[k]].note, ev[notes[k + 1]].note));
  const count = (list, n) => list.filter((x) => x === n).length;
  const names = [...new Set(across)].filter((n) => pool.includes(n) && count(across, n) === count(adjacent, n) && count(across, n) <= MAX_COUNT);
  if (!names.length) return null;
  const n = pick(rng, names);
  const k = count(across, n);
  const size = (x) => x.split(" ").pop();
  const right = steps.filter(({ is }) => is === n);
  // Those with the same number look just as wide on the stave.
  const mistaken = steps.filter(({ is }) => is !== n && size(is) === size(n));
  const pairs = (list) => list.map(({ i }) => [[0, i], [0, i + 1]]);
  const bars = [...new Set(right.map(({ i }) => ext.barOf[i]))];
  const others = [...new Set(mistaken.map(({ is }) => is))];
  return Object.assign(tallyFact("interval-count", k), ringed(found(n, pairs(right)), near(notCounted(others), pairs(mistaken))), {
    reveals: { interval: pairs([...right, ...mistaken]) },
    ask: `How many times does the ${ext.line} move by ${aOrAn(n)} ${n} from one note to the next?`,
    sentence: `The number of times the ${ext.line} moves by ${aOrAn(n)} ${n} from one note to the next is {}.`,
    why: `Measuring each step from one note to the next, ${aOrAn(n)} ${n} comes <b>${k}</b> time${k === 1 ? "" : "s"}, starting in bar${bars.length > 1 ? "s" : ""} ${M.andList(bars.map(String))}.`
      + (others.length ? ` The ${ext.line} also moves by ${M.andList(others.map((x) => `${aOrAn(x)} ${x}`))}, which looks as wide on the stave, so count the semitones.` : ""),
  });
}

function instrumentFact(rng, ext) {
  if (!ext.player) return null;
  // Real passages are nearly all for strings, which would then be a safe guess.
  const kind = passageKindQuestion(rng, ext.player.inst, ext.excerpt ? ["outsider", "relative", "extreme"] : undefined);
  return { topic: "instrument", about: [ext.player.inst.name], ask: kind.question, answer: kind.answer, choices: kind.choices, why: kind.why };
}

function ornamentFact(rng, ext) {
  const orn = ext.features.ornament;
  if (!orn) return null;
  const place = placeOf(ext, orn.at);
  return {
    topic: "ornament",
    ...ringed(found(`${place}: ${aOrAn(orn.o.name)} ${orn.o.name}`, [[[0, orn.at]]])),
    about: [orn.o.name],
    ask: `Name the ornament on ${place}.`,
    sentence: `The ornament on ${place} is {a}.`,
    answer: orn.o.name,
    wrong: ORNAMENTS.map((x) => x.name),
    why: `${cap(orn.o.looks)} marks ${aOrAn(orn.o.name)} <b>${orn.o.name}</b>: ${orn.o.desc}.`,
  };
}

// A note name that one hand plays in a bar and the other does not.
function handFact(rng, ext) {
  if (!ext.lh) return null;
  const hands = [["right hand", ext], ["left hand", ext.lh]];
  const namesIn = (line, b) => new Set(notesIn(line, b).flatMap((i) => headsOf(line.events[i]).map((h) => M.spelledName(h))));
  const options = barNumbers(ext).flatMap((b) => {
    const [r, l] = hands.map(([, line]) => namesIn(line, b));
    return [...r].filter((x) => !l.has(x)).map((x) => [b, x, "right hand"])
      .concat([...l].filter((x) => !r.has(x)).map((x) => [b, x, "left hand"]));
  });
  if (!options.length) return null;
  const [b, name, hand] = pickByAnswer(rng, options, ([, , played]) => played);
  const stave = hand === "right hand" ? 0 : 1;
  const spots = allNotes(ext).filter((n) => n.bar === b && n.spot[0] === stave && M.spelledName(n) === name).map(({ spot }) => spot);
  return {
    topic: "hand",
    ...ringed(found(`${name} in bar ${b}`, each(spots))),
    reveals: { pitch: each(spots) },
    ask: `In bar ${b}, which hand plays ${name}?`,
    sentence: `In bar ${b}, ${name} is played by the {}.`,
    answer: hand,
    wrong: ["right hand", "left hand"],
    why: `In bar ${b}, ${name} is written only on the ${hand === "right hand" ? "upper (treble)" : "lower (bass)"} stave, which the <b>${hand}</b> plays.`,
  };
}

const rangeOf = (name) => SOUNDING_RANGES[name].map(([n, octave]) => M.parseSpelled(n, octave));

const OCTAVE_MOVES = [{ by: 0, where: "at the same pitch" }, { by: 1, where: "an octave higher" }, { by: -1, where: "an octave lower" }];

// The lowest and highest notes of some bars of a part, moved by octaves, or [] if it rests.
function endsOf(part, bars, move) {
  const notes = byOctaves(M.byPitch(bars.flatMap((bar) => notesIn(part, bar)).flatMap((i) => headsOf(part.events[i]))), move.by);
  return notes.length ? [notes[0], notes[notes.length - 1]] : [];
}

// Where the music from `low` to `high` lies for an instrument: "able" within its usual range,
// or "below" or "above" where it runs more than a whole tone past that. `possible` is
// whether some source still gives the instrument those notes.
function reachOf(name, ends) {
  const [low, high] = ends.map(M.spelledToMidi);
  const [floor, ceiling] = rangeOf(name).map(M.spelledToMidi);
  const top = HIGHEST_NAMED[name] ? M.spelledToMidi(M.parseSpelled(...HIGHEST_NAMED[name])) : ceiling;
  const place = floor <= low && high <= ceiling ? "able" : low < floor - 2 ? "below" : high > ceiling + 2 ? "above" : null;
  return { place, possible: (low >= floor - 2 || HAS_PEDAL_NOTES.includes(name)) && high <= top + 2 };
}

// The right hand an octave up suits only the highest of any four instruments, and the left
// hand an octave down only the lowest, so neither is asked about.
const suitableMoves = ({ name }) => OCTAVE_MOVES.filter(({ by }) => by !== (name === "right-hand part" ? 1 : -1));

const INSTRUMENT_NAMES = Object.keys(SOUNDING_RANGES);
const foursOf = (list) => list.flatMap((a, i) => list.slice(i + 1).flatMap((b, j) => list.slice(i + j + 2)
  .flatMap((c, k) => list.slice(i + j + k + 3).map((d) => [a, b, c, d]))));
const FOURS = foursOf(INSTRUMENT_NAMES);

// Which of four instruments suits four bars of one hand. Some instruments could play nearly
// any piano part, so the four are settled first, where different bars suit different ones
// of them, and then which of those is the answer. That stops the first kind being right
// whenever it is offered.
function suitedFact(rng, ext) {
  if (!ext.lh) return null;
  const phrases = partsOf(ext).flatMap((part) => suitableMoves(part).flatMap((move) => [1, HALF + 1].map((from) => ({
    part, move, from, ends: endsOf(part, range(from, from + HALF - 1), move),
  })))).filter(({ ends }) => ends.length)
    .map((phrase) => ({ ...phrase, places: Object.fromEntries(INSTRUMENT_NAMES.map((name) => [name, reachOf(name, phrase.ends).place])) }));
  const askable = (four) => phrases.flatMap((phrase) => {
    const at = (kind) => four.filter((name) => phrase.places[name] === kind);
    const [able, below, above] = ["able", "below", "above"].map(at);
    return able.length === 1 && below.length + above.length === 3 ? [{ ...phrase, name: able[0], below, above }] : [];
  });
  const sets = FOURS.map(askable).filter((items) => new Set(items.map((x) => x.name)).size > 1);
  if (!sets.length) return null;
  const items = pick(rng, sets);
  const answer = pickByAnswer(rng, items, (x) => x.name).name;
  const { name, from, part, move, ends, above, below } = pickByAnswer(rng, items.filter((x) => x.name === answer), (x) => x.above.length);
  const [bottom, top] = ends.map(M.spelledNoteName);
  const inBars = allNotes(ext).filter((n) => n.spot[0] === part.stave && n.bar >= from && n.bar < from + HALF);
  const atEnds = [Math.min, Math.max].flatMap((end) => inBars.filter((n) => M.spelledToMidi(n) === end(...inBars.map(M.spelledToMidi))));
  const [lo, hi] = rangeOf(name).map(M.spelledNoteName);
  const listed = (list) => M.andList(list.map((x) => `the ${x}`));
  const why = [below.length && `below the usual range of ${listed(below)}`, above.length && `above the usual range of ${listed(above)}`].filter(Boolean);
  return {
    topic: "instrument",
    about: [name],
    ...ringed(found(`the lowest and highest notes of bars ${from}-${from + HALF - 1}`, each([...new Set(atEnds)].map(({ spot }) => spot)))),
    ask: `Which of these instruments is best suited to play bars ${from}-${from + HALF - 1} of the ${part.name} ${move.where}?`,
    answer: name,
    choices: rng.shuffle([name, ...above, ...below]),
    why: `${move.by ? `Moved ${move.where}, these bars run` : "These bars run"} from ${bottom} to ${top} (middle C is C4). The <b>${name}</b> plays from ${lo} to about ${hi}. `
      + `The music goes ${why.join(", and ")}.`,
  };
}

// How many of four bars of one hand an instrument could play, at the same pitch or
// an octave away. It asks for a number because the hand alone settles which
// instruments suit it, and which end of a range its bars run past, so neither an
// instrument nor a bar could be picked out without knowing the range. At least one
// bar fits and one does not. No bar rests on a disputed edge: one that does not fit
// runs more than a whole tone past the highest note a source gives the instrument, or
// below its lowest.
function rangeFact(rng, ext) {
  if (!ext.lh) return null;
  const pool = partsOf(ext).flatMap((part) => OCTAVE_MOVES.flatMap((move) => {
    const bars = barNumbers(ext).map((bar) => ({ bar, ends: endsOf(part, [bar], move) }));
    return Object.keys(SOUNDING_RANGES).flatMap((name) => {
      const settled = ({ ends }) => {
        if (!ends.length) return null;
        const { place, possible } = reachOf(name, ends);
        return place === "able" ? "able" : possible ? null : "unable";
      };
      return range(0, bars.length - HALF).map((from) => bars.slice(from, from + HALF))
        .filter((four) => four.every(settled))
        .map((four) => ({ line: part.name, stave: part.stave, move, name, four, able: four.filter((b) => settled(b) === "able") }));
    });
  })).filter(({ able }) => able.length > 0 && able.length < HALF);
  if (!pool.length) return null;
  const { line, stave, move, name, four, able } = pickByAnswer(rng, pool, (x) => x.able.length);
  const [lo, hi] = rangeOf(name).map(M.spelledNoteName);
  const spans = ({ bar, ends }) => {
    const [low, high] = ends.map(M.spelledNoteName);
    return low === high ? `bar ${bar} has only ${low}` : `bar ${bar} runs from ${low} to ${high}`;
  };
  const said = (list) => M.andList(list.map(spans));
  const [floor, ceiling] = rangeOf(name).map(M.spelledToMidi);
  const outside = allNotes(ext).filter((n) => {
    const sounding = M.spelledToMidi(n) + 12 * move.by;
    return n.spot[0] === stave && four.some((b) => b.bar === n.bar && !able.includes(b)) && (sounding < floor || sounding > ceiling);
  });
  return {
    topic: "instrument",
    about: [name],
    ...ringed(found(`bars the ${name} can play`, barGroups(ext, able.map(({ bar }) => bar), stave)),
      near("notes outside its range", each(outside.map(({ spot }) => spot)))),
    ask: `How many of bars ${four[0].bar}-${four[HALF - 1].bar} of the ${line} could ${aOrAn(name)} ${name} play ${move.where}?`,
    answer: String(able.length),
    choices: range(1, HALF - 1).map(String),
    why: `The ${name} plays from ${lo} to about ${hi} (middle C is C4). ${move.by ? `Moved ${move.where}, ` : "Of these bars, "}${said(able)}, which it can play: <b>${able.length}</b>. `
      + `It cannot play the rest: ${said(four.filter((b) => !able.includes(b)))}.`,
  };
}

const lastNoteOf = (ext, bar) => ext.events[notesIn(ext, bar).slice(-1)[0]].note;

// The note the first phrase ends on: not the key note, and answered by a phrase
// that closes on it. Every phrase is four bars long, so which bar it ends in
// would always have the same answer.
function phraseFact(rng, ext) {
  const isTonic = (bar) => ext.pitches.degree(M.diatonic(lastNoteOf(ext, bar))) === 1;
  if (isTonic(HALF) || !isTonic(BARS)) return null;
  const answer = M.spelledName(lastNoteOf(ext, HALF));
  return {
    topic: "phrase",
    noteAt: notesIn(ext, HALF).pop(),
    ...ringed(found("where the first phrase ends", [[[0, notesIn(ext, HALF).pop()]]])),
    ask: `The ${ext.line} falls into two phrases. On which note does the first phrase end?`,
    sentence: `The ${ext.line} falls into two phrases, and the first phrase ends on {}.`,
    answer,
    wrong: notesOf(ext),
    key: M.pitchClass,
    among: ext.label,
    // It rests on a note of the dominant chord, of which there are three.
    most: 3,
    why: `The ${ext.line} falls into two four-bar phrases. The first comes to rest in bar ${HALF} on <b>${answer}</b>, `
      + `which is not the key note, so it sounds unfinished; bars ${HALF + 1}-${BARS} answer it and end on the key note, ${keyName(ext.key)}.`,
  };
}

const CADENCE_SOUND = {
  perfect: "chord V to chord I, which sounds finished",
  plagal: "chord IV to chord I, which sounds finished but gentler than V-I",
  imperfect: "a chord moving to chord V, which sounds unfinished",
};

// The cadence closing either phrase, named from the chords both hands play.
// Grade 5 names cadences in a few major keys only.
function cadenceFact(rng, ext) {
  const scope = SCOPE[ext.grade];
  if (!ext.lh || ext.mode !== "major" || !scope.cadenceKeys.includes(ext.key)) return null;
  // Two of the three cadences come at the end, so each is as common.
  const atEnd = rng.bool(2 / 3);
  const name = atEnd ? ext.harmony.cadence : "imperfect";
  if (!scope.cadences.includes(name)) return null;
  const [a, b] = atEnd ? [BARS - 1, BARS] : [HALF - 1, HALF];
  const chord = (bar) => {
    const c = ext.harmony.chords[bar - 1];
    return `${capitalNumeral(c.degree)} (${M.spelledName(M.keyScale(ext.key, ext.mode)[c.degree - 1])})`;
  };
  const answer = `${name} cadence`;
  return {
    topic: "cadence",
    ask: `Name the cadence in bars ${a}-${b}.`,
    sentence: `The cadence in bars ${a}-${b} is {a}.`,
    answer,
    choices: rng.shuffle(scope.cadences.map((c) => `${c} cadence`)),
    why: `Bar ${a} has chord ${chord(a)} and bar ${b} chord ${chord(b)}: ${CADENCE_SOUND[name]}. That is ${aOrAn(answer)} <b>${answer}</b>.`,
  };
}

function repeatFact(rng, ext) {
  const echo = echoedBar(rng, ext, true);
  if (!echo) return null;
  const { bar, match } = echo;
  return Object.assign(barFact("repeat", match, barNumbers(ext).filter((b) => b !== bar)), {
    group: "repeat",
    ...ringed(found(`bars ${Math.min(bar, match)} and ${Math.max(bar, match)}, the same`, barGroups(ext, [bar, match])),
      near("the same rhythm with other notes", barGroups(ext, barNumbers(ext).filter((b) => ![bar, match].includes(b)
        && barKey(ext, b, false) === barKey(ext, bar, false) && barKey(ext, b, true) !== barKey(ext, bar, true))))),
    ask: `Which bar of the ${ext.line} has the same notes and rhythm as bar ${bar}?`,
    sentence: `The bar of the ${ext.line} with the same notes and rhythm as bar ${bar} is bar {}.`,
    why: `<b>Bar ${match}</b> matches bar ${bar} note for note, in the same rhythm.`,
  });
}

// The first that holds wins: a match `pitched` or by rhythm alone, else none.
const OPENINGS = [
  { answer: "the same notes and rhythm", pitched: true, said: "opens with exactly the music of bar 1" },
  { answer: "the same rhythm with different notes", pitched: false, said: "keeps the rhythm of bar 1 with new notes" },
  { answer: "different rhythms", said: "opens with a rhythm bar 1 does not have" },
];

function halvesFact(rng, ext) {
  const second = HALF + 1;
  if (barKey(ext, 1, false) === barKey(ext, second, false) && !soundsAlike(ext, 1, second)) return null;
  const opening = OPENINGS.find((o) => o.pitched === undefined || barKey(ext, 1, o.pitched) === barKey(ext, second, o.pitched));
  return {
    topic: "halves",
    group: "repeat",
    ask: `How does bar ${second} of the ${ext.line} compare with bar 1?`,
    sentence: `Bars 1 and ${second} of the ${ext.line} have {}.`,
    answer: opening.answer,
    wrong: OPENINGS.map((o) => o.answer),
    why: `Bar ${second} ${opening.said}: <b>${opening.answer}</b>.`,
  };
}

// --- Notated choices ------------------------------------------------------------

// A bar copied as a choice, played as written: no tuplet, ornament or grace
// note, nothing tied over a bar line, at least two notes, and few enough that
// four choice staves sit side by side.
const MOST_COPIED = 6;
function copyableBars(ext) {
  return barNumbers(ext).filter((b) => {
    const at = indicesWhere(ext.events, (e, i) => ext.barOf[i] === b);
    const evs = at.map((i) => ext.events[i]);
    return evs.length <= MOST_COPIED && evs.filter((e) => !e.rest).length >= 2
      && !(at[0] > 0 && ext.events[at[0] - 1].tieToNext) && !evs[evs.length - 1].tieToNext
      && !evs.some((e) => e.tuplet || e.ornament || e.grace);
  });
}

const barEvents = (ext, b) => ext.events.filter((e, i) => ext.barOf[i] === b)
  .map((e) => ({ note: e.note, duration: e.duration, dots: e.dots, rest: !!e.rest, tieToNext: !!e.tieToNext }));
const barBeams = (ext, b) => sliceBars(ext, b, b).beams;

// A choice may reach one step past the extract's own REACH: the first ledger
// line, where a bar moved to another clef or octave often lands.
const CHOICE_REACH = REACH + 1;
const spread = (evs, clef) => Math.max(...evs.filter((e) => !e.rest).map((e) => Math.abs(M.diatonic(e.note) - N.middleLine(clef))));

// The grade's clef that keeps `evs` closest to the stave, `prefer` winning a
// near tie; null if none keeps them within CHOICE_REACH.
function bestClef(ext, evs, prefer) {
  const score = (clef) => spread(evs, clef) - (clef === prefer ? 1 : 0);
  const near = SCOPE[ext.grade].clefs.filter((clef) => spread(evs, clef) <= CHOICE_REACH);
  return near.length ? near.reduce((a, c) => (score(c) < score(a) ? c : a)) : null;
}

// A note `steps` lines and spaces higher, keeping its departure from the key
// signature; a departure that would need a double sharp or flat is dropped.
function moveSteps(n, steps, sig) {
  const to = M.stepInKey(n, steps, sig);
  const acc = to.accidental + n.accidental - M.keyAccidental(sig, n.letter);
  return Math.abs(acc) > 1 ? to : M.spelled(to.letter, acc, to.octave);
}

const mapNotes = (evs, f) => evs.map((e, k) => (e.rest ? e : Object.assign({}, e, { note: f(e.note, k) })));
const octaveShift = (evs, by) => mapNotes(evs, (n) => M.spelled(n.letter, n.accidental, n.octave + by));
const soundKey = (evs) => evs.map((e) => `${e.duration}.${e.dots}.${e.rest ? "r" : M.spelledToMidi(e.note)}`).join(" ");
const namesOf = (evs) => evs.filter((e) => !e.rest).map((e) => N.noteName(e.note)).join(", ");
const otherSpelling = (n) => M.spellingsOf(M.spelledToMidi(n)).find((s) => s.letter !== n.letter && Math.abs(s.accidental) <= 1);

// Moves one note of a bar like `evs` a step, the same one the same way each time.
function oneStepOff(rng, ext, evs) {
  const k = pick(rng, indicesWhere(evs, (e) => !e.rest));
  const dir = pick(rng, [-1, 1]);
  return (bar) => mapNotes(bar, (n, j) => (j === k ? moveSteps(n, dir, ext.sig) : n));
}

function barStaff(ext, { evs, clef, beams }) {
  const middle = M.fromDiatonic(N.middleLine(clef));
  return N.staffHTML({
    clef,
    keySignature: ext.sig,
    accidentals: "bar",
    beams,
    notes: evs.map((e) => Object.assign({}, e.rest ? middle : e.note, { duration: e.duration, dots: e.dots },
      e.rest ? { rest: true } : {}, e.tieToNext ? { tieToNext: true } : {})),
  });
}

// A part whose choices are bars on a stave, each option { evs, clef, beams }
// with the answer first. An option with no clef that suits it is dropped, as
// is one that sounds like an option before it, so the answer is the only
// choice that sounds as asked. Null when fewer than three choices remain, or when one
// has a note past what the grade reads in its clef: leaving that one out would be a clue.
function notatedFact(rng, ext, { topic, group, options, bar, ask, why }) {
  if (!options[0].clef) return null;
  const heads = ({ evs }) => evs.filter((e) => !e.rest).map((e) => e.note);
  if (options.some((o) => o.clef && !canRead(ext.grade, o.clef, heads(o)))) return null;
  const seen = new Set();
  const kept = options.filter(({ evs, clef }) => {
    const k = soundKey(evs);
    if (!clef || seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  if (kept.length < 3) return null;
  const html = kept.map((o) => barStaff(ext, o));
  return { topic, group, ask, why, answer: html[0], choices: rng.shuffle(html.slice()) };
}

// The same sounds in another clef, perhaps with one note spelled another
// way, beside one that keeps the lines and spaces or shifts the octave, and
// each of those with one note moved.
function sameSoundFact(rng, ext) {
  if (ext.grade < 4) return null;
  const candidates = copyableBars(ext).flatMap((b) => {
    const evs = barEvents(ext, b);
    return SCOPE[ext.grade].clefs.filter((clef) => clef !== ext.clef && spread(evs, clef) <= CHOICE_REACH).map((clef) => ({ b, clef }));
  });
  if (!candidates.length) return null;
  const { b, clef } = pick(rng, candidates);
  const evs = barEvents(ext, b);
  const beams = barBeams(ext, b);
  let answer = evs;
  let respelling = "";
  const respellable = indicesWhere(evs, (e) => !e.rest && otherSpelling(e.note));
  if (respellable.length && rng.bool()) {
    const k = pick(rng, respellable);
    const from = evs[k].note;
    const to = otherSpelling(from);
    answer = mapNotes(evs, (n, j) => (j === k ? to : n));
    respelling = ` ${N.noteName(from)} is written as ${N.noteName(to)}, another name for the same sound.`;
  }
  const shift = N.middleLine(clef) - N.middleLine(ext.clef);
  const octave = [1, -1].map((by) => octaveShift(evs, by)).find((o) => spread(o, clef) <= CHOICE_REACH);
  const keptLines = mapNotes(evs, (n) => moveSteps(n, shift, ext.sig));
  const other = pick(rng, [keptLines, octave].filter(Boolean));
  const stepOff = oneStepOff(rng, ext, evs);
  const version = (whole, step) => { const bar = whole ? other : answer; return { evs: step ? stepOff(bar) : bar, clef, beams }; };
  return notatedFact(rng, ext, {
    topic: "same-sound",
    group: "rewrite-bar",
    bar: b,
    options: crossed(rng, version),
    ask: `Which of these sounds exactly the same as bar ${b} of the ${ext.line}?`,
    why: `Bar ${b} is ${namesOf(evs)}. In the ${clef} clef those pitches lie on other lines and spaces.${respelling}`
      + ` Each other bar sounds different: a note moved, the octave changed, or the ${ext.clef}-clef lines and spaces kept in the ${clef} clef.`,
  });
}

// The bar an octave higher or lower, in whichever clef suits it, beside the
// same pitches or the other octave, and each of those with one note moved.
function octaveFact(rng, ext) {
  if (ext.grade < 4) return null;
  const dir = pick(rng, [-1, 1]);
  const others = (evs) => [evs, octaveShift(evs, -dir)].filter((bar) => bestClef(ext, bar));
  const bars = copyableBars(ext).filter((b) => bestClef(ext, octaveShift(barEvents(ext, b), dir)) && others(barEvents(ext, b)).length);
  if (!bars.length) return null;
  const b = pick(rng, bars);
  const evs = barEvents(ext, b);
  const beams = barBeams(ext, b);
  const answer = octaveShift(evs, dir);
  const clef = bestClef(ext, answer, pick(rng, SCOPE[ext.grade].clefs));
  const other = pick(rng, others(evs));
  const stepOff = oneStepOff(rng, ext, evs);
  const version = (whole, step) => {
    const bar = whole ? other : answer;
    return { evs: step ? stepOff(bar) : bar, clef: whole ? bestClef(ext, other, clef) : clef, beams };
  };
  const way = dir < 0 ? "lower" : "higher";
  return notatedFact(rng, ext, {
    topic: "octave",
    group: "rewrite-bar",
    bar: b,
    options: crossed(rng, version),
    ask: `Which of these is bar ${b} of the ${ext.line} written an octave ${way}?`,
    why: `Bar ${b} is ${namesOf(evs)}. Every note keeps its letter name and moves ${dir < 0 ? "down" : "up"} an octave:`
      + ` <b>${namesOf(answer)}</b>.`,
  });
}

const DOUBLED = { 32: "16", 16: "8", 8: "q", q: "h", h: "w", w: "breve" };
const HALVED = Object.fromEntries(Object.entries(DOUBLED).map(([a, b]) => [b, a]));
// `beatDen` gives the denominator of the metre the scaled bar would be
// written in, which decides how its notes are beamed.
const SCALINGS = [
  { word: "doubled", table: DOUBLED, beatDen: (d) => d / 2 },
  { word: "halved", table: HALVED, beatDen: (d) => d * 2 },
];

const valueChange = (from, to) => `${aOrAn(RM.valueName(from))} ${RM.valueName(from)} becomes ${aOrAn(RM.valueName(to))} ${RM.valueName(to)}`;

// The rhythm at twice or half its note values, beside the other scaling or the
// bar as written, and each of those with two values swapped. Irregular
// metres are left out: their bars group in twos and threes that beat-by-beat
// beaming would not show.
function scaledRhythmFact(rng, ext) {
  if (ext.grade < 4) return null;
  const m = RM.metre(ext.timeSignature);
  if (m.quaverGroups) return null;
  const scaling = pick(rng, SCALINGS);
  const other = SCALINGS.find((s) => s !== scaling);
  const { noteValues, rests } = SCOPE[ext.grade];
  const inScope = (e) => (e.rest ? rests : noteValues).includes(RM.valueName(e));
  const scale = (evs, s) => {
    const out = evs.map((e) => Object.assign({}, e, { duration: s.table[e.duration] }));
    return out.every((e) => e.duration && inScope(e)) ? out : null;
  };
  const bars = copyableBars(ext).filter((b) => scale(barEvents(ext, b), scaling));
  if (!bars.length) return null;
  const b = pick(rng, bars);
  const evs = barEvents(ext, b);
  const answer = scale(evs, scaling);
  const right = { bar: answer, by: scaling };
  const asWritten = { bar: evs, by: null };
  const scaledOther = scale(evs, other);
  const wrongScale = scaledOther && { bar: scaledOther, by: other };
  const option = ({ bar, by }) => ({
    evs: bar,
    clef: ext.clef,
    beams: bar === evs ? barBeams(ext, b) : RM.beamsIn(bar, `${m.num}/${by ? by.beatDen(m.den) : m.den}`),
  });
  const whole = wrongScale && rng.bool() ? wrongScale : asWritten;
  const metreOf = ({ by }) => `${m.num}/${by ? by.beatDen(m.den) : m.den}`;
  const [forRight, forWhole] = [right, whole].map((v) => RM.evenSwaps(v.bar, metreOf(v)).filter((swap) => RM.swapValues(v.bar, swap).every(inScope)));
  const swaps = forRight.filter((swap) => forWhole.some((other) => String(other) === String(swap)));
  const swap = swaps.length ? pick(rng, swaps) : null;
  // A bar of equal values has none to swap, so only the scalings are offered.
  const options = (!swap ? [right, asWritten, wrongScale].filter(Boolean)
    : crossed(rng, (first, second) => { const { bar, by } = first ? whole : right; return { bar: second ? RM.swapValues(bar, swap) : bar, by }; })).map(option);
  const changes = [...new Map(evs.map((e, k) => [RM.valueName(e), valueChange(e, answer[k])])).values()];
  return notatedFact(rng, ext, {
    topic: "scaled-rhythm",
    bar: b,
    group: "scaled-rhythm",
    options,
    ask: `Which of these is bar ${b} of the ${ext.line} with every note value ${scaling.word}, the pitches staying the same?`,
    why: `With every value ${scaling.word}, ${M.andList(changes)}, and the notes keep their order and pitches.`,
  });
}

// The phrase, cadence and halves facts read the phrase engine's plan, which
// only a composed extract has.
const planned = (build) => (rng, ext) => (ext.harmony ? build(rng, ext) : null);

const BUILDERS = [
  keyFact, scaleFact, timeFact,
  (rng, ext) => termFact(rng, ext, "tempo"),
  (rng, ext) => termFact(rng, ext, "dynamic"),
  nameFact, degreeFact, intervalFact, handsIntervalFact, curveFact,
  (rng, ext) => signFacts(rng, ext, ext.features.articulation, "articulation"),
  (rng, ext) => signFacts(rng, ext, ext.features.hairpin, "hairpin"),
  ornamentFact, valueFact, worthFact,
  (rng, ext) => extremeFacts(rng, ext, "highest"),
  (rng, ext) => extremeFacts(rng, ext, "lowest"),
  sameRhythmFact, countPitchFact, valuesFact, intervalCountFact,
  instrumentFact, handFact, rangeFact, suitedFact,
  planned(phraseFact), planned(cadenceFact), repeatFact, planned(halvesFact),
  sameSoundFact, octaveFact, scaledRhythmFact,
];

// --- Formats ------------------------------------------------------------------

const FORMATS = {
  pick: (f) => !!f.ask && !f.number,
  number: (f) => !!f.number,
  complete: (f) => !!f.sentence,
  trueFalse: (f) => !!f.sentence,
};

const BLANK = "…";

function fill(sentence, value) {
  const out = sentence.replace("{a}", value === BLANK ? value : `${aOrAn(value)} ${value}`).replace("{}", value);
  return value === BLANK ? out.replace(`${BLANK}.`, BLANK) : out;
}

// A statement without the terms, notes, keys and bars that would match it to too few
// others. The bars a curve joins, a cadence closes or a hand plays in are kept, as
// they can settle the answer, and so is the bar another is like: the bars most often
// like bar 7 are not those most often like bar 2.
const template = (sentence) => sentence.replace(/<i>.*?<\/i>/g, "").replace(/(first|second|third|last) note of bar \d+/gi, "note")
  .replace(/ (in|under) bar \d+/g, "").replace(/\b[A-G][♯♭♮𝄪𝄫]?(?=[ ,])( (major|minor))?/gu, "");

// --- Wrong answers --------------------------------------------------------------

// A wrong choice, or a false claim, is the right answer to the same question about
// another extract, and a question for which two of these agree is not asked. Each of
// the answers offered is then as likely as the rest to be the one that is right here,
// so neither remembering what is usually right nor comparing them tells which it is.

// How many other extracts there are, of each kind and source, and the most read for
// one question.
const OTHERS = 400;
const MOST_READ = 200;

const others = new Map();
let othersFrom = null;

// What `build` asks of the i-th other extract like `ext`, as [{ question, answer,
// label }]. The set says when its music is real, so real and composed are kept apart.
function askedOf({ grade, kind, excerpt }, i, build) {
  if (othersFrom !== excerpts.version()) {
    others.clear();
    sizes.clear();
    othersFrom = excerpts.version();
  }
  const id = `${grade}|${kind}|${excerpt ? "real" : "composed"}|${i}`;
  if (!others.has(id)) {
    const ext = drawExtract(rngApi.create(id), grade, kind, !!excerpt);
    // The accompaniment's events are large, and no fact reads them.
    if (ext.harmony) ext.harmony = { cadence: ext.harmony.cadence, chords: ext.harmony.chords };
    others.set(id, { ext, asked: new Map() });
  }
  const { ext, asked } = others.get(id);
  if (!asked.has(build)) {
    const facts = factsFrom(rngApi.create(`${id}|${BUILDERS.indexOf(build)}`), ext, build);
    asked.set(build, facts.map((f) => ({ question: template(f.sentence), answer: f.answer, label: ext.label })));
  }
  return asked.get(build);
}

const MOST_CHOICES = 4;
const SURVEYED = 100;
const ENOUGH = 12;
// An answer rarer than this is not counted on to fill a list.
const COMMON = 0.05;
const sizes = new Map();

// How many choices to offer: no more than the answers a question often has, as some
// have two or three. It depends on the question and never on the answer.
function listSize(ext, fact) {
  const question = template(fact.sentence);
  const id = `${ext.grade}|${ext.kind}|${!!ext.excerpt}|${question}`;
  const key = fact.key || String;
  const most = Math.min(fact.most || MOST_CHOICES, new Set([fact.answer, ...fact.wrong].map(key)).size);
  if (!sizes.has(id)) {
    const answers = range(0, SURVEYED - 1).flatMap((i) => askedOf(ext, i, fact.build).filter((f) => f.question === question).map((f) => key(f.answer)));
    const common = [...new Set(answers)].filter((a) => answers.filter((x) => x === a).length >= COMMON * answers.length);
    sizes.set(id, answers.length < ENOUGH ? Infinity : common.length);
  }
  return Math.min(most, sizes.get(id));
}

// `count` answers to a fact's question from other extracts, or null.
function answersElsewhere(rng, ext, fact, count) {
  const question = template(fact.sentence);
  const out = [];
  for (let k = 0; k < MOST_READ; k++) {
    const like = askedOf(ext, rng.int(0, OTHERS - 1), fact.build).find((f) => f.question === question && (!fact.among || f.label === fact.among));
    if (like) out.push(like.answer);
    if (out.length === count) return out;
  }
  return null;
}

// Judged on the whole list, so that being close favours none of its answers.
function isClose({ sizeOf }, list) {
  if (!sizeOf) return true;
  const sizes = list.map(sizeOf);
  return Math.max(...sizes) - Math.min(...sizes) <= WIDEST;
}

// A fact's answer then `count` others, all different, that `suit` it, or null. The
// more it takes, the more often two agree, so more draws are made. Each after the
// first leans a little toward the common answers. A slot for a number, of which a set
// may need five, gets NUMBER_TRIES.
const NUMBER_TRIES = 5;
// How far apart the answers to a fact with a `sizeOf` may be. More tries for one would make
// an answer that few others are near, such as an octave, usually right when offered.
const WIDEST = 4;
function drawnList(rng, ext, fact, format, count, suit) {
  const key = fact.key || String;
  const tries = format === "number" ? NUMBER_TRIES : Math.max(1, count - 1);
  for (let i = 0; i < tries; i++) {
    const drawn = answersElsewhere(rng, ext, fact, count);
    if (!drawn) return null;
    const list = [fact.answer, ...drawn];
    if (new Set(list.map(key)).size === list.length && suit(drawn) && isClose(fact, list)) return list;
  }
  return null;
}

// What a fact offers in a format: the false claim of a statement, or the list to
// pick from. Null when it can't be asked fairly.
function offered(rng, ext, fact, format) {
  const from = (allowed) => (drawn) => drawn.every((a) => allowed.includes(a));
  if (format === "trueFalse") {
    const list = drawnList(rng, ext, fact, format, 1, from(fact.untrue || fact.choices || fact.wrong));
    return list && list[1];
  }
  if (fact.choices) return fact.choices;
  const count = fact.count || listSize(ext, fact) - 1;
  if (count < 1) return null;
  const drawn = drawnList(rng, ext, fact, format, count, fact.arrange ? () => true : from(fact.wrong));
  const list = drawn && fact.arrange ? fact.arrange(drawn) : drawn;
  return list && rng.shuffle(list);
}

function asPart(rng, ext, { fact, format, offer }) {
  const base = { kind: fact.topic, format, explanation: fact.why, ...(fact.about ? { about: fact.about } : {}) };
  const shown = (rings) => (rings ? { rings: placed(rings, (spot) => printedAt(ext, spot)) } : {});
  if (format === "trueFalse") {
    const truth = rng.bool();
    const claim = truth ? fact.answer : offer;
    const against = !truth && fact.against ? fact.against(claim) : { rings: fact.rings, why: "" };
    return Object.assign(base, shown(against.rings), { explanation: against.why + fact.why, claim, prompt: `True or false? ${fill(fact.sentence, claim)}`, choices: ["True", "False"], answer: truth ? "True" : "False" });
  }
  const prompt = format === "complete" ? `Complete the sentence: ${fill(fact.sentence, BLANK)}` : fact.ask;
  return Object.assign(base, shown(fact.rings), { prompt, choices: offer, answer: fact.answer });
}

const factsFrom = (rng, ext, build) => [].concat(build(rng, ext) || []).map((f) => Object.assign(f, { build }));

const noteOf = (spot) => spot.slice(0, 2).join();
// What a fact asks of notes that stay the same to look at: [quality, their spots].
function soughtBy(ext, { marked, noteAt, valueAt }) {
  if (marked) return ["interval", marked.map(([line, i]) => [line === ext ? 0 : 1, i])];
  if (noteAt !== undefined) return ["pitch", [[0, noteAt]]];
  return valueAt === undefined ? null : ["value", [[0, valueAt]]];
}

// Whether the answer to one chosen part, once shown on the score, gives away another's.
function givesAway(ext, { fact, format, offer }, other) {
  const { reveals } = format === "trueFalse" && fact.against ? fact.against(offer) : fact;
  const sought = soughtBy(ext, other.fact);
  if (!reveals || !sought || !reveals[sought[0]]) return false;
  const wanted = sought[1].map(noteOf);
  return reveals[sought[0]].some((group) => wanted.every((id) => group.map(noteOf).includes(id)));
}

// One fact per format slot, the scarcest formats filled first. A set never
// asks two facts on one topic, stars more than one pair of notes, names the key in
// one part and asks for it in another, or shows in one part the answer to a later one. Null when this extract
// cannot fill every slot.
function chooseParts(rng, ext) {
  const facts = rng.shuffle(BUILDERS.flatMap((b) => factsFrom(rng, ext, b)));
  const slots = SECTION[ext.grade].formats;
  const chosen = new Array(slots.length).fill(null);
  const taken = () => chosen.filter(Boolean).map((c) => c.fact);
  const group = (f) => f.group || f.topic;
  const fits = (f) => taken().every((c) => group(c) !== group(f) && !(c.marked && f.marked) && (f.noteAt === undefined || c.noteAt !== f.noteAt)
    && !(c.asksKey && f.namesKey) && !(c.namesKey && f.asksKey));
  // Wrong answers are drawn with an rng of their own, so that how many draws it
  // takes leaves the rest of the set alone.
  const othersRng = rngApi.create(String(rng.next()));
  const claims = new Map();
  const lists = new Map();
  // Each fact is tried once in a format: trying again would lean to common answers.
  const offerOf = (f, format) => {
    const offers = format === "trueFalse" ? claims : lists;
    if (!offers.has(f)) offers.set(f, offered(othersRng, ext, f, format));
    return offers.get(f);
  };
  const isHidden = (f, i) => {
    const part = { fact: f, format: slots[i], offer: offerOf(f, slots[i]) };
    return chosen.every((c, j) => !c || !(j < i ? givesAway(ext, c, part) : givesAway(ext, part, c)));
  };
  const place = (f, i) => { chosen[i] = { fact: f, format: slots[i], offer: offerOf(f, slots[i]) }; };
  const needs = EXTRACT_KINDS[ext.kind].needs;
  if (needs) {
    const options = facts.filter((f) => f.topic === needs).flatMap((f) => slots.map((s, i) => [f, i]).filter(([, i]) => FORMATS[slots[i]](f)));
    if (!options.length) return null;
    place(...pick(rng, options));
  }
  for (const format of ["number", "pick", "trueFalse", "complete"]) {
    for (let i = 0; i < slots.length; i++) {
      if (slots[i] !== format || chosen[i]) continue;
      const f = facts.find((x) => FORMATS[format](x) && fits(x) && offerOf(x, format) && isHidden(x, i));
      if (!f) return null;
      place(f, i);
    }
  }
  return chosen;
}

// Whether a set of real music has a mark to ask about.
const hasMark = ({ curve, articulation, hairpin, ornament, opening }) => !!(curve || articulation || hairpin || ornament || opening.dynamic);

const suited = new Map();
let suitedFrom = null;
/** The real pieces that give a brief what a composed extract would: its key, clef and metre, and a mark to read. */
function realFor(grade, kind, brief) {
  if (brief.hasCadence) return [];
  if (suitedFrom !== excerpts.version()) { suited.clear(); suitedFrom = excerpts.version(); }
  const id = [grade, kind, brief.key, brief.mode, brief.clef, brief.timeSignature, brief.player && brief.player.inst.name].join("|");
  if (!suited.has(id)) {
    suited.set(id, real.fitting(grade, kind, brief).map((c) => c.ex).filter((piece) => {
      const ext = realExtract(rngApi.create(id), grade, kind, { piece, brief });
      return ext && hasMark(ext.features);
    }));
  }
  return suited.get(id);
}

const realBrief = (rng, grade, kind) => drawUntil(() => briefFor(rng, grade, kind), (brief) => realFor(grade, kind, brief).length > 0);

// An extract for a brief of its own, of real music or composed.
function drawExtract(rng, grade, kind, fromReal) {
  if (!fromReal) return drawUntil(() => buildExtract(rng, grade, kind, briefFor(rng, grade, kind)), Boolean);
  const brief = realBrief(rng, grade, kind);
  return realExtract(rng, grade, kind, { piece: pick(rng, realFor(grade, kind, brief)), brief });
}

function extractQuestion(rng, grade) {
  const section = SECTION[grade];
  // Chosen once, as some kinds of extract fill a set less often than others.
  const kind = pick(rng, section.kinds);
  let brief, piece;
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    // Kept for the same reason: the easiest to fill would otherwise be met most, and its answers learnt.
    if (attempt % TRIES_AT_A_BRIEF === 0) {
      // A passage's brief names an instrument, and nearly all the real ones are for strings.
      const isForReal = kind !== "passage" && real.candidates(grade, kind).length > 0 && rng.bool(FOR_REAL[grade]);
      brief = isForReal ? realBrief(rng, grade, kind) : briefFor(rng, grade, kind);
      const pieces = isForReal || rng.bool(REAL_SHARE[grade]) ? realFor(grade, kind, brief) : [];
      piece = pieces.length ? pick(rng, pieces) : null;
    }
    const ext = piece ? realExtract(rng, grade, kind, { piece, brief }) : buildExtract(rng, grade, kind, brief);
    if (!ext) continue;
    const chosen = chooseParts(rng, ext);
    if (!chosen) continue;
    const withMarks = chosen.find((c) => c.fact.marked);
    const specs = systems(ext, withMarks ? withMarks.fact.marked : []);
    const parts = chosen.map((c) => asPart(rng, ext, c));
    const text = `${EXTRACT_KINDS[ext.kind].intro(ext)} then answer the questions about it.`;
    const described = specs.map((spec, k) => `Bars ${k * HALF + 1} to ${(k + 1) * HALF}: ${N.describe(spec)}`);
    return {
      prompt: text + specs.map(staffBlock).join(""),
      a11yText: [N.plainText(text)].concat(described).join(" "),
      extract: { parts, credit: ext.credit },
      audio: soundOf(ext),
      meta: { type: "extract", about: parts.flatMap((p) => p.about || []), key: ext.key, mode: ext.mode, kind: ext.kind, ...(ext.excerpt ? { excerpt: ext.excerpt.id } : {}) },
    };
  }
  throw new Error(`No Grade ${grade} extract set in ${MAX_ATTEMPTS} tries`);
}

const api = { extractQuestion, SECTION };

export default api;
