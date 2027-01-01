// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* content/aural/generators/rhythm.js - question generators for the
 * aural-rhythm strand: tapping and clapping the pulse, clapping rhythms back,
 * and naming the metre.
 *
 * Pulse and metre questions play a passage (a harmonised phrase, or a
 * public-domain excerpt), never a click track, so the metre is heard through
 * the music's own accents and accompaniment. Clap-back plays a tune, since the
 * task is to clap the rhythm of a melody; from Grade 4 that tune may be an
 * unaccompanied extract of a real piece.
 *
 * A generator takes the seeded rng and returns a fresh Question (see
 * core/validate.js); content/aural/curriculum.js wires it to its topics.
 */
import audio from "../../../audio.js";
import helpers from "../../helpers.js";
import auralData from "../data.js";
import auralHelpers from "../helpers.js";
import melodyEngine from "../melody-engine.js";
import listeningNotes from "../listening-notes.js";
import stimulus from "../stimulus.js";

const { QM, pick, crossed } = helpers;
const { Q } = listeningNotes;
const { auralChoices: choices, rhythmStaff, rhythmAccents, buildClapMicTask } = auralHelpers;
const { CLAP_RHYTHM_PATTERNS, CLAP_RHYTHM_PATTERNS_68, BEAT_NAMES } = auralData;
const S = stimulus;

const METRE_EVIDENCE = {
  "2/4": "two beats in a bar, a march-like ONE-two, with the strongest accent on every other beat",
  "3/4": "three beats in a bar, the ONE-two-three of a waltz: a strong beat and two lighter ones",
  "4/4": "four beats in a bar: beat 1 strongest and beat 3 a lighter second accent, ONE-two-THREE-four",
  "6/8": "two main beats, each divided into three quavers: a lilting ONE-and-a TWO-and-a",
};

const { meta } = S;

// How many bars a phrase in each metre may have, so that one in any metre lasts
// about as long as one in another.
const METRE_BARS = { "2/4": [8, 12], "3/4": [6, 8], "4/4": [4, 6], "6/8": [8] };

// The specification sets no length or speed. These leave time to find the beat and then
// keep it going, at a speed a hand can keep, so that quick music in three is not
// felt as one beat to a bar. Every metre has the same least time, as a shorter one would
// be known by its length.
const FEWEST_BEATS = 16;
const LEAST_SEC = 10;
const TAPPED_BPM = { slowest: 60, fastest: 120 };
const beatsIn = (ex) => S.excerpts.bars(ex) * ex.beatsPerBar;
// The beats a minute to tap an excerpt at.
const tappedBpm = (ex) => Math.min(TAPPED_BPM.fastest, S.excerpts.speed(ex) / ex.beatUnit);
const suitsTapping = (ex) => beatsIn(ex) >= FEWEST_BEATS && tappedBpm(ex) >= TAPPED_BPM.slowest
  && (beatsIn(ex) * 60) / tappedBpm(ex) >= LEAST_SEC;

// A phrase or excerpt in one of `metres`, for a question about its metre, and the beats
// a minute to play it at.
function metreStimulus(rng, grade, metres) {
  const excerpts = S.excerpts.matching("metre", (ex) => metres.includes(ex.facts.metre) && suitsTapping(ex));
  const metreOf = (ex) => ex.facts.metre;
  const stage = S.chooseStage(rng, grade, S.withTransfer(["generalise"], excerpts), S.realShare(excerpts, [metreOf]));
  if (stage === "transfer") {
    const ex = S.pickByAnswer(rng, excerpts, metreOf);
    return { stage, stim: S.excerptStimulus(ex), metre: ex.facts.metre, bpm: tappedBpm(ex), bars: S.excerpts.bars(ex) };
  }
  const metre = pick(rng, metres);
  const bars = pick(rng, METRE_BARS[metre]);
  return { stage, stim: S.phrase(rng, { metre, bars }), metre, bpm: metre === "6/8" ? rng.int(60, 76) : rng.int(72, 96), bars };
}

const playedAt = (stim, bpm) => S.playable(stim, { tempo: { bpm: bpm * stim.score.beatUnit }, articulation: "detached", dynamics: { level: "mf" } });

