/* content/aural/melody-engine.js - a seeded, spec-constrained melodic stimulus
 * engine.
 *
 * The aural tasks that sing, compare or describe a phrase draw it from here
 * rather than from a fixed bank, which learners would memorise long before
 * the skill is trained: seeded RNG in, a schema-valid melody out, constrained
 * by a per-grade spec that mirrors the exam-board requirements (key set, mode, range in scale
 * degrees, rhythm palette, maximum leap, start/end anchoring).
 *
 * Minor melodies and companion lines are natural minor except where the 7th
 * climbs to the tonic: there it is raised, and so is a 6th leading into it, as
 * in the melodic minor.
 *
 * Everything is threaded through the passed rng, so validate-content and the
 * generator tests keep their determinism guarantees.
 *
 * A `spec` looks like:
 *   {
 *     keys: ["C", "G", "F"],            // major key centres; one is chosen per call
 *     minorKeys: ["A", "E", "D"],       // optional; the key is drawn from here
 *                                        // instead of `keys` whenever the mode
 *                                        // resolves to minor, so a spec can offer
 *                                        // different major and minor key centres
 *                                        // (e.g. flat majors without their
 *                                        // out-of-range parallel minors).
 *     mode: "major" | "minor" | "either",
 *     range: { above: 2, below: 0 },    // scale degrees relative to the tonic
 *     bars: 2, beatsPerBar: 4,
 *     rhythmPalette: [[1,1,1,1], [2,1,1]], // per-bar duration patterns (beats)
 *     rhythms: [[1, 0.5, 0.5], [2]],    // optional: the rhythm bar by bar,
 *                                        // in place of rhythmPalette
 *     maxLeap: 2,                       // largest jump, in scale degrees;
 *                                        // smaller leaps are likelier, and
 *                                        // none is a tritone
 *     rhythmsByMetre: { 2: [[1,1]], 3: [[2,1]] }, // optional: palettes by beats
 *                                        // in a bar, in place of beatsPerBar and
 *                                        // rhythmPalette; one is chosen per call
 *     ranges: [{ above: 4, below: 3 }],  // optional: one is chosen per call, in
 *                                        // place of range
 *     noteCount: [4, 7],                // optional: fewest and most notes
 *     startsOn: "tonic" | "mediant" | "dominant" | "free" | ["tonic","mediant"],
 *     endsOn: "tonic" | "tonicChord" | "free",
 *     soundsThird: true,                // optional: the melody includes the
 *                                        // 3rd that makes it major or minor
 *     soundsTonic: true,                // optional: it includes the key note
 *     reaches: { degree: 4, chance: 0.75 }, // optional: how often it must touch
 *                                        // a degree
 *     spans: { degrees: 5, chance: 0.5 }, // optional: how often its lowest and
 *                                        // highest notes must be this far apart
 *     leap: { from: -3, to: 0, chance: 0.5 }, // optional: the ONE exception to
 *                                        // maxLeap allowed - a jump straight
 *                                        // from degree `from` to degree `to`
 *                                        // whenever the walk lands on `from`.
 *   }
 *
 * generateMelody returns:
 *   { key, mode, tonicMidi, notes: [midi...], durations: [beats...],
 *     degrees: [scaleDegree...], bars, beatsPerBar }
 * where notes.length === durations.length === degrees.length. A melody never
 * stays on one note throughout.
 *
 * Default export: the module's API object.
 */
import M from "../../music.js";
import helpers from "../helpers.js";

const { drawUntil } = helpers;

const MAJOR_STEPS = M.scaleOffsets("major");
const MINOR_STEPS = M.scaleOffsets("naturalMinor");
const START_DEGREE = { tonic: 0, mediant: 2, dominant: 4 };

