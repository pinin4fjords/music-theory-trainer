// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* content/generators/extract-score.js - the music of an extract, composed or real, and how it prints and sounds.
 *
 * Composed music is a period from the harmonised phrase engine
 * (content/aural/phrase-engine.js): a four-bar phrase that comes to rest on
 * the dominant, answered by one that closes on the tonic, over a chord plan.
 * The rhythm is the grade's own, bar by bar from rhythm-build's composeBar;
 * the engine fits its tune to it, and for piano its accompaniment becomes the
 * left hand. It prints as two systems of four bars.
 * Real music is eight bars from content/generators/extract-real.js, marked as its composer marked it.
 *
 * The extract is a score: the melody's events with its bars, slurs, hairpins
 * and tuplets and the signs written on its notes, an optional left hand
 * (`lh`, whose events may be chords: `notes`, lowest first) for piano, the
 * key, metre and any named instrument, and the engine's `harmony`.
 * `features` holds the signs the questions ask about, as readFeatures finds them.
 *
 * Default export: the module's API object.
 */
import audio from "../../audio.js";
import staffSound from "../../staff-sound.js";
import M from "../../music.js";
import N from "../../notation.js";
import RM from "../../rhythm-model.js";
import curriculum from "../../core/curriculum-manifest.js";
import gradeScope from "../grade-scope.js";
import helpers from "../helpers.js";
import rhythmBuild from "./rhythm-build.js";
import terminology from "./terminology.js";
import signsData from "../data/signs.js";
import ornamentsData from "../data/ornaments.js";
import melodyEngine from "../aural/melody-engine.js";
import phraseEngine from "../aural/phrase-engine.js";
import excerpts from "../aural/excerpts.js";
import real from "./extract-real.js";

const { pick, keyPitches, indicesWhere } = helpers;
const { pickScopeKey, keyLabel } = gradeScope;
const { composeBar, flatten } = rhythmBuild;
const { synonyms, termsUpTo, signsUpTo, writtenForm, withSign, drawOrnament, upperClef, PASSAGE_INSTRUMENTS } = terminology;
const { SIGNS } = signsData;
const { ORNAMENTS } = ornamentsData;
const { melodicFaults } = melodyEngine;
const { generatePhrase, spellNote } = phraseEngine;
const { BARS, ARTICULATIONS } = real;
const SCOPE = curriculum.WRITTEN_SCOPE;

// What each extract kind is called, the topic a set on it must include, and
// how the set introduces it.
const EXTRACT_KINDS = {
  melody: { noun: "melody", intro: (ext) => `Read this melody${ext.excerpt ? " from a real piece of music" : ""},` },
  passage: { noun: "passage", needs: "instrument", intro: (ext) => `This passage is for the <b>${ext.player.inst.name}</b>${ext.excerpt ? ", from a real piece" : ""}. Read it,` },
  piano: { noun: "music", line: "right-hand part", needs: "instrument", intro: (ext) => `This music is for piano${ext.excerpt ? ", arranged from a real piece" : ""}. Read it,` },
};

// The melody stays within this many steps of the clef's middle line: on the
// stave, or a ledger line beyond it.
const REACH = 5;
const HALF = BARS / 2;
const ORDINAL_POSITION = ["first", "second", "third"];
const MOST_PER_BAR = 9;
// The most columns a stave of one system may hold and still print legibly
// across a page.
const MOST_PER_SYSTEM = 34;
const T = RM.TICKS_PER_CROTCHET;
// The left hand's chords stay on the bass stave: the highest is B3, the
// space above its top line.
const BASS_CEILING = 59;

// One-beat figures that show a value a grade adds, by the beat they fill: a
// quaver triplet (Grade 2), demisemiquavers (Grade 3), the double-dotted
// quaver (Grade 4) and the duplet (Grade 4). Tuplets fit `notes` quavers into
// the time of `occupied`.
const FIGURES = [
  { grade: 2, beat: T, events: [["8"], ["8"], ["8"]], tuplet: { notes: 3, occupied: 2 } },
  { grade: 3, beat: T, events: [["16"], ["32"], ["32"], ["8"]] },
  { grade: 3, beat: T, events: [["8", 1], ["32"], ["32"]] },
  { grade: 4, beat: T, events: [["8", 2], ["32"]] },
  { grade: 4, beat: 1.5 * T, events: [["8"], ["8"]], tuplet: { notes: 2, occupied: 3 } },
];

