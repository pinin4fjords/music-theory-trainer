/* rhythm-grade.js - pure timing analysis for the tap-the-pulse and clap-back
 * aural tasks. No Web Audio, no DOM: energy envelopes and timestamp arrays in,
 * scores out, so the scoring can be unit-tested without a real microphone.
 *
 *   detectOnsets(frames, opts)      energy envelope -> onset times (ms)
 *   gradeClap(targetIOIs, onsets)   clapped rhythm vs target inter-onset gaps
 *   gradeTaps({taps, accents, ...}) tap-along pulse: stability, tempo, phase, accent
 *   strongByVelocity(velocities)    which piano taps were played as accents
 *
 * Default export: the module's API object.
 */

import music from "./music.js";
import audioInput from "./audio-input.js";
import singGrade from "./sing-grade.js";

const { extrasFeedback, median, notesWere, qualityFor, straysFeedback } = singGrade;

function mod(a, m) {
  return ((a % m) + m) % m;
}

function clamp01(x) {
  return x < 0 ? 0 : x > 1 ? 1 : x;
}

// Successive differences of a sorted timestamp array (the inter-onset
// intervals). n timestamps yield n-1 intervals.
function toIOIs(times) {
  const out = [];
  for (let i = 1; i < times.length; i++) out.push(times[i] - times[i - 1]);
  return out;
}

// Peak-pick onsets from an energy envelope. `frames` is a sequence of
// non-negative energy readings (e.g. per-frame RMS) spaced `hopMs` apart. An
// onset is a local maximum that rises sharply above the recent local baseline
// and clears an absolute floor, with a refractory gap so one clap's decay
// ripple can't register twice. Returns onset times in milliseconds.
function detectOnsets(frames, opts) {
  opts = opts || {};
  const hopMs = opts.hopMs != null ? opts.hopMs : audioInput.ONSET_HOP_MS;
  const refractoryMs = opts.refractoryMs != null ? opts.refractoryMs : 90;
  const ratio = opts.ratio != null ? opts.ratio : 1.8;
  const windowFrames = opts.windowFrames != null ? opts.windowFrames : 8;
  const floor = opts.floor != null ? opts.floor : 0.008;
  const floorFrac = opts.floorFrac != null ? opts.floorFrac : 0.08;

  const n = frames.length;
  if (n === 0) return [];

  let globalMax = 0;
  for (let i = 0; i < n; i++) if (frames[i] > globalMax) globalMax = frames[i];
  const absFloor = Math.max(floor, globalMax * floorFrac);

  const onsets = [];
  let lastOnsetFrame = -Infinity;
  for (let i = 1; i < n; i++) {
    let sum = 0, cnt = 0;
    for (let j = Math.max(0, i - windowFrames); j < i; j++) { sum += frames[j]; cnt++; }
    const baseline = cnt ? sum / cnt : 0;
    const rising = frames[i] > frames[i - 1];
    const isLocalMax = i + 1 >= n || frames[i] >= frames[i + 1];
    const strong = frames[i] >= absFloor && frames[i] >= baseline * ratio;
    if (rising && isLocalMax && strong && (i - lastOnsetFrame) * hopMs >= refractoryMs) {
      onsets.push(i * hopMs);
      lastOnsetFrame = i;
    }
  }
  return onsets;
}

// A sound this many times the rhythm's longest gap away from it, both as played and
// at the tempo clapped, is a noise beside the rhythm.
const APART_GAPS = 1.5;

// The ways to leave sounds or notes out at the ends of a match, fewest first and
// the end before the start, as a missed clap is likelier to be the last.
const LEFT_OUT = [0, 1, 2].flatMap(function (before) { return [0, 1, 2].map(function (after) { return { before, after }; }); });

// These choose between readings with equally many mistakes: a slip is likelier at
// the ends than among the claps that match, and a sound is likelier to be a clap
// than a noise.
const SLIP_AMONG = 0.003;
const NOISE = 0.02;

// `claps` and `notes` are times in ms at the same tempo.
function gapInTime(claps, notes, tolerance, clap, nextClap, note, nextNote) {
  const expected = notes[nextNote] - notes[note];
  return Math.abs(claps[nextClap] - claps[clap] - expected) <= tolerance * expected;
}