// Semitone offset of an integer scale degree (0 = tonic) in the given mode,
// for any degree including negatives and those beyond one octave.
function degreeSemitone(deg, mode) {
  const steps = mode === "minor" ? MINOR_STEPS : MAJOR_STEPS;
  const oct = Math.floor(deg / 7);
  const idx = ((deg % 7) + 7) % 7;
  return oct * 12 + steps[idx];
}

function clamp(x, lo, hi) { return Math.max(lo, Math.min(hi, x)); }

const LEAP_SIZES = [2, 3, 4, 5, 6, 7];

function isTritone(a, b, mode) {
  return Math.abs(degreeSemitone(b, mode) - degreeSemitone(a, mode)) % 12 === 6;
}

function startDegree(startsOn, rng, min, max) {
  const choice = Array.isArray(startsOn) ? rng.pick(startsOn) : (startsOn || "tonic");
  if (choice === "free") return rng.int(min, max);
  return START_DEGREE[choice] != null ? START_DEGREE[choice] : 0;
}

function pcOf(midi) { return ((midi % 12) + 12) % 12; }

// Scale-degree number (tonic 0, counting up through octaves) of an in-key
// note, or null for a note outside the key. A minor key accepts both forms
// of its 6th and 7th.
const DEGREE_OF = {
  major: { 0: 0, 2: 1, 4: 2, 5: 3, 7: 4, 9: 5, 11: 6 },
  minor: { 0: 0, 2: 1, 3: 2, 5: 3, 7: 4, 8: 5, 9: 5, 10: 6, 11: 6 },
};
const INTERVAL_SEMIS = { 0: [0], 1: [1, 2], 2: [3, 4], 3: [5], 4: [7], 5: [8, 9], 7: [12] };

function absoluteDegree(midi, tonicPc, mode) {
  const rel = midi - tonicPc;
  const deg = DEGREE_OF[mode][pcOf(rel)];
  return deg == null ? null : Math.floor(rel / 12) * 7 + deg;
}

// Melodic intervals a singer or listener would hear as faults: a note
// outside the key, a chromatic step between two forms of one degree, an
// augmented or diminished interval, a 7th, or a leap wider than an octave.
// Returns a description of each.
function melodicFaults(notes, tonicPc, mode) {
  const faults = [];
  notes.forEach(function (n, i) {
    if (absoluteDegree(n, tonicPc, mode) == null) faults.push(`note ${i} is outside the key`);
  });
  for (let i = 1; i < notes.length; i++) {
    const a = absoluteDegree(notes[i - 1], tonicPc, mode);
    const b = absoluteDegree(notes[i], tonicPc, mode);
    if (a == null || b == null) continue;
    const steps = Math.abs(b - a);
    const semis = Math.abs(notes[i] - notes[i - 1]);
    const allowed = INTERVAL_SEMIS[steps];
    if (!allowed || allowed.indexOf(semis) === -1) faults.push(`notes ${i - 1}-${i}: ${steps} steps, ${semis} semitones`);
  }
  return faults;
}

// Whether two notes of a key sounding together are a 3rd, 5th, 6th, octave or
// unison as written: a diminished 4th sounds like a 3rd but is not one.
function consonant(a, b, tonicPc, mode) {
  const steps = Math.abs(absoluteDegree(a, tonicPc, mode) - absoluteDegree(b, tonicPc, mode)) % 7;
  return [0, 2, 4, 5].includes(steps) && INTERVAL_SEMIS[steps].includes(Math.abs(a - b) % 12);
}

// A minor line with its 7th raised where it climbs to the tonic, and its 6th
// where it climbs to that raised 7th.
function raiseLeadingNotes(notes, tonicPc, mode) {
  if (mode !== "minor") return notes;
  const out = notes.slice();
  for (let i = out.length - 2; i >= 0; i--) {
    const rel = pcOf(out[i] - tonicPc);
    const climb = out[i + 1] - out[i];
    if ((rel === 10 && climb === 2) || (rel === 8 && climb === 3)) out[i] += 1;
  }
  return out;
}