// Name the metre of a passage as 2, 3 or 4 beats in a bar.
function metreQuestion(grade, beatOptions) {
  return function (rng) {
    const { stage, stim, metre, bpm } = metreStimulus(rng, grade, beatOptions.map((b) => `${b}/4`));
    const label = metre.split("/")[0];
    return {
      prompt: `Listen to this passage and feel where the <strong>strong beats</strong> fall. How many <strong>beats</strong> are in each bar?`,
      audio: playedAt(stim, bpm),
      choices: choices(rng, label, beatOptions.map(String), beatOptions.length),
      answer: label,
      explanation: `That was in <b>${metre}</b>: ${METRE_EVIDENCE[metre]}. Count along from one strong beat to the next.${S.credit(stim)}`,
      meta: { ...meta(stage, stim), practised: { metre } },
    };
  };
}

// Grade 7 adds compound time (6/8).
const METRE_OPTIONS_G7 = [
  { label: "Two time (2/4)", metre: "2/4" },
  { label: "Three time (3/4)", metre: "3/4" },
  { label: "Four time (4/4)", metre: "4/4" },
  { label: "6/8 time", metre: "6/8" },
];
function g7TimeSigQuestion(rng) {
  const { stage, stim, metre, bpm } = metreStimulus(rng, 7, METRE_OPTIONS_G7.map((o) => o.metre));
  const opt = METRE_OPTIONS_G7.find((o) => o.metre === metre);
  return {
    prompt: `Listen to this passage. Is it in <strong>two, three, four or 6/8 time</strong>? Listen for whether each beat divides in two (simple) or three (compound).`,
    audio: playedAt(stim, bpm),
    choices: choices(rng, opt.label, METRE_OPTIONS_G7.map((o) => o.label), 4),
    answer: opt.label,
    explanation: `That was in <b>${metre}</b>: ${METRE_EVIDENCE[metre]}. The tell for 6/8 is the beat dividing into three: count "1-and-a, 2-and-a" against two main pulses.${S.credit(stim)}`,
    meta: { ...meta(stage, stim), practised: { metre } },
  };
}

// The question an examiner asks once the music has been heard, about its
// metre, with no further playing. Grades 1-6 name the time without its
// signature; Grade 7 adds 6/8.
const TIME_NAMES = { "2/4": "Two time", "3/4": "Three time", "4/4": "Four time", "6/8": "6/8 time" };
function metreAskedQuestion(rng, metre, options) {
  const ans = TIME_NAMES[metre];
  return {
    prompt: `Was the music in ${options.map((m) => TIME_NAMES[m].toLowerCase()).join(", ").replace(/, ([^,]*)$/, " or $1")}?`,
    choices: choices(rng, ans, options.map((m) => TIME_NAMES[m]), options.length),
    answer: ans,
    explanation: `That was in <b>${metre}</b>: ${METRE_EVIDENCE[metre]}.`,
    meta: { ...meta("generalise", null), practised: { metre } },
  };
}

// Tap the pulse of a passage: every beat, with a firmer tap on each
// downbeat. Graded on tempo stability, tempo accuracy and accent placement,
// so the passage keeps a strict tempo, held to a comfortable tapping speed.
function pulseTapQuestion(rng, grade, beatOptions, gradeAccents) {
  const { stage, stim, metre, bpm, bars } = metreStimulus(rng, grade, beatOptions.map((b) => `${b}/4`));
  const beats = Number(metre.split("/")[0]);
  const count = beats === 2 ? "ONE two" : (beats === 3 ? "ONE two three" : "ONE two THREE four");
  const accentsRequired = gradeAccents !== false;
  return {
    prompt: accentsRequired
      ? `Tap along with the music: a steady <strong>tap on every beat</strong>, and a firmer <strong>accent tap on the first beat of each bar</strong>. Keep the gaps even.`
      : `Tap along with the <strong>steady pulse</strong> of the music. Tap every beat and keep the gaps even.`,
    micTask: { type: "pulse", beatsPerBar: beats, totalBeats: beats * bars, lastNoteBeat: Math.floor(Math.max(...stim.score.events.map((e) => e.at))), beatMs: 60000 / bpm, gradeAccents: accentsRequired,
      playFn: playedAt(stim, bpm) },
    choices: ["I tapped the pulse", "I lost the pulse"],
    answer: "I tapped the pulse",
    explanation: (accentsRequired
      ? `That passage was in <b>${beats}/4</b>: ${beats} beats per bar, with the accent on beat 1. Feel the pulse and mark the downbeat as "${count}".`
      : `Keep each tap evenly spaced while the music goes on, whatever the tune does. The passage was in <b>${beats}/4</b>, counted "${count}".`) + S.credit(stim),
    meta: { ...meta(stage, stim), practised: { metre } },
  };
}
function g1PulseTapQuestion(rng) { return pulseTapQuestion(rng, 1, [2, 3]); }
function g3PulseTapQuestion(rng) { return pulseTapQuestion(rng, 3, [2, 3, 4]); }
function g0PulseClapQuestion(rng) { return pulseTapQuestion(rng, 0, [2, 3], false); }

