/* content/generators/extract-real.js - real music for written extract sets.
 *
 * Turns a piece of real music into the lines content/generators/extract.js prints,
 * in the note values of the printed edition, with the composer's markings the grade
 * knows. A "melody" is one stave, a "piano" extract a tune over its bass, and a
 * "passage" a named instrument's own part, never moved from its key, clef or octave.
 *
 * The pieces are the passages chosen for this (content/data/extracts.js), and any
 * excerpt of the aural corpus (content/aural/excerpts.js) that is long enough and
 * qualifies.
 *
 * A piece qualifies when its first eight bars have a melody that moves one
 * note at a time without tuplets, stays in one key (major, or minor with
 * either form of the 6th and 7th) as its edition spells it, ends on the key
 * note and has no awkward interval (phraseEngine.melodicFaults). The key is
 * the one that ending and those notes allow; an excerpt whose notes fit both
 * modes, or whose key disagrees with an excerpt's own key fact, is left out.
 * So is one whose values or rests are grouped against the rules the grades
 * teach (rhythmModel.checkGrouping), as some editions follow the words.
 *
 * candidates(grade, kind) is the grade's index, built once per loaded corpus:
 * the pieces whose metre, mode, written values and rests the grade knows.
 * build() then picks a key of the grade (the piece's own when it is one),
 * transposes, and chooses a clef and octave that keep every note among
 * the notes the grade reads, on no more than two ledger lines; null when none does.
 */
import M from "../../music.js";
import N from "../../notation.js";
import RM from "../../rhythm-model.js";
import curriculum from "../../core/curriculum-manifest.js";
import excerpts from "../aural/excerpts.js";
import realMusic from "../real-music.js";
import reading from "../score-reading.js";
import phraseEngine from "../aural/phrase-engine.js";
import helpers from "../helpers.js";
import buildTasks from "../build-tasks.js";
import rhythmBuild from "./rhythm-build.js";
import terminology from "./terminology.js";
import ornamentsData from "../data/ornaments.js";

const { pick } = helpers;
const { canRead, gradeKeys } = buildTasks;
const { flatten } = rhythmBuild;
const { termsUpTo, signsUpTo, writtenForm, PASSAGE_INSTRUMENTS } = terminology;
const { ORNAMENTS } = ornamentsData;
const { melodicFaults, spellNote, pcOf } = phraseEngine;
const SCOPE = curriculum.WRITTEN_SCOPE;

const BARS = 8;
// A melody silent for more than this share of the extract is mostly rests.
const MOST_REST = 0.25;
const TICK = RM.TICKS_PER_CROTCHET / excerpts.TPQ;
const IN_KEY = { major: [0, 2, 4, 5, 7, 9, 11], minor: [0, 2, 3, 5, 7, 8, 9, 10, 11] };

// --- Lines -----------------------------------------------------------------------

// The first BARS bars of the printed melody or bass as { at, ticks, notes, p, ... }, `p`
// the lowest note's MIDI number or null, or null where it can't be written as one line. A
// bass is the lowest voice of its stave, chords and all.
function lineOf(score, voice) {
  const part = score.parts[score.roles.indexOf(voice)];
  if (!part) return null;
  const inside = part.voices.map((events) => events.filter((e) => e.bar < BARS));
  const hasNotes = (events) => events.some((e) => e.notes.length);
  if (voice === "melody" && inside.slice(1).some(hasNotes)) return null;
  const line = Array.from({ length: BARS }, (_, b) => inside.map((events) => events.filter((e) => e.bar === b)).filter(hasNotes).at(-1)
    || inside[0].filter((e) => e.bar === b)).flat();
  const plain = line.every((e) => !e.skip && !e.tuplet && !e.carried && !e.ties && !e.tremolo && e.duration !== "64" && (voice !== "melody" || e.notes.length < 2));
  if (!plain || !hasNotes(line)) return null;
  const midis = (e) => (e && e.notes.map(M.spelledToMidi).join()) || null;
  // A tie to another note is a slur in disguise, or goes to another voice.
  if (line.some((e, i) => e.tie && i < line.length - 1 && midis(e) !== midis(line[i + 1]))) return null;
  return line.map((e, i) => ({
    ...e, p: e.notes.length ? M.spelledToMidi(e.notes[0]) : null, isTied: e.tie && i < line.length - 1,
  }));
}

const notesOf = (line) => line.filter((e) => e.notes.length);
const midisOf = (line) => line.flatMap((e) => e.notes.map(M.spelledToMidi));