// A constrained random walk over scale degrees. Mostly stepwise, with the
// occasional leap up to maxLeap that then steps back the other way (a natural
// melodic tendency), bounded by the range, starting on the requested degree
// and - when endsOn is "tonic" - steered so the phrase can still reach the
// tonic in the notes that remain without ever exceeding maxLeap.
//
// spec.leap adds a single named exception to maxLeap: whenever the walk is
// sitting exactly on degree `leap.from`, the next note may jump straight to
// `leap.to` instead of moving by the usual step/leap rule (e.g. the rising
// dominant-to-tonic 4th permitted in exam-board grade 5+ sight-singing, where
// every other interval must be a step).
function walkDegrees(rng, n, spec, mode) {
  const below = (spec.range && spec.range.below) || 0;
  const above = (spec.range && spec.range.above != null) ? spec.range.above : 2;
  const min = -below, max = above;
  const maxLeap = spec.maxLeap || 1;
  const endTonic = !spec.endsOn || spec.endsOn === "tonic";
  const leap = spec.leap;

  const degs = [clamp(startDegree(spec.startsOn, rng, min, max), min, max)];
  for (let i = 1; i < n; i++) {
    if (endTonic && i === n - 1) { degs.push(0); break; } // land on the tonic
    const prev = degs[i - 1];
    if (leap && prev === leap.from) {
      // Once sitting on the leap's departure point, a stepwise move away
      // from it is only safe if the tonic remains reachable afterwards
      // (within maxLeap per remaining note); otherwise the leap - the only
      // way left to close the distance - must fire now rather than being
      // left to chance.
      const remaining = (n - 1) - i;
      const bestStep = prev + Math.sign(0 - prev);
      const mustLeap = endTonic && Math.abs(bestStep) > remaining * maxLeap;
      if (mustLeap || rng.bool(leap.chance != null ? leap.chance : 0.4)) {
        degs.push(clamp(leap.to, min, max));
        continue;
      }
    }
    const lastMove = i >= 2 ? degs[i - 1] - degs[i - 2] : 0;
    let move;
    if (Math.abs(lastMove) >= 2) {
      move = -Math.sign(lastMove); // step back after a leap
    } else {
      const canLeap = maxLeap >= 2 && rng.bool(0.25);
      const size = canLeap ? rng.pickWeighted(LEAP_SIZES.slice(0, maxLeap - 1), (s) => 1 / (s - 1)) : 1;
      move = (rng.bool() ? 1 : -1) * size;
    }
    let next = clamp(prev + move, min, max);
    if (next === prev) next = clamp(prev + (rng.bool() ? 1 : -1), min, max);
    // Reachability: with R steps left to reach the tonic, the note must stay
    // within R*maxLeap of it, or the closing step would have to be a bigger
    // leap than allowed. Pull it back toward the tonic when it strays too far
    // - unless it has landed exactly on the leap exception's departure
    // point, which is allowed to sit outside that bound since the named
    // leap (not a stepwise close) can cover the remaining distance.
    if (endTonic && !(leap && next === leap.from)) {
      const bound = ((n - 1) - i) * maxLeap;
      if (next > bound) next = bound;
      else if (next < -bound) next = -bound;
    }
    // Swap a tritone for the shortest move toward the tonic that keeps it
    // reachable: a step, or a 3rd from the edge of a wide range.
    if (isTritone(prev, next, mode)) {
      const bound = endTonic ? ((n - 1) - i) * maxLeap : Infinity;
      next = prev - Math.sign(prev);
      if (Math.abs(next) > bound) next -= Math.sign(prev);
    }
    degs.push(next);
  }
  return degs;
}