// A tune carrying a given rhythm, ending on its key note.
function tuneFor(rng, durations) {
  const total = durations.reduce((s, d) => s + d, 0);
  return melodyEngine.generateMelody(rng, { keys: ["C", "G", "F", "D"], mode: "major", range: { above: 4, below: 0 },
    bars: 1, beatsPerBar: total, rhythmPalette: [durations], maxLeap: 2, startsOn: "tonic", endsOn: "tonic" }).notes;
}

// One-bar rhythms that `bar` may be confused with: the same bar
// with two neighbouring notes swapped, two quavers merged, or a crotchet
// split, each still filling the bar.
function rhythmVariants(bar) {
  const out = [];
  for (let i = 0; i + 1 < bar.length; i++) {
    if (bar[i] !== bar[i + 1]) out.push(bar.slice(0, i).concat([bar[i + 1], bar[i]], bar.slice(i + 2)));
    if (bar[i] === 0.5 && bar[i + 1] === 0.5) out.push(bar.slice(0, i).concat([1], bar.slice(i + 2)));
  }
  bar.forEach(function (d, i) { if (d === 1) out.push(bar.slice(0, i).concat([0.5, 0.5], bar.slice(i + 1))); });
  return out;
}

const patternsFor = (signature) => (signature === "6/8" ? CLAP_RHYTHM_PATTERNS_68 : CLAP_RHYTHM_PATTERNS[signature[0]]);

// The two-bar rhythms with as many notes as `bars` that a clapped take of it could be
// instead: any two of the patterns in its metre or the near variants of its own bars,
// or its own notes with half a beat or a beat moved from one to another, as when a
// dotted pair is evened out.
function rhythmsWithAsMany(signature, bars) {
  const [firsts, seconds] = bars.map((bar) => [bar, ...rhythmVariants(bar), ...patternsFor(signature)]);
  const notes = bars.flat();
  const moved = notes.flatMap((_, from) => notes.flatMap((_, to) => (from === to ? [] : [0.5, 1].map((by) =>
    notes.map((d, i) => d + (i === to ? by : i === from ? -by : 0)))))).filter((r) => Math.min(...r) > 0);
  const found = new Map(firsts.flatMap((a) => seconds.map((b) => [...a, ...b])).concat(moved).map((r) => [String(r), r]));
  return [...found.values()].filter((r) => r.length === notes.length && String(r) !== String(notes));
}

// `bars`, then two of the other ways to put two one-bar rhythms together: its
// own two, or its one and another. Repeating a bar is then no sign of the
// right answer.
function rhythmsLike(rng, signature, [one, two]) {
  // In 6/8 a note should not run across the second main beat.
  const clear = (bar) => signature !== "6/8" || bar.some((_, i) => bar.slice(0, i).reduce((a, b) => a + b, 0) === 1.5);
  const another = () => {
    const variants = rhythmVariants(one).filter(clear);
    return pick(rng, variants.length && rng.bool() ? variants : patternsFor(signature).filter((p) => String(p) !== String(one)));
  };
  const [first, second] = String(one) === String(two) ? Array(2).fill(another()) : [two, one];
  return crossed(rng, (a, b) => [a ? first : one, b ? second : two], 3);
}