const inKey = (line, tonicPc, mode) => midisOf(line).every((p) => IN_KEY[mode].includes(pcOf(p - tonicPc)));
const spelledIn = (line, key, mode) => line.every((e) => e.notes.every((n) => M.sameName(n, spellNote(M.spelledToMidi(n), key, mode))));

// The mode whose notes, counted from the last note, hold every note of the
// line; null when neither or both do.
function modeOf(line, tonicPc) {
  const fits = Object.keys(IN_KEY).filter((mode) => inKey(line, tonicPc, mode));
  return fits.length === 1 ? fits[0] : null;
}

// The line as bars of groups of events, each group within one beat.
function grouped(line, m) {
  const bars = Array.from({ length: BARS }, () => []);
  line.forEach((e) => {
    const ev = { src: e, duration: e.duration, dots: e.dots, rest: !e.notes.length, tieToNext: e.isTied, beat: Math.floor((e.at % m.bar) / m.beat) };
    const groups = bars[e.bar];
    const last = groups[groups.length - 1];
    if (last && RM.beamable(ev) && RM.beamable(last[last.length - 1]) && last[0].beat === ev.beat) last.push(ev);
    else groups.push([ev]);
  });
  return bars;
}

function wellGrouped(bars, timeSignature) {
  const { events, barlines } = flatten(bars, timeSignature);
  return RM.checkGrouping({ timeSignature, events, barlines }).correct;
}

// A silent bar takes a semibreve rest, which here has to last the bar as well.
const silentBarHeld = (bars) => bars.every((groups) => groups.flat().some((e) => !e.rest)
  || (groups.length === 1 && groups[0][0].duration === "w" && groups[0][0].src.ticks === RM.valueTicks("w", 0)));

// --- The index ------------------------------------------------------------------

let prepared = null;
let preparedFor = null;
const index = new Map();

// Every piece that could print, with its lines, before any grade's scope is applied.
function prepare() {
  const version = `${excerpts.version()} ${realMusic.data().extracts.VERSION}`;
  if (preparedFor === version) return prepared;
  preparedFor = version;
  index.clear();
  prepared = realMusic.data().extracts.EXTRACTS.concat(excerpts.matching("metre", (ex) => excerpts.bars(ex) >= BARS))
    .map(qualify).filter(Boolean);
  return prepared;
}

/** A piece with its lines, or null if it doesn't qualify. */
function qualify(ex) {
  const m = RM.metre(ex.metre);
  const score = { ...reading.read(ex), roles: excerpts.voicesOf(ex) };
  const melody = lineOf(score, "melody");
  if (!melody) return null;
  const notes = notesOf(melody).filter((n, i, all) => !i || !all[i - 1].isTied);
  if (notes.length < 2 * BARS) return null;
  const resting = melody.reduce((sum, e) => sum + (e.notes.length ? 0 : e.ticks), 0);
  if (resting > MOST_REST * BARS * m.bar) return null;
  const tonic = M.spelledName(notes[notes.length - 1].notes[0]);
  const tonicPc = M.pitchClass(tonic);
  const mode = modeOf(melody, tonicPc);
  if (!mode || !spelledIn(melody, tonic, mode) || melodicFaults(notes.map((n) => n.p), tonicPc, mode).length) return null;
  const known = ex.facts && ex.facts.key;
  if (known && (M.pitchClass(known.key) !== tonicPc || known.mode !== mode)) return null;
  const printable = (bars) => silentBarHeld(bars) && wellGrouped(bars, ex.metre);
  const bars = grouped(melody, m);
  if (!printable(bars)) return null;
  const bass = lineOf(score, "bass");
  const bassFits = bass && inKey(bass, tonicPc, mode) && spelledIn(bass, tonic, mode) && pcOf(notesOf(bass).at(-1).p) === tonicPc;
  const lhBars = bassFits ? grouped(bass, m) : null;
  const lh = lhBars && printable(lhBars);
  return { ex, mode, tonic, tonicPc, melody, bass: lh ? bass : null, bars, lhBars: lh ? lhBars : null };
}

const known = (scope, bars) => bars.flat(2).every((e) => (e.rest ? scope.rests : scope.noteValues).includes(RM.valueName(e)));
const instrumentOf = (c) => PASSAGE_INSTRUMENTS.find((i) => i.name === c.ex.instrument);

// Whether a piece can be an extract of `kind` for the grade, in some key.
const READS = {
  melody: (c, scope) => scope[c.mode === "major" ? "majorKeys" : "minorKeys"].length > 0,
  piano: (c, scope) => READS.melody(c, scope) && !!c.lhBars && known(scope, c.lhBars),
  passage: (c, scope, grade) => !!instrumentOf(c) && asPrinted(c, grade),
};
const suits = (c, grade, kind) => SCOPE[grade].timeSignatures.includes(c.ex.metre) && known(SCOPE[grade], c.bars) && READS[kind](c, SCOPE[grade], grade);

