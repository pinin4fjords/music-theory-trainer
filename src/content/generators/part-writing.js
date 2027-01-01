// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* content/generators/part-writing.js - question generators for writing chords in
 * four parts above a bass (Grade 6).
 *
 * The harmony is what the grade asks learners to write: triads in any position and the
 * cadential 6/4. An answer is marked on the rules of voice-leading.js, so any setting
 * that keeps them is right.
 *
 * Each takes the seeded rng and returns a fresh Question (see core/validate.js).
 */
import M from "../../music.js";
import RM from "../../rhythm-model.js";
import VL from "../../voice-leading.js";
import partCheck from "../../part-check.js";
import audio from "../../audio.js";
import staffSound from "../../staff-sound.js";
import helpers from "../helpers.js";
import gradeScope from "../grade-scope.js";
import chordsInKey from "../chords-in-key.js";
import fourParts from "../four-parts.js";
import partLayout from "../../part-layout.js";
import ringing from "../rings.js";

const { pick, asked, noteList, staffBlock, withNotes } = helpers;
const { pickScopeKey, keyLabel } = gradeScope;
const { figureFor, figureText } = chordsInKey;
const { chordOf, setChords, inPart } = fourParts;
const { inVoices, inSystems, barsPerLine, PLACES } = partLayout;

const numerals = (chords) => chords.map((c) => c.roman).join(" - ");
const soundOf = (spec, style = "voices") => () => audio.events(staffSound.soundOf(spec, partLayout.PLAYERS[style]));

// --- Writing ----------------------------------------------------------------

// Five chords in 4/4, as degree and inversion: four minims and a semibreve. A cadential
// 6/4 comes on the first beat of a bar.
const MAJOR_ONLY = [[[1, 0], [3, 0], [4, 0], [5, 0], [1, 0]]];
const PASSAGES = [
  [[1, 0], [6, 0], [2, 1], [5, 0], [1, 0]],
  [[1, 0], [4, 0], [1, 2], [5, 0], [1, 0]],
  [[1, 0], [2, 1], [1, 2], [5, 0], [1, 0]],
  [[1, 0], [5, 1], [1, 0], [4, 0], [5, 0]],
  [[1, 0], [7, 1], [1, 1], [4, 0], [5, 0]],
  [[1, 0], [6, 0], [4, 0], [5, 0], [6, 0]],
  [[1, 0], [5, 0], [6, 0], [2, 1], [5, 0]],
];
const passagesIn = (mode) => (mode === "major" ? PASSAGES.concat(MAJOR_ONLY) : PASSAGES);
const joinsIn = (mode) => passagesIn(mode).flatMap((degrees) => degrees.slice(1).map((d, i) => [degrees[i], d]));

// Four bars, as an opening of two and a close of two. A chord is its degree, its inversion as a
// letter from b, and its length, as "5b:h", with " | " between bars. A 6/4 is a cadential one, on a stronger
// beat than its V, or passes by step between I and Ib. The last chord of the opening has to lead on
// to the first of the close.
const WHOLES = [
  { timeSignature: "4/4",
    openings: ["1:h 5b:h | 1:h 4:h", "1:h 6:h | 4:h 2b:h", "1:q 5c:q 1b:h | 4:h 1:h", "1:h 5:h | 6:h 4:h", "1:q 7b:q 1b:h | 4:h 1:h", "1:h 5b:q 1:q | 4:h 1b:h", "1:h 1b:h | 4:h 2b:h"],
    closes: ["2b:h 5:h | 1:w", "1c:h 5:h | 1:w", "2b:h 1c:q 5:q | 1:w", "4:h 1c:q 5:q | 1:w", "6:q 4:q 5:h | 1:w", "6:q 2b:q 5:h | 1:w", "6:h 4:h | 1:w", "6:h 2b:h | 5:w", "1b:h 4:h | 5:w"] },
  { timeSignature: "3/4",
    openings: ["1:h 5b:q | 1:h 4:q", "1:q 5c:q 1b:q | 4:h.", "1:h 6:q | 4:h 2b:q", "1:q 7b:q 1b:q | 4:h 1:q", "1:h 5:q | 6:h 4:q", "1:h 1b:q | 4:h 2b:q"],
    closes: ["2b:h 5:q | 1:h.", "1c:h 5:q | 1:h.", "6:q 2b:q 5:q | 1:h.", "6:q 4:q 5:q | 1:h.", "6:h 4:q | 1:h.", "6:h 2b:q | 5:h.", "1b:h 4:q | 5:h."] },
];
const MAJOR_WHOLES = { "4/4": ["1:h 3:h | 4:h 1:h"], "3/4": ["1:h 3:q | 4:h 1:q"] };
const LEADS_TO = { "1": ["2b", "4", "6"], "1b": ["2b", "4"], "2b": ["1c", "5"], "4": ["1b", "1c", "2b"] };