// Pick a rhythm: the spec's own bar-by-bar rhythms, or one per-bar pattern per
// bar, concatenated. When neither is given, fall back to an isochronous bar of
// crotchets.
function chooseRhythm(rng, spec) {
  if (spec.rhythms) return spec.rhythms.flat();
  const bars = spec.bars || 1;
  const beatsPerBar = spec.beatsPerBar || 4;
  const palette = (spec.rhythmPalette && spec.rhythmPalette.length)
    ? spec.rhythmPalette
    : [Array(beatsPerBar).fill(1)];
  const durations = [];
  for (let b = 0; b < bars; b++) durations.push(...rng.pick(palette));
  return durations;
}

// Shift the whole phrase by octaves so it sits within a comfortable singing
// register (roughly G3-G5), keeping every note's pitch class and the melody's
// shape intact.
function fitRegister(notes) {
  const LOW = 55, HIGH = 79; // G3 .. G5
  const out = notes.slice();
  let guard = 0;
  while (Math.max(...out) > HIGH && guard++ < 4) for (let i = 0; i < out.length; i++) out[i] -= 12;
  guard = 0;
  while (Math.min(...out) < LOW && guard++ < 4) for (let i = 0; i < out.length; i++) out[i] += 12;
  return out;
}

// A spec with its choices between metres, ranges and demands made, so that a
// caller which redraws melodies until one fits does not favour the easier ones.
function settleSpec(rng, spec) {
  const out = Object.assign({}, spec);
  if (spec.rhythmsByMetre) {
    out.beatsPerBar = Number(rng.pick(Object.keys(spec.rhythmsByMetre)));
    out.rhythmPalette = spec.rhythmsByMetre[out.beatsPerBar];
    delete out.rhythmsByMetre;
  }
  if (spec.ranges) {
    out.range = rng.pick(spec.ranges);
    delete out.ranges;
  }
  for (const demand of ["reaches", "spans"]) {
    if (spec[demand] && !rng.bool(spec[demand].chance)) delete out[demand];
    else if (spec[demand]) out[demand] = Object.assign({}, spec[demand], { chance: 1 });
  }
  return out;
}

const widthOf = (line) => Math.max(...line) - Math.min(...line);

// Whether a line of scale degrees has what `spec` asks of a finished melody.
function meetsDemands(degrees, spec) {
  const sounds = (degree) => degrees.some((d) => (d + 7) % 7 === degree);
  return widthOf(degrees) > 0
    && (!spec.soundsThird || sounds(START_DEGREE.mediant))
    && (!spec.soundsTonic || sounds(START_DEGREE.tonic))
    && (spec.endsOn !== "tonicChord" || isTonicChord(degrees[degrees.length - 1]))
    && (!spec.reaches || degrees.includes(spec.reaches.degree))
    && (!spec.spans || widthOf(degrees) >= spec.spans.degrees);
}

const MELODY_TRIES = 2000;

function generateMelody(rng, wanted) {
  const spec = settleSpec(rng, wanted);
  const mode = spec.mode === "either" ? (rng.bool() ? "major" : "minor") : (spec.mode || "major");
  const keyList = (mode === "minor" && spec.minorKeys) ? spec.minorKeys : spec.keys;
  const key = rng.pick(keyList);
  const [fewest, most] = spec.noteCount || [1, Infinity];
  const tonicPc = M.pitchClass(key);
  const tonicMidi = 60 + tonicPc;
  const { durations, degrees, notes } = drawUntil(() => {
    const durations = drawUntil(() => chooseRhythm(rng, spec), (d) => d.length >= fewest && d.length <= most);
    const degrees = walkDegrees(rng, durations.length, spec, mode);
    return { durations, degrees, notes: raiseLeadingNotes(degrees.map((d) => tonicMidi + degreeSemitone(d, mode)), tonicPc, mode) };
  }, (m) => meetsDemands(m.degrees, spec) && !melodicFaults(m.notes, tonicPc, mode).length, MELODY_TRIES);
  return {
    key: key, mode: mode, tonicMidi: tonicMidi,
    notes: fitRegister(notes), durations: durations, degrees: degrees,
    bars: spec.bars || 1, beatsPerBar: spec.beatsPerBar || 4,
  };
}