// Match claps to notes, first to first and last to last, with the fewest mistakes
// between: a gap out of time, or an extra or missed clap. A slip costs nothing more
// if the claps either side of it kept to the rhythm, or if it only held the rhythm
// up. Returns the gaps in time less the extra claps as `value`, and the `steps`
// from each clap matched to the next, as `{ from, note, extras, inTime }`: the
// notes it runs between, the extra claps in it, and whether it was in time.
function matchClaps(claps, notes, tolerance) {
  const lastClap = claps.length - 1;
  const lastNote = notes.length - 1;
  // best[clap][note]: the best match up to that clap, given that it is that note.
  const best = claps.map(function () { return new Array(notes.length).fill(null); });
  best[0][0] = { value: 0, prev: null, step: null };
  function extend(clap, note, nextClap, nextNote) {
    const inTime = gapInTime(claps, notes, tolerance, clap, nextClap, note, nextNote)
      || gapInTime(claps, notes, tolerance, clap, clap + 1, note, note + 1);
    const extras = nextClap - clap - 1;
    const missed = nextNote - note - 1;
    const prev = best[clap][note];
    const known = best[nextClap][nextNote];
    const value = prev.value + (inTime ? 1 : 0) - extras - SLIP_AMONG * (extras + missed);
    if (known && value <= known.value) return;
    best[nextClap][nextNote] = { value, prev, step: { from: note, note: nextNote, extras, inTime } };
  }
  for (let clap = 0; clap < lastClap; clap++) {
    for (let note = 0; note < lastNote; note++) {
      if (!best[clap][note]) continue;
      for (let next = clap + 1; next <= lastClap; next++) extend(clap, note, next, note + 1);
      for (let next = note + 2; next <= lastNote; next++) extend(clap, note, clap + 1, next);
    }
  }
  const steps = [];
  for (let at = best[lastClap][lastNote]; at.prev; at = at.prev) steps.unshift(at.step);
  return { value: best[lastClap][lastNote].value, steps };
}

// How far the gaps clapped are from a rhythm's, whatever the tempo: the spread of
// the ratios between them, as logarithms, so that a long gap counts no more than a
// short one.
function distance(gaps, rhythm) {
  const ratios = gaps.map(function (gap, i) { return Math.log(Math.max(1, gap) / rhythm[i]); });
  const mean = ratios.reduce(function (sum, r) { return sum + r; }, 0) / ratios.length;
  return ratios.reduce(function (sum, r) { return sum + (r - mean) ** 2; }, 0);
}

// How much nearer to another rhythm a take must be, as a share of its distance from
// the one asked for. Between the two, loose timing gets the benefit of the doubt.
const NEARER = 0.5;

// The one of `others` that the gaps clapped are nearest to, if they are clearly nearer
// to it than to the target.
function nearerRhythm(gaps, targets, others) {
  let nearest = null;
  let least = NEARER * distance(gaps, targets);
  others.forEach(function (rhythm) {
    const away = distance(gaps, rhythm);
    if (away < least) { least = away; nearest = rhythm; }
  });
  return nearest;
}