const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
const barNumbers = (ext) => range(1, ext.barCount);
const headsOf = (e) => e.notes || [e.note];
const groupTicks = (g) => g.reduce((t, e) => t + RM.valueTicks(e.duration, e.dots), 0);

// Bar numbers (from 1) and each bar's first event index for flattened bars.
function withBars(flat) {
  const starts = [0].concat(flat.barlines.map((i) => i + 1));
  let bar = 0;
  const barOf = flat.events.map((_, i) => (starts[bar] === i ? ++bar : bar));
  return Object.assign(flat, { barOf, starts });
}

// The rhythm, bar by bar, as groups of unpitched events: each phrase ends on
// a held note, and the answering phrase often opens with the first bar's
// rhythm. So that four bars fit one readable system, a bar may hold one
// event more than its quavers or twice its beats, whichever is more, up to
// MOST_PER_BAR; a few tries are made, and the sparsest kept if none fits.
function composeRhythm(rng, ext) {
  const m = RM.metre(ext.timeSignature);
  const most = Math.min(MOST_PER_BAR, Math.max(m.bar / RM.valueTicks("8", 0), 2 * m.bar / m.beat) + 1);
  const count = (groups) => groups.flat().length;
  const bar = (opts) => {
    let best = null;
    for (let k = 0; k < 6 && !(best && count(best) <= most); k++) {
      const groups = composeBar(rng, ext.timeSignature, () => null, opts);
      if (!best || count(groups) < count(best)) best = groups;
    }
    return best;
  };
  const bars = [];
  for (let b = 0; b < BARS; b++) {
    if (b % HALF === HALF - 1) bars.push(cadenceBar(rng, ext, bar({ longChance: 0.3, rests: false })));
    else if (b === HALF && rng.bool(0.7)) bars.push(bars[0].map((g) => g.map((e) => Object.assign({}, e))));
    else bars.push(bar({ longChance: 0.25 }));
  }
  addFigures(rng, ext, bars);
  return bars;
}

// A phrase's last bar ends on a held note: the bar's last beats, or the
// whole bar, become one value the grade knows.
function cadenceBar(rng, ext, groups) {
  const known = SCOPE[ext.grade].noteValues;
  const single = (ticks) => VALUES.find((v) => RM.valueTicks(...v) === ticks && known.includes(RM.valueName({ duration: v[0], dots: v[1] })));
  const tail = (j) => groups.slice(groups.length - j).reduce((t, g) => t + groupTicks(g), 0);
  const fits = range(1, groups.length).filter((j) => single(tail(j)));
  const partial = fits.filter((j) => j < groups.length);
  const wholeFits = fits.includes(groups.length);
  let j = Math.max(0, ...partial);
  if (wholeFits && (!j || rng.bool(0.4))) j = groups.length;
  if (!j) return groups;
  const [duration, dots] = single(tail(j));
  return groups.slice(0, groups.length - j).concat([[{ note: null, duration, dots, rest: false }]]);
}

// Half the time, one beat inside a phrase takes a figure the grade adds. Bars
// 1 and 5 are left alone so the second phrase can still echo the first, and
// each phrase's last bar keeps its held note. Only one tuplet is written, so
// the events of a run are the tuplet's own.
function addFigures(rng, ext, bars) {
  const m = RM.metre(ext.timeSignature);
  const own = FIGURES.filter((f) => f.beat === m.beat && f.grade <= ext.grade);
  if (!own.length || !rng.bool(0.5)) return;
  const figure = pick(rng, own);
  const spots = bars.flatMap((groups, b) => ([0, HALF].includes(b) || b % HALF === HALF - 1 ? []
    : groups.flatMap((g, k) => (groupTicks(g) === m.beat ? [[b, k]] : []))));
  if (!spots.length) return;
  const [b, k] = pick(rng, spots);
  bars[b][k] = figure.events.map(([duration, dots]) => ({ note: null, duration, dots: dots || 0, rest: false, tuplet: figure.tuplet }));
}

// [first, last, occupied] of each run of tuplet events.
function tupletsOf(events) {
  const out = [];
  events.forEach((e, i) => {
    if (e.tuplet && !(i > 0 && events[i - 1].tuplet)) out.push([i, i + e.tuplet.notes - 1, e.tuplet.occupied]);
  });
  return out;
}