// From Grade 4 the clap-back tune may be an unaccompanied two-bar extract
// from a real piece, as long as its rhythm uses only the note values the
// answer notation can show and varies enough to be worth clapping.
function clapExcerpts(compoundAllowed) {
  return S.excerpts.matching("clap", (ex) => (compoundAllowed || ex.facts.clap.metre !== "6/8") && clappable(ex.facts.clap.bars));
}

function clapBackQuestion(rng, grade, allowCompound) {
  const excerpts = grade >= 4 ? clapExcerpts(allowCompound) : [];
  const stage = S.chooseStage(rng, grade, S.withTransfer(["generalise"], excerpts));
  if (stage === "transfer") return excerptClap(rng, pick(rng, excerpts), stage);
  const compound = allowCompound && rng.int(0, 3) === 3;
  const beatsPerBar = compound ? 3 : pick(rng, [2, 3, 4]);
  const signature = compound ? "6/8" : `${beatsPerBar}/4`;
  const patterns = patternsFor(signature);
  const one = pick(rng, patterns);
  const bars = [one, rng.bool() ? one : pick(rng, patterns.filter((p) => p !== one))];
  return clapQuestion(rng, { signature, bars,
    notes: tuneFor(rng, bars[0].concat(bars[1])), crotchetSec: 0.5, stage, stim: null });
}

function excerptClap(rng, ex, stage, opts) {
  return clapQuestion(rng, { signature: ex.facts.clap.metre, bars: ex.facts.clap.bars, notes: ex.facts.clap.notes,
    crotchetSec: 60 / S.excerpts.speed(ex), stage, stim: S.excerptStimulus(ex), ...opts });
}

const staffBlock = (signature, bars, namesTime = true) => `<div class="staff-wrap">${rhythmStaff(signature, bars, namesTime)}</div>`;

// Seconds to a crotchet that hands can keep up with, and that two bars can be remembered at.
const CLAPPED_SEC = { shortest: 0.5, longest: 1 };

// Clap back two bars of a tune: `bars` are its note lengths in crotchets,
// bar by bar, and `notes` its pitches. `namesTime` is false where the next
// question asks for the time.
function clapQuestion(rng, { signature, bars, notes, crotchetSec, stage, stim, namesTime = true }) {
  const compound = signature === "6/8";
  const beatsPerBar = compound ? 3 : Number(signature.split("/")[0]);
  const durations = [].concat(...bars);
  const beatSec = Math.min(CLAPPED_SEC.longest, Math.max(CLAPPED_SEC.shortest, crotchetSec));
  return {
    prompt: `Listen to this two-bar tune${namesTime ? ` in <strong>${signature}</strong>` : ""}, then clap its rhythm back.`,
    audio: function () { audio.sequenceRhythm(notes, durations, beatSec, rhythmAccents(durations, beatsPerBar, compound)); },
    micTask: Object.assign(buildClapMicTask(durations, beatSec, beatsPerBar, rhythmsWithAsMany(signature, bars)), { metre: signature }),
    choices: rng.shuffle(rhythmsLike(rng, signature, bars).map((bs) => rhythmStaff(signature, bs, namesTime))),
    answer: rhythmStaff(signature, bars, namesTime),
    explanation: `That was this rhythm${namesTime ? ` in <b>${signature}</b>` : ""}:${staffBlock(signature, bars, namesTime)}Reproduce the long and short notes while keeping the bar grouping clear.${S.credit(stim)}`,
    // In the exam the piece just heard has set the beat.
    ...(namesTime && { lead: { chord: null, note: null, beats: 2 * (compound ? 2 : beatsPerBar), beatSec: compound ? 1.5 * beatSec : beatSec } }),
    meta: { ...meta(stage, stim, "atomic"), practised: { metre: signature } },
  };
}

// Whether two bars of note lengths can be clapped back: every value is one
// the answer notation shows, and the rhythm is varied enough to be misheard.
function clappable(bars) {
  return bars.flat().every((d) => BEAT_NAMES[d] != null)
    && bars.reduce((n, bar) => n + rhythmVariants(bar).length, 0) >= 2;
}