// Read a take as a rhythm. It is `exact` if every note has a clap, in order, with
// nothing else but noises, at least `passScore` of the gaps are in time, and it is
// not clearly nearer to one of `others`.
// Otherwise this is the reading with the fewest mistakes, trying each way to leave
// out a few sounds or notes at its ends. The tempo is set by the claps matched,
// first to last. Returns null if nothing matches, otherwise `exact` and
//   inTime   gaps in time
//   worth    the gaps it earns credit for: those in time less the extra claps, or if it
//            is nearer to another rhythm, those the two share, or half if that is more
//   nearer   whether it is nearer to another rhythm
//   extras   `{ after }` for each extra clap, the note it follows (-1: before the first)
//   missed   notes with no clap
//   strays   noises
function readClaps(targets, onsets, { tolerance, passScore, others }) {
  const written = [0];
  targets.forEach(function (gap, i) { written.push(written[i] + gap); });
  const longest = Math.max.apply(null, targets);
  const m = onsets.length;
  const n = written.length;

  // The claps and notes left at a common tempo, with the gaps between the sounds
  // left out, outwards from the claps, and the gap that sets a noise apart.
  function leaving(clapsOut, notesOut) {
    const claps = onsets.slice(clapsOut.before, m - clapsOut.after);
    const kept = written.slice(notesOut.before, n - notesOut.after);
    if (claps.length < 2 || kept.length < 2) return null;
    const scale = (claps[claps.length - 1] - claps[0]) / (kept[kept.length - 1] - kept[0]);
    if (!(scale > 0)) return null;
    return {
      claps,
      notes: kept.map(function (t) { return (t - kept[0]) * scale; }),
      apart: APART_GAPS * longest * Math.max(1, scale),
      gapsBefore: toIOIs(onsets.slice(0, clapsOut.before + 1)).reverse(),
      gapsAfter: toIOIs(onsets.slice(m - clapsOut.after - 1)),
    };
  }

  for (const clapsOut of LEFT_OUT) {
    const strays = clapsOut.before + clapsOut.after;
    const left = m - strays === n ? leaving(clapsOut, LEFT_OUT[0]) : null;
    if (!left || [left.gapsBefore, left.gapsAfter].some(function (gaps) { return gaps.length && gaps[0] < left.apart; })) continue;
    const inTime = targets.map(function (_, i) { return gapInTime(left.claps, left.notes, tolerance, i, i + 1, i, i + 1); });
    if (inTime.filter(Boolean).length < passScore * targets.length) continue;
    const other = nearerRhythm(toIOIs(left.claps), targets, others);
    const count = inTime.filter(Boolean).length;
    const shared = other ? inTime.filter(function (ok, i) { return ok && other[i] === targets[i]; }).length : count;
    return { exact: !other, nearer: !!other, inTime: count, worth: Math.max(shared, count / 2), extras: [], missed: [], strays };
  }

  // A sound and a note left out at the same end are a clap out of time. Of any other
  // sounds, going outwards, those from the first one apart are noises.
  function extrasBeyond(gaps, notesOut, apart) {
    return gaps.slice(notesOut).concat(Infinity).findIndex(function (gap) { return gap >= apart; });
  }
  let best = null;
  for (const clapsOut of LEFT_OUT) {
    for (const notesOut of LEFT_OUT) {
      const left = leaving(clapsOut, notesOut);
      if (!left) continue;
      const { value, steps } = matchClaps(left.claps, left.notes, tolerance);
      const extrasBefore = extrasBeyond(left.gapsBefore, notesOut.before, left.apart);
      const extrasAfter = extrasBeyond(left.gapsAfter, notesOut.after, left.apart);
      const strays = Math.max(0, clapsOut.before - notesOut.before) + Math.max(0, clapsOut.after - notesOut.after) - extrasBefore - extrasAfter;
      const total = value - extrasBefore - extrasAfter - NOISE * strays;
      if (!best || total > best.total) best = { total, steps, clapsOut, notesOut, extrasBefore, extrasAfter, strays };
    }
  }
  if (!best) return null;

  const { steps, clapsOut, notesOut } = best;
  const extras = new Array(best.extrasBefore).fill({ after: -1 });
  steps.forEach(function (step) {
    for (let k = 0; k < step.extras; k++) extras.push({ after: step.from + notesOut.before });
  });
  const clapped = new Set([0].concat(steps.map(function (step) { return step.note; })).map(function (i) { return i + notesOut.before; }));
  for (let k = 1; k <= Math.min(clapsOut.before, notesOut.before); k++) clapped.add(notesOut.before - k);
  for (let k = 0; k < Math.min(clapsOut.after, notesOut.after); k++) clapped.add(n - notesOut.after + k);
  for (let k = 0; k < best.extrasAfter; k++) extras.push({ after: Math.max.apply(null, [...clapped]) });
  const inTime = steps.filter(function (step) { return step.inTime; }).length;
  return {
    exact: false,
    nearer: false,
    inTime,
    worth: inTime - extras.length,
    extras,
    missed: written.map(function (_, i) { return i; }).filter(function (i) { return !clapped.has(i); }),
    strays: best.strays,
  };
}

// A reading with more mistakes than this share of the gaps says little about which
// clap was which, so its slips are only counted.
const PLACEABLE = 0.5;