// The engine's period fitted to the rhythm, its tune spelled in the key; null
// when the notes heard, rests left out, make a melodic fault.
function composeTune(rng, ext, bars) {
  const flat = withBars(flatten(bars, ext.timeSignature));
  flat.tuplets = tupletsOf(flat.events);
  const rhythms = range(1, BARS).map(() => []);
  RM.spans(flat).forEach(([a, b], i) => rhythms[flat.barOf[i] - 1].push((b - a) / T));
  const natural = (d) => M.spelledToMidi(M.fromDiatonic(d));
  const harmony = generatePhrase(rng, {
    key: ext.key, mode: ext.mode, metre: ext.timeSignature, rhythms, cadence: ext.cadence,
    range: [natural(ext.centre - REACH), natural(ext.centre + REACH)],
    repeatOpening: rng.bool(0.6), accompaniment: ext.accompaniment, innerCeiling: BASS_CEILING,
  });
  flat.events.forEach((e, i) => { e.note = spellNote(harmony.melody.notes[i], ext.key, ext.mode); });
  const tune = Object.assign(flat, { harmony });
  return faulty(ext, tune) ? null : tune;
}

const VALUES = ["breve", "w", "h", "q", "8", "16", "32"].flatMap((duration) => [[duration, 1], [duration, 0]])
  .sort((a, b) => RM.valueTicks(...b) - RM.valueTicks(...a));

// Written values for `ticks` starting on a beat: one value when one fits,
// else whole beats tied, then the rest.
function valuesFor(ticks, beat) {
  const out = [];
  for (let left = ticks; left > 0;) {
    const v = VALUES.find((x) => RM.valueTicks(...x) === left)
      || VALUES.find((x) => RM.valueTicks(...x) <= left && RM.valueTicks(...x) % beat === 0)
      || VALUES.find((x) => RM.valueTicks(...x) <= left);
    out.push(v);
    left -= RM.valueTicks(...v);
  }
  return out;
}

// Which beam group a tick of a bar falls in: its beat or, in an irregular metre, the
// group of 2 or 3 quavers that the tune's own `groups` make, so that the hands agree.
function beamGroups(sig, groups) {
  const m = RM.metre(sig);
  if (!m.quaverGroups) return (at) => Math.floor(at / m.beat);
  let end = 0;
  const ends = groups.flatMap((g) => RM.splits(groupTicks(g) / m.unit, [2, 3])[0]).map((quavers) => (end += quavers * m.unit));
  return (at) => ends.findIndex((x) => at < x);
}

// The engine's accompaniment as the left hand: notes struck together make one
// chord, held until the next, and a bar's short chords group as `rhythm`, the tune's
// bars, does.
function composeLeftHand(ext, rhythm) {
  const m = RM.metre(ext.timeSignature);
  const accompaniment = ext.harmony.events.filter((e) => e.voice !== "melody");
  const bars = range(0, BARS - 1).map((b) => {
    const onsets = new Map();
    accompaniment.forEach((e) => {
      const at = Math.round(e.at * T) - b * m.bar;
      if (at >= 0 && at < m.bar) onsets.set(at, (onsets.get(at) || []).concat(e.notes));
    });
    const starts = [...onsets.keys()].sort((x, y) => x - y);
    const groups = [];
    const groupAt = beamGroups(ext.timeSignature, rhythm[b]);
    starts.forEach((at, k) => {
      const end = k + 1 < starts.length ? starts[k + 1] : m.bar;
      const notes = [...new Set(onsets.get(at))].sort((x, y) => x - y).map((n) => spellNote(n, ext.key, ext.mode));
      const held = valuesFor(end - at, m.beat).map(([duration, dots]) => ({ note: notes[0], notes, duration, dots, rest: false, tieToNext: true }));
      held[held.length - 1].tieToNext = false;
      const beat = end - at < m.beat || m.quaverGroups ? groupAt(at) : null;
      const last = groups[groups.length - 1];
      if (beat !== null && last && last.beat === beat) last.events.push(...held);
      else groups.push({ beat, events: held });
    });
    return groups.map((g) => g.events);
  });
  return Object.assign(withBars(flatten(bars, ext.timeSignature)), { clef: "bass", slurs: [], hairpins: [], tuplets: [] });
}