// Whether every note of a crotchet or longer starts on a beat.
function onTheBeat(durations) {
  let at = 0;
  return durations.every((d) => {
    const fits = d < 1 || Number.isInteger(at);
    at += d;
    return fits;
  });
}

const NOTE_LENGTHS = [0.5, 1, 1.5, 2, 3];

// The ways to change the rhythm of a melody's first or last bar and keep the
// bar full: one of two neighbouring notes takes some of the other's time.
// Each is { index, longer, durations }, `index` being the first of the two and
// `longer` whether it is the one that grows.
function rhythmChanges(melody, position) {
  const { durations, beatsPerBar } = melody;
  const total = durations.reduce((sum, d) => sum + d, 0);
  const barStart = position === "beginning" ? 0 : total - beatsPerBar;
  const out = [];
  let at = 0;
  for (let i = 0; i < durations.length - 1; i++) {
    const both = durations[i] + durations[i + 1];
    if (at >= barStart && at + both <= barStart + beatsPerBar) {
      for (const first of NOTE_LENGTHS) {
        if (first === durations[i] || !NOTE_LENGTHS.includes(both - first)) continue;
        const changed = durations.slice();
        changed[i] = first;
        changed[i + 1] = both - first;
        if (onTheBeat(changed)) out.push({ index: i, longer: first > durations[i], durations: changed });
      }
    }
    at += durations[i];
  }
  return out;
}

// A changed copy of `melody` for the spot-the-change tasks, near its beginning
// or its end: { kind, position, index, original, modified }. A "pitch" change
// moves one of the first or last two notes by a step, `direction` "up" or
// "down". A "rhythm" change, made only with `allowRhythm`, moves the join
// between two notes of the first or last bar, `longer` saying whether the first
// of them grew; the phrase is as long as before. `kind`, `position` and `longer`
// may be fixed in `opts`. A phrase too short for the two places to be apart, or
// with no rhythm to change where one is asked for, throws.
function generateChange(rng, melody, opts) {
  const { allowRhythm = false, kind = allowRhythm && rng.bool() ? "rhythm" : "pitch",
    position = rng.bool() ? "beginning" : "end", longer } = opts || {};
  const { notes, durations, mode } = melody;
  const change = (fields, modified) => Object.assign({ kind, position }, fields,
    { original: { notes: notes.slice(), durations: durations.slice() }, modified });

  if (kind === "rhythm") {
    const ways = rhythmChanges(melody, position).filter((w) => longer == null || w.longer === longer);
    if (!ways.length) throw new Error("No rhythm to change");
    const way = rng.pick(ways);
    return change({ index: way.index, longer: way.longer }, { notes: notes.slice(), durations: way.durations });
  }

  const tonicPc = M.pitchClass(melody.key);
  // The changed note moves by a step, and leaves no 7th climbing to the tonic unraised.
  const wellFormed = ({ modified, index }) => Math.abs(modified.notes[index] - notes[index]) <= 2
    && !melodicFaults(modified.notes, tonicPc, mode).length
    && raiseLeadingNotes(modified.notes, tonicPc, mode).every((n, i) => n === modified.notes[i]);
  return drawUntil(() => {
    const fromEdge = rng.int(0, Math.min(2, Math.floor(notes.length / 2)) - 1);
    const index = position === "beginning" ? fromEdge : notes.length - 1 - fromEdge;
    const dir = rng.bool() ? 1 : -1;
    const degree = melody.degrees[index];
    const raisedBy = pcOf(notes[index] - melody.tonicMidi - degreeSemitone(degree, mode));
    const moved = notes.slice();
    moved[index] += degreeSemitone(degree + dir, mode) - degreeSemitone(degree, mode) - raisedBy;
    return change({ index, direction: dir > 0 ? "up" : "down" }, { notes: moved, durations: durations.slice() });
  }, wellFormed);
}

