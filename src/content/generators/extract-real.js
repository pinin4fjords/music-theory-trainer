/* content/generators/extract-real.js - real music for written extract sets.
 *
 * Turns an excerpt of the real-music corpus (content/aural/excerpts.js) into
 * the lines content/generators/extract.js prints: the melody, and for a
 * Grade 5 piano extract the bass as a left hand, in the note values of the
 * printed edition, with the composer's markings the grade knows.
 *
 * An excerpt qualifies when its first eight bars have a melody that moves one
 * note at a time without tuplets, stays in one key (major, or minor with
 * either form of the 6th and 7th) as its edition spells it, ends on the key
 * note and has no awkward interval (phraseEngine.melodicFaults). The key is
 * the one that ending and those notes allow; an excerpt whose notes fit both
 * modes, or whose key disagrees with the corpus's own key fact, is left out.
 * So is one whose values or rests are grouped against the rules the grades
 * teach (rhythmModel.checkGrouping), as some editions follow the words.
 *
 * candidates(grade, kind) is the grade's index, built once per loaded corpus:
 * the excerpts whose metre, mode, written values and rests the grade knows.
 * build() then picks a key of the grade (the excerpt's own when it is one),
 * transposes, and chooses a clef and octave that keep every note among
 * the notes the grade reads, on no more than two ledger lines; null when none does.
 */
import M from "../../music.js";
import N from "../../notation.js";
import RM from "../../rhythm-model.js";
import curriculum from "../../core/curriculum-manifest.js";
import excerpts from "../aural/excerpts.js";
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
const { termsUpTo, signsUpTo, writtenForm } = terminology;
const { ORNAMENTS } = ornamentsData;
const { melodicFaults, spellNote, pcOf } = phraseEngine;
const SCOPE = curriculum.WRITTEN_SCOPE;

const BARS = 8;
// A melody silent for more than this share of the extract is mostly rests.
const MOST_REST = 0.25;
const TICK = RM.TICKS_PER_CROTCHET / excerpts.TPQ;
const IN_KEY = { major: [0, 2, 4, 5, 7, 9, 11], minor: [0, 2, 3, 5, 7, 8, 9, 10, 11] };

// --- Lines -----------------------------------------------------------------------

// The first BARS bars of the printed melody or bass as { at, ticks, p, note, ... }, or null
// where it can't be written as one line. A bass keeps the lowest note of each chord, from
// the lowest voice of its stave.
function lineOf(score, voice) {
  const part = score.parts[score.roles.indexOf(voice)];
  if (!part) return null;
  const inside = part.voices.map((events) => events.filter((e) => e.bar < BARS));
  const hasNotes = (events) => events.some((e) => e.notes.length);
  if (voice === "melody" && inside.slice(1).some(hasNotes)) return null;
  const line = Array.from({ length: BARS }, (_, b) => inside.map((events) => events.filter((e) => e.bar === b)).filter(hasNotes).at(-1)
    || inside[0].filter((e) => e.bar === b)).flat();
  const plain = line.every((e) => !e.skip && !e.tuplet && !e.carried && !e.tremolo && e.duration !== "64" && (voice !== "melody" || e.notes.length < 2));
  if (!plain || !hasNotes(line)) return null;
  return line.map((e) => {
    const note = e.notes.reduce((low, n) => (!low || M.spelledToMidi(n) < M.spelledToMidi(low) ? n : low), null);
    const isTied = e.tie || !!e.ties && e.ties.includes(e.notes.indexOf(note));
    return { ...e, note, isTied, p: note && M.spelledToMidi(note) };
  }).map((e, i, all) => ({ ...e, isTied: e.isTied && !!all[i + 1] && all[i + 1].p === e.p }));
}

const notesOf = (line) => line.filter((e) => e.note);

const inKey = (line, tonicPc, mode) => notesOf(line).every((n) => IN_KEY[mode].includes(pcOf(n.p - tonicPc)));
const spelledIn = (line, key, mode) => notesOf(line).every((n) => M.sameName(n.note, spellNote(n.p, key, mode)));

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
    const ev = { src: e, duration: e.duration, dots: e.dots, rest: !e.note, tieToNext: e.isTied, beat: Math.floor((e.at % m.bar) / m.beat) };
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
const silentBarHeld = (bars) => bars.every((groups) => groups.flat().some((e) => !e.rest) || (groups.length === 1 && groups[0][0].duration === "w"));

// --- The index ------------------------------------------------------------------

let prepared = null;
let preparedFor = null;
const index = new Map();