const readHalf = (text) => text.replace(" | ", " ").split(" ").map((x) => {
  const [name, length] = x.split(":");
  return { name, length };
});
function asWhole(timeSignature, list) {
  const lengths = list.map(({ length }) => length);
  return {
    timeSignature,
    degrees: list.map(({ name }) => [Number(name[0]), M.POSITION_LETTER.indexOf(name.slice(1))]),
    lengths,
    barlines: RM.expectedBarlines({ timeSignature, events: lengths.map(RM.parseValue) }),
  };
}
/** Every four-bar bass there is in `mode`, by its time signature. */
const wholesIn = (mode) => WHOLES.map(({ timeSignature, openings, closes }) =>
  openings.concat(mode === "major" ? MAJOR_WHOLES[timeSignature] : []).map(readHalf).flatMap((opening) => closes.map(readHalf)
    .filter(([first]) => LEADS_TO[opening[opening.length - 1].name].includes(first.name))
    .map((close) => asWhole(timeSignature, [...opening, ...close]))));

const isSixFour = (c) => c.degree === 1 && c.inversion === 2;
// The figures under each chord. The 5/3 a 6/4 falls to is written out.
function figuresOf(home, chords) {
  const sig = M.keySignature(home.key, home.mode);
  return chords.map((c, i) => {
    const figures = figureFor(c.notes, c.inversion, sig);
    return i && isSixFour(chords[i - 1]) ? ["5", figures[0] || "3"] : figures;
  });
}

// How often a bass leaps by more than a 6th, or twice the same way to span a 7th or more.
const SIXTH = 5;
const awkwardLeaps = (bass) => bass.slice(1).filter((n, i) => {
  const [move, before] = [VL.steps(bass[i], n), i ? VL.steps(bass[i - 1], bass[i]) : 0];
  const isSprawl = move * before > 0 && Math.min(Math.abs(move), Math.abs(before)) > 1 && Math.abs(move + before) > SIXTH;
  return Math.abs(move) > SIXTH || isSprawl;
}).length;

// A setting to show as a model: the one with least to advise against, of the first few.
const MODEL_TRIES = 12;
function modelSetting(rng, chords, { style = "voices", bass = undefined } = {}) {
  const { profile } = VL.STYLES[style];
  let best = null;
  for (let i = 0; i < MODEL_TRIES && !(best && !best.faults); i++) {
    const set = setChords(rng, chords, { style, bass });
    const faults = VL.diagnose(set.map((notes, k) => ({ notes, chord: chords[k] })), { profile }).length + awkwardLeaps(set.map(([low]) => low));
    if (!best || faults < best.faults) best = { set, faults };
  }
  return best.set;
}