// Grade a clapped rhythm against target inter-onset intervals. Tempo is
// normalised out (a correct rhythm clapped fast or slow still passes): the tempo
// is set by the claps, then each interval is checked against its scaled target
// within `tolerance` (a fraction of that interval). An extra or missed clap is one
// mistake but never passes, as it makes a different rhythm. A noise apart from the
// rhythm is no mistake.
//
// targetIOIs and onsetTimes are in ms. opts.others are the gaps of other rhythms this
// one could be taken for, at the same tempo: a take clearly nearer to one of them is
// that rhythm, and fails.
// The result's `matched` is the gaps in time, `score` the share of them it is worth,
// and `quality` is the credit earned, which agrees with `pass`.
function gradeClap(targetIOIs, onsetTimes, opts) {
  opts = opts || {};
  const tolerance = opts.tolerance != null ? opts.tolerance : 0.28;
  const passScore = opts.passScore != null ? opts.passScore : 0.75;

  const targets = targetIOIs || [];
  const onsets = (onsetTimes || []).slice().sort(function (a, b) { return a - b; });
  const expected = targets.length;

  const result = {
    expectedOnsets: expected + 1,
    detectedOnsets: onsets.length,
    matched: 0,
    total: expected,
    extras: [],
    missed: [],
    strays: 0,
    countOk: onsets.length === expected + 1,
    score: 0,
    quality: 0,
    pass: false,
    feedback: "",
  };

  if (onsets.length === 0) {
    result.feedback = "No claps detected. Try again, clapping firmly.";
    return result;
  }
  if (expected === 0 || onsets.length === 1) {
    result.feedback = "Only one clap detected. Clap the whole rhythm.";
    return result;
  }

  const match = readClaps(targets, onsets, { tolerance, passScore, others: opts.others || [] });
  if (match) {
    result.matched = match.inTime;
    result.extras = match.extras;
    result.missed = match.missed;
    result.strays = match.strays;
    result.detectedOnsets -= match.strays;
    result.countOk = result.detectedOnsets === expected + 1;
    result.score = Math.max(0, match.worth) / expected;
    result.pass = match.exact;
  }
  result.quality = qualityFor(result.pass, result.score);

  const slips = result.score < PLACEABLE ? "" : [
    extrasFeedback(result.extras, "clap"),
    result.missed.length ? notesWere(result.missed, "missed") : "",
  ].filter(Boolean).join("; ");
  if (result.pass) {
    result.feedback = "Rhythm matched.";
  } else if (match && match.nearer) {
    result.feedback = "Close, but nearer to a different rhythm; listen again for the long and short notes.";
  } else if (result.countOk) {
    result.feedback = slips ? `${music.capitalise(slips)}.`
      : `${result.matched} of ${expected} gaps in time; listen again for the long and short notes.`;
  } else {
    const many = result.detectedOnsets > expected + 1;
    result.feedback = `Too ${many ? "many" : "few"} claps (${result.detectedOnsets} for ${expected + 1})`
      + (slips ? `: ${slips}.` : many ? "; clap only the notes you heard." : "; clap every note.");
  }
  result.feedback += straysFeedback(result.strays, "sound", "rhythm");
  return result;
}

// How well the accented taps pick out the downbeats, as F1 over precision
// (accents that were downbeats) and recall (downbeats that were accented), so
// the many correctly unaccented taps can't carry a stray accent to a pass.
// `beats` gives each tap's beat number, beat 0 being a downbeat if `anchored`;
// otherwise every starting phase is tried. Without `beats`, taps are numbered in
// order. Returns 0 when no tap was accented.
function scoreAccents(accents, beatsPerBar, beats, anchored) {
  const n = accents.length;
  if (!n || !beatsPerBar) return 0;
  let numAccents = 0;
  for (let i = 0; i < n; i++) if (accents[i]) numAccents++;
  if (numAccents === 0) return 0;

  let best = 0;
  for (let r = 0; r < (anchored ? 1 : beatsPerBar); r++) {
    let hits = 0, downbeats = 0;
    for (let i = 0; i < n; i++) {
      if (mod((beats ? beats[i] : i) - r, beatsPerBar) !== 0) continue;
      downbeats++;
      if (accents[i]) hits++;
    }
    if (!hits) continue;
    const precision = hits / numAccents;
    const recall = hits / downbeats;
    best = Math.max(best, 2 * precision * recall / (precision + recall));
  }
  return best;
}