// A melody for `spec` and its changed copy, as { melody, change }. What changes,
// and where, is settled before the melody is drawn, and every melody could have
// had its rhythm changed at either end, so the first playing gives nothing away.
function generateChangedPhrase(rng, spec, { allowRhythm = false } = {}) {
  const kind = allowRhythm && rng.bool() ? "rhythm" : "pitch";
  const position = rng.bool() ? "beginning" : "end";
  const longer = kind === "rhythm" ? rng.bool() : undefined;
  const melody = drawUntil(() => generateMelody(rng, spec), (m) => ["beginning", "end"].every((place) =>
    rhythmChanges(m, place).some((w) => place !== position || longer == null || w.longer === longer)));
  return { melody, change: generateChange(rng, melody, { kind, position, longer }) };
}

// Consonant harmonic intervals, in semitones (ignoring octave doublings):
// minor/major 3rd, perfect 5th, minor/major 6th, octave. Perfect consonances
// (5th, octave/unison) are tracked separately so parallels can be forbidden.
const CONSONANT_SEMIS = [3, 4, 7, 8, 9, 12];
const PERFECT_SEMIS = new Set([0, 7, 12]);

function scalePcSet(key, mode) {
  const steps = mode === "minor" ? MINOR_STEPS : MAJOR_STEPS;
  const tonic = M.pitchClass(key);
  return new Set(steps.map((s) => (tonic + s) % 12));
}

// Build a genuinely independent companion line for a generated melody: a
// first-species-style counterpoint where every note forms a consonance with
// the melody, the companion stays diatonic, and parallel perfect 5ths/octaves
// are forbidden (so the two lines are not locked in parallel thirds).
// `direction` places it below (default) or above. Where the melody ends on a
// note of the tonic chord, so does the companion.
function generateCompanion(rng, melody, opts) {
  const { degrees } = melody;
  const settled = isTonicChord(degrees[degrees.length - 1]);
  return drawUntil(() => drawCompanion(rng, melody, Object.assign(settled ? { endsOn: TONIC_CHORD } : {}, opts)), (line) => line !== null);
}

const TONIC_CHORD = ["tonic", "mediant", "dominant"];
const isTonicChord = (degree) => TONIC_CHORD.some((name) => START_DEGREE[name] === ((degree % 7) + 7) % 7);

// Whether two lines have the same shape from start to finish.
function locked(a, b) {
  const other = M.directions(b);
  return M.directions(a).every((move, i) => move === other[i]);
}

// Whether two lines move in opposite directions at least as often as in the same one.
function independent(a, b) {
  const other = M.directions(b);
  const products = M.directions(a).map((move, i) => move * other[i]);
  const contrary = products.filter((x) => x < 0).length;
  return contrary > 0 && contrary >= products.filter((x) => x > 0).length;
}

// Whether a line moves to its last note, by no more than a 5th.
function movesHome(line) {
  const last = Math.abs(line[line.length - 1] - line[line.length - 2]);
  return last > 0 && last <= 7;
}

// About one draw in twenty of a three-part phrase fits.
const PARTS_TRIES = 2000;

// A phrase in two or three parts: a melody for `spec`, which must end on the
// tonic, and the lines below it, as { melody, lines } with the top line first.
// Every line is consonant with each above it, has a shape of its own and spans
// at most an octave. The lowest closes on the tonic and a middle one on the
// 3rd, so the key is heard.
function generateParts(rng, wanted, count) {
  const spec = settleSpec(rng, wanted);
  const endings = count === 3 ? ["mediant", "tonic"] : ["tonic"];
  return drawUntil(() => {
    const melody = generateMelody(rng, spec);
    const lines = [melody.notes];
    if (!movesHome(melody.notes)) return null;
    for (const ending of endings) {
      const above = Object.assign({}, melody, { notes: lines[lines.length - 1] });
      const line = drawCompanion(rng, above, { endsOn: [ending], maxRange: 12, others: lines });
      if (!line || !movesHome(line) || lines.some((other) => locked(other, line))) return null;
      lines.push(line);
    }
    return independent(melody.notes, lines[lines.length - 1]) ? { melody, lines } : null;
  }, (parts) => parts !== null, PARTS_TRIES);
}