function writingQuestion(rng, home, chords, { given = 0, lengths, extra = {}, styles = ["voices"], ask }) {
  const set = modelSetting(rng, chords, { style: styles[0] });
  const bass = set.map(([low]) => low);
  const models = [{ style: styles[0], set }, ...styles.slice(1).map((style) => ({ style, set: modelSetting(rng, chords, { style, bass }) }))];
  const k = keyLabel(home);
  const figures = figuresOf(home, chords);
  const start = set.map((notes, i) => (i < given ? notes : [notes[0], null, null, null]));
  const { barlines = [] } = /** @type {{ barlines?: number[] }} */ (extra);
  const shown = (model) => (styles.length > 1 ? `<p><b>For ${model.style}</b></p>` : "")
    + inSystems(home, model.set, lengths, { ...extra, style: model.style, figures, texts: chords.map((c) => c.roman) }, barsPerLine(barlines)).map(({ spec }) => staffBlock(spec)).join("");
  const figureWords = figures.map((f, i) => `${barlines.includes(i - 1) ? "bar line, " : ""}${M.spelledNoteName(set[i][0])}${f.length ? ` figured ${figureText(f)}` : ""}`).join(", ");
  const spec = { check: "parts", chords, given, ...(barlines.length && { barlines }) };
  return {
    prompt: ask(k),
    a11yText: M.spokenAccidentals(`${helpers.plain(ask(k))} The bass is ${figureWords}.${given ? ` The first chord, from the bass up, is ${set[0].map(M.spelledNoteName).join(", ")}.` : ""}`),
    choices: ["Correct", "Not yet"],
    answer: "Correct",
    explanation: `${chords.length > 1 ? `The chords are <b>${numerals(chords)}</b>` : `The chord is <b>${chords[0].roman}</b>, ${noteList(chords[0].notes)}`}. ${styles.length > 1 ? "Here is a good answer of each kind, out of many:" : "This is one good answer of many:"}${models.map(shown).join("")}`,
    audio: soundOf(inVoices(home, start, lengths, { style: styles[0] }), styles[0]),
    meta: home,
    buildTask: {
      check: spec,
      clef: "treble",
      parts: { home, chords: start, given, lengths, extra: { ...extra, figures }, styles, label: `Four-part writing in ${k}` },
      pianoRange: { from: 48, to: 84 },
      playLabel: chords.length > 1 ? "Hear your chords" : "Hear your chord",
      playAttempt: (answer) => soundOf(inVoices(home, answer.chords, lengths, { style: answer.style }), answer.style)(),
      answerText: `any that keeps the rules for ${chords.length > 1 ? numerals(chords) : `${chords[0].roman}, ${noteList(chords[0].notes)}`}`,
    },
  };
}

function chordQuestion(rng) {
  const home = pickScopeKey(rng, 6);
  const degree = rng.int(1, 7);
  // A diminished triad is seldom set in root position.
  const isDiminished = degree === 7 || (degree === 2 && home.mode === "minor");
  const chord = chordOf(home.key, home.mode, degree, isDiminished ? 1 : rng.int(0, 2));
  return writingQuestion(rng, { key: home.key, mode: home.mode }, [chord], {
    lengths: ["w"],
    ask: (k) => `In <b>${k}</b>, write the chord this bass note calls for, in four parts. Add the <b>tenor</b>, <b>alto</b> and <b>soprano</b>.`,
  });
}

const chordsFor = ({ key, mode }, degrees) => degrees.map(([degree, inversion]) => chordOf(key, mode, degree, inversion));

function joinQuestion(rng) {
  const { key, mode } = pickScopeKey(rng, 6);
  return writingQuestion(rng, { key, mode }, chordsFor({ key, mode }, pick(rng, joinsIn(mode))), {
    given: 1,
    lengths: ["h", "h"],
    ask: (k) => `In <b>${k}</b>, write the second chord in four parts, so that it follows well from the first.`,
  });
}

function shortPassage(rng, options) {
  const { key, mode } = pickScopeKey(rng, 6);
  return writingQuestion(rng, { key, mode }, chordsFor({ key, mode }, pick(rng, passagesIn(mode))), {
    given: 1,
    lengths: ["h", "h", "h", "h", "w"],
    extra: { timeSignature: "4/4", barlines: [1, 3], endBar: "final" },
    ...options,
  });
}