// The patterns that suit the metre: bass and chord in turn on the beats, a
// waltz in triple time, a compound lilt in compound time, an Alberti figure
// over an even number of crotchet beats. Held block chords are left to the
// final bar, where the engine writes them.
function accompanimentFor(rng, sig) {
  const m = RM.metre(sig);
  const beats = m.bar / m.beat;
  const options = ["march"];
  if (m.compound) options.push("compound");
  else if (beats === 3) options.push("waltz");
  else if (m.beat === T && beats % 2 === 0) options.push("alberti");
  return pick(rng, options);
}

const notesIn = (line, bar) => indicesWhere(line.events, (e, i) => line.barOf[i] === bar && !e.rest);
const soundingIn = (line) => indicesWhere(line.events, (e) => !e.rest);

// "the second note of bar 3", counted over notes, not rests.
function placeOf(ext, i) {
  const notes = notesIn(ext, ext.barOf[i]);
  const k = notes.indexOf(i);
  const which = k === notes.length - 1 && k > 0 ? "last" : ORDINAL_POSITION[k];
  return which ? `the ${which} note of bar ${ext.barOf[i]}${ext.lh ? " in the right hand" : ""}` : null;
}

const faulty = (ext, line) => melodicFaults(soundingIn(line).map((i) => M.spelledToMidi(line.events[i].note)),
  M.pitchClass(ext.key), ext.mode).length > 0;

// A tie or a slur over a bar line inside a phrase, short of its last bar. A
// tie needs the same pitch on both sides, so the note after the bar line is
// changed to match; a slur needs a different one. A change that would make a
// melodic fault is not made.
function addCurve(rng, ext) {
  const a = pick(rng, ext.barlines.filter((_, k) => (k + 1) % HALF !== 0 && (k + 2) % HALF !== 0));
  const b = a + 1;
  const ev = ext.events;
  if (ev[a].rest || ev[b].rest || b >= ev.length - 2) return;
  const tie = rng.bool();
  const from = M.diatonic(ev[a].note);
  const before = ev[b].note;
  if (tie) ev[b].note = Object.assign({}, ev[a].note);
  else if (from === M.diatonic(ev[b].note)) ev[b].note = ext.pitches.at(from + (from > ext.centre ? -1 : 1));
  if (faulty(ext, ext)) {
    ev[b].note = before;
    return;
  }
  if (tie) ev[a].tieToNext = true;
  else ext.slurs.push([a, b]);
}

const ON_EVERY_NOTE = ["staccato", "tenuto", "staccatissimo"];

// In a bar with no curve, staccato and its kin mark every note, since they
// say how a run is played; an accent picks out the first note alone.
function addArticulation(rng, ext) {
  const sign = pick(rng, signsUpTo(ext.grade).filter((s) => ARTICULATIONS.includes(s.id)));
  const curved = new Set(ext.slurs.flat().concat(ext.events.map((e, i) => (e.tieToNext ? [i, i + 1] : [])).flat()));
  const bars = range(1, ext.barCount - 1).map((b) => notesIn(ext, b))
    .filter((notes) => notes.length >= 2 && notes.every((i) => !curved.has(i)));
  if (!bars.length) return;
  const inBar = pick(rng, bars);
  (ON_EVERY_NOTE.includes(sign.id) ? inBar : inBar.slice(0, 1)).forEach((i) => { ext.events[i].articulation = sign.id; });
}

function addHairpin(rng, ext) {
  const bar = rng.int(1, ext.barCount - 1);
  const first = ext.starts[bar - 1];
  const last = ext.starts[bar] - 1;
  if (last > first) ext.hairpins.push([first, last, rng.bool() ? "dim" : "cresc"]);
}

function addOrnament(rng, ext) {
  if (ext.grade < 4) return;
  const candidates = indicesWhere(ext.events, (e, i) => i > 0 && i < ext.events.length - 2 && !e.rest && !e.articulation
    && !e.tieToNext && !ext.events[i - 1].tieToNext && RM.valueTicks(e.duration, e.dots) >= RM.TICKS_PER_CROTCHET && placeOf(ext, i));
  if (!candidates.length) return;
  const i = pick(rng, candidates);
  const signed = withSign(drawOrnament(rng), ext.events[i].note, ext.sig);
  Object.assign(ext.events[i], { ornament: signed.ornament, grace: signed.grace });
}