// Where the taps sit against a pulse whose first beat sounds at `startMs`:
// the circular mean of each tap's offset from its nearest beat, in beats, in
// [-0.5, 0.5), and each tap's beat number once that offset is removed.
function alignToPulse(taps, beatMs, startMs) {
  let sx = 0, sy = 0;
  taps.forEach(function (t) {
    const a = 2 * Math.PI * (t - startMs) / beatMs;
    sx += Math.cos(a); sy += Math.sin(a);
  });
  const offset = Math.atan2(sy, sx) / (2 * Math.PI);
  const beats = taps.map(function (t) { return Math.round((t - startMs) / beatMs - offset); });
  return { offset: offset, beats: beats };
}

// Accent F1 needed to pass: one missed downbeat in four bars of 4/4 passes,
// a lone accent or accenting every other beat of 4/4 does not.
const ACCENT_PASS = 0.75;

// Largest mean tap offset from the beat, as a fraction of a beat, that still
// counts as tapping with the pulse. Leaves room for output latency the
// browser doesn't report; off-beat taps sit at half a beat.
const PHASE_TOLERANCE = 0.3;

// Smallest jump in velocity that counts as a deliberate change of touch.
const ACCENT_VELOCITY_GAP = 10;

// Split piano taps into strong and normal at the widest gap between their
// sorted velocities. At least half the beats in any metre are weak, so a split
// that leaves under a third of the taps below it is isolating a few stray soft
// taps rather than separating accents, and is skipped. Entries that are null
// (taps not from the piano) come back false. All false when no qualifying gap
// reaches ACCENT_VELOCITY_GAP.
function strongByVelocity(velocities) {
  const played = velocities.filter(function (v) { return v != null; }).sort(function (a, b) { return a - b; });
  let threshold = Infinity;
  let widest = ACCENT_VELOCITY_GAP - 1;
  for (let i = 1; i < played.length; i++) {
    const gap = played[i] - played[i - 1];
    if (i >= played.length / 3 && gap > widest) {
      widest = gap;
      threshold = (played[i] + played[i - 1]) / 2;
    }
  }
  return velocities.map(function (v) { return v != null && v > threshold; });
}

// How far from its beat, in beats, a tap may land for the pulse to be taken up
// again there after a missed or extra tap. Further out, the tapping is uneven.
const RESUME_TOLERANCE = 0.25;

// The first or last tap is extra if it is within this share of a beat of its
// neighbour, as no beat beyond it shows which of the two was due.
const END_TAP_EXTRA = 0.6;

// One missed or extra tap may pass, or one for every this many beats of a long pulse.
const BEATS_PER_SLIP = 8;

// With more slips than one in this many beats, there is no steady beat to speak of.
const BEATS_PER_SLIP_STEADY = 4;

// The share of the pulse that taps must span. It leaves room to join in once the beat
// is clear, and to stop on a long last note.
const PULSE_SPAN = 0.6;
// Someone who listens to this many bars first, then taps to the end, has also done enough.
const BARS_TO_LISTEN = 2;

// Read taps as a pulse with slips in it. Each beat takes the
// tap nearest to where it is due, and any others before that tap are extra. If
// taps resume in time after a longer gap, the beats between were missed. Anything
// else counts as the next beat, unevenly placed. Returns `{ kept, beats, gaps,
// extra, missed }`: the indexes of the taps that are beats, their beat numbers,
// and the length of a beat across each gap between them.
function readPulse(taps) {
  const beatMs = median(toIOIs(taps));
  const between = function (i, j) { return (taps[j] - taps[i]) / beatMs; };
  const first = between(0, 1) < END_TAP_EXTRA && Math.abs(between(0, 2) - 1) > RESUME_TOLERANCE ? 1 : 0;
  const kept = [first];
  const beats = [0];
  let at = first;
  while (at < taps.length - 1) {
    const offBeat = function (i, beat) { return Math.abs(between(at, i) - beat); };
    let next = at + 1;
    while (next + 1 < taps.length && offBeat(next + 1, 1) < offBeat(next, 1)) next++;
    let steps = 1;
    if (offBeat(next, 1) > RESUME_TOLERANCE) {
      next = at + 1;
      const passed = Math.round(between(at, next));
      if (passed > 1 && offBeat(next, passed) <= RESUME_TOLERANCE) steps = passed;
      else if (next === taps.length - 1 && between(at, next) < END_TAP_EXTRA) break;
    }
    kept.push(next);
    beats.push(beats[beats.length - 1] + steps);
    at = next;
  }
  return {
    kept, beats,
    gaps: toIOIs(kept.map(function (i) { return taps[i]; })).map(function (gap, i) { return gap / (beats[i + 1] - beats[i]); }),
    extra: taps.length - kept.length,
    missed: beats[beats.length - 1] + 1 - kept.length,
  };
}