const passageQuestion = (rng) => shortPassage(rng, {
  ask: (k) => `In <b>${k}</b>, complete this in four parts, following the figures. The first chord is given.`,
});

const keyboardQuestion = (rng) => shortPassage(rng, {
  styles: ["keyboard"],
  ask: (k) => `In <b>${k}</b>, complete this <b>for keyboard</b>, following the figures. The left hand has the bass. Write three notes for the right hand over each bass note, no more than an octave from lowest to highest. The first chord is given.`,
});

function wholeQuestion(rng) {
  const { key, mode } = pickScopeKey(rng, 6);
  const { timeSignature, degrees, lengths, barlines } = pick(rng, pick(rng, wholesIn(mode)));
  return writingQuestion(rng, { key, mode }, chordsFor({ key, mode }, degrees), {
    lengths,
    extra: { timeSignature, barlines, endBar: "final" },
    styles: ["voices", "keyboard"],
    ask: (k) => `In <b>${k}</b>, write chords in four parts above this bass, following the figures. Write for <b>voices</b> or for <b>keyboard</b>, whichever you like. A bass note with no figures has a 5/3 chord.`,
  });
}

// --- Finding a fault ----------------------------------------------------------

const FAULTS = {
  "parallel-fifths": { name: "Two parts move in parallel 5ths", check: "Find each perfect 5th in the first chord, and see whether the same two parts have another in the second." },
  "parallel-octaves": { name: "Two parts move in parallel octaves", check: "Find the parts that share a letter in the first chord, and see whether they share one again in the second." },
  "doubled-leading-note": { name: "The leading note is doubled", check: "Only one part has the leading note." },
  "unresolved-leading-note": { name: "The leading note does not rise to the tonic", check: "The part with the leading note does go up to the tonic." },
  spacing: { name: "Two upper parts are more than an octave apart", check: "Soprano and alto, and alto and tenor, are all within an octave." },
  crossing: { name: "Two parts cross", check: "In each chord, every part is above the one below it." },
  "augmented-leap": { name: "A part moves by an augmented 2nd", check: "No part moves between the 6th degree and the raised 7th." },
};
const EITHER_WAY = ["parallel-fifths", "parallel-octaves", "spacing", "crossing"];
const FROM_V = [...EITHER_WAY, "unresolved-leading-note"];
const TO_V = [...EITHER_WAY, "doubled-leading-note"];
// Pairs of chords, and the faults each can have in a major and a minor key, so that every
// choice offered might be the answer. An augmented 2nd needs the 6th and raised 7th of a
// minor key, and its supertonic triad has no perfect 5th to move from.
const PAIRS = [
  { degrees: [[5, 0], [1, 0]], major: FROM_V, minor: FROM_V },
  { degrees: [[5, 1], [1, 0]], major: EITHER_WAY, minor: EITHER_WAY },
  { degrees: [[5, 0], [6, 0]], major: FROM_V, minor: FROM_V },
  { degrees: [[4, 0], [5, 0]], major: TO_V, minor: [...TO_V, "augmented-leap"] },
  { degrees: [[2, 1], [5, 0]], major: TO_V, minor: [...TO_V.slice(1), "augmented-leap"] },
  { degrees: [[1, 0], [5, 0]], major: TO_V, minor: TO_V },
];

// Weaknesses that a learner could fairly take for one of the faults offered.
const isArguable = (rule) => (d) => ["exposed", "leading-note-falls"].includes(d.rule) || (d.rule === "overlap" && rule !== "crossing");