// Every excerpt that could print, with its lines notated, before any grade's
// scope is applied.
function prepare() {
  const version = excerpts.version();
  if (preparedFor === version) return prepared;
  preparedFor = version;
  index.clear();
  prepared = excerpts.matching("metre", (ex) => excerpts.bars(ex) >= BARS).flatMap((ex) => {
    const m = RM.metre(ex.metre);
    const score = { ...reading.read(ex), roles: excerpts.voicesOf(ex) };
    const melody = lineOf(score, "melody");
    if (!melody) return [];
    const notes = notesOf(melody).filter((n, i, all) => !i || !all[i - 1].isTied);
    if (notes.length < 2 * BARS) return [];
    const resting = melody.reduce((sum, e) => sum + (e.note ? 0 : e.ticks), 0);
    if (resting > MOST_REST * BARS * m.bar) return [];
    const tonic = M.spelledName(notes[notes.length - 1].note);
    const tonicPc = M.pitchClass(tonic);
    const mode = modeOf(melody, tonicPc);
    if (!mode || !spelledIn(melody, tonic, mode) || melodicFaults(notes.map((n) => n.p), tonicPc, mode).length) return [];
    const known = ex.facts.key;
    if (known && (M.pitchClass(known.key) !== tonicPc || known.mode !== mode)) return [];
    const printable = (bars) => silentBarHeld(bars) && wellGrouped(bars, ex.metre);
    const bars = grouped(melody, m);
    if (!printable(bars)) return [];
    const bass = lineOf(score, "bass");
    const bassFits = bass && inKey(bass, tonicPc, mode) && spelledIn(bass, tonic, mode) && pcOf(notesOf(bass).at(-1).p) === tonicPc;
    const lhBars = bassFits ? grouped(bass, m) : null;
    const lh = lhBars && printable(lhBars);
    return [{ ex, mode, tonicPc, melody, bass: lh ? bass : null, bars, lhBars: lh ? lhBars : null }];
  });
  return prepared;
}

// The grade's excerpts for an extract kind: "melody" or "piano" (which needs
// a bass in the key).
function candidates(grade, kind) {
  const all = prepare();
  const id = `${grade}|${kind}`;
  if (!index.has(id)) {
    const scope = SCOPE[grade];
    const keys = { major: scope.majorKeys, minor: scope.minorKeys };
    const known = (evs) => evs.every((e) => (e.rest ? scope.rests : scope.noteValues).includes(RM.valueName(e)));
    index.set(id, all.filter((c) => scope.timeSignatures.includes(c.ex.metre) && keys[c.mode].length
      && known(c.bars.flat(2)) && (kind !== "piano" || (c.lhBars && known(c.lhBars.flat(2))))));
  }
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
  const fits = (s) => notesOf(line).every((n) => reads(spellNote(n.p + s, key, mode)));
  return [base, base - 12, base + 12, base - 24, base + 24].filter(fits).sort((a, b) => Math.abs(a) - Math.abs(b));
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
  const marks = c.ex.marks || {};
  const startOf = (i) => flat.events[i].src.at / TICK;
  const noteFrom = (tick) => flat.events.findIndex((e, i) => !e.rest && startOf(i) >= tick);
  const tempo = (marks.texts || []).find(([tick, text]) => tick === 0 && term("tempo", text));
  if (tempo) flat.events[0].text = tempo[1];
  let level = null;
  (marks.dynamics || []).forEach(([tick, text]) => {
    const i = noteFrom(tick);
    if (i < 0 || !term("dynamics", text) || text === level || flat.events[i].dynamic) return;
    flat.events[i].dynamic = text;
    level = text;
  });
  flat.slurs = [];
  let from = null;
  flat.events.forEach((e, i) => {
    const { src } = e;
    if (e.rest) return;
    const articulation = (src.articulations || []).find((id) => ARTICULATIONS.includes(id) && signIds.has(id));
    if (articulation) e.articulation = articulation;
    if (grade >= ORNAMENTS_FROM && ORNAMENTS.some(({ sign }) => sign.ornament && sign.ornament === src.ornament)) e.ornament = src.ornament;
    if (src.slurs.includes(")") && from != null) { flat.slurs.push([from, i]); from = null; }
    if (src.slurs.includes("(")) from = i;
  });
  const hairpins = [];
  (marks.hairpins || []).forEach(([from, to, kind]) => {
    const a = noteFrom(from);
    const b = flat.events.reduce((last, e, i) => (!e.rest && startOf(i) < to ? i : last), -1);
    if (signIds.has(kind) && a >= 0 && b > a && hairpins.every(([x, y]) => b < x || a > y)) hairpins.push([a, b, kind]);
  });
  flat.hairpins = hairpins;
}

// The extract's lines in a key and clef of the grade, or null when no clef
// keeps them on the stave. Of `piece` if given, or any the grade can print.
function build(rng, grade, kind, piece) {
  const pool = candidates(grade, kind).filter((c) => !piece || c.ex === piece);
  if (!pool.length) return null;
  const c = pick(rng, pool);
  const keys = gradeKeys(grade).filter((k) => k.mode === c.mode);
  const own = keys.filter((k) => M.pitchClass(k.key) === c.tonicPc);
  const { key, mode } = pick(rng, own.length ? own : keys);
  const piano = kind === "piano";
  const clefs = piano ? ["treble"] : SCOPE[grade].clefs;
  const options = clefs.flatMap((clef) => shiftsFor(c.melody, key, mode, clef, c.tonicPc, grade).map((shift) => ({ clef, shift })));
  if (!options.length) return null;
  const nearest = Math.min(...options.map((o) => Math.abs(o.shift)));
  const { clef, shift } = pick(rng, options.filter((o) => Math.abs(o.shift) === nearest));
  // A rest sits on the middle line, where a printed rest is centred.
  const spell = (bars, s, onClef) => bars.map((groups) => groups.map((g) => g.map((e) => ({
    note: e.rest ? M.fromDiatonic(N.middleLine(onClef)) : spellNote(e.src.p + s, key, mode), duration: e.duration, dots: e.dots, rest: e.rest, tieToNext: e.tieToNext, src: e.src,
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
    excerpt: c.ex, key, mode, clef, timeSignature: c.ex.metre, melody, lh,
    transposed: pcOf(shift) !== 0,
  };
}

const api = { candidates, build, REACH, BARS };

export default api;