// A tempo word and a dynamic at the start, and often a new dynamic where the
// answering phrase begins.
function addOpening(rng, ext) {
  const pool = termsUpTo(ext.grade);
  const dynamics = pool.filter((t) => t.cat === "dynamics" && t.loud);
  const opening = pick(rng, dynamics);
  const first = ext.events[0];
  first.text = writtenForm(pick(rng, pool.filter((t) => t.cat === "tempo")));
  first.dynamic = writtenForm(opening);
  const answer = ext.events.find((e, i) => ext.barOf[i] === HALF + 1 && !e.rest);
  if (answer && rng.bool(0.5)) answer.dynamic = writtenForm(pick(rng, dynamics.filter((t) => t.loud !== opening.loud)));
}

// What the part builders read off the score, whatever wrote it: the curve
// across a bar line, the articulation and hairpin (each within one bar), the
// ornament, and the opening tempo word and dynamic.
function readFeatures(ext) {
  const ev = ext.events;
  // No other curve may cross the same bar line.
  const alone = (i) => !ext.slurs.some(([a, b]) => a <= i && b > i && b > a + 1)
    && !(ext.lh && ext.lh.events.some((e, j) => e.tieToNext && ext.lh.barOf[j] === ext.barOf[i] && ext.lh.barOf[j + 1] !== ext.barOf[i]));
  const tieAt = ev.findIndex((e, i) => e.tieToNext && ext.barOf[i] !== ext.barOf[i + 1] && alone(i));
  const slur = ext.slurs.find(([a, b]) => ext.barOf[a] + 1 === ext.barOf[b] && b === a + 1 && alone(a));
  let curve = null;
  if (tieAt >= 0) curve = { tie: true, from: ext.barOf[tieAt], at: tieAt };
  else if (slur) curve = { tie: false, from: ext.barOf[slur[0]], at: slur[0] };

  const marked = indicesWhere(ev, (e) => e.articulation);
  const articulated = marked.length && marked.every((i) => ev[i].articulation === ev[marked[0]].articulation && ext.barOf[i] === ext.barOf[marked[0]]);
  const articulation = articulated
    ? { sign: SIGNS.find((s) => s.id === ev[marked[0]].articulation), notes: marked, bar: ext.barOf[marked[0]] }
    : null;

  const pin = ext.hairpins.length === 1 && ext.barOf[ext.hairpins[0][0]] === ext.barOf[ext.hairpins[0][1]] ? ext.hairpins[0] : null;
  const hairpin = pin && { sign: SIGNS.find((s) => s.id === pin[2]), bar: ext.barOf[pin[0]], from: pin[0], to: pin[1] };

  const at = ev.findIndex((e) => e.ornament || e.grace);
  const o = at >= 0 && ORNAMENTS.find((x) => (ev[at].ornament ? x.sign.ornament === ev[at].ornament : x.sign.grace && !!x.sign.slash === !!ev[at].grace.slash && !!x.sign.several === !!ev[at].grace.notes));
  const ornament = o && placeOf(ext, at) ? { o, at } : null;

  const pool = termsUpTo(ext.grade);
  const term = (cat, text) => pool.find((t) => t.cat === cat && writtenForm(t) === text);
  const opening = { tempo: term("tempo", ev[0].text), dynamic: term("dynamics", ev[0].dynamic), pool };
  return { curve, articulation, hairpin, ornament, opening };
}

function instrumentFor(rng, grade) {
  const inst = pick(rng, PASSAGE_INSTRUMENTS.filter((i) => SCOPE[grade].clefs.includes(i.clef)));
  const upper = upperClef(grade, inst);
  const clef = upper && rng.bool() ? upper : inst.clef;
  return { inst, clef };
}

// What a set practises, drawn from the grade's syllabus before any music is chosen for it.
function briefFor(rng, grade, kind) {
  const scope = SCOPE[grade];
  const piano = kind === "piano";
  // Only a composed extract can be asked for its cadence.
  const hasCadence = piano && scope.cadenceKeys.length > 0 && rng.bool(0.4);
  const { key, mode, label } = hasCadence
    ? { key: pick(rng, scope.cadenceKeys), mode: "major", label: null }
    : pickScopeKey(rng, grade);
  const player = kind === "passage" ? instrumentFor(rng, grade) : null;
  const clef = player ? player.clef : piano ? "treble" : pick(rng, scope.clefs);
  return { key, mode, label, player, clef, timeSignature: pick(rng, scope.timeSignatures), hasCadence };
}