// Whether a fault is what its choice says: parallel motion, or a 2nd and not a 4th.
function isAsNamed({ rule, parts }, set) {
  const [from, to] = set;
  const moves = parts.map((i) => VL.steps(from[i], to[i]));
  if (rule === "augmented-leap") return Math.abs(moves[0]) === 1;
  return !rule.startsWith("parallel") || moves[0] * moves[1] > 0;
}

// A setting of the pair whose only fault is `rule`, or null. One chord is well set and
// every setting of the other is tried in turn.
function withFault(rng, chords, rule) {
  const at = rng.int(0, 1);
  const good = setChords(rng, chords);
  const chord = chords[at];
  const [tenors, altos, sopranos] = [1, 2, 3].map((part) => rng.shuffle(chord.notes.flatMap((n) => inPart(n, part))));
  for (const tenor of tenors) {
    for (const alto of altos) {
      for (const soprano of sopranos) {
        const notes = [good[at][0], tenor, alto, soprano];
        // Most settings fail by themselves, which is far quicker to find than the moves.
        if (VL.errorsIn(VL.diagnose([{ notes, chord }])).some((d) => d.rule !== rule)) continue;
        const set = good.map((other, i) => (i === at ? notes : other));
        const found = VL.diagnose(set.map((each, i) => ({ notes: each, chord: chords[i] })));
        const errors = VL.errorsIn(found);
        if (errors.length === 1 && errors[0].rule === rule && isAsNamed(errors[0], set) && !found.some(isArguable(rule))) return { set, fault: errors[0] };
      }
    }
  }
  return null;
}

/** Each pair of chords, with the [mode, rule] of every fault it may be asked with. */
const faultCases = () => PAIRS.map((pair) => ({ degrees: pair.degrees, rules: ["major", "minor"].flatMap((mode) => pair[mode].map((rule) => [mode, rule])) }));

const TRIES = 150;
function faultQuestion(rng) {
  const { mode } = pickScopeKey(rng, 6);
  const pair = pick(rng, PAIRS);
  const offered = rng.shuffle(pair[mode]).slice(0, 4);
  // The rule is settled first and only the key redrawn, so that no fault is rarer for being harder to set.
  const rule = pick(rng, offered);
  for (let i = 0; i < TRIES; i++) {
    const { key } = pickScopeKey(rng, 6, { majorOnly: mode === "major", minorOnly: mode === "minor" });
    const home = { key, mode };
    const chords = chordsFor(home, pair.degrees);
    const made = withFault(rng, chords, rule);
    if (made) return askFault(home, chords, made, { offered, rule, mended: modelSetting(rng, chords) });
  }
  throw new Error(`No setting with the fault ${rule}`);
}

// Two parts are ringed together in each chord, and one part from a chord to the next.
function faultRings({ rule, parts, at }) {
  const place = (part, column) => ringing.on(column, PLACES.voices[part]);
  const groups = parts.length > 1 ? at.map((column) => parts.map((part) => place(part, column))) : [at.map((column) => place(parts[0], column))];
  return ringing.ringed(ringing.found(FAULTS[rule].name, groups));
}

function askFault(home, chords, { set, fault }, { offered, rule, mended }) {
  const drawn = (setting) => inVoices(home, setting, ["h", "h"], { texts: chords.map((c) => c.roman) });
  const byName = new Map(offered.map((r) => [FAULTS[r].name, r]));
  return withNotes({
    ...asked(`In <b>${keyLabel(home)}</b>, what is wrong with this four-part writing?`, drawn(set)),
    choices: [...byName.keys()],
    answer: FAULTS[rule].name,
    explanation: `${partCheck.explain(fault)}. Here the same chords are well set:${staffBlock(drawn(mended))}`,
    audio: soundOf(drawn(set)),
    ...faultRings(fault),
    meta: home,
  }, (name) => FAULTS[byName.get(name)].check);
}

const api = { chordQuestion, joinQuestion, passageQuestion, keyboardQuestion, wholeQuestion, faultQuestion, passagesIn, wholesIn, chordsFor, faultCases, withFault };

export default api;