// The mean of some gaps, and their spread as a fraction of it.
function evenness(gaps) {
  const mean = gaps.reduce(function (sum, g) { return sum + g; }, 0) / gaps.length;
  const variance = gaps.reduce(function (sum, g) { return sum + (g - mean) * (g - mean); }, 0) / gaps.length;
  return { mean: mean, cv: mean > 0 ? Math.sqrt(variance) / mean : 1 };
}

function slipsFeedback(pulse) {
  return [[pulse.missed, "missed"], [pulse.extra, "extra"]]
    .filter(function (slip) { return slip[0]; })
    .map(function (slip) { return `${slip[0]} ${slip[1]} ${slip[0] === 1 ? "tap" : "taps"}`; })
    .join(" and ");
}

// Grade a tap-along-the-pulse attempt.
//   input.taps         array of tap timestamps (ms)
//   input.accents      parallel booleans: which taps were the strong beat
//   input.targetBeatMs the played pulse's beat period (for tempo accuracy)
//   input.startMs      when the pulse's first downbeat sounded, on the taps'
//                      clock (for phase, and to pin accents to its downbeats)
//   input.beatsPerBar  bar length (for accent grading)
//   input.totalBeats   how many beats were played (to tell if the taps stopped short)
// A missed or extra tap costs its share of tempoStability, and does not count as
// unevenness; `missed` and `extra` count them.
// Returns component scores in [0,1] (tempoStability, tempoAccuracy, accent),
// the taps' phase offset in beats, which components passed (`ok`), an overall
// score, a pass flag, and `quality`, the credit earned: the share of beats without a
// slip, if the taps otherwise kept with the pulse, or of all those played if the taps
// did not span enough of them.
// tempoAccuracy/phase/accent are null when the needed inputs are absent.
// Accents are only graded over at least two bars of taps, the shortest span
// that shows the accent recurring.
function gradeTaps(input, opts) {
  input = input || {};
  opts = opts || {};
  const stabilityTol = opts.stabilityTol != null ? opts.stabilityTol : 0.18;
  const tempoTol = opts.tempoTol != null ? opts.tempoTol : 0.22;
  const minTaps = opts.minTaps != null ? opts.minTaps : 4;
  const passStability = opts.passStability != null ? opts.passStability : 0.5;
  const phaseTol = opts.phaseTol != null ? opts.phaseTol : PHASE_TOLERANCE;
  const passAccent = opts.passAccent != null ? opts.passAccent : ACCENT_PASS;

  const taps = (input.taps || []).slice().sort(function (a, b) { return a - b; });
  const accents = input.accents || null;
  const targetBeatMs = input.targetBeatMs;
  const startMs = input.startMs;
  const beatsPerBar = input.beatsPerBar || null;

  const result = {
    tapCount: taps.length,
    missed: 0,
    extra: 0,
    meanIOI: null,
    bpm: null,
    cv: null,
    tempoStability: 0,
    tempoAccuracy: null,
    phase: null,
    accent: null,
    ok: { stability: false, tempo: true, phase: true, accent: true, span: true },
    overall: 0,
    quality: 0,
    pass: false,
    feedback: "",
  };

  if (taps.length < Math.max(2, minTaps)) {
    result.feedback = "Not enough taps. Tap along for the whole pulse.";
    return result;
  }

  const pulse = readPulse(taps);
  const slips = pulse.missed + pulse.extra;
  const beatCount = pulse.beats[pulse.beats.length - 1] + 1;
  const { mean, cv } = evenness(pulse.gaps);
  const steadiness = clamp01(1 - cv / stabilityTol);
  result.missed = pulse.missed;
  result.extra = pulse.extra;
  result.meanIOI = mean;
  result.bpm = mean > 0 ? 60000 / mean : null;
  result.cv = cv;
  result.tempoStability = steadiness * Math.max(0, 1 - slips / beatCount);

  if (targetBeatMs) {
    const err = Math.abs(mean - targetBeatMs) / targetBeatMs;
    result.tempoAccuracy = clamp01(1 - err / tempoTol);
  }

  let beats = pulse.beats;
  const anchored = !!targetBeatMs && startMs != null;
  if (anchored) {
    const aligned = alignToPulse(pulse.kept.map(function (i) { return taps[i]; }), targetBeatMs, startMs);
    result.phase = aligned.offset;
    beats = aligned.beats;
  }

  const gradeAccents = accents && beatsPerBar && accents.length === taps.length;
  const totalBeats = input.totalBeats || beatCount;
  const toTheEnd = anchored && beatsPerBar && input.totalBeats && beats[0] <= BARS_TO_LISTEN * beatsPerBar && beats[beats.length - 1] >= Math.min(totalBeats - 2, input.lastNoteBeat ?? totalBeats);
  const tooFewBars = gradeAccents && !toTheEnd && pulse.kept.length < 2 * beatsPerBar;
  if (gradeAccents) {
    // A beat is strong if any tap nearest to it was.
    const strong = pulse.kept.map(function () { return false; });
    taps.forEach(function (tap, i) {
      const away = pulse.kept.map(function (k) { return Math.abs(taps[k] - tap); });
      if (accents[i]) strong[away.indexOf(Math.min.apply(null, away))] = true;
    });
    result.accent = tooFewBars ? 0 : scoreAccents(strong, beatsPerBar, beats, anchored);
  }

  const parts = [result.tempoStability];
  if (result.tempoAccuracy != null) parts.push(result.tempoAccuracy);
  if (result.accent != null) parts.push(result.accent);
  let overall = 0;
  for (let i = 0; i < parts.length; i++) overall += parts[i];
  result.overall = overall / parts.length;

  const ok = result.ok;
  const isSteady = steadiness >= passStability;
  ok.stability = isSteady && slips <= Math.max(1, Math.floor(beatCount / BEATS_PER_SLIP));
  ok.tempo = result.tempoAccuracy == null || result.tempoAccuracy >= 0.4;
  ok.phase = result.phase == null || Math.abs(result.phase) <= phaseTol;
  ok.accent = result.accent == null || result.accent >= passAccent;
  ok.span = beatCount >= PULSE_SPAN * totalBeats || !!toTheEnd;
  const withPulse = isSteady && ok.tempo && ok.phase && ok.accent;
  result.pass = withPulse && ok.stability && ok.span;
  result.quality = qualityFor(result.pass, withPulse ? Math.max(0, beatCount - slips) / (ok.span ? beatCount : totalBeats) : 0);

  if (result.pass) {
    result.feedback = slips ? `Steady pulse, with ${slipsFeedback(pulse)}.` : "Steady pulse, well placed.";
  } else if (!ok.stability && isSteady && slips * BEATS_PER_SLIP_STEADY <= beatCount) {
    result.feedback = `Your beat was steady, but with ${slipsFeedback(pulse)}. Tap once on every beat.`;
  } else if (!ok.stability) {
    result.feedback = "Uneven tapping. Keep the gaps between taps equal.";
  } else if (ok.tempo && ok.phase && !ok.span) {
    result.feedback = `You tapped for ${beatCount} of the ${totalBeats} beats. Once you join in, keep tapping until the music ends.`;
  } else if (tooFewBars) {
    result.feedback = "Keep tapping for at least two bars so the strong beat can repeat.";
  } else if (!ok.phase) {
    result.feedback = "Your taps fell between the beats. Tap exactly with each beat you hear.";
  } else if (!ok.accent) {
    result.feedback = "Accent the first beat of each bar, and only that beat.";
  } else {
    result.feedback = "Close. Match the pulse tempo more exactly.";
  }
  return result;
}

const api = { detectOnsets, gradeClap, gradeTaps, scoreAccents, strongByVelocity, toIOIs };

export default api;