/** The grade's pieces for an extract kind: "melody", "piano" (which needs a bass in the key) or "passage". */
function candidates(grade, kind) {
  const all = prepare();
  const id = `${grade}|${kind}`;
  if (!index.has(id)) index.set(id, all.filter((c) => suits(c, grade, kind)));
  return index.get(id);
}

// --- One extract -----------------------------------------------------------------

// How many lines and spaces from the clef's middle line a note may sit, where the
// grade reads that far: on two ledger lines.
const REACH = 8;

// The shifts in semitones, from the excerpt's own pitch, that put every note
// of `line` where `grade` reads it in `key`, nearest the original pitch first; []
// when none does.
function shiftsFor(line, key, mode, clef, from, grade) {
  const base = pcOf(M.pitchClass(key) - from);
  const reads = (note) => canRead(grade, clef, [note]) && Math.abs(M.diatonic(note) - N.middleLine(clef)) <= REACH;
  const midis = midisOf(line);
  const fits = (s) => midis.every((p) => reads(spellNote(p + s, key, mode)));
  return [base, base - 12, base + 12, base - 24, base + 24].filter(fits).sort((a, b) => Math.abs(a) - Math.abs(b));
}

// Whether the grade reads a piece's melody just as it is printed: its clef, key and octave.
function asPrinted(c, grade) {
  const { clef } = c.ex.staves[excerpts.voicesOf(c.ex).indexOf("melody")];
  const ownKey = gradeKeys(grade).some((k) => k.mode === c.mode && k.key === c.tonic);
  return ownKey && SCOPE[grade].clefs.includes(clef) && shiftsFor(c.melody, c.tonic, c.mode, clef, c.tonicPc, grade).includes(0);
}

// A chosen passage's marks, from its own stave.
function marksOf({ ex, melody }) {
  if (ex.marks) return ex.marks;
  const hairpins = [];
  let from = null;
  melody.forEach((e) => {
    const at = e.at / TICK;
    if (from && (e.pins.length || e.dynamic)) { hairpins.push([from[0], at + e.ticks / TICK, from[1]]); from = null; }
    if (e.pins.includes("<") || e.pins.includes(">")) from = [at, e.pins.includes("<") ? "cresc" : "dim"];
  });
  return { texts: [[0, ex.tempo.marking]], dynamics: melody.filter((e) => e.dynamic).map((e) => [e.at / TICK, e.dynamic]), hairpins };
}

// The tempo word a piece starts with, if the grade knows it.
function tempoOf(c, grade) {
  const known = termsUpTo(grade).filter((t) => t.cat === "tempo").map(writtenForm);
  const mark = (marksOf(c).texts || []).find(([tick, text]) => tick === 0 && known.includes(text));
  return mark ? mark[1] : null;
}

/** The tempo words the grade's pieces have, and how often to ask about this piece's: a common one
 * less, so that it isn't a safe guess. */
function tempoChoice(c, grade, kind) {
  const counts = {};
  candidates(grade, kind).forEach((o) => { const w = tempoOf(o, grade); if (w) counts[w] = (counts[w] || 0) + 1; });
  const sorted = Object.values(counts).sort((a, b) => a - b);
  return { words: Object.keys(counts), share: Math.min(1, sorted[Math.floor(sorted.length / 2)] / (counts[tempoOf(c, grade)] || Infinity)) };
}

const ARTICULATIONS = ["staccato", "accent", "tenuto", "staccatissimo", "marcato"];
const ORNAMENTS_FROM = 4; // the first grade to know an ornament's sign