function buildExtract(rng, grade, kind, brief) {
  const scope = SCOPE[grade];
  const piano = kind === "piano";
  const { key, mode, label, clef, player, timeSignature } = brief;
  const ext = Object.assign(extractBase(grade, kind, { key, mode, label, clef, timeSignature }), {
    player,
    reach: REACH,
    cadence: piano && scope.cadences.includes("plagal") ? pick(rng, ["perfect", "plagal"]) : "perfect",
    accompaniment: piano ? accompanimentFor(rng, timeSignature) : "none",
    slurs: [],
    hairpins: [],
    lh: null,
  });
  const rhythm = composeRhythm(rng, ext);
  const tune = composeTune(rng, ext, rhythm);
  if (!tune) return null;
  Object.assign(ext, tune);
  if (piano) ext.lh = composeLeftHand(ext, rhythm);
  if (!printable(ext)) return null;
  [addCurve, addArticulation, addHairpin, addOrnament, addOpening].forEach((add) => add(rng, ext));
  ext.features = readFeatures(ext);
  return ext;
}

// What every extract has, whoever wrote its music: its grade and kind, how
// the set names it, and its key, clef and metre.
function extractBase(grade, kind, /** @type {{ key: string, mode: string, label?: string, clef: string, timeSignature: string }} */ { key, mode, label = null, clef, timeSignature }) {
  const { noun, line = noun } = EXTRACT_KINDS[kind];
  return {
    grade, kind, noun, line, key, mode, label: label || keyLabel({ key, mode }), clef, timeSignature,
    sig: M.keySignature(key, mode),
    pitches: keyPitches(key, mode),
    centre: N.middleLine(clef),
    barCount: BARS,
  };
}

// Whether every line keeps its notes within `ext.reach` steps of its middle
// line, and each system is legible across a page.
function printable(ext) {
  const lines = [ext].concat(ext.lh ? [ext.lh] : []);
  const strays = (line) => line.events.some((e) => headsOf(e).some((n) => Math.abs(M.diatonic(n) - N.middleLine(line.clef)) > ext.reach));
  const crowded = (line) => [1, HALF + 1].some((from) => sliceBars(line, from, from + HALF - 1).events.length > MOST_PER_SYSTEM);
  return !lines.some(strays) && !lines.some(crowded);
}

// An extract of real music, marked as its composer marked it.
function realExtract(rng, grade, kind, choice) {
  const r = real.build(rng, grade, kind, choice);
  if (!r) return null;
  const lineOf = (flat, clef) => Object.assign(withBars(flat), { clef, slurs: flat.slurs || [], hairpins: flat.hairpins || [], tuplets: [] });
  const ext = Object.assign(lineOf(r.melody, r.clef), extractBase(grade, kind, r), {
    player: r.player,
    reach: real.REACH,
    lh: r.lh && lineOf(r.lh, "bass"),
    excerpt: r.excerpt,
  });
  if (!printable(ext)) return null;
  const { instrument } = r.excerpt;
  const what = ext.lh ? "The melody and bass, arranged for piano" : instrument ? `The ${instrument}'s part` : "One line of the music";
  ext.credit = excerpts.credit(r.excerpt, `${what}${r.transposed ? `, transposed to ${ext.label}` : ""}.`);
  ext.features = readFeatures(ext);
  return ext;
}

// Bars `from` to `to` of a line, with its markings renumbered from the
// slice's first event, `first`.
function sliceBars(line, from, to) {
  const first = line.starts[from - 1];
  const last = to < line.starts.length ? line.starts[to] - 1 : line.events.length - 1;
  const inside = (i) => i >= first && i <= last;
  const shift = (list) => (list || []).filter(([a, b]) => inside(a) && inside(b)).map((r) => [r[0] - first, r[1] - first].concat(r.slice(2)));
  return {
    first, last, from,
    events: line.events.slice(first, last + 1),
    barlines: line.barlines.filter((i) => i >= first && i < last).map((i) => i - first),
    beams: shift(line.beams), slurs: N.clipSpans(line.slurs, first, last), hairpins: N.clipSpans(line.hairpins, first, last), tuplets: shift(line.tuplets),
  };
}