// Whether `line` ever moves in parallel 5ths, octaves or unisons with `notes`.
function parallelPerfects(line, notes) {
  const apart = (i) => Math.abs(line[i] - notes[i]) % 12;
  return line.some((n, i) => i > 0 && n !== line[i - 1] && PERFECT_SEMIS.has(apart(i)) && apart(i) === apart(i - 1)
    && Math.sign(n - line[i - 1]) === Math.sign(notes[i] - notes[i - 1]));
}

// A companion line, or null when a note has no candidate that fits. Besides
// generateCompanion's `direction`: `maxRange` is the widest span of the line in
// semitones, `endsOn` lists the degrees ("tonic", "mediant", "dominant") it may
// end on, and `others` the lines it must go with, by default the melody alone.
function drawCompanion(rng, melody, opts) {
  const below = opts.direction !== "above";
  const { mode } = melody;
  const tonicPc = M.pitchClass(melody.key);
  const pcs = scalePcSet(melody.key, mode);
  const endPcs = opts.endsOn && opts.endsOn.map((name) => pcOf(tonicPc + degreeSemitone(START_DEGREE[name], mode)));
  const others = opts.others || [melody.notes];
  let line = [];
  for (let i = 0; i < melody.notes.length; i++) {
    const t = melody.notes[i];
    const extended = (midi) => raiseLeadingNotes([...line, midi], tonicPc, mode);
    const closes = endPcs && i === melody.notes.length - 1;
    // Candidate companion pitches a consonant interval below (or above) that
    // are in key.
    const cands = [];
    for (const s of closes ? [0, ...CONSONANT_SEMIS] : CONSONANT_SEMIS) {
      const c = below ? t - s : t + s;
      if (closes ? !endPcs.includes(pcOf(c)) : !pcs.has(pcOf(c))) continue;
      if (opts.maxRange != null && Math.max(c, ...line) - Math.min(c, ...line) > opts.maxRange) continue;
      const soFar = extended(c);
      if (melodicFaults(soFar, tonicPc, mode).length) continue;
      const goesWith = (notes) => soFar.every((n, k) => consonant(n, notes[k], tonicPc, mode)) && !parallelPerfects(soFar, notes);
      if (others.every(goesWith)) cands.push({ midi: c, semi: s });
    }
    if (!cands.length) return null;
    const scored = cands.map(function (cand) {
      let score = rng.float(0, 1);
      // Prefer imperfect consonances (3rds/6ths) for independence and colour.
      if (!PERFECT_SEMIS.has(cand.semi)) score += 1.5;
      // Prefer contrary/oblique motion between the two lines.
      if (i > 0) {
        const tMove = Math.sign(t - melody.notes[i - 1]);
        const cMove = Math.sign(cand.midi - line[i - 1]);
        if (tMove !== 0 && cMove !== 0 && tMove !== cMove) score += 1.0; // contrary
        else if (cMove === 0 || tMove === 0) score += 0.5;               // oblique
      }
      return { cand: cand, score: score };
    }).sort(function (a, b) { return b.score - a.score; });
    const chosen = scored[0].cand;
    line = extended(chosen.midi);
  }
  return line;
}

const api = {
  generateMelody: generateMelody,
  generateChange: generateChange,
  generateChangedPhrase,
  generateCompanion: generateCompanion,
  generateParts: generateParts,
  fitRegister: fitRegister,
  degreeSemitone: degreeSemitone,
  pcOf, DEGREE_OF, melodicFaults,
};

export default api;