// The excerpt's markings that the grade knows, on the line's events: a tempo
// word and dynamics on the note they fall on or after, hairpins over the notes
// they span, and the melody stave's own slurs, articulation and ornaments. The
// corpus gathers dynamics and hairpins from every stave, so a hairpin that overlaps
// an earlier one is the same swell written again and is dropped.
function markings(c, grade, flat) {
  const pool = termsUpTo(grade);
  const term = (cat, text) => pool.find((t) => t.cat === cat && writtenForm(t) === text);
  const signIds = new Set(signsUpTo(grade).map((s) => s.id));
  const marks = marksOf(c);
  const startOf = (i) => flat.events[i].src.at / TICK;
  const noteFrom = (tick) => flat.events.findIndex((e, i) => !e.rest && startOf(i) >= tick);
  const tempo = tempoOf(c, grade);
  if (tempo) flat.events[0].text = tempo;
  let level = null;
  (marks.dynamics || []).forEach(([tick, text]) => {
    const i = noteFrom(tick);
    if (i < 0 || !term("dynamics", text) || text === level || flat.events[i].dynamic) return;
    flat.events[i].dynamic = text;
    level = text;
  });
  flat.events.forEach((e) => {
    const { src } = e;
    if (e.rest) return;
    const articulation = (src.articulations || []).find((id) => ARTICULATIONS.includes(id) && signIds.has(id));
    if (articulation) e.articulation = articulation;
    if (grade >= ORNAMENTS_FROM && ORNAMENTS.some(({ sign }) => sign.ornament && sign.ornament === src.ornament)) e.ornament = src.ornament;
  });
  // Between two notes of one pitch a slur would look like a tie.
  const line = flat.events.map((e) => e.src);
  // Dots under a slur are a sign of their own.
  if (!signIds.has("semistaccato")) {
    reading.slurs(line).forEach(([a, b]) => flat.events.slice(a ?? 0, (b ?? line.length) + 1).forEach((e) => { if (e.articulation === "staccato") delete e.articulation; }));
  }
  flat.slurs = reading.slurs(line).filter(([a, b]) => a !== null && b !== null && (b > a + 1 || line[a].p !== line[b].p));
  const hairpins = [];
  (marks.hairpins || []).forEach(([from, to, kind]) => {
    const a = noteFrom(from);
    const b = flat.events.reduce((last, e, i) => (!e.rest && startOf(i) < to ? i : last), -1);
    if (signIds.has(kind) && a >= 0 && b > a && hairpins.every(([x, y]) => b < x || a > y)) hairpins.push([a, b, kind]);
  });
  flat.hairpins = hairpins;
}

const sounding = (e, spelled, clef) => {
  if (e.rest) return { note: M.fromDiatonic(N.middleLine(clef)) };
  const notes = e.src.notes.map(spelled);
  return { note: notes[0], ...(notes.length > 1 && { notes }) };
};

// The extract's lines in a key and clef of the grade, or null when no clef
// keeps them on the stave. Of `piece` if given, or any the grade can print.
function build(rng, grade, kind, piece) {
  const pool = candidates(grade, kind).filter((c) => !piece || c.ex === piece);
  if (!pool.length) return null;
  const c = pick(rng, pool);
  const keys = gradeKeys(grade).filter((k) => k.mode === c.mode);
  const own = keys.filter((k) => M.pitchClass(k.key) === c.tonicPc);
  const printedKey = own.filter((k) => k.key === c.tonic);
  const { key, mode } = pick(rng, printedKey.length ? printedKey : own.length ? own : keys);
  const piano = kind === "piano";
  const inst = kind === "passage" ? instrumentOf(c) : null;
  const clefs = piano ? ["treble"] : inst ? [c.ex.staves[0].clef] : SCOPE[grade].clefs;
  const options = clefs.flatMap((clef) => shiftsFor(c.melody, key, mode, clef, c.tonicPc, grade).map((shift) => ({ clef, shift })));
  if (!options.length) return null;
  const nearest = Math.min(...options.map((o) => Math.abs(o.shift)));
  const closest = options.filter((o) => Math.abs(o.shift) === nearest);
  const ownClef = closest.filter((o) => o.clef === c.ex.staves[0].clef);
  const { clef, shift } = pick(rng, ownClef.length ? ownClef : closest);
  // A rest sits on the middle line, where a printed rest is centred.
  const spell = (bars, s, onClef) => bars.map((groups) => groups.map((g) => g.map((e) => ({
    ...sounding(e, (n) => spellNote(M.spelledToMidi(n) + s, key, mode), onClef), duration: e.duration, dots: e.dots, rest: e.rest, tieToNext: e.tieToNext, src: e.src,
  }))));
  const melody = flatten(spell(c.bars, shift, clef), c.ex.metre);
  markings(c, grade, melody);
  let lh = null;
  if (piano) {
    const lhShift = shiftsFor(c.bass, key, mode, "bass", c.tonicPc, grade).sort((a, b) => Math.abs(a - shift) - Math.abs(b - shift))[0];
    if (lhShift === undefined) return null;
    lh = flatten(spell(c.lhBars, lhShift, "bass"), c.ex.metre);
  }
  return {
    excerpt: c.ex, player: inst && { inst, clef }, key, mode, clef, timeSignature: c.ex.metre, melody, lh,
    transposed: pcOf(shift) !== 0, tempi: tempoChoice(c, grade, kind),
  };
}

const api = { candidates, qualify, suits, asPrinted, build, REACH, BARS };

export default api;