function lineSpec(ext, line, slice, marked) {
  return {
    clef: line.clef,
    keySignature: ext.sig,
    ...(slice.from === 1 ? { timeSignature: ext.timeSignature } : { barNumber: slice.from, metre: ext.timeSignature }),
    accidentals: "bar",
    barlines: slice.barlines,
    beams: slice.beams,
    slurs: slice.slurs,
    hairpins: slice.hairpins,
    tuplets: slice.tuplets.length ? slice.tuplets : undefined,
    endBar: slice.last === line.events.length - 1 ? "final" : undefined,
    notes: slice.events.map((e, k) => {
      const column = headsOf(e).map((h) => Object.assign({}, h, { duration: e.duration, dots: e.dots }));
      ["rest", "articulation", "ornament", "grace", "text", "dynamic"].forEach((f) => { if (e[f]) column[0][f] = e[f]; });
      if (e.tieToNext) column.forEach((n) => { n.tieToNext = true; });
      if (marked.some(([l, j]) => l === line && j === slice.first + k)) column[0].mark = true;
      return column.length === 1 ? column[0] : column;
    }),
  };
}

// Bars `from` to `to` of the score, on one stave or two.
function scoreSpec(ext, from, to, marked) {
  const upper = lineSpec(ext, ext, sliceBars(ext, from, to), marked);
  return ext.lh ? { brace: true, staves: [upper, lineSpec(ext, ext.lh, sliceBars(ext.lh, from, to), marked)] } : upper;
}

// The score as two systems of four bars, broken where the answering phrase
// begins, as a printed eight-bar extract is.
function systems(ext, marked) {
  return [[1, HALF], [HALF + 1, BARS]].map(([from, to]) => scoreSpec(ext, from, to, marked));
}

// The line on a stave: the melody or right hand on 0, and the left hand on 1.
const lineOn = (ext, stave) => (stave ? ext.lh : ext);

// Where systems() prints a note, as a place (content/rings.js). The note is [stave, index] in
// its line, with the index of its head too if it is one note of a chord.
function printedAt(ext, [stave, i, ...head]) {
  const line = lineOn(ext, stave);
  const system = line.barOf[i] > HALF ? 1 : 0;
  return [system, stave, 0, i - (system && line.starts[HALF]), ...head];
}

// Beats a minute for each `pace` of tempo word (data/terms.js).
const PACE_BPM = { 1: 60, 2: 84, 3: 108, 4: 116, 5: 132, 6: 176, 7: 200 };
// The shortest a note may sound, in seconds, before the whole extract slows down.
const SHORTEST_NOTE = 0.1;

// The pace of a tempo word: its own, or that of a word meaning the same, or moderate.
function paceOf(term) {
  if (!term) return 3;
  const like = term.pace ? term : termsUpTo(8).find((t) => t.pace && synonyms(t, term));
  return like ? like.pace : 3;
}

// Seconds to a crotchet for playing `events` at the extract's tempo. An excerpt's
// is in crotchets a minute, a tempo word's in beats.
function crotchetSec(ext, events) {
  const perCrotchet = ext.excerpt ? 60 / ext.excerpt.tempo.bpm
    : 60 / PACE_BPM[paceOf(ext.features.opening.tempo)] / (RM.metre(ext.timeSignature).beat / T);
  return Math.max(perCrotchet, SHORTEST_NOTE / Math.min(...events.map((e) => e.beats)));
}

// What a line is written for, or undefined for the piano.
const playerOf = (ext) => (ext.player ? ext.player.inst.name : !ext.lh && ext.excerpt ? ext.excerpt.instrument : undefined);

// Plays the whole extract, both hands, or one line on its instrument.
function soundOf(ext) {
  const events = staffSound.soundOf(scoreSpec(ext, 1, BARS, []), playerOf(ext));
  const beatSec = crotchetSec(ext, events);
  return () => audio.events(events, beatSec);
}

const api = {
  BARS, HALF, REACH, EXTRACT_KINDS, range, barNumbers, headsOf, notesIn, soundingIn, placeOf,
  briefFor, buildExtract, realExtract, sliceBars, scoreSpec, systems, lineOn, printedAt, crotchetSec, playerOf, soundOf,
};

export default api;