// The tune of a generated score, bar by bar: note lengths and pitches.
function melodyBars(score) {
  const barLen = score.beatsPerBar * (score.beatUnit || 1);
  const bars = [];
  S.melodyOf(score).forEach(function (e) {
    const b = Math.floor(e.at / barLen + 1e-9);
    (bars[b] = bars[b] || { durations: [], notes: [] });
    bars[b].durations.push(e.beats);
    bars[b].notes.push(e.notes[0]);
  });
  return bars;
}

// The exam's clap-back for a piece: two bars of its tune, unharmonised.
// From a generated piece the first two clappable bars of its tune; from an
// excerpt the clap-back extract of `clapEx`, which comes from the same
// piece. It leaves out the time, which the exam asks for next. Null if the tune has no two clappable bars in a row.
function pieceClapQuestion(rng, p, clapEx) {
  if (clapEx) return excerptClap(rng, clapEx, "transfer", { namesTime: false });
  const score = p.stim.score;
  const bars = melodyBars(score);
  for (let b = 0; b + 1 < bars.length; b++) {
    const pair = [bars[b], bars[b + 1]];
    if (!pair.every(Boolean) || !clappable(pair.map((x) => x.durations))) continue;
    const shift = p.perf.transpose || 0;
    return clapQuestion(rng, { signature: p.facts.metre, bars: pair.map((x) => x.durations),
      notes: pair.flatMap((x) => x.notes).map((n) => n + shift),
      crotchetSec: 60 / p.perf.tempo.bpm, stage: "generalise", stim: p.stim, namesTime: false });
  }
  return null;
}

function g4ClapBackQuestion(grade) { return (rng) => clapBackQuestion(rng, grade, false); }
function g7ClapBackQuestion(rng) { return clapBackQuestion(rng, 7, true); }

function simpleMetreQuestions(grade) {
  return QM([
    Q(`aural-rhythm.clap-metre.perform.g${grade}`, "Clap back a rhythm in simple metre", "aural-rhythm", "perform", grade, g4ClapBackQuestion(grade)),
    Q(`aural-rhythm.metre.identify.g${grade}`, "Identify two, three and four time", "aural-rhythm", "recognise", grade, metreQuestion(grade, [2, 3, 4])),
  ], (rng) => rng.bool() ? 0 : 1);
}

// Initial Test B practice: echo one of the two required phrases at a time.
// Each phrase is two bars in three or four time.
function g0EchoClapQuestion(rng, fixedBeatsPerBar) {
  const beatsPerBar = fixedBeatsPerBar || pick(rng, [3, 4]);
  const beatSec = 0.6;
  const patterns = CLAP_RHYTHM_PATTERNS[beatsPerBar];
  const firstBar = pick(rng, patterns);
  const secondBar = pick(rng, patterns);
  const durations = firstBar.concat(secondBar);
  const notes = tuneFor(rng, durations);
  const twoBarLabel = (one, two) => rhythmStaff(`${beatsPerBar}/4`, [one, two]);
  const ans = twoBarLabel(firstBar, secondBar);
  const distractors = patterns.flatMap((one) => patterns.map((two) => twoBarLabel(one, two)));
  return {
    prompt: `Listen to this two-bar tune in ${beatsPerBar} time, then <strong>clap its rhythm back</strong>.`,
    audio: function () { audio.sequenceRhythm(notes, durations, beatSec, rhythmAccents(durations, beatsPerBar)); },
    micTask: buildClapMicTask(durations, beatSec, beatsPerBar, rhythmsWithAsMany(`${beatsPerBar}/4`, [firstBar, secondBar])),
    choices: choices(rng, ans, distractors, 3),
    answer: ans,
    explanation: `That was this rhythm in <b>${beatsPerBar}/4</b>:${staffBlock(`${beatsPerBar}/4`, [firstBar, secondBar])}Clap the long and short notes exactly as you heard them, feeling the start of each bar.`,
    lead: { chord: null, note: null, beats: 2 * beatsPerBar, beatSec },
    meta: meta("generalise", null, "atomic"),
  };
}

const api = { metreQuestion, g1PulseTapQuestion, g3PulseTapQuestion, g7TimeSigQuestion, simpleMetreQuestions,
  g7ClapBackQuestion, g0PulseClapQuestion, g0EchoClapQuestion, metreAskedQuestion, pieceClapQuestion, clappable };

export default api;
